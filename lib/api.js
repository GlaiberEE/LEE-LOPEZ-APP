'use strict';
// Todas las rutas /api. Cada ruta revisa el rol antes de tocar datos.
//   owner  (dueño)       : todo
//   worker (trabajador/sub): obras donde tiene tareas asignadas; nunca dinero
//   client (cliente)     : solo su obra; avance, fotos, precio y pagos; nunca costos
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const A = require('./auth');
const C = require('./catalog');
const { tx, backup } = require('./db');

class HttpError extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra || null; } }
const fail = (status, msg, extra) => { throw new HttpError(status, msg, extra); };

// ---------- validación ----------
const str = (v, max = 500) => (v == null ? '' : String(v).trim().slice(0, max));
const need = (v, label, max) => { const s = str(v, max); if (!s) fail(400, `Missing: ${label}`); return s; };
const date = (v, label = 'fecha') => {
  const s = str(v, 10);
  if (s && !/^\d{4}-\d{2}-\d{2}$/.test(s)) fail(400, `Invalid date: ${label}`);
  return s;
};
const needDate = (v, label) => { const s = date(v, label); if (!s) fail(400, `Missing: ${label}`); return s; };
const cents = (v, label, { allowNegative = false } = {}) => {
  const n = Number(v);
  if (!Number.isInteger(n) || Math.abs(n) > 1e11) fail(400, `Invalid amount: ${label}`);
  if (!allowNegative && n < 0) fail(400, `Amount cannot be negative: ${label}`);
  return n;
};
const oneOf = (v, list, label) => { if (!list.includes(v)) fail(400, `Invalid value: ${label}`); return v; };
const today = () => new Date().toISOString().slice(0, 10);
// v2.42.2: the company's day (Texas), not UTC, for the day a task was finished. After 6 pm the UTC date is already tomorrow,
// and "done today" showed tomorrow's date. (today() stays UTC: other parts compare it with times saved in UTC.)
const localDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: process.env.APP_TZ || 'America/Chicago' }).format(new Date());
// v2.42.2: how a job's tasks are listed: first what is done, in the order it was finished (by date); then what is left, in the plan's order.
const TASK_ORDER = a => `(${a}status='hecho') DESC, CASE WHEN ${a}status='hecho' THEN COALESCE(NULLIF(${a}done_date,''),'9999') END, ${a}position, ${a}id`;
const intId = v => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) fail(404, 'Not found'); return n; };

const TYPE_KEYS = C.PROJECT_TYPES.map(t => t.key);
const STATUS_KEYS = C.JOB_STATUS.map(s => s.key);

// ---------- permisos ----------
function requireRole(user, ...roles) {
  if (!user) fail(401, 'Please sign in');
  if (!roles.includes(user.role)) fail(403, 'You do not have permission');
}
function canSeeJob(db, user, jobId) {
  // Un project manager (aunque actúe "como dueño") solo ve las obras que tiene asignadas.
  if (user.isPm || user.role === 'pm') {
    if ((db.prepare('SELECT pm_all FROM users WHERE id=?').get(user.pmId || user.id) || {}).pm_all) return !!db.prepare('SELECT 1 FROM jobs WHERE id=?').get(jobId);
    return !!db.prepare('SELECT 1 FROM jobs WHERE id=? AND pm_id=?').get(jobId, user.pmId || user.id);
  }
  if (user.role === 'owner') return true;
  if (user.role === 'client') return !!db.prepare('SELECT 1 FROM jobs WHERE id=? AND client_user_id=?').get(jobId, user.id);
  if (user.role === 'worker') return !!db.prepare(
    `SELECT 1 FROM tasks WHERE job_id=? AND assignee_id=? UNION SELECT 1 FROM subs WHERE job_id=? AND user_id=?`
  ).get(jobId, user.id, jobId, user.id);
  return false;
}
function jobOr404(db, user, jobId) {
  const job = db.prepare('SELECT * FROM jobs WHERE id=?').get(jobId);
  // Mismo mensaje si no existe o si no tiene permiso: no revela qué obras existen.
  if (!job || !canSeeJob(db, user, jobId)) fail(404, 'Job not found');
  return job;
}

