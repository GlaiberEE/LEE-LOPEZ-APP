'use strict';
// UX top 3 (synthetic data only):
//  UX-1 a failed inspection is never "done/passed"; the sub cannot close an inspection.
//  UX-2 a sub payment always counts for its sub; one made from Expenses needs both owners; loose ones are linked (also with both owners).
//  UX-3 every task change says who and when.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

let server, base, dir;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-ux3-'));
  server = createServer({ dataDir: dir });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); server.db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
function client() {
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', 'X-Lang': 'en', ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  return { get: u => call('GET', u), post: (u, b = {}) => call('POST', u, b), put: (u, b = {}) => call('PUT', u, b), del: u => call('DELETE', u) };
}
const rob = client(), jack = client(), sub = client();
const db = () => server.db;
let job, subId, subUser, insp;

test('setup with fake data', async () => {
  await rob.post('/api/setup', { name: 'Rob', username: 'rob', password: 'contrasena-larga-1' });
  subUser = (await rob.post('/api/users', { name: 'Test Sub', username: 'testsub', password: 'contrasena-testsub', role: 'worker' })).data.id;
  await sub.post('/api/login', { username: 'testsub', password: 'contrasena-testsub' });
  job = (await rob.post('/api/jobs', { client_name: 'Fake Client', project_type: 'otro', template: 'blank', status: 'activo' })).data.id;
  subId = (await rob.post(`/api/jobs/${job}/subs`, { name: 'Test Sub', trade: 'Carpentry', agreed_cents: 500000, user_id: subUser })).data.id;
  insp = (await rob.post(`/api/jobs/${job}/tasks`, { title: 'Inspection: Rough electrical', assignee_id: subUser })).data.id;
});

test('UX-1: the sub cannot close an inspection; a failed inspection never turns into done or passed', async () => {
  assert.equal((await sub.put(`/api/tasks/${insp}`, { status: 'hecho' })).status, 403);
  const pid = Number(db().prepare("INSERT INTO permits(job_id,kind,name,status,date,task_id) VALUES(?,'inspeccion','Inspection: Rough electrical','rechazado','2026-12-01',?)").run(job, insp).lastInsertRowid);
  const r = await rob.put(`/api/tasks/${insp}`, { status: 'hecho' });
  assert.equal(r.status, 409); assert.equal(r.data.inspection_failed, true);
  assert.equal(db().prepare('SELECT status FROM permits WHERE id=?').get(pid).status, 'rechazado', 'stays failed');
  assert.equal(db().prepare('SELECT status FROM tasks WHERE id=?').get(insp).status, 'pendiente');
  // the Permits list warns about it
  const p = (await rob.get(`/api/jobs/${job}/permits`)).data.find(x => x.id === pid);
  assert.equal(p.problem, 'no_reinspection');
});

test('UX-2: an expense with a sub counts as paid right away; without a sub it is refused', async () => {
  assert.equal((await rob.post(`/api/jobs/${job}/expenses`, { date: '2026-12-02', category: 'subcontratistas', description: 'Pay', amount_cents: 10000 })).status, 400);
  assert.equal((await rob.post(`/api/jobs/${job}/expenses`, { date: '2026-12-02', category: 'material', description: 'Pay 1', amount_cents: 30000, sub_id: subId })).status, 200);
  const s = (await rob.get(`/api/jobs/${job}`)).data.subs.find(x => x.id === subId);
  assert.equal(s.paid_cents, 30000, 'not $0 any more');
});

