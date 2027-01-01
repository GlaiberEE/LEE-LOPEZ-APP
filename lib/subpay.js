'use strict';
// Pagos a subs: cada pago con fecha, monto, forma de pago (Zelle, cheque, depósito directo…), referencia y nota.
//  - Pago a un INVOICE aprobado (puede ser parcial): el invoice ya es gasto de la obra, el pago no suma otro gasto.
//    Cuando lo pagado llega al total, el invoice queda "pagado" solo.
//  - Pago al ACUERDO de la obra (sin invoice): sí es gasto de la obra (se crea el gasto y la ganancia se recalcula).
const { tx } = require('./db');

const METHODS = ['Zelle', 'Cheque', 'Depósito directo', 'Transferencia', 'Efectivo', 'Tarjeta', 'Otro'];

function guessMethod(text) {
  const t = String(text || '').toLowerCase();
  if (/zelle/.test(t)) return 'Zelle';
  if (/che(que|ck)|#\d/.test(t)) return 'Cheque';
  if (/dep[oó]sito|direct dep|ach/.test(t)) return 'Depósito directo';
  if (/transfer|wire/.test(t)) return 'Transferencia';
  if (/efectivo|cash/.test(t)) return 'Efectivo';
  if (/tarjeta|card/.test(t)) return 'Tarjeta';
  return t ? 'Otro' : '';
}
const invoicePaid = (db, docId) => db.prepare('SELECT COALESCE(SUM(amount_cents),0) v FROM sub_payments WHERE doc_id=?').get(docId).v;
// Deja el invoice como pagado / no pagado según la suma de sus pagos.
function syncInvoice(db, docId) {
  const d = db.prepare('SELECT * FROM sub_docs WHERE id=?').get(docId); if (!d) return;
  const paid = invoicePaid(db, docId);
  if (paid >= d.total_cents && d.total_cents > 0) {
    const last = db.prepare('SELECT date, method FROM sub_payments WHERE doc_id=? ORDER BY date DESC, id DESC LIMIT 1').get(docId);
    db.prepare('UPDATE sub_docs SET paid_at=?, paid_method=? WHERE id=?').run(last.date, last.method, docId);
  } else db.prepare("UPDATE sub_docs SET paid_at='', paid_method='' WHERE id=?").run(docId);
}
// Pasa los pagos de versiones anteriores (gastos con sub e invoices marcados pagados) al registro nuevo. Se puede correr varias veces.
function migrate(db) {
  tx(db, () => {
    // v2.52: the parts of an invoice split across line items (expenses.doc_id) are the invoice, not payments.
    // v2.44 to v2.51 took the extra parts for old payments here: those rows (never a real payment: a real payment on an
    // invoice has no expense, and one on the agreement has an expense without doc_id) are removed, each one in the audit log.
    const hasDoc = db.prepare('PRAGMA table_info(expenses)').all().some(c => c.name === 'doc_id');
    if (hasDoc) for (const f of db.prepare(`SELECT p.* FROM sub_payments p JOIN expenses e ON e.id=p.expense_id WHERE e.doc_id IS NOT NULL AND p.doc_id IS NULL`).all()) {
      db.prepare('DELETE FROM sub_payments WHERE id=?').run(f.id);
      db.prepare("INSERT INTO audit_log(user_id,action,entity,entity_id,job_id,summary,amount_cents,before) VALUES(NULL,'borrar','pago a sub',?,?,?,?,?)")
        .run(f.id, f.job_id, `Removed a payment row the app made by mistake from part of a split invoice (${(f.amount_cents / 100).toFixed(2)}, ${f.date}); no money was paid or spent with it`, f.amount_cents, JSON.stringify(f));
    }
    const legacy = db.prepare(`SELECT e.* FROM expenses e WHERE e.sub_id IS NOT NULL${hasDoc ? ' AND e.doc_id IS NULL' : ''}
      AND e.id NOT IN (SELECT expense_id FROM sub_docs WHERE expense_id IS NOT NULL)
      AND e.id NOT IN (SELECT expense_id FROM sub_payments WHERE expense_id IS NOT NULL)`).all();
    for (const e of legacy) {
      const s = db.prepare('SELECT job_id FROM subs WHERE id=?').get(e.sub_id); if (!s) continue;
      db.prepare('INSERT INTO sub_payments(sub_id,job_id,date,amount_cents,method,reference,note,expense_id,created_by) VALUES(?,?,?,?,?,?,?,?,?)')
        .run(e.sub_id, s.job_id, e.date, e.amount_cents, guessMethod(e.vendor + ' ' + e.description), '', e.description || '', e.id, e.created_by);
    }
    for (const d of db.prepare("SELECT * FROM sub_docs WHERE type='invoice' AND status='aprobado' AND paid_at<>'' AND sub_id IS NOT NULL AND id NOT IN (SELECT doc_id FROM sub_payments WHERE doc_id IS NOT NULL)").all()) {
      db.prepare('INSERT INTO sub_payments(sub_id,job_id,doc_id,date,amount_cents,method,note,created_by) VALUES(?,?,?,?,?,?,?,?)')
        .run(d.sub_id, d.job_id, d.id, d.paid_at, d.total_cents, d.paid_method ? (METHODS.includes(d.paid_method) ? d.paid_method : guessMethod(d.paid_method) || 'Otro') : '', d.paid_method || '', d.decided_by);
    }
  });
}
// UX-2: an expense that is a sub payment always has its row in sub_payments (that is what "paid" adds up).
// Before, an expense with a sub made in Expenses only counted after the server restarted, and one without a sub never did.
function linkExpense(db, expenseId) {
  const e = db.prepare('SELECT * FROM expenses WHERE id=?').get(expenseId); if (!e) return;
  const p = db.prepare('SELECT * FROM sub_payments WHERE expense_id=?').get(e.id);
  if (!e.sub_id || e.category !== 'subcontratistas') { return; } // a loose one stays as it is (it shows in "Payments not linked to a sub")
  if (!p) {
    db.prepare('INSERT INTO sub_payments(sub_id,job_id,date,amount_cents,method,reference,note,expense_id,created_by) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(e.sub_id, e.job_id, e.date, e.amount_cents, guessMethod(e.vendor + ' ' + e.description) || '', '', e.description || '', e.id, e.created_by);
  } else if (p.sub_id !== e.sub_id || p.amount_cents !== e.amount_cents || p.date !== e.date) {
    db.prepare('UPDATE sub_payments SET sub_id=?, amount_cents=?, date=? WHERE id=?').run(e.sub_id, e.amount_cents, e.date, p.id);
  }
}
// Expenses of a job that are sub payments but count for no sub (no sub picked, or no payment row).
function loose(db, jobId) {
  return db.prepare(`SELECT e.id, e.date, e.description, e.vendor, e.amount_cents, e.sub_id FROM expenses e
    WHERE e.job_id=? AND e.category='subcontratistas' AND e.id NOT IN (SELECT expense_id FROM sub_payments WHERE expense_id IS NOT NULL)
      AND e.id NOT IN (SELECT expense_id FROM sub_docs WHERE expense_id IS NOT NULL) AND e.doc_id IS NULL ORDER BY e.date, e.id`).all(jobId);
}
// Registra un pago (usado por la ruta y por "Marcar pagado" de los invoices).
function addPayment(db, user, s, { docId = null, date, amount, method, reference = '', note = '' }) {
  let expenseId = null;
  if (!docId) {
    const desc = `Pago a ${s.name}${method ? ' · ' + method : ''}${reference ? ' ' + reference : ''}${note ? ' — ' + note : ''}`.slice(0, 300);
    expenseId = Number(db.prepare(`INSERT INTO expenses(job_id,date,category,description,vendor,bought_by,amount_cents,sub_id,created_by) VALUES(?,?,'subcontratistas',?,?,?,?,?,?)`)
      .run(s.job_id, date, desc, s.name, user.name || '', amount, s.id, user.id).lastInsertRowid);
  }
  const id = Number(db.prepare('INSERT INTO sub_payments(sub_id,job_id,doc_id,date,amount_cents,method,reference,note,expense_id,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(s.id, s.job_id, docId, date, amount, method, reference, note, expenseId, user.id).lastInsertRowid);
  if (docId) syncInvoice(db, docId);
  return { id, expense_id: expenseId };
}
function summary(db, subId) {
  const s = db.prepare('SELECT * FROM subs WHERE id=?').get(subId);
  const payments = db.prepare(`SELECT p.*, d.number doc_number, u.name by_name FROM sub_payments p LEFT JOIN sub_docs d ON d.id=p.doc_id LEFT JOIN users u ON u.id=p.created_by
    WHERE p.sub_id=? ORDER BY p.date, p.id`).all(subId);
  const invoices = db.prepare("SELECT id, number, date, due_date, description, total_cents, paid_at FROM sub_docs WHERE sub_id=? AND type='invoice' AND status='aprobado' ORDER BY date, id").all(subId)
    .map(i => { const paid = invoicePaid(db, i.id); return { ...i, paid_cents: paid, remaining_cents: Math.max(0, i.total_cents - paid) }; });
  const paid = payments.reduce((a, p) => a + p.amount_cents, 0);
  // v2.52: invoices of this sub that are still waiting for approval (a payment for them must wait, or it counts twice)
  const waiting = db.prepare(`SELECT id, number, date, total_cents FROM sub_docs WHERE job_id=? AND type='invoice' AND status='enviado'
    AND (sub_id=? OR (sub_id IS NULL AND sub_user_id IS NOT NULL AND sub_user_id=?)) ORDER BY date, id`).all(s.job_id, s.id, s.user_id || -1);
  return { sub: s, payments, invoices, waiting_invoices: waiting, agreed_cents: s.agreed_cents, paid_cents: paid, owed_cents: s.agreed_cents - paid,
    due_now_cents: invoices.reduce((a, i) => a + i.remaining_cents, 0) };
}
// v2.52: a payment recorded on the agreement (with its own expense) that is really the payment of an approved invoice.
// The invoice already counts as the expense, so the payment moves to the invoice and its own expense is removed:
// the cost counts once. Its proof stays with the payment. Returns the removed expense (for the audit log).
function applyToInvoice(db, p, d) {
  const e = p.expense_id ? db.prepare('SELECT * FROM expenses WHERE id=?').get(p.expense_id) : null;
  db.prepare('UPDATE sub_payments SET doc_id=?, expense_id=NULL WHERE id=?').run(d.id, p.id);
  if (e) {
    db.prepare('UPDATE files SET expense_id=? WHERE expense_id=?').run(d.expense_id || null, e.id);
    db.prepare('DELETE FROM expenses WHERE id=?').run(e.id);
  }
  syncInvoice(db, d.id);
  return e;
}
// v2.52: which approved invoice an agreement payment probably belongs to (same sub, a balance that covers it; same amount first)
function likelyInvoice(db, p) {
  if (p.doc_id || !p.expense_id) return null;
  const open = db.prepare("SELECT id, number, total_cents FROM sub_docs WHERE sub_id=? AND type='invoice' AND status='aprobado' ORDER BY date, id").all(p.sub_id)
    .map(i => ({ ...i, remaining_cents: i.total_cents - invoicePaid(db, i.id) })).filter(i => i.remaining_cents >= p.amount_cents);
  return open.find(i => i.remaining_cents === p.amount_cents || i.total_cents === p.amount_cents) || null;
}

function routes(db, add, h) {
  // v2.52: apply an agreement payment to an approved invoice of the same sub (both owners approve it: guard.js)
  add('POST', '/api/sub-payments/:id/apply', ({ user, params, body }) => {
    h.requireRole(user, 'owner');
    if (user.isPm || user.officeId || user.is_agent) h.fail(403, 'Only the owners can do this');
    const p = db.prepare('SELECT * FROM sub_payments WHERE id=?').get(h.intId(params.id)); if (!p) h.fail(404, 'Not found');
    h.jobOr404(db, user, p.job_id);
    const d = checkApply(db, p, h.intId(body.doc_id), h.fail);
    const L = (db.prepare("SELECT value FROM meta WHERE key='lock_date'").get() || {}).value || '';
    if (L && p.date <= L) h.fail(423, `Period closed through ${L}: nothing dated on or before it can be created, changed or deleted.`);
    return tx(db, () => {
      const e = applyToInvoice(db, p, d);
      db.prepare("INSERT INTO audit_log(user_id,action,entity,entity_id,job_id,summary,amount_cents,before,after) VALUES(?,'editar','pago a sub',?,?,?,?,?,?)")
        .run(user.id, p.id, p.job_id, `Payment of ${(p.amount_cents / 100).toFixed(2)} (${p.date}) applied to invoice ${d.number}: it was counted twice (as its own expense and in the invoice); the payment's expense was removed`,
          p.amount_cents, JSON.stringify({ payment: p, removed_expense: e }), JSON.stringify({ doc_id: d.id }));
      return { ok: true, ...summary(db, p.sub_id) };
    });
  });
  const { requireRole, fail, str, needDate, cents, oneOf, intId, jobOr404, saveImage } = h;
  const subOr404 = (user, id) => { const s = db.prepare('SELECT * FROM subs WHERE id=?').get(intId(id)); if (!s) fail(404, 'Not found'); jobOr404(db, user, s.job_id); return s; };
  add('GET', '/api/subs/:id/payments', ({ user, params }) => {
    requireRole(user, 'owner');
    return { ...summary(db, subOr404(user, params.id).id), methods: METHODS };
  });
  // UX-2: expenses of the job that are sub payments but count for no sub (to link them).
  add('GET', '/api/jobs/:id/loose-sub-payments', ({ user, params }) => {
    requireRole(user, 'owner');
    const job = jobOr404(db, user, intId(params.id));
    return loose(db, job.id);
  });
  add('POST', '/api/subs/:id/payments', ({ user, params, body }) => {
    requireRole(user, 'owner');
    const s = subOr404(user, params.id);
    // UX-2: "Link to a sub": an expense already recorded as a sub payment, with no sub, is tied to this sub.
    // It goes through the same route (so both owners approve it) and no new expense is made.
    if (body.expense_id) {
      const e = db.prepare('SELECT * FROM expenses WHERE id=?').get(intId(body.expense_id));
      if (!e || e.job_id !== s.job_id || !loose(db, s.job_id).some(x => x.id === e.id)) fail(400, 'That expense is not a sub payment on this job, or it is already linked');
      return tx(db, () => {
        db.prepare("UPDATE expenses SET sub_id=?, category='subcontratistas' WHERE id=?").run(s.id, e.id);
        linkExpense(db, e.id);
        db.prepare("INSERT INTO audit_log(user_id,action,entity,entity_id,job_id,summary,amount_cents) VALUES(?,'editar','gasto',?,?,?,?)")
          .run(user.pmId || user.id, e.id, s.job_id, `Sub payment linked to ${s.name}: ${e.description || ''}`, e.amount_cents);
        return { ok: true, linked: e.id, ...summary(db, s.id) };
      });
    }
    const amount = cents(body.amount_cents, 'amount');
    if (amount <= 0) fail(400, 'The amount must be greater than 0');
    const date = needDate(body.date, 'date');
    const method = oneOf(body.method || 'Zelle', require('./lists').keys(db, 'pagosub'), 'forma de pago');
    const reference = str(body.reference, 80), note = str(body.note, 300);
    let docId = null;
    if (body.doc_id) {
      const d = db.prepare('SELECT * FROM sub_docs WHERE id=?').get(intId(body.doc_id));
      if (!d || d.type !== 'invoice' || d.status !== 'aprobado' || d.sub_id !== s.id) fail(400, 'That invoice is not from this sub or is not approved');
      const left = d.total_cents - invoicePaid(db, d.id);
      if (amount > left) fail(400, `The payment is more than what is left on the invoice (${(left / 100).toFixed(2)})`);
      docId = d.id;
    }
    return tx(db, () => {
      const r = addPayment(db, user, s, { docId, date, amount, method, reference, note });
      if (body.receipt) {
        const f = saveImage(db, user, { dataUrl: body.receipt, jobId: s.job_id, expenseId: r.expense_id, docId, kind: 'receipt', allowPdf: true });
        db.prepare('UPDATE files SET sub_payment_id=? WHERE id=?').run(r.id, f.id); // v2.46: the proof goes with its payment
      }
      if (s.user_id) require('./push').notify(db, s.user_id, 'sub_paid', { x: '$' + (amount / 100).toLocaleString('en-US', { minimumFractionDigits: 2 }), job: (db.prepare('SELECT client_name FROM jobs WHERE id=?').get(s.job_id) || {}).client_name || '' }, '#/mis-pagos');
      return { ...r, ...summary(db, s.id) };
    });
  });
  // v2.46: add the proof of a payment later (photo of the check, Zelle or bank confirmation, photo or PDF).
  // It changes no amount: it only keeps the file with the payment (and with its expense).
  add('POST', '/api/sub-payments/:id/receipt', ({ user, params, body }) => {
    requireRole(user, 'owner');
    if (user.is_agent) fail(403, 'Not allowed');
    const p = db.prepare('SELECT * FROM sub_payments WHERE id=?').get(intId(params.id)); if (!p) fail(404, 'Not found');
    jobOr404(db, user, p.job_id);
    if (!body.receipt) fail(400, 'Choose a photo or PDF of the proof of payment');
    if (db.prepare('SELECT COUNT(*) n FROM files WHERE sub_payment_id=?').get(p.id).n >= 5) fail(400, 'This payment already has 5 files');
    return tx(db, () => {
      const f = saveImage(db, user, { dataUrl: body.receipt, jobId: p.job_id, expenseId: p.expense_id, docId: p.doc_id, kind: 'receipt', allowPdf: true });
      db.prepare('UPDATE files SET sub_payment_id=? WHERE id=?').run(p.id, f.id);
      db.prepare("INSERT INTO audit_log(user_id,action,entity,entity_id,job_id,summary,amount_cents) VALUES(?,'crear','comprobante',?,?,?,?)")
        .run(user.pmId || user.id, p.id, p.job_id, `Proof of payment added to a sub payment of ${(p.amount_cents / 100).toFixed(2)} (${p.date})`, p.amount_cents);
      return { ok: true, id: f.id };
    });
  });
  add('DELETE', '/api/sub-payments/:id', ({ user, params }) => {
    requireRole(user, 'owner');
    const p = db.prepare('SELECT * FROM sub_payments WHERE id=?').get(intId(params.id)); if (!p) fail(404, 'Not found');
    jobOr404(db, user, p.job_id);
    tx(db, () => {
      db.prepare('DELETE FROM sub_payments WHERE id=?').run(p.id);
      if (p.expense_id) db.prepare('DELETE FROM expenses WHERE id=?').run(p.expense_id);
      if (p.doc_id) syncInvoice(db, p.doc_id);
    });
    return { ok: true };
  });
}
function checkApply(db, p, docId, fail) {
  if (p.doc_id) fail(400, 'This payment is already on an invoice');
  const d = db.prepare("SELECT * FROM sub_docs WHERE id=? AND type='invoice'").get(docId);
  if (!d || d.sub_id !== p.sub_id) fail(400, 'Choose an approved invoice of this sub');
  if (d.status !== 'aprobado') fail(400, 'Approve the invoice first');
  if (d.total_cents - invoicePaid(db, d.id) < p.amount_cents) fail(400, 'The invoice balance is smaller than this payment');
  return d;
}
module.exports = { checkApply, likelyInvoice, applyToInvoice, linkExpense, loose, METHODS, guessMethod, invoicePaid, syncInvoice, migrate, addPayment, summary, routes };
