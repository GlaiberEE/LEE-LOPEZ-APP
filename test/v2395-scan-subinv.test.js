'use strict';
// v2.39.5 — un ticket escaneado que es el invoice de un sub se manda como invoice a nombre del sub (datos inventados).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

const PDF = obj => 'data:application/pdf;base64,' + Buffer.concat([Buffer.from('\n\n%PDF-1.4\n'), Buffer.from(JSON.stringify(obj))]).toString('base64');
const fakeExtract = async ({ buf, mime }) => { const o = JSON.parse(buf.toString().split('\n').pop()); return { vendor: '', date: '', total_cents: null, tax_cents: null, items: [], category: 'material', job_hint: '', doc_type: 'receipt', text: '', mime, ...o }; };
let server, base, dir;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-scsub-'));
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
  return { get: u => call('GET', u), post: (u, b = {}) => call('POST', u, b) };
}

test('un PDF con bytes antes del encabezado se acepta; un invoice de sub escaneado se manda a nombre del sub', async () => {
  const o = client(), jk = client(), w = client();
  await o.post('/api/setup', { name: 'Rob', username: 'rob', password: 'contrasena-larga-1' });
  await o.post('/api/users', { name: 'Jack', username: 'jack', password: 'contrasena-jack-1', role: 'owner' });
  const wid = (await o.post('/api/users', { name: 'Pedro', username: 'pedro', password: 'contrasena-pedro', role: 'worker' })).data.id;
  await jk.post('/api/login', { username: 'jack', password: 'contrasena-jack-1' });
  await w.post('/api/login', { username: 'pedro', password: 'contrasena-pedro' });
  const job = (await o.post('/api/jobs', { template: 'base', client_name: 'Witt', address: '1 Oak', project_type: 'otro', status: 'activo' })).data.id;
  const sub = (await o.post(`/api/jobs/${job}/subs`, { name: 'Pedro Gómez Framing', trade: 'Carpintería', agreed_cents: 1200000, user_id: wid })).data.id;

  const sc = await o.post('/api/scans', { job_id: job, file: PDF({ vendor: 'Pedro Gomez Framing', ticket: 'INV-88', date: '2026-12-05', doc_type: 'invoice', total_cents: 330000, tax_cents: 0,
    lines: [{ desc: 'Framing patio cover', sku: '', qty: 1, unit_cents: 300000, amount_cents: 300000 }, { desc: 'Extra beam', sku: '', qty: 1, unit_cents: 30000, amount_cents: 30000 }] }) });
  assert.equal(sc.status, 200, JSON.stringify(sc.data));
  assert.equal(sc.data.data.doc_type, 'invoice');

  assert.equal((await w.post(`/api/scans/${sc.data.id}/sub-invoice`, { job_id: job, sub_id: sub })).status, 403, 'el sub no');
  const r = await o.post(`/api/scans/${sc.data.id}/sub-invoice`, { job_id: job, sub_id: sub, date: '2026-12-05' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.status, 'enviado'); assert.equal(r.data.number, 'INV-88'); assert.equal(r.data.total_cents, 330000);
  assert.equal(JSON.parse(server.db.prepare('SELECT lines FROM sub_docs WHERE id=?').get(r.data.id).lines).length, 2, 'renglones del invoice');
  assert.equal(server.db.prepare('SELECT COUNT(*) n FROM files WHERE doc_id=?').get(r.data.id).n, 1, 'el PDF va adjunto');
  assert.equal(server.db.prepare('SELECT status FROM scans WHERE id=?').get(sc.data.id).status, 'descartado', 'el escaneo no queda para gasto');
  assert.equal(server.db.prepare('SELECT COUNT(*) n FROM expenses').get().n, 0, 'todavía no es gasto');
  assert.equal((await o.post(`/api/scans/${sc.data.id}/sub-invoice`, { job_id: job, sub_id: sub })).status, 400, 'no se manda dos veces');

  // Quien lo mandó no lo aprueba; el otro dueño sí, y entonces sí es gasto del sub
  assert.notEqual((await o.post(`/api/docs/${r.data.id}/decide`, { action: 'accept' })).status, 200);
  const ok = await jk.post(`/api/docs/${r.data.id}/decide`, { action: 'accept' });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  const ex = server.db.prepare('SELECT amount_cents, sub_id FROM expenses').all();
  assert.equal(ex.length, 1); assert.equal(ex[0].amount_cents, 330000); assert.equal(ex[0].sub_id, sub);
});

test('el recibo de un gasto escrito a mano puede ser un PDF', async () => {
  const o = client();
  await o.post('/api/login', { username: 'rob', password: 'contrasena-larga-1' });
  const job = (await o.post('/api/jobs', { template: 'base', client_name: 'PDF', address: '2 Elm', project_type: 'otro', status: 'activo' })).data.id;
  const pdf = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n% recibo\n%%EOF').toString('base64');
  const r = await o.post(`/api/jobs/${job}/expenses`, { date: '2026-12-08', amount_cents: 11691, category: 'material', description: 'Shingles', vendor: 'ABC Supply', receipt: pdf });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const f = server.db.prepare('SELECT mime FROM files WHERE expense_id=?').get(r.data.id);
  assert.equal(f && f.mime, 'application/pdf');
});
