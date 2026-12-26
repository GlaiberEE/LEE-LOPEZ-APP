'use strict';
// v2.44 (synthetic data only): each line of a sub invoice goes to its own line item; the parts always add up to the invoice.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

let server, base, dir;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-v244-'));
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

let job, subId, subUser, A, B, C;
const parts = id => db().prepare('SELECT line_id, amount_cents, sub_id, category FROM expenses WHERE doc_id=? ORDER BY amount_cents DESC').all(id);
const spent = lid => db().prepare('SELECT COALESCE(SUM(amount_cents),0) v FROM expenses WHERE line_id=?').get(lid).v;
async function invoice(number, lines) {
  const r = await sub.post('/api/docs', { job_id: job, type: 'invoice', number, lines });
  assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data;
}

test('setup with fake data', async () => {
  await rob.post('/api/setup', { name: 'Rob', username: 'rob', password: 'contrasena-larga-1' });
  subUser = (await rob.post('/api/users', { name: 'Test Sub', username: 'testsub', password: 'contrasena-testsub', role: 'worker' })).data.id;
  await sub.post('/api/login', { username: 'testsub', password: 'contrasena-testsub' });
  job = (await rob.post('/api/jobs', { client_name: 'Fake Client', project_type: 'otro', template: 'blank', status: 'activo' })).data.id;
  subId = (await rob.post(`/api/jobs/${job}/subs`, { name: 'Test Sub', trade: 'Carpentry', agreed_cents: 500000, user_id: subUser })).data.id;
  A = (await rob.post(`/api/jobs/${job}/lines`, { code: 'L1', trade: 'Patio cover', sold_cents: 300000 })).data.id;
  B = (await rob.post(`/api/jobs/${job}/lines`, { code: 'L2', trade: 'Pergola', sold_cents: 200000 })).data.id;
  C = (await rob.post(`/api/jobs/${job}/lines`, { code: 'L3', trade: 'Trim', sold_cents: 100000 })).data.id;
  assert.equal((await rob.put(`/api/subs/${subId}/line`, { line_id: A })).status, 200);
});

test('approve with a line item per invoice line: one expense per line item, adding up exactly', async () => {
  const d = await invoice('T-1', [{ desc: 'Patio cover framing', qty: 1, unit_cents: 30000 }, { desc: 'Pergola', qty: 1, unit_cents: 20000 }, { desc: 'Trim', qty: 2, unit_cents: 3333 }]);
  const total = 30000 + 20000 + 6666;
  assert.equal(d.total_cents, total);
  // a line item from another job is refused
  const other = (await rob.post('/api/jobs', { client_name: 'Other', project_type: 'otro', template: 'blank', status: 'activo' })).data.id;
  const X = (await rob.post(`/api/jobs/${other}/lines`, { code: 'X1', trade: 'X', sold_cents: 1 })).data.id;
  assert.equal((await rob.post(`/api/docs/${d.id}/decide`, { action: 'accept', line_ids: [A, X, C] })).status, 400);
  const r = await rob.post(`/api/docs/${d.id}/decide`, { action: 'accept', line_ids: [A, B, C] });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const p = parts(d.id);
  assert.deepEqual(p.map(x => [x.line_id, x.amount_cents]), [[A, 30000], [B, 20000], [C, 6666]]);
  assert.ok(p.every(x => x.sub_id === subId && x.category === 'subcontratistas'), 'every part counts for the sub');
  assert.equal(p.reduce((a, x) => a + x.amount_cents, 0), total, 'the math adds up');
  assert.equal(spent(A), 30000); assert.equal(spent(B), 20000); assert.equal(spent(C), 6666);
  // the sub's balance counts the whole invoice, once
  const s = (await rob.get(`/api/jobs/${job}`)).data.subs.find(x => x.id === subId);
  assert.ok(s, 'sub is listed');
  // parts are not "payments not linked to a sub"
  assert.equal((await rob.get(`/api/jobs/${job}/loose-sub-payments`)).data.length, 0);
  // moving the sub to another line item does not undo the split
  await rob.put(`/api/subs/${subId}/line`, { line_id: B });
  assert.deepEqual(parts(d.id).map(x => x.line_id), [A, B, C]);
  await rob.put(`/api/subs/${subId}/line`, { line_id: A });
});

