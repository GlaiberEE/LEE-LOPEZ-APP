'use strict';
// v2.38 — Invoices hechos A NOMBRE DE UN SUB (cuando el sub no sabe o no puede usar la app, o no tiene usuario).
// Quién los puede hacer: dueños, project managers (solo en sus obras), vendedores (solo en las obras que vendieron)
// y la oficina (admin). NO: contadora, subs, clientes ni agentes de AI.
// Reglas (no se debilita ninguna):
//  - El invoice queda "enviado", igual que si lo mandara el sub: no es gasto ni pago hasta que un dueño lo aprueba.
//  - Quien lo hizo NO lo puede aprobar. Lo aprueba otro dueño (si lo hizo Rob, Jack; y al revés).
//    Un PM o la oficina tampoco pueden aprobar uno hecho a nombre de un sub, aunque sea chico.
//  - El sub (si tiene usuario) recibe aviso y lo ve en su lista, pero no lo puede cambiar ni borrar:
//    si algo está mal, avisa y quien lo hizo lo retira.
//  - Pagar sigue igual: los pagos a subs los autorizan los dueños como siempre.
//  - El vendedor solo ve los invoices que él hizo; nunca ve costos, gastos, ganancias ni pagos de la obra.
//  - Todo queda en el historial del documento y en la bitácora (audit_log).
const { tx } = require('./db');
const { notify, owners } = require('./push');

const CAN = ['owner', 'pm', 'sales', 'admin'];
// El papel real (los PM y la oficina entran "como dueño" pero marcados).
const realRole = u => !u ? '' : u.isPm ? 'pm' : u.isOffice ? u.office : u.role;
const realId = u => u.pmId || u.officeId || u.id;

