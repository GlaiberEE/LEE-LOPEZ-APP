'use strict';
// v2.40 — "Lo que se usó" en cada obra: qué material, marca, modelo, color y dónde quedó, para cuando el cliente
// pregunte o haya que regresar. Junto con la ficha de materiales del catálogo (job_materials) y las garantías.
// Reglas:
//  - Nunca lleva precios ni costos (ni aquí, ni en el PDF, ni para el cliente).
//  - Dueños, PM (en sus obras) y oficina admin agregan, cambian y borran. La contadora y los agentes solo ven.
//  - El sub ve y agrega solo lo suyo (lo que puso él o lo de su entrada de sub en esa obra), sin precios.
//  - El cliente ve solo lo marcado "para el cliente".
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const EXT = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const FIELDS = { item: 140, area: 120, trade: 40, brand: 80, model: 80, color: 80, finish: 80, sku: 60, supplier: 100, qty: 40, notes: 600 };

module.exports = function usedRoutes(db, add, H) {
  const { requireRole, fail, str, intId, jobOr404, canSeeJob } = H;
  const dir = path.join(db.dataDir, 'used'); fs.mkdirSync(dir, { recursive: true });
  const who = u => u.officeId || u.pmId || u.id;
  const canEdit = u => u.role === 'owner' && !u.is_agent && !(u.isOffice && u.office === 'accountant');
  const mySubs = (u, jobId) => db.prepare('SELECT id FROM subs WHERE job_id=? AND user_id=?').all(jobId, u.id).map(r => r.id);
  const audit = (u, action, id, jobId, summary) => db.prepare('INSERT INTO audit_log(user_id,action,entity,entity_id,job_id,summary,amount_cents) VALUES(?,?,?,?,?,?,0)').run(who(u), action, 'lo que se usó', id, jobId, summary);
  const out = (r, u) => {
    const o = { id: r.id, job_id: r.job_id, item: r.item, area: r.area, trade: r.trade, brand: r.brand, model: r.model, color: r.color, finish: r.finish, sku: r.sku,
      supplier: r.supplier, qty: r.qty, notes: r.notes, sub_id: r.sub_id, client_visible: !!r.client_visible, source: r.source, has_photo: !!r.file, photo_mime: r.mime,
      created_at: r.created_at, mine: r.created_by === who(u) };
    const s = r.sub_id && db.prepare('SELECT name FROM subs WHERE id=?').get(r.sub_id); o.sub_name = s ? s.name : '';
    if (u.role === 'client') { delete o.notes; delete o.sub_id; delete o.supplier; delete o.mine; delete o.source; }
    return o;
  };
  const visible = (u, job) => {
    const rows = db.prepare('SELECT * FROM job_used WHERE job_id=? ORDER BY trade, area, id').all(job.id);
    if (u.role === 'client') return rows.filter(r => r.client_visible);
    if (u.role === 'worker') { const m = mySubs(u, job.id); return rows.filter(r => r.created_by === u.id || (r.sub_id && m.includes(r.sub_id))); }
    return rows;
  };
  const fields = (b, cur = {}) => {
    const f = {};
    for (const [k, n] of Object.entries(FIELDS)) f[k] = k in b ? str(b[k], n) : (cur[k] || '');
    if (!f.item) fail(400, 'Write what it is (for example, Ceiling stain)');
    f.client_visible = 'client_visible' in b ? (b.client_visible ? 1 : 0) : (cur.client_visible ?? 1);
    return f;
  };
  const savePhoto = dataUrl => {
    const m = /^data:(application\/pdf|image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
    if (!m) fail(400, 'Invalid file (use a PDF or photo)');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 15 * 1024 * 1024) fail(413, 'The file is too large (15 MB maximum)');
    const ok = m[1] === 'application/pdf' ? buf.slice(0, 1024).includes('%PDF-') : m[1] === 'image/jpeg' ? buf[0] === 0xff && buf[1] === 0xd8 : true;
    if (!ok) fail(400, 'Invalid file (use a PDF or photo)');
    const name = `${crypto.randomBytes(12).toString('hex')}.${EXT[m[1]]}`;
    fs.writeFileSync(path.join(dir, name), buf);
    return { file: name, mime: m[1], size: buf.length };
  };
  const rowOr404 = (u, id) => {
    const r = db.prepare('SELECT * FROM job_used WHERE id=?').get(intId(id)); if (!r) fail(404, 'Not found');
    const job = jobOr404(db, u, r.job_id);
    if (u.role === 'client' && !r.client_visible) fail(404, 'Not found');
    if (u.role === 'worker' && !(r.created_by === u.id || (r.sub_id && mySubs(u, job.id).includes(r.sub_id)))) fail(404, 'Not found');
    return { r, job };
  };
  const mayChange = (u, r) => canEdit(u) || (u.role === 'worker' && r.created_by === u.id);

  // Lo que se usó en la obra + artículos de los tickets de esa obra que todavía no se pasan (solo para quien edita).
  add('GET', '/api/jobs/:id/used', ({ user, params }) => {
    requireRole(user, 'owner', 'worker', 'client');
    const job = jobOr404(db, user, intId(params.id));
    const items = visible(user, job).map(r => out(r, user));
    let suggestions = [];
    if (canEdit(user)) {
      const taken = new Set(db.prepare("SELECT source_ref FROM job_used WHERE job_id=? AND source_ref<>''").all(job.id).map(r => r.source_ref));
      for (const s of db.prepare("SELECT id, data, created_at FROM scans WHERE job_id=? AND status='guardado' AND data IS NOT NULL ORDER BY id DESC LIMIT 60").all(job.id)) {
        let d = null; try { d = JSON.parse(s.data); } catch { d = null; }
        (d && Array.isArray(d.lines) ? d.lines : []).forEach((l, k) => {
          const ref = `scan:${s.id}:${k}`;
          if (l && l.desc && !taken.has(ref)) suggestions.push({ ref, desc: l.desc, sku: l.sku || '', qty: l.qty != null ? String(l.qty) : '', supplier: d.vendor || '', date: d.date || s.created_at.slice(0, 10) });
        });
      }
    }
    const subs = canEdit(user) || user.role === 'worker'
      ? db.prepare('SELECT id, name, trade, user_id FROM subs WHERE job_id=? ORDER BY name').all(job.id).filter(s => user.role !== 'worker' || s.user_id === user.id).map(s => ({ id: s.id, name: s.name, trade: s.trade }))
      : [];
    return { items, suggestions: suggestions.slice(0, 200), subs, can_edit: canEdit(user), can_add: canEdit(user) || user.role === 'worker' };
  });

  add('POST', '/api/jobs/:id/used', ({ user, params, body }) => {
    requireRole(user, 'owner', 'worker');
    if (!canEdit(user) && user.role !== 'worker') fail(403, 'This is not part of your position');
    const job = jobOr404(db, user, intId(params.id));
    const f = fields(body);
    let subId = body.sub_id ? intId(body.sub_id) : null;
    if (user.role === 'worker') { const m = mySubs(user, job.id); subId = subId && m.includes(subId) ? subId : (m[0] || null); f.client_visible = 1; }
    else if (subId && !db.prepare('SELECT 1 FROM subs WHERE id=? AND job_id=?').get(subId, job.id)) fail(400, 'Choose a sub from this job');
    const ref = /^scan:\d+:\d+$/.test(String(body.source_ref || '')) ? String(body.source_ref) : '';
    if (ref && db.prepare('SELECT 1 FROM job_used WHERE job_id=? AND source_ref=?').get(job.id, ref)) fail(409, 'That item is already on the sheet');
    const ph = body.photo ? savePhoto(body.photo) : { file: '', mime: '', size: 0 };
    const id = Number(db.prepare(`INSERT INTO job_used(job_id,${Object.keys(FIELDS).join(',')},sub_id,client_visible,source,source_ref,file,mime,size,created_by)
      VALUES(?,${Object.keys(FIELDS).map(() => '?').join(',')},?,?,?,?,?,?,?,?)`)
      .run(job.id, ...Object.keys(FIELDS).map(k => f[k]), subId, f.client_visible, ref ? 'ticket' : 'manual', ref, ph.file, ph.mime, ph.size, who(user)).lastInsertRowid);
    audit(user, 'crear', id, job.id, `Lo que se usó: ${[f.item, f.brand, f.color].filter(Boolean).join(' · ')}`);
    return out(db.prepare('SELECT * FROM job_used WHERE id=?').get(id), user);
  });

  add('PUT', '/api/used/:id', ({ user, params, body }) => {
    requireRole(user, 'owner', 'worker');
    const { r, job } = rowOr404(user, params.id);
    if (!mayChange(user, r)) fail(403, 'You can only change what you added');
    const f = fields(body, r);
    let subId = 'sub_id' in body ? (body.sub_id ? intId(body.sub_id) : null) : r.sub_id;
    if (user.role === 'worker') { subId = r.sub_id; f.client_visible = r.client_visible; }
    else if (subId && !db.prepare('SELECT 1 FROM subs WHERE id=? AND job_id=?').get(subId, job.id)) fail(400, 'Choose a sub from this job');
    const ph = body.photo ? savePhoto(body.photo) : null;
    db.prepare(`UPDATE job_used SET ${Object.keys(FIELDS).map(k => k + '=?').join(',')}, sub_id=?, client_visible=?, file=?, mime=?, size=?, updated_at=datetime('now') WHERE id=?`)
      .run(...Object.keys(FIELDS).map(k => f[k]), subId, f.client_visible, ph ? ph.file : r.file, ph ? ph.mime : r.mime, ph ? ph.size : r.size, r.id);
    if (ph && r.file) try { fs.unlinkSync(path.join(dir, r.file)); } catch { /* ya no estaba */ }
    return out(db.prepare('SELECT * FROM job_used WHERE id=?').get(r.id), user);
  });

  add('DELETE', '/api/used/:id', ({ user, params }) => {
    requireRole(user, 'owner', 'worker');
    const { r } = rowOr404(user, params.id);
    if (!mayChange(user, r)) fail(403, 'You can only delete what you added');
    db.prepare('DELETE FROM job_used WHERE id=?').run(r.id);
    if (r.file) try { fs.unlinkSync(path.join(dir, r.file)); } catch { /* ya no estaba */ }
    audit(user, 'borrar', r.id, r.job_id, `Lo que se usó: ${r.item}`);
    return { ok: true };
  });

  add('GET', '/api/used/:id/photo', ({ user, params }) => {
    requireRole(user, 'owner', 'worker', 'client');
    const { r } = rowOr404(user, params.id);
    if (!r.file) fail(404, 'Not found');
    return { $buffer: fs.readFileSync(path.join(dir, r.file)), $type: r.mime, $name: `used-${r.item}`.replace(/[^\w.-]+/g, '_').slice(0, 60) + '.' + EXT[r.mime] };
  });

  // El PDF para el cliente (o para guardarlo): solo lo marcado "para el cliente", sin precios.
  add('GET', '/api/jobs/:id/used/pdf', ({ user, params, query }) => {
    requireRole(user, 'owner', 'client');
    const job = jobOr404(db, user, intId(params.id));
    const lang = ['es', 'en'].includes(query.get('lang')) ? query.get('lang') : (user.lang === 'en' ? 'en' : 'es');
    const buf = require('./printouts').usedPdf(db, job, lang, true);
    return { $buffer: buf, $type: 'application/pdf', $name: `${lang === 'en' ? 'Materials' : 'Materiales'}-${String(job.client_name || '').replace(/[^\w.-]+/g, '-').slice(0, 40)}.pdf` };
  });

  // Buscar en todas las obras: "¿qué stain usamos con Witt?" (dueños, PM en sus obras y oficina). Sin precios.
  add('GET', '/api/used-search', ({ user, query }) => {
    requireRole(user, 'owner');
    if (user.is_agent) fail(403, 'This is not part of your position');
    const q = String(query.get('q') || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const words = q.split(/\s+/).filter(w => w.length >= 2).slice(0, 6);
    if (!words.length) return [];
    const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const rows = [
      ...db.prepare(`SELECT u.id, u.job_id, u.item, u.area, u.brand, u.model, u.color, u.finish, u.sku, u.supplier, 'used' kind, j.client_name, j.address
        FROM job_used u JOIN jobs j ON j.id=u.job_id`).all(),
      ...db.prepare(`SELECT jm.id, jm.job_id, m.name item, jm.area, m.brand, '' model, m.color_name color, m.finish, '' sku, '' supplier, 'catalog' kind, j.client_name, j.address
        FROM job_materials jm JOIN materials m ON m.id=jm.material_id JOIN jobs j ON j.id=jm.job_id`).all(),
      ...db.prepare(`SELECT w.id, w.job_id, w.item, '' area, w.brand, w.model, '' color, '' finish, w.serial sku, '' supplier, 'warranty' kind, j.client_name, j.address
        FROM job_warranties w JOIN jobs j ON j.id=w.job_id`).all(),
    ].filter(r => canSeeJob(db, user, r.job_id)).map(r => ({ ...r, code: require('./scan').jobCode(r.job_id) }));
    const hits = rows.map(r => { const hay = norm([r.item, r.area, r.brand, r.model, r.color, r.finish, r.sku, r.supplier, r.client_name, r.code, r.address].join(' '));
      return { r, n: words.filter(w => hay.includes(w)).length }; }).filter(x => x.n === words.length).slice(0, 80);
    return hits.map(({ r }) => ({ kind: r.kind, id: r.id, job_id: r.job_id, client_name: r.client_name, code: r.code, item: r.item, area: r.area, brand: r.brand, model: r.model, color: r.color, finish: r.finish, sku: r.sku }));
  });
};
module.exports.FIELDS = FIELDS;
