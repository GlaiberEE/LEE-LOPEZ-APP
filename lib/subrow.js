'use strict';
// v2.49: one row per sub on a job. When the app needs "the sub of this app user" on a job and does not find one,
// it first looks for a row of that same person added by name only (without their app user) and ties it to the user,
// instead of making a second row of the same person. Nothing is deleted and no amount changes.
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

// The row of this app user on this job, or the same person's row added by name only (then it gets tied to the user).
function findOrLink(db, jobId, uid, actorId = null) {
  let s = db.prepare('SELECT * FROM subs WHERE job_id=? AND user_id=? ORDER BY id LIMIT 1').get(jobId, uid);
  if (s) return s;
  const u = db.prepare('SELECT name FROM users WHERE id=?').get(uid);
  if (!u) return null;
  const want = norm(u.name);
  s = db.prepare('SELECT * FROM subs WHERE job_id=? AND user_id IS NULL ORDER BY id').all(jobId).find(r => want && norm(r.name) === want);
  if (!s) return null;
  db.prepare('UPDATE subs SET user_id=? WHERE id=?').run(uid, s.id);
  db.prepare("INSERT INTO audit_log(user_id,action,entity,entity_id,job_id,summary) VALUES(?,'editar','sub',?,?,?)")
    .run(actorId, s.id, jobId, `${s.name}: tied to their app user (it had been added by name only), so the same person is not on the job twice`);
  return { ...s, user_id: uid };
}

// Rows of the same person on a job, for the warning in the Subcontractors tab:
// a row added by name only next to another row with that name, or the same person twice with the same trade.
// (The same person with two different trades is two contracts, and that is fine.)
function sameAs(rows) {
  const out = new Set(), person = r => r.user_id ? 'u' + r.user_id : 'n' + norm(r.name);
  for (const a of rows) for (const b of rows) {
    if (a.id >= b.id || norm(a.name) !== norm(b.name) && person(a) !== person(b)) continue;
    const linkedVsName = (!a.user_id) !== (!b.user_id);
    const sameTrade = person(a) === person(b) && norm(a.trade) === norm(b.trade);
    if (linkedVsName || sameTrade || (!a.user_id && !b.user_id)) { out.add(a.id); out.add(b.id); }
  }
  return out;
}

// v2.49: "Join repeated". Everything recorded under the repeated row (payments, invoices and estimates, expenses,
// purchases) goes to the row that stays; the agreed amounts add up; then the repeated row is removed.
// No amount and no date changes: only which row of the same person they count under. Recorded in the audit log.
function merge(db, from, into, actorId) {
  const moved = {};
  for (const t of ['sub_payments', 'expenses', 'sub_docs', 'job_used']) {
    const has = db.prepare(`SELECT 1 FROM sqlite_master WHERE type='table' AND name=?`).get(t);
    moved[t] = has ? Number(db.prepare(`UPDATE ${t} SET sub_id=? WHERE sub_id=?`).run(into.id, from.id).changes) : 0;
  }
  const trades = [...new Set([...String(into.trades || '').split(','), ...String(from.trades || '').split(',')].filter(Boolean))].join(',');
  const notes = [into.notes, from.notes].filter(Boolean).join(' · ').slice(0, 1000);
  db.prepare('UPDATE subs SET agreed_cents=agreed_cents+?, user_id=COALESCE(user_id,?), line_id=COALESCE(line_id,?), trades=?, notes=? WHERE id=?')
    .run(from.agreed_cents || 0, from.user_id, from.line_id, trades, notes, into.id);
  db.prepare('DELETE FROM subs WHERE id=?').run(from.id);
  db.prepare("INSERT INTO audit_log(user_id,action,entity,entity_id,job_id,summary,amount_cents,before,after) VALUES(?,'editar','sub',?,?,?,?,?,?)")
    .run(actorId, into.id, into.job_id, `Joined the repeated row of ${from.name} into one: ${moved.sub_payments} payment(s), ${moved.sub_docs} document(s), ${moved.expenses} expense(s) moved; agreed +${((from.agreed_cents || 0) / 100).toFixed(2)}`,
      from.agreed_cents || 0, JSON.stringify({ repeated_row: from }), JSON.stringify({ into: into.id, moved }));
  return moved;
}

module.exports = { norm, findOrLink, sameAs, merge };