test('without choosing: everything goes to the sub\'s line item, like before', async () => {
  const d = await invoice('T-2', [{ desc: 'a', qty: 1, unit_cents: 10000 }, { desc: 'b', qty: 1, unit_cents: 5000 }]);
  assert.equal((await rob.post(`/api/docs/${d.id}/decide`, { action: 'accept' })).status, 200);
  assert.deepEqual(parts(d.id).map(x => [x.line_id, x.amount_cents]), [[A, 15000]]);
});

test('an approved invoice can be split later; the total stays; a closed period is not touched', async () => {
  const d = await invoice('T-3', [{ desc: 'Pergola posts', qty: 1, unit_cents: 40000 }, { desc: 'Trim boards', qty: 1, unit_cents: 10000 }]);
  await rob.post(`/api/docs/${d.id}/decide`, { action: 'accept', expense_date: '2026-12-10' });
  assert.deepEqual(parts(d.id).map(x => x.line_id), [A]);
  assert.equal((await sub.post(`/api/docs/${d.id}/split`, { line_ids: [B, C] })).status, 403, 'the sub cannot');
  const r = await rob.post(`/api/docs/${d.id}/split`, { line_ids: [B, C] });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(parts(d.id).map(x => [x.line_id, x.amount_cents]), [[B, 40000], [C, 10000]]);
  assert.ok(db().prepare("SELECT 1 FROM audit_log WHERE entity='gasto' AND summary LIKE 'Invoice T-3 split%'").get(), 'audit entry');
  assert.ok(r.data.history.some(h => h.action === 'repartido'));
  db().prepare("INSERT OR REPLACE INTO meta(key,value) VALUES('lock_date','2026-12-31')").run();
  assert.equal((await rob.post(`/api/docs/${d.id}/split`, { line_ids: [A, A] })).status, 423);
  db().prepare("DELETE FROM meta WHERE key='lock_date'").run();
  assert.deepEqual(parts(d.id).map(x => x.line_id), [B, C], 'nothing changed');
});

test('an owner correction keeps the parts adding up to the new total', async () => {
  const d = (await rob.get('/api/docs')).data.find(x => x.number === 'T-3');
  const r = await rob.put(`/api/docs/${d.id}`, { number: 'T-3', lines: [{ desc: 'Pergola posts', qty: 1, unit_cents: 45000 }, { desc: 'Trim boards', qty: 1, unit_cents: 10000 }], reason: 'price fix' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(parts(d.id).map(x => [x.line_id, x.amount_cents]), [[B, 45000], [C, 10000]]);
  // smaller than the other parts: it goes back to one part, never a negative expense
  await rob.put(`/api/docs/${d.id}`, { number: 'T-3', lines: [{ desc: 'Posts only', qty: 1, unit_cents: 5000 }], reason: 'credit' });
  assert.deepEqual(parts(d.id).map(x => [x.line_id, x.amount_cents]), [[B, 5000]]);
});

test('migration 049 is reversible', () => {
  const { DatabaseSync } = require('node:sqlite');
  const m = require('../lib/migrations/049_expense_doc');
  const t = new DatabaseSync(':memory:');
  t.exec("CREATE TABLE sub_docs(id INTEGER PRIMARY KEY, expense_id INTEGER); CREATE TABLE expenses(id INTEGER PRIMARY KEY, amount_cents INTEGER); INSERT INTO expenses VALUES(1,100),(2,200); INSERT INTO sub_docs VALUES(7,2);");
  m.up(t); m.up(t);
  assert.deepEqual(t.prepare('SELECT id, doc_id FROM expenses ORDER BY id').all().map(r => ({ ...r })), [{ id: 1, doc_id: null }, { id: 2, doc_id: 7 }]);
  m.down(t);
  assert.ok(!t.prepare('PRAGMA table_info(expenses)').all().some(c => c.name === 'doc_id'));
  assert.equal(t.prepare('SELECT SUM(amount_cents) s FROM expenses').get().s, 300, 'no record lost');
});
