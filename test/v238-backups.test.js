'use strict';
// v2.38 — respaldo completo, Google Drive (falso) y restaurar con los dos dueños. Datos inventados.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const BK = require('../lib/backups');
const { createServer } = require('../server');

test('zip: lo que se guarda se lee igual (guardado y comprimido)', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-zip-'));
  const z = path.join(d, 'a.zip');
  BK.writeZip(z, [{ name: 'uno.txt', data: Buffer.from('hola '.repeat(500)), deflate: true }, { name: 'fotos/dos.jpg', data: Buffer.from([0xff, 0xd8, 1, 2, 3]) }, { name: 'vacío.txt', data: Buffer.alloc(0) }]);
  const r = BK.readZip(z);
  assert.deepEqual(r.map(e => e.name), ['uno.txt', 'fotos/dos.jpg', 'vacío.txt']);
  assert.equal(r[0].read().toString(), 'hola '.repeat(500)); assert.deepEqual([...r[1].read()], [0xff, 0xd8, 1, 2, 3]); assert.equal(r[2].read().length, 0);
  r.close(); fs.rmSync(d, { recursive: true, force: true });
});

let server, base, dir, restores = 0;
const fakeDrive = { files: [], init: 0, puts: 0, fail: null };
async function driveFetch(url, o = {}) {
  const J = (st, body, h = {}) => new Response(JSON.stringify(body), { status: st, headers: { 'content-type': 'application/json', ...h } });
  if (url.includes('oauth2')) return J(200, { access_token: 'tok', expires_in: 3600 });
  if (fakeDrive.fail) return J(403, { error: { message: 'Service Accounts do not have storage quota.', errors: [{ reason: 'storageQuotaExceeded' }] } });
  if (url.includes('uploadType=resumable')) { fakeDrive.init++; fakeDrive.meta = JSON.parse(o.body); return new Response(null, { status: 200, headers: { location: 'https://upload.example/session1' } }); }
  if (url.startsWith('https://upload.example/')) { fakeDrive.puts++; fakeDrive.files.push({ id: 'file' + fakeDrive.files.length + 'xxxxxxxx', name: fakeDrive.meta.name, data: Buffer.from(o.body) }); return J(200, { id: 'ok' }); }
  if (url.includes('/drive/v3/files?q=')) return J(200, { files: fakeDrive.files.map(f => ({ id: f.id, name: f.name, size: String(f.data.length), createdTime: '2026-12-01T08:00:00Z' })) });
  const m = /files\/([^?]+)\?alt=media/.exec(url); if (m) { const f = fakeDrive.files.find(x => x.id === m[1]); return f ? new Response(f.data, { status: 200 }) : J(404, {}); }
  return J(200, {});
}
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-bk-'));
  process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify({ client_email: 'robot@x.iam.gserviceaccount.com', private_key: require('node:crypto').generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) });
  process.env.GOOGLE_BACKUP_FOLDER_ID = 'https://drive.google.com/drive/folders/FOLDER123abc';
  require('../lib/gdrive')._reset();
  server = createServer({ dataDir: dir, driveFetch, onRestore: () => { restores++; } });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON; delete process.env.GOOGLE_BACKUP_FOLDER_ID; try { server.close(); server.db.close(); } catch { /* */ } fs.rmSync(dir, { recursive: true, force: true }); });
