'use strict';
// v2.38.4 — un sub con dos o más trades en la misma obra escoge a cuál va su invoice (datos inventados).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

let server, base, dir;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-trades-'));
  server = createServer({ dataDir: dir });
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

test('sub con dos trades: tiene que escoger el trade, solo los suyos, y el invoice cae en ese trade', async () => {
  const o = client(), w = client(), w2 = client();
  await o.post('/api/setup', { name: 'Dueño', username: 'dueno', password: 'contrasena-larga-1' });
  const pedro = (await o.post('/api/users', { name: 'Pedro', username: 'pedro', password: 'contrasena-pedro', role: 'worker' })).data.id;
  const luis = (await o.post('/api/users', { name: 'Luis', username: 'luis', password: 'contrasena-luis1', role: 'worker' })).data.id;
  await w.post('/api/login', { username: 'pedro', password: 'contrasena-pedro' });
  await w2.post('/api/login', { username: 'luis', password: 'contrasena-luis1' });
  const job = (await o.post('/api/jobs', { template: 'base', client_name: 'Prueba', address: '1 Oak', project_type: 'otro', status: 'activo' })).data.id;
  const pc = (await o.post(`/api/jobs/${job}/lines`, { code: 'PC-01', trade: 'Patio cover', sold_cents: 2000000 })).data.id;
  const el = (await o.post(`/api/jobs/${job}/lines`, { code: 'EL-01', trade: 'Electrical', sold_cents: 500000 })).data.id;
  const a = (await o.post(`/api/jobs/${job}/subs`, { name: 'Pedro', trade: 'Carpintería', agreed_cents: 1200000, user_id: pedro })).data.id;
  const b = (await o.post(`/api/jobs/${job}/subs`, { name: 'Pedro', trade: 'Electricidad', agreed_cents: 300000, user_id: pedro })).data.id;
  const c = (await o.post(`/api/jobs/${job}/subs`, { name: 'Luis', trade: 'Concreto', agreed_cents: 100000, user_id: luis })).data.id;
  assert.equal((await o.put(`/api/subs/${a}/line`, { line_id: pc })).status, 200);
  assert.equal((await o.put(`/api/subs/${b}/line`, { line_id: el })).status, 200);

  const tr = await w.get(`/api/docs/trades?job=${job}`);
  assert.equal(tr.status, 200);
  assert.deepEqual(tr.data.map(x => x.id), [a, b]);
  assert.deepEqual(tr.data[1], { id: b, trade: 'Electricidad', code: 'EL-01' }, 'sin dinero');
  assert.equal((await o.get(`/api/docs/trades?job=${job}`)).status, 403, 'es solo para el sub');

  const inv = { job_id: job, type: 'invoice', lines: [{ desc: 'Luces', qty: 1, unit_cents: 50000 }] };
  const sin = await w.post('/api/docs', inv);
  assert.equal(sin.status, 400, 'con dos trades tiene que escoger'); assert.match(sin.data.error, /trade/i);
  assert.equal((await w.post('/api/docs', { ...inv, sub_id: c })).status, 400, 'no puede usar el trade de otro sub');
  const ok = await w.post('/api/docs', { ...inv, sub_id: b });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.sub_id, b); assert.equal(ok.data.for_trade, 'EL-01 · Electricidad');

  // Mientras está enviado puede corregir el trade; luego el dueño lo aprueba y cae en ese trade.
  assert.equal((await w.put(`/api/docs/${ok.data.id}`, { ...inv, sub_id: a })).status, 200);
  assert.equal((await w.put(`/api/docs/${ok.data.id}`, { ...inv, sub_id: b })).status, 200);
  const dec = await o.post(`/api/docs/${ok.data.id}/decide`, { action: 'accept' });
  assert.equal(dec.status, 200, JSON.stringify(dec.data));
  const exps = (await o.get('/api/expenses')).data.filter(e => e.sub_id);
  assert.equal(exps.length, 1); assert.equal(exps[0].sub_id, b, 'el gasto queda en el trade escogido');
  assert.equal(exps[0].line_id, el, 'y en su partida');

  // Un sub con un solo trade sigue igual que antes, sin escoger.
  const l1 = await w2.post('/api/docs', { ...inv, lines: [{ desc: 'Losa', qty: 1, unit_cents: 20000 }] });
  assert.equal(l1.status, 200, JSON.stringify(l1.data));
});