module.exports = function subInvoiceRoutes(db, add, H) {
  const { fail, str, date, needDate, intId, cents, today, saveImage, canSeeJob, removeFileRows } = H;

  function who(user) {
    if (!user || user.is_agent) fail(403, 'Un agente no hace invoices a nombre de un sub: lo hace una persona');
    const r = realRole(user);
    if (!CAN.includes(r)) fail(403, 'Esto solo lo pueden hacer los dueños, los PM, los vendedores y la oficina');
    return r;
  }
  // ¿Puede hacerlo en esta obra?
  function jobFor(user, role, jobId) {
    const j = db.prepare('SELECT * FROM jobs WHERE id=?').get(jobId);
    const ok = j && (role === 'sales' ? j.sales_id === realId(user) : canSeeJob(db, user, jobId));
    if (!ok) fail(404, 'Obra no encontrada');
    if (j.status === 'cancelado') fail(400, 'La obra está cancelada');
    return j;
  }
  function cleanLines(raw) {
    if (!Array.isArray(raw) || !raw.length) fail(400, 'Agregue al menos un renglón');
    if (raw.length > 60) fail(400, 'Demasiados renglones');
    let total = 0;
    const lines = raw.map((l, i) => {
      const desc = str(l && l.desc, 300); if (!desc) fail(400, `Falta: descripción del renglón ${i + 1}`);
      const qty = Number(l.qty ?? 1);
      if (!Number.isFinite(qty) || qty <= 0 || qty > 1e6 || Math.round(qty * 100) !== qty * 100) fail(400, `Cantidad inválida en el renglón ${i + 1}`);
      const unit = cents(l.unit_cents, `precio del renglón ${i + 1}`);
      const amount = Math.round(qty * unit);
      total += amount;
      return { desc, qty, unit_cents: unit, amount_cents: amount };
    });
    if (total <= 0) fail(400, 'El total debe ser mayor que cero');
    return { lines, total };
  }
  const nextNumber = s => {
    const n = s.user_id
      ? db.prepare("SELECT COUNT(*) n FROM sub_docs WHERE sub_user_id=? AND type='invoice'").get(s.user_id).n
      : db.prepare("SELECT COUNT(*) n FROM sub_docs WHERE sub_id=? AND sub_user_id IS NULL AND type='invoice'").get(s.id).n;
    return `INV-${String(n + 1).padStart(4, '0')}`;
  };
  const view = d => {
    const s = d.sub_id ? db.prepare('SELECT name, trade, user_id FROM subs WHERE id=?').get(d.sub_id) || {} : {};
    const j = db.prepare('SELECT client_name, address FROM jobs WHERE id=?').get(d.job_id) || {};
    const parse = x => { try { return JSON.parse(x); } catch { return []; } };
    return { id: d.id, job_id: d.job_id, client_name: j.client_name, address: j.address, sub_id: d.sub_id, sub_name: s.name || '', sub_has_app: !!d.sub_user_id,
      number: d.number, date: d.date, due_date: d.due_date, description: d.description, lines: parse(d.lines), total_cents: d.total_cents, notes: d.notes,
      status: d.status, owner_note: d.owner_note, made_by: d.made_by, created_at: d.created_at };
  };

  // Para el formulario: obras y sus subs (solo nombres; nada de dinero de la obra).
  add('GET', '/api/sub-invoices/options', ({ user }) => {
    const role = who(user);
    const jobs = (role === 'sales'
      ? db.prepare("SELECT id, client_name, address, status FROM jobs WHERE sales_id=? AND status<>'cancelado' ORDER BY client_name").all(realId(user))
      : db.prepare("SELECT id, client_name, address, status FROM jobs WHERE status<>'cancelado' ORDER BY client_name").all().filter(j => canSeeJob(db, user, j.id)));
    return { jobs: jobs.map(j => ({ ...j, subs: db.prepare('SELECT id, name, trade, user_id IS NOT NULL has_app FROM subs WHERE job_id=? ORDER BY name').all(j.id).map(s => ({ ...s, has_app: !!s.has_app })) })) };
  });

  // Los que hizo esta persona (para ver si ya se aprobaron).
  add('GET', '/api/sub-invoices/mine', ({ user }) => {
    who(user);
    return db.prepare('SELECT * FROM sub_docs WHERE made_by=? ORDER BY id DESC LIMIT 100').all(realId(user)).map(view);
  });

  add('POST', '/api/sub-invoices', ({ user, body }) => {
    const role = who(user);
    const job = jobFor(user, role, intId(body.job_id));
    const s = db.prepare('SELECT * FROM subs WHERE id=? AND job_id=?').get(intId(body.sub_id), job.id);
    if (!s) fail(400, 'Escoja un sub de esta obra');
    const { lines, total } = cleanLines(body.lines);
    const number = str(body.number, 40) || nextNumber(s);
    const f = { number, date: needDate(body.date || today(), 'fecha'), due_date: date(body.due_date, 'fecha de pago'),
      description: str(body.description, 1000) || lines[0].desc, lines: JSON.stringify(lines), total_cents: total, notes: str(body.notes, 1500) };
    const me = realId(user);
    const res = tx(db, () => {
      const id = Number(db.prepare(`INSERT INTO sub_docs(job_id,sub_user_id,sub_id,type,number,date,due_date,description,lines,total_cents,notes,status,made_by)
        VALUES(?,?,?,'invoice',?,?,?,?,?,?,?,'enviado',?)`).run(job.id, s.user_id || null, s.id, f.number, f.date, f.due_date, f.description, f.lines, f.total_cents, f.notes, me).lastInsertRowid);
      db.prepare('INSERT INTO doc_history(doc_id,user_id,action,total_before,total_after,note) VALUES(?,?,?,?,?,?)')
        .run(id, me, 'hecho_a_nombre_del_sub', null, total, `Hecho por ${user.name} a nombre de ${s.name}`);
      db.prepare("INSERT INTO audit_log(user_id,action,entity,entity_id,job_id,summary,amount_cents) VALUES(?,'crear','invoice_a_nombre_de_sub',?,?,?,?)")
        .run(me, id, job.id, `${user.name} hizo el invoice ${f.number} a nombre de ${s.name} (${job.client_name})`, total);
      if (body.file) saveImage(db, user, { dataUrl: body.file, jobId: job.id, docId: id, kind: 'receipt', allowPdf: true });
      return db.prepare('SELECT * FROM sub_docs WHERE id=?').get(id);
    });
    // Avisos: a los dueños (menos quien lo hizo) para aprobarlo, y al sub si tiene la app.
    notify(db, owners(db).filter(id => id !== me), 'subinv_new', { who: user.name, x: f.number, sub: s.name, job: job.client_name }, '#/');
    if (s.user_id) notify(db, [s.user_id], 'subinv_for_you', { who: user.name, x: f.number, job: job.client_name }, '#/docs');
    return view(res);
  });

  // Retirar mientras nadie lo ha revisado: quien lo hizo o un dueño.
  add('DELETE', '/api/sub-invoices/:id', ({ user, params }) => {
    const role = who(user);
    const d = db.prepare('SELECT * FROM sub_docs WHERE id=?').get(intId(params.id));
    const mine = d && d.made_by === realId(user);
    if (!d || !d.made_by || !(mine || (role === 'owner' && canSeeJob(db, user, d.job_id)))) fail(404, 'Documento no encontrado');
    if (d.status !== 'enviado' || d.prev) fail(400, 'Ya fue revisado: no se puede retirar');
    tx(db, () => {
      const files = db.prepare('SELECT id, mime FROM files WHERE doc_id=?').all(d.id);
      db.prepare('DELETE FROM files WHERE doc_id=?').run(d.id);
      db.prepare('DELETE FROM sub_docs WHERE id=?').run(d.id);
      db.prepare("INSERT INTO audit_log(user_id,action,entity,entity_id,job_id,summary,amount_cents) VALUES(?,'borrar','invoice_a_nombre_de_sub',?,?,?,?)")
        .run(realId(user), d.id, d.job_id, `${user.name} retiró el invoice ${d.number} (no se había revisado)`, d.total_cents);
      removeFileRows(db, files);
    });
    return { ok: true };
  });
};

// Regla para aprobar (la usa lib/subdocs.js): quien lo hizo no lo aprueba, y solo un dueño de verdad.
module.exports.canDecide = (d, user, fail) => {
  if (!d.made_by) return;
  if (user.isPm || user.isOffice || user.is_agent) fail(403, 'Un invoice hecho a nombre de un sub lo aprueba un dueño');
  if (realId(user) === d.made_by) fail(403, 'Usted hizo este invoice a nombre del sub: lo tiene que aprobar el otro dueño');
};
module.exports.realId = realId;
