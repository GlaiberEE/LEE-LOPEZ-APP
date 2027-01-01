'use strict';
// v2.51 (synthetic data only, fake translator, nothing sent outside): phone notices and owner requests in each person's language.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');
const T = require('../lib/translate');
const push = require('../lib/push');
// fake translator: Spanish words → marked English; English → marked Spanish
const fake = async text => /\b(Borrar|pago|del|de|Pago)\b/.test(text) ? { source: 'es', es: text, en: `[EN] ${text}` } : { source: 'en', es: `[ES] ${text}`, en: text };

let server, base, dir;
test.before(async () => {
  T.setTestProvider(fake);
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-v251-'));
  server = createServer({ dataDir: dir });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { T.setTestProvider(null); server.close(); server.db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
function client() {
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', 'X-Lang': 'en', ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  return { get: u => call('GET', u), post: (u, b = {}) => call('POST', u, b), put: (u, b = {}) => call('PUT', u, b), del: u => call('DELETE', u) };
}
const rob = client(), jack = client(), sub = client();
const db = () => server.db;
const last = uid => server.db.prepare('SELECT title, body FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1').get(uid);

test('setup: two owners', async () => {
  await rob.post('/api/setup', { name: 'Rob', username: 'rob', password: 'contrasena-larga-1' });
  await rob.post('/api/users', { name: 'Jack', username: 'jack', password: 'contrasena-jack-1', role: 'owner' });
  await jack.post('/api/login', { username: 'jack', password: 'contrasena-jack-1' });
});

test('Jack uses the app in English: the notice of a request and the summary inside it come in English', async () => {
  await jack.post('/api/me/lang', { lang: 'en' });
  const job = (await rob.post('/api/jobs', { client_name: 'Seth & Lisa', project_type: 'otro', template: 'blank', status: 'activo' })).data.id;
  const s = (await rob.post(`/api/jobs/${job}/subs`, { name: 'Luis', trade: 'Electrical', agreed_cents: 500000 })).data.id;
  const r = await rob.post(`/api/subs/${s}/payments`, { amount_cents: 120000, date: '2026-12-20', method: 'Zelle', reason: 'Deposit' });
  assert.equal(r.data.pending, true);
  await push.flush();
  const jid = server.db.prepare("SELECT id FROM users WHERE username='jack'").get().id;
  const n = last(jid);
  assert.match(n.title + ' ' + n.body, /\[EN\] Pago a Luis/, 'the summary inside the notice is in English: ' + JSON.stringify(n));
  // and the request on his screen, too
  const list = (await jack.get('/api/change-requests')).data.to_approve;
  await new Promise(res => setTimeout(res, 200));
  const again = (await jack.get('/api/change-requests')).data.to_approve;
  assert.match(again[0].summary_tr || '', /^\[EN\] Pago a Luis/, JSON.stringify(list[0]));
});

test('Rob uses it in Spanish: his screen keeps the Spanish summary as written', async () => {
  await rob.post('/api/me/lang', { lang: 'es' });
  const mine = (await rob.get('/api/change-requests')).data.mine;
  assert.ok(mine.length); assert.ok(!mine[0].summary_tr, 'already in his language');
});
