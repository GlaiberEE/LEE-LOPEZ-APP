'use strict';
// v2.42.2 — Marking a task done: the day it was finished, the order by date, and the rough-in list that does not come back.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

let server, base, dir, cookie = '';
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-done-'));
  server = createServer({ dataDir: dir });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); server.db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const call = async (method, url, body) => {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', 'X-Lang': 'en', ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  return { status: res.status, data: await res.json().catch(() => null) };
};
let job;
test('preparación', async () => {
  await call('POST', '/api/setup', { name: 'Rob', username: 'rob', password: 'contrasena-larga-1' });
  job = (await call('POST', '/api/jobs', { client_name: 'Test', project_type: 'otro', template: 'blank', status: 'activo' })).data.id;
  for (const title of ['A first', 'B second', 'C third', 'D fourth']) await call('POST', `/api/jobs/${job}/tasks`, { title });
});

test('done: with the day it was finished, never in the future; done tasks go first, by that day', async () => {
  const ids = Object.fromEntries((await call('GET', `/api/jobs/${job}`)).data.tasks.map(t => [t.title[0], t.id]));
  const fut = await call('PUT', `/api/tasks/${ids.C}`, { status: 'hecho', done_date: '2099-01-01' });
  assert.equal(fut.status, 400); assert.match(fut.data.error, /future/);
  assert.equal((await call('PUT', `/api/tasks/${ids.C}`, { status: 'hecho', done_date: '2026-12-01' })).status, 200);
  assert.equal((await call('PUT', `/api/tasks/${ids.D}`, { status: 'hecho', done_date: '2026-11-20' })).status, 200);
  const list = (await call('GET', `/api/jobs/${job}`)).data.tasks;
  assert.deepEqual(list.map(t => t.title[0]), ['D', 'C', 'A', 'B'], 'done by date first, then the rest in plan order');
  assert.equal(list.length, 4, 'nothing repeats');
  assert.equal(list.find(t => t.id === ids.C).done_date, '2026-12-01');
});

test('rough-in: removing every item does not bring them back', async () => {
  const j2 = (await call('POST', '/api/jobs', { client_name: 'Rough', project_type: 'patio_cover', template: 'base', status: 'activo' })).data.id;
  let r = (await call('GET', `/api/jobs/${j2}/roughin`)).data;
  assert.ok(r.items.length > 0, 'the app makes the list once');
  await call('POST', `/api/roughin/${r.items[0].id}/na`, { reason: 'Not here' });
  for (const it of r.items) assert.equal((await call('DELETE', `/api/roughin/${it.id}`)).status, 200);
  for (let k = 0; k < 2; k++) { r = (await call('GET', `/api/jobs/${j2}/roughin`)).data; assert.equal(r.items.length, 0, 'still empty'); }
  // even without the "removed" entries in the history, the list was already made once for this job
  server.db.prepare("DELETE FROM audit_log WHERE entity='rough-in' AND action='borrar'").run();
  assert.equal((await call('GET', `/api/jobs/${j2}/roughin`)).data.items.length, 0);
});