test('UX-2: a loose sub payment (from before) is linked to its sub without a new expense', async () => {
  const eid = Number(db().prepare("INSERT INTO expenses(job_id,date,category,description,amount_cents) VALUES(?, '2026-11-20', 'subcontratistas', 'Old payment', 20000)").run(job).lastInsertRowid);
  const loose = (await rob.get(`/api/jobs/${job}/loose-sub-payments`)).data;
  assert.deepEqual(loose.map(x => x.id), [eid]);
  const nExp = db().prepare('SELECT COUNT(*) n FROM expenses WHERE job_id=?').get(job).n;
  const r = await rob.post(`/api/subs/${subId}/payments`, { expense_id: eid, amount_cents: 20000, date: '2026-11-20' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(db().prepare('SELECT COUNT(*) n FROM expenses WHERE job_id=?').get(job).n, nExp, 'no new expense');
  assert.equal((await rob.get(`/api/jobs/${job}`)).data.subs.find(x => x.id === subId).paid_cents, 50000);
  assert.deepEqual((await rob.get(`/api/jobs/${job}/loose-sub-payments`)).data, []);
  assert.equal((await rob.post(`/api/subs/${subId}/payments`, { expense_id: eid, amount_cents: 20000, date: '2026-11-20' })).status, 400, 'not twice');
});

test('UX-2: with two owners, a sub payment typed in Expenses (or a link) waits for the other owner', async () => {
  await rob.post('/api/users', { name: 'Jack', username: 'jack', password: 'contrasena-jack-1', role: 'owner' });
  await jack.post('/api/login', { username: 'jack', password: 'contrasena-jack-1' });
  const before = (await rob.get(`/api/jobs/${job}`)).data.subs.find(x => x.id === subId).paid_cents;
  const r = await rob.post(`/api/jobs/${job}/expenses`, { date: '2026-12-03', category: 'material', description: 'Pay 2', amount_cents: 40000, sub_id: subId });
  assert.equal(r.data.pending, true, 'waits for Jack');
  assert.equal((await rob.get(`/api/jobs/${job}`)).data.subs.find(x => x.id === subId).paid_cents, before, 'nothing paid yet');
  const eid = Number(db().prepare("INSERT INTO expenses(job_id,date,category,description,amount_cents) VALUES(?, '2026-11-21', 'subcontratistas', 'Another old one', 5000)").run(job).lastInsertRowid);
  const l = await rob.post(`/api/subs/${subId}/payments`, { expense_id: eid, amount_cents: 5000, date: '2026-11-21' });
  assert.equal(l.data.pending, true, 'linking also waits for Jack');
  // Jack approves both: then they count for the sub
  for (const req of [r.data, l.data]) {
    const rid = req.request_id || req.id || (req.request && req.request.id);
    const d = await jack.post(`/api/change-requests/${rid}/decide`, { action: 'approve' });
    assert.equal(d.status, 200, JSON.stringify(d.data));
  }
  assert.equal((await rob.get(`/api/jobs/${job}`)).data.subs.find(x => x.id === subId).paid_cents, before + 45000);
});

test('UX-3: create, rename, reassign, move and delete say who and when', async () => {
  const a = (await rob.post(`/api/jobs/${job}/tasks`, { title: 'Frame the cover' })).data.id;
  await rob.post(`/api/jobs/${job}/tasks`, { title: 'Stain' });
  await rob.put(`/api/tasks/${a}`, { title: 'Frame the patio cover', assignee_id: subUser });
  await rob.post(`/api/tasks/${a}/move`, { dir: 'down' });
  const h = (await rob.get(`/api/tasks/${a}/history`)).data;
  const text = h.map(x => x.summary).join(' | ');
  assert.match(text, /Task created: Frame the cover/);
  assert.match(text, /name: Frame the cover → Frame the patio cover/);
  assert.match(text, /assigned to: — → Test Sub/);
  assert.match(text, /moved down/);
  assert.ok(h.every(x => x.user_name === 'Rob' && x.at), 'who and when');
  await rob.del(`/api/tasks/${a}`);
  const del = db().prepare("SELECT * FROM audit_log WHERE entity='task' AND entity_id=? AND action='borrar'").get(a);
  assert.match(del.summary, /Task deleted: Frame the patio cover/);
  assert.equal((await sub.get(`/api/tasks/${insp}/history`)).status, 403, 'the sub does not see it');
});