function client() {
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const buf = Buffer.from(await res.arrayBuffer());
    let data = null; try { data = JSON.parse(buf.toString()); } catch { data = buf; }
    return { status: res.status, data, type: res.headers.get('content-type') || '' };
  };
  return { get: u => call('GET', u), post: (u, b = {}) => call('POST', u, b) };
}
const C = {};
test('respaldo completo: base + fotos en un zip; solo los dueños', async () => {
  C.rob = client(); C.jack = client(); C.mario = client(); C.pedro = client();
  await C.rob.post('/api/setup', { name: 'Rob', username: 'rob', password: 'contrasena-rob-1' });
  await C.rob.post('/api/users', { name: 'Jack', username: 'jack', password: 'contrasena-jack-1', role: 'owner' });
  await C.rob.post('/api/users', { name: 'Mario', username: 'mario', password: 'contrasena-mario-1', role: 'pm' });
  await C.rob.post('/api/users', { name: 'Pedro', username: 'pedro', password: 'contrasena-pedro-1', role: 'worker' });
  for (const [k, u] of [['jack', 'jack'], ['mario', 'mario'], ['pedro', 'pedro']]) assert.equal((await C[k].post('/api/login', { username: u, password: `contrasena-${u}-1` })).status, 200);
  await C.rob.post('/api/jobs', { template: 'base', client_name: 'Obra del respaldo', address: '1 Oak', project_type: 'otro', status: 'activo' });
  fs.mkdirSync(path.join(dir, 'files'), { recursive: true }); fs.writeFileSync(path.join(dir, 'files', 'foto1.jpg'), Buffer.from([0xff, 0xd8, 0xff, 42]));
  const r = await C.rob.get('/api/backup/full');
  assert.equal(r.status, 200); assert.ok(Buffer.isBuffer(r.data));
  const z = path.join(dir, 'descargado.zip'); fs.writeFileSync(z, r.data);
  const ent = BK.readZip(z); const names = ent.map(e => e.name); ent.close();
  assert.ok(names.includes('respaldo.json') && names.includes('elevated.db') && names.includes('archivos/files/foto1.jpg'), names.join(','));
  assert.ok(!names.some(n => n.startsWith('archivos/backups/')), 'no mete las copias dentro de la copia');
  fs.unlinkSync(z);
  assert.equal((await C.mario.get('/api/backup/full')).status, 403, 'un PM no baja la información completa');
  assert.equal((await C.pedro.get('/api/backup/full')).status, 403);
});

test('Google Drive: se manda el zip y se ve la última vez; si Google no deja, explica qué hacer', async () => {
  const ok = await C.rob.post('/api/backups/offsite');
  assert.equal(ok.status, 200, JSON.stringify(ok.data)); assert.equal(ok.data.ok, true);
  assert.equal(fakeDrive.init, 1); assert.deepEqual(fakeDrive.meta.parents, ['FOLDER123abc']); assert.match(fakeDrive.meta.name, /^respaldo-ee-\d{4}-\d{2}-\d{2}-\d+\.zip$/);
  const st = (await C.rob.get('/api/backups/status')).data;
  assert.equal(st.drive, true); assert.equal(st.last_ok.name, fakeDrive.meta.name);
  assert.equal((await C.rob.get('/api/backups/drive')).data.length, 1);
  fakeDrive.fail = true;
  const bad = await C.rob.post('/api/backups/offsite');
  assert.equal(bad.status, 502); assert.match(bad.data.error, /UNIDAD COMPARTIDA/);
  assert.equal((await C.rob.get('/api/backups/status')).data.last.ok, false);
  fakeDrive.fail = null;
  assert.equal((await C.mario.post('/api/backups/offsite')).status, 403);
});

