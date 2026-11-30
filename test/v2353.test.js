'use strict';
// v2.35.3 — "Probar la AI": el dueño ve si la AI funciona o el error exacto.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
delete process.env.ANTHROPIC_API_KEY; delete process.env.XAI_API_KEY;
const { createServer } = require('../server');

let server, base, dir;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-v2353-'));
  server = createServer({ dataDir: dir, scanExtractor: async () => { throw new Error('credit balance is too low'); } });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); server.db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
function client() {
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: res.status, data: await res.json() };
  };
  return { get: u => call('GET', u), post: (u, b = {}) => call('POST', u, b) };
}
const owner = client(), sub = client();
const JPG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]).toString('base64');

test('sin clave: dice claramente que falta la clave; solo los dueños lo ven', async () => {
  await owner.post('/api/setup', { name: 'Dueño', username: 'dueno', password: 'contrasena-larga-1' });
  await owner.post('/api/users', { name: 'Pedro', username: 'pedro', password: 'contrasena-pedro', role: 'worker' });
  await sub.post('/api/login', { username: 'pedro', password: 'contrasena-pedro' });
  const r = await owner.get('/api/ai/check');
  assert.equal(r.status, 200); assert.equal(r.data.ok, false);
  assert.match(r.data.error, /ANTHROPIC_API_KEY/);
  assert.equal((await sub.get('/api/ai/check')).status, 403, 'el sub no ve esto');
});

test('muestra el último error al leer un ticket', async () => {
  const job = (await owner.post('/api/jobs', { template: 'base', client_name: 'Prueba', address: '1 Oak', project_type: 'otro', status: 'activo' })).data.id;
  const s = await owner.post('/api/scans', { file: JPG, job_id: job });
  assert.ok(s.data.error);
  const r = await owner.get('/api/ai/check');
  assert.ok(r.data.last_scan_error && /credit balance/.test(r.data.last_scan_error.msg), 'se ve la razón exacta');
});
