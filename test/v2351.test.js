'use strict';
// v2.35.1 — Recibos que la app no leyó (pasan a la oficina), visor del recibo correcto y datos del archivo.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');
const { parseResult } = require('../lib/scan-ai');

// El "lector" devuelve lo que diga la primera línea del archivo de prueba (JSON).
const JPG = obj => 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(JSON.stringify(obj))]).toString('base64');
const fakeExtract = async ({ buf }) => {
  const o = JSON.parse(buf.slice(3).toString());
  if (o.fail) throw new Error('No se pudo leer el ticket');
  return o.none ? null : { vendor: '', date: '', total_cents: null, tax_cents: null, items: [], category: 'material', job_hint: '', doc_type: 'receipt', text: '', ...o };
};

let server, base, dir;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-v2351-'));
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
    const type = res.headers.get('content-type') || '';
    return { status: res.status, type, disp: res.headers.get('content-disposition') || '', data: type.includes('json') ? await res.json() : await res.arrayBuffer() };
  };
  return { get: u => call('GET', u), post: (u, b = {}) => call('POST', u, b), put: (u, b) => call('PUT', u, b) };
}
const owner = client(), sub = client();
let job, subId;
test('preparación', async () => {
  await owner.post('/api/setup', { name: 'Dueño', username: 'dueno', password: 'contrasena-larga-1' });
  subId = (await owner.post('/api/users', { name: 'Pedro', username: 'pedro', password: 'contrasena-pedro', role: 'worker' })).data.id;
  await sub.post('/api/login', { username: 'pedro', password: 'contrasena-pedro' });
  job = (await owner.post('/api/jobs', { template: 'base', client_name: 'Prueba', address: '1 Oak', project_type: 'otro', status: 'activo' })).data.id;
  const t0 = server.db.prepare('SELECT id FROM tasks WHERE job_id=? LIMIT 1').get(job).id;
  server.db.prepare('UPDATE tasks SET assignee_id=? WHERE id=?').run(subId, t0);
});

test('el sub sube un ticket que la app no puede leer: se lo pasa a la oficina y los dueños reciben aviso', async () => {
  const r = await sub.post('/api/scans', { file: JPG({ fail: true }), job_id: job });
  assert.equal(r.data.status, 'por_asignar'); assert.equal(r.data.job_id, job, 'queda en la obra que escogió');
  assert.ok(r.data.error, 'se sabe que no se pudo leer');
  const o = await sub.post(`/api/scans/${r.data.id}/office`);
  assert.equal(o.data.why, 'oficina');
  assert.ok(server.db.prepare("SELECT 1 FROM notifications WHERE title='Ticket por terminar'").get(), 'aviso a los dueños');
  const again = await sub.post(`/api/scans/${r.data.id}/office`);
  assert.equal(server.db.prepare("SELECT COUNT(*) n FROM notifications WHERE title='Ticket por terminar'").get().n, 1, 'un solo aviso');
  assert.equal(again.data.why, 'oficina');
  const list = (await owner.get('/api/scans')).data;
  assert.ok(list.some(s => s.id === r.data.id && s.why === 'oficina'), 'el dueño lo ve en Tickets por terminar');
  // El dueño lo termina.
  const f = await owner.post(`/api/scans/${r.data.id}/file`, { job_id: job, amount_cents: 4599, date: '2026-11-27', vendor: 'Home Depot', category: 'material' });
  assert.equal(f.data.status, 'guardado');
});

test('otra persona no puede mandar a la oficina un ticket ajeno', async () => {
  const r = await owner.post('/api/scans', { file: JPG({ fail: true }), job_id: job });
  assert.equal((await sub.post(`/api/scans/${r.data.id}/office`)).status, 404);
});

test('el gasto trae el recibo correcto para el visor: foto suelta o ticket escaneado, con su tipo', async () => {
  const d = (await owner.get(`/api/jobs/${job}`)).data;
  const e = d.expenses.find(x => x.vendor === 'Home Depot');
  assert.ok(e.ticket_receipt_id || e.receipt_id, JSON.stringify(e));
  if (e.ticket_receipt_id) {
    assert.ok(e.ticket_receipt_mime, 'el tipo del archivo para abrir foto o PDF');
    const f = await owner.get(`/api/receipts/${e.ticket_receipt_id}/file`);
    assert.equal(f.status, 200); assert.match(f.disp, /^inline/, 'se abre en la app, no se descarga');
  }
  const s = await owner.get(`/api/scans/${server.db.prepare('SELECT id FROM scans ORDER BY id LIMIT 1').get().id}/file`);
  assert.equal(s.status, 200); assert.match(s.disp, /^inline/);
});

test('v2.35.2: una tarea se le puede asignar a un dueño o al PM de la obra (no a un cliente ni a un PM sin la obra)', async () => {
  const jack = client();
  const jackId = (await owner.post('/api/users', { name: 'Jack', username: 'jack', password: 'contrasena-jack-1', role: 'owner' })).data.id;
  const pmId = (await owner.post('/api/users', { name: 'Mario', username: 'mario', password: 'contrasena-mario', role: 'pm' })).data.id;
  const cliId = (await owner.post('/api/users', { name: 'Cliente', username: 'cli', password: 'contrasena-clie', role: 'client' })).data.id;
  await jack.post('/api/login', { username: 'jack', password: 'contrasena-jack-1' });
  const t = (await owner.post(`/api/jobs/${job}/tasks`, { title: 'Planos y permiso de la ciudad', assignee_id: jackId })).data;
  assert.equal(server.db.prepare('SELECT assignee_id FROM tasks WHERE id=?').get(t.id).assignee_id, jackId, 'el dueño puede hacer la tarea');
  const pend = (await jack.get('/api/my-pending')).data;
  assert.ok((pend.items || pend).some(x => x.kind === 'task' && x.id === t.id), 'le sale en Mis pendientes (sin fecha)');
  assert.equal((await owner.put(`/api/tasks/${t.id}`, { assignee_id: pmId })).status, 400, 'un PM que no tiene la obra, no');
  server.db.prepare('UPDATE jobs SET pm_id=? WHERE id=?').run(pmId, job);
  assert.equal((await owner.put(`/api/tasks/${t.id}`, { assignee_id: pmId })).status, 200, 'el PM de la obra, sí');
  assert.equal((await owner.put(`/api/tasks/${t.id}`, { assignee_id: cliId })).status, 400, 'un cliente, no');
  assert.equal((await owner.put(`/api/tasks/${t.id}`, { assignee_id: subId })).status, 200, 'un sub, como siempre');
});
