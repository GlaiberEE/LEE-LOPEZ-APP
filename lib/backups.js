'use strict';
// v2.38 — Respaldos completos, fuera de Render, y restaurar.
//  1) Respaldo completo: la base de datos + todas las fotos, recibos y documentos de la empresa, en un .zip.
//  2) Cada noche (2 a.m., hora de la empresa) se manda ese .zip a una carpeta de una UNIDAD COMPARTIDA de Google Drive
//     (Google Workspace). Variables en Render: GOOGLE_SERVICE_ACCOUNT_JSON (la misma de importar) y GOOGLE_BACKUP_FOLDER_ID.
//     Se quedan los últimos 30 en Drive. Si falla, se avisa a los dueños.
//  3) Restaurar: de una copia diaria del disco, de un .db que suba un dueño, o de un respaldo de Drive.
//     Si hay otro dueño, lo autoriza él (capa de seguridad, con su código de 6 dígitos si lo tiene).
//     Antes de restaurar se guarda una copia de cómo estaba todo. La app se reinicia para aplicarlo.
//  Nunca mezcla empresas: un respaldo de JKL no se puede restaurar en Elevated Exteriors y al revés.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const SKIP_DIRS = new Set(['backups', 'empresas', 'restore-tmp']);
const SKIP_FILES = /^(elevated\.db(-wal|-shm|-journal)?|restore-pending.*|empresas\.json)$/;
const PENDING_DB = 'restore-pending.db', PENDING_ZIP = 'restore-pending.zip';
const ZIP_MAX = 3.9 * 1024 ** 3; // sin ZIP64: hasta ~3.9 GB

