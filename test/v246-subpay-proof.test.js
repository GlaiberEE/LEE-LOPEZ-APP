'use strict';
// v2.46 (synthetic data only): the proof of a sub payment stays with its payment, also after the second owner approves it, and can be added later.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

let server, base, dir;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-v246-'));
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

const parts = id => db().prepare('SELECT line_id, amount_cents, sub_id, category FROM expenses WHERE doc_id=? ORDER BY amount_cents DESC').all(id);
const JPG = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(600, 7)]).toString('base64');
const PDF = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n% fake Zelle confirmation\n%%EOF').toString('base64');
let job, subId;
const proofs = pid => db().prepare('SELECT kind, expense_id, mime FROM files WHERE sub_payment_id=?').all(pid);
const subRow = async () => (await rob.get(`/api/jobs/${job}`)).data.subs.find(s => s.id === subId);

test('setup with fake data', async () => {
  await rob.post('/api/setup', { name: 'Rob', username: 'rob', password: 'contrasena-larga-1' });
  job = (await rob.post('/api/jobs', { client_name: 'Fake Client', project_type: 'otro', template: 'blank', status: 'activo' })).data.id;
  subId = (await rob.post(`/api/jobs/${job}/subs`, { name: 'Test Sub', trade: 'Framing', agreed_cents: 500000 })).data.id;
});

test('a payment with its proof: the proof is on the payment and on its expense', async () => {
  const r = await rob.post(`/api/subs/${subId}/payments`, { amount_cents: 100000, date: '2026-12-10', method: 'Zelle', reference: 'ZL-1', receipt: JPG });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const p = (await subRow()).payments.at(-1);
  assert.equal(p.receipts.length, 1);
  assert.deepEqual(proofs(p.id).map(f => [f.kind, f.expense_id, f.mime]), [['receipt', r.data.expense_id, 'image/jpeg']]);
});

test('the proof can be added later (photo or PDF), up to 5; only an owner', async () => {
  const r = await rob.post(`/api/subs/${subId}/payments`, { amount_cents: 50000, date: '2026-12-11', method: 'Zelle' });
  const pid = (await subRow()).payments.at(-1).id;
  assert.equal(proofs(pid).length, 0);
  assert.equal((await rob.post(`/api/sub-payments/${pid}/receipt`, {})).status, 400);
  assert.equal((await rob.post(`/api/sub-payments/${pid}/receipt`, { receipt: PDF })).status, 200);
  assert.deepEqual(proofs(pid).map(f => [f.expense_id, f.mime]), [[r.data.expense_id, 'application/pdf']]);
  assert.ok(db().prepare("SELECT 1 FROM audit_log WHERE entity='comprobante' AND entity_id=?").get(pid), 'audit');
  for (let i = 0; i < 4; i++) await rob.post(`/api/sub-payments/${pid}/receipt`, { receipt: JPG });
  assert.equal((await rob.post(`/api/sub-payments/${pid}/receipt`, { receipt: JPG })).status, 400, 'at most 5');
  assert.equal((await sub.post(`/api/sub-payments/${pid}/receipt`, { receipt: JPG })).status, 401, 'not logged in / not an owner');
  const total = db().prepare('SELECT COALESCE(SUM(amount_cents),0) v FROM sub_payments WHERE sub_id=?').get(subId).v;
  assert.equal(total, 150000, 'adding a proof changes no amount');
});

test('with two owners: the proof is kept until the other owner approves, and then it is on the payment', async () => {
  await rob.post('/api/users', { name: 'Jack', username: 'jack', password: 'contrasena-jack-1', role: 'owner' });
  await jack.post('/api/login', { username: 'jack', password: 'contrasena-jack-1' });
  const r = await rob.post(`/api/subs/${subId}/payments`, { amount_cents: 125000, date: '2026-12-12', method: 'Cheque', reference: '1042', receipt: JPG, reason: 'Partial payment' });
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.pending, true);
  const ok = await jack.post(`/api/change-requests/${r.data.request_id}/decide`, { action: 'approve' });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  const p = (await subRow()).payments.at(-1);
  assert.equal(p.amount_cents, 125000); assert.equal(p.receipts.length, 1, 'the proof came with the approval');
});

test('migration 051: ties old proofs to their payment, and is reversible', () => {
  const { DatabaseSync } = require('node:sqlite');
  const m = require('../lib/migrations/051_file_subpay');
  const t = new DatabaseSync(':memory:');
  t.exec("CREATE TABLE sub_payments(id INTEGER PRIMARY KEY, expense_id INTEGER); CREATE TABLE files(id TEXT PRIMARY KEY, kind TEXT, expense_id INTEGER); INSERT INTO sub_payments VALUES(1,10),(2,NULL); INSERT INTO files VALUES('a','receipt',10),('b','photo',10),('c','receipt',11);");
  m.up(t); m.up(t);
  assert.deepEqual(t.prepare('SELECT id, sub_payment_id FROM files ORDER BY id').all().map(r => ({ ...r })), [{ id: 'a', sub_payment_id: 1 }, { id: 'b', sub_payment_id: null }, { id: 'c', sub_payment_id: null }]);
  m.down(t);
  assert.ok(!t.prepare('PRAGMA table_info(files)').all().some(c => c.name === 'sub_payment_id'));
  assert.equal(t.prepare('SELECT COUNT(*) n FROM files').get().n, 3, 'no record lost');
});
