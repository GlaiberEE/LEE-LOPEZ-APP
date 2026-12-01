'use strict';
// v2.38 — invoices hechos a nombre de un sub (datos de prueba, nada real).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

let server, base, dir;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-v238-'));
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
  return { get: u => call('GET', u), post: (u, b = {}) => call('POST', u, b), put: (u, b) => call('PUT', u, b), del: (u, b) => call('DELETE', u, b) };
}
const db = () => server.db;
const C = {}; const ID = {};
let jobA, jobB, subNoApp, subApp;
const inv = (job, sub, extra = {}) => ({ job_id: job, sub_id: sub, date: '2026-12-01', description: 'Framing', lines: [{ desc: 'Framing labor', qty: 1, unit_cents: 85000 }], ...extra });

test('preparación: dos dueños, PM, vendedor, oficina, contadora, un sub con app y uno sin app', async () => {
  C.rob = client(); C.jack = client();
  await C.rob.post('/api/setup', { name: 'Rob', username: 'rob', password: 'contrasena-rob-1' });
  ID.jack = (await C.rob.post('/api/users', { name: 'Jack', username: 'jack', password: 'contrasena-jack-1', role: 'owner' })).data.id;
  await C.jack.post('/api/login', { username: 'jack', password: 'contrasena-jack-1' });
  for (const [k, role] of [['mario', 'pm'], ['vero', 'sales'], ['rosa', 'admin'], ['conta', 'accountant'], ['pedro', 'worker'], ['juan', 'worker']]) {
    const r = await C.rob.post('/api/users', { name: k[0].toUpperCase() + k.slice(1), username: k, password: `contrasena-${k}-1`, role });
    assert.equal(r.status, 200, k + JSON.stringify(r.data)); ID[k] = r.data.id;
    C[k] = client(); assert.equal((await C[k].post('/api/login', { username: k, password: `contrasena-${k}-1` })).status, 200, k);
  }
  jobA = (await C.rob.post('/api/jobs', { template: 'base', client_name: 'Prueba A', address: '1 Oak', project_type: 'otro', status: 'activo' })).data.id;
  jobB = (await C.rob.post('/api/jobs', { template: 'base', client_name: 'Prueba B', address: '2 Elm', project_type: 'otro', status: 'activo' })).data.id;
  db().prepare('UPDATE jobs SET pm_id=?, sales_id=? WHERE id=?').run(ID.mario, ID.vero, jobA);
  subNoApp = (await C.rob.post(`/api/jobs/${jobA}/subs`, { name: 'Salomón (sin app)', trade: 'framing', agreed_cents: 0 })).data.id;
  subApp = (await C.rob.post(`/api/jobs/${jobA}/subs`, { name: 'Pedro', trade: 'plumbing', agreed_cents: 0, user_id: ID.pedro })).data.id;
  await C.rob.post(`/api/jobs/${jobB}/subs`, { name: 'Otro sub', trade: 'drywall' });
  assert.ok(subNoApp && subApp);
});

test('un dueño lo hace para un sub SIN app; él no lo puede aprobar, el otro dueño sí', async () => {
  const r = await C.rob.post('/api/sub-invoices', inv(jobA, subNoApp));
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.status, 'enviado'); assert.equal(r.data.sub_has_app, false); assert.equal(r.data.total_cents, 85000);
  const row = db().prepare('SELECT * FROM sub_docs WHERE id=?').get(r.data.id);
  assert.equal(row.sub_user_id, null); assert.equal(row.made_by, 1);
  assert.equal(db().prepare('SELECT COUNT(*) n FROM expenses').get().n, 0, 'todavía no es gasto');
  const self = await C.rob.post(`/api/docs/${r.data.id}/decide`, { action: 'accept' });
  assert.equal(self.status, 403); assert.match(self.data.error, /otro dueño/);
  const ok = await C.jack.post(`/api/docs/${r.data.id}/decide`, { action: 'accept' });
  assert.equal(ok.status, 200, JSON.stringify(ok.data)); assert.equal(ok.data.status, 'aprobado');
  assert.equal(ok.data.sub_name, 'Salomón (sin app)'); assert.equal(ok.data.made_by_name, 'Rob');
  const e = db().prepare('SELECT * FROM expenses WHERE id=?').get(ok.data.expense_id);
  assert.equal(e.amount_cents, 85000); assert.equal(e.sub_id, subNoApp, 'el gasto queda en el sub de la obra');
  assert.ok(db().prepare("SELECT 1 FROM audit_log WHERE entity='invoice_a_nombre_de_sub' AND entity_id=?").get(r.data.id));
  const del = await C.rob.del(`/api/subs/${subNoApp}`, { reason: 'prueba de borrar' });
  assert.equal(del.status, 400, 'no se borra un sub con invoices a su nombre');
});

