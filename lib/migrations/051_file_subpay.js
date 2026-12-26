'use strict';
// v2.46: the proof of a sub payment (photo of the check, Zelle confirmation) is tied to its payment,
// so it can be seen from the payment and added later. Additive: one new column. Old receipts of payments on the
// agreement are tied to their payment through their expense (nothing else changes). down() removes the column.
const has = db => db.prepare('PRAGMA table_info(files)').all().some(c => c.name === 'sub_payment_id');
function up(db) {
  if (!has(db)) db.exec('ALTER TABLE files ADD COLUMN sub_payment_id INTEGER REFERENCES sub_payments(id) ON DELETE SET NULL');
  db.exec('CREATE INDEX IF NOT EXISTS ix_files_subpay ON files(sub_payment_id)');
  db.exec(`UPDATE files SET sub_payment_id = (SELECT p.id FROM sub_payments p WHERE p.expense_id = files.expense_id)
    WHERE sub_payment_id IS NULL AND kind='receipt' AND expense_id IS NOT NULL AND expense_id IN (SELECT expense_id FROM sub_payments WHERE expense_id IS NOT NULL)`);
}
function down(db) {
  db.exec('DROP INDEX IF EXISTS ix_files_subpay');
  if (has(db)) db.exec('ALTER TABLE files DROP COLUMN sub_payment_id');
}
module.exports = { up, down };
