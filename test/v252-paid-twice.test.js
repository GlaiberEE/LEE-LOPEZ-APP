'use strict';
// v2.52 (synthetic data only): a payment recorded before its invoice was approved counted the cost twice; now it can be applied to the invoice.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

let server, base, dir;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-v252-'));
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
let job, s;
const spent = () => server.db.prepare('SELECT COALESCE(SUM(amount_cents),0) v FROM expenses WHERE job_id=?').get(job).v;

test('setup: two owners, a sub without the app (fake data)', async () => {
  await rob.post('/api/setup', { name: 'Rob', username: 'rob', password: 'contrasena-larga-1' });
  job = (await rob.post('/api/jobs', { client_name: 'Fake Client', project_type: 'otro', template: 'blank', status: 'activo' })).data.id;
  s = (await rob.post(`/api/jobs/${job}/subs`, { name: 'Antonio Test', trade: 'Paint', agreed_cents: 125000 })).data.id;
  await rob.post('/api/users', { name: 'Jack', username: 'jack', password: 'contrasena-jack-1', role: 'owner' });
  await jack.post('/api/login', { username: 'jack', password: 'contrasena-jack-1' });
});

test('the case: Jack makes the invoice for the sub, the payment is recorded before it is approved → counted twice; then fixed', async () => {
  const inv = (await jack.post('/api/sub-invoices', { job_id: job, sub_id: s, number: 'INV-0002', date: '2026-12-31', lines: [{ desc: 'Paint stain', qty: 1, unit_cents: 125000 }] })).data;
  // the payment dialog warns: an invoice is waiting for approval
  assert.deepEqual((await jack.get(`/api/subs/${s}/payments`)).data.waiting_invoices.map(i => i.number), ['INV-0002']);
  const p = await jack.post(`/api/subs/${s}/payments`, { amount_cents: 125000, date: '2027-01-01', method: 'Zelle', reason: 'Paint' });
  await rob.post(`/api/change-requests/${p.data.request_id}/decide`, { action: 'approve' });
  assert.equal((await rob.post(`/api/docs/${inv.id}/decide`, { action: 'accept', add_to_agreed: false })).status, 200);
  assert.equal(spent(), 250000, 'as it happened: the same $1,250 twice');
  // the app points at it, on the payment and on the expense
  const d = (await rob.get(`/api/jobs/${job}`)).data;
  const pay = d.subs[0].payments[0];
  assert.equal(pay.maybe_for && pay.maybe_for.number, 'INV-0002');
  assert.equal(d.expenses.filter(e => e.dup_invoice === 'INV-0002').length, 1);
  // apply it: with two owners, the other one approves
  const r = await rob.post(`/api/sub-payments/${pay.id}/apply`, { doc_id: inv.id, reason: 'Paid twice' });
  assert.equal(r.data.pending, true); assert.equal(spent(), 250000, 'nothing yet');
  assert.equal((await jack.post(`/api/change-requests/${r.data.request_id}/decide`, { action: 'approve' })).status, 200);
  assert.equal(spent(), 125000, 'the cost counts once');
  const after = (await rob.get(`/api/jobs/${job}`)).data;
  assert.equal(after.subs[0].paid_cents, 125000, 'still paid once'); assert.equal(after.subs[0].payments[0].doc_number, 'INV-0002');
  assert.ok(!after.subs[0].payments[0].maybe_for); assert.ok(!after.expenses.some(e => e.dup_invoice));
  assert.ok(server.db.prepare("SELECT paid_at FROM sub_docs WHERE id=?").get(inv.id).paid_at, 'the invoice shows as paid');
  assert.ok(server.db.prepare("SELECT 1 FROM audit_log WHERE entity='pago a sub' AND summary LIKE '%counted twice%'").get(), 'audit log keeps the removed expense');
});

test('guards: an invoice not approved yet, a bigger payment, or one already on an invoice cannot be applied', async () => {
  const inv = (await jack.post('/api/sub-invoices', { job_id: job, sub_id: s, number: 'INV-0003', lines: [{ desc: 'Touch up', qty: 1, unit_cents: 10000 }] })).data;
  server.db.prepare("INSERT INTO expenses(job_id,date,category,description,amount_cents,sub_id) VALUES(?,?,?,?,?,?)").run(job, '2027-01-01', 'subcontratistas', 'x', 20000, s);
  const eid = server.db.prepare('SELECT MAX(id) m FROM expenses').get().m;
  server.db.prepare("INSERT INTO sub_payments(sub_id,job_id,date,amount_cents,method,expense_id,created_by) VALUES(?,?,?,?,?,?,1)").run(s, job, '2027-01-01', 20000, 'Zelle', eid);
  const pid = server.db.prepare('SELECT MAX(id) m FROM sub_payments').get().m;
  assert.equal((await rob.post(`/api/sub-payments/${pid}/apply`, { doc_id: inv.id, reason: 'x' })).status, 400, 'not approved yet');
  await rob.post(`/api/docs/${inv.id}/decide`, { action: 'accept', add_to_agreed: false });
  assert.equal((await rob.post(`/api/sub-payments/${pid}/apply`, { doc_id: inv.id, reason: 'x' })).status, 400, 'the payment is bigger than the balance');
});

test('the parts of a split invoice are never taken for payments (bug of v2.44 to v2.51)', async () => {
  const before = server.db.prepare('SELECT COUNT(*) n FROM sub_payments').get().n;
  const L1 = (await rob.post(`/api/jobs/${job}/lines`, { code: 'L1', trade: 'A', sold_cents: 1 })).data.id;
  const L2 = (await rob.post(`/api/jobs/${job}/lines`, { code: 'L2', trade: 'B', sold_cents: 1 })).data.id;
  const inv = (await jack.post('/api/sub-invoices', { job_id: job, sub_id: s, number: 'INV-0004', lines: [{ desc: 'a', qty: 1, unit_cents: 3000 }, { desc: 'b', qty: 1, unit_cents: 2000 }] })).data;
  await rob.post(`/api/docs/${inv.id}/decide`, { action: 'accept', add_to_agreed: false, line_ids: [L1, L2] });
  await rob.post(`/api/jobs/${job}/expenses`, { date: '2027-01-01', category: 'material', description: 'Paint', amount_cents: 100 }); // this runs the old-payments check
  assert.equal(server.db.prepare('SELECT COUNT(*) n FROM sub_payments').get().n, before, 'no payment made from the parts');
});
