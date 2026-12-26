'use strict';
// v2.47 (synthetic data only): "To review" lists exactly what the Home number counts, by kind.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

let server, base, dir;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-v247-'));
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
let job, subUser;
const status = async c => (await c.get('/api/status')).data.user.pending;

test('setup with fake data', async () => {
  await rob.post('/api/setup', { name: 'Rob', username: 'rob', password: 'contrasena-larga-1' });
  subUser = (await rob.post('/api/users', { name: 'Test Sub', username: 'testsub', password: 'contrasena-testsub', role: 'worker' })).data.id;
  await sub.post('/api/login', { username: 'testsub', password: 'contrasena-testsub' });
  job = (await rob.post('/api/jobs', { client_name: 'Fake Client', project_type: 'otro', template: 'blank', status: 'activo' })).data.id;
  await rob.post(`/api/jobs/${job}/subs`, { name: 'Test Sub', trade: 'Framing', agreed_cents: 0, user_id: subUser });
});

test('nothing waiting: 0 and an empty list', async () => {
  const r = (await rob.get('/api/review')).data;
  assert.equal(r.total, 0); assert.equal(await status(rob), 0);
  assert.deepEqual([r.approve, r.docs, r.scans, r.notices, r.cases, r.sales, r.sms].map(x => x.length), [0, 0, 0, 0, 0, 0, 0]);
});

test('a sub document to review is listed and counted once, under its kind', async () => {
  const d = (await sub.post('/api/docs', { job_id: job, type: 'estimate', number: 'E-1', description: 'Framing', lines: [{ desc: 'Framing', qty: 1, unit_cents: 120000 }] })).data;
  const r = (await rob.get('/api/review')).data;
  assert.deepEqual(r.docs, [d.id]); assert.equal(r.total, 1);
  assert.equal(await status(rob), 1, 'the Home number is the same list');
  await rob.post(`/api/docs/${d.id}/decide`, { action: 'accept' });
  assert.equal((await rob.get('/api/review')).data.total, 0, 'reviewed → off the list');
});

test('a new client counts once (before, it could count twice)', async () => {
  const lead = (await rob.post('/api/jobs', { client_name: 'New Lead', project_type: 'otro', template: 'blank', status: 'prospecto' })).data.id;
  server.db.prepare('UPDATE jobs SET lead_new=1 WHERE id=?').run(lead);
  const r = (await rob.get('/api/review')).data;
  assert.deepEqual(r.sales.map(s => [s.id, s.why]), [[lead, 'new']]);
  assert.equal(r.total, 1); assert.equal(await status(rob), 1);
  server.db.prepare('UPDATE jobs SET lead_new=0 WHERE id=?').run(lead);
});

test('with two owners: a request from Jack is "approve" for Rob, and "waiting" (not counted) for Jack', async () => {
  await rob.post('/api/users', { name: 'Jack', username: 'jack', password: 'contrasena-jack-1', role: 'owner' });
  await jack.post('/api/login', { username: 'jack', password: 'contrasena-jack-1' });
  const s = (await jack.post(`/api/jobs/${job}/subs`, { name: 'Other Sub', trade: 'Roofing', agreed_cents: 100000 })).data;
  const p = await jack.post(`/api/subs/${s.id}/payments`, { amount_cents: 50000, date: '2026-12-20', method: 'Zelle', reason: 'Deposit' });
  assert.equal(p.data.pending, true);
  const forRob = (await rob.get('/api/review')).data, forJack = (await jack.get('/api/review')).data;
  assert.equal(forRob.approve.length, 1); assert.equal(forRob.total, 1); assert.equal(await status(rob), 1);
  assert.equal(forJack.approve.length, 0); assert.equal(forJack.waiting, 1); assert.equal(forJack.total, 0, 'his own request is not his to do');
});

test('a sub sees only his own list (no company money)', async () => {
  const r = (await sub.get('/api/review')).data;
  assert.deepEqual([r.approve, r.docs, r.scans, r.sms].map(x => x.length), [0, 0, 0, 0]);
  assert.equal(r.total, await status(sub));
});

test('a PM can open his list, and it matches his number', async () => {
  const pmId = (await rob.post('/api/users', { name: 'Pat PM', username: 'patpm', password: 'contrasena-pm-123', role: 'pm' })).data.id;
  server.db.prepare('UPDATE jobs SET pm_id=? WHERE id=?').run(pmId, job);
  const pm = client(); await pm.post('/api/login', { username: 'patpm', password: 'contrasena-pm-123' });
  await sub.post('/api/docs', { job_id: job, type: 'estimate', number: 'E-9', description: 'Extra', lines: [{ desc: 'Extra', qty: 1, unit_cents: 30000 }] });
  const r = await pm.get('/api/review');
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.docs.length, 1); assert.equal(r.data.approve.length, 0, 'a PM does not approve owner requests');
  assert.equal(r.data.total, await status(pm));
});

test('a PM can add the proof to a payment on his job (v2.46 said so; the route was missing for PMs)', async () => {
  const pm = client(); await pm.post('/api/login', { username: 'patpm', password: 'contrasena-pm-123' });
  const s = (await rob.post(`/api/jobs/${job}/subs`, { name: 'Proof Sub', trade: 'Paint', agreed_cents: 10000 })).data;
  server.db.prepare("INSERT INTO sub_payments(sub_id,job_id,date,amount_cents,method,created_by) VALUES(?,?,?,?,?,?)").run(s.id, job, '2026-12-20', 5000, 'Zelle', 1);
  const pid = server.db.prepare('SELECT MAX(id) m FROM sub_payments').get().m;
  const JPG = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 7)]).toString('base64');
  const r = await pm.post(`/api/sub-payments/${pid}/receipt`, { receipt: JPG });
  assert.equal(r.status, 200, JSON.stringify(r.data));
});