test('PM: solo en sus obras, y no lo puede aprobar', async () => {
  const r = await C.mario.post('/api/sub-invoices', inv(jobA, subApp));
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.sub_has_app, true);
  assert.equal((await C.mario.post('/api/sub-invoices', inv(jobB, subApp))).status, 404, 'obra que no es suya');
  const ap = await C.mario.post(`/api/docs/${r.data.id}/decide`, { action: 'accept' });
  assert.equal(ap.status, 403); assert.match(ap.data.error, /dueño/);
  const opts = (await C.mario.get('/api/sub-invoices/options')).data.jobs.map(j => j.id);
  assert.deepEqual(opts, [jobA]);
  // El sub con app lo ve, pero no lo cambia ni lo borra
  const mine = (await C.pedro.get('/api/docs')).data;
  assert.ok(mine.some(d => d.id === r.data.id), 'el sub lo ve en su lista');
  assert.equal((await C.pedro.put(`/api/docs/${r.data.id}`, { lines: [{ desc: 'x', qty: 1, unit_cents: 999999 }] })).status, 403);
  assert.equal((await C.pedro.del(`/api/docs/${r.data.id}`)).status, 403);
  assert.ok(db().prepare("SELECT 1 FROM notifications WHERE user_id=? AND title LIKE '%a su nombre%'").get(ID.pedro), 'al sub le llega aviso');
  assert.ok(db().prepare("SELECT 1 FROM notifications WHERE user_id=? AND title LIKE '%a nombre de Pedro%'").get(ID.jack), 'a los dueños les llega aviso');
  // Cualquiera de los dos dueños lo aprueba (ninguno lo hizo)
  assert.equal((await C.rob.post(`/api/docs/${r.data.id}/decide`, { action: 'accept' })).status, 200);
});

test('vendedor: solo en las obras que vendió; no ve los demás documentos ni dinero', async () => {
  const r = await C.vero.post('/api/sub-invoices', inv(jobA, subNoApp, { number: 'SAL-77' }));
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.number, 'SAL-77');
  assert.equal((await C.vero.post('/api/sub-invoices', inv(jobB, subNoApp))).status, 404);
  assert.equal((await C.vero.get('/api/docs')).status, 403, 'no ve la lista de documentos de los subs');
  assert.equal((await C.vero.get('/api/expenses')).status, 403);
  const mine = (await C.vero.get('/api/sub-invoices/mine')).data;
  assert.deepEqual(mine.map(d => d.id), [r.data.id], 'solo ve lo que él hizo');
  assert.ok(!('agreed_cents' in mine[0]) && !('payments' in mine[0]) && !('expense_id' in mine[0]));
  // Lo retira mientras no se revisa
  assert.equal((await C.vero.del(`/api/sub-invoices/${r.data.id}`)).status, 200);
  assert.equal(db().prepare('SELECT COUNT(*) n FROM sub_docs WHERE id=?').get(r.data.id).n, 0);
});

