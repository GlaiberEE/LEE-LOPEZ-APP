'use strict';
// v2.41 — Borrar usuarios que nunca se usaron y avisar de repetidos (datos inventados).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

let server, base, dir;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-udel-'));
  server = createServer({ dataDir: dir });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); server.db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
function client() {
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', 'X-Lang': 'es', ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  return { get: u => call('GET', u), post: (u, b = {}) => call('POST', u, b), put: (u, b = {}) => call('PUT', u, b), del: u => call('DELETE', u) };
}
const o = client(), pm = client(), w = client();
const ids = {};

test('preparación', async () => {
  await o.post('/api/setup', { name: 'Rob', username: 'rob', password: 'contrasena-larga-1' });
  const mk = async (b) => { const r = await o.post('/api/users', { password: 'contrasena-' + b.username, ...b }); assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data.id; };
  ids.jack = await mk({ name: 'Jack', username: 'jack', role: 'owner' });
  ids.mario = await mk({ name: 'Mario PM', username: 'mario', role: 'pm' });
  ids.pedro = await mk({ name: 'Pedro Gómez', username: 'pedro', role: 'worker', phone: '(214) 555-0101' });
  ids.nuevo = await mk({ name: 'Ana Prueba', username: 'ana', role: 'worker' });
  await pm.post('/api/login', { username: 'mario', password: 'contrasena-mario' });
  await w.post('/api/login', { username: 'pedro', password: 'contrasena-pedro' });
  const job = (await o.post('/api/jobs', { template: 'base', client_name: 'Cliente Inventado', address: '1 Calle Falsa', project_type: 'patio_cover', status: 'activo' })).data.id;
  await o.post(`/api/jobs/${job}/subs`, { name: 'Pedro', trade: 'Carpintería', agreed_cents: 100000, user_id: ids.pedro });
});

test('mismo nombre: pregunta antes de crear otra vez', async () => {
  const a = await o.post('/api/users', { name: 'pedro gomez', username: 'pedro2', password: 'contrasena-pedro2', role: 'worker' });
  assert.equal(a.status, 409); assert.match(a.data.error, /Pedro Gómez \(pedro\)/);
  const b = await o.post('/api/users', { name: 'Otro', username: 'otro', password: 'contrasena-otro1', role: 'worker', phone: '214-555-0101' });
  assert.equal(b.status, 200, 'el mismo teléfono no frena (cuadrilla u oficina con un solo número)');
  const c = await o.post('/api/users', { name: 'Pedro Gómez', username: 'pedro2', password: 'contrasena-pedro2', role: 'worker', confirm_same: true });
  assert.equal(c.status, 200, 'si el dueño confirma, sí se crea'); ids.pedro2 = c.data.id;
  const en = await fetch(base + '/api/users', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Lang': 'en' }, body: '{}' });
  assert.ok(en.status >= 400);
});

test('la lista dice quién ya se usó', async () => {
  const list = (await o.get('/api/users')).data;
  assert.equal(list.find(u => u.id === ids.pedro).in_use, true, 'está como sub en una obra');
  assert.equal(list.find(u => u.id === ids.pedro2).in_use, false);
  const pl = (await pm.get('/api/users')).data;
  assert.ok(Array.isArray(pl) && pl.every(u => !('in_use' in u)), 'el PM no recibe ese dato');
});

test('borrar: solo un dueño, solo si nunca se usó', async () => {
  assert.equal((await pm.del(`/api/users/${ids.pedro2}`)).status, 403, 'el PM no borra');
  assert.equal((await w.del(`/api/users/${ids.pedro2}`)).status, 403, 'el sub no borra');
  const dj = await o.del(`/api/users/${ids.jack}`); assert.equal(dj.status, 400, JSON.stringify([ids, dj.data]));
  const myId = server.db.prepare("SELECT id FROM users WHERE username='rob'").get().id;
  assert.equal((await o.del(`/api/users/${myId}`)).status, 400, 'ni a sí mismo');
  const used = await o.del(`/api/users/${ids.pedro}`);
  assert.equal(used.status, 409); assert.match(used.data.error, /historial/);
  assert.ok(server.db.prepare('SELECT 1 FROM users WHERE id=?').get(ids.pedro), 'sigue ahí con todo su historial');
  const ok = await o.del(`/api/users/${ids.pedro2}`);
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(server.db.prepare('SELECT 1 FROM users WHERE id=?').get(ids.pedro2), undefined);
  assert.ok(server.db.prepare("SELECT 1 FROM audit_log WHERE entity='usuario' AND action='borrar' AND entity_id=?").get(ids.pedro2), 'queda anotado');
  assert.equal((await o.del(`/api/users/${ids.pedro2}`)).status, 404);
});

test('alguien que solo entró una vez (sesión) sí se puede borrar', async () => {
  const a = client(); await a.post('/api/login', { username: 'ana', password: 'contrasena-ana' });
  assert.ok((await a.get('/api/status')).data.user, 'entró');
  const dn = await o.del(`/api/users/${ids.nuevo}`); assert.equal(dn.status, 200, JSON.stringify(dn.data));
  assert.ok(!(await a.get('/api/status')).data.user, 'su sesión ya no sirve');
});
