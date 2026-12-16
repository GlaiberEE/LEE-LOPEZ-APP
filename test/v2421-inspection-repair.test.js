'use strict';
// v2.42.1 — Una reinspección que pasó cierra sus tareas de corregir; nombres viejos en español quedan en inglés.
const test = require('node:test'); const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
test('arreglo de datos viejos al arrancar', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-rep-'));
  const { createServer } = require('../server');
  let s = createServer({ dataDir: dir }); const db = s.db;
  const job = Number(db.prepare("INSERT INTO jobs(client_name) VALUES('C')").run().lastInsertRowid);
  const a = Number(db.prepare("INSERT INTO permits(job_id,kind,name,status,result_at,fail_reason) VALUES(?,'inspeccion','Inspection: Rough plumbing','rechazado','2026-12-04','sleeve')").run(job).lastInsertRowid);
  const b = Number(db.prepare("INSERT INTO permits(job_id,kind,name,status,result_at,reinspect_of,attempt) VALUES(?,'inspeccion','Reinspección: Inspection: Rough plumbing','aprobado','2026-12-07',?,2)").run(job, a).lastInsertRowid);
  const fx = Number(db.prepare("INSERT INTO tasks(job_id,title,status,fix_for) VALUES(?,'Corregir para reinspección: The new gas pipe','pendiente',?)").run(job, b).lastInsertRowid);
  s.db.close(); s = createServer({ dataDir: dir });
  assert.equal(s.db.prepare('SELECT name FROM permits WHERE id=?').get(b).name, 'Reinspection: Rough plumbing');
  const t = s.db.prepare('SELECT * FROM tasks WHERE id=?').get(fx);
  assert.deepEqual([t.status, t.title], ['hecho', 'Fix before reinspection: The new gas pipe']);
  s.db.close(); fs.rmSync(dir, { recursive: true, force: true });
});
