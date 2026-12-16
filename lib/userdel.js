'use strict';
// v2.41 — Borrar usuarios y encontrar repetidos.
// Reglas:
//  - Solo un dueño de verdad (no PM, no oficina, no agente) borra.
//  - Nunca se borra a sí mismo, a otro dueño ni a un agente (a un dueño se le quita el acceso, y eso ya lo autorizan los dos).
//  - Solo se borra a alguien que NUNCA se usó: sin obras, tareas, gastos, horas, pagos, fotos, mensajes, firmas ni historial.
//    Si ya tiene historial, no se borra nada: se le quita el acceso (y deja de salir en las listas). Así no se pierde ningún registro.
//  - Lo único que se limpia al borrar son cosas de sesión: sesiones, avisos al teléfono, notificaciones, "leídos".
//    La solicitud de acceso que lo creó se queda (sin el enlace al usuario).

// Tablas que no cuentan como historial (se borran o se desligan al borrar al usuario).
const SCRATCH = new Set(['sessions', 'push_subs', 'notifications', 'issue_reads', 'access_requests']);
// Columnas que apuntan a usuarios sin llave foránea declarada.
const EXTRA = [['users', 'related_pm_id'], ['jobs', 'pm_id'], ['expenses', 'bought_by'], ['expenses', 'reviewed_by'], ['time_entries', 'edited_by'], ['issue_members', 'added_by']];

// Palabras para decirle al dueño qué historial tiene (lo demás sale como "otros registros").
const LABEL = { jobs: 'jobs', tasks: 'tasks', subs: 'sub entries on jobs', expenses: 'expenses', files: 'photos or files', scans: 'scanned receipts',
  time_entries: 'hours', sub_payments: 'payments', audit_log: 'logged changes', issues: 'cases', issue_messages: 'messages', signatures: 'signatures',
  daily_logs: 'daily reports', payroll: 'payroll', receipts: 'receipts', appointments: 'appointments', job_docs: 'documents', plan_items: 'work plan items' };

function refs(db) {
  if (db._userRefs) return db._userRefs;
  const out = [];
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(r => r.name);
  for (const t of tables) {
    for (const f of db.prepare(`PRAGMA foreign_key_list("${t}")`).all()) if (f.table === 'users' && !SCRATCH.has(t)) out.push([t, f.from]);
  }
  for (const [t, c] of EXTRA) {
    if (!tables.includes(t)) continue;
    if (!db.prepare(`PRAGMA table_info("${t}")`).all().some(x => x.name === c)) continue;
    if (!out.some(([a, b]) => a === t && b === c)) out.push([t, c]);
  }
  db._userRefs = out;
  return out;
}

// ¿Qué historial tiene? { total, parts: [{ table, n }] }
function usage(db, id) {
  const parts = [];
  for (const [t, c] of refs(db)) {
    const n = db.prepare(`SELECT COUNT(*) n FROM "${t}" WHERE "${c}"=?`).get(id).n;
    if (n) { const p = parts.find(x => x.table === t); if (p) p.n += n; else parts.push({ table: t, n }); }
  }
  return { total: parts.reduce((a, p) => a + p.n, 0), parts };
}
const inUse = (db, id) => refs(db).some(([t, c]) => db.prepare(`SELECT 1 FROM "${t}" WHERE "${c}"=? LIMIT 1`).get(id));

// Para encontrar repetidos: el mismo nombre (sin acentos ni mayúsculas) o el mismo teléfono.
const normName = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const phoneKey = s => { const d = String(s || '').replace(/\D/g, ''); return d.length >= 7 ? d.slice(-10) : ''; };
function similar(db, { name, phone }, exceptId = 0) {
  const n = normName(name), p = phoneKey(phone);
  return db.prepare('SELECT id,name,username,role,phone,active FROM users WHERE is_agent=0 AND active=1 AND id<>?').all(exceptId)
    .filter(u => (n && normName(u.name) === n) || (p && phoneKey(u.phone) === p));
}

function routes(db, add, H) {
  const { fail, intId } = H;
  add('DELETE', '/api/users/:id', ({ user, params }) => {
    if (!user) fail(401, 'Please sign in');
    if (user.role !== 'owner' || user.isPm || user.isOffice || user.is_agent) fail(403, 'Only an owner can delete users');
    const id = intId(params.id);
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(id); if (!u) fail(404, 'Not found');
    if (id === user.id) fail(400, 'You cannot delete yourself');
    if (u.is_agent) fail(400, 'Agents are removed in Team → Agents');
    if (u.role === 'owner') fail(400, 'An owner is not deleted: remove their access (the other owner approves it)');
    const use = usage(db, id);
    if (use.total) {
      const what = use.parts.filter(p => LABEL[p.table]).map(p => `${p.n} ${LABEL[p.table]}`).slice(0, 4).join(', ');
      fail(409, `Cannot delete: they already have history${what ? ` (${what})` : ''}. To keep them from signing in or showing up in lists, remove their access.`);
    }
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE access_requests SET user_id=NULL WHERE user_id=?').run(id);
      db.prepare('UPDATE access_requests SET resolved_by=NULL WHERE resolved_by=?').run(id);
      for (const t of ['sessions', 'push_subs', 'notifications', 'issue_reads']) {
        if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t)) db.prepare(`DELETE FROM "${t}" WHERE user_id=?`).run(id);
      }
      db.prepare('DELETE FROM users WHERE id=?').run(id);
      db.prepare('INSERT INTO audit_log(user_id,action,entity,entity_id,job_id,summary,amount_cents) VALUES(?,?,?,?,?,?,0)')
        .run(user.id, 'borrar', 'usuario', id, null, `Deleted user ${u.name} (${u.username}, ${u.role}), never used`);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    return { ok: true };
  });
}

module.exports = { routes, usage, inUse, similar, normName, phoneKey };
