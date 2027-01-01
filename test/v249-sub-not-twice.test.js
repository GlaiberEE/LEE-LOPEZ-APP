'use strict';
// v2.49 (synthetic data only): a sub added by name only and $0 who sends an invoice is not repeated on the job.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

let server, base, dir;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-v249-'));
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
  return { get: u => call('GET', u), post: (u, b = {}) => call('POST', u, b), put: (u, b = {}) => call('PUT', u, b), del: (u, b) => call('DELETE', u, b) };
}
const rob = client(), jack = client(), sub = client();
const db = () => server.db;
let su, job;
const rows = j => server.db.prepare('SELECT id, name, user_id, agreed_cents FROM subs WHERE job_id=? ORDER BY id').all(j).map(r => ({ ...r }));

test('setup with fake data', async () => {
  await rob.post('/api/setup', { name: 'Rob', username: 'rob', password: 'contrasena-larga-1' });
  su = (await rob.post('/api/users', { name: 'Salomon Olivas', username: 'salomon', password: 'contrasena-sal-1', role: 'worker' })).data.id;
  await sub.post('/api/login', { username: 'salomon', password: 'contrasena-sal-1' });
  job = (await rob.post('/api/jobs', { client_name: 'Fake Client', project_type: 'otro', template: 'blank', status: 'activo' })).data.id;
});

test('added by name only with $0, then his invoice: the same row gets his app user and the invoice; no second row', async () => {
  const a = (await rob.post(`/api/jobs/${job}/subs`, { name: 'Salomón  olivas', trade: 'Carpentry', agreed_cents: 0 })).data.id;
  await rob.post(`/api/jobs/${job}/tasks`, { title: 'Frame', assignee_id: su }); // he sees the job through his task
  const inv = (await sub.post('/api/docs', { job_id: job, type: 'invoice', lines: [{ desc: 'Framing', qty: 1, unit_cents: 150000 }] })).data;
  assert.equal((await rob.post(`/api/docs/${inv.id}/decide`, { action: 'accept' })).status, 200);
  assert.deepEqual(rows(job), [{ id: a, name: 'Salomón  olivas', user_id: su, agreed_cents: 150000 }], 'one row: tied to his user');
  assert.ok(server.db.prepare("SELECT 1 FROM audit_log WHERE entity='sub' AND entity_id=? AND summary LIKE '%tied to their app user%'").get(a));
});

test('adding him again: by app user when he is there by name only → it says to use ✎; same trade again → asks', async () => {
  const j2 = (await rob.post('/api/jobs', { client_name: 'Job 2', project_type: 'otro', template: 'blank', status: 'activo' })).data.id;
  await rob.post(`/api/jobs/${j2}/subs`, { name: 'Salomon Olivas', trade: 'Carpentry', agreed_cents: 0 });
  const r = await rob.post(`/api/jobs/${j2}/subs`, { name: 'Salomon Olivas', trade: 'Carpentry', agreed_cents: 0, user_id: su });
  assert.equal(r.status, 409); assert.match(r.data.error, /✎/);
  const r2 = await rob.post(`/api/jobs/${j2}/subs`, { name: 'Salomon Olivas', trade: 'Carpentry', agreed_cents: 0 });
  assert.equal(r2.status, 409, 'same name and same trade: asked first');
  assert.equal((await rob.post(`/api/jobs/${j2}/subs`, { name: 'Salomon Olivas', trade: 'Carpentry', confirm_same: true })).status, 200, 'unless confirmed');
  assert.equal((await rob.post(`/api/jobs/${j2}/subs`, { name: 'Salomon Olivas', trade: 'Electrical', agreed_cents: 0 })).status, 200, 'another trade is another contract: fine');
});

test('a repeated row from before is marked, and the empty one says it can be removed', async () => {
  const j3 = (await rob.post('/api/jobs', { client_name: 'Job 3', project_type: 'otro', template: 'blank', status: 'activo' })).data.id;
  // as before v2.49: a row by name only, and a second row of his user (made directly, as the old version did)
  server.db.prepare("INSERT INTO subs(job_id,name,trade,agreed_cents) VALUES(?,?,?,0)").run(j3, 'Salomon Olivas', 'Carpentry');
  server.db.prepare("INSERT INTO subs(job_id,name,trade,agreed_cents,user_id) VALUES(?,?,?,150000,?)").run(j3, 'Salomon Olivas', 'Carpentry', su);
  const subs = (await rob.get(`/api/jobs/${j3}`)).data.subs;
  assert.deepEqual(subs.map(s => [!!s.dup, !!s.dup_empty]), [[true, true], [true, false]]);
  assert.equal((await rob.del(`/api/subs/${subs[0].id}`, { reason: 'Repeated row' })).status, 200);
  assert.ok(!(await rob.get(`/api/jobs/${j3}`)).data.subs.some(s => s.dup), 'no warning after removing it');
});

