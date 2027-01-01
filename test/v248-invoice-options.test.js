'use strict';
// v2.48 (synthetic data only): a sub picks, on each invoice line, what he quoted or a line item of his trade; the owner gets the line item already set.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

let server, base, dir;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-v248-'));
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
let job, other, est, L1, L2, L3, X;
const parts = id => server.db.prepare('SELECT line_id, amount_cents FROM expenses WHERE doc_id=? ORDER BY amount_cents DESC').all(id).map(r => [r.line_id, r.amount_cents]);

test('setup with fake data', async () => {
  await rob.post('/api/setup', { name: 'Rob', username: 'rob', password: 'contrasena-larga-1' });
  const su = (await rob.post('/api/users', { name: 'Test Sub', username: 'testsub', password: 'contrasena-testsub', role: 'worker' })).data.id;
  await sub.post('/api/login', { username: 'testsub', password: 'contrasena-testsub' });
  job = (await rob.post('/api/jobs', { client_name: 'Fake Client', project_type: 'otro', template: 'blank', status: 'activo' })).data.id;
  other = (await rob.post('/api/jobs', { client_name: 'Other', project_type: 'otro', template: 'blank', status: 'activo' })).data.id;
  L1 = (await rob.post(`/api/jobs/${job}/lines`, { code: 'L1', trade: 'Patio cover', sold_cents: 900000 })).data.id;
  L2 = (await rob.post(`/api/jobs/${job}/lines`, { code: 'L2', trade: 'Pergola framing', sold_cents: 500000 })).data.id;
  L3 = (await rob.post(`/api/jobs/${job}/lines`, { code: 'L3', trade: 'Electrical', sold_cents: 300000 })).data.id;
  X = (await rob.post(`/api/jobs/${other}/lines`, { code: 'X1', trade: 'Pergola', sold_cents: 1 })).data.id;
  const s = (await rob.post(`/api/jobs/${job}/subs`, { name: 'Test Sub', trade: 'Pergola', agreed_cents: 0, user_id: su })).data.id;
  await rob.put(`/api/subs/${s}/line`, { line_id: L1 });
  est = (await sub.post('/api/docs', { job_id: job, type: 'estimate', number: 'E-1', description: 'Patio cover', lines: [{ desc: 'Posts and beams', qty: 1, unit_cents: 400000 }, { desc: 'Roof panels', qty: 1, unit_cents: 200000 }] })).data.id;
  assert.equal((await rob.post(`/api/docs/${est}/decide`, { action: 'accept' })).status, 200);
});

test('the options depend on the sub: what he quoted, and the line items of his trade, with no company money', async () => {
  const o = (await sub.get(`/api/docs/options?job=${job}`)).data;
  assert.deepEqual(o.quoted.map(q => [q.src, q.desc, q.left_cents, q.line_id]), [[`e:${est}:0`, 'Posts and beams', 400000, L1], [`e:${est}:1`, 'Roof panels', 200000, L1]]);
  assert.deepEqual(o.line_items.map(l => l.id).sort(), [L1, L2].sort(), 'his line item and the one of his trade; not Electrical');
  assert.ok(!JSON.stringify(o.line_items).match(/sold|cost|price/), 'no company prices');
  assert.equal((await rob.get(`/api/docs/options?job=${job}`)).status, 403, 'only for subs');
});

test('his invoice keeps what each line bills and its line item; the owner gets it already set', async () => {
  assert.equal((await sub.post('/api/docs', { job_id: job, type: 'invoice', lines: [{ desc: 'x', qty: 1, unit_cents: 100, line_id: X }] })).status, 400, 'a line item of another job');
  const inv = (await sub.post('/api/docs', { job_id: job, type: 'invoice', number: 'I-1', lines: [
    { desc: 'Posts and beams (50%)', qty: 1, unit_cents: 200000, src: `e:${est}:0`, line_id: L1 },
    { desc: 'Extra pergola blocking', qty: 1, unit_cents: 30000, line_id: L2 }] })).data;
  assert.deepEqual(inv.lines.map(l => [l.src || null, l.line_id]), [[`e:${est}:0`, L1], [null, L2]]);
  const o = (await sub.get(`/api/docs/options?job=${job}`)).data;
  assert.equal(o.quoted[0].left_cents, 200000, 'what is left to bill goes down'); assert.equal(o.quoted[0].billed_cents, 200000);
  // the owner approves without touching anything: one expense per line item, as the sub chose
  assert.equal((await rob.post(`/api/docs/${inv.id}/decide`, { action: 'accept' })).status, 200);
  assert.deepEqual(parts(inv.id), [[L1, 200000], [L2, 30000]]);
});

test('a line with no choice goes to the sub\'s line item, as before', async () => {
  const inv = (await sub.post('/api/docs', { job_id: job, type: 'invoice', number: 'I-2', lines: [{ desc: 'Cleanup', qty: 1, unit_cents: 15000 }] })).data;
  assert.ok(!('line_id' in inv.lines[0]));
  await rob.post(`/api/docs/${inv.id}/decide`, { action: 'accept' });
  assert.deepEqual(parts(inv.id), [[L1, 15000]]);
});

test('the phone notice brings the number for the app icon', async () => {
  const sub2 = (await sub.post('/api/docs', { job_id: job, type: 'invoice', number: 'I-3', lines: [{ desc: 'More', qty: 1, unit_cents: 1000 }] })).data;
  const n = (await rob.get('/api/push/latest')).data;
  assert.equal(n.pending, (await rob.get('/api/review')).data.total); assert.ok(n.pending >= 1, String(sub2.id));
});
