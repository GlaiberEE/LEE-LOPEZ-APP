'use strict';
// v48 (v2.40): "Lo que se usó" en cada obra — una ficha con lo que se instaló (qué es, dónde, marca, modelo,
// color, acabado, número de artículo, tienda, cantidad, qué sub lo puso y foto de la etiqueta), para cuando el
// cliente pregunte o haya que regresar a la obra. NUNCA lleva precios.
// Aditivo: solo crea una tabla nueva; no toca ningún renglón que ya exista.
// Reversible: down() quita la tabla, pero se NIEGA si ya tiene renglones (no se borra nada para regresar).
function up(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS job_used (
    id INTEGER PRIMARY KEY,
    job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    item TEXT NOT NULL,
    area TEXT NOT NULL DEFAULT '', trade TEXT NOT NULL DEFAULT '',
    brand TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT '', finish TEXT NOT NULL DEFAULT '',
    sku TEXT NOT NULL DEFAULT '', supplier TEXT NOT NULL DEFAULT '', qty TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
    sub_id INTEGER REFERENCES subs(id) ON DELETE SET NULL,
    client_visible INTEGER NOT NULL DEFAULT 1,
    source TEXT NOT NULL DEFAULT 'manual', source_ref TEXT NOT NULL DEFAULT '',
    file TEXT NOT NULL DEFAULT '', mime TEXT NOT NULL DEFAULT '', size INTEGER NOT NULL DEFAULT 0,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS ix_used_job ON job_used(job_id);
  CREATE UNIQUE INDEX IF NOT EXISTS ux_used_ref ON job_used(job_id, source_ref) WHERE source_ref <> '';`);
}
function down(db) {
  const t = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='job_used'").get();
  if (!t) return;
  const n = db.prepare('SELECT COUNT(*) n FROM job_used').get().n;
  if (n) throw new Error(`No se puede regresar: "Lo que se usó" ya tiene ${n} renglones`);
  db.exec('DROP TABLE job_used');
}
module.exports = { up, down };