test('restaurar: lo pide un dueño, lo autoriza el otro; se aplica al reiniciar y deja copia de antes', async () => {
  // Copia del disco de "ayer": con la obra del respaldo.
  require('../lib/db').autoBackup(server.db);
  const local = (await C.rob.get('/api/backups/status')).data.local;
  const copy = local.find(x => /^elevated-/.test(x.name)); assert.ok(copy);
  // Después se borra la obra (lo que se quiere recuperar).
  server.db.prepare("UPDATE jobs SET client_name='CAMBIADO'").run();
  const req = await C.rob.post('/api/restore', { source: 'local', name: copy.name, reason: 'Se borró información por error' });
  assert.equal(req.status, 200); assert.equal(req.data.pending, true, 'queda esperando al otro dueño');
  assert.equal(restores, 0);
  assert.equal((await C.rob.post(`/api/change-requests/${req.data.request_id}/decide`, { action: 'approve' })).status, 403, 'el mismo dueño no se autoriza');
  const ap = await C.jack.post(`/api/change-requests/${req.data.request_id}/decide`, { action: 'approve' });
  assert.equal(ap.status, 200, JSON.stringify(ap.data)); assert.equal(restores, 1);
  assert.ok(fs.existsSync(path.join(dir, BK.PENDING_DB)), 'queda listo para el reinicio');
  // "Reinicio": se cierra la base y se vuelve a abrir.
  server.close(); server.db.close();
  const db2 = require('../lib/db').open(dir);
  assert.equal(db2.prepare('SELECT client_name FROM jobs').get().client_name, 'Obra del respaldo', 'regresó a como estaba');
  assert.ok(fs.readdirSync(path.join(dir, 'backups')).some(f => /^antes-de-restaurar-\d+\.db$/.test(f)), 'guardó cómo estaba antes');
  assert.ok(db2.prepare("SELECT 1 FROM audit_log WHERE action='restaurar' AND summary LIKE 'Se restauró%'").get(), 'queda en la bitácora');
  assert.ok(!fs.existsSync(path.join(dir, BK.PENDING_DB)));
  db2.close();
  server = createServer({ dataDir: dir, driveFetch, onRestore: () => { restores++; } });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`;
  for (const k of ['rob', 'jack', 'mario']) { C[k] = client(); await C[k].post('/api/login', { username: k, password: `contrasena-${k}-1` }); }
});

test('restaurar desde Google Drive trae la base y las fotos (sin pisar las que ya están)', async () => {
  fs.unlinkSync(path.join(dir, 'files', 'foto1.jpg'));
  fs.writeFileSync(path.join(dir, 'files', 'nueva.jpg'), Buffer.from([1, 2, 3]));
  const list = (await C.rob.get('/api/backups/drive')).data;
  const req = await C.rob.post('/api/restore', { source: 'drive', id: list[0].id, reason: 'Prueba de Drive' });
  assert.equal(req.data.pending, true);
  assert.equal((await C.jack.post(`/api/change-requests/${req.data.request_id}/decide`, { action: 'approve' })).status, 200);
  server.close(); server.db.close();
  const db2 = require('../lib/db').open(dir);
  assert.ok(fs.existsSync(path.join(dir, 'files', 'foto1.jpg')), 'regresó la foto que se había borrado');
  assert.deepEqual([...fs.readFileSync(path.join(dir, 'files', 'nueva.jpg'))], [1, 2, 3], 'la foto nueva no se toca');
  db2.close();
  server = createServer({ dataDir: dir, driveFetch, onRestore: () => { restores++; } });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`;
  for (const k of ['rob', 'mario']) { C[k] = client(); await C[k].post('/api/login', { username: k, password: `contrasena-${k}-1` }); }
});

test('no se restaura algo que no es de la app, ni de la otra empresa; un PM no puede', async () => {
  const junk = 'data:application/octet-stream;base64,' + Buffer.from('no soy una base').toString('base64');
  assert.equal((await C.rob.post('/api/backups/upload', { file: junk })).status, 400);
  const other = path.join(os.tmpdir(), `otra-${Date.now()}.db`);
  server.db.prepare('VACUUM INTO ?').run(other);
  const { DatabaseSync } = require('node:sqlite'); const x = new DatabaseSync(other);
  x.prepare("INSERT INTO meta(key,value) VALUES('company_key','jkl') ON CONFLICT(key) DO UPDATE SET value='jkl'").run(); x.close();
  const up = await C.rob.post('/api/backups/upload', { file: 'data:application/octet-stream;base64,' + fs.readFileSync(other).toString('base64') });
  assert.equal(up.status, 400); assert.match(up.data.error, /otra empresa/);
  fs.unlinkSync(other);
  assert.equal((await C.mario.post('/api/restore', { source: 'local', name: 'x.db', reason: 'nada' })).status, 403);
  assert.equal((await C.rob.post('/api/restore', { source: 'local', name: '../../elevated.db', reason: 'truco' })).status, 404);
});

test('al abrir, lo que viene del zip nunca se sale de la carpeta de la empresa', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-trav-'));
  const db = require('../lib/db').open(d); db.close();
  fs.copyFileSync(path.join(d, 'elevated.db'), path.join(d, BK.PENDING_DB));
  BK.writeZip(path.join(d, 'restore-pending.zip'), [{ name: 'archivos/../../fuera.txt', data: Buffer.from('x') }, { name: 'archivos/files/bien.jpg', data: Buffer.from('y') }, { name: 'archivos/backups/x.db', data: Buffer.from('z') }]);
  const db2 = require('../lib/db').open(d); db2.close();
  assert.ok(!fs.existsSync(path.join(d, '..', 'fuera.txt')) && !fs.existsSync(path.join(path.dirname(d), 'fuera.txt')));
  assert.ok(fs.existsSync(path.join(d, 'files', 'bien.jpg')));
  assert.ok(!fs.existsSync(path.join(d, 'backups', 'x.db')));
  fs.rmSync(d, { recursive: true, force: true });
});
