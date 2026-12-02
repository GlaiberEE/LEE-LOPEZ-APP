'use strict';
// v2.38 — catálogo: buscar aunque no se escriba exacto, y "Me gusta este" del cliente (datos inventados).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');
const F = require('../lib/fuzzy');

test('búsqueda: sin acentos, faltas chicas, inglés/español y lo más parecido primero', () => {
  const s = (q, txt) => F.score(F.words(q), txt);
  assert.ok(s('cedro', 'Western Red Cedar T&G') > 0, 'cedro = cedar');
  assert.ok(s('granito negor', 'Granite Absolute Black') > 0, 'falta chica + inglés');
  assert.ok(s('piedra gris', 'Stone veneer gray ledgestone') > s('piedra gris', 'Stone veneer tan'));
  assert.equal(s('quartz', 'Western Red Cedar'), 0);
  assert.ok(s('cafe', 'Stain Brown Walnut') > 0);
});

let server, base, dir;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-mat-'));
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
  return { get: u => call('GET', u), post: (u, b = {}) => call('POST', u, b) };
}
const db = () => server.db;

test('el cliente busca y manda un material a su selección pendiente; la empresa se entera', async () => {
  const o = client(), c = client(), w = client();
  await o.post('/api/setup', { name: 'Dueño', username: 'dueno', password: 'contrasena-larga-1' });
  const cli = (await o.post('/api/users', { name: 'Ana', username: 'ana', password: 'contrasena-ana-1', role: 'client', lang: 'es' })).data.id;
  await o.post('/api/users', { name: 'Pedro', username: 'pedro', password: 'contrasena-pedro-1', role: 'worker' });
  await c.post('/api/login', { username: 'ana', password: 'contrasena-ana-1' }); await w.post('/api/login', { username: 'pedro', password: 'contrasena-pedro-1' });
  const job = (await o.post('/api/jobs', { template: 'base', client_name: 'Ana', address: '1 Oak', project_type: 'otro', status: 'activo' })).data.id;
  db().prepare('UPDATE jobs SET client_user_id=? WHERE id=?').run(cli, job);
  const ced = (await o.post('/api/materials', { zone: 'ceiling', brand: 'Generic', name: 'Western Red Cedar T&G', color_name: 'Natural' })).data;
  await o.post('/api/materials', { zone: 'cocina_cubierta', name: 'Granite', color_name: 'Absolute Black' });
  const found = (await c.get('/api/materials?q=' + encodeURIComponent('techo de cedro'))).data.materials;
  assert.equal(found[0].id, ced.id, 'encuentra el cedro aunque se escriba en español');
  assert.equal((await c.get('/api/materials?q=granito%20negor')).data.materials.length, 1);
  const s = (await o.post(`/api/jobs/${job}/selections`, { zone: 'ceiling', label: 'Ceiling', need_by: '2026-12-20' })).data;
  const mine = (await c.get(`/api/materials/${ced.id}/for-me`)).data;
  assert.equal(mine.length, 1); assert.equal(mine[0].same_zone, true);
  const like = await c.post(`/api/materials/${ced.id}/like`, { selection_id: s.id });
  assert.equal(like.status, 200, JSON.stringify(like.data));
  assert.equal(like.data.selection.status, 'escogido');
  assert.equal(like.data.selection.options.find(x => x.id === like.data.selection.choice_option_id).material_id, ced.id);
  assert.ok(db().prepare("SELECT 1 FROM notifications WHERE user_id=1 AND title LIKE '%le gustó%'").get(), 'al dueño le llega aviso');
  // Otra vez el mismo: no duplica la opción
  await c.post(`/api/materials/${ced.id}/like`, { selection_id: s.id });
  assert.equal(db().prepare('SELECT COUNT(*) n FROM selection_options WHERE selection_id=? AND material_id=?').get(s.id, ced.id).n, 1);
  // Solo avisar que le gusta
  assert.equal((await c.post(`/api/materials/${ced.id}/like`, {})).status, 200);
  // Aprobado: ya no se cambia desde el catálogo
  db().prepare("UPDATE job_selections SET status='aprobado' WHERE id=?").run(s.id);
  assert.equal((await c.post(`/api/materials/${ced.id}/like`, { selection_id: s.id })).status, 400);
  // Un sub no puede; un cliente no toca selecciones de otra obra
  assert.equal((await w.post(`/api/materials/${ced.id}/like`, {})).status, 403);
  const job2 = (await o.post('/api/jobs', { template: 'base', client_name: 'Otro', address: '2 Elm', project_type: 'otro', status: 'activo' })).data.id;
  const s2 = (await o.post(`/api/jobs/${job2}/selections`, { zone: 'ceiling', label: 'Ceiling' })).data;
  assert.equal((await c.post(`/api/materials/${ced.id}/like`, { selection_id: s2.id })).status, 404);
});
