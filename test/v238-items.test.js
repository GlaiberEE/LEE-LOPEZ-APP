'use strict';
// v2.38 — desglose de los tickets: la AI lee cada artículo y se ve en el gasto (datos inventados).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');
const AI = require('../lib/scan-ai');

test('la respuesta de la AI se limpia: cada renglón con descripción, cantidad, precio e importe', () => {
  const r = AI.parseResult(JSON.stringify({ vendor: 'Home Depot', date: '2026-12-01', total: '96.94', tax: 7.32, items: ['2x4'],
    lines: [{ desc: '2X4X8 SPF #2', sku: '161640', qty: 10, unit_price: 3.98, amount: 39.80 },
      { desc: 'DECK SCREWS 5LB', qty: '1', unit_price: '$49.82' },
      { desc: '', amount: 5 }, 'basura', { desc: 'DESCUENTO', amount: -0.0 },
      { desc: 'CAULK', qty: -3, amount: null }] }));
  assert.equal(r.lines.length, 4);
  assert.deepEqual(r.lines[0], { desc: '2X4X8 SPF #2', sku: '161640', qty: 10, unit_cents: 398, amount_cents: 3980 });
  assert.equal(r.lines[1].amount_cents, 4982, 'si no trae importe, cantidad × precio');
  assert.equal(r.lines[3].qty, 1, 'una cantidad rara queda en 1');
  assert.equal(r.lines[3].amount_cents, null);
  assert.deepEqual(AI.parseResult('{"vendor":"X"}').lines, [], 'sin renglones no se rompe');
});

let server, base, dir;
const LINES = [{ desc: 'PT 4X4X10', sku: '', qty: 4, unit_cents: 1297, amount_cents: 5188 }, { desc: 'CONCRETE MIX 80LB', sku: '', qty: 6, unit_cents: 648, amount_cents: 3888 }];
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-items-'));
  server = createServer({ dataDir: dir, scanExtractor: async () => ({ vendor: 'Lowes', date: '2026-12-01', ticket: '55821', subtotal_cents: 9076, total_cents: 9825, tax_cents: 749,
    items: ['PT 4X4X10', 'CONCRETE MIX'], lines: LINES, category: 'material', job_hint: '', doc_type: 'receipt', text: '' }) });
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
const JPG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 9, 8, 7, 6]).toString('base64');

test('escanear → guardar gasto → el gasto trae sus artículos; un sub no los puede pedir', async () => {
  const o = client(), w = client();
  await o.post('/api/setup', { name: 'Dueño', username: 'dueno', password: 'contrasena-larga-1' });
  await o.post('/api/users', { name: 'Pedro', username: 'pedro', password: 'contrasena-pedro', role: 'worker' });
  await w.post('/api/login', { username: 'pedro', password: 'contrasena-pedro' });
  const job = (await o.post('/api/jobs', { template: 'base', client_name: 'Prueba', address: '1 Oak', project_type: 'otro', status: 'activo' })).data.id;
  const s = await o.post('/api/scans', { file: JPG, job_id: job });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  assert.equal(s.data.data.lines.length, 2, 'el ticket escaneado trae los artículos');
  const f = await o.post(`/api/scans/${s.data.id}/file`, { job_id: job, amount_cents: 9825, date: '2026-12-01', vendor: 'Lowes', category: 'material' });
  assert.equal(f.status, 200, JSON.stringify(f.data));
  const eid = f.data.expense_id;
  const list = (await o.get('/api/expenses')).data;
  assert.equal(list.find(e => e.id === eid).items_n, 2);
  const it = await o.get(`/api/expenses/${eid}/items`);
  assert.equal(it.status, 200); assert.deepEqual(it.data.lines, LINES); assert.equal(it.data.tax_cents, 749);
  assert.equal((await w.get(`/api/expenses/${eid}/items`)).status, 403, 'un sub no ve el desglose de gastos de la empresa');
  assert.equal((await o.get('/api/expenses/99999/items')).status, 404);
});

test('v2.38.1: guardar el ticket entero en un solo trade guarda la partida; la partida de otra obra no se acepta', async () => {
  const o = client();
  await o.post('/api/login', { username: 'dueno', password: 'contrasena-larga-1' });
  const mk = async n => (await o.post('/api/jobs', { template: 'base', client_name: n, address: '2 Oak', project_type: 'otro', status: 'activo' })).data.id;
  const a = await mk('Trade A'), b = await mk('Trade B');
  const la = (await o.post(`/api/jobs/${a}/lines`, { code: 'DK-01', trade: 'Deck', sold_cents: 500000 })).data;
  const lb = (await o.post(`/api/jobs/${b}/lines`, { code: 'EL-01', trade: 'Electrical', sold_cents: 200000 })).data;
  assert.ok(la.id && lb.id, 'se crearon las partidas');
  const exp = async eid => (await o.get('/api/expenses')).data.find(e => e.id === eid);
  const s1 = await o.post('/api/scans', { file: JPG, job_id: a });
  const f1 = await o.post(`/api/scans/${s1.data.id}/file`, { job_id: a, line_id: la.id, amount_cents: 9825, date: '2026-12-01', vendor: 'Lowes', category: 'material', confirm_duplicate: true }); // mismo ticket que las pruebas de arriba
  assert.equal(f1.status, 200, JSON.stringify(f1.data));
  assert.equal((await exp(f1.data.expense_id)).line_id, la.id, 'queda en la partida escogida');
  const s2 = await o.post('/api/scans', { file: JPG, job_id: a });
  const f2 = await o.post(`/api/scans/${s2.data.id}/file`, { job_id: a, line_id: lb.id, amount_cents: 1000, date: '2026-12-02', vendor: 'Otro', category: 'material', confirm_duplicate: true }); // el lector de prueba da siempre el mismo ticket: desde la 2.39.1 hay que confirmar
  assert.equal(f2.status, 200, JSON.stringify(f2.data));
  assert.notEqual((await exp(f2.data.expense_id)).line_id, lb.id, 'una partida de otra obra no se usa');
});
