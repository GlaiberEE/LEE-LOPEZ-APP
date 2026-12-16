'use strict';
// UX-3: who changed which task, and when.
// Before, only "started / done / reopened" and a date change were kept (job_events). Creating, deleting, moving up or
// down, renaming, reassigning and the bulk changes (plan, template, SCHEDULE import, clean-up of repeats) left no trace.
// Everything goes into the existing audit_log table (no new table, no migration): entity 'task' for one task,
// 'tasks' for a bulk change on a job. Nothing that is already saved is changed.
const FIELDS = { title: 'name', status: 'status', assignee_id: 'assigned to', planned_date: 'start', planned_end: 'end', done_date: 'done on', trade: 'trade', notes: 'notes', line_id: 'line item' };

function who(user) { return user ? (user.officeId || user.pmId || user.id) : null; }
function short(v) { const s = String(v ?? ''); return s.length > 60 ? s.slice(0, 57) + '…' : s; }

// One task: action = 'crear' | 'editar' | 'borrar' | 'mover'. before/after = the fields that changed.
function log(db, user, task, action, summary, before = null, after = null) {
  try {
    db.prepare('INSERT INTO audit_log(user_id,action,entity,entity_id,job_id,summary,before,after) VALUES(?,?,?,?,?,?,?,?)')
      .run(who(user), action, 'task', task.id, task.job_id, summary, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null);
  } catch (e) { console.error('[tasklog]', e.message); }
}
// A bulk change on the job (plan, template, import, clean-up).
function bulk(db, user, jobId, summary, detail = null) {
  try {
    db.prepare("INSERT INTO audit_log(user_id,action,entity,entity_id,job_id,summary,after) VALUES(?,'editar','tasks',?,?,?,?)")
      .run(who(user), jobId, jobId, summary, detail ? JSON.stringify(detail) : null);
  } catch (e) { console.error('[tasklog]', e.message); }
}
// What changed in an edit, in words: "name: A → B; assigned to: Pedro → Luis".
function diff(db, t, f) {
  const name = id => (id ? ((db.prepare('SELECT name FROM users WHERE id=?').get(id) || {}).name || '#' + id) : '—');
  const before = {}, after = {}, parts = [];
  for (const k of Object.keys(f)) {
    if (!(k in FIELDS)) continue;
    const a = t[k] ?? '', b = f[k] ?? '';
    if (String(a) === String(b)) continue;
    before[k] = a; after[k] = b;
    const show = v => (k === 'assignee_id' ? name(v) : short(v) || '—');
    parts.push(`${FIELDS[k]}: ${show(a)} → ${show(b)}`);
  }
  return { before, after, text: parts.join('; ') };
}
// The history of one task (newest first), with who did it.
function history(db, taskId) {
  const t = db.prepare('SELECT job_id FROM tasks WHERE id=?').get(taskId);
  const rows = db.prepare(`SELECT a.at, a.action, a.summary, u.name user_name FROM audit_log a LEFT JOIN users u ON u.id=a.user_id
    WHERE a.entity='task' AND a.entity_id=? ORDER BY a.id DESC LIMIT 100`).all(taskId);
  // what happened before v-UX (status and date changes kept in the daily history)
  let ev = [];
  try {
    ev = db.prepare(`SELECT e.at, e.kind action, e.data, u.name user_name FROM job_events e LEFT JOIN users u ON u.id=e.user_id
      WHERE e.job_id=? AND e.kind IN ('task_done','task_start','task_reopen','task_moved') ORDER BY e.id DESC LIMIT 300`).all(t ? t.job_id : -1)
      .filter(e => { try { return JSON.parse(e.data || '{}').task === taskId; } catch { return false; } })
      .map(e => ({ at: e.at, action: e.action, user_name: e.user_name, summary: { task_done: 'marked done', task_start: 'started', task_reopen: 'reopened', task_moved: 'date moved' }[e.action] || e.action }));
  } catch { /* no daily history table */ }
  // the daily history only fills what happened before this log existed (so a change is not listed twice)
  const first = rows.length ? rows[rows.length - 1].at : null;
  if (first) ev = ev.filter(e => String(e.at) < String(first));
  return [...rows, ...ev].sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

module.exports = { log, bulk, diff, history, FIELDS };