// ---------- dinero por obra ----------
function money(db, jobId) {
  const j = db.prepare('SELECT quoted_cents FROM jobs WHERE id=?').get(jobId);
  const q = sql => db.prepare(sql).get(jobId).v || 0;
  const coPrice = q("SELECT SUM(price_cents) v FROM change_orders WHERE job_id=? AND status='aprobado'");
  const coCost = q("SELECT SUM(cost_cents) v FROM change_orders WHERE job_id=? AND status='aprobado'");
  const spent = q('SELECT SUM(amount_cents) v FROM expenses WHERE job_id=?');
  const rework = q("SELECT SUM(amount_cents) v FROM expenses WHERE job_id=? AND category='retrabajo'");
  const paid = q('SELECT SUM(amount_cents) v FROM payments WHERE job_id=?');
  const subsAgreed = q('SELECT SUM(agreed_cents) v FROM subs WHERE job_id=?');
  // Pagado a subs = registro de pagos (parciales o completos, a invoices o al acuerdo).
  const subsPaid = q('SELECT SUM(amount_cents) v FROM sub_payments WHERE job_id=?');
  const unpaidInvoices = q("SELECT SUM(d.total_cents - COALESCE((SELECT SUM(p.amount_cents) FROM sub_payments p WHERE p.doc_id=d.id),0)) v FROM sub_docs d WHERE d.job_id=? AND d.type='invoice' AND d.status='aprobado'");
  const contract = j.quoted_cents + coPrice;
  const profit = contract - spent;
  return {
    quoted: j.quoted_cents, changeOrdersPrice: coPrice, changeOrdersCost: coCost, contract,
    // Sin ningún costo cargado (gastos ni subs) no hay margen real: no se presume 100% de ganancia.
    noCosts: spent === 0 && subsAgreed === 0,
    spent, rework, profit, marginPct: contract && (spent || subsAgreed) ? Math.round((profit / contract) * 1000) / 10 : null,
    paid, balanceDue: contract - paid, subsAgreed, subsPaid, unpaidInvoices, subsOwed: subsAgreed - subsPaid,
  };
}
function progress(db, jobId) {
  const r = db.prepare("SELECT COUNT(*) total, SUM(status='hecho') done FROM tasks WHERE job_id=?").get(jobId);
  return { total: r.total, done: r.done || 0, pct: r.total ? Math.round(((r.done || 0) / r.total) * 100) : 0 };
}
function warrantyUntil(job) {
  if (!job.completed_date) return '';
  const d = new Date(job.completed_date + 'T12:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + C.WARRANTY_MONTHS);
  return d.toISOString().slice(0, 10);
}

// ---------- archivos (fotos y recibos) ----------
const MIME = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
function looksLike(buf, mime) {
  if (mime === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8;
  if (mime === 'image/png') return buf.slice(0, 4).toString('hex') === '89504e47';
  if (mime === 'application/pdf') return buf.slice(0, 1024).includes('%PDF-'); // v2.39.5: algunos PDF traen bytes antes del encabezado
  if (mime === 'image/webp') return buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP';
  return false;
}
function saveImage(db, user, { dataUrl, jobId, taskId = null, expenseId = null, docId = null, kind, caption, allowPdf = false }) {
  const m = /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m || (m[1] === 'application/pdf' && !allowPdf)) fail(400, allowPdf ? 'Archivo inválido (use foto o PDF)' : 'Imagen inválida (use JPG, PNG o WEBP)');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 8 * 1024 * 1024) fail(413, 'Image too large');
  if (!looksLike(buf, m[1])) fail(400, 'The file is not a valid image');
  const id = crypto.randomBytes(16).toString('hex');
  fs.writeFileSync(path.join(db.dataDir, 'files', `${id}.${MIME[m[1]]}`), buf);
  db.prepare('INSERT INTO files(id,job_id,task_id,expense_id,doc_id,kind,mime,caption,created_by) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(id, jobId, taskId, expenseId, docId, kind, m[1], str(caption, 200), user.id);
  return { id };
}
function removeFileRows(db, rows) {
  for (const f of rows) {
    try { fs.unlinkSync(path.join(db.dataDir, 'files', `${f.id}.${MIME[f.mime]}`)); } catch { /* ya no existe */ }
  }
}

// ---------- vistas por rol ----------
function jobForOwner(db, job) {
  const tasks = db.prepare(`SELECT t.*, u.name assignee_name FROM tasks t LEFT JOIN users u ON u.id=t.assignee_id
    WHERE t.job_id=? ORDER BY ${TASK_ORDER('t.')}`).all(job.id);
  // v2.35: tareas que esperan una selección del cliente que no se ha aprobado (en rojo si ya se pasó la fecha límite).
  try {
    const wait = db.prepare("SELECT task_id, zone, label FROM job_selections WHERE job_id=? AND status<>'aprobado' AND task_id IS NOT NULL").all(job.id);
    if (wait.length) {
      const late = new Set(require('./selections').due(db).filter(x => x.job_id === job.id && x.late).map(x => x.id));
      const all = db.prepare("SELECT id, task_id FROM job_selections WHERE job_id=? AND status<>'aprobado' AND task_id IS NOT NULL").all(job.id);
      const ZN = require('./materials').ZONES;
      for (const t of tasks) {
        const mine = wait.filter(w => w.task_id === t.id); if (!mine.length) continue;
        t.sel_wait = mine.map(w => w.label || (ZN.find(z => z.key === w.zone) || {}).es || w.zone);
        t.sel_late = all.some(a => a.task_id === t.id && late.has(a.id));
      }
    }
  } catch (e) { console.error('[selecciones en tareas]', e.message); }
  const photos = db.prepare("SELECT id, task_id, trade, caption, created_at FROM files WHERE job_id=? AND kind='photo' AND msg_id IS NULL ORDER BY created_at DESC").all(job.id);
  // Recibo de cada gasto: "receipt_id" = la foto suelta (files), como siempre. v2.35.1: además el tipo de archivo
  // (para abrir PDF o foto en el visor) y el ticket escaneado (receipts) como "ticket_receipt_id", que antes no tenía botón.
  const expenses = db.prepare(`SELECT e.*, e.receipt_id ticket_receipt_id, s.name sub_name, u.name created_by_name,
      (SELECT id FROM files f WHERE f.expense_id=e.id LIMIT 1) receipt_id,
      (SELECT mime FROM files f WHERE f.expense_id=e.id LIMIT 1) receipt_file_mime,
      (SELECT r.mime FROM receipts r WHERE r.id=e.receipt_id AND r.file<>'') ticket_receipt_mime,
      (SELECT json_array_length(sc.data, '$.lines') FROM scans sc WHERE (sc.expense_id=e.id OR sc.id=(SELECT r2.scan_id FROM receipts r2 WHERE r2.id=e.receipt_id)) AND json_valid(sc.data) ORDER BY sc.id DESC LIMIT 1) items_n
    FROM expenses e LEFT JOIN subs s ON s.id=e.sub_id LEFT JOIN users u ON u.id=e.created_by
    WHERE e.job_id=? ORDER BY e.date DESC, e.id DESC`).all(job.id);
  // v2.52: a sub payment's expense that is probably the payment of an approved invoice (the same cost twice)
  for (const e of expenses) if (e.sub_id && !e.doc_id && e.category === 'subcontratistas') {
    const p = db.prepare('SELECT * FROM sub_payments WHERE expense_id=?').get(e.id);
    const inv = p && require('./subpay').likelyInvoice(db, p);
    if (inv) e.dup_invoice = inv.number;
  }
  const subs = db.prepare(`SELECT s.*, u.name user_name,
      (SELECT COALESCE(SUM(amount_cents),0) FROM sub_payments p WHERE p.sub_id=s.id) paid_cents
    FROM subs s LEFT JOIN users u ON u.id=s.user_id WHERE s.job_id=? ORDER BY s.id`).all(job.id)
    .map(s => ({ ...s, payments: db.prepare('SELECT p.id, p.date, p.amount_cents, p.method, p.reference, p.note, p.doc_id, d.number doc_number FROM sub_payments p LEFT JOIN sub_docs d ON d.id=p.doc_id WHERE p.sub_id=? ORDER BY p.date, p.id').all(s.id)
      .map(p => ({ ...p, receipts: db.prepare('SELECT id, mime FROM files WHERE sub_payment_id=? ORDER BY created_at').all(p.id),
        // v2.52: an agreement payment that is probably the payment of an approved invoice (then the cost counts twice)
        maybe_for: require('./subpay').likelyInvoice(db, { ...p, sub_id: s.id, expense_id: db.prepare('SELECT expense_id FROM sub_payments WHERE id=?').get(p.id).expense_id }) })) }));
  // v2.49: the same person twice on the job (see lib/subrow.js); "empty" = nothing recorded, it can be removed
  { const dup = require('./subrow').sameAs(subs);
    for (const s of subs) if (dup.has(s.id)) { s.dup = true;
      s.dup_empty = !s.agreed_cents && !s.payments.length && !db.prepare('SELECT 1 FROM expenses WHERE sub_id=?').get(s.id) && !db.prepare('SELECT 1 FROM sub_docs WHERE sub_id=?').get(s.id); } }
  const changes = db.prepare('SELECT * FROM change_orders WHERE job_id=? ORDER BY date DESC, id DESC').all(job.id).map(withState(db, job.id));
  const payments = db.prepare('SELECT * FROM payments WHERE job_id=? ORDER BY date DESC, id DESC').all(job.id);
  const client = job.client_user_id ? db.prepare('SELECT id,name,username FROM users WHERE id=?').get(job.client_user_id) : null;
  return { job: { ...job, warranty_until: warrantyUntil(job) }, client, tasks, photos, expenses, subs, changes, payments,
    money: (m0 => ({ ...m0, ...require('./lines').projected(db, job.id, m0) }))(money(db, job.id)), progress: progress(db, job.id),
    lines_count: db.prepare('SELECT COUNT(*) n FROM job_lines WHERE job_id=?').get(job.id).n };
}
function jobForWorker(db, job, user) {
  const tasks = db.prepare(`SELECT t.id, t.position, t.title, t.status, t.planned_date, t.planned_end, t.done_date, t.notes,
      t.assignee_id, u.name assignee_name FROM tasks t LEFT JOIN users u ON u.id=t.assignee_id
    WHERE t.job_id=? ORDER BY ${TASK_ORDER('t.')}`).all(job.id)
    .map(t => ({ ...t, mine: t.assignee_id === user.id }));
  const photos = db.prepare("SELECT id, task_id, trade, caption, created_at FROM files WHERE job_id=? AND kind='photo' AND msg_id IS NULL ORDER BY created_at DESC").all(job.id);
  const { id, client_name, address, project_type, description, status, start_date, end_date } = job;
  return { job: { id, client_name, address, project_type, description, status, start_date, end_date },
    tasks, photos, progress: progress(db, job.id) };
}
// Estado de cobro de cada change order (cobrado, facturado, vencido…) y lo cobrado.
function withState(db, jobId) {
  const m = Object.fromEntries(require('./billing').billing(db, jobId).change_orders.map(c => [c.id, c]));
  return c => ({ ...c, state: (m[c.id] || {}).state || c.status, paid_cents: (m[c.id] || {}).paid_cents || 0 });
}
function jobForClient(db, job) {
  const tasks = db.prepare(`SELECT id, position, title, status, done_date FROM tasks WHERE job_id=? ORDER BY ${TASK_ORDER('')}`).all(job.id);
  const photos = db.prepare("SELECT id, task_id, trade, caption, created_at FROM files WHERE job_id=? AND kind='photo' AND msg_id IS NULL ORDER BY created_at DESC").all(job.id);
  const changes = db.prepare("SELECT id, code, date, description, price_cents, status, invoice_number, due_date FROM change_orders WHERE job_id=? AND status<>'rechazado' AND sent_at<>'' ORDER BY date").all(job.id).map(withState(db, job.id));
  const payments = db.prepare('SELECT id, date, amount_cents, method FROM payments WHERE job_id=? ORDER BY date').all(job.id);
  const m = money(db, job.id);
  const { id, client_name, address, project_type, description, status, start_date, end_date, completed_date } = job;
  const updates = db.prepare('SELECT id, created_at, kind, data, note FROM client_updates WHERE job_id=? ORDER BY id DESC LIMIT 30').all(job.id);
  return { job: { id, client_name, address, project_type, description, status, start_date, end_date, completed_date,
    warranty_until: warrantyUntil(job) }, tasks, photos, changes, payments, updates,
    money: { contract: m.contract, paid: m.paid, balanceDue: m.balanceDue }, progress: progress(db, job.id) };
}

const TOOLS = require('./roles').TOOLS;
const publicUser = u => ({ id: u.id, name: u.name, username: u.username, role: u.role, phone: u.phone, trade: u.trade, trades: u.trades ? String(u.trades).split(',') : [],
  lang: u.lang, active: !!u.active, mfa: !!u.totp_secret, created_at: u.created_at,
  pm_limit_cents: u.pm_limit_cents, pm_month_cents: u.pm_month_cents, related_pm_id: u.related_pm_id || null,
  tools: String(u.tools || '').split(',').filter(Boolean), must_change: !!u.must_change, is_agent: !!u.is_agent, pm_all: !!u.pm_all });

function jobFields(b, partial) {
  const f = {};
  const has = k => !partial || k in b;
  if (has('client_name')) f.client_name = need(b.client_name, 'client name', 120);
  if (has('client_phone')) f.client_phone = str(b.client_phone, 40);
  if (has('client_email')) f.client_email = str(b.client_email, 120);
  if (has('address')) f.address = str(b.address, 250);
  if (has('project_type')) f.project_type = oneOf(b.project_type || 'otro', TYPE_KEYS, 'project type');
  if (has('description')) f.description = str(b.description, 4000);
  if (has('status')) f.status = oneOf(b.status || 'prospecto', STATUS_KEYS, 'status');
  if (has('quoted_cents')) f.quoted_cents = cents(b.quoted_cents ?? 0, 'quoted price');
  for (const k of ['start_date', 'end_date', 'completed_date', 'follow_up_date']) if (has(k)) f[k] = date(b[k], k);
  if (has('lead_source')) f.lead_source = str(b.lead_source, 80);
  if (has('notes')) f.notes = str(b.notes, 4000);
  if ('pm_id' in b) f.pm_id = b.pm_id ? intId(b.pm_id) : null;
  return f;
}

// El encargado de una obra puede ser un project manager o uno de los dueños.
function checkJobPm(db, id) {
  if (!id) return;
  const u = db.prepare('SELECT role, active FROM users WHERE id=?').get(Number(id));
  if (!u || !u.active || !['pm', 'owner'].includes(u.role)) fail(400, 'The person in charge of the job must be a project manager or an owner');
}
function checkUserRef(db, id, role) {
  if (id == null || id === '') return null;
  const u = db.prepare('SELECT id, role, is_agent FROM users WHERE id=?').get(Number(id));
  const roles = Array.isArray(role) ? role : role ? [role] : null;
  if (!u || (roles && !roles.includes(u.role)) || (roles && roles.length > 1 && u.is_agent)) fail(400, 'Invalid user');
  return u.id;
}
// v2.35.2: una tarea la puede hacer un sub/trabajador, un dueño (p. ej. Jack con planos y permisos) o el PM de la obra.
// No un agente de AI, ni un PM que no tiene esa obra (no la vería).
const TASK_ROLES = ['worker', 'owner', 'pm'];
function taskAssignee(db, id, jobId) {
  const uid = checkUserRef(db, id, TASK_ROLES);
  if (uid) {
    const u = db.prepare('SELECT id, role FROM users WHERE id=?').get(uid);
    if (u.role === 'pm' && !canSeeJob(db, { id: u.id, role: 'pm' }, jobId)) fail(400, 'That project manager does not have this job: assign the job to them first');
  }
  return uid;
}

function routes(db, opts = {}) {
  const R = [];
  const after = require('./alerts');
  const G = require('./guard').make(db);
  const PM = require('./pm');
  const PR = require('./pmreport');
  const SA = require('./sales');
  const RC = require('./recover');
  const OF = require('./roles');
  // Toda acción que cambia algo pasa por la capa de seguridad (motivo, dos dueños, cierre de periodo, bitácora).
  const add = (method, pattern, handler) => R.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'),
    handler: async ctx0 => {
      const key = `${method} ${pattern}`;
      const ctx = OF.enter(db, key, SA.enter(db, key, PM.enter(db, key, RC.enter(db, key, ctx0, fail), fail), fail), fail); // PMs, vendedores y oficina: solo sus rutas y sus obras
      if (method === 'GET') return OF.filter(db, key, ctx.user, PM.filter(db, key, ctx.user, await handler(ctx)));
      // v2.38: un invoice hecho a nombre de un sub no lo aprueba quien lo hizo, ni un PM ni la oficina
      // (se revisa antes de la capa de seguridad, para que tampoco se pueda pedir como solicitud).
      if (key === 'POST /api/docs/:id/decide' && ctx.body && ctx.body.action === 'accept') {
        const d = db.prepare('SELECT made_by FROM sub_docs WHERE id=?').get(Number(ctx.params && ctx.params.id));
        if (d) require('./subinvoice').canDecide(d, ctx.user, fail);
      }
      const g = G.before(key, ctx, fail);
      if (g && g.pending) return g.pending;
      const res = await handler(ctx);
      G.after(key, ctx, g, res);
      PM.afterCreate(db, key, ctx, res);
      PR.log(db, key, ctx, res);
      after(db, key, ctx, res);
      try { require('./hooks').after(db, key, ctx, res); } catch (e) { console.error('[webhooks]', e.message); }
      return res;
    } });
  const dispatch = (method, path, ctx) => { const r = R.find(x => x.method === method && x.re.test(path)); if (!r) fail(404, 'Not found'); return r.handler({ ...ctx, params: r.re.exec(path).groups || {} }); };
  const S = require('./schedule')(db, add, { requireRole, fail, str, date, needDate, oneOf, intId, jobOr404, canSeeJob });
  const updateRow = id => db.prepare('SELECT * FROM client_updates WHERE id=?').get(id);
  require('./subdocs')(db, add, { requireRole, fail, str, date, needDate, oneOf, intId, jobOr404, canSeeJob, cents, today, saveImage, removeFileRows });
  require('./subinvoice')(db, add, { fail, str, date, needDate, intId, cents, today, saveImage, canSeeJob, removeFileRows });
  require('./printouts')(db, add, { requireRole, fail, intId, jobOr404, canSeeJob });
  require('./used')(db, add, { requireRole, fail, str, intId, jobOr404, canSeeJob });
  require('./userdel').routes(db, add, { fail, intId });
  require('./uitr').routes(db, add, { fail });
  require('./issues')(db, add, { requireRole, fail, str, need, oneOf, intId, canSeeJob, saveImage });
  require('./push').pushRoutes(db, add, { requireRole, fail, str });
  require('./accounts')(db, add, { requireRole, fail, intId, jobOr404, today });
  require('./guard').routes(db, add, { requireRole, fail, str, intId, date }, G, dispatch);
  add('GET', '/api/pm-activity', ({ user }) => { requireRole(user, 'owner'); return PM.activity(db); });
  PR.routes(db, add, { requireRole, fail, str, intId, date, jobOr404, money });
  require('./board')(db, add, { requireRole, fail, intId, canSeeJob });
  require('./agents')(db, add, { requireRole, fail, need, intId, publicUser });
  require('./importer')(db, add, { requireRole, fail, str, need, intId, cents, jobOr404, PROJECT_TYPES: C.PROJECT_TYPES });
  require('./lines')(db, add, { requireRole, fail, str, need, intId, cents, jobOr404, money, canSeeJob });
  require('./recover')(db, add, { requireRole, fail, str, intId });
  require('./sales')(db, add, { requireRole, fail, str, need, intId, date, cents, oneOf });
  require('./templates').routes(db, add, { requireRole, fail, str, intId, jobOr404, date, today });
  require('./inspections').routes(db, add, { requireRole, fail, str, date, intId, jobOr404, canSeeJob, saveImage });
  require('./dayplan').routes(db, add, { requireRole, fail, str, date, intId });
  require('./history').routes(db, add, { requireRole, fail, str, date, intId, jobOr404 });
  require('./roles').routes(db, add, { fail });
  require('./docs').routes(db, add, { requireRole, fail, str, intId, date, jobOr404 });
  require('./digest').routes(db, add, { requireRole, fail, intId });
  require('./hooks').routes(db, add, { requireRole, fail, str, intId });
  require('./inventory').routes(db, add, { requireRole, fail, str, intId, date, cents, canSeeJob });
  require('./review').routes(db, add, { requireRole, fail, intId, canSeeJob });
  require('./lists').routes(db, add, { requireRole, fail, str });
  require('./selections').routes(db, add, { requireRole, fail, str, intId, canSeeJob });
  require('./survey').routes(db, add, { requireRole, fail, str, intId, jobOr404 });
  require('./monthclose').routes(db, add, { requireRole, fail }, (...a) => dispatch(...a));
  require('./queue').routes(db, add, { requireRole, fail, str, date, intId, jobOr404 });
  require('./roughin').routes(db, add, { requireRole, fail, str, intId, jobOr404, canSeeJob, saveImage });
  require('./receipts')(db, add, { requireRole, fail, str, date, needDate, oneOf, intId, cents, canSeeJob, today });
  require('./plan').routes(db, add, { requireRole, fail, str, date, intId, jobOr404, today }, { planAI: opts.planAI });
  require('./materials')(db, add, { requireRole, fail, str, need, intId, jobOr404, canSeeJob });
  const SP = require('./subpay'); SP.migrate(db);
  SP.routes(db, add, { requireRole, fail, str, needDate, cents, oneOf, intId, jobOr404, saveImage });
  require('./subplan').routes(db, add, { requireRole, fail, intId, jobOr404, oneOf });
  require('./jobdocs').routes(db, add, { requireRole, fail, str, intId, cents, jobOr404, canSeeJob, today });
  require('./forecast').routes(db, add, { requireRole, fail, str, today, money });
  require('./pro')(db, add, { requireRole, fail, str, need, date, needDate, oneOf, intId, cents, today, jobOr404, canSeeJob, saveImage, money, progress, warrantyUntil });
  require('./modules').routes(db, add, { requireRole, fail });
  require('./papers')(db, add, { requireRole, fail, str, intId, cents });
  require('./growth')(db, add, { requireRole, fail, str, intId, need, cents, jobOr404, canSeeJob, sigDir: require('node:path').join(db.dataDir, 'signatures') });
  require('./billing')(db, add, { requireRole, fail, str, intId, need, jobOr404, canSeeJob, sigDir: require('node:path').join(db.dataDir, 'signatures') });
  require('./labor')(db, add, { requireRole, fail, str, intId, oneOf, today, cents });
  require('./gdrive')(db, add, { requireRole, fail }, { fetch: opts.driveFetch });
  require('./sms')(db, add, { requireRole, fail, str, intId, canSeeJob }, { send: opts.smsSend });
  require('./followup').routes(db, add, { requireRole });
  require('./toreview').routes(db, add, { requireRole }); // v2.47: "To review"
  require('./scan')(db, add, { requireRole, fail, str, date, oneOf, intId, cents, canSeeJob, today }, { extract: opts.scanExtractor });

  // ===== sesión =====
  add('GET', '/api/status', ({ user, isLocal }) => {
    const users = db.prepare('SELECT COUNT(*) n FROM users').get().n;
    // v2.47: the number is the length of the "To review" list (lib/toreview.js), so the screen and the number always match
    const pending = user ? require('./toreview').collect(db, user).total : 0;
    const extra = user && user.role === 'pm' ? { pm_month_spent_cents: db.prepare("SELECT COALESCE(SUM(amount_cents),0) v FROM expenses WHERE created_by=? AND substr(created_at,1,7)=substr(datetime('now'),1,7)").get(user.id).v } : {};
    return { version: require('../package.json').version, stamp: require('./stamp').STAMP, translate: require('./translate').enabled(), needsSetup: users === 0 && require('./company').info(db).primary, setupAllowedHere: users === 0 && (isLocal || !!process.env.SETUP_CODE), setupNeedsCode: users === 0 && !isLocal && !!process.env.SETUP_CODE, company: { ...require('./company').info(db), modules: require('./modules').modules(db) }, user: user ? { ...publicUser(user), ...extra, pending } : null };
  });

  add('POST', '/api/setup', ({ body, isLocal, ip, setCookie }) => {
    if (db.prepare('SELECT COUNT(*) n FROM users').get().n > 0) fail(403, 'The app is already set up');
    if (!isLocal) {
      const code = String(process.env.SETUP_CODE || ''), given = String(body.setupCode || '');
      if (!code) fail(403, 'Initial setup can only be done on the same computer');
      const a = require('node:crypto').createHash('sha256').update(code).digest(), b = require('node:crypto').createHash('sha256').update(given).digest();
      if (A.tooMany('setup|' + ip)) fail(429, 'Too many attempts. Wait 15 minutes.');
      if (!require('node:crypto').timingSafeEqual(a, b)) { A.noteFail('setup|' + ip); fail(403, 'Wrong setup code'); }
    }
    if (!A.validPassword(body.password)) fail(400, 'Password must be at least 10 characters');
    const username = need(body.username, 'username', 40).toLowerCase();
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) fail(400, 'Username: letters, numbers, dot, dash only');
    const id = db.prepare("INSERT INTO users(name,username,pass_hash,role) VALUES(?,?,?,'owner')")
      .run(need(body.name, 'name', 80), username, A.hashPassword(body.password)).lastInsertRowid;
    const s = A.createSession(db, Number(id)); setCookie(s);
    return { ok: true };
  });

  add('POST', '/api/login', ({ body, ip, setCookie }) => {
    const username = str(body.username, 40).toLowerCase();
    const key = username + '|' + ip;
    if (A.tooMany(key)) fail(429, 'Too many attempts. Wait 15 minutes.');
    const u = db.prepare('SELECT * FROM users WHERE username=? AND active=1').get(username);
    const okPw = A.checkPassword(String(body.password || ''), u ? u.pass_hash : A.DUMMY);   // siempre calcula: no revela si el usuario existe
    if (!u || !okPw) { A.noteFail(key); fail(401, 'Wrong username or password'); }
    RC.checkLogin(db, u, fail);
    if (u.totp_secret) {
      if (!body.code) return { needCode: true };
      if (!A.checkTotp(u.totp_secret, body.code)) { A.noteFail(key); fail(401, 'Wrong code'); }
    }
    A.clearFails(key);
    const s = A.createSession(db, u.id); setCookie(s);
    return { ok: true, user: publicUser(u) };
  });

  add('POST', '/api/logout', ({ token, clearCookie }) => { A.endSession(db, token); clearCookie(); return { ok: true }; });

  add('POST', '/api/me/password', ({ user, body, token }) => {
    requireRole(user, 'owner', 'pm', 'sales', 'worker', 'client');
    if (!A.checkPassword(String(body.current || ''), user.pass_hash)) fail(400, 'Current password is not correct');
    if (!A.validPassword(body.password)) fail(400, 'New password must be at least 10 characters');
    if (A.checkPassword(String(body.password), user.pass_hash)) fail(400, 'The new password must be different');
    db.prepare('UPDATE users SET pass_hash=?, must_change=0, temp_expires=NULL WHERE id=?').run(A.hashPassword(body.password), user.id);
    A.endOtherSessions(db, user.id, token);
    return { ok: true, others_closed: true };
  });

  add('POST', '/api/me/lang', ({ user, body }) => {
    requireRole(user, 'owner', 'pm', 'sales', 'worker', 'client');
    db.prepare('UPDATE users SET lang=? WHERE id=?').run(oneOf(body.lang, ['es', 'en'], 'language'), user.id);
    return { ok: true };
  });

  add('POST', '/api/me/mfa/start', ({ user }) => {
    requireRole(user, 'owner', 'pm', 'sales', 'worker', 'client');
    const secret = A.newTotpSecret();
    db.prepare('UPDATE users SET totp_pending=? WHERE id=?').run(secret, user.id);
    const label = encodeURIComponent(`${require('./company').info(db).name}:${user.username}`);
    return { secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=Elevated%20Exteriors` };
  });
  add('POST', '/api/me/mfa/confirm', ({ user, body }) => {
    requireRole(user, 'owner', 'pm', 'sales', 'worker', 'client');
    if (!user.totp_pending || !A.checkTotp(user.totp_pending, body.code)) fail(400, 'Wrong code. Check your phone\'s clock.');
    db.prepare('UPDATE users SET totp_secret=totp_pending, totp_pending=NULL WHERE id=?').run(user.id);
    return { ok: true };
  });
  add('POST', '/api/me/mfa/disable', ({ user, body }) => {
    requireRole(user, 'owner', 'pm', 'sales', 'worker', 'client');
    if (!A.checkPassword(String(body.password || ''), user.pass_hash)) fail(400, 'Wrong password');
    db.prepare('UPDATE users SET totp_secret=NULL, totp_pending=NULL WHERE id=?').run(user.id);
    return { ok: true };
  });

  // Novedades de las últimas versiones (para avisar después de actualizar y para Ayuda → Novedades).
  add('GET', '/api/release-notes', ({ user }) => { if (!user) fail(401, 'Please sign in'); return require('./releases').slice(0, 8); });
  add('GET', '/api/catalog', ({ user }) => {
    requireRole(user, 'owner', 'sales', 'worker', 'client');
    const LI = require('./lists');
    return { categories: LI.get(db, 'gasto'), companyCategories: LI.get(db, 'empresa'), payMethods: LI.get(db, 'pago'), subPayMethods: LI.get(db, 'pagosub'), trades: LI.get(db, 'trade'), projectTypes: C.PROJECT_TYPES.map(({ key, es, en, tasks }) => ({ key, es, en, taskCount: tasks.length })),
      jobStatus: C.JOB_STATUS, warrantyMonths: C.WARRANTY_MONTHS, taskPairs: C.taskPairs(), delayReasons: C.DELAY_REASONS };
  });

  // ===== usuarios (solo dueños) =====
  add('GET', '/api/users', ({ user }) => {
    requireRole(user, 'owner');
    const rows = db.prepare('SELECT * FROM users WHERE is_agent=0 ORDER BY role, name').all().map(publicUser);
    // v2.41: para el dueño, si ya tiene historial (entonces no se puede borrar, solo quitarle el acceso).
    if (!user.isPm && !user.isOffice) { const UD = require('./userdel'); for (const r of rows) r.in_use = UD.inUse(db, r.id); }
    return rows;
  });
  add('POST', '/api/users', ({ user, body }) => {
    requireRole(user, 'owner');
    const username = need(body.username, 'username', 40).toLowerCase();
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) fail(400, 'Username: letters, numbers, dot, dash only (min. 3)');
    if (db.prepare('SELECT 1 FROM users WHERE username=?').get(username)) fail(400, 'That username already exists');
    // v2.41: misma persona dos veces. Si ya hay alguien activo con el mismo nombre, se pregunta antes de crear.
    // (El mismo teléfono no frena: a veces una cuadrilla o la oficina comparten número. La lista sí lo marca como "¿Repetido?".)
    if (!body.confirm_same) {
      const same = require('./userdel').similar(db, { name: body.name });
      if (same.length) fail(409, `There is already someone with that name: ${same.slice(0, 3).map(u => `${u.name} (${u.username})`).join(', ')}. Is this a different person?`);
    }
    // Sin contraseña = invitación: la app inventa una temporal (vale 7 días) y al entrar la persona pone la suya.
    const invite = !body.password;
    if (!invite && !A.validPassword(body.password)) fail(400, 'Password must be at least 10 characters');
    if (invite) body.password = require('./recover').tempPassword();
    const role = oneOf(body.role, ['owner', 'pm', 'sales', 'worker', 'client', 'admin', 'accountant'], 'role');
    const lang = ['es', 'en'].includes(body.lang) ? body.lang : (role === 'client' ? 'en' : 'es');
    const id = db.prepare('INSERT INTO users(name,username,pass_hash,role,phone,trade,lang) VALUES(?,?,?,?,?,?,?)')
      .run(need(body.name, 'name', 80), username, A.hashPassword(body.password), role, str(body.phone, 40), str(body.trade, 80), lang).lastInsertRowid;
    pmFields(Number(id), body);
    if (body.trades) db.prepare('UPDATE users SET trades=? WHERE id=?').run(require('./trades').tradeList(body.trades), Number(id));
    if (role === 'worker' && body.pay_type) {
      const type = oneOf(body.pay_type, ['hora', 'sub'], 'payment method');
      db.prepare('UPDATE users SET pay_type=?, rate_cents=? WHERE id=?').run(type, type === 'hora' ? cents(body.rate_cents ?? 0, 'hourly pay') : 0, Number(id));
    }
    if (invite) db.prepare("UPDATE users SET must_change=1, temp_expires=datetime('now','+7 days') WHERE id=?").run(Number(id));
    if (body.request_id) db.prepare("UPDATE access_requests SET status='resuelto', resolved_by=?, resolved_at=datetime('now'), user_id=? WHERE id=? AND status='pendiente'").run(user.pmId || user.id, Number(id), intId(body.request_id));
    const out = publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(Number(id)));
    return invite ? { ...out, temp: body.password, expires_hours: 168 } : out;
  });
  // Límites del project manager y "relacionado con" (para que un PM no apruebe lo de su gente).
  const pmFields = (id, body) => {
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(id);
    // Herramientas extra además del papel (por ejemplo, un dueño que también vende).
    if ('tools' in body) {
      const list = (Array.isArray(body.tools) ? body.tools : String(body.tools || '').split(',')).map(x => String(x).trim()).filter(Boolean);
      const ok = list.filter(x => TOOLS.includes(x));
      if (ok.length !== list.length) fail(400, 'Unknown tool');
      const P = require('./roles').PERMS;
      if (ok.some(x => !P[x].includes(u.role))) fail(400, 'That permission is not for this position');
      db.prepare('UPDATE users SET tools=? WHERE id=?').run([...new Set(ok)].join(','), id);
    }
    if ('pm_all' in body && u.role === 'pm') db.prepare('UPDATE users SET pm_all=? WHERE id=?').run(body.pm_all ? 1 : 0, id);
    if ('pm_limit_cents' in body) db.prepare('UPDATE users SET pm_limit_cents=? WHERE id=?').run(cents(body.pm_limit_cents ?? 0, 'limit per expense'), id);
    if ('pm_month_cents' in body) db.prepare('UPDATE users SET pm_month_cents=? WHERE id=?').run(cents(body.pm_month_cents ?? 0, 'monthly limit'), id);
    if ('related_pm_id' in body) {
      const r = body.related_pm_id ? db.prepare("SELECT id FROM users WHERE id=? AND role='pm'").get(intId(body.related_pm_id)) : null;
      if (body.related_pm_id && !r) fail(400, 'That project manager does not exist');
      if (u.role !== 'worker' && body.related_pm_id) fail(400, 'Only a sub or worker can be related to a project manager');
      db.prepare('UPDATE users SET related_pm_id=? WHERE id=?').run(r ? r.id : null, id);
    }
  };
  add('PUT', '/api/users/:id', ({ user, body, params }) => {
    requireRole(user, 'owner');
    const id = intId(params.id);
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(id); if (!u) fail(404, 'Not found');
    const name = 'name' in body ? need(body.name, 'name', 80) : u.name;
    const phone = 'phone' in body ? str(body.phone, 40) : u.phone;
    const trade = 'trade' in body ? str(body.trade, 80) : u.trade;
    const active = 'active' in body ? (body.active ? 1 : 0) : u.active;
    const lang = 'lang' in body ? oneOf(body.lang, ['es', 'en'], 'language') : u.lang;
    if (u.role === 'owner' && !active) {
      const others = db.prepare("SELECT COUNT(*) n FROM users WHERE role='owner' AND active=1 AND id<>?").get(id).n;
      if (!others) fail(400, 'At least one active owner is required');
    }
    db.prepare('UPDATE users SET name=?, phone=?, trade=?, active=?, lang=? WHERE id=?').run(name, phone, trade, active, lang, id);
    if ('trades' in body) db.prepare('UPDATE users SET trades=? WHERE id=?').run(require('./trades').tradeList(body.trades), id);
    if (id === user.id && ('pm_limit_cents' in body || 'pm_month_cents' in body)) fail(403, 'Nobody can change their own limits');
    pmFields(id, body);
    if (body.password) {
      if (!A.validPassword(body.password)) fail(400, 'Password must be at least 10 characters');
      db.prepare('UPDATE users SET pass_hash=? WHERE id=?').run(A.hashPassword(body.password), id);
      if (id !== user.id) A.endAllSessions(db, id);
    }
    if (body.resetMfa && id !== user.id) db.prepare('UPDATE users SET totp_secret=NULL, totp_pending=NULL WHERE id=?').run(id);
    if (!active) A.endAllSessions(db, id);
    return publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(id));
  });

  // ===== panel del dueño =====
  add('GET', '/api/dashboard', ({ user }) => {
    requireRole(user, 'owner');
    const jobs = db.prepare("SELECT * FROM jobs WHERE status IN ('activo','cotizado','prospecto') ORDER BY start_date").all();
    const active = jobs.filter(j => j.status === 'activo').map(j => ({ id: j.id, client_name: j.client_name, project_type: j.project_type,
      end_date: j.end_date, money: money(db, j.id), progress: progress(db, j.id) }));
    const t = today();
    const weekEnd = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const tasksSoon = db.prepare(`SELECT t.id, t.title, t.status, t.planned_date, t.job_id, j.client_name, u.name assignee_name
      FROM tasks t JOIN jobs j ON j.id=t.job_id LEFT JOIN users u ON u.id=t.assignee_id
      WHERE j.status='activo' AND t.status<>'hecho' AND t.planned_date<>'' AND t.planned_date<=?
      ORDER BY t.planned_date LIMIT 50`).all(weekEnd).map(x => ({ ...x, overdue: x.planned_date < t }));
    const followUps = jobs.filter(j => ['prospecto', 'cotizado'].includes(j.status))
      .map(j => ({ id: j.id, client_name: j.client_name, client_phone: j.client_phone, status: j.status,
        follow_up_date: j.follow_up_date, quoted_cents: j.quoted_cents, due: !!j.follow_up_date && j.follow_up_date <= t }))
      .sort((a, b) => (a.follow_up_date || '9999').localeCompare(b.follow_up_date || '9999'));
    const sum = k => active.reduce((s, j) => s + j.money[k], 0);
    const yearStart = t.slice(0, 4) + '-01-01';
    const byCategory = db.prepare('SELECT category, SUM(amount_cents) total FROM expenses WHERE date>=? GROUP BY category').all(yearStart);
    const reworkYear = db.prepare("SELECT COALESCE(SUM(amount_cents),0) v FROM expenses WHERE category='retrabajo' AND date>=?").get(yearStart).v;
    const pendingCO = db.prepare(`SELECT c.id, c.job_id, c.description, c.price_cents, j.client_name FROM change_orders c
      JOIN jobs j ON j.id=c.job_id WHERE c.status='pendiente' ORDER BY c.date`).all();
    return { active, tasksSoon, followUps, pendingCO, byCategory, reworkYear, year: t.slice(0, 4),
      totals: { contract: sum('contract'), spent: sum('spent'), profit: sum('profit'), balanceDue: sum('balanceDue'), subsOwed: sum('subsOwed') } };
  });

  // ===== obras =====
  add('GET', '/api/jobs', ({ user }) => {
    requireRole(user, 'owner', 'worker', 'client');
    if (user.role === 'owner') {
      return db.prepare('SELECT * FROM jobs ORDER BY CASE status WHEN \'activo\' THEN 0 WHEN \'cotizado\' THEN 1 WHEN \'prospecto\' THEN 2 ELSE 3 END, id DESC').all()
        .map(j => ({ ...j, money: money(db, j.id), progress: progress(db, j.id) }));
    }
    const rows = user.role === 'client'
      ? db.prepare('SELECT * FROM jobs WHERE client_user_id=? ORDER BY id DESC').all(user.id)
      : db.prepare(`SELECT * FROM jobs WHERE id IN (SELECT job_id FROM tasks WHERE assignee_id=? UNION SELECT job_id FROM subs WHERE user_id=?)
          AND status NOT IN ('cancelado') ORDER BY id DESC`).all(user.id, user.id);
    return rows.map(j => ({ id: j.id, client_name: j.client_name, address: j.address, project_type: j.project_type,
      status: j.status, start_date: j.start_date, end_date: j.end_date, progress: progress(db, j.id),
      myOpenTasks: user.role === 'worker' ? db.prepare("SELECT COUNT(*) n FROM tasks WHERE job_id=? AND assignee_id=? AND status<>'hecho'").get(j.id, user.id).n : undefined }));
  });

  add('POST', '/api/jobs', ({ user, body }) => {
    requireRole(user, 'owner');
    const f = jobFields(body, false);
    checkJobPm(db, f.pm_id);
    return tx(db, () => {
      const cols = Object.keys(f);
      const id = Number(db.prepare(`INSERT INTO jobs(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`).run(...cols.map(k => f[k])).lastInsertRowid);
      // Tareas: la plantilla que se escogió (o la por defecto del tipo de obra). Sin plantilla, la obra queda en blanco.
      const T = require('./templates');
      const list = T.tasksForNewJob(db, body, f.project_type, fail);
      if (list.length) T.insertTasks(db, id, list, f.start_date || '');
      return { id, tasks: list.length };
    });
  });

  let catalogTitles = null;
  const CATALOG_TITLES = () => catalogTitles || (catalogTitles = new Set(require('./catalog').PROJECT_TYPES.flatMap(p => p.tasks.flatMap(t => [t[0], t[1]])).filter(Boolean)));
  add('GET', '/api/jobs/:id', ({ user, params }) => {
    requireRole(user, 'owner', 'worker', 'client');
    const job = jobOr404(db, user, intId(params.id));
    // v2.42: what people write (task names and notes, expense descriptions) is shown translated to the reader's language
    // by the AI (once, then saved). Template task names are already in both languages in the catalog: no AI for those.
    const T = require('./translate');
    const peopleText = d => {
      for (const x of d.tasks || []) { if (!CATALOG_TITLES().has(x.title)) T.addTr(db, x, 'title', user.lang); if (x.notes) T.addTr(db, x, 'notes', user.lang); }
      for (const x of d.expenses || []) if (x.description) T.addTr(db, x, 'description', user.lang);
      return d;
    };
    if (user.role === 'owner') return peopleText(jobForOwner(db, job));
    if (user.role === 'client') { const d = jobForClient(db, job);
      d.updates.forEach(u => T.addTr(db, u, 'note', user.lang)); d.changes.forEach(c => T.addTr(db, c, 'description', user.lang)); return peopleText(d); }
    return peopleText(jobForWorker(db, job, user));
  });

  add('PUT', '/api/jobs/:id', ({ user, params, body }) => {
    requireRole(user, 'owner');
    const job = jobOr404(db, user, intId(params.id));
    const f = jobFields(body, true);
    checkJobPm(db, f.pm_id);
    if ('client_user_id' in body) f.client_user_id = checkUserRef(db, body.client_user_id, 'client');
    if (f.status === 'terminado' && !('completed_date' in f) && !job.completed_date) f.completed_date = today();
    const cols = Object.keys(f);
    if (cols.length) db.prepare(`UPDATE jobs SET ${cols.map(k => k + '=?').join(',')} WHERE id=?`).run(...cols.map(k => f[k]), job.id);
    // Inicio y fin de obra se informan al cliente automáticamente.
    let upd = null;
    if (f.status && f.status !== job.status && ['activo', 'terminado'].includes(f.status)) {
      const after = db.prepare('SELECT * FROM jobs WHERE id=?').get(job.id);
      upd = S.clientUpdate(job.id, 'status', { status: f.status, end_date: after.end_date, warranty_until: warrantyUntil(after) });
    }
    return { ok: true, clientUpdateRow: upd ? updateRow(upd) : null, client: upd ? S.clientOf(job) : null };
  });

  add('DELETE', '/api/jobs/:id', ({ user, params, body }) => {
    requireRole(user, 'owner');
    const job = jobOr404(db, user, intId(params.id));
    if (str(body.confirm, 200) !== job.client_name) fail(400, 'To delete, type the client name exactly');
    const files = db.prepare('SELECT id, mime FROM files WHERE job_id=?').all(job.id);
    db.prepare('DELETE FROM jobs WHERE id=?').run(job.id);
    removeFileRows(db, files);
    return { ok: true };
  });

  // ===== tareas =====
  add('POST', '/api/jobs/:id/tasks', ({ user, params, body }) => {
    requireRole(user, 'owner');
    const job = jobOr404(db, user, intId(params.id));
    const max = db.prepare('SELECT COALESCE(MAX(position),0) m FROM tasks WHERE job_id=?').get(job.id).m;
    const pd = date(body.planned_date), pe = date(body.planned_end, 'end date');
    if (pe && (!pd || pe < pd)) fail(400, 'End date cannot be before the start date');
    const TR = require('./trades');
    const title = need(body.title, 'task', 200);
    const trade = 'trade' in body ? TR.tradeOk(body.trade) : (/inspec/i.test(title) ? '' : TR.guessTrade(title));
    const assignee = body.assignee_id != null && body.assignee_id !== '' ? taskAssignee(db, body.assignee_id, job.id) : require('./templates').crewFor(db, job.id)(trade);
    const id = db.prepare('INSERT INTO tasks(job_id,position,title,assignee_id,planned_date,planned_end,notes,trade) VALUES(?,?,?,?,?,?,?,?)')
      .run(job.id, max + 10, title, assignee, pd, pe, str(body.notes, 2000), trade).lastInsertRowid;
    require('./tasklog').log(db, user, { id: Number(id), job_id: job.id }, 'crear', `Task created: ${title}`); // UX-3
    return { id: Number(id) };
  });

  const taskOr404 = (user, id) => {
    const t = db.prepare('SELECT * FROM tasks WHERE id=?').get(intId(id));
    if (!t || !canSeeJob(db, user, t.job_id)) fail(404, 'Task not found');
    return t;
  };

  add('PUT', '/api/tasks/:id', ({ user, params, body }) => {
    requireRole(user, 'owner', 'worker');
    const t = taskOr404(user, params.id);
    const f = {};
    if (user.role === 'worker') {
      if (t.assignee_id !== user.id) fail(403, 'You can only update your own tasks');
      if ('status' in body) f.status = oneOf(body.status, ['pendiente', 'en_progreso', 'hecho'], 'status');
      if ('notes' in body) f.notes = str(body.notes, 2000);
      // v2.42.2: the sub says on which day they finished it (only when marking it done)
      if (f.status === 'hecho' && body.done_date) { f.done_date = date(body.done_date); if (f.done_date > localDay()) fail(400, 'The completion date cannot be in the future'); }
    } else {
      if ('title' in body) f.title = need(body.title, 'task', 200);
      if ('status' in body) f.status = oneOf(body.status, ['pendiente', 'en_progreso', 'hecho'], 'status');
      if ('assignee_id' in body) f.assignee_id = taskAssignee(db, body.assignee_id, t.job_id);
      if ('trade' in body) f.trade = require('./trades').tradeOk(body.trade);
      if ('planned_date' in body) f.planned_date = date(body.planned_date);
      if ('planned_end' in body) f.planned_end = date(body.planned_end, 'end date');
      if ('done_date' in body) f.done_date = date(body.done_date);
      if (f.done_date && f.done_date > localDay()) fail(400, 'The completion date cannot be in the future');
      if ('notes' in body) f.notes = str(body.notes, 2000);
    }
    const ps = 'planned_date' in f ? f.planned_date : t.planned_date, pe = 'planned_end' in f ? f.planned_end : t.planned_end;
    if (pe && (!ps || pe < ps)) fail(400, 'End date cannot be before the start date');
    // Fase 5: no se cierra ni se forra sin el rough-in confirmado con foto y sin pasar la inspección de rough.
    if (f.status && f.status !== 'pendiente' && t.status === 'pendiente' || (f.status === 'hecho' && t.status !== 'hecho')) {
      const RI = require('./roughin'); const b = RI.blockers(db, t);
      if (b) {
        const canOverride = user.role === 'owner' && !user.isPm && !user.is_agent;
        const why = str(body.override_reason, 200).trim();
        if (!(canOverride && why.length >= 3)) fail(409, `Cannot close yet. Missing: ${RI.blockText(b, 'en')}.`, { roughin: b, canOverride, text_es: `No se puede cerrar todavía. Falta: ${RI.blockText(b, 'es')}.` });
        db.prepare("INSERT INTO audit_log(user_id,action,entity,entity_id,job_id,summary,reason) VALUES(?,'editar','rough-in',?,?,?,?)").run(user.id, t.id, t.job_id, `Allowed to close without finishing: ${RI.blockText(b, 'en')} (${t.title})`, why);
      }
    }
    // UX-1: an inspection closes with its result, not with "Done".
    if (f.status === 'hecho' && t.status !== 'hecho' && require('./inspections').isInspection(t)) {
      if (user.role === 'worker') fail(403, 'Only an owner or the PM records the result of an inspection');
      const pr = db.prepare("SELECT id, status FROM permits WHERE task_id=? AND kind='inspeccion' ORDER BY id DESC").get(t.id);
      if (pr && pr.status === 'rechazado') fail(409, 'This inspection did not pass. Record the result of the reinspection instead', { inspection_failed: true, permit_id: pr.id });
      // Grok/ChatGPT: never passed in silence. With a Permits row the result is recorded there; without one, the request has to say it passed.
      if (pr && pr.status !== 'aprobado' && body.inspection_result !== 'paso') fail(409, 'Record the city inspection result as Passed in Permits & Inspections before closing this task.', { inspection_result_required: true, permit_id: pr.id });
      if (!pr && body.inspection_result !== 'paso') fail(409, 'Say whether the inspection passed', { inspection_result_required: true });
    }
    if (f.status === 'hecho' && !('done_date' in f) && !t.done_date) f.done_date = localDay();
    if (f.status && f.status !== 'hecho') f.done_date = '';
    const cols = Object.keys(f);
    const TL = require('./tasklog'), dd = TL.diff(db, t, f); // UX-3: what changed, before saving
    if (cols.length) db.prepare(`UPDATE tasks SET ${cols.map(k => k + '=?').join(',')} WHERE id=?`).run(...cols.map(k => f[k]), t.id);
    if (cols.length) require('./history').taskChange(db, user, t, f);
    if (dd.text) TL.log(db, user, t, 'editar', `${t.title}: ${dd.text}`, dd.before, dd.after);
    // Una inspección marcada hecha = pasó: su renglón de Permisos queda aprobado y se avisa a subs y cliente lo que sigue.
    if (f.status === 'hecho' && t.status !== 'hecho' && user.role === 'owner' && require('./inspections').isInspection(t)) {
      db.prepare("UPDATE permits SET status='aprobado', result_at=COALESCE(NULLIF(result_at,''), ?) WHERE task_id=? AND kind='inspeccion' AND status NOT IN ('aprobado','rechazado')").run(f.done_date || localDay(), t.id); // UX-1: a failed one never turns into passed
      const n = require('./inspections').passed(db, t.id);
      if (n) return { ok: true, inspection: n };
    }
    return { ok: true };
  });

  // UX-3: the history of one task (owner and PM).
  add('GET', '/api/tasks/:id/history', ({ user, params }) => {
    requireRole(user, 'owner');
    const t = taskOr404(user, params.id);
    return require('./tasklog').history(db, t.id);
  });
  add('POST', '/api/tasks/:id/move', ({ user, params, body }) => {
    requireRole(user, 'owner');
    const t = taskOr404(user, params.id);
    const list = db.prepare('SELECT id FROM tasks WHERE job_id=? ORDER BY position, id').all(t.job_id).map(r => r.id);
    const i = list.indexOf(t.id), j = i + (body.dir === 'up' ? -1 : 1);
    if (j < 0 || j >= list.length) return { ok: true };
    [list[i], list[j]] = [list[j], list[i]];
    tx(db, () => { const up = db.prepare('UPDATE tasks SET position=? WHERE id=?'); list.forEach((id, k) => up.run((k + 1) * 10, id)); });
    require('./tasklog').log(db, user, t, 'mover', `${t.title}: moved ${body.dir === 'up' ? 'up' : 'down'} (place ${i + 1} → ${j + 1})`); // UX-3
    return { ok: true };
  });

  add('DELETE', '/api/tasks/:id', ({ user, params }) => {
    requireRole(user, 'owner');
    const t = taskOr404(user, params.id);
    const files = db.prepare('SELECT id, mime FROM files WHERE task_id=?').all(t.id);
    db.prepare('DELETE FROM tasks WHERE id=?').run(t.id);
    removeFileRows(db, files);
    require('./tasklog').log(db, user, t, 'borrar', `Task deleted: ${t.title}${files.length ? ` (with ${files.length} photos)` : ''}`, { title: t.title, status: t.status, planned_date: t.planned_date, assignee_id: t.assignee_id }); // UX-3
    return { ok: true };
  });

  // ===== fotos de avance =====
  add('POST', '/api/jobs/:id/photos', ({ user, params, body }) => {
    requireRole(user, 'owner', 'worker');
    const job = jobOr404(db, user, intId(params.id));
    let taskId = null;
    if (body.task_id) {
      const t = taskOr404(user, body.task_id);
      if (t.job_id !== job.id) fail(400, 'That task is not part of this job');
      taskId = t.id;
    }
    const f = saveImage(db, user, { dataUrl: body.dataUrl, jobId: job.id, taskId, kind: 'photo', caption: body.caption });
    const trade = require('./trades').tradeOk(body.trade);
    if (trade) db.prepare('UPDATE files SET trade=? WHERE id=?').run(trade, f.id);
    return { ...f, trade };
  });

  // Cambiar la etapa, el trade o el comentario de una foto (el sub solo las suyas).
  add('PUT', '/api/files/:id/tag', ({ user, params, body }) => {
    requireRole(user, 'owner', 'worker');
    const f = db.prepare('SELECT * FROM files WHERE id=?').get(str(params.id, 64));
    if (!f || f.kind !== 'photo' || !canSeeJob(db, user, f.job_id)) fail(404, 'Not found');
    if (user.role === 'worker' && f.created_by !== user.id) fail(403, 'You can only change your own photos');
    let taskId = f.task_id;
    if ('task_id' in body) {
      taskId = body.task_id ? taskOr404(user, body.task_id).id : null;
      if (taskId && db.prepare('SELECT job_id FROM tasks WHERE id=?').get(taskId).job_id !== f.job_id) fail(400, 'That task is not part of this job');
    }
    const trade = 'trade' in body ? require('./trades').tradeOk(body.trade) : f.trade;
    const caption = 'caption' in body ? str(body.caption, 200) : f.caption;
    db.prepare('UPDATE files SET task_id=?, trade=?, caption=? WHERE id=?').run(taskId, trade, caption, f.id);
    return { ok: true, id: f.id, task_id: taskId, trade, caption };
  });

  add('DELETE', '/api/files/:id', ({ user, params }) => {
    requireRole(user, 'owner', 'worker');
    const f = db.prepare('SELECT * FROM files WHERE id=?').get(str(params.id, 64));
    if (!f || !canSeeJob(db, user, f.job_id)) fail(404, 'Not found');
    if (user.role === 'worker' && (f.created_by !== user.id || f.kind !== 'photo')) fail(403, 'You can only delete your own photos');
    if (user.isPm && f.kind === 'receipt') fail(403, 'Receipts are proof: only the owners delete them');
    if (f.msg_id) fail(400, 'Case photos cannot be deleted: they are part of the record');
    db.prepare('DELETE FROM files WHERE id=?').run(f.id);
    removeFileRows(db, [f]);
    return { ok: true };
  });

  // ===== gastos =====
  function expenseFields(b, jobId) {
    const f = {
      date: needDate(b.date || today(), 'fecha'),
      category: oneOf(b.category, require('./lists').keys(db, 'gasto'), 'categoría'),
      description: need(b.description, 'what was bought', 300),
      vendor: str(b.vendor, 120),
      bought_by: str(b.bought_by, 80),
      amount_cents: cents(b.amount_cents, 'amount'),
      sub_id: null,
      reimburse: b.reimburse === true || b.reimburse === 'si' || b.reimburse === 1 ? 1 : 0,
      ticket: str(b.ticket, 40),
      pay_method: b.pay_method ? oneOf(b.pay_method, require('./lists').keys(db, 'pago'), 'forma de pago') : '',
    };
    if (f.pay_method === 'propio') f.reimburse = 1;
    if (f.amount_cents === 0) fail(400, 'Amount must be greater than zero');
    if (b.sub_id) {
      const s = db.prepare('SELECT id FROM subs WHERE id=? AND job_id=?').get(Number(b.sub_id), jobId);
      if (!s) fail(400, 'Subcontractor not valid for this job');
      f.sub_id = s.id; f.category = 'subcontratistas';
    }
    return f;
  }

  add('POST', '/api/jobs/:id/expenses', ({ user, params, body }) => {
    requireRole(user, 'owner', 'worker');
    const job = jobOr404(db, user, intId(params.id));
    const f = expenseFields(body, job.id);
    if (user.role === 'worker') { f.sub_id = null; if (f.category === 'subcontratistas') fail(400, 'Category not allowed'); if (!f.bought_by) f.bought_by = user.name; }
    // UX-2: a payment to a sub always says which sub. Without it, it was saved loose and the sub showed $0 paid.
    if (f.category === 'subcontratistas' && !f.sub_id) fail(400, 'Pick which sub this payment is for (or record it in the Subs tab)');
    // El mismo número de ticket de la misma tienda no entra dos veces (solo un dueño lo pasa, con motivo).
    if (f.ticket) {
      const R = require('./receipts'), tk = R.tkey(f.ticket), vk = R.vkey(f.vendor);
      const hit = db.prepare("SELECT ticket, vendor, date FROM expenses WHERE ticket<>''").all().find(x => R.tkey(x.ticket) === tk && (!vk || !R.vkey(x.vendor) || R.vkey(x.vendor) === vk))
        || db.prepare('SELECT ticket, vendor, date FROM receipts WHERE ticket_key=?').all(tk).find(x => !vk || !R.vkey(x.vendor) || R.vkey(x.vendor) === vk);
      if (hit && !(user.role === 'owner' && !user.isPm && !user.is_agent && str(body.dup_reason, 300).length >= 3))
        fail(409, `That ticket is already recorded: ${hit.vendor || f.vendor} #${hit.ticket} on ${hit.date}.`, { duplicate: hit, canOverride: user.role === 'owner' && !user.isPm && !user.is_agent });
    }
    return tx(db, () => {
      const id = Number(db.prepare(`INSERT INTO expenses(job_id,date,category,description,vendor,bought_by,amount_cents,sub_id,created_by,reimburse,ticket,pay_method)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(job.id, f.date, f.category, f.description, f.vendor, f.bought_by, f.amount_cents, f.sub_id, user.id, f.reimburse, f.ticket, f.pay_method).lastInsertRowid);
      if (user.role === 'worker') require('./review').mark(db, id);
      if (f.sub_id) require('./subpay').linkExpense(db, id); // UX-2: it counts as paid to the sub right away
      if (body.receipt) saveImage(db, user, { dataUrl: body.receipt, jobId: job.id, expenseId: id, kind: 'receipt', allowPdf: true });
      return { id };
    });
  });

  const expenseOr404 = (user, id) => {
    const e = db.prepare('SELECT * FROM expenses WHERE id=?').get(intId(id)); if (!e) fail(404, 'Not found');
    jobOr404(db, user, e.job_id); return e;
  };
  add('PUT', '/api/expenses/:id', ({ user, params, body }) => {
    requireRole(user, 'owner');
    const e = expenseOr404(user, params.id);
    const f = expenseFields({ ...e, ...body }, e.job_id);
    // UX-2: a new sub payment made by editing needs its sub (old loose ones can still be edited as they are).
    if (f.category === 'subcontratistas' && !f.sub_id && e.category !== 'subcontratistas') fail(400, 'Pick which sub this payment is for (or record it in the Subs tab)');
    db.prepare('UPDATE expenses SET date=?,category=?,description=?,vendor=?,bought_by=?,amount_cents=?,sub_id=?,ticket=?,pay_method=? WHERE id=?')
      .run(f.date, f.category, f.description, f.vendor, f.bought_by, f.amount_cents, f.sub_id, f.ticket, f.pay_method, e.id);
    require('./subpay').linkExpense(db, e.id); // UX-2: keep the sub payment row in step with the expense (sub, date, amount)
    if (body.receipt) saveImage(db, user, { dataUrl: body.receipt, jobId: e.job_id, expenseId: e.id, kind: 'receipt', allowPdf: true });
    return { ok: true };
  });
  add('DELETE', '/api/expenses/:id', ({ user, params }) => {
    requireRole(user, 'owner');
    const e = expenseOr404(user, params.id);
    const doc = db.prepare('SELECT number FROM sub_docs WHERE expense_id=?').get(e.id);
    if (doc) fail(400, 'This expense comes from a sub\'s approved invoice; it can\'t be deleted here');
    const files = db.prepare('SELECT id, mime FROM files WHERE expense_id=?').all(e.id);
    db.prepare('DELETE FROM expenses WHERE id=?').run(e.id);
    removeFileRows(db, files);
    return { ok: true };
  });

  add('GET', '/api/expenses', ({ user, query }) => {
    requireRole(user, 'owner');
    const from = date(query.get('from')) || '0000-01-01', to = date(query.get('to')) || '9999-12-31';
    const cat = query.get('category');
    const rows = db.prepare(`SELECT e.*, j.client_name, s.name sub_name,
      (SELECT json_array_length(sc.data, '$.lines') FROM scans sc WHERE (sc.expense_id=e.id OR sc.id=(SELECT r2.scan_id FROM receipts r2 WHERE r2.id=e.receipt_id)) AND json_valid(sc.data) ORDER BY sc.id DESC LIMIT 1) items_n FROM expenses e JOIN jobs j ON j.id=e.job_id
      LEFT JOIN subs s ON s.id=e.sub_id WHERE e.date BETWEEN ? AND ? ${cat ? 'AND e.category=?' : ''}
      ORDER BY e.date DESC, e.id DESC`).all(...[from, to, ...(cat ? [oneOf(cat, require('./lists').keys(db, 'gasto'), 'categoría')] : [])]);
    return rows;
  });

  // v2.38: desglose del ticket de un gasto (lo que leyó la AI: cada artículo con cantidad y precio).
  add('GET', '/api/expenses/:id/items', ({ user, params }) => {
    requireRole(user, 'owner');
    const e = db.prepare('SELECT id, job_id, vendor, date, amount_cents, subtotal_cents, tax_cents, ticket, receipt_id FROM expenses WHERE id=?').get(intId(params.id));
    if (!e || !canSeeJob(db, user, e.job_id)) fail(404, 'Expense not found');
    const sc = db.prepare('SELECT data FROM scans WHERE expense_id=? OR id=(SELECT scan_id FROM receipts WHERE id=?) ORDER BY id DESC LIMIT 1').get(e.id, e.receipt_id || 0);
    let d = null; try { d = sc ? JSON.parse(sc.data) : null; } catch { d = null; }
    const rc = e.receipt_id ? db.prepare('SELECT total_cents, tax_cents FROM receipts WHERE id=?').get(e.receipt_id) : null;
    const { receipt_id, ...rest } = e; void receipt_id;
    return { ...rest, ticket_total_cents: rc ? rc.total_cents : e.amount_cents, ticket_tax_cents: rc ? rc.tax_cents : e.tax_cents, lines: (d && Array.isArray(d.lines)) ? d.lines : [] };
  });

  // ===== subcontratistas por obra =====
  // Subs ya registrados (en otras obras o con usuario), para escoger y rellenar el formulario. Sin montos.
  add('GET', '/api/subs/known', ({ user }) => {
    requireRole(user, 'owner');
    const out = new Map();
    const key = r => r.user_id ? 'u' + r.user_id : 'n' + String(r.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    for (const r of db.prepare("SELECT s.name, s.trade, s.trades, s.notes, s.user_id, s.job_id, j.client_name FROM subs s JOIN jobs j ON j.id=s.job_id ORDER BY s.id DESC").all()) {
      const k = key(r);
      if (!out.has(k)) out.set(k, { key: k, name: r.name, trade: r.trade || '', trades: r.trades ? r.trades.split(',').filter(Boolean) : [], notes: r.notes || '', user_id: r.user_id || null, jobs: 0, last_job: r.client_name });
      out.get(k).jobs++;
    }
    for (const u of db.prepare("SELECT id, name, trade, trades FROM users WHERE role='worker' AND active=1 AND is_agent=0").all()) {
      const k = 'u' + u.id, cur = out.get(k);
      const ut = u.trades ? String(u.trades).split(',').filter(Boolean) : [];
      if (cur) { if (!cur.trades.length) cur.trades = ut; if (!cur.trade) cur.trade = u.trade || ''; }
      else out.set(k, { key: k, name: u.name, trade: u.trade || '', trades: ut, notes: '', user_id: u.id, jobs: 0, last_job: '' });
    }
    return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
  });
  add('POST', '/api/jobs/:id/subs', ({ user, params, body }) => {
    requireRole(user, 'owner');
    const job = jobOr404(db, user, intId(params.id));
    const uid = checkUserRef(db, body.user_id, 'worker');
    // v2.49: the same person twice on a job. Same name added by name only → tie that row to the user instead.
    // Same name (or same app user) already on the job → ask before adding again (it can be a second trade).
    if (!body.confirm_same) {
      const SR = require('./subrow'), name = need(body.name, 'name', 120);
      const rows = db.prepare('SELECT id, name, user_id, trade FROM subs WHERE job_id=?').all(job.id);
      const unl = uid && rows.find(r => !r.user_id && SR.norm(r.name) === SR.norm(name));
      if (unl) fail(409, `${unl.name} is already on this job, added by name only. Open it with ✎ and choose their app user instead of adding them again.`);
      // a second contract of the same person with another trade is fine; the same trade again is asked first
      const tr = SR.norm(body.trade);
      const same = rows.find(r => ((uid && r.user_id === uid) || SR.norm(r.name) === SR.norm(name)) && SR.norm(r.trade) === tr);
      if (same) fail(409, `${same.name} is already on this job. Add them again only if it is a second contract (another trade).`);
    }
    // Trades que hace en esta obra: los que se marcan, o los de su usuario.
    const trades = require('./trades').tradeList('trades' in body ? body.trades : (uid ? (db.prepare('SELECT trades FROM users WHERE id=?').get(uid) || {}).trades : ''));
    const id = db.prepare('INSERT INTO subs(job_id,name,trade,agreed_cents,user_id,notes,trades) VALUES(?,?,?,?,?,?,?)')
      .run(job.id, need(body.name, 'name', 120), str(body.trade, 120), cents(body.agreed_cents ?? 0, 'agreed total'),
        uid, str(body.notes, 1000), trades).lastInsertRowid;
    // Las tareas sin asignar de sus trades le tocan solas (si es el único crew de la obra con ese trade).
    let assigned = 0;
    if (uid && trades) {
      const crew = require('./templates').crewFor(db, job.id);
      for (const k of trades.split(',')) if (crew(k) === uid) assigned += Number(db.prepare("UPDATE tasks SET assignee_id=? WHERE job_id=? AND trade=? AND assignee_id IS NULL AND status<>'hecho'").run(uid, job.id, k).changes);
    }
    return { id: Number(id), assigned };
  });
  const subOr404 = (user, id) => {
    const s = db.prepare('SELECT * FROM subs WHERE id=?').get(intId(id)); if (!s) fail(404, 'Not found');
    jobOr404(db, user, s.job_id); return s;
  };
  add('PUT', '/api/subs/:id', ({ user, params, body }) => {
    requireRole(user, 'owner');
    const s = subOr404(user, params.id);
    db.prepare('UPDATE subs SET name=?, trade=?, agreed_cents=?, user_id=?, notes=? WHERE id=?').run(
      'name' in body ? need(body.name, 'name', 120) : s.name, 'trade' in body ? str(body.trade, 120) : s.trade,
      'agreed_cents' in body ? cents(body.agreed_cents, 'agreed total') : s.agreed_cents,
      'user_id' in body ? checkUserRef(db, body.user_id, 'worker') : s.user_id, 'notes' in body ? str(body.notes, 1000) : s.notes, s.id);
    if ('trades' in body) db.prepare('UPDATE subs SET trades=? WHERE id=?').run(require('./trades').tradeList(body.trades), s.id);
    return { ok: true };
  });
  // v2.49: join a repeated row of the same person into the other one (both owners approve it: guard.js)
  add('POST', '/api/subs/:id/merge', ({ user, params, body }) => {
    requireRole(user, 'owner');
    if (user.isPm || user.officeId || user.is_agent) fail(403, 'Only the owners can do this');
    const from = subOr404(user, params.id), into = db.prepare('SELECT * FROM subs WHERE id=? AND job_id=?').get(intId(body.into), from.job_id);
    if (!into || into.id === from.id) fail(400, 'Choose the row that stays');
    const SR = require('./subrow');
    if (!SR.sameAs([from, into]).size) fail(400, 'These two rows are not the same person');
    if (from.user_id && into.user_id && from.user_id !== into.user_id) fail(400, 'These two rows are not the same person');
    const L = (db.prepare("SELECT value FROM meta WHERE key='lock_date'").get() || {}).value || '';
    if (L && (db.prepare('SELECT 1 FROM sub_payments WHERE sub_id=? AND date<=?').get(from.id, L) || db.prepare('SELECT 1 FROM expenses WHERE sub_id=? AND date<=?').get(from.id, L)))
      fail(423, `Period closed through ${L}: nothing dated on or before it can be created, changed or deleted.`);
    return tx(db, () => ({ ok: true, moved: SR.merge(db, from, into, user.id) }));
  });
  add('DELETE', '/api/subs/:id', ({ user, params }) => {
    requireRole(user, 'owner');
    const s = subOr404(user, params.id);
    if (db.prepare('SELECT 1 FROM expenses WHERE sub_id=?').get(s.id) || db.prepare('SELECT 1 FROM sub_payments WHERE sub_id=?').get(s.id)) fail(400, 'There are payments recorded; delete them first');
    if (db.prepare('SELECT 1 FROM sub_docs WHERE sub_id=? AND sub_user_id IS NULL').get(s.id)) fail(400, 'This sub has invoices made in their name: it cannot be deleted');
    db.prepare('DELETE FROM subs WHERE id=?').run(s.id);
    return { ok: true };
  });

  // ===== change orders (Fase 4: código, estado, trabajo hecho; facturar y PDF en billing.js) =====
  const CO = require('./changeorders');
  const CF = require('./coflow').create(db);
  // v2.45: which line item a change order goes to: 'new' = a new line item (made when it is approved), a line item of the job, or none
  const coLine = (jobId, body, cur = {}) => {
    if (!('line_choice' in body)) return { line_id: cur.line_id ?? null, new_line: cur.new_line || 0 };
    const v = body.line_choice;
    if (v === 'new') return { line_id: cur.new_line && cur.line_id ? cur.line_id : null, new_line: 1 };
    if (v === '' || v === null || v === undefined) return { line_id: null, new_line: 0 };
    const l = db.prepare('SELECT id FROM job_lines WHERE id=? AND job_id=?').get(Number(v), jobId);
    if (!l) fail(400, 'That line item is not on this job');
    return { line_id: l.id, new_line: 0 };
  };
  const coCode = (jobId, body, cur) => {
    if (body.code && CO.cleanCode(body.code)) {
      const code = CO.cleanCode(body.code);
      if (db.prepare('SELECT 1 FROM change_orders WHERE job_id=? AND code=? AND id<>?').get(jobId, code, cur ? cur.id : 0)) fail(409, 'There is already a change order with that code on this job');
      return code;
    }
    return cur && cur.code && !('category' in body) ? cur.code : CO.nextCode(db, jobId, body.category || (cur && cur.category) || 'CO');
  };
  add('POST', '/api/jobs/:id/changes', ({ user, params, body }) => {
    requireRole(user, 'owner');
    const job = jobOr404(db, user, intId(params.id));
    const status = oneOf(body.status || 'pendiente', ['pendiente', 'aprobado', 'rechazado'], 'status');
    const category = CO.PREFIX.has(String(body.category || '').toUpperCase()) ? String(body.category).toUpperCase() : 'CO';
    const id = db.prepare("INSERT INTO change_orders(job_id,date,description,cost_cents,price_cents,status,code,category,approved_at) VALUES(?,?,?,?,?,?,?,?,?)")
      .run(job.id, needDate(body.date || today(), 'fecha'), need(body.description, 'what changed', 2000),
        cents(body.cost_cents ?? 0, 'cost', { allowNegative: true }), cents(body.price_cents ?? 0, 'price', { allowNegative: true }),
        status, coCode(job.id, { ...body, category }), category, status === 'aprobado' ? today() : '').lastInsertRowid;
    // v2.45: a new change order is internal (the client does not see it) until an owner sends it.
    // One recorded as already approved (signed on paper) is visible, as before.
    const ln = coLine(job.id, body);
    db.prepare('UPDATE change_orders SET line_id=?, new_line=? WHERE id=?').run(ln.line_id, ln.new_line, Number(id));
    if (status === 'aprobado') CF.onApproved(Number(id), user.pmId || user.id);
    const co = db.prepare('SELECT * FROM change_orders WHERE id=?').get(Number(id));
    const upd = co.status === 'aprobado' ? S.clientUpdate(job.id, 'change_order', { description: co.description, price: co.price_cents, code: co.code }) : null;
    return { id: Number(id), code: co.code, clientUpdateRow: upd ? updateRow(upd) : null, client: upd ? S.clientOf(job) : null };
  });
  const coOr404 = (user, id) => {
    const c = db.prepare('SELECT * FROM change_orders WHERE id=?').get(intId(id)); if (!c) fail(404, 'Not found');
    jobOr404(db, user, c.job_id); return c;
  };
  add('PUT', '/api/changes/:id', ({ user, params, body }) => {
    requireRole(user, 'owner');
    const c = coOr404(user, params.id); const b = { ...c, ...body };
    if (c.invoice_number && ['price_cents', 'status'].some(k => k in body && String(body[k]) !== String(c[k]))) fail(423, 'This change order is already invoiced: void the invoice before changing the amount or status');
    const category = 'category' in body ? (CO.PREFIX.has(String(body.category || '').toUpperCase()) ? String(body.category).toUpperCase() : 'CO') : c.category;
    const status = oneOf(b.status, ['pendiente', 'aprobado', 'rechazado'], 'status');
    db.prepare('UPDATE change_orders SET date=?, description=?, cost_cents=?, price_cents=?, status=?, code=?, category=?, approved_at=? WHERE id=?').run(
      needDate(b.date, 'date'), need(b.description, 'what changed', 2000), cents(b.cost_cents, 'cost', { allowNegative: true }),
      cents(b.price_cents, 'price', { allowNegative: true }), status, coCode(c.job_id, { ...body, ...('category' in body && !body.code ? { category } : {}) }, c), category,
      status === 'aprobado' ? (c.approved_at || today()) : '', c.id);
    const ln = coLine(c.job_id, body, c);
    db.prepare('UPDATE change_orders SET line_id=?, new_line=? WHERE id=?').run(ln.line_id, ln.new_line, c.id);
    // v2.45: approved → its new line item and the sub's change order; turned down → the sub's change order
    if (status === 'aprobado' && c.status !== 'aprobado') CF.onApproved(c.id, user.pmId || user.id);
    if (status === 'rechazado' && c.status !== 'rechazado') CF.onRejected(c.id, user.pmId || user.id);
    // Un change order recién aprobado se informa al cliente.
    const co = db.prepare('SELECT * FROM change_orders WHERE id=?').get(c.id);
    let upd = null;
    if (co.status === 'aprobado' && c.status !== 'aprobado') upd = S.clientUpdate(c.job_id, 'change_order', { description: co.description, price: co.price_cents, code: co.code });
    const job = db.prepare('SELECT * FROM jobs WHERE id=?').get(c.job_id);
    return { ok: true, code: co.code, clientUpdateRow: upd ? updateRow(upd) : null, client: upd ? S.clientOf(job) : null };
  });
  // Trabajo del CO hecho (o no). No es dinero: lo marca un dueño o el PM de la obra. Si ya toca cobrarlo, avisa.
  add('POST', '/api/changes/:id/done', ({ user, params, body }) => {
    requireRole(user, 'owner');
    const c = coOr404(user, params.id);
    const done = body.done !== false;
    db.prepare('UPDATE change_orders SET done_at=? WHERE id=?').run(done ? (date(body.date) || today()) : '', c.id);
    db.prepare("INSERT INTO audit_log(user_id,action,entity,entity_id,job_id,summary) VALUES(?,'editar','change order',?,?,?)").run(user.pmId || user.id, c.id, c.job_id, `Change order ${c.code}: trabajo ${done ? 'hecho' : 'no hecho'}`);
    const b = require('./billing').billing(db, c.job_id).change_orders.find(x => x.id === c.id);
    if (done && b && b.state === 'aprobado' && b.price_cents > 0) {
      const j = db.prepare('SELECT client_name FROM jobs WHERE id=?').get(c.job_id);
      require('./push').notify(db, require('./push').owners(db), 'bill_ready', { x: `Change order ${c.code}`, job: j.client_name, n: '$' + (b.left_cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2 }) }, `#/obra/${c.job_id}/cambios`);
    }
    return { ok: true, change_order: b };
  });
  // v2.45: "Send to the client". Only an owner (not a PM, office or agent). From $1,000 on, both owners (guard.js).
  add('POST', '/api/changes/:id/send', ({ user, params }) => {
    requireRole(user, 'owner');
    if (user.isPm || user.officeId || user.is_agent) fail(403, 'Only the owners can do this');
    const c = coOr404(user, params.id);
    if (c.status !== 'pendiente') fail(400, 'Only a pending change order can be sent to the client');
    if (c.sent_at) fail(400, 'This change order was already sent to the client');
    if (!(c.price_cents > 0)) fail(400, 'Enter the price for the client before sending it');
    CF.send(c, user);
    return { ok: true, change_order: db.prepare('SELECT * FROM change_orders WHERE id=?').get(c.id) };
  });
  // v2.45: "Authorized to start before the signature" (urgent work). The company pays the sub even if the client says no.
  add('POST', '/api/changes/:id/early', ({ user, params }) => {
    requireRole(user, 'owner');
    if (user.isPm || user.officeId || user.is_agent) fail(403, 'Only the owners can do this');
    const c = coOr404(user, params.id);
    if (c.status !== 'pendiente') fail(400, 'Only a pending change order can be authorized to start');
    if (c.early_ok_at) fail(400, 'It was already authorized to start');
    CF.earlyOk(c, user);
    return { ok: true, change_order: db.prepare('SELECT * FROM change_orders WHERE id=?').get(c.id) };
  });
  add('DELETE', '/api/changes/:id', ({ user, params }) => {
    requireRole(user, 'owner');
    const c = coOr404(user, params.id);
    if (c.invoice_number) fail(423, 'This change order is already invoiced: void the invoice before deleting it');
    if (db.prepare('SELECT 1 FROM payments WHERE co_id=?').get(c.id)) fail(400, 'It has client payments applied; delete them first');
    db.prepare('DELETE FROM change_orders WHERE id=?').run(c.id);
    return { ok: true };
  });

  // ===== pagos del cliente =====
  add('POST', '/api/jobs/:id/payments', ({ user, params, body }) => {
    requireRole(user, 'owner');
    const job = jobOr404(db, user, intId(params.id));
    const amount = cents(body.amount_cents, 'amount'); if (!amount) fail(400, 'Amount must be greater than zero');
    // Fase 4: el pago se puede aplicar a un change order aprobado de esta obra.
    let coId = null;
    if (body.co_id) {
      const c = db.prepare('SELECT * FROM change_orders WHERE id=? AND job_id=?').get(intId(body.co_id), job.id);
      if (!c || c.status !== 'aprobado') fail(400, 'That change order is not from this job or is not approved');
      coId = c.id;
    }
    const id = db.prepare('INSERT INTO payments(job_id,date,amount_cents,method,note,co_id) VALUES(?,?,?,?,?,?)')
      .run(job.id, needDate(body.date || today(), 'fecha'), amount, str(body.method, 40), str(body.note, 300), coId).lastInsertRowid;
    return { id: Number(id) };
  });
  add('DELETE', '/api/payments/:id', ({ user, params }) => {
    requireRole(user, 'owner');
    const p = db.prepare('SELECT * FROM payments WHERE id=?').get(intId(params.id)); if (!p) fail(404, 'Not found');
    jobOr404(db, user, p.job_id);
    db.prepare('DELETE FROM payments WHERE id=?').run(p.id);
    return { ok: true };
  });

  // ===== respaldo =====
  add('GET', '/api/backup', ({ user }) => {
    requireRole(user, 'owner');
    const file = path.join(db.dataDir, 'backups', `descarga-${Date.now()}.db`);
    backup(db, file);
    return { $file: file, $name: `elevated-respaldo-${today()}.db`, $deleteAfter: true };
  });
  // v2.38: respaldo completo, fuera de Render (Google Drive) y restaurar. Solo los dueños de verdad.
  const BK = require('./backups');
  const realOwner = user => { requireRole(user, 'owner'); if (user.isPm || user.isOffice || user.is_agent) fail(403, 'Only the owners can do this'); };
  add('GET', '/api/backup/full', ({ user }) => {
    realOwner(user);
    const file = path.join(db.dataDir, 'backups', `completo-${Date.now()}.zip`);
    try { BK.fullZip(db, file); } catch (e) { try { fs.unlinkSync(file); } catch { /* */ } fail(e.status || 500, e.message); }
    return { $file: file, $name: `respaldo-completo-${BK.companyKey(db)}-${today()}.zip`, $deleteAfter: true };
  });
  add('GET', '/api/backups/status', ({ user }) => { realOwner(user); return BK.status(db); });
  add('POST', '/api/backups/offsite', async ({ user }) => {
    realOwner(user);
    if (!BK.driveOn()) fail(400, 'The Google Drive backup is not set up (GOOGLE_SERVICE_ACCOUNT_JSON and GOOGLE_BACKUP_FOLDER_ID are missing in Render)');
    try { return await BK.offsiteNow(db, opts.driveFetch); } catch (e) { fail(e.status || 502, e.message); }
  });
  add('GET', '/api/backups/drive', async ({ user }) => {
    realOwner(user);
    if (!BK.driveOn()) return [];
    try { return await BK.driveList(opts.driveFetch, BK.companyKey(db)); } catch (e) { fail(502, e.message); }
  });
  add('POST', '/api/backups/upload', ({ user, body }) => {
    realOwner(user);
    const m = /^data:[^;,]*;base64,(.+)$/s.exec(String(body.file || ''));
    if (!m) fail(400, 'Upload the .db file you downloaded from the app');
    let name; try { name = BK.saveUpload(db, Buffer.from(m[1], 'base64')); } catch (e) { fail(e.status || 400, e.message); }
    require('./guard').audit(db, { user, action: 'subir', entity: 'respaldo', summary: `Subió una copia de la base para restaurar (${name})` });
    return { name };
  });
  // Restaurar: si hay otro dueño, lo autoriza él (lib/guard.js). Antes se guarda una copia de cómo estaba todo.
  add('POST', '/api/restore', async ({ user, body, approved }) => {
    realOwner(user);
    const src = oneOf(body.source, ['local', 'drive'], 'source');
    let counts, label;
    if (src === 'local') { try { counts = BK.prepare(db, { dbFile: BK.localPath(db, body.name) }); } catch (e) { fail(e.status || 400, e.message); } label = body.name; }
    else {
      if (!BK.driveOn()) fail(400, 'The Google Drive backup is not set up');
      const tmp = path.join(db.dataDir, 'backups', `drive-${Date.now()}.zip`);
      try { await BK.driveDownload(body.id, tmp, opts.driveFetch); counts = BK.prepare(db, { zipFile: tmp }); }
      catch (e) { fail(e.status || 502, e.message); }
      finally { try { fs.unlinkSync(tmp); } catch { /* */ } }
      label = 'Google Drive ' + String(body.id).slice(-6);
    }
    require('./guard').audit(db, { user, action: 'restaurar', entity: 'respaldo', summary: `Restaurar respaldo (${label}): ${counts.jobs} obras, ${counts.users} usuarios. La app se reinicia.`, reason: body.reason || '' });
    fs.writeFileSync(path.join(db.dataDir, 'restore-pending.json'), JSON.stringify({ by: user.id, name: user.name, label, approved_by: approved ? 'el otro dueño' : '', at: new Date().toISOString() }));
    if (opts.onRestore) opts.onRestore(db);
    return { ok: true, restarting: !!opts.onRestore, jobs: counts.jobs, users: counts.users };
  });

  return R;
}

// Archivo protegido: se entrega solo si el usuario puede ver la obra.
// Los recibos (dinero) solo los ven los dueños.
function canSeeIssueMsg(db, user, msgId) {
  const r = db.prepare('SELECT m.visibility, i.worker_id, i.client_visible, i.job_id FROM issue_messages m JOIN issues i ON i.id=m.issue_id WHERE m.id=?').get(msgId);
  if (!r) return false;
  if (user.role === 'pm' || user.isPm) return canSeeJob(db, user, r.job_id);
  if (user.role === 'owner') return true;
  if (user.role === 'worker') return r.visibility === 'interno' && r.worker_id === user.id;
  if (user.role === 'client') return r.visibility === 'cliente' && !!r.client_visible;
  return false;
}
function fileFor(db, user, id) {
  if (!user || !/^[a-f0-9]{32}$/.test(id)) return null;
  const f = db.prepare('SELECT * FROM files WHERE id=?').get(id);
  if (!f) return null;
  const fileOut = { path: path.join(db.dataDir, 'files', `${f.id}.${MIME[f.mime]}`), mime: f.mime };
  // Fotos marcadas para la galería: las puede ver cualquier usuario con sesión (sin datos de la obra).
  if (f.gallery && f.kind === 'photo' && !f.msg_id) return fileOut;
  if (!canSeeJob(db, user, f.job_id)) return null;
  // Recibos: solo dueños. Documento de un sub (invoice/estimado): dueños y el sub que lo subió.
  if (f.kind === 'receipt' && user.role !== 'owner' && user.role !== 'pm' && !(f.doc_id && f.created_by === user.id)) return null;
  // Fotos de un caso: según quién puede ver ese mensaje (lo interno nunca lo ve el cliente).
  if (f.msg_id && !canSeeIssueMsg(db, user, f.msg_id)) return null;
  return { path: path.join(db.dataDir, 'files', `${f.id}.${MIME[f.mime]}`), mime: f.mime };
}

module.exports = { routes, fileFor, HttpError, money };