test('"Join repeated": payments, invoices and expenses move to the row that stays; nothing changes amount; both owners approve', async () => {
  const j4 = (await rob.post('/api/jobs', { client_name: 'Job 4', project_type: 'otro', template: 'blank', status: 'activo' })).data.id;
  // as before v2.49: payments on the row by name, the invoice on a second row of his user
  const a = Number(server.db.prepare("INSERT INTO subs(job_id,name,trade,agreed_cents) VALUES(?,?,?,100000)").run(j4, 'Salomon Olivas', 'Carpentry').lastInsertRowid);
  const b = Number(server.db.prepare("INSERT INTO subs(job_id,name,trade,agreed_cents,user_id) VALUES(?,?,?,150000,?)").run(j4, 'Salomon Olivas', 'Carpentry', su).lastInsertRowid);
  assert.equal((await rob.post(`/api/subs/${a}/payments`, { amount_cents: 40000, date: '2026-12-20', method: 'Zelle' })).status, 200);
  await rob.post(`/api/jobs/${j4}/tasks`, { title: 'Frame', assignee_id: su });
  const inv = (await sub.post('/api/docs', { job_id: j4, type: 'invoice', sub_id: b, lines: [{ desc: 'Framing', qty: 1, unit_cents: 150000 }] })).data;
  await rob.post(`/api/docs/${inv.id}/decide`, { action: 'accept', add_to_agreed: false });
  const money = () => server.db.prepare('SELECT (SELECT COALESCE(SUM(amount_cents),0) FROM expenses WHERE job_id=?) e, (SELECT COALESCE(SUM(amount_cents),0) FROM sub_payments WHERE job_id=?) p').get(j4, j4);
  const before = { ...money() }, agreedBefore = server.db.prepare('SELECT SUM(agreed_cents) s FROM subs WHERE job_id=?').get(j4).s;
  assert.equal((await rob.post(`/api/subs/${a}/merge`, { into: a })).status, 400, 'not into itself');
  const r = await rob.post(`/api/subs/${a}/merge`, { into: b });
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.deepEqual(r.data.moved.sub_payments, 1);
  const left = rows(j4);
  assert.deepEqual(left.map(x => x.id), [b], 'one row left');
  assert.equal(left[0].agreed_cents, agreedBefore, 'the agreed amounts add up');
  assert.deepEqual({ ...money() }, before, 'no amount changes');
  assert.equal(server.db.prepare('SELECT COUNT(*) n FROM sub_payments WHERE sub_id=?').get(b).n, 1);
  assert.ok(server.db.prepare("SELECT 1 FROM audit_log WHERE entity='sub' AND entity_id=? AND summary LIKE 'Joined the repeated row%'").get(b));
  // two owners: it waits for the other one
  await rob.post('/api/users', { name: 'Jack', username: 'jack', password: 'contrasena-jack-1', role: 'owner' });
  await jack.post('/api/login', { username: 'jack', password: 'contrasena-jack-1' });
  const c = Number(server.db.prepare("INSERT INTO subs(job_id,name,trade,agreed_cents) VALUES(?,?,?,0)").run(j4, 'Salomon Olivas', 'Carpentry').lastInsertRowid);
  server.db.prepare("INSERT INTO sub_payments(sub_id,job_id,date,amount_cents,method,created_by) VALUES(?,?,?,?,?,?)").run(c, j4, '2026-12-21', 5000, 'Zelle', 1);
  const p = await rob.post(`/api/subs/${c}/merge`, { into: b, reason: 'Same person' });
  assert.equal(p.status, 200); assert.equal(p.data.pending, true);
  assert.equal(rows(j4).length, 2, 'nothing moved yet');
  const ok = await jack.post(`/api/change-requests/${p.data.request_id}/decide`, { action: 'approve' });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.deepEqual(rows(j4).map(x => x.id), [b]);
  // a different person cannot be joined
  const other = Number(server.db.prepare("INSERT INTO subs(job_id,name,trade,agreed_cents) VALUES(?,?,?,0)").run(j4, 'Luis Perez', 'Roofing').lastInsertRowid);
  assert.equal((await jack.post(`/api/subs/${other}/merge`, { into: b, reason: 'x' })).status, 400, 'a different person is refused right away');
  assert.equal(rows(j4).length, 2, 'nothing joined');
});