// ---------- ZIP (sin librerías) ----------
const crc32 = buf => zlib.crc32 ? zlib.crc32(buf) >>> 0 : (() => { let c, crc = 0xFFFFFFFF; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xFF; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xFFFFFFFF) >>> 0; })();
function dosTime(d) { return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() }; }
function writeZip(out, entries) {
  const fd = fs.openSync(out, 'w'); const central = []; let off = 0;
  const put = b => { fs.writeSync(fd, b); off += b.length; };
  try {
    for (const e of entries) {
      const raw = e.data || fs.readFileSync(e.file);
      const deflate = e.deflate && raw.length > 0;
      const data = deflate ? zlib.deflateRawSync(raw, { level: 6 }) : raw;
      const crc = crc32(raw), name = Buffer.from(e.name, 'utf8'), { time, date } = dosTime(e.mtime || new Date());
      if (off + data.length + 200 > ZIP_MAX) throw Object.assign(new Error('El respaldo es demasiado grande para un solo archivo (más de 3.9 GB). Avísele a soporte.'), { status: 507 });
      const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(deflate ? 8 : 0, 8);
      h.writeUInt16LE(time, 10); h.writeUInt16LE(date, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
      const at = off; put(h); put(name); put(data);
      const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(deflate ? 8 : 0, 10);
      c.writeUInt16LE(time, 12); c.writeUInt16LE(date, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(name.length, 28);
      c.writeUInt32LE(at, 42); central.push(Buffer.concat([c, name]));
    }
    const cd = Buffer.concat(central), start = off; put(cd);
    const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(start, 16); put(end);
  } finally { fs.closeSync(fd); }
  return out;
}
// Lee un zip hecho por la app (guardado o deflate). Regresa [{ name, read() }].
function readZip(file) {
  const fd = fs.openSync(file, 'r'); const size = fs.fstatSync(fd).size;
  const tail = Buffer.alloc(Math.min(size, 65557)); fs.readSync(fd, tail, 0, tail.length, size - tail.length);
  let i = tail.length - 22; while (i >= 0 && tail.readUInt32LE(i) !== 0x06054b50) i--;
  if (i < 0) { fs.closeSync(fd); throw Object.assign(new Error('El archivo no es un respaldo válido (zip dañado)'), { status: 400 }); }
  const n = tail.readUInt16LE(i + 10), cdLen = tail.readUInt32LE(i + 12), cdOff = tail.readUInt32LE(i + 16);
  const cd = Buffer.alloc(cdLen); fs.readSync(fd, cd, 0, cdLen, cdOff);
  const out = []; let p = 0;
  for (let k = 0; k < n; k++) {
    if (cd.readUInt32LE(p) !== 0x02014b50) break;
    const method = cd.readUInt16LE(p + 10), crc = cd.readUInt32LE(p + 16), csize = cd.readUInt32LE(p + 20), nl = cd.readUInt16LE(p + 28), el = cd.readUInt16LE(p + 30), cl = cd.readUInt16LE(p + 32), lo = cd.readUInt32LE(p + 42);
    const name = cd.slice(p + 46, p + 46 + nl).toString('utf8'); p += 46 + nl + el + cl;
    out.push({ name, read: () => {
      const lh = Buffer.alloc(30); fs.readSync(fd, lh, 0, 30, lo);
      const data = Buffer.alloc(csize); fs.readSync(fd, data, 0, csize, lo + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28));
      const raw = method === 8 ? zlib.inflateRawSync(data) : data;
      if (crc32(raw) !== crc) throw Object.assign(new Error(`El respaldo está dañado (${name})`), { status: 400 });
      return raw;
    } });
  }
  out.close = () => fs.closeSync(fd);
  return out;
}

// ---------- respaldo completo ----------
function walk(base, rel = '', acc = []) {
  for (const ent of fs.readdirSync(path.join(base, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${ent.name}` : ent.name;
    if (ent.isDirectory()) { if (!rel && SKIP_DIRS.has(ent.name)) continue; walk(base, r, acc); }
    else if (ent.isFile() && !(rel === '' && SKIP_FILES.test(ent.name))) acc.push(r);
  }
  return acc;
}
const companyKey = db => (db.prepare("SELECT value FROM meta WHERE key='company_key'").get() || {}).value || 'ee';
function fullZip(db, outFile) {
  const dir = path.join(db.dataDir, 'backups'); fs.mkdirSync(dir, { recursive: true });
  const tmpDb = path.join(dir, `tmp-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.db`);
  db.prepare('VACUUM INTO ?').run(tmpDb);
  try {
    const files = walk(db.dataDir);
    const info = { app: 'elevated-exteriors', company: companyKey(db), created_at: new Date().toISOString(), schema: (db.prepare("SELECT value FROM meta WHERE key='schema_version'").get() || {}).value || '', files: files.length };
    const entries = [{ name: 'respaldo.json', data: Buffer.from(JSON.stringify(info, null, 2)), deflate: true }, { name: 'elevated.db', file: tmpDb, deflate: true }];
    for (const f of files) { const full = path.join(db.dataDir, f); entries.push({ name: 'archivos/' + f, file: full, mtime: fs.statSync(full).mtime, deflate: !/\.(jpe?g|png|webp|heic|pdf|mp4|zip)$/i.test(f) }); }
    writeZip(outFile, entries);
    return { file: outFile, info };
  } finally { try { fs.unlinkSync(tmpDb); } catch { /* */ } }
}

// ---------- revisar que una base sirve para esta empresa ----------
function checkDbFile(db, file) {
  let x;
  try { x = new DatabaseSync(file, { readOnly: true }); } catch { throw Object.assign(new Error('El archivo no es una base de datos de la app'), { status: 400 }); }
  try {
    const ok = (() => { try { return x.prepare('PRAGMA integrity_check').get(); } catch { return null; } })();
    if (!ok || Object.values(ok)[0] !== 'ok') throw Object.assign(new Error('La base de datos del respaldo está dañada'), { status: 400 });
    let key = 'ee', nUsers = 0, nJobs = 0;
    try { key = (x.prepare("SELECT value FROM meta WHERE key='company_key'").get() || {}).value || 'ee'; nUsers = x.prepare('SELECT COUNT(*) n FROM users').get().n; nJobs = x.prepare('SELECT COUNT(*) n FROM jobs').get().n; }
    catch { throw Object.assign(new Error('El archivo no es una base de datos de la app'), { status: 400 }); }
    if (key !== companyKey(db)) throw Object.assign(new Error('Ese respaldo es de otra empresa: no se puede restaurar aquí'), { status: 400 });
    if (!nUsers) throw Object.assign(new Error('Ese respaldo no tiene usuarios: no se puede restaurar'), { status: 400 });
    return { users: nUsers, jobs: nJobs };
  } finally { x.close(); }
}

// ---------- copias en el disco ----------
const LOCAL_RE = /^(elevated-\d{4}-\d{2}-\d{2}|subido-\d+|antes-de-restaurar-\d+)\.db$/;
function listLocal(db) {
  const dir = path.join(db.dataDir, 'backups'); if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => LOCAL_RE.test(f)).map(f => { const st = fs.statSync(path.join(dir, f)); return { name: f, size: st.size, at: st.mtime.toISOString() }; })
    .sort((a, b) => b.at.localeCompare(a.at));
}
function localPath(db, name) {
  if (!LOCAL_RE.test(String(name || ''))) throw Object.assign(new Error('Copia no encontrada'), { status: 404 });
  const f = path.join(db.dataDir, 'backups', name);
  if (!fs.existsSync(f)) throw Object.assign(new Error('Copia no encontrada'), { status: 404 });
  return f;
}
function saveUpload(db, buf) {
  if (!buf || buf.length < 100 || buf.slice(0, 15).toString('latin1') !== 'SQLite format 3') throw Object.assign(new Error('Suba el archivo .db que descargó de la app'), { status: 400 });
  const name = `subido-${Date.now()}.db`, f = path.join(db.dataDir, 'backups', name);
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, buf);
  try { checkDbFile(db, f); } catch (e) { fs.unlinkSync(f); throw e; }
  return name;
}

// ---------- preparar y aplicar la restauración ----------
// Deja listo lo que se va a poner; se aplica al reiniciar (nunca con la base abierta).
function prepare(db, { dbFile, zipFile }) {
  const d = db.dataDir; let counts;
  if (zipFile) {
    const z = readZip(zipFile);
    try {
      const meta = z.find(e => e.name === 'respaldo.json'), dbe = z.find(e => e.name === 'elevated.db');
      if (!meta || !dbe) throw Object.assign(new Error('El archivo no es un respaldo completo de la app'), { status: 400 });
      const tmp = path.join(d, 'backups', `tmp-check-${Date.now()}.db`); fs.writeFileSync(tmp, dbe.read());
      try { counts = checkDbFile(db, tmp); } catch (e) { fs.unlinkSync(tmp); throw e; }
      fs.renameSync(tmp, path.join(d, PENDING_DB));
    } finally { z.close(); }
    fs.copyFileSync(zipFile, path.join(d, PENDING_ZIP));
    return counts;
  }
  counts = checkDbFile(db, dbFile);
  fs.copyFileSync(dbFile, path.join(d, PENDING_DB));
  return counts;
}
// Lo llama lib/db.js al abrir, ANTES de abrir la base. Regresa un texto si restauró algo.
function applyPending(dataDir) {
  const pend = path.join(dataDir, PENDING_DB); if (!fs.existsSync(pend)) return null;
  const bdir = path.join(dataDir, 'backups'); fs.mkdirSync(bdir, { recursive: true });
  const cur = path.join(dataDir, 'elevated.db'), stamp = Date.now();
  // 1) Copia de cómo estaba todo (por si se arrepienten).
  if (fs.existsSync(cur)) {
    try { const x = new DatabaseSync(cur); x.exec('PRAGMA wal_checkpoint(TRUNCATE)'); x.close(); } catch { /* */ }
    fs.copyFileSync(cur, path.join(bdir, `antes-de-restaurar-${stamp}.db`));
  }
  for (const s of ['-wal', '-shm']) try { fs.unlinkSync(cur + s); } catch { /* */ }
  // 2) Archivos (fotos, recibos…): se agregan los del respaldo; los que ya están se quedan.
  const zp = path.join(dataDir, PENDING_ZIP); let nFiles = 0;
  if (fs.existsSync(zp)) {
    const z = readZip(zp);
    try {
      for (const e of z) {
        if (!e.name.startsWith('archivos/')) continue;
        const rel = e.name.slice('archivos/'.length);
        if (!rel || rel.includes('..') || path.isAbsolute(rel) || SKIP_DIRS.has(rel.split('/')[0])) continue;
        const dest = path.join(dataDir, rel);
        if (!dest.startsWith(path.resolve(dataDir) + path.sep)) continue;
        if (fs.existsSync(dest)) continue;
        fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, e.read()); nFiles++;
      }
    } finally { z.close(); }
    fs.unlinkSync(zp);
  }
  // 3) La base del respaldo.
  fs.renameSync(pend, cur);
  // 4) Queda anotado en la bitácora de la base restaurada (quién lo pidió y de dónde).
  const note = path.join(dataDir, 'restore-pending.json'); let who = {};
  try { who = JSON.parse(fs.readFileSync(note, 'utf8')); } catch { /* */ }
  try { fs.unlinkSync(note); } catch { /* */ }
  const msg = `Se restauró un respaldo (${who.label || '—'}) pedido por ${who.name || 'un dueño'}${who.approved_by ? ', autorizado por ' + who.approved_by : ''}. ${nFiles} archivos recuperados. Copia de cómo estaba: backups/antes-de-restaurar-${stamp}.db`;
  try {
    const x = new DatabaseSync(cur);
    try { x.prepare("INSERT INTO audit_log(user_id,action,entity,summary) VALUES((SELECT id FROM users WHERE id=?),'restaurar','respaldo',?)").run(Number(who.by) || 0, msg); } catch { /* base muy vieja: sin bitácora */ }
    x.close();
  } catch { /* */ }
  return msg;
}

// ---------- Google Drive (unidad compartida) ----------
const GD = require('./gdrive');
const driveFolder = () => { const v = String(process.env.GOOGLE_BACKUP_FOLDER_ID || '').trim(); const m = /folders\/([A-Za-z0-9_-]+)/.exec(v); return m ? m[1] : v; };
const driveOn = () => !!(GD.account() && driveFolder());
async function driveUpload(file, name, f = fetch) {
  const tok = await GD.token(f, 'https://www.googleapis.com/auth/drive');
  const size = fs.statSync(file).size;
  const init = await f('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true', {
    method: 'POST', headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-type': 'application/zip', 'x-upload-content-length': String(size) },
    body: JSON.stringify({ name, parents: [driveFolder()], mimeType: 'application/zip' }) });
  if (!init.ok) { const j = await init.json().catch(() => ({})); throw new Error(driveMsg(j, init.status)); }
  const url = init.headers.get('location'); const CH = 16 * 1024 * 1024; const fd = fs.openSync(file, 'r');
  try {
    let pos = 0, last = null;
    while (pos < size || size === 0) {
      const len = Math.min(CH, size - pos), buf = Buffer.alloc(len); fs.readSync(fd, buf, 0, len, pos);
      const r = await f(url, { method: 'PUT', headers: { 'content-length': String(len), 'content-range': size ? `bytes ${pos}-${pos + len - 1}/${size}` : 'bytes */0' }, body: buf });
      if (r.status === 308) { const rg = r.headers.get('range'); pos = rg ? Number(rg.split('-')[1]) + 1 : pos + len; continue; }
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(driveMsg(j, r.status)); }
      last = await r.json().catch(() => ({})); break;
    }
    return last;
  } finally { fs.closeSync(fd); }
}
function driveMsg(j, status) {
  const reason = j && j.error && (j.error.errors && j.error.errors[0] && j.error.errors[0].reason || j.error.message) || `HTTP ${status}`;
  if (/storageQuota|do not have storage quota/i.test(reason) || /storage quota/i.test(j && j.error && j.error.message || '')) return 'Google no deja guardar en esa carpeta: tiene que estar en una UNIDAD COMPARTIDA (Shared Drive) y el robot de la app tiene que ser miembro con permiso de "Administrador de contenido".';
  if (status === 404) return 'No se encontró la carpeta de respaldos en Drive (o el robot de la app no es miembro de esa unidad compartida).';
  if (status === 403) return 'El robot de la app no tiene permiso en esa carpeta: agréguelo como "Administrador de contenido" de la unidad compartida.';
  return 'Google Drive: ' + reason;
}
async function driveList(f = fetch, key) {
  const tok = await GD.token(f, 'https://www.googleapis.com/auth/drive');
  const q = `'${driveFolder()}' in parents and trashed=false and name contains 'respaldo-${key}-'`;
  const r = await f(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&orderBy=createdTime desc&pageSize=100&fields=files(id,name,size,createdTime)&supportsAllDrives=true&includeItemsFromAllDrives=true`, { headers: { authorization: `Bearer ${tok}` } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(driveMsg(j, r.status));
  return (j.files || []).map(x => ({ id: x.id, name: x.name, size: Number(x.size || 0), at: x.createdTime }));
}
async function driveDownload(id, dest, f = fetch) {
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(String(id || ''))) throw Object.assign(new Error('Respaldo no encontrado'), { status: 404 });
  const tok = await GD.token(f, 'https://www.googleapis.com/auth/drive');
  const r = await f(`https://www.googleapis.com/drive/v3/files/${id}?alt=media&supportsAllDrives=true`, { headers: { authorization: `Bearer ${tok}` } });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(driveMsg(j, r.status)); }
  fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
  return dest;
}
async function drivePrune(key, keep = 30, f = fetch) {
  const list = await driveList(f, key); const tok = await GD.token(f, 'https://www.googleapis.com/auth/drive');
  for (const x of list.slice(keep)) await f(`https://www.googleapis.com/drive/v3/files/${x.id}?supportsAllDrives=true`, { method: 'DELETE', headers: { authorization: `Bearer ${tok}` } }).catch(() => {});
}

// ---------- respaldo de la noche ----------
const setMeta = (db, k, v) => db.prepare('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, typeof v === 'string' ? v : JSON.stringify(v));
const getMeta = (db, k) => { const v = (db.prepare('SELECT value FROM meta WHERE key=?').get(k) || {}).value; try { return v ? JSON.parse(v) : null; } catch { return null; } };
const running = new Set();
async function offsiteNow(db, f = fetch) {
  const key = companyKey(db); if (running.has(db.dataDir)) throw Object.assign(new Error('Ya se está haciendo un respaldo: espere unos minutos'), { status: 409 });
  running.add(db.dataDir);
  const day = localDay(); const name = `respaldo-${key}-${day}-${String(Date.now()).slice(-6)}.zip`;
  const tmp = path.join(db.dataDir, 'backups', name);
  try {
    const { info } = fullZip(db, tmp);
    const size = fs.statSync(tmp).size;
    await driveUpload(tmp, name, f);
    try { await drivePrune(key, 30, f); } catch { /* borrar viejos es opcional */ }
    const st = { ok: true, at: new Date().toISOString(), day, name, size, files: info.files };
    setMeta(db, 'offsite_last', st); setMeta(db, 'offsite_last_ok', st);
    return st;
  } catch (e) {
    const st = { ok: false, at: new Date().toISOString(), day, error: String(e.message || e).slice(0, 400) };
    setMeta(db, 'offsite_last', st);
    throw e;
  } finally { running.delete(db.dataDir); try { fs.unlinkSync(tmp); } catch { /* */ } }
}
function localDay() { const tz = process.env.APP_TZ || 'America/Chicago'; return new Date().toLocaleDateString('en-CA', { timeZone: tz }); }
function localHour() { const tz = process.env.APP_TZ || 'America/Chicago'; return Number(new Date().toLocaleString('en-US', { timeZone: tz, hour: 'numeric', hour12: false })) % 24; }
// Cada 5 minutos: si ya son las 2 a.m. o más y hoy no se ha mandado, lo manda. Si falla, reintenta cada hora y avisa una vez al día.
async function tick(db, f = fetch) {
  if (!driveOn() || localHour() < 2) return;
  const last = getMeta(db, 'offsite_last'), okLast = getMeta(db, 'offsite_last_ok'), day = localDay();
  if (okLast && okLast.day === day) return;
  if (last && !last.ok && last.day === day && Date.now() - Date.parse(last.at) < 3600e3) return;
  try { await offsiteNow(db, f); } catch (e) {
    console.error('[respaldo Drive]', e.message);
    if (getMeta(db, 'offsite_warned') !== day) {
      setMeta(db, 'offsite_warned', JSON.stringify(day));
      try { const P = require('./push'); P.notify(db, P.owners(db), 'backup_fail', { x: String(e.message).slice(0, 140) }, '#/cuenta'); } catch { /* */ }
    }
  }
}
function status(db) {
  return { drive: driveOn(), folder: driveFolder() ? '…' + driveFolder().slice(-6) : '', robot: (GD.account() || {}).email || '', last: getMeta(db, 'offsite_last'), last_ok: getMeta(db, 'offsite_last_ok'), local: listLocal(db) };
}

module.exports = { writeZip, readZip, fullZip, checkDbFile, listLocal, localPath, saveUpload, prepare, applyPending, driveOn, driveList, driveDownload, driveUpload, offsiteNow, tick, status, companyKey, PENDING_DB };
