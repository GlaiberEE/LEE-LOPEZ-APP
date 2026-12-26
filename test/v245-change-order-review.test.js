'use strict';
// v2.45 (synthetic data only): the company reviews a change order before the client sees it; a sub change order becomes a client change order and a line item.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

let server, base, dir;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-v245-'));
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
const rob = client(), jack = client(), sub = client(), cli = client();
const db = () => server.db;

const parts = id => db().prepare('SELECT line_id, amount_cents, sub_id, category FROM expenses WHERE doc_id=? ORDER BY amount_cents DESC').all(id);
let job, subUser, subId, est;
const SIG = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(800, 1)]).toString('base64');
const sign = id => cli.post(`/api/jobs/${job}/sign`, { target: 'change_order', target_id: id, name: 'Fake Client', agree: true, signature: SIG });
const clientSees = async () => (await cli.get(`/api/jobs/${job}`)).data.changes.map(c => c.code);
const agreed = () => db().prepare('SELECT agreed_cents v FROM subs WHERE id=?').get(subId).v;
const docSt = id => db().prepare('SELECT status FROM sub_docs WHERE id=?').get(id).status;
async function subCO(number, cents) {
  const r = await sub.post('/api/docs', { job_id: job, type: 'change_order', number, from_estimate_id: est, description: 'Extra gas line', lines: [{ desc: 'Gas line', qty: 1, unit_cents: cents }] });
  assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data;
}

test('setup with fake data', async () => {
  await rob.post('/api/setup', { name: 'Rob', username: 'rob', password: 'contrasena-larga-1' });
  subUser = (await rob.post('/api/users', { name: 'Test Sub', username: 'testsub', password: 'contrasena-testsub', role: 'worker' })).data.id;
  await sub.post('/api/login', { username: 'testsub', password: 'contrasena-testsub' });
  const cu = (await rob.post('/api/users', { name: 'Fake Client', username: 'fakeclient', password: 'contrasena-cliente', role: 'client' })).data.id;
  await cli.post('/api/login', { username: 'fakeclient', password: 'contrasena-cliente' });
  job = (await rob.post('/api/jobs', { client_name: 'Fake Client', project_type: 'otro', template: 'blank', status: 'activo' })).data.id;
  db().prepare('UPDATE jobs SET client_user_id=? WHERE id=?').run(cu, job);
  subId = (await rob.post(`/api/jobs/${job}/subs`, { name: 'Test Sub', trade: 'Plumbing', agreed_cents: 0, user_id: subUser })).data.id;
  const e = (await sub.post('/api/docs', { job_id: job, type: 'estimate', number: 'E-1', description: 'Plumbing', lines: [{ desc: 'Plumbing', qty: 1, unit_cents: 200000 }] })).data;
  assert.equal((await rob.post(`/api/docs/${e.id}/decide`, { action: 'accept' })).status, 200);
  est = e.id; assert.equal(agreed(), 200000);
});

