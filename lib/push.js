'use strict';
// Notificaciones push (Web Push con VAPID) sin paquetes externos.
// Se manda el aviso SIN contenido (no hace falta cifrar nada); el teléfono despierta a la app,
// y la app pide a este servidor el último aviso del usuario (con su sesión) y lo muestra.
// Funciona en Android (Chrome/Samsung) y en iPhone con la app instalada en la pantalla de inicio (iOS 16.4+).
const crypto = require('node:crypto');

const b64u = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = s => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');

// Textos de los avisos, en el idioma de quien los recibe.
const TXT = {
  issue_new: { es: ['Nuevo caso: {x}', '{who} · {job}'], en: ['New case: {x}', '{who} · {job}'] },
  issue_msg: { es: ['Respuesta en: {x}', '{who} · {job}'], en: ['Reply on: {x}', '{who} · {job}'] },
  issue_assigned: { es: ['Le toca resolver: {x}', '{job}{d}'], en: ['You are in charge of: {x}', '{job}{d}'] },
  issue_added: { es: ['Lo agregaron al caso: {x}', '{who} · {job}'], en: ['You were added to the case: {x}', '{who} · {job}'] },
  issue_remind: { es: ['Sin respuesta: {x}', '{job} · lleva {h} horas esperando'], en: ['No answer yet: {x}', '{job} · waiting {h} hours'] },
  issue_escalate: { es: ['Nadie ha contestado: {x}', '{job} · {h} horas sin respuesta'], en: ['Nobody has answered: {x}', '{job} · {h} hours without an answer'] },
  issue_due: { es: ['Se pasó la fecha: {x}', '{job} · era para el {d}'], en: ['Past due: {x}', '{job} · was due {d}'] },
  material_liked: { es: ['A {c} le gustó un material', '{m} · para: {s}'], en: ['{c} liked a material', '{m} · for: {s}'] },
  backup_fail: { es: ['⚠️ No se pudo guardar el respaldo en Google Drive', '{x}'], en: ['⚠️ The Google Drive backup failed', '{x}'] },
  subinv_new: { es: ['{who} hizo {x} a nombre de {sub}', '{job} · lo aprueba un dueño (no quien lo hizo)'], en: ['{who} made {x} for {sub}', '{job} · an owner approves it (not who made it)'] },
  subinv_for_you: { es: ['{who} hizo el invoice {x} a su nombre', '{job} · véalo en la app'], en: ['{who} made invoice {x} in your name', '{job} · see it in the app'] },
  doc_new: { es: ['{who} mandó {x}', '{job} · revíselo en la app'], en: ['{who} sent {x}', '{job} · review it in the app'] },
  doc_unlock: { es: ['{who} pide permiso para corregir {x}', '{job}'], en: ['{who} asks permission to fix {x}', '{job}'] },
  co_to_sign: { es: ['Change order para firmar', '{x} · {job}'], en: ['Change order to sign', '{x} · {job}'] },
  co_sub_ok: { es: ['Su change order {x} fue aceptado', '{job}'], en: ['Your change order {x} was accepted', '{job}'] },
  co_sub_no: { es: ['Su change order {x} no fue aprobado', '{job}'], en: ['Your change order {x} was not approved', '{job}'] },
  doc_decided: { es: ['Su {x} fue {r}', '{job}'], en: ['Your {x} was {r}', '{job}'] },
  notice_sub: { es: ['Cambio de fecha: {x}', '{job} · responda en la app'], en: ['Date change: {x}', '{job} · answer in the app'] },
  notice_owner: { es: ['{who} respondió sobre {x}', '{job}'], en: ['{who} answered about {x}', '{job}'] },
  scan_todo: { es: ['Ticket por asignar', '{who} escaneó un ticket que necesita obra'], en: ['Receipt to assign', '{who} scanned a receipt that needs a job'] },
  lead: { es: ['Nuevo prospecto de la web', '{who} · {x}'], en: ['New website lead', '{who} · {x}'] },
  signed: { es: ['{who} firmó {x}', '{job}'], en: ['{who} signed {x}', '{job}'] },
  daily: { es: ['Reporte del día de su proyecto', '{job}'], en: ['Daily report for your project', '{job}'] },
  budget: { es: ['Presupuesto: {x}', '{job}'], en: ['Budget: {x}', '{job}'] },
  change_req: { es: ['Cambio por autorizar', '{who}: {x}'], en: ['Change to approve', '{who}: {x}'] },
  change_decided: { es: ['Su cambio: {r}', '{x}'], en: ['Your change: {r}', '{x}'] },
  access_new: { es: ['Alguien nuevo pide acceso', '{x} quiere entrar a la app. Créele su usuario desde Inicio'], en: ['New person requests access', '{x} wants to use the app. Create their user from Home'] },
  access_req: { es: ['Pidieron recuperar acceso', '{x} olvidó su usuario o contraseña. Dele una contraseña temporal desde Inicio'], en: ['Access recovery requested', '{x} forgot their username or password. Give a temporary password from Home'] },
  access_given: { es: ['Contraseña temporal entregada', '{who} le dio acceso temporal a {x}'], en: ['Temporary password given', '{who} gave temporary access to {x}'] },
  settings_changed: { es: ['Cambió el reparto o la alerta de margen', 'Lo cambió {who}. Véalo en Reportes'], en: ['Profit split or margin alert changed', 'Changed by {who}. See Reports'] },
  lead_assigned: { es: ['Cliente nuevo para usted', '{x}. Véalo en Ventas'], en: ['New lead for you', '{x}. See it in Sales'] },
  appt_new: { es: ['Nueva cita: {x}', '{d}'], en: ['New appointment: {x}', '{d}'] },
  appt_soon: { es: ['Cita a las {d}: {x}', '{job}'], en: ['Appointment at {d}: {x}', '{job}'] },
  sales_day: { es: ['Su día de ventas', 'Citas hoy: {x} · Seguimientos: {n}'], en: ['Your sales day', 'Appointments today: {x} · Follow-ups: {n}'] },
  sale_won: { es: ['¡Trabajo ganado! {x}', 'Lo cerró {who}. Falta poner fechas y contrato'], en: ['Job won! {x}', 'Closed by {who}. Set dates and contract'] },
  pm_daily: { es: ['Reporte de project managers', 'Ya puede ver qué hizo cada PM ayer'], en: ['Project manager report', 'See what each PM did yesterday'] },
  pm_note: { es: ['Su reporte del día', 'Escriba en 1 minuto qué hizo hoy, problemas y qué sigue'], en: ['Your daily report', 'Take 1 minute to write what you did, problems and next steps'] },
  survey: { es: ['Opinión del cliente: {x} ★', '{who}'], en: ['Client feedback: {x} ★', '{who}'] },
  survey_low: { es: ['⚠️ Opinión baja ({x} ★): llámele', '{who}'], en: ['⚠️ Low feedback ({x} ★): call them', '{who}'] },
  survey_client: { es: ['¿Cómo le fue con su proyecto?', 'Su opinión sincera nos ayuda a mejorar (2 minutos)'], en: ['How did your project go?', 'Your honest feedback helps us improve (2 minutes)'] },
  rating: { es: ['Calificación del cliente: {x}', '{who}'], en: ['Client rating: {x}', '{who}'] },
  next_task: { es: ['Su próxima tarea: {x}', '{job} · {d}. Confírmela en la app'], en: ['Your next task: {x}', '{job} · {d}. Confirm it in the app'] },
  task_confirmed: { es: ['{who} confirmó: {x}', '{job} · {d}'], en: ['{who} confirmed: {x}', '{job} · {d}'] },
  bill_ready: { es: ['Toca cobrar: {job}', '{x} · {n}'], en: ['Time to bill: {job}', '{x} · {n}'] },
  sms_in: { es: ['Texto de {who}', '{x}'], en: ['Text from {who}', '{x}'] },
  plan_reminder: { es: ['📋 Arme su plan de mañana', 'Para el {d}: la app ya le sugiere sus tareas, citas e inspecciones'], en: ['📋 Plan tomorrow', 'For {d}: the app already suggests your tasks, appointments and inspections'] },
  plan_assigned: { es: ['{who} le agregó a su plan del {d}', '{x}'], en: ['{who} added to your plan for {d}', '{x}'] },
  tool_warranty: { es: ['Garantía de herramienta por vencer', '{x}: la garantía vence el {d}'], en: ['Tool warranty expiring', '{x}: the warranty expires on {d}'] },
  scan_office: { es: ['Ticket por terminar', '{n} mandó un ticket que la app no pudo terminar. Toque para llenarlo.'], en: ['Receipt to finish', '{n} sent a receipt the app could not finish. Tap to fill it in.'] },
  selection_client: { es: ['Falta escoger: {s}', 'Escójalo antes del {d} para pedirlo a tiempo. Toque para verlo.'], en: ['Please choose: {s}', 'Choose it by {d} so we can order it on time. Tap to see it.'] },
  selection_client_late: { es: ['Todavía falta escoger: {s}', 'Sin su decisión, esa parte del trabajo se puede atrasar.'], en: ['Still needed: {s}', 'Without your choice, that part of the work may be delayed.'] },
  selection_late: { es: ['Selección atrasada: {s}', '{c} no ha escogido. Detiene: {t}'], en: ['Late selection: {s}', '{c} has not chosen. It holds up: {t}'] },
  selection_approved: { es: ['Aprobado: {s}', '{c} aprobó su selección en el portal.'], en: ['Approved: {s}', '{c} approved their selection in the portal.'] },
  selection_changed: { es: ['Cambio en algo ya aprobado: {s}', '{c} cambió su selección. Revise si cuesta un change order.'], en: ['Change to an approved item: {s}', '{c} changed their selection. Check whether it needs a change order.'] },
  digest: { es: ['☀️ Su día', '{x}'], en: ['☀️ Your day', '{x}'] },
  doc_expiring: { es: ['Papel por vencer', '{x} vence el {d}. Renuévelo y suba el nuevo'], en: ['Document expiring', '{x} expires on {d}. Renew it and upload the new one'] },
  doc_expired: { es: ['Papel vencido', '{x} venció el {d}'], en: ['Document expired', '{x} expired on {d}'] },
  warranty_expiring: { es: ['Garantía de fábrica por vencer', '{x} en {job} vence el {d}'], en: ['Manufacturer warranty expiring', '{x} at {job} expires on {d}'] },
  hist_missing: { es: ['Falta el reporte del día', '{x}: escriba qué pasó hoy. A las 10 PM el día se cierra solo'], en: ['Daily report missing', '{x}: write what happened today. The day closes on its own at 10 PM'] },
  plan_missed: { es: ['{who} no pudo: {x}', '{n}'], en: ['{who} could not: {x}', '{n}'] },
  avail_ask: { es: ['¿Puede empezar el {d}?', '{job} · {x}. Conteste sí o no en la app'], en: ['Can you start on {d}?', '{job} · {x}. Answer yes or no in the app'] },
  avail_answer: { es: ['Disponibilidad: {who} {x}', '{job} · listo {n}'], en: ['Availability: {who} {x}', '{job} · ready {n}'] },
  avail_start: { es: ['Arrancamos el {d}', '{job} · revise sus tareas en la app'], en: ['We start on {d}', '{job} · check your tasks in the app'] },
  insp_failed: { es: ['❌ No pasó la inspección: {x}', '{job} · {n}. Reinspección: {d}'], en: ['❌ Inspection failed: {x}', '{job} · {n}. Reinspection: {d}'] },
  insp_noresult: { es: ['⏰ Inspección sin resultado: {x}', '{job} · era el {d}. ¿Pasó o no pasó?'], en: ['⏰ Inspection with no result: {x}', '{job} · was on {d}. Pass or fail?'] },
  roughin_block: { es: ['🚧 No se puede cerrar todavía', '{job} · falta confirmar con foto: {x}'], en: ['🚧 Cannot close yet', '{job} · still needs photo confirmation: {x}'] },
  insp_passed: { es: ['✅ Pasó la inspección: {x}', '{job} · Sigue: {n}'], en: ['✅ Inspection passed: {x}', '{job} · Next: {n}'] },
  insp_next_you: { es: ['Ya puede seguir: {n}', '{job} · Pasó {x}. Su fecha: {d}'], en: ['You can go ahead: {n}', '{job} · {x} passed. Your date: {d}'] },
  est_approved: { es: ['Estimado aprobado: {x}', '{who} · {job}. Ya es invoice'], en: ['Estimate approved: {x}', '{who} · {job}. It is now an invoice'] },
  sub_paid: { es: ['Pago registrado: {x}', '{job}. Véalo en Mis pagos'], en: ['Payment recorded: {x}', '{job}. See it in My payments'] },
  docs_new: { es: ['Planos nuevos: {x}', '{job} · revíselos en la app'], en: ['New plans: {x}', '{job} · check them in the app'] },
  test: { es: ['Elevated Exteriors', 'Las notificaciones funcionan ✔'], en: ['Elevated Exteriors', 'Notifications are working ✔'] },
};
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');

