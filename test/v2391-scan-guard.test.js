'use strict';
// v2.39.1 — escanear con cuidado del dinero de la AI: el sub necesita una obra activa,
// la misma foto no se vuelve a leer, y un ticket ya escaneado se detecta (datos inventados).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

let calls = 0;
const JPG = obj => 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(JSON.stringify(obj))]).toString('base64');
const fakeExtract = async ({ buf }) => { calls++; const o = JSON.parse(buf.slice(3).toString()); return { vendor: '', date: '', total_cents: null, tax_cents: null, items: [], category: 'material', job_hint: '', doc_type: 'receipt', text: '', ...o }; };

let server, base, dir;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-guard-'));
  server = createServer({ dataDir: dir, scanExtractor: fakeExtract });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); server.db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
function client() {
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  return { get: u => call('GET', u), post: (u, b = {}) => call('POST', u, b), put: (u, b = {}) => call('PUT', u, b) };
}
const o = client(), w = client();
let j1, j2, wid;

test('preparación', async () => {
  await o.post('/api/setup', { name: 'Dueño', username: 'dueno', password: 'contrasena-larga-1' });
  wid = (await o.post('/api/users', { name: 'Pedro', username: 'pedro', password: 'contrasena-pedro', role: 'worker' })).data.id;
  await w.post('/api/login', { username: 'pedro', password: 'contrasena-pedro' });
  j1 = (await o.post('/api/jobs', { template: 'base', client_name: 'Uno', address: '1 Oak', project_type: 'otro', status: 'activo' })).data.id;
  j2 = (await o.post('/api/jobs', { template: 'base', client_name: 'Dos', address: '2 Elm', project_type: 'otro', status: 'activo' })).data.id;
});

test('un sub sin obra no puede escanear y no se gasta la AI', async () => {
  const before = calls;
  const r = await w.post('/api/scans', { file: JPG({ vendor: 'Lowes', total_cents: 1000, date: '2026-12-01' }) });
  assert.equal(r.status, 403); assert.match(r.data.error, /obra/i);
  assert.equal(calls, before, 'no se llamó a la AI');
});

test('con una obra terminada tampoco; con una activa sí, y solo en sus obras', async () => {
  await o.post(`/api/jobs/${j1}/subs`, { name: 'Pedro', trade: 'Carpintería', agreed_cents: 100000, user_id: wid });
  const tz = await o.put(`/api/jobs/${j1}`, { status: 'terminado' }); assert.equal(tz.status, 200, JSON.stringify(tz.data));
  const before = calls;
  assert.equal((await w.post('/api/scans', { file: JPG({ vendor: 'Lowes', total_cents: 1100, date: '2026-12-01' }) })).status, 403, 'solo una obra terminada');
  assert.equal(calls, before);
  await o.post(`/api/jobs/${j2}/subs`, { name: 'Pedro', trade: 'Carpintería', agreed_cents: 100000, user_id: wid });
  assert.equal((await w.post('/api/scans', { file: JPG({ vendor: 'Lowes', total_cents: 1200, date: '2026-12-01' }), job_id: j1 })).status, 403, 'obra terminada aunque sea suya');
  const ok = await w.post('/api/scans', { file: JPG({ vendor: 'Lowes', total_cents: 1300, date: '2026-12-01' }) });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.job_id, j2, 'se sugiere su única obra activa');
});

test('la misma foto otra vez no se vuelve a leer con la AI y sale como repetida', async () => {
  const f = JPG({ vendor: 'Home Depot', ticket: 'HD-77', total_cents: 5000, date: '2026-12-02' });
  const a = await o.post('/api/scans', { file: f, job_id: j2 });
  const before = calls;
  const b = await o.post('/api/scans', { file: f, job_id: j2 });
  assert.equal(b.status, 200);
  assert.equal(calls, before, 'no se pagó otra lectura');
  assert.equal(b.data.data.ticket, 'HD-77', 'usa la lectura de antes');
  assert.ok(b.data.duplicate && b.data.duplicate.same_scan);
  assert.ok(a.data.id < b.data.id);
});

test('otra foto del mismo ticket, sin guardar todavía: se avisa y al guardar se pide confirmar', async () => {
  const a = await o.post('/api/scans', { file: JPG({ vendor: 'ABC Supply Carrollton', ticket: 'A-9001', total_cents: 11691, date: '2026-11-06', n: 1 }), job_id: j2 });
  const b = await o.post('/api/scans', { file: JPG({ vendor: 'ABC Supply', ticket: 'A9001', total_cents: 11691, date: '2026-11-06', n: 2 }), job_id: j2 });
  assert.equal(a.data.duplicate, null, 'el primero no se marca');
  assert.ok(b.data.duplicate && b.data.duplicate.pending_scan, 'el segundo dice que ya se escaneó');
  assert.equal(b.data.duplicate.scan_id, a.data.id);
  const body = { job_id: j2, amount_cents: 11691, date: '2026-11-06', vendor: 'ABC Supply', category: 'material' };
  assert.equal((await o.post(`/api/scans/${b.data.id}/file`, body)).status, 409, 'no se guarda solo');
  assert.equal((await o.post(`/api/scans/${a.data.id}/file`, body)).status, 200, 'el primero se guarda normal');
  const again = await o.post(`/api/scans/${b.data.id}/file`, body);
  assert.equal(again.status, 409, 'ahora ya está registrado');
  const forced = await o.post(`/api/scans/${b.data.id}/file`, { ...body, confirm_duplicate: true });
  assert.equal(forced.status, 200, 'si de verdad es otro, se puede guardar confirmando');
});
