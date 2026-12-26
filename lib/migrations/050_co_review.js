'use strict';
// v2.45: a change order is reviewed by the company before the client sees it.
// Additive: new columns only. Every change order that already exists stays visible to the client, as today
// (sent_at gets its approval date or its date). Nothing else is changed or deleted. down() removes the columns.
const COLS = [
  ['sent_at', "TEXT NOT NULL DEFAULT ''"],           // when it was sent to the client ('' = internal, the client does not see it)
  ['sent_by', 'INTEGER'],
  ['sub_doc_id', 'INTEGER REFERENCES sub_docs(id) ON DELETE SET NULL'], // the sub's change order it came from
  ['new_line', 'INTEGER NOT NULL DEFAULT 0'],         // 1 = make a new line item for it when it is approved
  ['early_ok_at', "TEXT NOT NULL DEFAULT ''"],        // the owner authorized the sub to start before the client signed
  ['early_ok_by', 'INTEGER'],
];
const has = (db, c) => db.prepare('PRAGMA table_info(change_orders)').all().some(x => x.name === c);
function up(db) {
  for (const [c, def] of COLS) if (!has(db, c)) db.exec(`ALTER TABLE change_orders ADD COLUMN ${c} ${def}`);
  db.exec('CREATE INDEX IF NOT EXISTS ix_co_subdoc ON change_orders(sub_doc_id)');
  // only once: the change orders that existed before v2.45 stay visible to the client
  const done = db.prepare("SELECT 1 FROM meta WHERE key='co_review_from'").get();
  if (!done) {
    db.exec("UPDATE change_orders SET sent_at = COALESCE(NULLIF(approved_at,''), date) WHERE sent_at = ''");
    db.prepare("INSERT INTO meta(key,value) VALUES('co_review_from', ?)").run(String(db.prepare('SELECT COALESCE(MAX(id),0) m FROM change_orders').get().m));
  }
}
function down(db) {
  db.exec('DROP INDEX IF EXISTS ix_co_subdoc');
  db.exec("DELETE FROM meta WHERE key='co_review_from'");
  for (const [c] of [...COLS].reverse()) if (has(db, c)) db.exec(`ALTER TABLE change_orders DROP COLUMN ${c}`);
}
module.exports = { up, down };
