'use strict';
// v2.45: the company reviews a change order before the client sees it.
//   1. A sub sends a change order (sub_docs type change_order), or an owner writes one (Changes tab).
//   2. The company reviews it: price for the client, line item (a new one or an existing one). It is internal:
//      the client does not see it yet.
//   3. An owner taps "Send to the client" (from $1,000 on, both owners: see guard.js). Now the client sees it and signs.
//   4. Signed (approved): the job's price goes up, the new line item appears, and the sub's change order is accepted
//      (what was agreed with the sub goes up).
//   5. The client does not approve it: if an owner had authorized the sub to start before the signature, the company
//      still owes the sub (company cost). If not, the sub's change order is turned down.
const { notify } = require('./push');

function create(db) {
  const jobName = id => (db.prepare('SELECT client_name FROM jobs WHERE id=?').get(id) || {}).client_name || '';
  const getCo = id => db.prepare('SELECT * FROM change_orders WHERE id=?').get(id);
  const docHistory = (docId, userId, action, before, after, note = '') =>
    db.prepare('INSERT INTO doc_history(doc_id,user_id,action,total_before,total_after,note) VALUES(?,?,?,?,?,?)').run(docId, userId, action, before ?? null, after ?? null, String(note || '').slice(0, 600));
  const audit = (userId, co, summary, amount = null) =>
    db.prepare("INSERT INTO audit_log(user_id,action,entity,entity_id,job_id,summary,amount_cents) VALUES(?,'editar','change order',?,?,?,?)").run(userId, co.id, co.job_id, summary, amount);

  // The new line item is made only when the change order is approved (before that, it does not exist for anybody).
  function makeLine(co) {
    if (!co.new_line || co.line_id) return co.line_id || null;
    let code = co.code || 'CO';
    if (db.prepare('SELECT 1 FROM job_lines WHERE job_id=? AND code=?').get(co.job_id, code)) code = `${code}-${co.id}`;
    const pos = db.prepare('SELECT COALESCE(MAX(position),0)+1 p FROM job_lines WHERE job_id=?').get(co.job_id).p;
    // sold and estimated cost stay at 0: the line item takes them from its change order (lines.js adds approved change orders)
    const id = Number(db.prepare("INSERT INTO job_lines(job_id,code,trade,description,sold_cents,est_cost_cents,status,position) VALUES(?,?,?,?,0,0,'pendiente',?)")
      .run(co.job_id, code, String(co.description || '').slice(0, 80), `Change order ${co.code}`, pos).lastInsertRowid);
    db.prepare('UPDATE change_orders SET line_id=? WHERE id=?').run(id, co.id);
    return id;
  }

  // Accept the sub's change order (what was agreed with the sub goes up), the same as the owner's "Accept".
  function acceptSubDoc(co, userId, why) {
    if (!co.sub_doc_id) return;
    const d = db.prepare('SELECT * FROM sub_docs WHERE id=?').get(co.sub_doc_id);
    if (!d || d.status !== 'enviado') return;
    let s = d.sub_id ? db.prepare('SELECT * FROM subs WHERE id=? AND job_id=?').get(d.sub_id, d.job_id) : null;
    if (!s && d.sub_user_id) s = db.prepare('SELECT * FROM subs WHERE job_id=? AND user_id=? ORDER BY id LIMIT 1').get(d.job_id, d.sub_user_id);
    if (!s) return; // the sub is no longer on the job: an owner decides it by hand
    db.prepare('UPDATE subs SET agreed_cents = agreed_cents + ? WHERE id=?').run(d.total_cents, s.id);
    db.prepare("INSERT INTO audit_log(user_id,action,entity,entity_id,job_id,summary,amount_cents) VALUES(?,'editar','acuerdo con sub',?,?,?,?)")
      .run(userId, s.id, d.job_id, `Agreed with ${s.name} raised by ${(d.total_cents / 100).toFixed(2)} (change order ${d.number || '#' + d.id}: ${why})`, d.total_cents);
    db.prepare("UPDATE sub_docs SET status='aceptado', sub_id=?, added_to_agreed=1, owner_note=?, decided_by=?, decided_at=datetime('now') WHERE id=?").run(s.id, why, userId, d.id);
    docHistory(d.id, userId, 'aceptado', d.total_cents, d.total_cents, why);
    if (d.sub_user_id) notify(db, d.sub_user_id, 'co_sub_ok', { x: d.number, job: jobName(d.job_id) }, '#/docs');
  }

  // Called when a change order becomes approved (client signature, or an owner records it as approved).
  function onApproved(coId, userId) {
    const co = getCo(coId); if (!co) return;
    if (!co.sent_at) db.prepare("UPDATE change_orders SET sent_at=date('now'), sent_by=COALESCE(sent_by, ?) WHERE id=?").run(userId, co.id);
    makeLine(co);
    acceptSubDoc(co, userId, `the client approved change order ${co.code}`);
  }

  // Called when a change order is turned down (rechazado).
  function onRejected(coId, userId) {
    const co = getCo(coId); if (!co || !co.sub_doc_id) return;
    const d = db.prepare('SELECT * FROM sub_docs WHERE id=?').get(co.sub_doc_id);
    if (!d) return;
    if (co.early_ok_at) {
      // the company authorized the work before the signature: it still owes the sub (the sub doc was already accepted)
      audit(userId, co, `Change order ${co.code} not approved by the client, but the sub had been authorized to start: the sub's ${(d.total_cents / 100).toFixed(2)} stays as a company cost`, d.total_cents);
      return;
    }
    if (d.status === 'enviado') {
      const why = `The client did not approve change order ${co.code}`;
      db.prepare("UPDATE sub_docs SET status='rechazado', owner_note=?, decided_by=?, decided_at=datetime('now') WHERE id=?").run(why, userId, d.id);
      docHistory(d.id, userId, 'rechazado', d.total_cents, d.total_cents, why);
      if (d.sub_user_id) notify(db, d.sub_user_id, 'co_sub_no', { x: d.number, job: jobName(d.job_id) }, '#/docs');
    }
  }

  // "Send to the client": from now on the client sees it and can sign it.
  function send(co, user) {
    db.prepare("UPDATE change_orders SET sent_at=date('now'), sent_by=? WHERE id=?").run(user.id, co.id);
    audit(user.pmId || user.id, co, `Change order ${co.code} sent to the client to sign (${(co.price_cents / 100).toFixed(2)})`, co.price_cents);
    const job = db.prepare('SELECT client_user_id, client_name FROM jobs WHERE id=?').get(co.job_id);
    if (job && job.client_user_id) notify(db, job.client_user_id, 'co_to_sign', { x: `Change order ${co.code}`, job: job.client_name }, '#/');
  }

  // "Authorized to start before the signature": the company commits to pay the sub even if the client says no.
  function earlyOk(co, user) {
    db.prepare("UPDATE change_orders SET early_ok_at=datetime('now'), early_ok_by=? WHERE id=?").run(user.id, co.id);
    audit(user.id, co, `Change order ${co.code}: the sub was authorized to start before the client signs (the company pays the sub even if the client does not approve it)`, co.cost_cents);
    acceptSubDoc(getCo(co.id), user.id, `authorized to start before the client signs change order ${co.code}`);
  }

  // The client only sees change orders that were sent to them.
  const visibleToClient = co => !!co.sent_at;
  return { onApproved, onRejected, send, earlyOk, visibleToClient, makeLine };
}

module.exports = { create };