test('oficina (admin) sí; contadora, subs y agentes no', async () => {
  const r = await C.rosa.post('/api/sub-invoices', inv(jobB, db().prepare('SELECT id FROM subs WHERE job_id=?').get(jobB).id));
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal((await C.rosa.post(`/api/docs/${r.data.id}/decide`, { action: 'accept' })).status, 403, 'la oficina no aprueba');
  assert.equal((await C.conta.post('/api/sub-invoices', inv(jobA, subNoApp))).status, 403);
  assert.equal((await C.pedro.post('/api/sub-invoices', inv(jobA, subApp))).status, 403);
  db().prepare("UPDATE users SET is_agent=1 WHERE id=?").run(ID.juan);
  assert.equal((await C.juan.post('/api/sub-invoices', inv(jobA, subApp))).status, 403);
  // Ya aprobado: nadie lo retira
  await C.jack.post(`/api/docs/${r.data.id}/decide`, { action: 'accept' });
  assert.equal((await C.rosa.del(`/api/sub-invoices/${r.data.id}`)).status, 400);
});

test('validaciones: sub de otra obra, sin renglones, total cero', async () => {
  const otro = db().prepare('SELECT id FROM subs WHERE job_id=?').get(jobB).id;
  assert.equal((await C.rob.post('/api/sub-invoices', inv(jobA, otro))).status, 400);
  assert.equal((await C.rob.post('/api/sub-invoices', inv(jobA, subNoApp, { lines: [] }))).status, 400);
  assert.equal((await C.rob.post('/api/sub-invoices', inv(jobA, subNoApp, { lines: [{ desc: 'x', qty: 1, unit_cents: 0 }] }))).status, 400);
});

test('el invoice normal del sub sigue igual (lo aprueba cualquier dueño)', async () => {
  const r = await C.pedro.post('/api/docs', { job_id: jobA, type: 'invoice', description: 'Plumbing', lines: [{ desc: 'Rough-in', qty: 1, unit_cents: 30000 }] });
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.made_by, null);
  assert.equal((await C.rob.post(`/api/docs/${r.data.id}/decide`, { action: 'accept' })).status, 200);
});

test('migración: copia todo tal cual, y se puede regresar (si no hay invoices de subs sin app)', () => {
  const m = require('../lib/migrations/047_sub_docs_for_sub');
  const { DatabaseSync } = require('node:sqlite');
  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-m47-'));
  const x = require('../lib/db').open(d2);
  x.exec("INSERT INTO users(id,name,username,pass_hash,role) VALUES(9,'S','s','x','worker'); INSERT INTO jobs(id,client_name) VALUES(1,'J'); INSERT INTO subs(id,job_id,name,user_id) VALUES(3,1,'S',9);");
  x.exec("INSERT INTO sub_docs(job_id,sub_user_id,sub_id,type,number,date,description,total_cents) VALUES(1,9,3,'invoice','INV-1','2026-11-01','Old',5000)");
  const before = JSON.stringify(x.prepare('SELECT id,job_id,sub_user_id,number,total_cents,status FROM sub_docs').all());
  assert.equal(m.down(x), true);
  assert.ok(!x.prepare('PRAGMA table_info(sub_docs)').all().some(c => c.name === 'made_by'));
  assert.equal(JSON.stringify(x.prepare('SELECT id,job_id,sub_user_id,number,total_cents,status FROM sub_docs').all()), before);
  assert.equal(m.up(x), true); assert.equal(m.up(x), false, 'correrla otra vez no hace nada');
  assert.equal(JSON.stringify(x.prepare('SELECT id,job_id,sub_user_id,number,total_cents,status FROM sub_docs').all()), before);
  x.exec("INSERT INTO sub_docs(job_id,sub_user_id,sub_id,type,number,date,description,total_cents,made_by) VALUES(1,NULL,3,'invoice','INV-2','2026-12-01','New',100,9)");
  assert.throws(() => m.down(x), /No se puede regresar/);
  assert.equal(x.prepare('SELECT COUNT(*) n FROM sub_docs').get().n, 2, 'no se borró nada');
  x.close(); fs.rmSync(d2, { recursive: true, force: true }); void DatabaseSync;
});