function keys(db) {
  const get = k => (db.prepare('SELECT value FROM meta WHERE key=?').get(k) || {}).value;
  let pub = get('vapid_pub'), priv = get('vapid_priv');
  if (!pub || !priv) {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const jwk = publicKey.export({ format: 'jwk' });
    pub = b64u(Buffer.concat([Buffer.from([4]), fromB64u(jwk.x), fromB64u(jwk.y)]));
    priv = privateKey.export({ format: 'pem', type: 'pkcs8' });
    const put = db.prepare('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
    put.run('vapid_pub', pub); put.run('vapid_priv', priv);
  }
  return { pub, priv };
}

function vapidHeader(db, endpoint) {
  const { pub, priv } = keys(db);
  const aud = new URL(endpoint).origin;
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const body = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: process.env.PUSH_CONTACT || 'mailto:office@elevatedexteriors.com' }));
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: priv, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${pub}`;
}

async function sendOne(db, sub) {
  try {
    const r = await fetch(sub.endpoint, { method: 'POST', headers: { TTL: '86400', Urgency: 'high', Authorization: vapidHeader(db, sub.endpoint), 'Content-Length': '0' } });
    if (r.status === 404 || r.status === 410) db.prepare('DELETE FROM push_subs WHERE id=?').run(sub.id);
    return r.status;
  } catch { return 0; }
}

// v2.51: free text inside a notice (x: a summary or a title) in the reader's language, through the same translation
// the app uses for what people write (cached; at most a few seconds; names, numbers and money are not touched).
const FREE = ['x'];
async function inLang(db, vars, lang) {
  const T = require('./translate');
  if (!T.enabled()) return vars;
  const out = { ...vars }; let changed = false;
  for (const k of FREE) {
    if (typeof vars[k] !== 'string' || !T.worth(vars[k]) || vars[k].split(/\s+/).length < 3) continue;
    const r = await Promise.race([T.toLang(db, vars[k], lang), new Promise(res => setTimeout(() => res(null), 6000).unref?.())]);
    if (r && r.translated) { out[k] = r.text; changed = true; }
  }
  return changed ? out : vars;
}
// Guarda el aviso y despierta los teléfonos del usuario. Nunca rompe la operación principal.
const pending = new Set();
function notify(db, userIds, kind, vars = {}, url = '#/') {
  try {
    const ids = [...new Set((Array.isArray(userIds) ? userIds : [userIds]).filter(Boolean))];
    for (const uid of ids) {
      const u = db.prepare('SELECT id, lang, active FROM users WHERE id=?').get(uid);
      if (!u || !u.active) continue;
      // in the language the person has in the app (the app tells the server; v2.51). Without one: Spanish, as before.
      const lang = u.lang === 'en' ? 'en' : 'es';
      const [title, body] = (TXT[kind] || TXT.test)[lang];
      const nid = Number(db.prepare('INSERT INTO notifications(user_id,title,body,url) VALUES(?,?,?,?)').run(uid, fill(title, vars).slice(0, 120), fill(body, vars).slice(0, 200), url).lastInsertRowid);
      db.prepare("DELETE FROM notifications WHERE user_id=? AND id NOT IN (SELECT id FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 50)").run(uid, uid);
      // v2.51: what is written inside the notice (a summary, a task title) also in their language, before the phone gets it
      const p = (async () => {
        const v2 = await inLang(db, vars, lang);
        if (v2 !== vars) db.prepare('UPDATE notifications SET title=?, body=? WHERE id=?').run(fill(title, v2).slice(0, 120), fill(body, v2).slice(0, 200), nid);
        await Promise.all(db.prepare('SELECT * FROM push_subs WHERE user_id=?').all(uid).map(s => sendOne(db, s)));
      })().catch(() => {});
      pending.add(p); p.finally(() => pending.delete(p));
    }
  } catch (e) { console.error('[push]', e.message); }
}
const owners = db => db.prepare("SELECT id FROM users WHERE role='owner' AND active=1 AND is_agent=0").all().map(r => r.id);
const flush = () => Promise.all([...pending]);

function pushRoutes(db, add, { requireRole, fail, str }) {
  add('GET', '/api/push/key', ({ user }) => { requireRole(user, 'owner', 'sales', 'worker', 'client'); return { key: keys(db).pub }; });
  add('POST', '/api/push/subscribe', ({ user, body }) => {
    requireRole(user, 'owner', 'sales', 'worker', 'client');
    const ep = str(body.endpoint, 1000);
    let u; try { u = new URL(ep); } catch { fail(400, 'Invalid subscription'); }
    const local = ['127.0.0.1', 'localhost'].includes(u.hostname);
    if (u.protocol !== 'https:' && !(local && process.env.NODE_ENV !== 'production')) fail(400, 'Invalid subscription');
    db.prepare('INSERT INTO push_subs(user_id,endpoint) VALUES(?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id').run(user.id, ep);
    return { ok: true };
  });
  add('POST', '/api/push/unsubscribe', ({ user, body }) => {
    requireRole(user, 'owner', 'sales', 'worker', 'client');
    db.prepare('DELETE FROM push_subs WHERE endpoint=? AND user_id=?').run(str(body.endpoint, 1000), user.id);
    return { ok: true };
  });
  add('POST', '/api/push/test', async ({ user }) => {
    requireRole(user, 'owner', 'sales', 'worker', 'client');
    const n = db.prepare('SELECT COUNT(*) n FROM push_subs WHERE user_id=?').get(user.id).n;
    if (!n) fail(400, 'Turn on notifications on this phone first');
    notify(db, user.id, 'test', {}, '#/cuenta');
    await flush();
    return { ok: true, devices: n };
  });
  // El teléfono pregunta qué mostrar cuando le llega el aviso.
  add('GET', '/api/push/latest', ({ user }) => {
    if (!user) return { title: 'Elevated Exteriors', body: '', url: '#/' };
    const n = db.prepare('SELECT title, body, url FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1').get(user.id);
    // v2.48: how many things wait for this person, for the number on the app icon
    let pending = 0; try { pending = require('./toreview').collect(db, user).total; } catch { /* */ }
    return { ...(n || { title: 'Elevated Exteriors', body: '', url: '#/' }), pending };
  });
  add('GET', '/api/notifications', ({ user }) => {
    requireRole(user, 'owner', 'sales', 'worker', 'client');
    return db.prepare('SELECT id, title, body, url, created_at FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 30').all(user.id);
  });
}

module.exports = { notify, owners, flush, keys, vapidHeader, pushRoutes, b64u, fromB64u };
