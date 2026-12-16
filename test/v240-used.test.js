'use strict';
// v2.40 — "Lo que se usó" en cada obra (datos inventados). Sin precios; cada quien ve lo que le toca.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

const JPG = obj => 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(JSON.stringify(obj))]).toString('base64');
const fakeExtract = async ({ buf }) => ({ vendor: '', date: '', total_cents: null, tax_cents: null, items: [], category: 'material', job_hint: '', doc_type: 'receipt', text: '', ...JSON.parse(buf.slice(3).toString()) });
let server, base, dir;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-used-'));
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
    const ct = res.headers.get('content-type') || '';
    return { status: res.status, type: ct, data: ct.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  };
  return { get: u => call('GET', u), post: (u, b = {}) => call('POST', u, b), put: (u, b = {}) => call('PUT', u, b), del: u => call('DELETE', u) };
}
const o = client(), pedro = client(), luis = client(), cli = client();
let job, sPedro, sLuis, rStain, rHidden;

test('preparación', async () => {
  await o.post('/api/setup', { name: 'Rob', username: 'rob', password: 'contrasena-larga-1' });
  const pw = (await o.post('/api/users', { name: 'Pedro', username: 'pedro', password: 'contrasena-pedro', role: 'worker' })).data.id;
  const lw = (await o.post('/api/users', { name: 'Luis', username: 'luis', password: 'contrasena-luis1', role: 'worker' })).data.id;
  const c = (await o.post('/api/users', { name: 'Geoff', username: 'geoff', password: 'contrasena-geoff', role: 'client' })).data.id;
  await pedro.post('/api/login', { username: 'pedro', password: 'contrasena-pedro' });
  await luis.post('/api/login', { username: 'luis', password: 'contrasena-luis1' });
  await cli.post('/api/login', { username: 'geoff', password: 'contrasena-geoff' });
  job = (await o.post('/api/jobs', { template: 'base', client_name: 'Geoff Witt', address: '12 Oak Ln', project_type: 'patio_cover', status: 'activo' })).data.id;
  await o.put(`/api/jobs/${job}`, { client_user_id: c });
  sPedro = (await o.post(`/api/jobs/${job}/subs`, { name: 'Pedro', trade: 'Carpintería', agreed_cents: 100000, user_id: pw })).data.id;
  sLuis = (await o.post(`/api/jobs/${job}/subs`, { name: 'Luis', trade: 'Electricidad', agreed_cents: 50000, user_id: lw })).data.id;
});

test('el dueño agrega con foto; el cliente ve solo lo marcado y sin notas ni tienda', async () => {
  const a = await o.post(`/api/jobs/${job}/used`, { item: 'Stain del cielo', area: 'Cielo del patio', trade: 'pintura', brand: 'Sherwin-Williams', model: 'SuperDeck', color: 'Cedar Naturaltone',
    finish: 'Semi-transparente', sku: 'SW-3011', supplier: 'Sherwin-Williams Flower Mound', qty: '3 galones', notes: 'Dos manos', sub_id: sPedro, client_visible: true, photo: JPG({ x: 1 }) });
  assert.equal(a.status, 200, JSON.stringify(a.data)); rStain = a.data.id; assert.ok(a.data.has_photo); assert.equal(a.data.sub_name, 'Pedro');
  const b = await o.post(`/api/jobs/${job}/used`, { item: 'Tornillería especial', client_visible: false });
  assert.equal(b.status, 200); rHidden = b.data.id;
  assert.equal((await o.post(`/api/jobs/${job}/used`, { brand: 'x' })).status, 400, 'sin "qué es" no');
  const c = (await cli.get(`/api/jobs/${job}/used`)).data;
  assert.deepEqual(c.items.map(x => x.id), [rStain]);
  assert.equal(c.items[0].color, 'Cedar Naturaltone'); assert.equal(c.items[0].notes, undefined); assert.equal(c.items[0].supplier, undefined);
  assert.equal(c.can_edit, false); assert.equal(c.can_add, false);
  assert.equal((await cli.get(`/api/used/${rHidden}/photo`)).status, 404);
  assert.equal((await cli.get(`/api/used/${rStain}/photo`)).status, 200, 've la foto de la etiqueta');
  assert.equal((await cli.post(`/api/jobs/${job}/used`, { item: 'x' })).status, 403);
});

