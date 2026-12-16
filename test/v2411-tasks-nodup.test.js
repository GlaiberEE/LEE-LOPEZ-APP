'use strict';
// v2.41.1 — Las tareas de una obra no se duplican (datos inventados).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

let server, base, dir;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-tdup-'));
  server = createServer({ dataDir: dir });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); server.db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
let cookie = '';
const call = async (method, url, body) => {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  return { status: res.status, data: await res.json().catch(() => null) };
};
const n = id => server.db.prepare('SELECT COUNT(*) c FROM tasks WHERE job_id=?').get(id).c;
const dups = id => server.db.prepare("SELECT COUNT(*) c FROM (SELECT lower(trim(title)) k, COUNT(*) x FROM tasks WHERE job_id=? GROUP BY k HAVING x>1)").get(id).c;
let job;

test('preparación: obra con la plantilla base', async () => {
  await call('POST', '/api/setup', { name: 'Rob', username: 'rob', password: 'contrasena-larga-1' });
  job = (await call('POST', '/api/jobs', { client_name: 'Cliente Inventado', project_type: 'patio_cover', template: 'base', status: 'activo', start_date: '2026-12-14' })).data.id;
  assert.ok(n(job) > 5); assert.equal(dups(job), 0);
});

test('poner la plantilla otra vez (agregar) no repite tareas', async () => {
  const before = n(job);
  const r = await call('POST', `/api/jobs/${job}/apply-template`, { template: 'base' });
  assert.equal(r.status, 200); assert.equal(r.data.created, 0); assert.equal(r.data.skipped, before);
  assert.equal(n(job), before); assert.equal(dups(job), 0);
});

test('guardar el plan dos veces seguidas (doble toque) no lo duplica', async () => {
  const before = n(job);
  const tasks = [{ title: 'Pérgola de cedro', days: 2 }, { title: 'Sellar madera', days: 1 }];
  const [a, b] = await Promise.all([1, 2].map(() => call('POST', `/api/jobs/${job}/plan/apply`, { start_date: '2026-12-14', tasks, mode: 'append' })));
  assert.equal(a.status, 200); assert.equal(b.status, 200);
  assert.equal(a.data.created + b.data.created, 2, 'solo una vez');
  assert.equal(n(job), before + 2); assert.equal(dups(job), 0);
  const c = await call('POST', `/api/jobs/${job}/plan/apply`, { start_date: '2026-12-14', tasks: [{ title: 'pergola de  CEDRO', days: 2 }], mode: 'append' });
  assert.equal(c.data.skipped, 1, 'sin acentos ni mayúsculas es la misma');
});

test('reemplazar no deja la misma tarea dos veces aunque la vieja tenga historia', async () => {
  const t = server.db.prepare("SELECT id, title FROM tasks WHERE job_id=? AND title='Sellar madera'").get(job);
  server.db.prepare("UPDATE tasks SET status='hecho' WHERE id=?").run(t.id);
  const r = await call('POST', `/api/jobs/${job}/plan/apply`, { start_date: '2026-12-14', tasks: [{ title: 'Sellar madera', days: 1 }, { title: 'Luces LED', days: 1 }], mode: 'replace' });
  assert.equal(r.status, 200); assert.deepEqual([r.data.created, r.data.skipped], [1, 1]);
  assert.equal(dups(job), 0);
});

test('la limpieza marca las repetidas que ya existían', async () => {
  const pos = server.db.prepare('SELECT MAX(position) m FROM tasks WHERE job_id=?').get(job).m;
  server.db.prepare("INSERT INTO tasks(job_id,position,title) VALUES(?,?,'Luces LED'),(?,?,'Luces led ')").run(job, pos + 10, job, pos + 20);
  const list = (await call('GET', `/api/jobs/${job}/task-cleanup`)).data;
  const led = list.filter(x => x.title.trim().toLowerCase() === 'luces led');
  assert.equal(led.length, 3); assert.deepEqual(led.map(x => !!x.dup), [false, true, true], 'se queda la primera');
  const r = await call('POST', `/api/jobs/${job}/task-cleanup`, { ids: list.filter(x => x.dup).map(x => x.id) });
  assert.equal(r.data.removed, 2); assert.equal(dups(job), 0);
});

test('poner las inspecciones del mismo permiso dos veces no las repite', async () => {
  const p = (await call('POST', `/api/jobs/${job}/permits`, { kind: 'permiso', name: 'Building permit', status: 'aprobado' })).data;
  const nIns = () => server.db.prepare("SELECT COUNT(*) c FROM tasks WHERE job_id=? AND inspection_type='rough_electrico'").get(job).c;
  const body = { permit_id: p.id, items: [{ type: 'rough_electrico' }, { type: 'otra', name: 'Oncor meter release' }] };
  assert.equal((await call('POST', `/api/jobs/${job}/inspections`, body)).status, 200);
  const once = nIns();
  const again = await call('POST', `/api/jobs/${job}/inspections`, body);
  assert.equal(again.status, 200); assert.ok(again.data.created.every(x => x.reused));
  assert.equal(nIns(), once); assert.equal(dups(job), 0);
});