test('an owner\'s change order is internal until an owner sends it; signed → its new line item', async () => {
  const r = await rob.post(`/api/jobs/${job}/changes`, { description: 'Extra outlet', price_cents: 30000, cost_cents: 10000, line_choice: 'new' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(await clientSees(), [], 'the client does not see it');
  assert.equal((await sign(r.data.id)).status, 404, 'the client cannot sign it');
  assert.equal((await cli.get(`/api/changes/${r.data.id}/pdf`)).status, 404);
  assert.equal((await cli.get(`/api/jobs/${job}/billing`)).data.cos_waiting, 0);
  assert.equal((await sub.post(`/api/changes/${r.data.id}/send`)).status, 403, 'a sub cannot send it');
  assert.equal((await rob.post(`/api/changes/${r.data.id}/send`)).status, 200);
  assert.deepEqual(await clientSees(), [r.data.code]);
  assert.ok(db().prepare("SELECT 1 FROM audit_log WHERE entity='change order' AND summary LIKE '%sent to the client%'").get(), 'audit');
  assert.equal((await rob.post(`/api/changes/${r.data.id}/send`)).status, 400, 'only once');
  assert.equal((await sign(r.data.id)).status, 200);
  const co = db().prepare('SELECT * FROM change_orders WHERE id=?').get(r.data.id);
  assert.equal(co.status, 'aprobado'); assert.ok(co.line_id, 'a new line item was made');
  const line = (await rob.get(`/api/jobs/${job}/lines`)).data.lines.find(l => l.id === co.line_id);
  assert.equal(line.code, r.data.code);
});

test('a sub change order: the company prepares the client change order; when the client signs, the sub\'s is accepted and the line item exists', async () => {
  const d = await subCO('CO-S1', 80000);
  assert.equal((await rob.post(`/api/docs/${d.id}/decide`, { action: 'to_client', client_price_cents: 0 })).status, 400, 'needs a price');
  const r = await rob.post(`/api/docs/${d.id}/decide`, { action: 'to_client', client_price_cents: 120000, line_choice: 'new', description: 'Gas line to the grill' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.status, 'enviado', 'the sub\'s change order waits'); assert.ok(r.data.client_co);
  const co = db().prepare('SELECT * FROM change_orders WHERE sub_doc_id=?').get(d.id);
  assert.equal(co.cost_cents, 80000); assert.equal(co.price_cents, 120000); assert.equal(co.sent_at, '');
  assert.equal((await rob.post(`/api/docs/${d.id}/decide`, { action: 'accept' })).status, 400, 'decided by the client\'s answer');
  assert.equal((await rob.post(`/api/docs/${d.id}/decide`, { action: 'to_client', client_price_cents: 1 })).status, 400, 'not twice');
  assert.ok(!(await clientSees()).includes(co.code), 'internal');
  assert.equal(agreed(), 200000, 'nothing agreed yet');
  await rob.post(`/api/changes/${co.id}/send`, { reason: 'Reviewed' });
  assert.ok((await clientSees()).includes(co.code));
  assert.equal((await sign(co.id)).status, 200);
  assert.equal(docSt(d.id), 'aceptado'); assert.equal(agreed(), 280000, 'what was agreed with the sub went up');
  const lineId = db().prepare('SELECT line_id FROM change_orders WHERE id=?').get(co.id).line_id;
  assert.ok(lineId);
  // the sub invoices it, and the owner puts it on the change order's line item
  const inv = (await sub.post('/api/docs', { job_id: job, type: 'invoice', number: 'I-9', lines: [{ desc: 'Gas line', qty: 1, unit_cents: 80000 }] })).data;
  assert.equal((await rob.post(`/api/docs/${inv.id}/decide`, { action: 'accept', line_ids: [lineId] })).status, 200);
  const l = (await rob.get(`/api/jobs/${job}/lines`)).data.lines.find(x => x.id === lineId);
  assert.equal(db().prepare('SELECT COALESCE(SUM(amount_cents),0) v FROM expenses WHERE line_id=?').get(lineId).v, 80000);
  assert.ok(l, 'line listed');
});

test('the client does not approve it: the sub\'s change order is turned down (nothing agreed)', async () => {
  const d = await subCO('CO-S2', 50000);
  await rob.post(`/api/docs/${d.id}/decide`, { action: 'to_client', client_price_cents: 70000, line_choice: '' });
  const co = db().prepare('SELECT * FROM change_orders WHERE sub_doc_id=?').get(d.id);
  await rob.post(`/api/changes/${co.id}/send`);
  const before = agreed();
  assert.equal((await rob.put(`/api/changes/${co.id}`, { status: 'rechazado' })).status, 200);
  assert.equal(docSt(d.id), 'rechazado'); assert.equal(agreed(), before);
  assert.ok(!db().prepare('SELECT line_id FROM change_orders WHERE id=?').get(co.id).line_id, 'no line item');
});

test('authorized to start before the signature: the company pays the sub even if the client says no', async () => {
  const d = await subCO('CO-S3', 40000);
  await rob.post(`/api/docs/${d.id}/decide`, { action: 'to_client', client_price_cents: 60000, line_choice: 'new' });
  const co = db().prepare('SELECT * FROM change_orders WHERE sub_doc_id=?').get(d.id);
  const before = agreed();
  assert.equal((await rob.post(`/api/changes/${co.id}/early`)).status, 200);
  assert.equal(docSt(d.id), 'aceptado'); assert.equal(agreed(), before + 40000);
  await rob.put(`/api/changes/${co.id}`, { status: 'rechazado' });
  assert.equal(docSt(d.id), 'aceptado', 'still owed to the sub'); assert.equal(agreed(), before + 40000);
  assert.ok(db().prepare("SELECT 1 FROM audit_log WHERE summary LIKE ? ").get(`%${co.code}%company cost%`), 'recorded as a company cost');
});

test('with two owners, a change order of $1,000 or more goes to the client only when the other owner approves', async () => {
  await rob.post('/api/users', { name: 'Jack', username: 'jack', password: 'contrasena-jack-1', role: 'owner' });
  await jack.post('/api/login', { username: 'jack', password: 'contrasena-jack-1' });
  const r = (await rob.post(`/api/jobs/${job}/changes`, { description: 'Bigger slab', price_cents: 250000, cost_cents: 150000, line_choice: 'new' })).data;
  const s = await rob.post(`/api/changes/${r.id}/send`, { reason: 'Reviewed with Jack' });
  assert.equal(s.status, 200); assert.equal(s.data.pending, true, 'waits for the other owner');
  assert.ok(!(await clientSees()).includes(r.code), 'not sent yet');
  const rid = s.data.request_id;
  const ok = await jack.post(`/api/change-requests/${rid}/decide`, { action: 'approve' });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.ok((await clientSees()).includes(r.code), 'sent after the second owner');
  // a small one goes right away
  const small = (await rob.post(`/api/jobs/${job}/changes`, { description: 'Paint touch-up', price_cents: 5000 })).data;
  assert.equal((await rob.post(`/api/changes/${small.id}/send`)).data.ok, true);
});

test('migration 050 is reversible, and old change orders stay visible to the client', () => {
  const { DatabaseSync } = require('node:sqlite');
  const m = require('../lib/migrations/050_co_review');
  const t = new DatabaseSync(':memory:');
  t.exec("CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT); CREATE TABLE sub_docs(id INTEGER PRIMARY KEY); CREATE TABLE change_orders(id INTEGER PRIMARY KEY, date TEXT, approved_at TEXT DEFAULT '', price_cents INTEGER); INSERT INTO change_orders VALUES(1,'2026-01-05','',100),(2,'2026-02-01','2026-02-03',200);");
  m.up(t);
  assert.deepEqual(t.prepare('SELECT id, sent_at FROM change_orders ORDER BY id').all().map(r => ({ ...r })), [{ id: 1, sent_at: '2026-01-05' }, { id: 2, sent_at: '2026-02-03' }]);
  t.exec("INSERT INTO change_orders(id,date,price_cents) VALUES(3,'2026-03-01',300)");
  m.up(t); // runs again at every start: a new internal one stays internal
  assert.equal(t.prepare('SELECT sent_at FROM change_orders WHERE id=3').get().sent_at, '');
  m.down(t);
  assert.ok(!t.prepare('PRAGMA table_info(change_orders)').all().some(c => c.name === 'sent_at'));
  assert.equal(t.prepare('SELECT SUM(price_cents) s FROM change_orders').get().s, 600, 'no record lost');
});
