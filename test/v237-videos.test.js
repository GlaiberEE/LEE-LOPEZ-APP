'use strict';
// v2.37 — videos de Ayuda con voz grabada: cada papel recibe solo sus videos (regla del servidor).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');
const { ACCESS } = require('../lib/videos');
const PUB = path.join(__dirname, '..', 'public');

let server, base, dir;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-v237-'));
  server = createServer({ dataDir: dir });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); server.db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
function client() {
  let cookie = '';
  const call = async (method, url, body, headers = {}) => {
    const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return res;
  };
  return { call, post: async (u, b = {}) => { const r = await call('POST', u, b); return { status: r.status, data: await r.json() }; } };
}
// Lo que cada papel debe ver (lo pidió la empresa): dueños/oficina todo; PM instalar+pm; subs instalar+subs; cliente instalar+clientes.
const EXPECT = {
  owner: ['instalar', 'duenos', 'pm', 'subs', 'clientes'],
  admin: ['instalar', 'duenos', 'pm', 'subs', 'clientes'],
  accountant: ['instalar', 'duenos', 'pm', 'subs', 'clientes'],
  pm: ['instalar', 'pm'],
  worker: ['instalar', 'subs'],
  client: ['instalar', 'clientes'],
  sales: ['instalar', 'clientes'],
};
const VIDS = ['instalar', 'duenos', 'pm', 'subs', 'clientes'];
const users = {};

test('cada papel recibe solo sus videos, en los dos idiomas (mp4, portada y guion)', async () => {
  const owner = client(); users.owner = owner;
  await owner.post('/api/setup', { name: 'Dueño', username: 'dueno', password: 'contrasena-larga-1' });
  for (const r of ['admin', 'accountant', 'pm', 'worker', 'client', 'sales']) {
    const made = await owner.post('/api/users', { name: 'U ' + r, username: 'u' + r, password: 'contrasena-' + r + '-1', role: r });
    assert.equal(made.status, 200, r + ' ' + JSON.stringify(made.data));
    const c = client(); const li = await c.post('/api/login', { username: 'u' + r, password: 'contrasena-' + r + '-1' });
    assert.equal(li.status, 200, r); users[r] = c;
  }
  for (const [role, c] of Object.entries(users)) for (const v of VIDS) for (const lg of ['es', 'en']) for (const ext of ['mp4', 'jpg', 'voz.json']) {
    const r = await c.call('GET', `/tutoriales/${lg}/${v}.${ext}`, undefined, ext === 'mp4' ? { Range: 'bytes=0-15' } : {});
    await r.arrayBuffer();
    const ok = EXPECT[role].includes(v);
    assert.equal(r.status < 300, ok, `${role} ${lg}/${v}.${ext} → ${r.status}`);
    if (!ok) assert.equal(r.status, 403);
  }
});

test('sin entrar: solo el video de instalar (se manda por WhatsApp); los demás piden entrar', async () => {
  const anon = client();
  for (const v of VIDS) {
    const r = await anon.call('GET', `/tutoriales/es/${v}.mp4`, undefined, { Range: 'bytes=0-15' }); await r.arrayBuffer();
    if (v === 'instalar') { assert.equal(r.status, 206); assert.match(r.headers.get('cache-control'), /public/); }
    else assert.equal(r.status, 401, v);
  }
  const ok = await users.client.call('GET', '/tutoriales/es/clientes.mp4', undefined, { Range: 'bytes=0-15' }); await ok.arrayBuffer();
  assert.equal(ok.status, 206); assert.equal(ok.headers.get('accept-ranges'), 'bytes');
  assert.match(ok.headers.get('cache-control'), /private/, 'un video con permiso no se guarda en cachés compartidos');
  const bad = await anon.call('GET', '/tutoriales/es/otro.mp4'); await bad.arrayBuffer(); assert.equal(bad.status, 404);
});

test('la lista de la pantalla (help.js) dice lo mismo que la regla del servidor', () => {
  const all = fs.readFileSync(path.join(PUB, 'help.js'), 'utf8');
  const src = all.slice(all.indexOf('const VIDEOS = ['), all.indexOf('];', all.indexOf('const VIDEOS = [')));
  for (const v of VIDS) {
    const m = new RegExp(`\\{ id: '${v}'[^\\n]*roles: \\[([^\\]]*)\\]`).exec(src); assert.ok(m, v);
    const roles = m[1].match(/'([a-z]+)'/g).map(x => x.slice(1, -1)).sort();
    const want = (ACCESS[v] || ['owner', 'admin', 'accountant', 'pm', 'sales', 'worker', 'client']).slice().sort();
    assert.deepEqual(roles, want, v);
    for (const [role, list] of Object.entries(EXPECT)) assert.equal(roles.includes(role), list.includes(v), `${role} ${v}`);
  }
});

test('el texto en pantalla sigue a la voz: escenas seguidas, sin huecos, hasta el final del video', () => {
  const T = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'scene_timings.json'), 'utf8'));
  for (const [f, d] of Object.entries(T)) {
    const [lg, v] = f.replace('.mp3', '').split('-');
    const cues = JSON.parse(fs.readFileSync(path.join(PUB, 'tutoriales', lg, v + '.voz.json'), 'utf8'));
    assert.equal(cues.length, d.scenes.length, f);
    assert.equal(cues[0].t, 0);
    for (let i = 0; i < cues.length; i++) {
      assert.ok(cues[i].t <= d.scenes[i].start_s && cues[i].e >= d.scenes[i].end_s, `${f} escena ${i + 1}: el texto cubre lo que se dice`);
      if (i) assert.equal(cues[i].t, cues[i - 1].e);
    }
    assert.ok(Math.abs(cues.at(-1).e - d.duration_s) < 0.01, f);
  }
});
