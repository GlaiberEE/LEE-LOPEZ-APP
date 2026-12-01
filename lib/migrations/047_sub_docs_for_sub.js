'use strict';
// v47 (v2.38): invoices hechos a nombre de un sub.
//  - sub_docs.sub_user_id puede quedar vacío: un sub SIN usuario en la app también puede tener invoices
//    (en ese caso el invoice va ligado al sub de la obra por sub_id).
//  - sub_docs.made_by: quién lo hizo a nombre del sub (dueño, PM, vendedor u oficina). Vacío = lo mandó el sub.
// Aditivo: no se borra ni se cambia ningún renglón; se copian todos tal cual.
// Reversible: down() regresa la tabla como estaba, pero se NIEGA si ya hay invoices de subs sin usuario
// (no se borra nada para poder regresar).
const COL_CHECK = "CHECK (sub_user_id IS NOT NULL OR sub_id IS NOT NULL)";

function rebuild(db, mapSql, cols) {
  const old = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='sub_docs'").get().sql;
  const idx = db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name='sub_docs' AND sql IS NOT NULL").all().map(r => r.sql);
  const sql = mapSql(old).replace(/CREATE TABLE (IF NOT EXISTS )?"?sub_docs"?/, 'CREATE TABLE sub_docs_new');
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    db.exec('BEGIN');
    const before = db.prepare('SELECT COUNT(*) n FROM sub_docs').get().n;
    db.exec(sql);
    db.exec(`INSERT INTO sub_docs_new(${cols.join(',')}) SELECT ${cols.join(',')} FROM sub_docs`);
    if (db.prepare('SELECT COUNT(*) n FROM sub_docs_new').get().n !== before) throw new Error('migración sub_docs: no se copiaron todos los documentos');
    db.exec('DROP TABLE sub_docs');
    db.exec('ALTER TABLE sub_docs_new RENAME TO sub_docs');
    for (const s of idx) db.exec(s);
    const bad = db.prepare('PRAGMA foreign_key_check(sub_docs)').all();
    if (bad.length) throw new Error('migración sub_docs: referencias rotas');
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; } finally { db.exec('PRAGMA foreign_keys = ON'); }
}
const has = (db, c) => db.prepare('PRAGMA table_info(sub_docs)').all().some(x => x.name === c);

function up(db) {
  if (has(db, 'made_by')) return false;
  const cols = db.prepare('PRAGMA table_info(sub_docs)').all().map(c => c.name);
  rebuild(db, sql => sql
    .replace(/sub_user_id INTEGER NOT NULL REFERENCES users\(id\) ON DELETE CASCADE/, 'sub_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE')
    .replace(/created_at TEXT NOT NULL DEFAULT \(datetime\('now'\)\)\s*\)\s*$/, `created_at TEXT NOT NULL DEFAULT (datetime('now')),\n  made_by INTEGER REFERENCES users(id) ON DELETE SET NULL,\n  ${COL_CHECK}\n)`), cols);
  if (!has(db, 'made_by')) throw new Error('migración sub_docs: no se agregó made_by');
  return true;
}

function down(db) {
  if (!has(db, 'made_by')) return false;
  const n = db.prepare('SELECT COUNT(*) n FROM sub_docs WHERE sub_user_id IS NULL').get().n;
  if (n) throw new Error(`No se puede regresar: hay ${n} documento(s) de subs sin usuario. No se borra nada.`);
  const cols = db.prepare('PRAGMA table_info(sub_docs)').all().map(c => c.name).filter(c => c !== 'made_by');
  rebuild(db, sql => sql
    .replace(/sub_user_id INTEGER REFERENCES users\(id\) ON DELETE CASCADE/, 'sub_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE')
    .replace(/,\s*made_by INTEGER REFERENCES users\(id\) ON DELETE SET NULL,\s*CHECK \(sub_user_id IS NOT NULL OR sub_id IS NOT NULL\)\s*\)\s*$/, '\n)'), cols);
  return true;
}
module.exports = { up, down };
