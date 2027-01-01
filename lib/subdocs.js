'use strict';
const SP = require('./subpay');
const SI = require('./subinvoice');
// Estimados e invoices que mandan los subs.
//   Estimado aceptado  -> se suma a lo acordado con el sub (compromiso, todavía no es gasto).
//   Invoice aprobado   -> se registra como GASTO de la obra (la ganancia se recalcula sola).
//   Invoice pagado     -> solo se marca pagado (no crea otro gasto, así no se cuenta doble).
//   Change order del sub -> trabajo adicional sobre un estimado aceptado; al aceptarlo se suma a lo acordado
//     y aparece en el PDF del estimado.
// Correcciones (regla: lo aceptado NO se cambia sin autorización de un dueño):
//   - Mientras no se ha revisado, el sub lo puede corregir. Si fue rechazado, lo corrige y lo reenvía.
//   - Ya aceptado/aprobado: el sub NO puede cambiarlo. Solo puede PEDIR PERMISO (con motivo). Si un dueño
//     autoriza, el sub puede corregirlo una vez; esa corrección vuelve al dueño para revisión final y la
//     contabilidad no cambia hasta que la apruebe. Si la rechaza, vuelve la versión aprobada.
//   - El dueño corrige: se aplica de inmediato y el gasto / lo acordado se ajustan por la diferencia.
//   - Un invoice ya pagado no se cambia (se manda uno nuevo por la diferencia).
//   - Todo queda en el historial.
const { tx } = require('./db');
const { DUAL_APPROVAL_CENTS } = require('./catalog');
//   - Cambios de más de $1,000 (antes o después): hacen falta LOS DOS dueños (permiso, aprobación de la
//     corrección y corrección directa de un dueño). Un "no" de cualquiera basta para detenerlo.

const EDITABLE = ['number', 'date', 'due_date', 'description', 'lines', 'total_cents', 'notes'];

