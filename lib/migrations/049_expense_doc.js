'use strict';
// v49 (v2.44): an approved sub invoice can be split across several line items. Each part is its own expense row
// (so every line item shows its real cost), and expenses.doc_id ties every part back to its invoice.
// Additive: only adds a nullable column and an index. The only thing it writes is that link for invoices already
// approved (expenses.doc_id = the invoice that made the expense); no amount, date or line item is changed.
// Reversible: down() drops the index and the column (the link is the only thing lost; every expense stays).
function up(db) {
  const has = db.prepare('PRAGMA table_info(expenses)').all().some(c => c.name === 'doc_id');
  if (!has) db.exec('ALTER TABLE expenses ADD COLUMN doc_id INTEGER REFERENCES sub_docs(id) ON DELETE SET NULL');
  db.exec('CREATE INDEX IF NOT EXISTS ix_expenses_doc ON expenses(doc_id)');
  db.exec(`UPDATE expenses SET doc_id = (SELECT d.id FROM sub_docs d WHERE d.expense_id = expenses.id)
    WHERE doc_id IS NULL AND id IN (SELECT expense_id FROM sub_docs WHERE expense_id IS NOT NULL)`);
}
function down(db) {
  db.exec('DROP INDEX IF EXISTS ix_expenses_doc');
  if (db.prepare('PRAGMA table_info(expenses)').all().some(c => c.name === 'doc_id')) db.exec('ALTER TABLE expenses DROP COLUMN doc_id');
}
module.exports = { up, down };