test('el sub agrega lo suyo y solo ve lo suyo; no cambia lo de otros', async () => {
  const p = await pedro.post(`/api/jobs/${job}/used`, { item: 'Postes de cedro', area: 'Postes', brand: 'Western Red Cedar', qty: '6', sub_id: sLuis, client_visible: false });
  assert.equal(p.status, 200, JSON.stringify(p.data));
  const row = server.db.prepare('SELECT sub_id, client_visible FROM job_used WHERE id=?').get(p.data.id);
  assert.equal(row.sub_id, sPedro, 'queda a nombre de su propia entrada'); assert.equal(row.client_visible, 1);
  const lp = (await pedro.get(`/api/jobs/${job}/used`)).data.items.map(x => x.id);
  assert.ok(lp.includes(rStain) && lp.includes(p.data.id) && !lp.includes(rHidden), 've lo de su entrada y lo suyo');
  const ll = (await luis.get(`/api/jobs/${job}/used`)).data.items.map(x => x.id);
  assert.deepEqual(ll, [], 'Luis no ve lo de Pedro');
  assert.equal((await pedro.put(`/api/used/${rStain}`, { color: 'otro' })).status, 403, 'no cambia lo que puso el dueño');
  assert.equal((await pedro.put(`/api/used/${p.data.id}`, { color: 'Natural' })).status, 200);
  assert.equal((await luis.del(`/api/used/${p.data.id}`)).status, 404);
});

test('pasar artículos de un ticket guardado, una sola vez', async () => {
  const sc = await o.post('/api/scans', { job_id: job, file: JPG({ vendor: 'Home Depot', date: '2026-12-01', total_cents: 9000, tax_cents: 0,
    lines: [{ desc: 'Tejas GAF Timberline HDZ Charcoal', sku: '123456', qty: 3, unit_cents: 3000, amount_cents: 9000 }] }) });
  assert.equal((await o.post(`/api/scans/${sc.data.id}/file`, { job_id: job, amount_cents: 9000, date: '2026-12-01', vendor: 'Home Depot', category: 'material' })).status, 200);
  const g = (await o.get(`/api/jobs/${job}/used`)).data;
  const s = g.suggestions.find(x => x.desc.startsWith('Tejas')); assert.ok(s, JSON.stringify(g.suggestions));
  assert.equal(s.sku, '123456'); assert.equal(s.supplier, 'Home Depot');
  assert.equal((await o.post(`/api/jobs/${job}/used`, { item: s.desc, sku: s.sku, color: 'Charcoal', source_ref: s.ref })).status, 200);
  assert.equal((await o.post(`/api/jobs/${job}/used`, { item: s.desc, source_ref: s.ref })).status, 409, 'no dos veces');
  assert.ok(!(await o.get(`/api/jobs/${job}/used`)).data.suggestions.some(x => x.ref === s.ref), 'ya no sale como sugerencia');
  assert.equal((await pedro.get(`/api/jobs/${job}/used`)).data.suggestions.length, 0, 'el sub no ve los tickets');
});

test('PDF sin precios para el cliente y búsqueda en todas las obras', async () => {
  const p = await o.get(`/api/jobs/${job}/used/pdf?lang=en`);
  assert.equal(p.status, 200); assert.match(p.type, /pdf/); assert.ok(p.data.slice(0, 5).toString() === '%PDF-');
  assert.equal((await cli.get(`/api/jobs/${job}/used/pdf`)).status, 200);
  assert.equal((await pedro.get(`/api/jobs/${job}/used/pdf`)).status, 403);
  const r = (await o.get('/api/used-search?q=stain witt')).data;
  assert.ok(r.some(x => x.kind === 'used' && x.item === 'Stain del cielo' && x.client_name === 'Geoff Witt'), JSON.stringify(r));
  assert.equal((await o.get('/api/used-search?q=charcoal')).data.length, 1);
  assert.equal((await pedro.get('/api/used-search?q=stain')).status, 403);
});

test('la migración no se puede deshacer si ya hay renglones', () => {
  const m = require('../lib/migrations/048_job_used');
  assert.throws(() => m.down(server.db), /renglones/);
  m.up(server.db); // se puede volver a correr sin problema
});