module.exports = function subdocRoutes(db, add, H) {
  const { requireRole, fail, str, date, needDate, oneOf, intId, jobOr404, canSeeJob, cents, today, saveImage, removeFileRows } = H;

  // Renglones: [{ desc, qty, unit_cents }] -> total calculado aquí (no se confía en el total que manda el teléfono).
  function cleanLines(raw, jobId) {
    if (!Array.isArray(raw) || !raw.length) fail(400, 'Add at least one line');
    // v2.48: each line may say what it bills (src: a line of the sub's accepted estimate or change order) and its line item (line_id)
    const valid = jobId ? new Set(db.prepare('SELECT id FROM job_lines WHERE job_id=?').all(jobId).map(r => r.id)) : new Set();
    if (raw.length > 60) fail(400, 'Too many lines');
    let total = 0;
    const lines = raw.map((l, i) => {
      const desc = str(l && l.desc, 300); if (!desc) fail(400, `Missing: description on line ${i + 1}`);
      const qty = Number(l.qty ?? 1);
      if (!Number.isFinite(qty) || qty <= 0 || qty > 1e6 || Math.round(qty * 100) !== qty * 100) fail(400, `Invalid quantity on line ${i + 1}`);
      const unit = cents(l.unit_cents, `price on line ${i + 1}`);
      const amount = Math.round(qty * unit);
      total += amount;
      const o = { desc, qty, unit_cents: unit, amount_cents: amount };
      if (l.line_id !== undefined && l.line_id !== '' && jobId) {
        if (l.line_id === null) o.line_id = null;
        else { const id = Number(l.line_id); if (!valid.has(id)) fail(400, `That line item is not on this job (line ${i + 1})`); o.line_id = id; }
      }
      if (typeof l.src === 'string' && /^[ec]:\d{1,9}:\d{1,3}$/.test(l.src)) o.src = l.src;
      return o;
    });
    if (total <= 0) fail(400, 'The total must be greater than zero');
    return { lines, total };
  }

  const parseIds = x => { try { return JSON.parse(x || '[]'); } catch { return []; } };
  // v2.31: cuenta también al dueño desactivado. Si el otro dueño está desactivado, el cambio grande espera (no se salta la regla).
  const activeOwners = () => db.prepare("SELECT COUNT(*) n FROM users WHERE role='owner' AND is_agent=0").get().n;
  // ¿Cuántos dueños deben aprobar un cambio a este documento?
  const needed = (d, newTotal = d.total_cents) => {
    const prevTotal = d.prev ? (JSON.parse(d.prev).total_cents || 0) : d.total_cents;
    return Math.max(prevTotal, newTotal, d.total_cents) > DUAL_APPROVAL_CENTS ? Math.min(2, activeOwners()) : 1;
  };
  const names = ids => ids.length ? db.prepare(`SELECT name FROM users WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids).map(r => r.name) : [];
  const history = (docId, userId, action, before, after, note = '') =>
    db.prepare('INSERT INTO doc_history(doc_id,user_id,action,total_before,total_after,note) VALUES(?,?,?,?,?,?)').run(docId, userId, action, before ?? null, after ?? null, str(note, 600));
  const get = id => db.prepare('SELECT * FROM sub_docs WHERE id=?').get(id);

  const out = d => {
    const j = db.prepare('SELECT client_name, address FROM jobs WHERE id=?').get(d.job_id) || {};
    const u = (d.sub_user_id && db.prepare('SELECT name, phone, lang, trade FROM users WHERE id=?').get(d.sub_user_id))
      || (d.sub_id && db.prepare('SELECT name, trade FROM subs WHERE id=?').get(d.sub_id)) || {};
    const file = db.prepare('SELECT id, mime FROM files WHERE doc_id=? ORDER BY created_at DESC LIMIT 1').get(d.id);
    const parse = (x, dflt) => { try { return JSON.parse(x); } catch { return dflt; } };
    const prev = d.prev ? parse(d.prev, null) : null;
    const r = { ...d, lines: parse(d.lines, []), prev: prev ? { ...prev, lines: parse(prev.lines, []) } : null,
      client_name: j.client_name, address: j.address, sub_name: u.name, sub_has_app: !!d.sub_user_id,
      made_by_name: d.made_by ? ((db.prepare('SELECT name FROM users WHERE id=?').get(d.made_by) || {}).name || '') : '', sub_phone: u.phone, sub_lang: u.lang || 'es',
      file_id: file ? file.id : null, file_mime: file ? file.mime : null,
      unlock_ok: parseIds(d.unlock_ok), corr_ok: parseIds(d.corr_ok), unlock_ok_names: names(parseIds(d.unlock_ok)), corr_ok_names: names(parseIds(d.corr_ok)),
      approvals_needed: needed(d), dual_limit_cents: DUAL_APPROVAL_CENTS,
      sub_line_id: ((d.sub_id ? db.prepare('SELECT line_id FROM subs WHERE id=? AND job_id=?').get(d.sub_id, d.job_id)
        : d.sub_user_id ? db.prepare('SELECT line_id FROM subs WHERE job_id=? AND user_id=? ORDER BY id LIMIT 1').get(d.job_id, d.sub_user_id) : null) || {}).line_id || null,
      client_co: d.type === 'change_order' ? (db.prepare('SELECT id, code, status, sent_at, early_ok_at FROM change_orders WHERE sub_doc_id=? ORDER BY id DESC LIMIT 1').get(d.id) || null) : null,
      split_parts: d.type === 'invoice' ? db.prepare('SELECT COUNT(*) n FROM expenses WHERE doc_id=?').get(d.id).n : 0,
      paid_cents: d.type === 'invoice' ? SP.invoicePaid(db, d.id) : 0,
      payments: d.type === 'invoice' ? db.prepare('SELECT id, date, amount_cents, method, reference, note FROM sub_payments WHERE doc_id=? ORDER BY date, id').all(d.id) : [],
      history: db.prepare('SELECT h.at, h.action, h.total_before, h.total_after, h.note, u.name user_name FROM doc_history h LEFT JOIN users u ON u.id=h.user_id WHERE doc_id=? ORDER BY h.id').all(d.id) };
    // v2.38.4: de qué trade es (cuando el sub está más de una vez en la obra). Sin dinero.
    const ft = d.sub_id && db.prepare('SELECT s.trade, l.code, l.trade line_trade FROM subs s LEFT JOIN job_lines l ON l.id=s.line_id WHERE s.id=?').get(d.sub_id);
    r.for_trade = ft ? [ft.code, ft.trade || ft.line_trade].filter(Boolean).join(' · ') : '';
    if (d.type === 'estimate') {
      r.invoiced_cents = db.prepare("SELECT COALESCE(SUM(total_cents),0) v FROM sub_docs WHERE from_estimate_id=? AND type='invoice' AND status<>'rechazado'").get(d.id).v;
      r.change_orders = db.prepare("SELECT id, number, date, description, total_cents, status, prev FROM sub_docs WHERE from_estimate_id=? AND type='change_order' AND status<>'rechazado' ORDER BY id").all(d.id)
        .map(c => ({ ...c, prev: undefined, pending: c.status === 'enviado' }));
      r.with_cos_cents = d.total_cents + r.change_orders.filter(c => c.status === 'aceptado').reduce((s, c) => s + c.total_cents, 0);
    }
    if (d.from_estimate_id) { const e = db.prepare('SELECT number, total_cents FROM sub_docs WHERE id=?').get(d.from_estimate_id); r.estimate = e || null; }
    return r;
  };
  const docOr404 = (user, id) => {
    const d = get(intId(id));
    if (!d || !canSeeJob(db, user, d.job_id) || (user.role === 'worker' && d.sub_user_id !== user.id)) fail(404, 'Document not found');
    return d;
  };
  // v2.38: un invoice hecho a nombre del sub no lo cambia ni lo borra el sub (avisa a quien lo hizo).
  const notMadeForMe = (user, d) => {
    if (user.role === 'worker' && d.made_by) fail(403, 'This invoice was made in your name by the office. If something is wrong, let whoever made it know.');
  };
  const nextNumber = (userId, type) => {
    const n = db.prepare('SELECT COUNT(*) n FROM sub_docs WHERE sub_user_id=? AND type=?').get(userId, type).n + 1;
    return `${{ estimate: 'EST', invoice: 'INV', change_order: 'CO' }[type]}-${String(n).padStart(4, '0')}`;
  };
  // Lee los campos que se pueden corregir.
  function fieldsFrom(body, d) {
    const { lines, total } = cleanLines(body.lines, d.job_id);
    return { number: str(body.number, 40) || d.number, date: needDate(body.date || d.date, 'date'),
      due_date: d.type === 'invoice' ? date(body.due_date, 'payment date') : '', description: str(body.description, 1000) || lines[0].desc,
      lines: JSON.stringify(lines), total_cents: total, notes: str(body.notes, 1500) };
  }
  const writeFields = (id, f) => db.prepare(`UPDATE sub_docs SET ${EDITABLE.map(k => k + '=?').join(',')} WHERE id=?`).run(...EDITABLE.map(k => f[k]), id);
  const snapshot = d => JSON.stringify({ status: d.status, ...Object.fromEntries(EDITABLE.map(k => [k, d[k]])) });

  // Ajusta lo acordado y el gasto cuando cambia el total de un documento ya aceptado/aprobado.
  function applyDifference(d, newTotal, newNumber, newDesc) {
    const diff = newTotal - d.total_cents;
    if (diff && d.added_to_agreed && d.sub_id) db.prepare('UPDATE subs SET agreed_cents = agreed_cents + ? WHERE id=?').run(diff, d.sub_id);
    if (d.type === 'invoice' && d.expense_id) {
      // v2.44: if the invoice was split across line items, the difference goes on its main part (the biggest),
      // so the parts still add up to the new total.
      let others = db.prepare('SELECT COALESCE(SUM(amount_cents),0) v FROM expenses WHERE doc_id=? AND id<>?').get(d.id, d.expense_id).v;
      if (newTotal - others < 0) {
        // the new total is smaller than the other parts: everything goes back to the main part (the owner can split it again)
        db.prepare('DELETE FROM expenses WHERE doc_id=? AND id<>?').run(d.id, d.expense_id); others = 0;
      }
      db.prepare('UPDATE expenses SET amount_cents=?, description=? WHERE id=?').run(newTotal - others, `Invoice ${newNumber} — ${newDesc}`.slice(0, 300), d.expense_id);
      db.prepare('UPDATE expenses SET description=? WHERE doc_id=? AND id<>?').run(`Invoice ${newNumber} — ${newDesc}`.slice(0, 300), d.id, d.expense_id);
    }
  }

  // ===== v2.44: an invoice split across line items =====
  // Each invoice line says which line item (partida) it belongs to. When the invoice is approved, there is one expense
  // per line item, so every line item shows its real cost and the parts always add up to the invoice total.
  const lockDate = () => (db.prepare("SELECT value FROM meta WHERE key='lock_date'").get() || {}).value || '';
  function lineChoices(d, lineIds, s) {
    const valid = new Set(db.prepare('SELECT id FROM job_lines WHERE job_id=?').all(d.job_id).map(r => r.id));
    let lines = []; try { lines = JSON.parse(d.lines || '[]'); } catch { lines = []; }
    return lines.map((l, i) => {
      // a line the owner already left with no line item on purpose stays that way
      let v = Array.isArray(lineIds) && i < lineIds.length ? lineIds[i] : ('line_id' in l ? l.line_id : (s && s.line_id) ?? null);
      v = v === '' || v === null || v === undefined ? null : Number(v);
      if (v !== null && !valid.has(v)) fail(400, `That line item is not on this job (line ${i + 1})`);
      return { ...l, line_id: v };
    });
  }
  // groups: [{ line_id, amount_cents }], biggest first (the biggest one is the invoice's main expense)
  function groupsOf(lines) {
    const m = new Map();
    for (const l of lines) m.set(l.line_id ?? 0, (m.get(l.line_id ?? 0) || 0) + l.amount_cents);
    return [...m.entries()].map(([k, a]) => ({ line_id: k || null, amount_cents: a })).sort((a, b) => b.amount_cents - a.amount_cents);
  }
  function writeParts(d, s, lines, expDate, userId) {
    const groups = groupsOf(lines);
    const desc = `Invoice ${d.number} — ${d.description}`.slice(0, 300);
    const ins = db.prepare(`INSERT INTO expenses(job_id,date,category,description,vendor,bought_by,amount_cents,sub_id,created_by,line_id,doc_id)
      VALUES(?,?,'subcontratistas',?,?,'',?,?,?,?,?)`);
    const ids = groups.map(g => Number(ins.run(d.job_id, expDate, desc, s.name, g.amount_cents, s.id, userId, g.line_id, d.id).lastInsertRowid));
    return { mainId: ids[0], groups };
  }
  const lineCode = id => (id ? ((db.prepare('SELECT code FROM job_lines WHERE id=?').get(id) || {}).code || '#' + id) : 'no line item');

  // ===== lista =====
  add('GET', '/api/docs', ({ user, query }) => {
    requireRole(user, 'owner', 'worker');
    const job = query.get('job') ? intId(query.get('job')) : null;
    if (job) jobOr404(db, user, job);
    const where = [], args = [];
    if (user.role === 'worker') { where.push('sub_user_id=?'); args.push(user.id); }
    if (job) { where.push('job_id=?'); args.push(job); }
    const rows = db.prepare(`SELECT * FROM sub_docs ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY CASE status WHEN 'enviado' THEN 0 ELSE 1 END, date DESC, id DESC LIMIT 300`).all(...args);
    return rows.map(out);
  });

  // ===== el sub manda un estimado o invoice =====
  // v2.38.4: un sub puede estar varias veces en la misma obra (una por trade). Sus trades ahí, sin dinero.
  const myTrades = (userId, jobId) => db.prepare(`SELECT s.id, s.trade, l.code, l.trade line_trade FROM subs s LEFT JOIN job_lines l ON l.id=s.line_id
    WHERE s.job_id=? AND s.user_id=? ORDER BY s.id`).all(jobId, userId).map(x => ({ id: x.id, trade: x.trade || x.line_trade || '', code: x.code || '' }));
  const pickTrade = (user, jobId, subId, fromEst) => {
    const mine = myTrades(user.id, jobId);
    if (subId != null && subId !== '') { const id = intId(subId); if (!mine.some(x => x.id === id)) fail(400, 'That trade is not yours on this job'); return id; }
    if (fromEst) { const e = get(fromEst); if (e && e.sub_id && mine.some(x => x.id === e.sub_id)) return e.sub_id; }
    if (mine.length > 1) fail(400, 'Choose which trade it is for');
    return null;
  };
  // v2.48: what a sub can pick on each line of his invoice, depending on who he is:
  //  - what he quoted: the lines of his accepted estimates and change orders on this job, with what is left to bill,
  //  - the line items (partidas) of his trade on this job: code and name only, never the company's prices.
  // The line item of each option goes with the line, so the owner gets it already set when reviewing (he can change it).
  add('GET', '/api/docs/options', ({ user, query }) => {
    requireRole(user, 'worker');
    const job = jobOr404(db, user, intId(query.get('job')));
    const mine = db.prepare('SELECT id, line_id, trade FROM subs WHERE job_id=? AND user_id=? ORDER BY id').all(job.id, user.id);
    const subLine = id => { const s = mine.find(x => x.id === id) || mine[0]; return s ? s.line_id || null : null; };
    const parse = j => { try { return JSON.parse(j || '[]'); } catch { return []; } };
    // what was already billed, per quoted line (his invoices on this job that were not turned down)
    const billed = new Map();
    for (const inv of db.prepare("SELECT lines FROM sub_docs WHERE job_id=? AND sub_user_id=? AND type='invoice' AND status<>'rechazado'").all(job.id, user.id))
      for (const l of parse(inv.lines)) if (l.src) billed.set(l.src, (billed.get(l.src) || 0) + (l.amount_cents || 0));
    const quoted = [];
    for (const d of db.prepare("SELECT id, type, number, sub_id FROM sub_docs WHERE job_id=? AND sub_user_id=? AND type IN ('estimate','change_order') AND status='aceptado' ORDER BY type DESC, id").all(job.id, user.id)) {
      const lines = parse(db.prepare('SELECT lines FROM sub_docs WHERE id=?').get(d.id).lines);
      const coLine = d.type === 'change_order' ? (db.prepare('SELECT line_id FROM change_orders WHERE sub_doc_id=? AND line_id IS NOT NULL ORDER BY id DESC LIMIT 1').get(d.id) || {}).line_id : null;
      lines.forEach((l, i) => {
        const src = `${d.type === 'estimate' ? 'e' : 'c'}:${d.id}:${i}`, b = billed.get(src) || 0;
        quoted.push({ src, kind: d.type, number: d.number, desc: l.desc, qty: l.qty, unit_cents: l.unit_cents, amount_cents: l.amount_cents,
          billed_cents: b, left_cents: Math.max(0, l.amount_cents - b), line_id: coLine || subLine(d.sub_id) });
      });
    }
    // line items of his trade: the ones given to him (his sub rows, his change orders) and the ones whose name has his trade
    const ids = new Set([...mine.map(s => s.line_id), ...quoted.map(q => q.line_id)].filter(Boolean));
    const words = [...new Set(mine.map(s => String(s.trade || '').trim().toLowerCase()).filter(w => w.length >= 3))];
    const lineItems = db.prepare('SELECT id, code, trade FROM job_lines WHERE job_id=? ORDER BY position, id').all(job.id)
      .filter(l => ids.has(l.id) || words.some(w => String(l.trade || '').toLowerCase().includes(w)))
      .map(l => ({ id: l.id, code: l.code, name: l.trade || '' }));
    return { quoted, line_items: lineItems };
  });

  add('GET', '/api/docs/trades', ({ user, query }) => {
    requireRole(user, 'worker');
    const job = jobOr404(db, user, intId(query.get('job')));
    return myTrades(user.id, job.id);
  });

  add('POST', '/api/docs', ({ user, body }) => {
    requireRole(user, 'worker');
    const jobId = intId(body.job_id);
    const job = jobOr404(db, user, jobId);
    if (job.status === 'cancelado') fail(400, 'The job is cancelled');
    const type = oneOf(body.type, ['estimate', 'invoice', 'change_order'], 'type');
    let fromEst = null;
    if (body.from_estimate_id) {
      const e = docOr404(user, body.from_estimate_id);
      if (!['invoice', 'change_order'].includes(type) || e.type !== 'estimate' || e.status !== 'aceptado' || e.job_id !== jobId) fail(400, 'Only an accepted estimate for this job can be turned into an invoice');
      fromEst = e.id;
    }
    if (type === 'change_order' && !fromEst) fail(400, 'A change order must belong to an accepted estimate');
    const f = fieldsFrom(body, { type, job_id: jobId, number: str(body.number, 40) || nextNumber(user.id, type), date: today() });
    const subId = pickTrade(user, jobId, body.sub_id, fromEst);
    return tx(db, () => {
      const id = Number(db.prepare(`INSERT INTO sub_docs(job_id,sub_user_id,type,${EDITABLE.join(',')},from_estimate_id,sub_id) VALUES(?,?,?,${EDITABLE.map(() => '?').join(',')},?,?)`)
        .run(jobId, user.id, type, ...EDITABLE.map(k => f[k]), fromEst, subId).lastInsertRowid);
      history(id, user.id, 'enviado', null, f.total_cents);
      if (body.file) saveImage(db, user, { dataUrl: body.file, jobId, docId: id, kind: 'receipt', allowPdf: true });
      return out(get(id));
    });
  });

  // ===== permiso para corregir algo ya aceptado/aprobado =====
  add('POST', '/api/docs/:id/unlock', ({ user, params, body }) => {
    requireRole(user, 'worker');
    const d = docOr404(user, params.id);
    notMadeForMe(user, d);
    if (!['aceptado', 'aprobado'].includes(d.status)) fail(400, 'Permission is only requested for something already accepted or approved');
    if (d.paid_at || (d.type === 'invoice' && SP.invoicePaid(db, d.id) > 0)) fail(400, 'This invoice already has payments: for a difference, send a new invoice');
    if (d.unlock === 'pedido') fail(400, 'You already asked for permission: wait for the owner\'s answer');
    const reason = str(body.reason, 600); if (!reason) fail(400, 'Missing: reason');
    db.prepare("UPDATE sub_docs SET unlock='pedido', unlock_reason=?, unlock_note='', unlock_ok='[]' WHERE id=?").run(reason, d.id);
    history(d.id, user.id, 'permiso_pedido', null, null, reason);
    return out(get(d.id));
  });
  add('POST', '/api/docs/:id/unlock-decide', ({ user, params, body }) => {
    requireRole(user, 'owner');
    const d = docOr404(user, params.id);
    if (d.unlock !== 'pedido') fail(400, 'There is no pending permission request');
    const ok = oneOf(body.action, ['authorize', 'deny'], 'decision') === 'authorize';
    const note = str(body.note, 600);
    if (!ok) {
      db.prepare("UPDATE sub_docs SET unlock='negado', unlock_note=?, unlock_ok='[]' WHERE id=?").run(note, d.id);
      history(d.id, user.id, 'permiso_negado', null, null, note);
      return out(get(d.id));
    }
    const got = parseIds(d.unlock_ok);
    if (got.includes(user.id)) fail(400, 'You already authorized: the other owner still needs to');
    got.push(user.id);
    const done = got.length >= needed(d);
    db.prepare('UPDATE sub_docs SET unlock=?, unlock_ok=?, unlock_note=? WHERE id=?').run(done ? 'autorizado' : 'pedido', JSON.stringify(done ? [] : got), note || d.unlock_note, d.id);
    history(d.id, user.id, done ? 'permiso_autorizado' : 'permiso_autorizado_1', null, null, note);
    return out(get(d.id));
  });

  // ===== corregir =====
  add('PUT', '/api/docs/:id', ({ user, params, body }) => {
    requireRole(user, 'owner', 'worker');
    const d = docOr404(user, params.id);
    notMadeForMe(user, d);
    if (d.paid_at || (d.type === 'invoice' && SP.invoicePaid(db, d.id) > 0)) fail(400, 'This invoice already has payments: for a difference, send a new invoice');
    if (user.role === 'worker' && ['aceptado', 'aprobado'].includes(d.status) && d.unlock !== 'autorizado') {
      fail(403, 'Already accepted: an owner must authorize any change');
    }
    const f = fieldsFrom(body, d);
    const reason = str(body.reason, 600);
    // v2.38.4: el sub puede corregir de qué trade es mientras no se haya decidido.
    const sid = user.role === 'worker' && 'sub_id' in body && d.status === 'enviado' ? pickTrade(user, d.job_id, body.sub_id, null) : null;
    return tx(db, () => {
      if (sid) db.prepare('UPDATE sub_docs SET sub_id=? WHERE id=?').run(sid, d.id);
      if (user.role === 'owner' && ['aceptado', 'aprobado'].includes(d.status) && needed(d, f.total_cents) > 1) {
        // Más de $1,000: la corrección del dueño queda esperando la aprobación del otro dueño.
        db.prepare('UPDATE sub_docs SET prev=? WHERE id=?').run(snapshot(d), d.id);
        writeFields(d.id, f);
        db.prepare("UPDATE sub_docs SET status='enviado', corr_ok=? WHERE id=?").run(JSON.stringify([user.id]), d.id);
        history(d.id, user.id, 'corregido_dueno_pendiente', d.total_cents, f.total_cents, reason);
      } else if (user.role === 'owner' && d.prev) {
        // Corrige una corrección pendiente: las aprobaciones empiezan de nuevo (cuenta la suya).
        writeFields(d.id, f);
        db.prepare('UPDATE sub_docs SET corr_ok=? WHERE id=?').run(JSON.stringify([user.id]), d.id);
        history(d.id, user.id, 'corregido_dueno_pendiente', d.total_cents, f.total_cents, reason);
      } else if (user.role === 'owner') {
        // El dueño corrige: se aplica ya y se ajusta la contabilidad si ya estaba aceptado/aprobado.
        if (['aceptado', 'aprobado'].includes(d.status)) applyDifference(d, f.total_cents, f.number, f.description);
        writeFields(d.id, f);
        history(d.id, user.id, 'corregido_dueno', d.total_cents, f.total_cents, reason);
      } else if (d.status === 'enviado') {
        writeFields(d.id, f);
        history(d.id, user.id, 'corregido', d.total_cents, f.total_cents, reason);
      } else if (d.status === 'rechazado') {
        // Si era una corrección rechazada, ya se restauró antes; aquí es un documento rechazado que se reenvía.
        writeFields(d.id, f);
        db.prepare("UPDATE sub_docs SET status='enviado', decided_at='', decided_by=NULL WHERE id=?").run(d.id);
        history(d.id, user.id, 'reenviado', d.total_cents, f.total_cents, reason);
      } else {
        // Ya aceptado/aprobado: queda como corrección por revisar; la contabilidad no cambia todavía.
        // Solo llega aquí con permiso autorizado; el permiso se usa una sola vez.
        if (!d.prev) db.prepare('UPDATE sub_docs SET prev=? WHERE id=?').run(snapshot(d), d.id);
        writeFields(d.id, f);
        db.prepare("UPDATE sub_docs SET status='enviado', revision=revision+1, unlock='', corr_ok='[]' WHERE id=?").run(d.id);
        history(d.id, user.id, 'correccion_pedida', d.total_cents, f.total_cents, reason);
      }
      if (body.file) saveImage(db, user, { dataUrl: body.file, jobId: d.job_id, docId: d.id, kind: 'receipt', allowPdf: true });
      return out(get(d.id));
    });
  });

  add('DELETE', '/api/docs/:id', ({ user, params }) => {
    requireRole(user, 'worker');
    const d = docOr404(user, params.id);
    notMadeForMe(user, d);
    if (d.status !== 'enviado' || d.prev) fail(400, 'Already reviewed: it can no longer be withdrawn');
    const files = db.prepare('SELECT id, mime FROM files WHERE doc_id=?').all(d.id);
    db.prepare('DELETE FROM files WHERE doc_id=?').run(d.id);
    db.prepare('DELETE FROM sub_docs WHERE id=?').run(d.id);
    removeFileRows(db, files);
    return { ok: true };
  });

  // ===== el dueño decide =====
  function agreementFor(d) {
    let s = d.sub_id ? db.prepare('SELECT * FROM subs WHERE id=? AND job_id=?').get(d.sub_id, d.job_id) : null;
    if (!s && !d.sub_user_id) fail(400, 'The sub on this invoice is no longer on the job');
    // v2.49: the same person added by name only (without their app user) is tied to the user, not repeated
    if (!s) s = require('./subrow').findOrLink(db, d.job_id, d.sub_user_id);
    if (!s) {
      const u = db.prepare('SELECT name, trade FROM users WHERE id=?').get(d.sub_user_id);
      const id = Number(db.prepare('INSERT INTO subs(job_id,name,trade,agreed_cents,user_id) VALUES(?,?,?,0,?)').run(d.job_id, u.name, u.trade || '', d.sub_user_id).lastInsertRowid);
      s = db.prepare('SELECT * FROM subs WHERE id=?').get(id);
    }
    return s;
  }

  // v2.45: the company reviewed the sub's change order and prepares the client's change order (internal until an owner sends it).
  // The sub's change order waits: it is accepted when the client signs (or when an owner authorizes the sub to start).
  function toClient(d, user, body) {
    if (d.type !== 'change_order') fail(400, 'Only a sub\'s change order can be passed to the client');
    if (d.prev) fail(400, 'This change order has a correction waiting: finish it first');
    if (user.is_agent) fail(403, 'Not allowed');
    const price = Number(body.client_price_cents);
    if (!Number.isInteger(price) || price <= 0 || price > 1e11) fail(400, 'Enter the price for the client');
    agreementFor(d); // the sub is still on the job
    let lineId = null, newLine = 0;
    if (body.line_choice === 'new') newLine = 1;
    else if (body.line_choice !== undefined && body.line_choice !== '' && body.line_choice !== null) {
      const l = db.prepare('SELECT id FROM job_lines WHERE id=? AND job_id=?').get(Number(body.line_choice), d.job_id);
      if (!l) fail(400, 'That line item is not on this job'); lineId = l.id;
    }
    const CO = require('./changeorders');
    return tx(db, () => {
      const code = CO.nextCode(db, d.job_id, 'CO');
      const desc = (str(body.description, 2000) || d.description || `Change order ${d.number}`).slice(0, 2000);
      const id = Number(db.prepare(`INSERT INTO change_orders(job_id,date,description,cost_cents,price_cents,status,code,category,approved_at,sub_doc_id,line_id,new_line)
        VALUES(?,?,?,?,?,'pendiente',?,'CO','',?,?,?)`).run(d.job_id, today(), desc, d.total_cents, price, code, d.id, lineId, newLine).lastInsertRowid);
      history(d.id, user.id, 'a_cliente', d.total_cents, d.total_cents, `${code} · ${(price / 100).toFixed(2)}`);
      db.prepare("INSERT INTO audit_log(user_id,action,entity,entity_id,job_id,summary,amount_cents) VALUES(?,'crear','change order',?,?,?,?)")
        .run(user.pmId || user.id, id, d.job_id, `Change order ${code} prepared from the sub's change order ${d.number} (cost ${(d.total_cents / 100).toFixed(2)}, price ${(price / 100).toFixed(2)}); not sent to the client yet`, price);
      return out(get(d.id));
    });
  }

  add('POST', '/api/docs/:id/decide', ({ user, params, body }) => {
    requireRole(user, 'owner');
    const d = docOr404(user, params.id);
    if (d.status !== 'enviado') fail(400, 'This document was already reviewed');
    const action = oneOf(body.action, ['accept', 'reject', 'to_client'], 'decision');
    // v2.45: a sub's change order that is already with the client is decided by the client's answer
    const waiting = d.type === 'change_order' && db.prepare("SELECT code FROM change_orders WHERE sub_doc_id=? AND status='pendiente'").get(d.id);
    if (waiting && !d.prev) fail(400, `This change order is waiting for the client (${waiting.code}): it is decided when the client signs or turns it down`);
    if (action === 'to_client') return toClient(d, user, body);
    if (action === 'accept') SI.canDecide(d, user, fail);
    const note = str(body.note, 600);
    return tx(db, () => {
      // --- corrección de algo que ya estaba aprobado ---
      if (d.prev) {
        const prev = JSON.parse(d.prev);
        if (action === 'reject') {
          writeFields(d.id, prev);                        // vuelve la versión aprobada
          db.prepare("UPDATE sub_docs SET status=?, prev='', owner_note=?, corr_ok='[]' WHERE id=?").run(prev.status, note, d.id);
          history(d.id, user.id, 'correccion_rechazada', d.total_cents, prev.total_cents, note);
          return out(get(d.id));
        }
        const got = parseIds(d.corr_ok);
        if (got.includes(user.id)) fail(400, 'You already approved: the other owner still needs to');
        got.push(user.id);
        if (got.length < needed(d)) {
          db.prepare('UPDATE sub_docs SET corr_ok=? WHERE id=?').run(JSON.stringify(got), d.id);
          history(d.id, user.id, 'correccion_aprobada_1', prev.total_cents, d.total_cents, note);
          return out(get(d.id));
        }
        {
          applyDifference({ ...d, total_cents: prev.total_cents }, d.total_cents, d.number, d.description);
          db.prepare("UPDATE sub_docs SET status=?, prev='', corr_ok='[]', owner_note=?, decided_by=?, decided_at=datetime('now') WHERE id=?").run(prev.status, note, user.id, d.id);
          history(d.id, user.id, 'correccion_aprobada', prev.total_cents, d.total_cents, note);
        }
        return out(get(d.id));
      }
      if (action === 'reject') {
        db.prepare("UPDATE sub_docs SET status='rechazado', owner_note=?, decided_by=?, decided_at=datetime('now') WHERE id=?").run(note, user.id, d.id);
        history(d.id, user.id, 'rechazado', d.total_cents, d.total_cents, note);
        return out(get(d.id));
      }
      const s = agreementFor(d);
      // Estimados: por defecto se suman a lo acordado. Invoices: solo si no vienen de un estimado ya aceptado.
      const addToAgreed = body.add_to_agreed !== undefined ? !!body.add_to_agreed : (d.type !== 'invoice' || !d.from_estimate_id);
      if (addToAgreed) db.prepare('UPDATE subs SET agreed_cents = agreed_cents + ? WHERE id=?').run(d.total_cents, s.id);
      // Grok H4: the raise of what was agreed also goes into the general change log (before it was only in the document's history).
      if (addToAgreed) db.prepare("INSERT INTO audit_log(user_id,action,entity,entity_id,job_id,summary,amount_cents) VALUES(?,'editar','acuerdo con sub',?,?,?,?)")
        .run(user.pmId || user.id, s.id, d.job_id, `Agreed with ${s.name} raised by ${(d.total_cents / 100).toFixed(2)} (accepted ${d.type} ${d.number || '#' + d.id})`, d.total_cents);
      if (d.type !== 'invoice') {
        db.prepare("UPDATE sub_docs SET status='aceptado', sub_id=?, added_to_agreed=?, owner_note=?, decided_by=?, decided_at=datetime('now') WHERE id=?")
          .run(s.id, addToAgreed ? 1 : 0, note, user.id, d.id);
        history(d.id, user.id, 'aceptado', d.total_cents, d.total_cents, note);
      } else {
        const expDate = needDate(body.expense_date || d.date, 'expense date');
        // v2.44: one expense per line item (the owner picks the line item of each invoice line; by default, the sub's)
        const withLines = lineChoices(d, body.line_ids, s);
        const { mainId: expId, groups } = writeParts(d, s, withLines, expDate, user.id);
        db.prepare('UPDATE sub_docs SET lines=? WHERE id=?').run(JSON.stringify(withLines), d.id);
        if (groups.length > 1) history(d.id, user.id, 'repartido', d.total_cents, d.total_cents, groups.map(g => `${lineCode(g.line_id)} ${(g.amount_cents / 100).toFixed(2)}`).join(' · '));
        const paid = !!body.paid;
        db.prepare(`UPDATE sub_docs SET status='aprobado', sub_id=?, expense_id=?, added_to_agreed=?, owner_note=?, decided_by=?, decided_at=datetime('now'),
          paid_at='', paid_method='' WHERE id=?`).run(s.id, expId, addToAgreed ? 1 : 0, note, user.id, d.id);
        if (paid) SP.addPayment(db, user, s, { docId: d.id, date: date(body.paid_date, 'payment date') || today(), amount: d.total_cents, method: SP.METHODS.includes(body.paid_method) ? body.paid_method : (SP.guessMethod(body.paid_method) || 'Otro'), reference: SP.METHODS.includes(body.paid_method) ? str(body.paid_reference, 80) : str(body.paid_method, 60) });
        history(d.id, user.id, 'aprobado', d.total_cents, d.total_cents, note);
        if (paid) history(d.id, user.id, 'pagado', null, null, str(body.paid_method, 60));
      }
      return out(get(d.id));
    });
  });

  // v2.44: split an invoice that was already approved (before, all of it went to one line item).
  // Only moves cost between line items: the total stays the same. Not allowed in a closed period.
  add('POST', '/api/docs/:id/split', ({ user, params, body }) => {
    requireRole(user, 'owner');
    if (user.is_agent || user.isPm || user.officeId) fail(403, 'Not allowed');
    const d = docOr404(user, params.id);
    if (d.type !== 'invoice' || d.status !== 'aprobado' || !d.expense_id) fail(400, 'Only an approved invoice can be split across line items');
    if (d.prev) fail(400, 'This invoice has a correction waiting: finish it first');
    const parts = db.prepare('SELECT * FROM expenses WHERE doc_id=? OR id=? ORDER BY id').all(d.id, d.expense_id);
    const L = lockDate(); if (L && parts.some(e => e.date <= L)) fail(423, `Period closed through ${L}: nothing dated on or before it can be created, changed or deleted.`);
    const s = db.prepare('SELECT * FROM subs WHERE id=?').get(d.sub_id) || { name: '', id: null, line_id: null };
    const withLines = lineChoices(d, body.line_ids, s);
    const before = parts.map(e => `${lineCode(e.line_id)} ${(e.amount_cents / 100).toFixed(2)}`).join(' · ');
    return tx(db, () => {
      const main = parts.find(e => e.id === d.expense_id) || parts[0];
      const groups = groupsOf(withLines);
      // the main expense keeps its id, date and receipt photo; the other parts are made again from the invoice lines
      db.prepare('UPDATE expenses SET amount_cents=?, line_id=?, doc_id=? WHERE id=?').run(groups[0].amount_cents, groups[0].line_id, d.id, main.id);
      for (const e of parts) if (e.id !== main.id) db.prepare('DELETE FROM expenses WHERE id=?').run(e.id);
      const ins = db.prepare(`INSERT INTO expenses(job_id,date,category,description,vendor,bought_by,amount_cents,sub_id,created_by,line_id,doc_id)
        VALUES(?,?,'subcontratistas',?,?,'',?,?,?,?,?)`);
      for (const g of groups.slice(1)) ins.run(d.job_id, main.date, main.description, main.vendor, g.amount_cents, main.sub_id, user.id, g.line_id, d.id);
      db.prepare('UPDATE sub_docs SET lines=? WHERE id=?').run(JSON.stringify(withLines), d.id);
      const after = groups.map(g => `${lineCode(g.line_id)} ${(g.amount_cents / 100).toFixed(2)}`).join(' · ');
      history(d.id, user.id, 'repartido', d.total_cents, d.total_cents, after);
      db.prepare("INSERT INTO audit_log(user_id,action,entity,entity_id,job_id,summary,amount_cents,before,after) VALUES(?,'editar','gasto',?,?,?,?,?,?)")
        .run(user.pmId || user.id, main.id, d.job_id, `Invoice ${d.number} split across line items: ${after}`, d.total_cents, JSON.stringify({ parts: before }), JSON.stringify({ parts: after }));
      return out(get(d.id));
    });
  });

  add('POST', '/api/docs/:id/paid', ({ user, params, body }) => {
    requireRole(user, 'owner');
    const d = docOr404(user, params.id);
    if (d.type !== 'invoice' || d.status !== 'aprobado') fail(400, 'Only an approved invoice can be marked as paid');
    // "Marcar pagado" = registrar un pago por lo que falta. "No pagado" = borrar los pagos de este invoice.
    if (body.paid === false) {
      db.prepare('DELETE FROM sub_payments WHERE doc_id=?').run(d.id);
      SP.syncInvoice(db, d.id);
      history(d.id, user.id, 'no_pagado', null, null);
    } else {
      const left = d.total_cents - SP.invoicePaid(db, d.id);
      const s = db.prepare('SELECT * FROM subs WHERE id=?').get(d.sub_id);
      if (left > 0 && s) {
        const m = String(body.method || '');
        SP.addPayment(db, user, s, { docId: d.id, date: date(body.date, 'payment date') || today(), amount: left,
          method: SP.METHODS.includes(m) ? m : (SP.guessMethod(m) || 'Otro'), reference: SP.METHODS.includes(m) ? str(body.reference, 80) : str(m, 80) });
      }
      history(d.id, user.id, 'pagado', null, null, str(body.method, 60));
    }
    return out(get(d.id));
  });
};
