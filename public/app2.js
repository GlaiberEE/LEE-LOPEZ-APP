'use strict';
/* Elevated Exteriors · v2.0
   Pantallas nuevas: ventas (agenda, citas y seguimiento de estimados), tablero del día, reporte y calificación de PMs,
   plan de trabajo con AI, catálogo y galería de materiales. Usa las utilidades de app.js ($, api, t, formDialog…). */

const HAS_TOOL = k => !!ME && (ME.tools || []).includes(k);
const SELLS = () => !!ME && (ME.role === 'sales' || HAS_TOOL('ventas'));
const addDaysL = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const hhmm = s => { const [h, m] = String(s || '').slice(11, 16).split(':').map(Number); if (Number.isNaN(h)) return ''; return LANG === 'en' ? `${(h % 12) || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` : `${h}:${String(m).padStart(2, '0')}`; };
const dayLabel = d => new Date(d + 'T12:00:00').toLocaleDateString(LANG === 'en' ? 'en-US' : 'es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
const mapLink = a => a ? `<a href="https://maps.google.com/?q=${encodeURIComponent(a)}" target="_blank" rel="noopener">📍 ${esc(a)}</a>` : '';
const telLink = p => p ? `<a href="tel:${esc(String(p).replace(/[^\d+]/g, ''))}">📞 ${esc(p)}</a>` : '';
const waLink = (phone, text) => `https://wa.me/${String(phone || '').replace(/\D/g, '').replace(/^(?=\d{10}$)/, '1')}?text=${encodeURIComponent(text)}`;
function readAnyFile(file) {
  return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(new Error(t('Could not read the file'))); r.readAsDataURL(file); });
}

// =====================================================================
// VENTAS
// =====================================================================
const EVENT_LABEL = () => ({ llamada: t('Call'), mensaje: t('Message'), visita: t('Visit'), nota: t('Note'), enviado: t('Estimate sent'), ganado: t('Won#ganado'), perdido: t('Lost') });
const LOST_LABEL = () => ({ precio: t('Price'), tiempo: t('Timeline'), otra_compania: t('Went with another company'), no_contesta: t('Stopped answering'), pospuesto: t('Postponed'), otro: t('Other') });
const APPT_KIND = () => ({ cita: t('Client appointment'), visita: t('Site visit / measure'), llamada: t('Call'), seguimiento: t('Follow-up'), otro: t('Other') });
const STAGES = () => [['nuevo', t('New')], ['cita', t('Appointment set')], ['estimado', t('Estimate sent')], ['ganado', t('Won#ganados')], ['perdido', t('Lost#perdidos')]];
let SALES_WHO = '';

async function salesWhoSelect() {
  if (ME.role !== 'owner') return '';
  const team = await api('GET', '/api/sales/team').catch(() => []);
  return `<select id="who" aria-label="${t('View')}"><option value="">${t('My clients and unassigned')}</option><option value="all" ${SALES_WHO === 'all' ? 'selected' : ''}>${t('Whole team')}</option>
    ${team.filter(u => u.id !== ME.id).map(u => `<option value="${u.id}" ${String(SALES_WHO) === String(u.id) ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select>`;
}
function bindWho(app, again) { const w = $('#who', app); if (w) w.onchange = () => { SALES_WHO = w.value; again(); }; }
const whoQ = (sep = '?') => SALES_WHO ? `${sep}who=${encodeURIComponent(SALES_WHO)}` : '';

function salesTabs(on) {
  return `<nav class="tabs">${[['#/ventas', t('My day')], ['#/ventas/clientes', t('Clients and estimates')], ['#/ventas/agenda', t('Calendar#agenda')]].map(([h, l]) => `<a href="${h}" class="${h === on ? 'on' : ''}">${esc(l)}</a>`).join('')}</nav>`;
}
const leadFieldsForm = (x = {}) => [
  { name: 'client_name', label: t('Client name'), required: true, value: x.client_name },
  { name: 'client_phone', label: t('Phone'), type: 'tel', value: x.client_phone },
  { name: 'client_email', label: t('Email'), type: 'email', value: x.client_email },
  { name: 'address', label: t('Address'), value: x.address, full: true },
  { name: 'project_type', label: t('Project type'), type: 'select', value: x.project_type || 'patio_cover', options: CAT.projectTypes.map(p => [p.key, L(p)]) },
  { name: 'lead_source', label: t('How did they find us?'), value: x.lead_source, hint: t('E.g. Referral, Google, Facebook, Nextdoor, yard sign') },
  { name: 'description', label: t('What they want'), type: 'textarea', value: x.description },
];
async function newLeadDialog(after) {
  const team = ME.role === 'owner' ? await api('GET', '/api/sales/team').catch(() => []) : [];
  const v = await formDialog({ title: t('New client'), submit: t('Save'), fields: [...leadFieldsForm(),
    { name: 'appt', label: t('Appointment (optional)'), type: 'datetime', hint: t('If you already set a meeting, enter the day and time') },
    { name: 'minutes', label: t('Duration'), type: 'select', value: '60', options: [['30', '30 min'], ['60', '1 h'], ['90', '1 h 30'], ['120', '2 h']] },
    ...(team.length > 1 ? [{ name: 'sales_id', label: t('Salesperson'), type: 'select', value: String(ME.id), options: [['', t('— no salesperson —')], ...team.map(u => [u.id, u.name])] }] : []),
  ], onSubmit: async v => {
    const body = { ...v, appointment: v.appt ? { starts_at: v.appt, minutes: Number(v.minutes) } : undefined };
    if ('sales_id' in v) body.sales_id = v.sales_id ? Number(v.sales_id) : null;
    delete body.appt; delete body.minutes;
    await api('POST', '/api/sales/leads', body);
  } });
  if (v) { toast(t('Client saved')); after(); }
}
async function apptDialog(a, after, lead) {
  const isNew = !a || !a.id;
  a = a || {};
  const team = ME.role === 'owner' && isNew ? await api('GET', '/api/sales/team').catch(() => []) : [];
  const v = await formDialog({ title: isNew ? t('New appointment') : t('Edit appointment'), submit: t('Save'), fields: [
    { name: 'title', label: t('Title'), required: true, value: a.title || (lead ? t('Appointment · {x}', { x: lead.client_name }) : '') , full: true },
    { name: 'kind', label: t('Type'), type: 'select', value: a.kind || 'cita', options: Object.entries(APPT_KIND()) },
    { name: 'starts_at', label: t('Day and time'), type: 'datetime', required: true, value: (a.starts_at || '').replace(' ', 'T') },
    { name: 'minutes', label: t('Duration'), type: 'select', value: String(a.minutes || 60), options: [['15', '15 min'], ['30', '30 min'], ['60', '1 h'], ['90', '1 h 30'], ['120', '2 h'], ['180', '3 h']] },
    { name: 'address', label: t('Address'), value: a.address ?? (lead && lead.address) ?? '', full: true },
    { name: 'phone', label: t('Phone'), type: 'tel', value: a.phone ?? (lead && lead.client_phone) ?? '' },
    ...(team.length > 1 ? [{ name: 'user_id', label: t('In the calendar of'), type: 'select', value: String(ME.id), options: team.map(u => [u.id, u.name]) }] : []),
    { name: 'notes', label: t('Notes'), type: 'textarea', value: a.notes },
  ], extraButton: isNew ? null : { label: t('Delete'), danger: true, onClick: () => api('DELETE', `/api/appointments/${a.id}`) },
  onSubmit: v => isNew ? api('POST', '/api/appointments', { ...v, job_id: lead ? lead.id : undefined, minutes: Number(v.minutes), user_id: v.user_id ? Number(v.user_id) : undefined })
    : api('PUT', `/api/appointments/${a.id}`, { ...v, minutes: Number(v.minutes) }) });
  if (v) { toast(t('Saved')); after(); }
}
async function apptDone(a, after) {
  const v = await formDialog({ title: t('How did it go? · {x}', { x: a.title }), submit: t('Mark done'), fields: [
    { name: 'status', label: t('Result'), type: 'select', value: 'hecho', options: [['hecho', t('It happened')], ['no_llego', t('Client didn\'t show / wasn\'t home')], ['cancelado', t('It was canceled')]] },
    { name: 'result', label: t('What happened / what\'s next'), type: 'textarea' },
  ], onSubmit: v => api('PUT', `/api/appointments/${a.id}`, v) });
  if (v) { toast(t('Saved')); after(); }
}
// Seguimiento de un cliente: llamada, estimado enviado, ganado, perdido…
async function leadEvent(lead, kind, after) {
  const L2 = EVENT_LABEL();
  const nextDef = addDaysL(today(), kind === 'enviado' ? 3 : 2);
  const fields = [];
  if (kind === 'enviado') fields.push({ name: 'amount_cents', label: t('Estimate amount ($)'), type: 'money', required: true, value: centsToInput(lead.quoted_cents) });
  if (kind === 'perdido') fields.push({ name: 'reason', label: t('Why was it lost?'), type: 'select', required: true, value: 'precio', options: Object.entries(LOST_LABEL()) });
  if (!['ganado', 'perdido'].includes(kind)) fields.push({ name: 'next_date', label: t('Call back on'), type: 'date', value: nextDef, hint: t('The app reminds you that day') });
  fields.push({ name: 'note', label: kind === 'ganado' ? t('Notes for the team (deposit, desired start date…)') : t('Notes'), type: 'textarea' });
  const intro = kind === 'ganado' ? t('The client moves to <b>Active jobs</b> and the owners are notified to set the contract, dates and work plan.') : '';
  const v = await formDialog({ title: `${L2[kind]} · ${lead.client_name}`, intro, submit: kind === 'ganado' ? t('Won!') : t('Save'), fields,
    onSubmit: v => api('POST', `/api/sales/leads/${lead.id}/event`, { kind, ...v }) });
  if (v) { toast(kind === 'ganado' ? '🎉 ' + t('Job won!') : t('Saved')); after(); }
}
function leadActions(c) {
  return `<div class="row wrap lead-acts" data-lead="${c.id}">
    <button class="sm" data-ev="llamada">📞 ${t('Called')}</button><button class="sm" data-ev="mensaje">💬 ${t('Message')}</button>
    ${c.status === 'prospecto' ? `<button class="sm" data-appt>📅 ${t('Appointment')}</button>` : ''}
    <button class="sm" data-ev="enviado">📄 ${c.status === 'cotizado' ? t('Resent estimate') : t('Sent estimate')}</button>
    <button class="sm primary" data-ev="ganado">✓ ${t('Won#ganado')}</button><button class="sm" data-ev="perdido">✕ ${t('Lost')}</button></div>`;
}
function bindLeadActions(root, cards, after) {
  $$('[data-lead]', root).forEach(el => {
    const c = cards.find(x => x.id === Number(el.dataset.lead)); if (!c) return;
    $$('[data-ev]', el).forEach(b => { b.onclick = e => { e.preventDefault(); e.stopPropagation(); leadEvent(c, b.dataset.ev, after); }; });
    const ap = $('[data-appt]', el); if (ap) ap.onclick = e => { e.preventDefault(); e.stopPropagation(); apptDialog(null, after, c); };
  });
}
function leadCard(c, { actions = true } = {}) {
  const ev = c.last_event;
  return `<div class="lead ${c.overdue ? 'late' : ''}"><a href="#/ventas/cliente/${c.id}" class="lead-main">
    <div class="row between"><b>${esc(c.client_name)}</b>${c.quoted_cents ? `<b>${fmt0(c.quoted_cents)}</b>` : ''}</div>
    <div class="small muted">${[esc(typeLabel(c.project_type)), c.lead_source && esc(c.lead_source), c.sales_name && (SALES_WHO ? '👤 ' + esc(c.sales_name) : '')].filter(Boolean).join(' · ')}</div>
    <div class="small">${[c.estimate_sent_date && t('Estimate sent {n} days ago', { n: c.days_since_sent }), c.follow_up_date && (c.overdue ? `<span class="neg">⏰ ${t('Call was due {d}', { d: fdate(c.follow_up_date) })}</span>` : t('Call on {d}', { d: fdate(c.follow_up_date) })),
      c.next_appt && '📅 ' + fdate(c.next_appt.starts_at.slice(0, 10)) + ' ' + hhmm(c.next_appt.starts_at)].filter(Boolean).join(' · ')}</div>
    ${ev ? `<div class="small muted">↳ ${EVENT_LABEL()[ev.kind] || ev.kind}${ev.note ? ': ' + esc(ev.note.slice(0, 90)) : ''}</div>` : ''}</a>
    <div class="row wrap small">${telLink(c.client_phone)} ${c.client_phone ? `<a href="sms:${esc(c.client_phone.replace(/[^\d+]/g, ''))}">💬 SMS</a>` : ''}</div>
    ${actions ? leadActions(c) : ''}</div>`;
}
function apptRow(a) {
  const st = { hecho: `<span class="badge b-hecho">${t('Done#hecha')}</span>`, cancelado: `<span class="badge b-cancelado">${t('Canceled')}</span>`, no_llego: `<span class="badge b-urg">${t('No-show')}</span>` }[a.status] || '';
  return `<div class="appt ${a.status}" data-appt-id="${a.id}"><div class="when"><b>${hhmm(a.starts_at)}</b><span class="small muted">${a.minutes} min</span></div>
    <div style="flex:1;min-width:0"><div><b>${esc(a.title)}</b> <span class="small muted">${APPT_KIND()[a.kind] || ''}</span> ${st}</div>
      <div class="small row wrap">${mapLink(a.address)} ${telLink(a.phone)}${a.job_id ? ` <a href="#/ventas/cliente/${a.job_id}">${t('View client')}</a>` : ''}${SALES_WHO && a.user_name ? ` · 👤 ${esc(a.user_name)}` : ''}</div>
      ${a.notes ? `<div class="small muted">📝 ${esc(a.notes)}</div>` : ''}${a.result ? `<div class="small">↳ ${esc(a.result)}</div>` : ''}</div>
    <div class="actions">${a.status === 'pendiente' ? `<button class="sm primary" data-done>✓</button>` : ''}<button class="sm" data-edit>✎</button></div></div>`;
}
function bindAppts(root, list, after) {
  $$('[data-appt-id]', root).forEach(el => {
    const a = list.find(x => x.id === Number(el.dataset.apptId)); if (!a) return;
    const d = $('[data-done]', el); if (d) d.onclick = () => apptDone(a, after);
    $('[data-edit]', el).onclick = () => apptDialog(a, after);
  });
}

async function viewSalesHome(app, date) {
  const d = date || today();
  const again = () => viewSalesHome(app, d);
  const [r, who] = await Promise.all([api('GET', `/api/sales/day?date=${d}${whoQ('&')}`), salesWhoSelect()]);
  const s = r.stats;
  const isToday = d === today();
  app.innerHTML = `<div class="row between wrap"><h1 style="margin:0">${ME.role === 'sales' ? t('Hi, {x}', { x: esc(ME.name.split(' ')[0]) }) : t('Sales')}</h1>
      <div class="row wrap">${who}<button id="nl" class="primary">${t('+ New client')}</button><button id="na">${t('+ Appointment')}</button></div></div>
    ${salesTabs('#/ventas')}
    <div class="card"><div class="money-strip">
      <div><span>${t('Open estimates')}</span><b>${s.open_n}</b><span class="small">${fmt0(s.open_cents)}</span></div>
      <div><span>${t('Won this month')}</span><b>${s.won_month_n}</b><span class="small">${fmt0(s.won_month_cents)}</span></div>
      <div><span>${t('Close rate (90 days)')}</span><b>${s.close_pct_90 == null ? '—' : s.close_pct_90 + '%'}</b><span class="small">${t('of estimates sent')}</span></div>
    </div></div>
    <div class="row between daynav"><button class="sm" id="prev">‹</button><b>${isToday ? t('Today') + ' · ' : ''}${esc(dayLabel(d))}</b><button class="sm" id="next">›</button>${isToday ? '' : `<button class="sm" id="tod">${t('Today')}</button>`}</div>
    <div class="grid two">
      <div class="card"><h2>📅 ${t('Appointments')}</h2>${r.appointments.length ? r.appointments.map(apptRow).join('') : `<p class="empty">${t('No appointments this day.')}</p>`}</div>
      <div class="card ${r.due.some(c => c.overdue) ? 'notices' : ''}"><h2>📞 ${t('Follow-ups due')} ${r.due.length ? `<span class="badge b-late">${r.due.length}</span>` : ''}</h2>
        ${r.due.length ? r.due.map(c => leadCard(c)).join('') : `<p class="empty">${t('Nothing pending. Nice!')}</p>`}</div>
    </div>
    ${r.new_leads.length ? `<div class="card"><h2>✨ ${t('New clients to contact')} <span class="badge b-en_progreso">${r.new_leads.length}</span></h2>
      <p class="small muted">${t('Call them and schedule the visit. Leads from the website show up here automatically.')}</p>${r.new_leads.map(c => leadCard(c)).join('')}</div>` : ''}
    <div class="card"><h2>🗓️ ${t('Next 7 days')}</h2>${r.upcoming.length ? r.upcoming.map(a => `<div class="small upc"><b>${esc(fdateIn(LANG, a.starts_at.slice(0, 10)))} ${hhmm(a.starts_at)}</b> · ${esc(a.title)}${a.address ? ' · ' + esc(a.address) : ''}</div>`).join('') : `<p class="empty">${t('No upcoming appointments.')}</p>`}</div>`;
  bindWho(app, again);
  $('#prev', app).onclick = () => viewSalesHome(app, addDaysL(d, -1));
  $('#next', app).onclick = () => viewSalesHome(app, addDaysL(d, 1));
  if ($('#tod', app)) $('#tod', app).onclick = () => viewSalesHome(app);
  $('#nl', app).onclick = () => newLeadDialog(again);
  $('#na', app).onclick = () => apptDialog(null, again);
  bindAppts(app, r.appointments, again);
  bindLeadActions(app, [...r.due, ...r.new_leads], again);
}

async function viewSalesPipeline(app) {
  const again = () => viewSalesPipeline(app);
  const [r, who] = await Promise.all([api('GET', '/api/sales/pipeline' + whoQ()), salesWhoSelect()]);
  app.innerHTML = `<div class="row between wrap"><h1 style="margin:0">${t('Clients and estimates')}</h1><div class="row wrap">${who}<button id="nl" class="primary">${t('+ New client')}</button></div></div>
    ${salesTabs('#/ventas/clientes')}
    <div class="field" style="max-width:24rem"><input id="q" placeholder="${t('Search client, phone or address…')}" aria-label="${t('Search')}"></div>
    <div class="pipeline">${STAGES().map(([k, l]) => `<section class="stage st-${k}"><header><b>${esc(l)}</b><span class="small muted">${r.totals[k].n}${r.totals[k].cents ? ' · ' + fmt0(r.totals[k].cents) : ''}</span></header>
      ${r.stages[k].map(c => `<div class="pcard" data-s="${esc([c.client_name, c.client_phone, c.address, c.description].join(' ').toLowerCase())}">${leadCard(c, { actions: false })}</div>`).join('') || `<p class="empty small">—</p>`}</section>`).join('')}</div>
    <p class="small muted">${t('Won and lost: last 90 days.')}</p>`;
  bindWho(app, again);
  $('#nl', app).onclick = () => newLeadDialog(again);
  $('#q', app).oninput = e => { const q = e.target.value.trim().toLowerCase(); $$('.pcard', app).forEach(p => { p.hidden = q && !p.dataset.s.includes(q); }); };
  bindLeadActions(app, Object.values(r.stages).flat(), again);
}

async function viewSalesAgenda(app, from) {
  const f = from || today();
  const again = () => viewSalesAgenda(app, f);
  const [list, who] = await Promise.all([api('GET', `/api/appointments?from=${f}&to=${addDaysL(f, 30)}${whoQ('&')}`), salesWhoSelect()]);
  const byDay = {};
  for (const a of list) (byDay[a.starts_at.slice(0, 10)] ||= []).push(a);
  app.innerHTML = `<div class="row between wrap"><h1 style="margin:0">${t('Calendar#agenda')}</h1><div class="row wrap">${who}<button id="na" class="primary">${t('+ Appointment')}</button></div></div>
    ${salesTabs('#/ventas/agenda')}
    <div class="row daynav"><button class="sm" id="prev">‹ ${t('Before')}</button><b>${t('From {a} to {b}', { a: fdate(f), b: fdate(addDaysL(f, 30)) })}</b><button class="sm" id="next">${t('Later')} ›</button></div>
    ${Object.keys(byDay).length ? Object.entries(byDay).map(([d, as]) => `<div class="card"><h2 style="text-transform:capitalize">${d === today() ? t('Today') + ' · ' : ''}${esc(dayLabel(d))}</h2>${as.map(apptRow).join('')}</div>`).join('')
    : `<div class="card empty">${t('No appointments in these days.')}</div>`}`;
  bindWho(app, again);
  $('#prev', app).onclick = () => viewSalesAgenda(app, addDaysL(f, -30));
  $('#next', app).onclick = () => viewSalesAgenda(app, addDaysL(f, 30));
  $('#na', app).onclick = () => apptDialog(null, again);
  bindAppts(app, list, again);
}

async function viewLead(app, id) {
  const again = () => viewLead(app, id);
  const c = await api('GET', `/api/sales/leads/${id}`);
  const open = ['prospecto', 'cotizado'].includes(c.status);
  const team = ME.role === 'owner' ? await api('GET', '/api/sales/team').catch(() => []) : [];
  app.innerHTML = `<a href="#/ventas/clientes" class="small">← ${t('Clients and estimates')}</a>
    <div class="row between wrap" style="margin-top:.3rem"><div><h1 style="margin:0">${esc(c.client_name)}</h1>
      <div class="muted">${esc(typeLabel(c.project_type))}${c.lead_source ? ' · ' + esc(c.lead_source) : ''}</div></div>
      <div class="row wrap"><span class="badge b-${c.status}">${statusLabel(c.status)}</span>${open ? `<button id="ed">${t('Edit')}</button>` : ''}${open && ME.role === 'owner' ? `<a class="btn primary" href="#/obra/${c.id}/propuesta">📝 ${t('Build proposal')}</a>` : ''}
      ${['activo', 'terminado'].includes(c.status) && ME.role !== 'sales' ? `<a class="btn" href="#/obra/${c.id}">${t('Open job')}</a>` : ''}</div></div>
    <div class="grid two" style="margin-top:1rem">
      <div class="card"><h2>${t('Contact')}</h2><div class="kv">
        <div>${telLink(c.client_phone) || '—'}</div>${c.client_email ? `<div><a href="mailto:${esc(c.client_email)}">✉️ ${esc(c.client_email)}</a></div>` : ''}<div>${mapLink(c.address)}</div></div>
        ${c.description ? `<h3>${t('What they want')}</h3><div style="white-space:pre-wrap">${esc(c.description)}</div>` : ''}
        ${team.length ? `<div class="field" style="margin-top:1rem"><label>${t('Salesperson')}</label><select id="sid"><option value="">${t('— no salesperson —')}</option>${team.map(u => `<option value="${u.id}" ${u.id === c.sales_id ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></div>` : ''}</div>
      <div class="card"><h2>${t('Estimate')}</h2>
        ${c.quoted_cents ? `<div class="big-num">${fmt(c.quoted_cents)}</div>` : `<p class="muted">${t('No estimate sent yet.')}</p>`}
        ${c.estimate_sent_date ? `<p class="small">${t('Sent on {d} ({n} days ago)', { d: fdate(c.estimate_sent_date), n: c.days_since_sent })}</p>` : ''}
        ${c.follow_up_date && open ? `<p class="${c.overdue ? 'neg' : ''}">⏰ ${t('Next follow-up: {d}', { d: fdate(c.follow_up_date) })}</p>` : ''}
        ${c.won_date ? `<p class="pos">🎉 ${t('Won on {d}', { d: fdate(c.won_date) })}</p>` : ''}${c.lost_reason ? `<p class="neg">${t('Lost')}: ${esc(LOST_LABEL()[c.lost_reason] || c.lost_reason)}</p>` : ''}
        ${open ? leadActions(c) : ''}</div></div>
    <div class="grid two">
      <div class="card"><div class="row between"><h2>📅 ${t('Appointments#citas')}</h2>${open ? `<button class="sm" id="na">${t('+ Appointment')}</button>` : ''}</div>${c.appointments.length ? c.appointments.map(a => apptRow({ ...a, job_id: null })).join('') : `<p class="empty">${t('No appointments.')}</p>`}</div>
      <div class="card"><div class="row between"><h2>🕑 ${t('History')}</h2>${open ? `<button class="sm" id="nn">${t('+ Note')}</button>` : ''}</div>
        <ul class="timeline">${c.events.map(e => `<li><span class="small muted">${esc(fdate(e.at.slice(0, 10)))} · ${esc(e.user_name || '')}</span><div><b>${EVENT_LABEL()[e.kind] || esc(e.kind)}</b>${e.amount_cents ? ' · ' + fmt0(e.amount_cents) : ''}${e.note ? ' — ' + esc(e.note) : ''}${e.next_date ? `<div class="small muted">${t('Next: {d}', { d: fdate(e.next_date) })}</div>` : ''}</div></li>`).join('')}</ul></div></div>`;
  if ($('#ed', app)) $('#ed', app).onclick = async () => { if (await formDialog({ title: t('Edit client'), fields: leadFieldsForm(c), onSubmit: v => api('PUT', `/api/sales/leads/${id}`, v) })) again(); };
  if ($('#sid', app)) $('#sid', app).onchange = e => act(() => api('PUT', `/api/sales/leads/${id}`, { sales_id: e.target.value ? Number(e.target.value) : null }), t('Salesperson assigned'));
  if ($('#na', app)) $('#na', app).onclick = () => apptDialog(null, again, c);
  if ($('#nn', app)) $('#nn', app).onclick = () => leadEvent(c, 'nota', again);
  bindLeadActions(app, [c], again);
  bindAppts(app, c.appointments, again);
}

// Tarjeta de ventas en el inicio del dueño o del PM que tiene la herramienta.
async function salesHomeCard(box) {
  if (!SELLS() || ME.role === 'sales') { box.remove(); return; }
  const r = await api('GET', '/api/sales/day');
  box.className = 'card' + (r.due.some(c => c.overdue) ? ' notices' : '');
  box.innerHTML = `<div class="row between"><h2>💼 ${t('My sales today')}</h2><a class="btn sm" href="#/ventas">${t('Open sales')}</a></div>
    <div class="row wrap small"><span>📅 ${t('{n} appointment(s) today', { n: r.appointments.filter(a => a.status === 'pendiente').length })}</span><span>📞 ${t('{n} follow-up(s)', { n: r.due.length })}</span><span>✨ ${t('{n} new client(s)', { n: r.new_leads.length })}</span>
      <span>· ${t('Open estimates')}: <b>${r.stats.open_n}</b> (${fmt0(r.stats.open_cents)})</span></div>
    ${r.appointments.filter(a => a.status === 'pendiente').slice(0, 4).map(a => `<div class="small">• <b>${hhmm(a.starts_at)}</b> ${esc(a.title)}${a.address ? ' · ' + esc(a.address) : ''}</div>`).join('')}`;
}

// =====================================================================
// TABLERO DEL DÍA
// =====================================================================
async function viewBoard(app) {
  const again = () => viewBoard(app);
  const b = await api('GET', '/api/board');
  const p = b.todo;
  const chip = (n, label, href, warn) => n ? `<a class="pchip ${warn ? 'warn' : ''}" href="${href}"><b>${n}</b> ${esc(label)}</a>` : '';
  const who = x => x && x.assignee ? x.assignee : null;
  const stat = x => !x ? '' : !x.assignee ? `<span class="badge b-urg">${t('No sub')}</span>` : x.confirmed_at ? `<span class="badge b-hecho">✓ ${t('Confirmed')}</span>`
    : x.notice === 'enviado' ? `<span class="badge b-pendiente">${t('Notice sent')}</span>` : x.notified_at ? `<span class="badge b-pendiente">${t('Notified, not confirmed')}</span>` : `<span class="badge b-late">${t('Not notified')}</span>`;
  const AL = a => ({ no_plan: '🗒️ ' + t('No work plan'), late: '⏰ ' + t('{n} task(s) late, up to {d} days ({x})', { n: a.n, d: a.days, x: taskTitle(a.title) }),
    no_sub: '👷 ' + t('Nobody assigned to: {x}', { x: taskTitle(a.title) }), not_confirmed: '❓ ' + t('{w} hasn\'t confirmed {x} ({d})', { w: a.who, x: taskTitle(a.title), d: fdate(a.date) }) }[a.kind] || a.kind);
  const step = (label, x) => x ? `<div class="bstep"><span class="small muted">${label}</span><div><b>${esc(taskTitle(x.title))}</b> <span class="small muted">${x.planned_date ? dateRange(x) : t('no date')}</span></div>
    <div class="row wrap small">${who(x) ? `👷 ${esc(who(x).name)}${who(x).trade ? ' · ' + esc(who(x).trade) : ''}` : ''} ${stat(x)}
      ${who(x) && !x.confirmed_at ? `<button class="sm" data-notify="${x.id}">📣 ${x.notified_at ? t('Notify again') : t('Notify')}</button>` : ''}</div></div>` : '';
  app.innerHTML = `<div class="row between"><h1 style="margin:0">${t('Today')} · <span style="text-transform:capitalize">${esc(dayLabel(b.today))}</span></h1><button id="rf" class="sm">↻</button></div>
    <div class="pchips">${chip(p.approvals, t('approvals'), '#/', true)}${chip(p.inspections.length, t('inspections this week'), '#/hoy')}${chip(p.docs.length, t('sub estimates/invoices to review'), '#/', true)}
      ${chip(p.notices.length, t('answered notices'), '#/')}${chip(p.cases.length, t('open cases'), '#/casos', p.cases.some(c => c.urgent))}${chip(p.scans, t('receipts to assign'), '#/')}
      ${p.unpaid_invoices && p.unpaid_invoices.n ? chip(p.unpaid_invoices.n, t('approved invoices unpaid ({m})', { m: fmt0(p.unpaid_invoices.v) }), '#/cuentas') : ''}</div>
    ${p.inspections.length ? `<div class="card"><h2>🏛️ ${t('Upcoming inspections')}</h2>${p.inspections.map(i => `<div class="small"><b>${fdate(i.date)}</b> · ${esc(i.name)} · <a href="#/obra/${i.job_id}/permisos">${esc(i.client_name)}</a></div>`).join('')}</div>` : ''}
    ${b.jobs.length ? b.jobs.map(j => `<div class="card bjob ${j.alerts.some(a => ['late', 'no_sub'].includes(a.kind)) ? 'notices' : ''}">
      <div class="row between wrap"><div><a href="#/obra/${j.job_id}"><h2 style="margin:0">${esc(j.client_name)}</h2></a><div class="small muted">${[esc(j.address), j.pm_name && 'PM: ' + esc(j.pm_name), j.end_date && t('Ends {d}', { d: fdate(j.end_date) })].filter(Boolean).join(' · ')}</div></div>
        <div class="row" style="min-width:10rem"><div class="bar" style="flex:1"><span style="width:${j.progress.total ? Math.round(j.progress.done * 100 / j.progress.total) : 0}%"></span></div><span class="small">${j.progress.done}/${j.progress.total}</span></div></div>
      ${j.alerts.length ? `<div class="balerts">${j.alerts.map(a => `<div class="small ${['late', 'no_sub'].includes(a.kind) ? 'neg' : ''}">${AL(a)}</div>`).join('')}</div>` : ''}
      ${j.alerts.some(a => a.kind === 'no_plan') ? `<a class="btn sm" href="#/obra/${j.job_id}/tareas">🤖 ${t('Make work plan')}</a>` : ''}
      <div class="bsteps">${step(t('Now'), j.current)}${step(t('Next'), j.next)}${step(t('Later'), j.after_next)}</div></div>`).join('')
    : `<div class="card empty">${t('No active jobs.')}</div>`}`;
  $('#rf', app).onclick = again;
  $$('[data-notify]', app).forEach(bt => { bt.onclick = () => notifySub(Number(bt.dataset.notify), again); });
}
async function notifySub(taskId, after) {
  const r = await api('POST', `/api/tasks/${taskId}/notify`);
  const a = r.assignee || {}, lang = a.lang || 'es';
  const when = r.task.planned_date ? fdateIn(lang, r.task.planned_date) + (r.task.planned_end ? ' – ' + fdateIn(lang, r.task.planned_end) : '') : '';
  const msg = tl(lang, 'Hi {n}, you\'re up next: {x} at {j}{d}. Can you please confirm? You can confirm in the Elevated Exteriors app.', { n: (a.name || '').split(' ')[0], x: taskTitle(r.task.title), j: r.job.address || r.job.client_name, d: when ? ' · ' + when : '' });
  toast(t('Notification sent to {x}', { x: a.name }));
  if (a.phone) {
    await formDialog({ title: t('Notify {x}', { x: a.name }), submit: t('Done'), intro: `<p class="small muted">${t('They already got the app notification. If you want, also send this WhatsApp:')}</p>
      <div class="card small" style="white-space:pre-wrap">${esc(msg)}</div><p><a class="btn primary" target="_blank" rel="noopener" href="${waLink(a.phone, msg)}">WhatsApp</a> <a class="btn" href="sms:${esc(a.phone.replace(/[^\d+]/g, ''))}?&body=${encodeURIComponent(msg)}">SMS</a></p>`,
      fields: [], onSubmit: async () => {} });
  }
  after();
}
// Sub: sus próximas tareas, con botón para confirmar.
async function workerNextCard(box) {
  const list = await api('GET', '/api/my-next').catch(() => []);
  if (!list.length) { box.remove(); return; }
  box.className = 'card' + (list.some(x => !x.confirmed_at) ? ' notices' : '');
  box.innerHTML = `<h2>📌 ${t('My next tasks')}</h2>${list.map(x => `<div class="nexttask" data-id="${x.id}"><div style="flex:1"><b>${esc(taskTitle(x.title))}</b>
      <div class="small muted">${esc(x.address || x.client_name)} · ${dateRange(x)}</div></div>
      ${x.confirmed_at ? `<span class="badge b-hecho">✓ ${t('Confirmed#confirmada')}</span>` : `<button class="primary sm" data-ok>${t('I confirm I\'ll be there')}</button>`}</div>`).join('')}`;
  $$('[data-ok]', box).forEach(b => { b.onclick = async () => { await act(() => api('POST', `/api/tasks/${b.closest('[data-id]').dataset.id}/confirm`), t('Confirmed. Thank you')); workerNextCard(box); }; });
}

// =====================================================================
// REPORTE Y CALIFICACIÓN DE PROJECT MANAGERS
// =====================================================================
const GROUP_LABEL = () => ({ tareas: t('Tasks'), cliente: t('Client reports'), fotos: t('Photos'), casos: t('Cases'), subs: t('Subs and notices'), dinero: t('Expenses and payments'), permisos: t('Permits'), materiales: t('Materials'), planes: t('Work plans'), otro: t('Other') });
const PART_INFO = () => ({
  puntualidad: [t('On time'), t('Jobs finished on time (end date) this month')],
  presupuesto: [t('Budget'), t('Spent vs. budget on their jobs')],
  calidad: [t('Quality'), t('Rework as % of contract (less is better)')],
  cliente: [t('Client'), t('Stars clients gave at the end')],
  disciplina: [t('Discipline'), t('Daily notes written and rejected requests')],
  duenos: [t('Owners'), t('Your review this month')],
});
const stars = n => n == null ? '—' : `<span class="stars" title="${n}">${'★'.repeat(Math.round(n))}${'☆'.repeat(5 - Math.round(n))}</span> <b>${n}</b>`;

function pmDayBlock(p) {
  const G = GROUP_LABEL();
  return `<div class="pmday"><div class="row between wrap"><h3 style="margin:0">${esc(p.name)}</h3><span class="small">${t('{n} actions logged', { n: p.total })}</span></div>
    <div class="row wrap small">${Object.entries(p.counts).map(([k, n]) => `<span class="pchip"><b>${n}</b> ${esc(G[k] || k)}</span>`).join('') || `<span class="muted">${t('No activity logged this day.')}</span>`}</div>
    ${p.tasks_done.length ? `<div class="small"><b>✓ ${t('Tasks finished')}:</b> ${p.tasks_done.map(x => esc(taskTitle(x.title)) + ' (' + esc(x.client_name) + ')').join(', ')}</div>` : ''}
    ${p.note ? `<div class="pmnote"><div><b>${t('What they did')}:</b> ${trx(p.note.did, p.note.did_tr, p.note.did_from, { inline: true })}</div>${p.note.problems ? `<div><b>${t('Problems')}:</b> ${trx(p.note.problems, p.note.problems_tr, p.note.problems_from, { inline: true })}</div>` : ''}${p.note.next_steps ? `<div><b>${t('What\'s next')}:</b> ${trx(p.note.next_steps, p.note.next_steps_tr, p.note.next_steps_from, { inline: true })}</div>` : ''}</div>`
      : `<div class="small neg">✎ ${t('Didn\'t write their daily note.')}</div>`}
    ${p.items.length ? `<details><summary class="small">${t('See detail')}</summary><ul class="small acts">${p.items.map(i => `<li><span class="muted">${esc(i.at.slice(11, 16))} UTC</span> · ${esc(G[i.group] || i.group)}${i.client_name ? ' · ' + esc(i.client_name) : ''}${i.detail ? ' · ' + esc(i.detail) : ''}</li>`).join('')}</ul></details>` : ''}</div>`;
}

async function viewPmReports(app, opts = {}) {
  const day = opts.day || addDaysL(today(), new Date().getHours() < 12 ? -1 : 0);
  const month = opts.month || today().slice(0, 7);
  const again = o => viewPmReports(app, { day, month, ...o });
  const d = await api('GET', `/api/pm/daily?date=${day}`);
  app.innerHTML = `<h1>${t('Project managers')}</h1>
    <div class="card"><div class="row between wrap"><h2 style="margin:0">📋 ${t('Daily report')}</h2><div class="row"><button class="sm" id="pv">‹</button><input type="date" id="dd" value="${day}"><button class="sm" id="nx">›</button></div></div>
      ${d.pms.length ? d.pms.map(pmDayBlock).join('') : `<p class="empty">${t('No project managers yet. Add them in Team and access.')}</p>`}</div>
    <div id="cards"></div>`;
  $('#dd', app).onchange = e => again({ day: e.target.value });
  $('#pv', app).onclick = () => again({ day: addDaysL(day, -1) });
  $('#nx', app).onclick = () => again({ day: addDaysL(day, 1) });
  const box = $('#cards', app);
  for (const p of d.pms) {
    const sc = await api('GET', `/api/pm/${p.id}/scorecard?month=${month}`);
    const c = document.createElement('div'); c.className = 'card'; box.appendChild(c);
    const P = PART_INFO(), D = sc.data;
    const detail = { puntualidad: t('{a} of {b} on time', { a: D.finished - D.late, b: D.finished }) + (D.late ? ' · ' + t('{n} days late on average', { n: D.avg_days_late }) : ''),
      presupuesto: D.budget_cents ? `${fmt0(D.spent_cents)} / ${fmt0(D.budget_cents)} (${D.variance_pct > 0 ? '+' : ''}${D.variance_pct}%)` : t('No budgets'),
      calidad: t('Rework {m}', { m: fmt0(D.rework_cents) }), cliente: D.rating_all_n ? t('{n} rating(s)', { n: D.rating_all_n }) : t('No ratings'),
      disciplina: t('{a} notes in {b} workdays', { a: D.notes, b: D.workdays }) + (D.requests.rejected ? ' · ' + t('{n} rejected requests', { n: D.requests.rejected }) : ''),
      duenos: sc.reviews.length ? sc.reviews.map(r => `${esc(r.owner_name)}: ${r.score}`).join(' · ') : t('Not reviewed') };
    const maxH = 5;
    c.innerHTML = `<div class="row between wrap"><h2 style="margin:0">⭐ ${esc(p.name)} · ${t('Monthly rating')}</h2><input type="month" value="${month}" data-m></div>
      <div class="scorehead"><div class="big-num">${sc.overall == null ? '—' : sc.overall}</div><div class="small muted">${t('out of 5 · weighted average of the parts that have data')}</div>
        <div class="spark" aria-label="${t('Last 6 months')}">${sc.history.map(h => `<span title="${h.month}: ${h.overall ?? '—'}" style="height:${h.overall ? Math.round(h.overall / maxH * 100) : 4}%"></span>`).join('')}</div></div>
      <div class="parts">${Object.keys(P).map(k => `<div class="part"><div class="row between"><b>${P[k][0]}</b><span>${sc.parts[k] == null ? '<span class="muted">—</span>' : sc.parts[k]}</span></div>
        <div class="bar"><span style="width:${sc.parts[k] ? sc.parts[k] / 5 * 100 : 0}%"></span></div><div class="small muted">${P[k][1]} · ${t('weight {w}%', { w: sc.weights[k] })}</div><div class="small">${detail[k]}</div></div>`).join('')}</div>
      <div class="small muted">${t('Active jobs: {a} · Late tasks: {b} · Finished contracts: {c} · Margin: {d} · Cases resolved: {e}', { a: D.active, b: D.overdue_tasks, c: fmt0(D.contracts_cents), d: D.margin_pct == null ? '—' : D.margin_pct + '%', e: D.cases_resolved })}</div>
      ${sc.reviews.filter(r => r.comments).map(r => `<div class="small pmnote">“${esc(r.comments)}” — ${esc(r.owner_name)}</div>`).join('')}
      <div class="row wrap" style="margin-top:.75rem"><button class="primary sm" data-rev>${t('Review this month')}</button>${sc.notes.length ? `<button class="sm" data-notes>${t('See their notes ({n})', { n: sc.notes.length })}</button>` : ''}</div>`;
    $('[data-m]', c).onchange = e => again({ month: e.target.value });
    $('[data-rev]', c).onclick = async () => {
      const mine = sc.reviews.find(r => r.owner_name === ME.name) || {};
      if (await formDialog({ title: t('Review of {x} · {m}', { x: p.name, m: month }), intro: t('Each owner gives their rating. It counts for 15% of the monthly rating.'), fields: [
        { name: 'score', label: t('Rating'), type: 'select', required: true, value: String(mine.score || 4), options: [5, 4, 3, 2, 1].map(n => [n, '★'.repeat(n) + ' ' + n]) },
        { name: 'comments', label: t('Comments (what they do well, what to improve)'), type: 'textarea', value: mine.comments },
      ], onSubmit: v => api('POST', `/api/pm/${p.id}/review`, { month, score: Number(v.score), comments: v.comments }) })) again();
    };
    const nb = $('[data-notes]', c); if (nb) nb.onclick = () => formDialog({ title: t('Notes from {x}', { x: p.name }), submit: t('Close'), fields: [],
      intro: sc.notes.map(n => `<div class="pmnote"><b>${fdate(n.date)}</b><div>${esc(n.did_tr || n.did)}</div>${n.problems ? `<div class="small">⚠️ ${esc(n.problems_tr || n.problems)}</div>` : ''}${n.next_steps ? `<div class="small">➡️ ${esc(n.next_steps_tr || n.next_steps)}</div>` : ''}</div>`).join(''), onSubmit: async () => {} });
  }
}
// PM: su nota del día (y lo que la app registró).
async function pmNoteCard(box) {
  const d = await api('GET', '/api/pm/daily');
  const p = d.pms[0]; if (!p) { box.remove(); return; }
  box.className = 'card' + (p.note ? '' : ' notices');
  box.innerHTML = `<div class="row between"><h2>📋 ${t('My report today')}</h2><span class="small">${t('{n} actions logged', { n: p.total })}</span></div>
    ${p.note ? `<div class="pmnote"><div><b>${t('What I did')}:</b> ${esc(p.note.did)}</div>${p.note.problems ? `<div><b>${t('Problems')}:</b> ${esc(p.note.problems)}</div>` : ''}${p.note.next_steps ? `<div><b>${t('What\'s next')}:</b> ${esc(p.note.next_steps)}</div>` : ''}</div>`
      : `<p class="small muted">${t('At the end of the day, take 1 minute to write what you did, any problems and what\'s next. The owners see it in their report.')}</p>`}
    <button class="${p.note ? 'sm' : 'primary'}" id="wn">${p.note ? t('Edit note') : t('Write daily note')}</button>`;
  $('#wn', box).onclick = async () => {
    if (await formDialog({ title: t('Daily note'), fields: [
      { name: 'did', label: t('What did you do today?'), type: 'textarea', required: true, value: p.note ? p.note.did : '' },
      { name: 'problems', label: t('Problems or delays'), type: 'textarea', value: p.note ? p.note.problems : '' },
      { name: 'next_steps', label: t('What\'s next tomorrow?'), type: 'textarea', value: p.note ? p.note.next_steps : '' },
    ], onSubmit: v => api('POST', '/api/pm/notes', v) })) { toast(t('Saved')); pmNoteCard(box); }
  };
}
// Cliente: al terminar la obra, la encuesta (2 minutos). Solo al final.
async function clientRatingCard(app, j) {
  if (j.status !== 'terminado') return;
  const r = await api('GET', `/api/jobs/${j.id}/survey`).catch(() => null); if (!r || !r.survey) return;
  const c = document.createElement('div'); c.className = 'card rating';
  const portal = $('.portal', app) || app; portal.insertBefore(c, portal.children[1]);
  c.innerHTML = r.survey.answered
    ? `<h2>⭐ ${t('Thank you for your feedback!')}</h2><p class="muted">${t('It helps us improve.')}</p>`
    : `<h2>⭐ ${t('How was your project?')}</h2><p class="muted">${t('It takes 2 minutes. Your honest feedback helps us improve; your comments are read only by the owners of the company.')}</p>
       <a class="btn primary" href="${esc(r.survey.url)}${LANG ? '&lang=' + LANG : ''}">${t('Take the survey')}</a>`;
}

// ===================== v2.32 — Opiniones de clientes (solo dueños) =====================
const SQ = () => ({ q_clean: t('Cleanup'), q_time: t('On time'), q_comm: t('Communication'), q_quality: t('Quality of the work'), q_crew: t('The crew') });
const starTxt = v => (v == null ? '—' : `${v.toFixed(1)} ★`);
async function viewOpinions(app) {
  const r = await api('GET', '/api/surveys');
  const Q = SQ();
  const bar = v => `<div class="opbar"><span style="width:${v == null ? 0 : v / 5 * 100}%" class="${v != null && v < 4 ? 'lowv' : ''}"></span></div>`;
  const tbl = (title, rows, label = x => esc(x.name || '—')) => rows.length ? `<div class="card"><h2>${title}</h2><div class="table-wrap"><table><thead><tr><th></th><th class="num">${t('Surveys')}</th><th class="num">${t('Average')}</th><th class="num">${t('Low')}</th></tr></thead>
    <tbody>${rows.map(x => `<tr><td>${label(x)}</td><td class="num">${x.n}</td><td class="num"><b class="${x.avg != null && x.avg < 4 ? 'neg' : ''}">${starTxt(x.avg)}</b></td><td class="num">${x.low || ''}</td></tr>`).join('')}</tbody></table></div></div>` : '';
  const ans = a => `<div class="opans ${a.low ? 'low' : ''}" data-id="${a.job_id}">
    <div class="row between wrap"><div><b>${esc(a.client_name)}</b> <span class="small muted">· ${typeLabel(a.project_type)} · ${fdate(String(a.answered_at).slice(0, 10))}${a.pm_name ? ' · PM ' + esc(a.pm_name) : ''}</span></div>
      <div>${a.low ? `<span class="badge oplow">${t('Low feedback')}</span> ` : ''}<b>${starTxt(a.avg)}</b>${a.nps != null ? ` <span class="small muted">· ${t('Recommends')}: ${a.nps}/10</span>` : ''}</div></div>
    <div class="opq small">${Object.entries(Q).map(([k, l]) => `<span>${l}: <b class="${a[k] <= 2 ? 'neg' : ''}">${a[k]}</b></span>`).join('')}</div>
    ${a.improve ? `<p class="opt"><b>${t('What to improve')}:</b> ${esc(a.improve)}</p>` : ''}${a.liked ? `<p class="opt muted"><b>${t('What they liked')}:</b> ${esc(a.liked)}</p>` : ''}
    ${a.subs.length ? `<div class="small muted">${t('Worked on it')}: ${a.subs.map(esc).join(', ')}</div>` : ''}
    ${a.low ? (a.followed_at ? `<div class="small pos">✓ ${t('Contacted by {x}', { x: esc(a.followed_name) })} · ${fdate(String(a.followed_at).slice(0, 10))}${a.followed_note ? ` · ${esc(a.followed_note)}` : ''}</div>`
      : `<div class="row" style="margin-top:.4rem"><button class="sm primary" data-follow>📞 ${t('I called them')}</button></div>`) : ''}</div>`;
  const toCall = r.answers.filter(a => a.low && !a.followed_at);
  app.innerHTML = `<h1>${t('Client feedback')}</h1>
    <p class="muted">${t('The client gets the survey only when the job is finished. What they write is seen only by the owners.')}</p>
    <div class="okpis">
      <div class="card okpi"><div class="small muted">${t('Answered')}</div><div class="big">${r.answered} / ${r.sent}</div></div>
      <div class="card okpi"><div class="small muted">${t('Average')}</div><div class="big">${starTxt(r.avg)}</div></div>
      <div class="card okpi"><div class="small muted">${t('Recommendation (NPS)')}</div><div class="big">${r.nps == null ? '—' : r.nps}</div><div class="small muted">${t('from -100 to 100')}</div></div>
      <div class="card okpi"><div class="small muted">${t('To call')}</div><div class="big ${r.to_call ? 'neg' : ''}">${r.to_call}</div></div>
    </div>
    ${toCall.length ? `<div class="card op-call"><h2>📞 ${t('Low feedback to follow up')}</h2>${toCall.map(ans).join('')}</div>` : ''}
    <div class="card"><h2>${t('Where we do well and where to improve')}</h2>${r.answered ? Object.entries(Q).map(([k, l]) => `<div class="opline"><span>${l}</span>${bar(r.by_question[k])}<b>${starTxt(r.by_question[k])}</b></div>`).join('') : `<p class="muted">${t('No answers yet.')}</p>`}</div>
    <div class="grid2">${tbl(t('By project manager'), r.by_pm, x => esc(x.name || t('No PM')))}${tbl(t('By project type'), r.by_type, x => typeLabel(x.name))}</div>
    ${tbl(t('By sub or worker'), r.by_sub)}
    <div class="card"><h2>${t('All answers')}</h2>${r.answers.length ? r.answers.map(ans).join('') : `<p class="muted">${t('No answers yet.')}</p>`}</div>
    ${r.unanswered.length ? `<div class="card"><h2>⏳ ${t('No answer')}</h2><p class="small muted">${t('The text for the client is ready in Texts. If they don\'t answer in 3 days, a reminder goes out (just one).')}</p>
      ${r.unanswered.map(p => `<div class="rev-row"><div><b>${esc(p.client_name)}</b><div class="small muted">${t('Sent#enviada')} ${fdate(String(p.created_at).slice(0, 10))}${p.reminded ? ' · ' + t('reminder sent') : ''}</div></div><button class="sm" data-copy="${esc(p.url)}">🔗 ${t('Copy link')}</button></div>`).join('')}</div>` : ''}`;
  $$('[data-follow]', app).forEach(b => { b.onclick = async () => {
    const id = b.closest('[data-id]').dataset.id;
    if (await formDialog({ title: t('I called them'), fields: [{ name: 'note', label: t('What was agreed? (optional)'), type: 'textarea' }], onSubmit: v => api('POST', `/api/surveys/${id}/followed`, v) })) { toast(t('Saved')); viewOpinions(app); } }; });
  $$('[data-copy]', app).forEach(b => { b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.copy); toast(t('Link copied')); } catch { prompt('', b.dataset.copy); } }; });
}
// Inicio de los dueños: opiniones bajas por atender.
async function opinionsHomeCard(app) {
  if (ME.role !== 'owner') return;
  const r = await api('GET', '/api/surveys').catch(() => null); if (!r || !r.to_call) return;
  const c = document.createElement('a'); c.className = 'card row between mfa-nag'; c.href = '#/opiniones';
  c.innerHTML = `<span>📞 <b>${t('{n} client(s) rated low', { n: r.to_call })}</b> · ${t('Call them to make it right.')}</span><span class="btn sm primary">${t('View')}</span>`;
  putTop(app, c);
}

// =====================================================================
// PLAN DE TRABAJO CON AI
// =====================================================================
function localSchedule(start, tasks, saturdays) {
  const ok = d => { const w = new Date(d + 'T12:00:00Z').getUTCDay(); return w !== 0 && (saturdays || w !== 6); };
  let d = start; while (!ok(d)) d = addDaysL(d, 1);
  return tasks.map(x => {
    const days = Math.max(1, Math.round(Number(x.days) || 1));
    const s = d; let e = d;
    for (let k = 1; k < days; k++) { e = addDaysL(e, 1); while (!ok(e)) e = addDaysL(e, 1); }
    d = addDaysL(e, 1); while (!ok(d)) d = addDaysL(d, 1);
    return { ...x, days, planned_date: s, planned_end: days > 1 ? e : '' };
  });
}
async function planCard(box, d, { id, workers, reload }) {
  if (!BOSS()) return;
  const c = document.createElement('div'); c.className = 'card planai';
  box.insertBefore(c, box.firstChild);
  c.innerHTML = `<div><h2 style="margin:0">📋 ${t('Set up the job tasks')}</h2>
    <div class="small muted">${t('Use a template, import the SCHEDULE from the job sheet, or let the AI propose a plan from the estimate. You always review it before saving.')}</div></div>
    <div class="row wrap" style="margin-top:.6rem"><button class="primary" id="mkplan">${d.tasks.length ? t('Template or AI') : t('Use template or AI')}</button>
      <button id="imsch">📥 ${t('Import SCHEDULE')}</button>${d.tasks.length ? `<button id="insp">🏛️ ${t('City inspections')}</button>` : ''}${d.tasks.some(x => x.trade && x.status !== 'hecho') ? `<button id="abt">👷 ${t('Assign by trade')}</button>` : ''}${d.tasks.length ? `<button id="cln" class="${taskDupCount(d.tasks) ? 'danger' : ''}">🧹 ${taskDupCount(d.tasks) ? t('Remove {n} repeated tasks', { n: taskDupCount(d.tasks) }) : t('Remove unused tasks')}</button>` : ''}
      ${ME.role === 'owner' ? `<a class="btn" href="#/plantillas">✎ ${t('Edit templates')}</a>` : ''}</div>`;
  $('#mkplan', c).onclick = () => planDialog(d, { id, workers, reload });
  $('#imsch', c).onclick = () => scheduleImportDialog(d, { id, reload });
  const cl = $('#cln', c); if (cl) cl.onclick = () => taskCleanupDialog(d, { id, reload });
  const ab = $('#abt', c); if (ab) ab.onclick = () => assignByTradeDialog(d, { id, workers, reload });
  const ins = $('#insp', c); if (ins) ins.onclick = async () => { if (await inspectionsDialog(id, null)) reload(); };
}
// v2.41.1: cuántas tareas de la obra están repetidas (mismo nombre, sin contar la primera).
function taskDupCount(tasks) {
  const seen = new Set(); let n = 0;
  for (const x of tasks || []) { const k = String(TASK_EN.get(x.title) || x.title || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim(); if (seen.has(k)) n++; else seen.add(k); }
  return n;
}
async function planDialog(d, { id, workers, reload }) {
  const [st, templates, jd] = await Promise.all([api('GET', '/api/plan/status'), api('GET', '/api/plan-templates'), api('GET', `/api/jobs/${id}/docs`).catch(() => null)]);
  // v2.39.3: los documentos que ya están en la obra (primero estimados e invoices) se pueden usar sin volver a subirlos.
  const KL = { estimado: t('Estimate'), invoice: t('Invoice'), contrato: t('Contract'), plano: t('Plan'), garantia: t('Warranty'), otro: t('Other') };
  const order = { estimado: 0, invoice: 1, contrato: 2, plano: 3, otro: 4, garantia: 5 };
  const saved = ((jd && jd.docs) || []).filter(x => x.has_file && /^(application\/pdf|image\/)/.test(x.mime || '')).sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9));
  const pre = saved.find(x => x.kind === 'estimado' || x.kind === 'invoice');
  const mine = templates.filter(x => x.project_type === d.job.project_type);
  const dlg = document.createElement('dialog');
  dlg.innerHTML = `<form method="dialog" novalidate><h2>🤖 ${t('Work plan for {x}', { x: esc(d.job.client_name) })}</h2><div class="error"></div>
    ${st.ai ? '' : `<div class="intro small">${t('AI is not set up: the base plan for the project type (or a template) will be used. To turn on AI see the README.')}</div>`}
    <div class="fields">
      ${saved.length ? `<div class="field full"><label>${t('Use a document already on the job')}</label><select id="pdoc"><option value="">${t('— none —')}</option>${saved.map(x => { const tt = x.title || (KL[x.kind] || x.kind), num = x.number && !tt.includes(x.number) ? ' ' + x.number : '';
        return `<option value="${x.id}" ${pre && x.id === pre.id ? 'selected' : ''}>${({ estimado: '🧾', invoice: '💵', contrato: '📝', plano: '📐', garantia: '🛡️' })[x.kind] || '📄'} ${esc(tt + num)}</option>`; }).join('')}</select><div class="hint">${t('Already saved in Plans / Contract: no need to upload it again.')}</div></div>` : ''}
      <div class="field full"><label>${saved.length ? t('…or upload another (PDF or photo)') : t('Client estimate or invoice (PDF or photo)')}</label><input type="file" id="pf" accept="application/pdf,image/*"><div class="hint">${t('Optional if the job already has the work description.')}</div></div>
      <div class="field"><label>${t('Start on')}</label><input type="date" id="ps" value="${esc(d.job.start_date || addDaysL(today(), 1))}"></div>
      <div class="field"><label>${t('Start from')}</label><select id="pt"><option value="">${st.ai ? t('AI (read the estimate)') : t('Base plan')}</option>${st.ai ? `<option value="base">${t('App\'s suggested template')}</option>` : ''}${mine.concat(templates.filter(x => !mine.includes(x))).map(x => `<option value="${x.id}" ${x.is_default && x.project_type === d.job.project_type && !st.ai ? 'selected' : ''}>${t('Template')}: ${esc(x.name)}${x.is_default ? ' ★' : ''}</option>`).join('')}</select></div>
      <div class="field full"><label class="check"><input type="checkbox" id="psat"> ${t('Also work on Saturdays')}</label></div>
      <div class="field full"><label>${t('Extra instructions (optional)')}</label><textarea id="px" placeholder="${t('E.g. the client wants the kitchen before Christmas; granite takes 3 weeks')}"></textarea></div>
    </div><div class="foot"><button type="button" data-x>${t('Cancel')}</button><button class="primary" type="submit">${t('Propose plan')}</button></div></form>`;
  document.body.appendChild(dlg);
  const close = () => { dlg.close(); dlg.remove(); };
  $('[data-x]', dlg).onclick = close; dlg.addEventListener('cancel', close);
  $('form', dlg).onsubmit = async e => {
    e.preventDefault();
    const btn = $('button[type=submit]', dlg); btn.disabled = true; btn.textContent = t('Thinking… (may take 30 seconds)');
    try {
      const f = $('#pf', dlg).files[0];
      let file;
      if (f) file = /^image\//.test(f.type) ? await compressImage(f, 2000, 0.85) : await readAnyFile(f);
      const pd = $('#pdoc', dlg), doc_id = !file && pd && pd.value ? Number(pd.value) : undefined;
      const r = await api('POST', `/api/jobs/${id}/plan/draft`, { file, doc_id, start_date: $('#ps', dlg).value, template_id: $('#pt', dlg).value || undefined, saturdays: $('#psat', dlg).checked, extra: $('#px', dlg).value });
      close();
      planEditor(d, r, { id, workers, saturdays: $('#psat', dlg) ? $('#psat', dlg).checked : false, reload });
    } catch (err) { $('.error', dlg).textContent = err.message; btn.disabled = false; btn.textContent = t('Propose plan'); }
  };
  dlg.showModal();
}
function planEditor(d, draft, { id, workers, saturdays, reload }) {
  let rows = draft.tasks.map(x => ({ ...x }));
  let start = draft.start_date, sat = saturdays;
  // v2.41.1: si la obra ya tiene tareas pendientes, lo normal es reemplazarlas (antes "agregar" duplicaba todo el plan).
  let MODE = d.tasks.some(x => x.status === 'pendiente') ? 'replace' : 'append';
  const dlg = document.createElement('dialog'); dlg.className = 'wide';
  const wopts = sel => `<option value="">${t('— unassigned —')}</option>${workers.map(w => `<option value="${w.id}" ${String(w.id) === String(sel ?? '') ? 'selected' : ''}>${esc(w.name)}${w.trade ? ' (' + esc(w.trade) + ')' : ''}</option>`).join('')}`;
  const SRC = { ai: t('Proposed by AI'), base: t('Base plan for the project type'), template: t('From template') };
  const draw = () => {
    rows = localSchedule(start, rows, sat);
    const end = rows.length ? (rows.at(-1).planned_end || rows.at(-1).planned_date) : start;
    dlg.innerHTML = `<div class="pe"><div class="row between wrap"><h2 style="margin:0">${t('Review and adjust the plan')}</h2><span class="badge b-en_progreso">${SRC[draft.source] || ''}</span></div>
      ${draft.warnings.length ? `<div class="card notices small">${draft.warnings.map(w => '⚠️ ' + esc(w)).join('<br>')}</div>` : ''}
      <div class="row wrap"><label class="small">${t('Starts')} <input type="date" id="es" value="${start}"></label><label class="check small"><input type="checkbox" id="esat" ${sat ? 'checked' : ''}> ${t('Saturdays')}</label>
        <span class="small">${t('{n} tasks · ends {d}', { n: rows.length, d: `<b>${fdate(end)}</b>` })}</span></div>
      <div class="pe-rows">${rows.map((x, i) => `<div class="pe-row" data-i="${i}"><span class="n">${i + 1}</span>
        <input data-k="title" value="${esc(x.title)}" aria-label="${t('Task')}">
        <label class="small">${t('Days')}<input data-k="days" type="number" min="1" max="60" value="${x.days}"></label>
        <select data-k="assignee_id" aria-label="${t('Who does it')}">${wopts(x.assignee_id)}</select>
        <label class="check small"><input type="checkbox" data-k="inspection" ${x.inspection ? 'checked' : ''}> ${t('Inspection')}</label>
        <span class="small muted dates">${dateRange(x)}</span>
        <input data-k="materials" value="${esc(x.materials || '')}" placeholder="${t('Material to order / receive')}" class="wide-in">
        <span class="row"><button type="button" class="sm" data-up>↑</button><button type="button" class="sm" data-dn>↓</button><button type="button" class="sm danger" data-rm>✕</button></span></div>`).join('')}</div>
      <button type="button" class="sm" id="addr">${t('+ Add task')}</button>
      <div class="foot"><button type="button" id="tpl" style="margin-right:auto">${t('Save as template')}</button><button type="button" data-x>${t('Cancel')}</button>
        ${d.tasks.length ? `<span class="small muted">${t('This job already has {n} tasks', { n: d.tasks.length })}</span><select id="mode"><option value="replace" ${MODE === 'replace' ? 'selected' : ''}>${t('Replace the pending ones (no duplicates)')}</option><option value="append" ${MODE === 'append' ? 'selected' : ''}>${t('Add only the missing ones')}</option></select>` : ''}
        <button class="primary" type="button" id="apply">${t('Save to calendar')}</button></div></div>`;
    { const m = $('#mode', dlg); if (m) m.onchange = () => { MODE = m.value; }; }
    const read = () => $$('.pe-row', dlg).forEach(el => { const x = rows[Number(el.dataset.i)];
      $$('[data-k]', el).forEach(inp => { const k = inp.dataset.k; x[k] = inp.type === 'checkbox' ? inp.checked : k === 'days' ? Number(inp.value) || 1 : k === 'assignee_id' ? (inp.value ? Number(inp.value) : null) : inp.value; }); });
    $$('.pe-row', dlg).forEach(el => {
      const i = Number(el.dataset.i);
      $('[data-k="days"]', el).onchange = () => { read(); draw(); };
      $('[data-up]', el).onclick = () => { read(); if (i > 0) [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; draw(); };
      $('[data-dn]', el).onclick = () => { read(); if (i < rows.length - 1) [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]]; draw(); };
      $('[data-rm]', el).onclick = () => { read(); rows.splice(i, 1); draw(); };
    });
    $('#es', dlg).onchange = e => { read(); start = e.target.value || start; draw(); };
    $('#esat', dlg).onchange = e => { read(); sat = e.target.checked; draw(); };
    $('#addr', dlg).onclick = () => { read(); rows.push({ title: '', days: 1, inspection: false, materials: '', notes: '' }); draw(); const last = $$('.pe-row [data-k="title"]', dlg).at(-1); if (last) last.focus(); };
    $('[data-x]', dlg).onclick = close;
    $('#tpl', dlg).onclick = async () => {
      read();
      const v = await formDialog({ title: t('Save as template'), fields: [{ name: 'name', label: t('Template name'), required: true, value: typeLabel(d.job.project_type) + ' ' + t('standard') }],
        onSubmit: v => api('POST', '/api/plan-templates', { name: v.name, project_type: d.job.project_type, tasks: rows.map(({ title, days, trade, inspection, materials, notes }) => ({ title, days, trade, inspection, materials, notes })) }) });
      if (v) toast(t('Template saved: the AI will use it as a guide on similar jobs'));
    };
    $('#apply', dlg).onclick = async () => {
      read();
      if (rows.some(x => !String(x.title).trim())) { toast(t('Some tasks have no name'), true); return; }
      const mode = $('#mode', dlg) ? $('#mode', dlg).value : 'append';
      if (mode === 'replace' && !confirm(t('Pending tasks with no photos, notices or billing are removed and the plan\'s tasks are added. Continue?'))) return;
      // v2.41.1: un solo toque. Antes, tocar dos veces (o con el celular lento) guardaba el plan dos veces.
      const btn = $('#apply', dlg); if (btn.disabled) return; btn.disabled = true;
      try {
        const r = await api('POST', `/api/jobs/${id}/plan/apply`, { start_date: start, saturdays: sat, mode, tasks: rows });
        if (r && r.pending) { close(); return; }
        toast(t('{n} tasks on the calendar. Ends {d}', { n: r.created, d: fdate(r.end_date) }) + (r.skipped ? ' · ' + t('{n} were already there (not repeated)', { n: r.skipped }) : '')); close(); reload();
      } catch (err) { btn.disabled = false; toast(err.message, true); }
    };
  };
  const close = () => { dlg.close(); dlg.remove(); };
  dlg.addEventListener('cancel', close);
  document.body.appendChild(dlg); draw(); dlg.showModal();
}

// =====================================================================
// MATERIALES Y GALERÍA
// =====================================================================
let MAT_ZONES = null;
const zoneName = z => (MAT_ZONES || []).find(x => x.key === z) ? L((MAT_ZONES || []).find(x => x.key === z)) : z;
function swatch(m, big) {
  const cls = 'swatch' + (big ? ' big' : '');
  if (m.image) return `<div class="${cls}" style="background-image:url('${m.image}')" role="img" aria-label="${esc(m.name)}"></div>`;
  if (m.color_hex) return `<div class="${cls}" style="background:${esc(m.color_hex)}" role="img" aria-label="${esc(m.color_name || m.name)}"></div>`;
  return `<div class="${cls} none">${esc((m.name || '?').slice(0, 2).toUpperCase())}</div>`;
}
const matTitle = m => [m.color_name, m.name].filter(Boolean).join(' · ');
const matSub = m => [m.brand, m.kind, m.finish].filter(Boolean).join(' · ');

async function viewMaterials(app, opts = {}) {
  const q = opts.q ?? '', zone = opts.zone ?? '';
  const r = await api('GET', `/api/materials?q=${encodeURIComponent(q)}&zone=${encodeURIComponent(zone)}`);
  MAT_ZONES = r.zones;
  const staff = BOSS();
  const used = new Set(r.materials.map(m => m.zone));
  const isClient = ME.role === 'client';
  app.innerHTML = `<div class="${isClient ? 'portal' : ''}"><div class="row between wrap"><h1 style="margin:0">${t('Materials and colors')}</h1>${staff ? `<button class="primary" id="nm">${t('+ Material')}</button>` : ''}</div>
    <p class="small muted">${t('Search by name, color or brand. Each material shows a close-up sample and photos of finished jobs where we used it.')}</p>
    <div class="field"><input id="mq" type="search" placeholder="${t('E.g. cedar, black granite, Hardie, stain…')}" value="${esc(q)}" aria-label="${t('Search material')}"></div>
    <div class="zchips"><button class="${zone ? '' : 'on'}" data-z="">${t('All#todo')}</button>${r.zones.filter(z => used.has(z.key) || z.key === zone || !q).map(z => `<button class="${z.key === zone ? 'on' : ''}" data-z="${z.key}">${esc(L(z))}</button>`).join('')}</div>
    ${r.materials.length ? `<div class="matgrid">${r.materials.map(m => `<button class="mat" data-id="${m.id}">${swatch(m)}<div class="mat-txt"><b>${esc(matTitle(m))}</b><div class="small muted">${esc(matSub(m))}</div>
      <div class="small">${esc(zoneName(m.zone))}${m.jobs ? ' · ' + t('in {n} project(s)', { n: m.jobs }) : ''}</div></div>
      ${m.photos.length ? `<div class="mat-ph">${m.photos.map(id => `<img src="/files/${id}" alt="" loading="lazy">`).join('')}</div>` : ''}</button>`).join('')}</div>`
    : `<div class="card empty">${q ? t('We didn\'t find “{x}”. Try another word.', { x: esc(q) }) : t('No materials in the catalog yet.')}</div>`}</div>`;
  let tm;
  $('#mq', app).oninput = e => { clearTimeout(tm); tm = setTimeout(() => viewMaterials(app, { q: e.target.value, zone }).then(() => { const i = $('#mq', app); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }), 300); };
  $$('[data-z]', app).forEach(b => { b.onclick = () => viewMaterials(app, { q, zone: b.dataset.z }); });
  $$('.mat', app).forEach(b => { b.onclick = () => materialDetail(Number(b.dataset.id), () => viewMaterials(app, { q, zone })); });
  if ($('#nm', app)) $('#nm', app).onclick = () => materialForm(null, () => viewMaterials(app, { q, zone }));
}
async function materialDetail(id, after) {
  const m = await api('GET', `/api/materials/${id}`);
  const staff = BOSS();
  const dlg = document.createElement('dialog'); dlg.className = 'wide matdlg';
  dlg.innerHTML = `<div class="row between"><h2 style="margin:0">${esc(matTitle(m))}</h2><button class="sm" data-x aria-label="${t('Close')}">✕</button></div>
    <div class="matdet">${m.image ? `<img class="closeup" src="${m.image}" alt="${t('Close-up sample')}" data-zoom>` : swatch(m, true)}
      <div><div class="kv"><div><span class="muted small">${t('Area')}</span> ${esc(zoneName(m.zone))}</div>${m.brand ? `<div><span class="muted small">${t('Brand')}</span> ${esc(m.brand)}</div>` : ''}
        ${m.kind ? `<div><span class="muted small">${t('Type')}</span> ${esc(m.kind)}</div>` : ''}${m.color_name ? `<div><span class="muted small">${t('Color')}</span> ${esc(m.color_name)}${m.color_hex ? ` <span class="dotc" style="background:${esc(m.color_hex)}"></span>` : ''}</div>` : ''}
        ${m.finish ? `<div><span class="muted small">${t('Finish')}</span> ${esc(m.finish)}</div>` : ''}</div>${m.notes ? `<p class="small">${esc(m.notes)}</p>` : ''}
        ${m.used_in ? `<p class="small muted">${t('Used in')}: ${m.used_in.map(j => `<a href="#/obra/${j.id}/materiales">${esc(j.client_name)}</a>${j.area ? ' (' + esc(j.area) + ')' : ''}`).join(', ') || '—'}</p>` : ''}
        ${staff ? `<button class="sm" data-ed>✎ ${t('Edit')}</button>` : ''}${ME.role === 'client' ? `<button type="button" class="primary" data-like>❤️ ${t('I like this one')}</button>` : ''}</div></div>
    <h3>${t('Finished jobs with this material')}</h3>
    ${m.gallery.length ? `<div class="photos">${m.gallery.map(p => `<figure><img src="/files/${p.id}" data-view="${p.id}" alt="" loading="lazy"><figcaption>${esc(typeLabel(p.project_type))}${p.caption ? ' · ' + esc(p.caption) : ''}</figcaption></figure>`).join('')}</div>`
    : `<p class="empty">${t('No photos of finished jobs with this material yet.')}</p>`}`;
  document.body.appendChild(dlg);
  const close = () => { dlg.close(); dlg.remove(); };
  $('[data-x]', dlg).onclick = close; dlg.addEventListener('cancel', close); dlg.addEventListener('click', e => { if (e.target === dlg) close(); });
  $$('[data-view]', dlg).forEach(i => { i.onclick = () => viewPhoto(i.dataset.view); });
  const z = $('[data-zoom]', dlg); if (z) z.onclick = () => { const v = document.createElement('dialog'); v.className = 'viewer'; v.innerHTML = `<img src="${m.image}" alt="">`; v.onclick = () => { v.close(); v.remove(); }; document.body.appendChild(v); v.showModal(); };
  const ed = $('[data-ed]', dlg); if (ed) ed.onclick = () => { close(); materialForm(m, after); };
  // v2.38: el cliente manda este material a una de sus selecciones pendientes (o solo avisa que le gusta).
  const lk = $('[data-like]', dlg);
  if (lk) lk.onclick = async () => {
    try {
      const mine = await api('GET', `/api/materials/${m.id}/for-me`);
      const send = async sid => { await api('POST', `/api/materials/${m.id}/like`, sid ? { selection_id: sid } : {}); toast(sid ? t('Done: it is now your choice. Your project manager will review it.') : t('We told your project manager you like it.')); close(); };
      if (!mine.length) return await send(null);
      const d = document.createElement('dialog');
      d.innerHTML = `<h2>❤️ ${t('What do you want it for?')}</h2><p class="small muted">${esc(matTitle(m))}</p>
        <div class="likelist">${mine.map(x => `<button type="button" class="selopt" data-sid="${x.id}"><div><b>${esc(LANG === 'en' ? x.label_en : x.label)}</b>${x.same_zone ? `<div class="small muted">${t('Recommended for this area')}</div>` : ''}${x.chosen ? `<div class="small">✓ ${t('Already your choice')}</div>` : ''}</div></button>`).join('')}
        <button type="button" class="selopt" data-sid=""><div><b>${t('Just let them know I like it')}</b><div class="small muted">${t('Your project manager will see it and reply')}</div></div></button></div>
        <div class="foot"><button type="button" data-cx>${t('Cancel')}</button></div>`;
      document.body.appendChild(d); d.showModal();
      const cx = () => { d.close(); d.remove(); };
      $('[data-cx]', d).onclick = cx; d.addEventListener('cancel', e => { e.preventDefault(); cx(); });
      $$('[data-sid]', d).forEach(b => { b.onclick = async () => { b.disabled = true; try { await send(b.dataset.sid ? Number(b.dataset.sid) : null); cx(); } catch (e) { toast(e.message, true); b.disabled = false; } }; });
    } catch (e) { toast(e.message, true); }
  };
  dlg.showModal();
}
async function materialForm(m, after) {
  if (!MAT_ZONES) MAT_ZONES = (await api('GET', '/api/materials?q=%23none%23')).zones;
  m = m || {};
  const dlg = document.createElement('dialog');
  dlg.innerHTML = `<form method="dialog" novalidate><h2>${m.id ? t('Edit material') : t('New material')}</h2><div class="error"></div><div class="fields">
    <div class="field"><label>${t('Area')} *</label><select name="zone">${MAT_ZONES.map(z => `<option value="${z.key}" ${z.key === (m.zone || 'ceiling') ? 'selected' : ''}>${esc(L(z))}</option>`).join('')}</select></div>
    <div class="field"><label>${t('Material')} *</label><input name="name" value="${esc(m.name || '')}" placeholder="${t('E.g. Pine tongue & groove, Granite, Stain')}"></div>
    <div class="field"><label>${t('Color name')}</label><input name="color_name" value="${esc(m.color_name || '')}" placeholder="${t('E.g. Cedar, Absolute Black, Arctic White')}"></div>
    <div class="field"><label>${t('Color (swatch)')}</label><div class="row"><input type="color" name="color_hex" value="${esc(m.color_hex || '#8a6a4f')}"><label class="check small"><input type="checkbox" name="nohex" ${m.id && !m.color_hex ? 'checked' : ''}> ${t('No color')}</label></div></div>
    <div class="field"><label>${t('Brand')}</label><input name="brand" value="${esc(m.brand || '')}" placeholder="Sherwin-Williams, James Hardie…"></div>
    <div class="field"><label>${t('Type / line')}</label><input name="kind" value="${esc(m.kind || '')}"></div>
    <div class="field"><label>${t('Finish')}</label><input name="finish" value="${esc(m.finish || '')}" placeholder="${t('Matte, satin, leather, semi-transparent…')}"></div>
    <div class="field full"><label>${t('Close-up photo')}</label><input type="file" name="image" accept="image/*"><div class="hint">${t('A close-up photo of the sample or installed material, in good light.')}</div></div>
    <div class="field full"><label>${t('Notes')}</label><textarea name="notes">${esc(m.notes || '')}</textarea></div></div>
    <div class="foot">${m.id && ME.role === 'owner' ? `<button type="button" class="danger" data-del style="margin-right:auto">${t('Delete')}</button>` : ''}<button type="button" data-x>${t('Cancel')}</button><button class="primary" type="submit">${t('Save')}</button></div></form>`;
  document.body.appendChild(dlg);
  const close = () => { dlg.close(); dlg.remove(); };
  $('[data-x]', dlg).onclick = close; dlg.addEventListener('cancel', close);
  const del = $('[data-del]', dlg);
  if (del) del.onclick = async () => { if (!confirm(t('Are you sure?'))) return; try { await api('DELETE', `/api/materials/${m.id}`); close(); after(); } catch (e) { $('.error', dlg).textContent = e.message; } };
  $('form', dlg).onsubmit = async e => {
    e.preventDefault();
    const f = e.target, btn = $('button[type=submit]', dlg);
    try {
      btn.disabled = true;
      const body = { zone: f.zone.value, name: f.name.value.trim(), color_name: f.color_name.value.trim(), color_hex: f.nohex.checked ? '' : f.color_hex.value, brand: f.brand.value.trim(), kind: f.kind.value.trim(), finish: f.finish.value.trim(), notes: f.notes.value.trim() };
      if (!body.name) throw new Error(t('Missing: {x}', { x: t('Material') }));
      if (f.image.files[0]) body.image = await compressImage(f.image.files[0], 1400, 0.88);
      const r = m.id ? await api('PUT', `/api/materials/${m.id}`, body) : await api('POST', '/api/materials', body);
      close(); toast(t('Saved')); after(r);
    } catch (err) { $('.error', dlg).textContent = err.message; btn.disabled = false; }
  };
  dlg.showModal();
}
async function pickMaterial(jobId, after, d) {
  const r = await api('GET', '/api/materials'); MAT_ZONES = r.zones;
  const dlg = document.createElement('dialog'); dlg.className = 'wide';
  dlg.innerHTML = `<div class="row between"><h2 style="margin:0">${t('Add material to the spec sheet')}</h2><button class="sm" data-x>✕</button></div>
    <div class="row wrap"><input id="pq" type="search" placeholder="${t('Search…')}" style="flex:1"><button id="pnew" class="primary">${t('+ New material')}</button></div>
    <div class="matgrid pick">${r.materials.map(m => `<button class="mat" data-id="${m.id}" data-s="${esc([m.name, m.color_name, m.brand, m.kind, zoneName(m.zone)].join(' ').toLowerCase())}">${swatch(m)}<div class="mat-txt"><b>${esc(matTitle(m))}</b><div class="small muted">${esc(zoneName(m.zone))} · ${esc(matSub(m))}</div></div></button>`).join('')}</div>`;
  document.body.appendChild(dlg);
  const close = () => { dlg.close(); dlg.remove(); };
  const choose = async (mid, name) => {
    close();
    const g = d ? guessStage(d) : { task_id: '', trade: '' };
    const m = (r.materials || []).find(x => x.id === mid);
    const tr = guessTrade(m && m.kind, m && m.name, m && zoneName(m.zone)) || g.trade;
    const v = await formDialog({ title: t('Where was it used? · {x}', { x: name }), fields: [{ name: 'area', label: t('Area#area'), hint: t('E.g. Patio ceiling, Fascia, Island countertop') },
      ...(d ? [{ name: 'task_id', label: t('Stage'), type: 'select', value: g.task_id, options: [['', t('— general —')], ...(d.tasks || []).map(x => [x.id, taskTitle(x.title)])] }] : []),
      { name: 'trade', label: t('Trade'), type: 'select', value: tr, options: [['', '—'], ...TRADES()] },
      { name: 'note', label: t('Note (quantity, code, lot)') }],
      onSubmit: v => api('POST', `/api/jobs/${jobId}/materials`, { material_id: mid, ...v, task_id: v.task_id || null }) });
    if (v) after();
  };
  $('[data-x]', dlg).onclick = close; dlg.addEventListener('cancel', close);
  $('#pq', dlg).oninput = e => { const q = e.target.value.trim().toLowerCase(); $$('.mat', dlg).forEach(b => { b.hidden = q && !b.dataset.s.includes(q); }); };
  $$('.mat', dlg).forEach(b => { b.onclick = () => { const m = r.materials.find(x => x.id === Number(b.dataset.id)); choose(m.id, matTitle(m)); }; });
  $('#pnew', dlg).onclick = () => { close(); materialForm(null, nm => { if (nm && nm.id) choose(nm.id, matTitle(nm)); else after(); }); };
  dlg.showModal();
}
// Pestaña "Materiales" de la obra: ficha técnica por zona + qué fotos van a la galería.
async function tabMaterials(box, d, { id, reload }) {
  const [list, photos, zr] = await Promise.all([api('GET', `/api/jobs/${id}/materials`), api('GET', `/api/jobs/${id}/gallery`), MAT_ZONES ? null : api('GET', '/api/materials?q=%23none%23')]);
  if (zr) MAT_ZONES = zr.zones;
  const byZone = {};
  for (const x of list) (byZone[x.material.zone] ||= []).push(x);
  const nGal = photos.filter(p => p.gallery).length;
  box.innerHTML = `<div class="card"><div class="row between wrap"><h2 style="margin:0">🎨 ${t('Materials spec sheet')}</h2><button class="primary" id="addm">${t('+ Material')}</button></div>
      <p class="small muted">${t('The client sees this sheet in their portal: which material and color was used in each part.')}</p>
      ${list.length ? Object.entries(byZone).map(([z, xs]) => `<h3>${esc(zoneName(z))}</h3>${xs.map(x => `<div class="specrow" data-jm="${x.jm_id}">${swatch(x.material)}<div style="flex:1;min-width:0"><b>${esc(matTitle(x.material))}</b>
        <div class="small muted">${esc(matSub(x.material))}</div>${x.area || x.note ? `<div class="small">${[x.area && esc(x.area), x.note && esc(x.note)].filter(Boolean).join(' · ')}</div>` : ''}
        ${x.task_title || x.trade ? `<span class="ph-tags">${x.task_title ? `<span>${esc(taskTitle(x.task_title))}</span>` : ''}${x.trade ? `<span class="tr">${esc(tradeLabel(x.trade))}</span>` : ''}</span>` : ''}</div>
        <button class="sm" data-see>${t('View')}</button><button class="sm danger" data-rm>✕</button></div>`).join('')}`).join('')
      : `<p class="empty">${t('Add the ceiling, fascia, stain or paint, kitchen countertop…')}</p>`}</div>
    <div class="card"><h2>🖼️ ${t('Finished jobs gallery')}</h2>
      <p class="small muted">${t('When the job is marked Finished, the final photos go into the gallery automatically (and any uploaded later). They show in the materials catalog, without the client\'s name or address. Tap ★ to remove or add a photo.')}</p>
      <p class="small"><b>${t('{a} of {b} photos in the gallery', { a: nGal, b: photos.length })}</b></p>
      ${photos.length ? `<div class="photos gal">${photos.map(p => `<figure class="${p.gallery ? 'ing' : ''}"><img src="/files/${p.id}" data-view="${p.id}" alt="" loading="lazy">
        <button class="star ${p.gallery ? 'on' : ''}" data-g="${p.id}" title="${p.gallery ? t('Remove from gallery') : t('Add to gallery')}">★</button><figcaption>${esc(p.caption || '')} ${fdate(p.created_at.slice(0, 10))}</figcaption></figure>`).join('')}</div>`
      : `<p class="empty">${t('No photos yet.')}</p>`}</div>`;
  usedCard(box, id, { before: box.children[1] }).catch(e => console.error(e)); // v2.40
  $('#addm', box).onclick = () => pickMaterial(id, reload, d);
  $$('[data-jm]', box).forEach(el => {
    const x = list.find(y => y.jm_id === Number(el.dataset.jm));
    $('[data-see]', el).onclick = () => materialDetail(x.material.id, reload);
    $('[data-rm]', el).onclick = async () => { if (await confirmDialog(t('Remove {x} from the sheet?', { x: matTitle(x.material) }), t('Remove'))) { await act(() => api('DELETE', `/api/job-materials/${x.jm_id}`), t('Removed')); reload(); } };
  });
  $$('[data-view]', box).forEach(i => { i.onclick = () => viewPhoto(i.dataset.view); });
  $$('[data-g]', box).forEach(b => { b.onclick = async () => { const on = !b.classList.contains('on'); await act(() => api('PUT', `/api/files/${b.dataset.g}/gallery`, { gallery: on }), on ? t('In the gallery') : t('Removed from the gallery')); tabMaterials(box, d, { id, reload }); }; });
}
// Portal del cliente: materiales de su proyecto.
async function clientMaterialsCard(app, j) {
  const list = await api('GET', `/api/jobs/${j.id}/materials`).catch(() => []);
  const c = document.createElement('div'); c.className = 'card';
  const portal = $('.portal', app) || app;
  const before = [...portal.children].find(x => x.tagName === 'P') || null;
  portal.insertBefore(c, before);
  c.innerHTML = `<div class="row between wrap"><h2 style="margin:0">🎨 ${t('Your project\'s materials')}</h2><a class="btn sm" href="#/materiales">${t('See materials catalog')}</a></div>
    ${list.length ? `<div class="speclist">${list.map(x => `<button class="specrow" data-mid="${x.material.id}">${swatch(x.material)}<div style="flex:1;text-align:left"><div class="small muted">${esc(x.area || zoneName(x.material.zone))}</div><b>${esc(matTitle(x.material))}</b>
      <div class="small muted">${esc(matSub(x.material))}</div></div><span class="small">${t('View')} ›</span></button>`).join('')}</div>`
    : `<p class="small muted">${t('Your project\'s materials and colors will appear here. Meanwhile, you can browse our catalog with photos of finished jobs.')}</p>`}`;
  $$('[data-mid]', c).forEach(b => { b.onclick = () => materialDetail(Number(b.dataset.mid), () => {}); });
}
async function v2ClientCards(app, j) {
  await clientRatingCard(app, j).catch(e => console.error(e));
  await clientMaterialsCard(app, j).catch(e => console.error(e));
  await usedCard(app, j.id).catch(e => console.error(e)); // v2.40
}

// =====================================================================
// RECUPERAR ACCESO
// =====================================================================
let LAST_PW = '';
async function forgotDialog() {
  const v = await formDialog({ title: t('Recover access'), submit: t('Ask for help'),
    intro: t('Enter your name, username or phone. The owners get a notice and send you a temporary password by WhatsApp or text.'),
    fields: [{ name: 'ident', label: t('Name, username or phone'), required: true }],
    onSubmit: v => api('POST', '/api/recover', v) });
  if (v) await formDialog({ title: t('Done!'), submit: t('Got it'), fields: [], onSubmit: async () => {},
    intro: t('We notified the owners. As soon as they see it they\'ll send you your username and a temporary password. It lasts 24 hours; when you sign in you\'ll be asked to set a new one.') });
}
// Alguien que nunca ha tenido usuario: pide acceso y los dueños se lo crean.
async function newAccessDialog() {
  const v = await formDialog({ title: t('Request access to the app'), submit: t('Send request#mandar-pedido'),
    intro: t('Nobody creates their own user: a company owner creates it. Leave your details and we will send your username and a temporary password by text or WhatsApp.'),
    fields: [
      { name: 'name', label: t('Your full name'), required: true },
      { name: 'phone', label: t('Your phone'), type: 'tel', required: true },
      { name: 'kind', label: t('Who are you?'), type: 'select', value: 'cliente', options: [['cliente', t('Client (I have a project with you)')], ['trabajador', t('Worker or subcontractor')], ['oficina', t('I work in the office / project manager')], ['otro', t('Other')]] },
      { name: 'note', label: t('Anything else? (optional)'), hint: t('E.g. your project address or who told you to request access') },
    ], onSubmit: v => api('POST', '/api/access-new', v) });
  if (v) await formDialog({ title: t('Done!'), submit: t('Got it'), fields: [], onSubmit: async () => {},
    intro: t('We let the owners know. Once they approve it, you will get your username and a temporary password by text or WhatsApp. The first time you log in, the app will ask you to set your own password.') });
}
// Pantalla obligatoria al entrar con contraseña temporal.
function viewMustChange(app) {
  app.innerHTML = `<div class="login"><form class="card" id="mcf"><div class="row" style="justify-content:flex-end">${langButton()}</div>
    ${brandHtml('')}<h2>${t('Set your own password')}</h2>
    <p class="small muted">${t('You signed in with a temporary password. Choose a new one only you know (at least 10 characters).')}</p>
    <div class="error" id="mce"></div>
    ${LAST_PW ? '' : `<div class="field"><label for="mt">${t('Temporary password')}</label><input id="mt" type="password" autocomplete="current-password" required></div>`}
    <div class="field"><label for="m1">${t('New password')}</label><input id="m1" type="password" autocomplete="new-password" required></div>
    <div class="field"><label for="m2">${t('Repeat the new password')}</label><input id="m2" type="password" autocomplete="new-password" required></div>
    <button class="primary" style="width:100%;justify-content:center">${t('Save and continue')}</button>
    <p style="text-align:center;margin:.8rem 0 0"><a href="#" id="mco" class="small">${t('Log out')}</a></p></form></div>`;
  bindLang(app);
  $('#mco').onclick = e => { e.preventDefault(); logout(); };
  $('#mcf').onsubmit = async e => {
    e.preventDefault();
    const n1 = $('#m1').value, n2 = $('#m2').value;
    if (n1 !== n2) { $('#mce').textContent = t('The two passwords don\'t match'); return; }
    try {
      await api('POST', '/api/me/password', { current: LAST_PW || $('#mt').value, password: n1 });
      LAST_PW = ''; toast(t('Password saved')); location.hash = '#/'; boot();
    } catch (err) { $('#mce').textContent = err.message; }
  };
}
// Mostrar la contraseña temporal y mandarla por WhatsApp o mensaje, en el idioma de la persona.
async function showTempAccess(r) {
  const u = r.user, lang = u.lang || 'es';
  // v2.35.1: enlace que entra solo (ya lleva usuario y contraseña temporal). La persona no tiene que copiar nada a mano.
  // Va después del # para que nunca llegue al servidor ni a sus registros; al abrirlo, la app lo borra del historial.
  const link = `${location.origin}/#/entrar/${encodeURIComponent(u.username)}/${encodeURIComponent(r.temp)}`;
  const vars = { n: u.name.split(' ')[0], co: COMPANY.name, url: location.origin, u: u.username, p: r.temp, link };
  const msg = r.invite
    ? tl(lang, 'Hi {n}, you now have access to the {co} app. Tap this link to sign in (it already has your username and password): {link} — If it does not open, go to {url} with username {u} and temporary password {p} (valid for 7 days). The first time you sign in, it will ask you to set your own password.', vars)
    : tl(lang, 'Hi {n}, here is your new access to the {co} app. Tap this link to sign in (it already has your username and password): {link} — If it does not open, go to {url} with username {u} and temporary password {p} (valid for 24 hours). When you sign in, it will ask you to set a new one.', vars);
  if (BOSS() && !SMSST) await loadSmsStatus();
  const canSms = u.phone && SMSST && SMSST.enabled;
  const cp = (k, label) => `<button type="button" class="sm" data-cp="${k}" title="${esc(t('Copy'))}">📋 ${label}</button>`;
  await formDialog({ title: r.invite ? t('Send {x} their access', { x: u.name }) : t('Temporary access for {x}', { x: u.name }), submit: t('Done'), fields: [], onSubmit: async () => {},
    intro: `<div class="tempbox"><div><span class="muted small">${t('Username')}</span><b>${esc(u.username)}</b>${cp('u', t('Copy'))}</div><div><span class="muted small">${t('Temporary password')}</span><b class="mono">${esc(r.temp)}</b>${cp('p', t('Copy'))}</div></div>
      <div class="accesslink"><span class="small muted">🔗 ${t('Sign-in link (includes username and password)')}</span><code>${esc(link)}</code>${cp('l', t('Copy link'))}</div>
      <p class="small muted">${r.invite ? t('Valid 7 days. The first time they log in, the app asks them to set their own password; you will never know it. If it expires, give them another from Team and access → ✎ → Temporary password.') : t('Valid 24 hours. When they sign in, the app will ask them to set their own password. Their open sessions were closed.')}</p>
      <div class="card small accmsg" style="white-space:pre-wrap">${esc(msg)}</div>
      <p class="row wrap">${canSms ? `<button type="button" class="btn primary" id="sendacc" data-uid="${u.id}">💬 ${t('Send by text from the app')}</button>` : ''}${u.phone ? `<a class="btn${canSms ? '' : ' primary'}" target="_blank" rel="noopener" href="${waLink(u.phone, msg)}">WhatsApp</a><a class="btn" href="sms:${esc(u.phone.replace(/[^\d+]/g, ''))}?&body=${encodeURIComponent(msg)}">SMS</a>` : `<span class="small">${t('This person has no phone saved: send the message by WhatsApp or share it.')}</span>`}
      ${navigator.share ? `<button type="button" class="btn" data-share>📤 ${t('Share')}</button>` : ''}<button type="button" class="btn" id="cpy">📋 ${t('Copy message')}</button></p>`,
    onOpen: d => {
      const val = { u: u.username, p: r.temp, l: link };
      $$('[data-cp]', d).forEach(b => { b.onclick = () => copyText(val[b.dataset.cp]).then(ok => toast(ok ? t('Copied') : t('Could not copy'), !ok)); });
      const sh = $('[data-share]', d); if (sh) sh.onclick = () => navigator.share({ text: msg }).catch(() => {});
    } });
}
// Copiar al portapapeles (con plan B para teléfonos viejos).
async function copyText(txt) {
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(txt); return true; } } catch { /* plan B */ }
  try { const ta = document.createElement('textarea'); ta.value = txt; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; } catch { return false; }
}
document.addEventListener('click', async e => {
  const b = e.target && e.target.closest && e.target.closest('#sendacc'); if (!b) return;
  const box = b.closest('dialog').querySelector('.accmsg') || b.closest('dialog').querySelector('.card.small'); b.disabled = true;
  try { await api('POST', '/api/sms/send', { user_id: Number(b.dataset.uid), body: box.textContent, translate: false }); b.textContent = '✅ ' + t('Sent'); toast(t('Sent')); }
  catch (err) { b.disabled = false; toast(err.message, true); }
});
document.addEventListener('click', e => { if (e.target && e.target.id === 'cpy') { const box = e.target.closest('dialog').querySelector('.accmsg') || e.target.closest('dialog').querySelector('.card.small'); copyText(box.textContent).then(ok => toast(ok ? t('Copied') : t('Could not copy'), !ok)); } });
async function accessRequestsCard(box, after) {
  if (!ME || ME.role !== 'owner') { box.remove(); return; }
  const list = await api('GET', '/api/access-requests');
  if (!list.length) { box.remove(); return; }
  const users = list.some(r => !r.user) ? await api('GET', '/api/users') : [];
  box.className = 'card notices';
  const KIND = { cliente: t('Client'), trabajador: t('Worker or sub'), oficina: t('Office / PM'), otro: t('Other') };
  box.innerHTML = `<h2>🔑 ${t('Access requests')}</h2>${list.map(r => r.kind && !r.user ? `<div class="accreq" data-id="${r.id}" data-new><div style="flex:1;min-width:0">
      <b>${esc(r.ident)}</b> <span class="badge b-en_progreso">${t('New#nuevo')}</span> <span class="small muted">· ${esc(KIND[r.kind] || r.kind)} · ${esc(r.phone)}</span>
      ${r.note ? `<div class="small">“${esc(r.note)}”</div>` : ''}<div class="small muted">${t('Has never had a user')} · ${esc(fdate(r.created_at.slice(0, 10)))}</div></div>
      <button class="primary sm" data-create>${t('Create user')}</button><button class="sm" data-no>${t('Dismiss')}</button></div>`
    : `<div class="accreq" data-id="${r.id}"><div style="flex:1;min-width:0">
      ${r.user ? `<b>${esc(r.user.name)}</b> <span class="small muted">· ${t('username')} <b>${esc(r.user.username)}</b> · ${esc(ROLE()[r.user.role] || r.user.role)}</span>`
        : `<b>“${esc(r.ident)}”</b> <span class="small muted">· ${t('We don\'t know who it is: choose the person')}</span> <select data-u><option value="">—</option>${users.filter(u => u.active).map(u => `<option value="${u.id}">${esc(u.name)} (${esc(u.username)})</option>`).join('')}</select>`}
      <div class="small muted">${t('Wrote: “{x}”', { x: esc(r.ident) })} · ${esc(fdate(r.created_at.slice(0, 10)))}</div></div>
      <button class="primary sm" data-give>${t('Give temporary password')}</button><button class="sm" data-no>${t('Dismiss')}</button></div>`).join('')}
    <p class="small muted">${t('If you don\'t recognize the request, dismiss it. The sign-in screen never reveals whether a user exists.')}</p>`;
  $$('[data-id]', box).forEach(el => {
    const id = el.dataset.id;
    if (el.hasAttribute('data-new')) {
      const r = list.find(x => String(x.id) === id);
      $('[data-create]', el).onclick = async () => {
        const first = r.ident.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, '').split(/\s+/);
        const made = await newUserDialog({ request_id: r.id, name: r.ident, phone: r.phone, username: first.length > 1 ? first[0] + '.' + first[first.length - 1][0] : first[0],
          role: { cliente: 'client', trabajador: 'worker', oficina: 'pm' }[r.kind] || 'worker', lang: r.kind === 'cliente' ? 'en' : 'es',
          intro: `<p class="small muted">${t('Make sure they are who they say before giving access. For a client, then open their project to them: in the job, "Client access" card.')}</p>` });
        if (made) after();
      };
      $('[data-no]', el).onclick = async () => { await act(() => api('POST', `/api/access-requests/${id}/dismiss`), t('Discarded')); after(); };
      return;
    }
    $('[data-give]', el).onclick = async () => {
      const sel = $('[data-u]', el);
      if (sel && !sel.value) { toast(t('Choose which person gets the access'), true); return; }
      try { const r = await api('POST', `/api/access-requests/${id}/temp`, sel ? { user_id: Number(sel.value) } : {}); await showTempAccess(r); after(); } catch (err) { toast(err.message, true); }
    };
    $('[data-no]', el).onclick = async () => { await act(() => api('POST', `/api/access-requests/${id}/dismiss`), t('Discarded')); after(); };
  });
}

// =====================================================================
// EMPRESAS (Elevated Exteriors / JKL Homes): cada una con su propia información
// =====================================================================
let COMPANY = { key: 'ee', name: 'Elevated Exteriors', logo: true };
let COMPANIES = [];
function brandHtml(cls) {
  return COMPANY.logo ? `<img class="${cls}" src="/brand/ee-logo.png" alt="${esc(COMPANY.name)}">` : `<div class="wordmark ${cls ? 'wm-' + cls : ''}">${esc(COMPANY.name)}</div>`;
}
function companySwitcher(compact) {
  if (!ME || COMPANIES.length < 2) return '';
  const usable = COMPANIES.filter(c => c.signed_in || (ME.role === 'owner' && c.empty));
  if (usable.length < 2) return '';
  return `<button class="cosw ${compact ? 'sm' : ''}" data-cosw title="${t('Switch company')}">🏢 ${compact ? '' : esc(COMPANY.name) + ' '}▾</button>`;
}
async function companySheet() {
  const d = document.createElement('dialog'); d.className = 'sheet cosheet';
  d.innerHTML = `<div class="grab"></div><h2>${t('Company')}</h2><p class="small muted">${t('Each company has its own information: jobs, clients, subs, money and reports never mix.')}</p>
    <div class="sheet-list">${COMPANIES.map(c => `<button data-k="${c.key}" ${c.current ? 'class="on"' : ''}><b>${esc(c.name)}</b>
      <span class="small muted">${c.current ? '✓ ' + t('You are here') : c.signed_in ? t('Sign in') : c.empty && ME.role === 'owner' ? t('Activate: copy the owners') : t('Will ask for username and password')}</span></button>`).join('')}</div>
    <button data-x>${t('Close')}</button>`;
  document.body.appendChild(d);
  const close = () => { d.close(); d.remove(); };
  $('[data-x]', d).onclick = close; d.addEventListener('cancel', close); d.addEventListener('click', e => { if (e.target === d) close(); });
  $$('[data-k]', d).forEach(b => { b.onclick = async () => {
    const c = COMPANIES.find(x => x.key === b.dataset.k);
    if (c.current) return close();
    try {
      if (c.empty && ME.role === 'owner') {
        if (!(await confirmDialog(t('{x} will be activated with the same owners (same username and password). It starts empty: no jobs, clients or subs from the other company.', { x: c.name }), t('Enable')))) return;
        await api('POST', `/api/companies/${c.key}/activate`);
      } else await api('POST', '/api/companies/switch', { key: c.key });
      location.hash = '#/'; location.reload();
    } catch (err) { toast(err.message, true); }
  }; });
  d.showModal();
}

// =====================================================================
// PARTIDAS, MARGEN Y REPARTO DE GANANCIA
// =====================================================================
let FIN_ALERT = 35;
const pctTxt = v => v == null ? '—' : v + '%';
async function tabLines(box, d, { id, reload }) {
  const r = await api('GET', `/api/jobs/${id}/lines`);
  FIN_ALERT = r.alert_pct;
  const low = l => l.sold_total_cents > 0 && (l.margin_cents < 0 || (l.margin_pct ?? 100) < r.alert_pct);
  const U = r.unassigned;
  box.innerHTML = `<div class="card"><div class="row between wrap"><div><h2 style="margin:0">🧾 ${t('Line items: what was sold')}</h2>
      <div class="small muted">${t('Cost = spent on the item + still owed to its subs. Margin in red if below {x}%.', { x: r.alert_pct })}</div></div>
      <button class="primary" id="addl">${t('+ Line item')}</button></div>
    ${r.lines.length ? `<div class="table-wrap"><table class="lines"><thead><tr><th>${t('Code')}</th><th>${t('Line item')}</th><th>${t('Crew')}</th><th class="num">${t('Sold')}</th><th class="num">${t('Spent')}</th><th class="num">${t('Owed to subs#falta-a-subs')}</th><th class="num">${t('Cost')}</th><th class="num">${t('Margin')}</th><th class="num">%</th><th></th></tr></thead><tbody>
      ${r.lines.map(l => `<tr class="${low(l) ? 'lowrow' : ''}" data-l="${l.id}"><td><b>${esc(l.code)}</b></td><td>${esc(l.trade)}${l.pass_through ? ` <span class="badge b-pendiente" title="${t('The client is billed the actual cost')}">${t('pass-through')}</span>` : ''}
          ${l.description ? `<div class="small muted ldesc">${esc(l.description.slice(0, 160))}${l.description.length > 160 ? '…' : ''}</div>` : ''}${l.subs.length ? `<div class="small">👷 ${l.subs.map(s => esc(s.name)).join(', ')}</div>` : ''}</td>
        <td class="small">${esc(l.crew || '')}</td><td class="num">${fmt0(l.sold_total_cents)}${l.change_orders_cents ? `<div class="small muted">+${fmt0(l.change_orders_cents)} CO</div>` : ''}</td>
        <td class="num">${fmt0(l.spent_cents)}</td><td class="num">${l.committed_cents ? fmt0(l.committed_cents) : '—'}</td><td class="num"><b>${fmt0(l.cost_cents)}</b></td>
        <td class="num ${l.margin_cents < 0 ? 'neg' : ''}"><b>${fmt0(l.margin_cents)}</b></td><td class="num ${low(l) ? 'neg' : ''}">${pctTxt(l.margin_pct)}${l.sold_total_cents && !l.cost_cents ? `<div class="small muted">${t('no costs yet')}</div>` : ''}</td>
        <td><button class="sm" data-ed>✎</button></td></tr>`).join('')}
      <tr class="total"><td></td><td><b>${t('Line items total')}</b></td><td></td><td class="num"><b>${fmt0(r.totals.sold_cents)}</b></td><td></td><td></td><td class="num"><b>${fmt0(r.totals.cost_cents)}</b></td><td class="num"><b>${fmt0(r.totals.margin_cents)}</b></td><td class="num"><b>${pctTxt(r.totals.margin_pct)}</b></td><td></td></tr>
      </tbody></table></div>` : `<p class="empty">${t('Add what was sold: patio cover, attachment, electrical, kitchen… or import it from your Excel book (Jobs → Import).')}</p>`}
    ${r.lines.length && r.totals.diff_cents ? `<p class="small ${Math.abs(r.totals.diff_cents) > 100 ? 'neg' : ''}">⚠️ ${t('The contract is {a} and line items add up to {b}: a difference of {c}.', { a: fmt0(r.totals.contract_cents), b: fmt0(r.totals.sold_cents), c: fmt0(r.totals.diff_cents) })}</p>` : ''}
    <p class="small muted">${t('Job cost and margin include items without a line item.')}</p></div>
  ${U.expenses.length || U.subs.length ? `<div class="card notices"><h2>📌 ${t('No line item')} · ${fmt0(U.cost_cents)}</h2><p class="small muted">${t('Assign each expense or sub to its line item to see the real margin of everything sold.')}</p>
    ${U.subs.map(s => `<div class="assign" data-sub="${s.id}"><div style="flex:1"><b>👷 ${esc(s.name)}</b> <span class="small muted">${esc(s.trade || '')} · ${t('agreed')} ${fmt0(s.agreed_cents)}</span></div>${lineSelect(r.lines)}</div>`).join('')}
    ${U.expenses.slice(0, 60).map(e => `<div class="assign" data-exp="${e.id}"><div style="flex:1"><b>${fmt0(e.amount_cents)}</b> <span class="small">${esc(e.description)}</span> <span class="small muted">${esc(e.vendor || '')} · ${fdate(e.date)}</span></div>${lineSelect(r.lines)}</div>`).join('')}
    ${U.expenses.length > 60 ? `<p class="small muted">${t('And {n} more…', { n: U.expenses.length - 60 })}</p>` : ''}</div>` : ''}`;
  $('#addl', box).onclick = () => lineDialog(id, null, reload);
  $$('[data-l]', box).forEach(tr => { $('[data-ed]', tr).onclick = () => lineDialog(id, r.lines.find(l => l.id === Number(tr.dataset.l)), reload); });
  $$('[data-sub] select, [data-exp] select', box).forEach(sel => { sel.onchange = async () => {
    const row = sel.closest('.assign'); if (!sel.value) return;
    const url = row.dataset.sub ? `/api/subs/${row.dataset.sub}/line` : `/api/expenses/${row.dataset.exp}/line`;
    await act(() => api('PUT', url, { line_id: Number(sel.value) }), t('Assigned')); tabLines(box, d, { id, reload });
  }; });
}
const lineSelect = lines => `<select aria-label="${t('Line item')}"><option value="">${t('Choose line item…')}</option>${lines.map(l => `<option value="${l.id}">${esc(l.code)} · ${esc(l.trade)}</option>`).join('')}</select>`;
async function lineDialog(jobId, l, after) {
  l = l || {};
  // v2.38.3: escoger aquí los subs de esta partida (marcar = queda en esta partida; desmarcar = se queda sin partida).
  const [jd, jl] = await Promise.all([api('GET', `/api/jobs/${jobId}`).catch(() => null), api('GET', `/api/jobs/${jobId}/lines`).catch(() => null)]);
  const subs = (jd && jd.subs) || [], codeOf = id => ((jl && jl.lines || []).find(x => x.id === id) || {}).code;
  const subField = subs.length ? [{ name: 'subs_on', label: t('Subs on this line item'), type: 'checks', value: subs.filter(s => l.id && s.line_id === l.id).map(s => String(s.id)),
    options: subs.map(s => [String(s.id), s.name + (s.trade ? ` · ${s.trade}` : '') + (s.line_id && s.line_id !== l.id && codeOf(s.line_id) ? t(' · now in {x}', { x: codeOf(s.line_id) }) : '')]),
    hint: t('Check the subs who do this trade. If a sub was on another line item, it moves to this one.') }] : [];
  const v = await formDialog({ title: l.id ? t('Edit line item {x}', { x: l.code }) : t('New line item'), submit: t('Save'), fields: [
    { name: 'trade', label: t('Line item (what was sold)'), required: true, value: l.trade, hint: t('E.g. PATIO COVER, ATTACHMENT, ELECTRICAL, OUTDOOR KITCHEN') },
    { name: 'code', label: t('Code'), value: l.code, hint: t('Leave empty to set automatically (e.g. PATIO-01)') },
    { name: 'crew', label: t('Crew (who builds it)'), value: l.crew },
    { name: 'sold_cents', label: t('Sold ($)'), type: 'money', value: centsToInput(l.sold_cents || 0) },
    { name: 'est_cost_cents', label: t('Estimated cost ($, optional)'), type: 'money', value: centsToInput(l.est_cost_cents || 0) },
    { name: 'status', label: t('Status'), type: 'select', value: l.status || 'pendiente', options: [['pendiente', t('Not started')], ['activo', t('In progress#en-proceso')], ['terminado', t('Completed#terminado')]] },
    { name: 'pass_through', label: t('Pass-through: the client is billed the actual cost (e.g. sprinklers)'), type: 'check', value: !!l.pass_through },
    { name: 'description', label: t('Description'), type: 'textarea', value: l.description },
    ...subField,
  ], extraButton: l.id ? { label: t('Delete'), danger: true, onClick: () => api('DELETE', `/api/lines/${l.id}`) } : null,
  onSubmit: async ({ subs_on, ...v }) => {
    const r = l.id ? await api('PUT', `/api/lines/${l.id}`, v) : await api('POST', `/api/jobs/${jobId}/lines`, v);
    const lid = l.id || (r && r.id); if (!lid || !subs_on) return r;
    const on = new Set(subs_on.map(Number));
    for (const s of subs) {
      if (on.has(s.id) && s.line_id !== lid) await api('PUT', `/api/subs/${s.id}/line`, { line_id: lid });
      else if (!on.has(s.id) && s.line_id === lid) await api('PUT', `/api/subs/${s.id}/line`, { line_id: null });
    }
    return r;
  } });
  if (v) after();
}
// Reparto de ganancia de la obra (solo dueños).
async function splitStrip(box, jobId) {
  if (!box) return;
  const s = await api('GET', `/api/jobs/${jobId}/split`);
  box.className = 'card split';
  box.innerHTML = `<div class="row between wrap"><div class="small"><b>🤝 ${t('Profit split#reparto-de-ganancia')}</b> · ${s.basis === 'real' ? t('actual profit') : t('projected profit')} ${fmt0(s.base_cents)}${s.custom ? ` · <span class="badge b-pendiente">${t('custom for this job')}</span>` : ''}</div>
    <button class="sm" id="spe">${t('Change for this job')}</button></div>
    <div class="row wrap split-shares">${s.shares.map(x => `<div><span class="small muted">${esc(x.name)} · ${x.pct}%</span><b class="${x.cents < 0 ? 'neg' : ''}">${fmt0(x.cents)}</b></div>`).join('')}</div>`;
  $('#spe', box).onclick = () => splitDialog(s.split, s.custom, v => api('PUT', `/api/jobs/${jobId}/split`, { split: v }), () => splitStrip(box, jobId), true);
}
async function splitDialog(split, custom, save, after, perJob) {
  const rows = split.map(x => ({ ...x }));
  const dlg = document.createElement('dialog');
  const draw = () => {
    const sum = Math.round(rows.reduce((a, x) => a + (Number(x.pct) || 0), 0) * 100) / 100;
    dlg.innerHTML = `<form method="dialog" novalidate><h2>${perJob ? t('Split for this job') : t('Standard profit split')}</h2><div class="error"></div>
      <p class="small muted">${perJob ? t('Only for this job. To go back to the standard split, use “Use standard”.') : t('Used on every job without a custom split. If you hire a PM with a percentage, add them here.')}</p>
      ${rows.map((x, i) => `<div class="row splitrow" data-i="${i}"><input data-k="name" value="${esc(x.name)}" placeholder="${t('Name')}"><input data-k="pct" type="number" step="0.5" min="0" max="100" value="${x.pct}" style="width:6rem"><span>%</span><button type="button" class="sm danger" data-rm>✕</button></div>`).join('')}
      <button type="button" class="sm" id="adds">${t('+ Person')}</button>
      <p class="${sum === 100 ? 'pos' : 'neg'}"><b>${t('Total')}: ${sum}%</b>${sum === 100 ? '' : ' · ' + t('must add up to 100%')}</p>
      <div class="foot">${perJob && custom ? `<button type="button" id="norm" style="margin-right:auto">${t('Use standard')}</button>` : ''}<button type="button" data-x>${t('Cancel')}</button><button class="primary" type="submit">${t('Save')}</button></div></form>`;
    const read = () => $$('.splitrow', dlg).forEach(el => { const x = rows[Number(el.dataset.i)]; x.name = $('[data-k=name]', el).value; x.pct = Number($('[data-k=pct]', el).value); });
    $$('.splitrow input', dlg).forEach(inp => { inp.onchange = () => { read(); draw(); }; });
    $$('[data-rm]', dlg).forEach(b => { b.onclick = () => { read(); rows.splice(Number(b.closest('.splitrow').dataset.i), 1); draw(); }; });
    $('#adds', dlg).onclick = () => { read(); rows.push({ name: '', pct: 0 }); draw(); };
    $('[data-x]', dlg).onclick = close;
    if ($('#norm', dlg)) $('#norm', dlg).onclick = async () => { await save(null); close(); after(); };
    $('form', dlg).onsubmit = async e => { e.preventDefault(); read(); try { await save(rows); close(); toast(t('Saved')); after(); } catch (err) { $('.error', dlg).textContent = err.message; } };
  };
  const close = () => { dlg.close(); dlg.remove(); };
  dlg.addEventListener('cancel', close);
  document.body.appendChild(dlg); draw(); dlg.showModal();
}
// Inicio del dueño: obras con margen bajo, partidas en negativo y márgenes sospechosos (faltan costos).
async function marginAlertsCard(box) {
  const r = await api('GET', '/api/margin-alerts').catch(() => null);
  if (!r || !r.jobs.length) { box.remove(); return; }
  FIN_ALERT = r.alert_pct;
  box.className = 'card notices';
  box.innerHTML = `<h2>📉 ${t('Margin: review')}</h2>${r.jobs.slice(0, 12).map(j => `<div class="malert"><a href="#/obra/${j.id}/partidas"><b>${esc(j.client_name)}</b></a> <span class="badge b-${j.status}">${statusLabel(j.status)}</span>
      <span class="${j.low ? 'neg' : ''}"><b>${pctTxt(j.margin_pct)}</b></span>
      <div class="small">${[j.low && t('Low margin (below {x}%)', { x: r.alert_pct }), j.suspicious && t('Margin too high: costs are probably missing'),
        j.negative_lines.length && t('Negative line items: {x}', { x: j.negative_lines.map(l => `${l.code} ${fmt0(l.margin_cents)}${l.pass_through ? ' (' + t('pass-through: bill the client') + ')' : ''}`).join(', ') })].filter(Boolean).join(' · ')}</div></div>`).join('')}`;
}
// Reportes: margen por oficio, reparto de ganancias y configuración.
async function financeReports(app, year) {
  if (ME.role !== 'owner') return;
  const [tr, sp, fs] = await Promise.all([api('GET', `/api/reports/trades?year=${year}`), api('GET', `/api/reports/split?year=${year}`), api('GET', '/api/settings/finance')]);
  const c = document.createElement('div'); app.appendChild(c);
  const maxS = Math.max(1, ...tr.rows.map(r => r.sold_cents));
  c.innerHTML = `<div class="card"><h2>🔨 ${t('Margin by trade')}</h2><p class="small muted">${t('All line items of active and completed jobs this year. In red, trades with margin below {x}%.', { x: tr.alert_pct })}</p>
      ${tr.rows.length ? `<div class="table-wrap"><table><thead><tr><th>${t('Trade#oficio')}</th><th class="num">${t('Jobs')}</th><th class="num">${t('Sold')}</th><th class="num">${t('Cost')}</th><th class="num">${t('Margin')}</th><th class="num">%</th></tr></thead><tbody>
      ${tr.rows.map(r => `<tr class="${r.flag === 'bajo' ? 'lowrow' : ''}"><td><b>${esc(r.trade)}</b><div class="bar" style="margin-top:.3rem"><span style="width:${r.sold_cents * 100 / maxS}%"></span></div></td><td class="num">${r.jobs}</td><td class="num">${fmt0(r.sold_cents)}</td><td class="num">${fmt0(r.cost_cents)}</td><td class="num ${r.margin_cents < 0 ? 'neg' : ''}">${fmt0(r.margin_cents)}</td><td class="num ${r.flag === 'bajo' ? 'neg' : ''}"><b>${pctTxt(r.margin_pct)}</b></td></tr>`).join('')}</tbody></table></div>`
      : `<p class="empty">${t('No line items yet. Add them on each job or import your Excel books.')}</p>`}</div>
    <div class="card"><div class="row between wrap"><h2 style="margin:0">🤝 ${t('Profit split {y}', { y: year })}</h2><button class="sm" id="cfgs">${t('Standard split and margin alert')}</button></div>
      <p class="small muted">${t('Standard: {x}. Margin alert: {p}%. Completed jobs: actual profit; active jobs: projected.', { x: fs.profit_split.map(x => `${esc(x.name)} ${x.pct}%`).join(' · '), p: fs.margin_alert_pct })}</p>
      <div class="money-strip">${sp.totals.map(x => `<div><span>${esc(x.name)}</span><b>${fmt0(x.real_cents)}</b><span class="small">${x.projected_cents ? t('+ {m} projected', { m: fmt0(x.projected_cents) }) : ''}</span></div>`).join('') || `<div><span>—</span><b>—</b></div>`}</div>
      ${sp.rows.length ? `<details style="margin-top:.6rem"><summary class="small">${t('See by job ({n})', { n: sp.rows.length })}</summary><div class="table-wrap"><table><thead><tr><th>${t('Job')}</th><th class="num">${t('Contract')}</th><th class="num">${t('Profit')}</th><th class="num">%</th>${(sp.rows[0].shares || []).map(x => `<th class="num">${esc(x.name)}</th>`).join('')}</tr></thead><tbody>
        ${sp.rows.map(r => `<tr><td><a href="#/obra/${r.id}">${esc(r.client_name)}</a> <span class="small muted">${r.basis === 'real' ? t('actual') : t('projected')}${r.custom ? ' · ' + t('custom') : ''}</span></td><td class="num">${fmt0(r.contract_cents)}</td><td class="num ${r.profit_cents < 0 ? 'neg' : ''}">${fmt0(r.profit_cents)}</td><td class="num">${pctTxt(r.margin_pct)}</td>${r.shares.map(x => `<td class="num">${fmt0(x.cents)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>` : ''}</div>`;
  $('#cfgs', c).onclick = async () => {
    const v = await formDialog({ title: t('Margin alert'), fields: [{ name: 'margin_alert_pct', label: t('Alert when margin falls below (%)'), type: 'number', value: String(fs.margin_alert_pct), required: true }],
      onSubmit: v => api('PUT', '/api/settings/finance', { margin_alert_pct: Number(v.margin_alert_pct) }) });
    if (v !== null) splitDialog(fs.profit_split, false, rows => api('PUT', '/api/settings/finance', { profit_split: rows }), () => { c.remove(); financeReports(app, year); });
  };
}

// =====================================================================
// IMPORTAR LIBROS DE EXCEL (uno por obra)
// =====================================================================
async function importDialog(after) {
  const dlg = document.createElement('dialog'); dlg.className = 'wide';
  dlg.innerHTML = `<div class="row between"><h2 style="margin:0">📥 ${t('Import jobs from Excel')}</h2><button class="sm" data-x>✕</button></div>
    <p class="small muted">${t('Use each job\'s book (PROJECT_INFO, TRADES/SCOPE, MATERIALS, SUBCONTRACTORS…). In Google Sheets: File → Download → Microsoft Excel (.xlsx). You can pick several at once. You\'ll see a summary first; nothing is saved until you tap Import.')}</p>
    <div class="row wrap"><button class="primary" id="xdrive" hidden>📁 ${t('Choose from Google Drive')}</button>
      <label class="btn">💻 ${t('Upload from my computer')}<input type="file" id="xf" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" multiple hidden></label></div>
    <p class="small muted" id="xdoff" hidden>${t('To pick the workbooks straight from Google Drive, an owner connects Drive in My account → Google Drive.')}</p>
    <div id="xdb"></div><div id="xp"></div>`;
  document.body.appendChild(dlg);
  const close = () => { dlg.close(); dlg.remove(); };
  const done = () => { close(); if (location.hash === '#/obras') after(); };
  $('[data-x]', dlg).onclick = done; dlg.addEventListener('cancel', done);
  dlg.addEventListener('click', e => { if (e.target.closest && e.target.closest('.ximp a')) close(); });
  api('GET', '/api/import/drive/status').then(st => { if (st.enabled) $('#xdrive', dlg).hidden = false; else $('#xdoff', dlg).hidden = false; }).catch(() => {});
  $('#xdrive', dlg).onclick = () => driveBrowser($('#xdb', dlg), $('#xp', dlg), '');
  $('#xf', dlg).onchange = async e => {
    const box = $('#xp', dlg); box.innerHTML = '';
    for (const f of e.target.files) {
      const c = document.createElement('div'); c.className = 'card ximp'; box.appendChild(c);
      c.innerHTML = `<b>${esc(f.name)}</b> <span class="small muted">${t('Reading…')}</span>`;
      try {
        const file = await readAnyFile(f);
        const p = await api('POST', '/api/import/xlsx/preview', { file, name: f.name });
        drawPreview(c, f.name, file, p);
      } catch (err) { c.innerHTML = `<b>${esc(f.name)}</b><div class="neg">${esc(err.message)}</div>`; }
    }
  };
  dlg.showModal();
}
// Explorador de Google Drive dentro de "Importar": carpetas, buscar, elegir varios libros.
async function driveBrowser(box, out, folder, q) {
  box.innerHTML = `<div class="card small muted">${t('Reading Google Drive…')}</div>`;
  let r;
  try { r = await api('GET', `/api/import/drive/files?${new URLSearchParams({ folder: folder || '', q: q || '' })}`); }
  catch (err) { box.innerHTML = `<div class="card neg small">${esc(err.message)}</div>`; return; }
  const up = r.folder && r.folder.id !== r.root && r.folder.parent ? r.folder.parent : (r.folder && r.folder.id !== r.root && r.root ? r.root : null);
  box.innerHTML = `<div class="card drive"><div class="row between wrap"><b>📁 ${esc(q ? t('Results for “{x}”', { x: q }) : (r.folder && r.folder.name) || t('Shared with the app'))}</b>
      <form class="row" id="dq"><input id="dqi" placeholder="${t('Search by name…')}" value="${esc(q || '')}" style="max-width:220px"><button class="sm">${t('Search')}</button></form></div>
    ${up || q ? `<a href="#" class="small" data-up="${esc(up || '')}">← ${t('Back')}</a>` : ''}
    <div class="drive-list">${r.files.length ? r.files.map(x => x.kind === 'folder'
      ? `<a href="#" class="drive-row" data-folder="${esc(x.id)}">📁 <span>${esc(x.name)}</span></a>`
      : `<label class="drive-row check"><input type="checkbox" data-file="${esc(x.id)}" data-name="${esc(x.name)}" ${x.imported ? 'disabled' : ''}> ${x.kind === 'sheet' ? '🟩' : '📗'} <span>${esc(x.name)}</span>
         <span class="small muted">${x.imported ? '✓ ' + t('already imported') : esc(fdate(String(x.modified || '').slice(0, 10)))}</span></label>`).join('')
      : `<p class="empty small">${t('No workbooks here. Check that the folder is shared with the app\'s account.')}</p>`}</div>
    <button class="primary" id="dgo" disabled>${t('Review selected')}</button></div>`;
  $$('[data-folder]', box).forEach(a => { a.onclick = e => { e.preventDefault(); driveBrowser(box, out, a.dataset.folder); }; });
  $$('[data-up]', box).forEach(a => { a.onclick = e => { e.preventDefault(); driveBrowser(box, out, a.dataset.up); }; });
  $('#dq', box).onsubmit = e => { e.preventDefault(); driveBrowser(box, out, folder, $('#dqi', box).value.trim()); };
  const sel = () => $$('[data-file]', box).filter(x => x.checked);
  $$('[data-file]', box).forEach(x => { x.onchange = () => { $('#dgo', box).disabled = !sel().length; }; });
  $('#dgo', box).onclick = async () => {
    for (const x of sel()) {
      const c = document.createElement('div'); c.className = 'card ximp'; out.appendChild(c);
      c.innerHTML = `<b>${esc(x.dataset.name)}</b> <span class="small muted">${t('Reading…')}</span>`;
      try {
        const d = await api('GET', `/api/import/drive/file/${encodeURIComponent(x.dataset.file)}`);
        const p = await api('POST', '/api/import/xlsx/preview', { file: d.file, name: d.name, drive_id: d.id });
        drawPreview(c, d.name, d.file, p, d.id);
      } catch (err) { c.innerHTML = `<b>${esc(x.dataset.name)}</b><div class="neg">${esc(err.message)}</div>`; }
      x.checked = false; x.disabled = true;
    }
    $('#dgo', box).disabled = true;
    out.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
}
async function driveSettingsCard(app) {
  const st = await api('GET', '/api/import/drive/status').catch(() => ({ enabled: false }));
  const c = document.createElement('div'); c.className = 'card';
  c.innerHTML = `<h2>📁 ${t('Google Drive')}</h2><p>${st.enabled ? `<span class="badge b-hecho">${t('Connected')}</span>` : `<span class="badge b-pendiente">${t('Not connected')}</span>`}${st.bad_json ? ` <span class="neg small">${t('The Google key is pasted wrong: copy the whole .json file.')}</span>` : ''}</p>
    ${st.enabled ? `<p class="small">${t('Share the Drive folder with each job\'s workbooks with this email (as Viewer):')}</p>
      <div class="card small mono" style="word-break:break-all" id="drvm">${esc(st.email)}</div><p><button class="btn sm" id="cpdrv">${t('Copy email')}</button></p>
      <p class="small muted">${t('Then go to Jobs → Import → Choose from Google Drive. The app only reads: it never changes or deletes anything in your Drive.')}</p>`
    : `<p class="small muted">${t('To pick Excel / Google Sheets workbooks straight from your Drive: create a service account in Google Cloud, download its .json key and paste it whole in Render → Environment as GOOGLE_SERVICE_ACCOUNT_JSON. The steps are in the guide.')}</p>`}`;
  app.appendChild(c);
  if ($('#cpdrv', c)) $('#cpdrv', c).onclick = () => navigator.clipboard && navigator.clipboard.writeText(st.email).then(() => toast(t('Copied')));
}
function drawPreview(c, name, file, p, driveId) {
  const J = p.job;
  const subRow = s => `<label class="check small subrow"><input type="checkbox" data-row="${s.row}" ${s.paid_in_full ? 'checked' : ''} ${s.paid_cents >= s.agreed_cents ? 'disabled checked' : ''}>
    <span><b>${esc(s.name)}</b> ${s.code ? `<span class="muted">${esc(s.code)}</span>` : ''} · ${t('agreed')} ${fmt0(s.agreed_cents)}${s.paid_cents ? ` · ${t('paid')} ${fmt0(s.paid_cents)}` : ''}
    ${s.notes ? `<span class="muted"> — ${esc(s.notes.slice(0, 90))}</span>` : ''}${s.maybe_paid ? ` <span class="badge b-pendiente">${t('paid?')}</span>` : ''}</span></label>`;
  c.innerHTML = `<div class="row between wrap"><div><b>${esc(J.client_name)}</b> <span class="small muted">${esc(J.address || '')}${J.ref ? ' · ' + esc(J.ref) : ''}</span></div><span class="small muted">${esc(name)}</span></div>
    ${p.duplicate ? `<div class="neg small">⚠️ ${t('This job was already imported ({x}). It won\'t be imported again.', { x: esc(p.duplicate.client_name) })}</div>` : ''}
    <div class="row wrap small" style="gap:1rem;margin:.4rem 0"><span>${t('Sold')}: <b>${fmt0(J.sold_cents)}</b></span><span>${t('{n} line items', { n: p.lines.length })}</span>
      <span>${t('{n} material rows in {k} receipts ({m})', { n: p.materials.items, k: p.materials.tickets, m: fmt0(p.materials.total_cents) })}</span>
      <span>${t('{n} subs', { n: p.subs.length })}</span>${p.change_orders.length ? `<span>${t('{n} change orders', { n: p.change_orders.length })}</span>` : ''}
      ${p.tasks ? `<span>${t('{n} tasks', { n: p.tasks })}</span>` : ''}${p.links ? `<span>${t('{n} documents', { n: p.links })}</span>` : ''}${p.lessons ? `<span>${t('{n} lessons', { n: p.lessons })}</span>` : ''}</div>
    <div class="row wrap"><label class="small">${t('Type')} <select data-type>${CAT.projectTypes.map(x => `<option value="${x.key}" ${x.key === p.project_type ? 'selected' : ''}>${esc(L(x))}</option>`).join('')}</select></label>
      <label class="small">${t('Status')} <select data-status>${CAT.jobStatus.map(x => `<option value="${x.key}" ${x.key === J.status ? 'selected' : ''}>${esc(L(x))}</option>`).join('')}</select></label></div>
    ${p.lines.length ? `<details><summary class="small">${t('See line items')}</summary><table class="small"><tbody>${p.lines.map(l => `<tr><td><b>${esc(l.code)}</b></td><td>${esc(l.trade)}${l.pass_through ? ' · ' + t('pass-through') : ''}</td><td class="num">${fmt0(l.sold_cents)}</td><td class="num muted">${t('cost in Excel')} ${fmt0(l.sheet_cost_cents)}</td></tr>`).join('')}</tbody></table></details>` : ''}
    ${p.subs.length ? `<div class="small" style="margin-top:.4rem"><b>${t('Subs: check the ones already paid in full')}</b> <span class="muted">${t('(those that say Zelle, check or “paid” are already checked; review the “paid?” ones)')}</span></div>${p.subs.map(subRow).join('')}` : ''}
    ${p.warnings.length ? `<div class="small warnbox">${p.warnings.map(w => '⚠️ ' + esc(w)).join('<br>')}</div>` : ''}
    ${p.duplicate ? '' : `<button class="primary" data-go style="margin-top:.6rem">${t('Import this job')}</button>`}`;
  const go = $('[data-go]', c);
  if (go) go.onclick = async () => {
    go.disabled = true; go.textContent = t('Importing…');
    try {
      const paid_rows = $$('[data-row]', c).filter(x => x.checked && !x.disabled).map(x => Number(x.dataset.row));
      const r = await api('POST', '/api/import/xlsx/commit', { file, name, drive_id: driveId || undefined, project_type: $('[data-type]', c).value, status: $('[data-status]', c).value, paid_rows });
      c.innerHTML = `✅ <b>${esc(J.client_name)}</b> ${t('imported.')} <a href="#/obra/${r.job_id}/partidas">${t('See line items and margin')}</a>`;
    } catch (err) { go.disabled = false; go.textContent = t('Import this job'); toast(err.message, true); }
  };
}
// Pestaña Datos: documentos, lecciones aprendidas y revisión final (su ISSUES / FINAL_REVIEW).
async function closeoutCards(box, d, id) {
  const r = await api('GET', `/api/jobs/${id}/closeout`);
  const c = document.createElement('div'); box.appendChild(c);
  const again = () => { c.remove(); closeoutCards(box, d, id); };
  const R = r.review;
  c.innerHTML = `<div class="card"><div class="row between"><h2 style="margin:0">📎 ${t('Documents (links)')}</h2><button class="sm" id="adlk">${t('+ Link')}</button></div>
      ${r.links.length ? r.links.map(l => `<div class="assign"><div style="flex:1"><a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">🔗 ${esc(l.label || l.url)}</a>${l.note ? `<div class="small muted">${esc(l.note)}</div>` : ''}</div><button class="sm danger" data-dl="${l.id}">✕</button></div>`).join('') : `<p class="empty small">${t('Plans, client invoice, sub estimates in Drive…')}</p>`}</div>
    <div class="card"><div class="row between"><h2 style="margin:0">🧠 ${t('Lessons learned')}</h2><button class="sm" id="adls">${t('+ Lesson')}</button></div>
      ${r.lessons.length ? r.lessons.map(l => `<div class="assign"><div style="flex:1"><b>${esc(l.issue)}</b>${l.line_code ? ` <span class="muted small">${esc(l.line_code)}</span>` : ''}${l.cost_cents ? ` <span class="neg small">−${fmt0(l.cost_cents)}</span>` : ''}
        <div class="small">${[l.cause && t('Cause') + ': ' + esc(l.cause), l.lesson && '💡 ' + esc(l.lesson), l.avoid_repeat && esc(l.avoid_repeat)].filter(Boolean).join(' · ')}</div></div><button class="sm danger" data-dls="${l.id}">✕</button></div>`).join('') : `<p class="empty small">${t('What went wrong, why, what it cost and what to do next time.')}</p>`}</div>
    <div class="card"><div class="row between"><h2 style="margin:0">🏁 ${t('Final review')}</h2><button class="sm" id="edrv">${t('Edit')}</button></div>
      ${R.profitable || R.worked || R.didnt || R.notes ? `<div class="kv small"><div><b>${t('Was it profitable?')}</b> ${esc(R.profitable || '—')} · <b>${t('Stress level (1–5)')}</b> ${esc(R.stress || '—')}</div>
        ${R.worked ? `<div><b>${t('What worked')}:</b> ${esc(R.worked)}</div>` : ''}${R.didnt ? `<div><b>${t('What didn\'t')}:</b> ${esc(R.didnt)}</div>` : ''}${R.notes ? `<div><b>${t('Owner notes')}:</b> ${esc(R.notes)}</div>` : ''}</div>` : `<p class="empty small">${t('When the job ends: was it profitable?, stress, what worked and what didn\'t.')}</p>`}</div>`;
  $('#adlk', c).onclick = async () => { if (await formDialog({ title: t('New link'), fields: [{ name: 'label', label: t('Name'), required: true }, { name: 'url', label: 'URL (https://…)', required: true }, { name: 'note', label: t('Notes'), type: 'textarea' }], onSubmit: v => api('POST', `/api/jobs/${id}/links`, v) })) again(); };
  $$('[data-dl]', c).forEach(b => { b.onclick = async () => { await act(() => api('DELETE', `/api/job-links/${b.dataset.dl}`), t('Removed')); again(); }; });
  $('#adls', c).onclick = async () => { if (await formDialog({ title: t('Lesson learned'), fields: [
    { name: 'issue', label: t('What happened?'), required: true }, { name: 'cause', label: t('Cause') }, { name: 'cost_cents', label: t('Cost ($)'), type: 'money', value: '0.00' },
    { name: 'lesson', label: t('Lesson: what to do next time'), type: 'textarea' }, { name: 'avoid_repeat', label: t('Avoid or repeat'), type: 'select', value: 'EVITAR', options: [['EVITAR', t('Avoid')], ['REPETIR', t('Repeat')]] },
    { name: 'line_code', label: t('Line item (code, optional)') }], onSubmit: v => api('POST', `/api/jobs/${id}/lessons`, v) })) again(); };
  $$('[data-dls]', c).forEach(b => { b.onclick = async () => { await act(() => api('DELETE', `/api/lessons/${b.dataset.dls}`), t('Removed')); again(); }; });
  $('#edrv', c).onclick = async () => { if (await formDialog({ title: t('Final review'), fields: [
    { name: 'profitable', label: t('Was it profitable?'), type: 'select', value: R.profitable || '', options: [['', '—'], ['YES', t('Yes')], ['NO', t('No')], ['MAS O MENOS', t('So-so')]] },
    { name: 'stress', label: t('Stress level (1–5)'), type: 'select', value: R.stress || '', options: [['', '—'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']] },
    { name: 'worked', label: t('What worked'), type: 'textarea', value: R.worked }, { name: 'didnt', label: t('What didn\'t'), type: 'textarea', value: R.didnt },
    { name: 'notes', label: t('Owner notes'), type: 'textarea', value: R.notes }], onSubmit: v => api('PUT', `/api/jobs/${id}/review`, v) })) again(); };
}

// =====================================================================
// AGENTES (bots de AI como Grok) con llave de acceso
// =====================================================================
async function agentsCard(app) {
  const list = await api('GET', '/api/agents');
  const c = document.createElement('div'); c.className = 'card'; app.appendChild(c);
  const again = () => { c.remove(); agentsCard(app); };
  const KIND = { operador: t('Job operator: sees all jobs, like a PM'), vendedor: t('Salesperson: calendar, clients and estimates') };
  c.innerHTML = `<div class="row between wrap"><h2 style="margin:0">🤖 ${t('AI agents (Grok, ChatGPT, Claude…)')}</h2><div class="row"><a class="btn sm" href="#/agentes">${t('Instructions for the bot')}</a><button class="primary sm" id="nag">${t('+ Agent')}</button></div></div>
    <p class="small muted">${t('An agent signs in with a key, never a password. It follows the same rules as a PM or salesperson: anything that moves money waits for an owner and everything is logged in History with 🤖. It can\'t change users, profit split, settings or approve anything.')}</p>
    ${list.length ? list.map(a => `<div class="agent ${a.active ? '' : 'off'}" data-a="${a.id}"><div class="row between wrap"><div><b>${esc(a.name)}</b> <span class="small muted">${esc(KIND[a.kind] || '')}</span>${a.active ? '' : ` <span class="badge b-cancelado">${t('Off#apagado')}</span>`}</div>
        <div class="row"><button class="sm" data-key="0">🔑 ${t('Read-only key')}</button><button class="sm" data-key="1">🔑 ${t('Read & write key')}</button><button class="sm ${a.active ? 'danger' : ''}" data-act>${a.active ? t('Turn off#apagar') : t('Turn on')}</button></div></div>
      ${a.keys.length ? `<table class="small keys"><tbody>${a.keys.map(k => `<tr class="${k.revoked_at ? 'muted' : ''}"><td><code>${esc(k.prefix)}…</code></td><td>${k.can_write ? t('read & write') : t('read only')}</td>
        <td>${k.last_used_at ? t('used {n} times, last {d}', { n: k.uses, d: esc(k.last_used_at.slice(0, 16)) }) : t('unused')}</td><td>${k.revoked_at ? t('revoked') : `<button class="sm danger" data-rk="${k.id}">${t('Remove')}</button>`}</td></tr>`).join('')}</tbody></table>` : ''}</div>`).join('')
      : `<p class="empty small">${t('No agents yet.')}</p>`}`;
  $('#nag', c).onclick = async () => {
    const v = await formDialog({ title: t('New agent'), fields: [
      { name: 'name', label: t('Name'), required: true, hint: t('E.g. Grok operations, Grok purchasing') },
      { name: 'kind', label: t('Role#papel'), type: 'select', value: 'operador', options: Object.entries(KIND) },
      { name: 'lang', label: t('Language'), type: 'select', value: 'es', options: [['es', 'Español'], ['en', 'English']] },
    ], onSubmit: v => api('POST', '/api/agents', v) });
    if (v) again();
  };
  $$('[data-a]', c).forEach(el => {
    const a = list.find(x => x.id === Number(el.dataset.a));
    $$('[data-key]', el).forEach(b => { b.onclick = async () => {
      const w = b.dataset.key === '1';
      if (w && !(await confirmDialog(t('With this key the agent can create and change things (tasks, expenses, reports…). Anything that moves money will wait for an owner. Create the key?'), t('Create')))) return;
      const r = await api('POST', `/api/agents/${a.id}/keys`, { can_write: w });
      await formDialog({ title: t('Key for {x}', { x: a.name }), submit: t('I copied it'), fields: [], onSubmit: async () => {},
        intro: `<p class="neg small"><b>${t('Copy it now: it won\'t be shown again.')}</b></p><div class="card small mono" style="word-break:break-all" id="keyv">${esc(r.key)}</div>
          <p><button type="button" class="btn" id="cpk">${t('Copy key')}</button></p>
          <h3>${t('For Grok (grok.com/connectors)')}</h3><p class="small">${t('Tap New Connector → Custom and paste this address:')}</p>
          <div class="card small mono" style="word-break:break-all" id="mcpv">${esc(location.origin + '/mcp/' + r.key)}</div>
          <p><button type="button" class="btn" id="cpm">${t('Copy address for Grok')}</button></p>
          <p class="small muted">${esc(t('Other bots: send the key as the header Authorization: Bearer <key>. If the key or the address is lost or someone else sees it, remove it and create another.'))}</p>` });
      again();
    }; });
    $('[data-act]', el).onclick = async () => { await act(() => api('PUT', `/api/agents/${a.id}`, { active: !a.active }), t('Saved')); again(); };
    $$('[data-rk]', el).forEach(b => { b.onclick = async () => { if (await confirmDialog(t('The agent will stop signing in with that key right now. Revoke it?'), t('Remove'))) { await act(() => api('DELETE', `/api/agent-keys/${b.dataset.rk}`), t('Revoked')); again(); } }; });
  });
}
document.addEventListener('click', e => { if (e.target && e.target.id === 'cpm') { const v = document.getElementById('mcpv'); if (v && navigator.clipboard) navigator.clipboard.writeText(v.textContent).then(() => toast(t('Copied'))); } });
document.addEventListener('click', e => { if (e.target && e.target.id === 'cpk') { const v = document.getElementById('keyv'); if (v && navigator.clipboard) navigator.clipboard.writeText(v.textContent).then(() => toast(t('Copied'))); } });
async function viewAgentManual(app) {
  const m = await api('GET', `/api/agent/manual?base=${encodeURIComponent(location.origin)}`);
  app.innerHTML = `<a href="#/equipo" class="small">← ${t('Team & access')}</a><h1>🤖 ${t('Instructions for the agent')}</h1>
    <p class="small muted">${t('Copy this text into your bot\'s instructions (Grok, ChatGPT, Claude…) and set your key as a header. If your tool accepts OpenAPI (Actions / function calling), use the second block.')}</p>
    <div class="card"><div class="row between"><h2 style="margin:0">${t('Instructions')}</h2><button class="sm" data-copy="mt">${t('Copy')}</button></div><pre id="mt" class="manual">${esc(m.text)}</pre></div>
    <div class="card"><div class="row between"><h2 style="margin:0">OpenAPI</h2><button class="sm" data-copy="mo">${t('Copy')}</button></div><pre id="mo" class="manual">${esc(JSON.stringify(m.openapi, null, 2))}</pre></div>`;
  $$('[data-copy]', app).forEach(b => { b.onclick = () => navigator.clipboard && navigator.clipboard.writeText($('#' + b.dataset.copy, app).textContent).then(() => toast(t('Copied'))); });
}


// =====================================================================
// TEXTOS (SMS) con subs y clientes desde el número de la empresa
// =====================================================================
let SMSST = { enabled: false };
async function loadSmsStatus() { if (!BOSS()) return; try { SMSST = await api('GET', '/api/sms/status'); } catch { SMSST = { enabled: false }; } }
const smsTime = s => { const d = new Date(s.replace(' ', 'T') + 'Z'); return d.toLocaleString(LANG === 'en' ? 'en-US' : 'es-MX', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago' }); };
async function viewTexts(app, phone) {
  await loadSmsStatus();
  const threads = await api('GET', '/api/sms/threads');
  const off = !SMSST.enabled ? `<div class="card warn small">${t('Texting is not connected yet. An owner turns it on in My account → Text messages (Twilio account). Meanwhile you can see saved conversations here.')}</div>` : '';
  app.innerHTML = `<div class="row between wrap"><h1 style="margin:0">💬 ${t('Texts')}</h1>${SMSST.enabled ? `<button class="primary" id="nsms">${t('+ New text')}</button>` : ''}</div>
    ${SMSST.enabled ? `<p class="small muted">${t('Sent from the company number: {n}. Replies arrive here.', { n: esc(SMSST.from) })}</p>` : ''}${off}
    ${phone ? '' : '<div data-drafts></div>'}<div class="sms-wrap ${phone ? 'has-thread' : ''}"><div class="sms-list card">${threads.length ? threads.map(th => `<a class="sms-th ${th.phone === phone ? 'on' : ''}" href="#/textos/${encodeURIComponent(th.phone)}">
      <div class="row between"><b>${esc(th.name || th.phone)}</b>${th.unread ? `<span class="badge b-late">${th.unread}</span>` : ''}</div>
      <div class="small muted">${esc(th.role_label ? t(th.role_label) : th.phone)} · ${smsTime(th.last.created_at)}</div>
      <div class="small one-line">${th.last.direction === 'out' ? '↗ ' : ''}${esc(th.last.body)}</div></a>`).join('') : `<p class="empty small">${t('No texts yet.')}</p>`}</div>
    <div class="sms-thread card" id="smsth">${phone ? '' : `<p class="empty small">${t('Pick a conversation or send a new text.')}</p>`}</div></div>`;
  if ($('#nsms')) $('#nsms').onclick = () => newTextDialog();
  if ($('[data-drafts]', app)) draftsCard($('[data-drafts]', app), () => viewTexts(app, phone)).catch(e => console.error(e));
  if (phone) await showThread($('#smsth'), phone, () => viewTexts(app, phone));
}
async function showThread(el, phone, reload) {
  const d = await api('GET', `/api/sms/thread?phone=${encodeURIComponent(phone)}`);
  el.innerHTML = `<div class="row between wrap"><div><a href="#/textos" class="small mobile-only">← ${t('Texts')}</a><h2 style="margin:0">${esc(d.contact.name || phone)}</h2>
      <div class="small muted">${esc(d.contact.role_label ? t(d.contact.role_label) : '')} · <a href="tel:${esc(phone)}">${esc(phone)}</a></div></div></div>
    <div class="sms-msgs">${d.messages.map(m => `<div class="sms-m ${m.direction}"><div class="bubble">${trx(m.body, m.body_tr, m.body_from)}${m.original ? `<div class="sms-orig small">🌐 ${t('Sent translated. You wrote:')} “${esc(m.original)}”</div>` : ''}</div>
      <div class="small muted">${smsTime(m.created_at)}${m.by_name ? ' · ' + esc(m.by_name) : ''}${m.status === 'error' ? ` · <span class="neg">${t('Not sent')}: ${esc(m.error)}</span>` : ''}</div></div>`).join('') || `<p class="empty small">${t('No texts yet.')}</p>`}</div>
    ${SMSST.enabled ? `<form class="sms-send" id="smsf"><textarea id="smsb" rows="2" maxlength="1000" placeholder="${t('Write the message…')}" required></textarea><button class="primary">${t('Send#mandar')}</button></form>
      ${SMSST.translate ? `<label class="check small"><input type="checkbox" id="smstr" checked> 🌐 ${t('If the person speaks another language, send it translated')}</label>` : ''}
      <p class="small muted">${t('Don\'t put prices or internal costs in a text to a sub or client.')}</p>` : ''}`;
  const box = $('.sms-msgs', el); box.scrollTop = box.scrollHeight;
  if ($('#smsf', el)) $('#smsf', el).onsubmit = async e => {
    e.preventDefault(); const b = $('button', e.target); b.disabled = true;
    try { await api('POST', '/api/sms/send', { phone, body: $('#smsb', el).value, translate: $('#smstr', el) ? $('#smstr', el).checked : true }); toast(t('Text sent')); reload(); }
    catch (err) { toast(err.message, true); b.disabled = false; }
  };
}
async function newTextDialog(preset) {
  const contacts = await api('GET', '/api/sms/contacts');
  const v = await formDialog({ title: t('New text'), submit: t('Send#mandar'), fields: [
    { name: 'phone', label: t('To#para'), type: 'select', required: true, value: preset && preset.phone, options: [['', '—'], ...contacts.map(c => [c.phone, `${c.name} · ${t(c.role_label)}`])] },
    ...(ME.role === 'owner' ? [{ name: 'other', label: t('Or another number'), type: 'tel', hint: t('Owners only') }] : []),
    { name: 'body', label: t('Message'), type: 'textarea', required: true, value: preset && preset.text },
    ...(SMSST.translate ? [{ name: 'translate', label: '🌐 ' + t('If the person speaks another language, send it translated'), type: 'check', value: true }] : []),
  ], onSubmit: v => api('POST', '/api/sms/send', { phone: v.other || v.phone, body: v.body, translate: SMSST.translate ? !!v.translate : false }) });
  if (v) { toast(t('Text sent')); location.hash = '#/textos/' + encodeURIComponent(v.other ? '' : v.phone); }
}
// Botón "Texto desde la app" junto a WhatsApp / Mensaje de texto en los avisos.
document.addEventListener('click', async e => {
  const b = e.target && e.target.closest && e.target.closest('[data-smsapp]'); if (!b) return;
  e.preventDefault(); b.disabled = true;
  try { await api('POST', '/api/sms/send', { phone: b.dataset.phone, body: b.dataset.text, translate: false }); toast(t('Text sent')); b.textContent = '✓ ' + t('Sent'); }
  catch (err) { toast(err.message, true); b.disabled = false; }
});
async function smsSettingsCard(app) {
  const st = await api('GET', '/api/sms/status').catch(() => ({ enabled: false }));
  const c = document.createElement('div'); c.className = 'card';
  const hook = `${location.origin}/sms/twilio/${COMPANY.key}`;
  c.innerHTML = `<h2>💬 ${t('Text messages')}</h2><p>${st.enabled ? `<span class="badge b-hecho">${t('On')}</span> ${esc(st.from)}` : `<span class="badge b-pendiente">${t('Not set up#no-configurados')}</span>`}</p>
    <p class="small muted">${st.enabled ? t('Replies arrive in Texts. In Twilio, the number must have this address under "A message comes in" (HTTP POST):') : t('To send and receive texts from the company number: create the Twilio account, buy a number, set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM in Render → Environment, and in Twilio put this address under "A message comes in" (HTTP POST):')}</p>
    <div class="card small mono" style="word-break:break-all">${esc(hook)}</div>`;
  app.appendChild(c);
}

// =====================================================================
// TRABAJADORES POR HORA: nómina semanal, reporte por trabajador y por obra, horas a mano
// =====================================================================
const hrs = m => (Math.round((m || 0) / 6) / 10).toLocaleString(LANG === 'en' ? 'en-US' : 'es-MX', { minimumFractionDigits: 1 }) + ' h';
const fdShort = d => new Date(d + 'T12:00:00').toLocaleDateString(LANG === 'en' ? 'en-US' : 'es-MX', { day: 'numeric', month: 'short' });
async function viewHours(app, tab = 'nomina', arg = '') {
  const TABS = [['nomina', '💵 ' + t('Weekly payroll')], ['reporte', '📊 ' + t('Report')], ['entradas', '⏱️ ' + t('Clock ins and outs')], ['trabajadores', '👷 ' + t('Workers and pay')]];
  app.innerHTML = `<div class="row between wrap"><h1 style="margin:0">${t('Hourly workers')}</h1><button class="primary" id="addh">${t('+ Log hours')}</button></div>
    <p class="small muted">${t('For people paid by the hour (not subs). Hours are added automatically as labor cost on each job, overtime included.')}</p>
    <div class="tabs">${TABS.map(([k, l]) => `<a href="#/horas/${k}" class="${k === tab ? 'on' : ''}">${l}</a>`).join('')}</div><div id="hbox"></div>`;
  $('#addh').onclick = async () => { if (await addHoursDialog()) viewHours(app, tab, arg); };
  const box = $('#hbox');
  if (tab === 'reporte') return laborReport(box, arg);
  if (tab === 'entradas') return hoursEntries(box, () => viewHours(app, tab, arg));
  if (tab === 'trabajadores') return laborWorkers(box, () => viewHours(app, tab, arg));
  return payrollWeek(box, arg, w => { location.hash = `#/horas/nomina/${w}`; });
}
async function addHoursDialog(preset = {}) {
  const [workers, jobs] = await Promise.all([api('GET', '/api/labor/workers'), api('GET', '/api/jobs')]);
  const today = new Date(); const p = n => String(n).padStart(2, '0');
  const day = `${today.getFullYear()}-${p(today.getMonth() + 1)}-${p(today.getDate())}`;
  return formDialog({ title: t('Log hours'), submit: t('Save'), intro: t('For someone who didn\'t clock in and out on their phone.'), fields: [
    { name: 'user_id', label: t('Worker'), type: 'select', required: true, value: preset.user_id, options: [['', '—'], ...workers.filter(w => w.active).map(w => [w.id, w.name + (w.pay_type === 'hora' ? ` · ${fmt(w.rate_cents)}/h` : ` · ${t('no hourly pay')}`)])] },
    { name: 'job_id', label: t('Job'), type: 'select', required: true, value: preset.job_id, options: [['', '—'], ...jobs.filter(j => ['activo', 'cotizado', 'terminado'].includes(j.status)).map(j => [j.id, j.client_name])] },
    { name: 'day', label: t('Day'), type: 'date', required: true, value: day },
    { name: 'start', label: t('In'), type: 'time', required: true, value: '07:00' },
    { name: 'end', label: t('Out'), type: 'time', required: true, value: '15:30' },
    { name: 'lunch', label: t('Unpaid lunch (minutes)'), type: 'number', value: '30', hint: t('Subtracted from clock-out') },
    { name: 'note', label: t('Note') },
  ], onSubmit: v => {
    const inAt = new Date(`${v.day}T${v.start}`); let out = new Date(`${v.day}T${v.end}`);
    if (out <= inAt) out = new Date(out.getTime() + 86400000);
    out = new Date(out.getTime() - (Number(v.lunch) || 0) * 60000);
    const iso = d => d.toISOString().replace('T', ' ').slice(0, 16);
    return api('POST', '/api/time', { user_id: v.user_id, job_id: v.job_id, in_at: iso(inAt), out_at: iso(out), note: v.note });
  } }).then(r => { if (r) toast(t('Saved')); return r; });
}
async function payrollWeek(box, week, go) {
  const d = await api('GET', `/api/payroll${week ? '?week=' + week : ''}`);
  const S = d.settings;
  box.innerHTML = `<div class="card"><div class="row between wrap"><div class="row"><button class="sm" data-w="${d.prev}">‹</button><h2 style="margin:0">${t('Week of {a} to {b}', { a: fdShort(d.week), b: fdShort(d.end) })}</h2><button class="sm" data-w="${d.next}">›</button></div>
      <span class="small muted">${S.ot_on ? t('Overtime: {m}× after {h} h per week', { m: S.ot_mult, h: S.ot_hours }) : t('No overtime')} · ${S.week_start === 'dom' ? t('Sunday to Saturday week') : t('Monday to Sunday week')} <a href="#" id="ots">${t('Change')}</a></span></div>
    ${d.people.length ? `<div class="table-wrap"><table class="payroll"><thead><tr><th>${t('Worker')}</th><th class="num">${t('Hours')}</th><th class="num">${t('Overtime')}</th><th class="num">${t('Pay/h')}</th><th class="num">${t('To pay')}</th><th>${t('Status')}</th></tr></thead><tbody>
      ${d.people.map((p, i) => `<tr><td><b>${esc(p.name)}</b><div class="small muted">${p.jobs.map(j => `${esc(j.client_name)} ${hrs(j.minutes)}`).join(' · ')}</div>${p.open_entries ? `<div class="small neg">⚠️ ${t('Has an entry without clock-out: fix it in Clock in/out')}</div>` : ''}</td>
        <td class="num" data-l="${t('Hours')}">${hrs(p.minutes)}<div class="small muted">${t('{n} days', { n: p.days })}</div></td><td class="num ${p.ot_minutes ? 'neg' : ''}" data-l="${t('Overtime')}">${p.ot_minutes ? hrs(p.ot_minutes) : '—'}</td><td class="num" data-l="${t('Pay/h')}">${fmt(p.rate_cents)}</td>
        <td class="num" data-l="${t('To pay')}"><b>${fmt(p.paid ? p.paid.total_cents : p.total_cents)}</b>${p.ot_extra_cents ? `<div class="small muted">${t('includes {x} overtime', { x: fmt(p.ot_extra_cents) })}</div>` : ''}</td>
        <td>${p.paid ? `<span class="badge b-hecho">✓ ${t('Paid')}</span><div class="small muted">${esc(fdayLocal(p.paid.at))}${p.paid.method ? ' · ' + esc(p.paid.method) : ''}</div><button class="sm link" data-unpay="${p.paid.id}">${t('Remove payment')}</button>`
          : `<button class="sm primary" data-pay="${i}" ${p.open_entries || !p.minutes ? 'disabled' : ''}>${t('Mark paid')}</button>`}</td></tr>`).join('')}</tbody>
      <tfoot><tr><th>${t('Total')}</th><th class="num">${hrs(d.people.reduce((a, p) => a + p.minutes, 0))}</th><th></th><th></th><th class="num">${fmt(d.total_cents)}</th><th class="small">${d.unpaid_cents ? t('{x} left to pay', { x: fmt(d.unpaid_cents) }) : '✓'}</th></tr></tfoot></table></div>`
      : `<p class="empty">${t('Nobody worked hourly this week.')}</p>`}
    <p class="small muted">${t('Once marked paid, that week is closed: to fix hours, remove the payment first. The app does not calculate payroll taxes; your accountant handles those.')}</p></div>`;
  $$('[data-w]', box).forEach(b => { b.onclick = () => go(b.dataset.w); });
  $('#ots', box).onclick = async e => {
    e.preventDefault();
    if (await formDialog({ title: t('Payroll and overtime'), fields: [
      { name: 'week_start', label: t('Pay week starts on'), type: 'select', value: S.week_start, options: [['lun', t('Monday')], ['dom', t('Sunday')]] },
      { name: 'ot_on', label: t('Pay overtime'), type: 'check', value: S.ot_on },
      { name: 'ot_hours', label: t('After how many hours per week'), type: 'number', value: S.ot_hours },
      { name: 'ot_mult', label: t('Paid at (×)'), type: 'number', value: S.ot_mult, hint: t('Federal law requires 1.5× after 40 h for hourly employees') }],
      onSubmit: v => api('PUT', '/api/settings/labor', { week_start: v.week_start, ot_on: !!v.ot_on, ot_hours: Number(v.ot_hours), ot_mult: Number(v.ot_mult) }) })) { toast(t('Saved')); payrollWeek(box, week, go); }
  };
  $$('[data-pay]', box).forEach(b => { b.onclick = async () => {
    const p = d.people[Number(b.dataset.pay)];
    if (await formDialog({ title: t('Pay {x}', { x: p.name }), submit: t('Mark paid'), intro: `<p>${t('Week of {a} to {b}', { a: fdShort(d.week), b: fdShort(d.end) })}: <b>${hrs(p.minutes)}</b>${p.ot_minutes ? ` (${t('{x} overtime', { x: hrs(p.ot_minutes) })})` : ''} → <b>${fmt(p.total_cents)}</b></p>`, fields: [
      { name: 'method', label: t('How it was paid'), type: 'select', value: 'Zelle', options: [['Zelle', 'Zelle'], ['Cheque', t('Check')], ['Efectivo', t('Cash')], ['Nómina', t('Payroll service')], ['Otro', t('Other')]] },
      { name: 'note', label: t('Note (check number, etc.)') }],
      onSubmit: v => api('POST', '/api/payroll/pay', { user_id: p.user_id, week: d.week, ...v }) })) { toast(t('Paid')); payrollWeek(box, week, go); }
  }; });
  $$('[data-unpay]', box).forEach(b => { b.onclick = async () => { if (!confirm(t('Remove the payment? The week opens again to fix hours.'))) return; await act(() => api('DELETE', `/api/payroll/${b.dataset.unpay}`), t('Done')); payrollWeek(box, week, go); }; });
}
async function laborReport(box, arg) {
  const [from0, to0, view0] = String(arg || '').split('_');
  const p = n => String(n).padStart(2, '0'); const now = new Date(); const iso = d => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  const to = to0 || iso(now), from = from0 || iso(new Date(now.getFullYear(), now.getMonth(), 1)), view = view0 || 'trabajador';
  const r = await api('GET', `/api/labor/report?from=${from}&to=${to}`);
  const quick = [[t('This month'), iso(new Date(now.getFullYear(), now.getMonth(), 1)), iso(now)], [t('Last month'), iso(new Date(now.getFullYear(), now.getMonth() - 1, 1)), iso(new Date(now.getFullYear(), now.getMonth(), 0))],
    [t('Last 90 days'), iso(new Date(now.getTime() - 89 * 864e5)), iso(now)], [t('This year'), `${now.getFullYear()}-01-01`, iso(now)]];
  const list = view === 'obra' ? r.by_job : r.by_worker;
  box.innerHTML = `<div class="card"><div class="row wrap" style="gap:.5rem;align-items:flex-end">
      <label class="small">${t('From')}<input type="date" id="rf" value="${from}"></label><label class="small">${t('To')}<input type="date" id="rt" value="${to}"></label>
      ${quick.map(([l, a, b]) => `<button class="sm ${a === from && b === to ? 'primary' : ''}" data-q="${a}_${b}">${l}</button>`).join('')}</div>
    <div class="money-strip" style="margin-top:.8rem"><div><span>${t('Spent on hourly workers')}</span><b>${fmt(r.total_cents)}</b></div><div><span>${t('Hours')}</span><b>${hrs(r.total_minutes)}</b></div><div><span>${t('Overtime#tiempo-extra')}</span><b>${hrs(r.ot_minutes)}</b></div></div>
    <div class="tabs small"><a href="#/horas/reporte/${from}_${to}_trabajador" class="${view !== 'obra' ? 'on' : ''}">${t('By worker')}</a><a href="#/horas/reporte/${from}_${to}_obra" class="${view === 'obra' ? 'on' : ''}">${t('By job')}</a></div>
    ${list.length ? `<div class="table-wrap"><table><thead><tr><th>${view === 'obra' ? t('Job') : t('Worker')}</th><th class="num">${t('Hours')}</th><th class="num">${t('Overtime')}</th><th class="num">${t('Spent')}</th></tr></thead><tbody>
      ${list.map(x => `<tr><td><details><summary><b>${esc(view === 'obra' ? x.client_name : x.name)}</b></summary>
          <div class="small">${(view === 'obra' ? x.workers : x.jobs).map(y => `<div class="row between"><span>${view === 'obra' ? esc(y.name) : `<a href="#/obra/${y.job_id}/subs">${esc(y.client_name)}</a>`}</span><span>${hrs(y.minutes)} · ${fmt(y.cost_cents)}</span></div>`).join('')}</div></details></td>
        <td class="num">${hrs(x.minutes)}</td><td class="num">${x.ot_minutes ? hrs(x.ot_minutes) : '—'}</td><td class="num"><b>${fmt(x.cost_cents)}</b></td></tr>`).join('')}</tbody></table></div>`
      : `<p class="empty">${t('No hours in these dates.')}</p>`}</div>`;
  const goR = (a, b) => { location.hash = `#/horas/reporte/${a}_${b}_${view}`; };
  $$('[data-q]', box).forEach(b => { b.onclick = () => { const [a, c] = b.dataset.q.split('_'); goR(a, c); }; });
  $('#rf', box).onchange = $('#rt', box).onchange = () => goR($('#rf', box).value, $('#rt', box).value);
}
async function hoursEntries(box, reload) {
  const d = await api('GET', '/api/time');
  box.innerHTML = `<div class="card"><h2>${t('Last 14 days')}</h2>${d.entries.length ? `<div class="table-wrap"><table><thead><tr><th>${t('Day')}</th><th>${t('Worker')}</th><th>${t('Job')}</th><th>${t('In')}</th><th>${t('Out')}</th><th class="num">${t('Hours')}</th><th class="num">${t('Cost')}</th><th></th></tr></thead><tbody>
    ${d.entries.map(e => `<tr data-id="${e.id}" class="${e.forgot ? 'warnrow' : ''}"><td class="nowrap">${fdayLocal(e.in_at)}</td><td>${esc(e.user_name)}</td><td>${esc(e.client_name)}</td>
      <td class="nowrap">${ftime(e.in_at)} ${distLabel(e.in_dist)}</td><td class="nowrap">${e.open ? (e.forgot ? `<b>⚠️ ${t('forgot to clock out')}</b>` : `<span class="badge b-en_progreso">${t('working')}</span>`) : ftime(e.out_at) + ' ' + distLabel(e.out_dist)}</td>
      <td class="num">${hm(e.minutes)}</td><td class="num">${fmt(e.cost_cents)}</td><td class="nowrap"><button class="sm" data-ed>✎</button>${e.in_lat != null ? `<a class="btn sm" target="_blank" rel="noopener" href="https://maps.google.com/?q=${e.in_lat},${e.in_lng}">📍</a>` : ''}</td></tr>`).join('')}</tbody></table></div>` : `<p class="empty">${t('Nobody has clocked in yet.')}</p>`}
    <p class="small muted">${t('Cost shown without overtime; overtime shows in Payroll and Report.')}</p></div>`;
  $$('tr[data-id]', box).forEach(tr => {
    const e = d.entries.find(x => x.id === Number(tr.dataset.id));
    $('[data-ed]', tr).onclick = async () => {
      if (await formDialog({ title: t('Fix hours: {x}', { x: e.user_name }), fields: [
        { name: 'in_at', label: t('In'), type: 'datetime', value: localInput(e.in_at), required: true },
        { name: 'out_at', label: t('Out'), type: 'datetime', value: localInput(e.out_at || ''), required: true },
        { name: 'note', label: t('Note'), value: e.note }],
        extraButton: { label: t('Delete'), danger: true, onClick: () => api('DELETE', `/api/time/${e.id}`) },
        onSubmit: v => api('PUT', `/api/time/${e.id}`, { in_at: inputToUtc(v.in_at), out_at: inputToUtc(v.out_at), note: v.note }) })) { toast(t('Saved')); reload(); }
    };
  });
}
async function laborWorkers(box, reload) {
  const ws = await api('GET', '/api/labor/workers');
  box.innerHTML = `<div class="card"><h2>${t('How each worker is paid')}</h2><p class="small muted">${t('Hourly: their hours count as job cost and show in Payroll. As a sub: paid per job (in each job\'s Subcontractors). Only owners see this.')}</p>
    ${ws.length ? `<div class="table-wrap"><table><thead><tr><th>${t('Worker')}</th><th>${t('Payment method')}</th><th class="num">${t('Pay/h')}</th><th></th></tr></thead><tbody>${ws.map(w => `<tr data-id="${w.id}" class="${w.active ? '' : 'muted'}"><td><b>${esc(w.name)}</b>${w.trade ? `<div class="small muted">${esc(w.trade)}</div>` : ''}</td>
      <td>${w.pay_type === 'hora' ? `<span class="badge b-en_progreso">⏱️ ${t('Hourly')}</span>` : w.pay_type === 'sub' ? `<span class="badge">${t('As a sub')}</span>` : `<span class="muted small">${t('Not set')}</span>`}</td>
      <td class="num">${w.pay_type === 'hora' ? fmt(w.rate_cents) : '—'}</td><td><button class="sm" data-ed>${t('Change')}</button></td></tr>`).join('')}</tbody></table></div>`
    : `<p class="empty">${t('No workers yet. Create them in Team and access with the Worker / Sub role.')}</p>`}</div>`;
  $$('tr[data-id]', box).forEach(tr => {
    const w = ws.find(x => x.id === Number(tr.dataset.id));
    $('[data-ed]', tr).onclick = async () => {
      if (await formDialog({ title: w.name, fields: [
        { name: 'pay_type', label: t('Payment method'), type: 'select', value: w.pay_type || 'hora', options: [['hora', t('Hourly')], ['sub', t('As a sub (price per job)')]] },
        { name: 'rate_cents', label: t('Hourly pay ($)'), type: 'money', value: w.rate_cents ? centsToInput(w.rate_cents) : '', hint: t('Only if hourly. Hours already logged keep the pay they had.') }],
        onSubmit: v => api('PUT', `/api/labor/workers/${w.id}`, v) })) { toast(t('Saved')); reload(); }
    };
  });
}
// En la obra (pestaña Subcontratistas): mano de obra por hora.
async function jobLaborCard(box, jobId) {
  const r = await api('GET', `/api/jobs/${jobId}/labor`).catch(() => null);
  if (!r || !box.isConnected) return;
  const c = document.createElement('div'); c.className = 'card';
  c.innerHTML = `<div class="row between wrap"><h2 style="margin:0">⏱️ ${t('Hourly workers')}</h2><button class="sm" id="jah">${t('+ Log hours')}</button></div>
    ${r.working.length ? `<p class="small">🟢 ${t('Working now')}: ${r.working.map(w => `<b>${esc(w.name)}</b> (${t('since {h}', { h: ftime(w.in_at) })})`).join(', ')}</p>` : ''}
    ${r.workers.length ? `<div class="table-wrap"><table><thead><tr><th>${t('Worker')}</th><th class="num">${t('Hours')}</th><th class="num">${t('Spent')}</th><th>${t('Days')}</th></tr></thead><tbody>
      ${r.workers.map(w => `<tr><td><b>${esc(w.name)}</b>${w.trade ? ` <span class="small muted">${esc(w.trade)}</span>` : ''}</td><td class="num">${hrs(w.minutes)}</td><td class="num">${fmt(w.cost_cents)}${w.ot_extra_cents ? `<div class="small muted">${t('includes {x} overtime', { x: fmt(w.ot_extra_cents) })}</div>` : ''}</td><td class="small">${fdShort(w.first_day)} – ${fdShort(w.last_day)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><th>${t('Total')}</th><th class="num">${hrs(r.total_minutes)}</th><th class="num">${fmt(r.total_cents)}</th><th></th></tr></tfoot></table></div>`
    : `<p class="empty small">${t('Nobody has worked hourly on this job.')}</p>`}`;
  box.appendChild(c);
  $('#jah', c).onclick = async () => { if (await addHoursDialog({ job_id: jobId })) { c.remove(); jobLaborCard(box, jobId); } };
}

// =====================================================================
// MENÚ SIMPLE: Inicio (Resumen | Hoy), Dinero (Cuentas | Reportes | Proyecciones), Módulos
// =====================================================================
function segHeader(app, items, on) {
  const head = document.createElement('div'); head.className = 'seg seg-page'; head.setAttribute('role', 'tablist');
  head.innerHTML = items.map(([href, label, k]) => `<a href="${href}" class="${k === on ? 'on' : ''}" role="tab" aria-selected="${k === on}">${label}</a>`).join('');
  const inner = document.createElement('div');
  app.replaceChildren(head, inner);
  return inner;
}
// v2.39: Inicio sencillo. Arriba solo lo urgente (cuántas cosas hay por revisar) y abajo los grupos de tareas.
async function viewLauncher(app, group) {
  const groups = menuGroups(), info = MENU_INFO();
  if (group) {
    const g = groups.find(x => x.k === group); if (!g) { location.hash = '#/'; return; }
    app.innerHTML = `<h1 class="menu-title"><span class="mt-ic">${gIc(g)}</span> ${esc(g.name)}</h1>
      <div class="menu-list">${g.items.map(([h, l]) => `<a class="menu-item" href="${h}"><span class="mi-ic">${ICON[(info[h] || [])[0]] ? svg(info[h][0]) : (info[h] || ['•'])[0]}</span><span class="mi-tx"><b>${esc(l)}</b>${info[h] ? `<span class="small muted">${esc(info[h][1])}</span>` : ''}</span><span class="mi-go">›</span></a>`).join('')}</div>`;
    return;
  }
  const first = String(ME.name || '').split(' ')[0], hr = new Date().getHours();
  const hello = hr < 12 ? t('Good morning, {x}', { x: esc(first) }) : hr < 19 ? t('Good afternoon, {x}', { x: esc(first) }) : t('Good evening, {x}', { x: esc(first) });
  const n = ME.pending || 0, canScan = ME.role === 'accountant'; // dueño, PM y oficina ya tienen el botón verde flotante "Escanear"
  app.innerHTML = `<h1 class="hello">${hello}</h1>
    <div class="launch-top">
      <a class="launch-alert ${n ? 'has' : ''}" href="${BOSS() ? '#/revisar' : '#/panel'}"><span class="la-ic">${svg(n ? 'bell' : 'check')}</span><span><b>${n ? (n === 1 ? t('{n} thing to review', { n }) : t('{n} things to review', { n })) : t('All caught up')}</b><span class="small">${BOSS() ? (n ? t('See what needs you') : t('Nothing waiting for you')) : esc(PANEL_LABEL())} ›</span></span></a>
      ${canScan ? `<button type="button" class="launch-quick" data-scan>📷 <span>${t('Scan receipt')}</span></button>` : ''}
      ${BOSS() ? `<a class="launch-quick" href="#/hoy">📍 <span>${t('Today on jobs')}</span></a>` : ''}
    </div>
    <div class="launch-grid">${groups.map(g => `<a class="launch-tile" href="#/menu/${g.k}"><span class="lt-ic">${gIc(g)}</span><b>${esc(g.name)}</b></a>`).join('')}</div>
    <label class="launch-pref small"><input type="checkbox" data-pref ${homePref() === 'panel' ? 'checked' : ''}> ${t('When the app opens, show the full dashboard instead of this menu')}</label>`;
  const sc = $('[data-scan]', app); if (sc) sc.onclick = () => scanFlow(null, () => viewLauncher(app, ''));
  $('[data-pref]', app).onchange = e => { try { localStorage.setItem(HOME_PREF_KEY(), e.target.checked ? 'panel' : 'menu'); } catch { /* sin almacenamiento */ } toast(e.target.checked ? t('When it opens you\'ll see the full dashboard. The menu is still under ▦ Menu.') : t('When it opens you\'ll see this menu.')); };
}
// El panel de antes (todo el detalle), para cada papel.
// v2.47: "To review". Only what adds up to the Home number, by kind, most urgent first, each with its button.
// The list comes from the server (lib/toreview.js), the same one that gives the number, so they always match.
async function viewReview(app) {
  const r = await api('GET', '/api/review');
  ME.pending = r.total; renderNav();
  const reload = () => viewReview(app);
  const smsN = r.sms.reduce((a, x) => a + x.n, 0);
  const sec = (key, icon, title, hint, n) => { const el = document.createElement('section'); el.className = 'card rv-sec'; el.dataset.rv = key;
    el.innerHTML = `<div class="rv-h"><span class="rv-ic">${svg(icon)}</span><div><h2>${title} <span class="badge b-late">${n}</span></h2><p class="small muted">${hint}</p></div></div><div class="rv-body"></div>`;
    app.appendChild(el); return $('.rv-body', el); };
  app.innerHTML = `<div class="row between"><a class="btn sm" href="#/">‹ ${t('Start')}</a><a class="btn sm" href="#/panel">${t('Full summary')} ›</a></div>
    <h1 class="rv-title">${svg(r.total ? 'bell' : 'check')} ${t('To review')}</h1>
    <p class="muted">${r.total ? (r.total === 1 ? t('1 thing needs you. Most urgent first.') : t('{n} things need you. Most urgent first.', { n: r.total })) : t('All caught up: nothing is waiting for you.')}</p>`;
  if (r.approve.length) await changeRequestsCard(sec('approve', 'shield', t('Approve: the other owner asked'), t('Nothing changes until you approve it.'), r.approve.length), reload).catch(e => console.error(e));
  if (r.docs.length) {
    const box = sec('docs', 'money', t('Sub estimates & invoices'), t('Approve or turn them down. An approved invoice counts as a job expense.'), r.docs.length);
    const all = await api('GET', '/api/docs'), ids = new Set(r.docs), list = all.filter(d => ids.has(d.id));
    box.innerHTML = docRows(list, { showJob: true }); bindDocRows(box, all, reload);
  }
  if (r.scans.length) await ownerScansCard(sec('scans', 'camera', t('Receipts to finish'), t('Say which job each one goes to, or that it is company overhead.'), r.scans.length), reload).catch(e => console.error(e));
  if (r.notices.length) await ownerNoticesCard(sec('notices', 'cal', t('Subs answered a schedule notice'), t('Accept the new date, or dismiss it.'), r.notices.length), reload, { ids: r.notices }).catch(e => console.error(e));
  if (r.cases.length) {
    const WHY = { unread: t('New message'), late: t('Late, in your charge'), unread_late: t('New message · late') };
    const box = sec('cases', 'chat', t('Cases'), t('A new message, or late and in your charge.'), r.cases.length);
    box.innerHTML = r.cases.map(c => `<div class="rv-row" data-case="${c.id}"><div><b>${esc(c.title)}</b><div class="small muted">${esc(c.client_name || '')}</div></div><span class="badge ${c.why === 'unread' ? 'b-en_progreso' : 'b-late'}">${WHY[c.why]}</span><button class="sm">${t('Open#abrir')}</button></div>`).join('');
    $$('[data-case]', box).forEach(el => { el.onclick = () => openCase(Number(el.dataset.case), reload); });
  }
  if (r.sales.length) {
    const box = sec('sales', 'handshake', t('Clients to call'), t('New clients and follow-ups due today.'), r.sales.length);
    box.innerHTML = r.sales.map(c => `<a class="rv-row" href="#/obra/${c.id}"><div><b>${esc(c.client_name || '')}</b><div class="small muted">${c.why === 'new' ? t('New client') : t('Follow-up due {d}', { d: fdate(c.date) })}</div></div><span class="btn sm">${t('Open#abrir')}</span></a>`).join('');
  }
  if (smsN) {
    const box = sec('sms', 'phone', t('Text messages'), t('Messages that came in and nobody has read.'), smsN);
    box.innerHTML = r.sms.map(m => `<a class="rv-row" href="#/textos"><div><b>${esc(m.name || m.phone)}</b><div class="small muted">${m.n === 1 ? t('1 new message') : t('{n} new messages', { n: m.n })}</div></div><span class="btn sm">${t('Read')}</span></a>`).join('');
  }
  if (!r.approve.length && r.waiting) {
    const el = document.createElement('section'); el.className = 'card rv-wait'; app.appendChild(el);
    el.innerHTML = `<p class="small muted">⏳ ${r.waiting === 1 ? t('1 request of yours is waiting for the other owner. It is not yours to do.') : t('{n} requests of yours are waiting for the other owner. They are not yours to do.', { n: r.waiting })}</p><div class="rv-body"></div>`;
    await changeRequestsCard($('.rv-body', el), reload).catch(e => console.error(e));
  }
}

async function viewPanel(app) {
  const menuLink = () => { const a = document.createElement('a'); a.className = 'btn sm panel-menu'; a.href = '#/menu'; a.textContent = '▦ ' + t('Menu'); return a; };
  if (BOSS()) return viewHome(app, 'resumen');
  if (ME.role === 'sales') { await viewSalesHome(app); app.prepend(menuLink()); return planTodayCard(app).catch(e => console.error(e)); }
  await viewOffice(app); app.prepend(menuLink());
}
async function viewHome(app, tab) {
  const inner = segHeader(app, [['#/menu', '▦ ' + t('Menu'), 'menu'], ['#/panel', '📋 ' + t('Summary'), 'resumen'], ['#/hoy', '📍 ' + t('Today on jobs'), 'hoy']], tab);
  if (tab === 'hoy') return viewBoard(inner);
  await (ME.role === 'pm' ? viewPmHome(inner) : viewDashboard(inner));
  planTodayCard(inner).catch(e => console.error(e));
  historyTodayCard(inner).catch(e => console.error(e));
  if (ME.role === 'owner') docsAlertCard(inner).catch(e => console.error(e));
  draftsHomeCard(inner).catch(e => console.error(e));
  reviewHomeCard(inner).catch(e => console.error(e));
  if (ME.role === 'owner') mfaNagCard(inner);
  opinionsHomeCard(inner).catch(e => console.error(e));
}
async function viewMoney(app, tab) {
  const items = [['#/dinero/cuentas', '💵 ' + t('Accounts'), 'cuentas'], ['#/dinero/cobros', '🧾 ' + t('Billing'), 'cobros'], ['#/dinero/reportes', '📊 ' + t('Reports'), 'reportes'], ['#/dinero/subs', '📁 ' + t('Subs: paperwork and 1099'), 'subs'], ['#/dinero/publicidad', '📣 ' + t('Advertising'), 'publicidad'], ...(MOD('proyecciones') ? [['#/dinero/proyecciones', '🔮 ' + t('Projections'), 'proyecciones']] : [])];
  if (!items.some(i => i[2] === tab)) tab = 'cuentas';
  const inner = segHeader(app, items, tab);
  if (tab === 'cobros') return viewCollections(inner);
  if (tab === 'reportes') return viewReports(inner);
  if (tab === 'proyecciones') return viewForecast(inner);
  if (tab === 'subs') return viewPapers(inner);
  if (tab === 'publicidad') return viewMarketing(inner);
  return viewAccounts(inner);
}
async function modulesCard(app) {
  const m = await api('GET', '/api/settings/modules').catch(() => null); if (!m) return;
  const L = { horas: [t('Hours and payroll'), t('Hourly workers, overtime and weekly payroll.')], pm: [t('Project managers'), t('PM limits, requests and reports.')],
    proyecciones: [t('Projections'), t('Forecast for the coming months. Use it once you have 12 months of data in the app.')], agentes: [t('AI agents (Grok)'), t('Keys and connection for bots that read and write in the app.')],
    importar: [t('Import from Excel / Drive'), t('To bring in each job\'s workbooks. Turn it off when done.')] };
  const c = document.createElement('div'); c.className = 'card';
  c.innerHTML = `<h2>🧩 ${t('Modules for {x}', { x: esc(COMPANY.name) })}</h2><p class="small muted">${t('Turning a module off only removes it from the menu: the data stays and shows again when you turn it on. Each company has its own.')}</p>
    ${Object.keys(L).map(k => `<label class="check modrow"><input type="checkbox" data-mod="${k}" ${m[k] ? 'checked' : ''}> <span><b>${L[k][0]}</b><br><span class="small muted">${L[k][1]}</span></span></label>`).join('')}`;
  app.appendChild(c);
  $$('[data-mod]', c).forEach(x => { x.onchange = async () => {
    try { COMPANY.modules = await api('PUT', '/api/settings/modules', { [x.dataset.mod]: x.checked }); renderNav(); toast(t('Saved')); }
    catch (e) { x.checked = !x.checked; toast(e.message, true); }
  }; });
}

// =====================================================================
// PROPUESTA AL CLIENTE Y COBROS POR ETAPAS (pestaña de la obra, solo dueños)
// =====================================================================
const MS_ST = () => ({ pendiente: [t('Not started'), ''], por_cobrar: [t('Time to bill'), 'b-urg'], facturado: [t('Invoiced'), 'b-pendiente'], vencido: [t('Overdue'), 'b-late'], pagado: [t('Paid'), 'b-hecho'] });
const absUrl = u => location.origin + u;
async function tabProposal(box, d, { id, reload }) {
  const [p, b] = await Promise.all([api('GET', `/api/jobs/${id}/proposal`), api('GET', `/api/jobs/${id}/billing`)]);
  const again = () => tabProposal(box, d, { id, reload });
  const low = p.margin_pct != null && p.margin_pct < p.alert_pct;
  const pdfLinks = `<a class="btn sm" target="_blank" rel="noopener" href="/api/jobs/${id}/proposal/pdf?lang=es">📄 PDF ${t('Spanish')}</a> <a class="btn sm" target="_blank" rel="noopener" href="/api/jobs/${id}/proposal/pdf?lang=en">📄 PDF English</a>`;
  const schedEditor = () => `<div class="sched">${p.schedule.map((s, i) => `<div class="srow" data-i="${i}">
      <input data-k="label" value="${esc(s.label)}" placeholder="${t('Stage')}"><input data-k="pct" type="number" min="1" max="100" step="0.5" value="${s.pct}" style="max-width:90px"> <span>%</span>
      <select data-k="trigger"><option value="firma" ${s.trigger === 'firma' ? 'selected' : ''}>${t('At signing')}</option><option value="tarea" ${s.trigger === 'tarea' ? 'selected' : ''}>${t('When a task is done')}</option><option value="manual" ${s.trigger === 'manual' ? 'selected' : ''}>${t('I\'ll mark it')}</option></select>
      <select data-k="task_id" ${s.trigger === 'tarea' ? '' : 'hidden'}><option value="">—</option>${p.tasks.map(tk => `<option value="${tk.id}" ${tk.id === s.task_id ? 'selected' : ''}>${esc(taskTitle(tk.title))}</option>`).join('')}</select>
      <button class="sm danger" data-del title="${t('Remove')}">✕</button></div>`).join('')}</div>
    <div class="row between wrap"><span class="small" id="ssum"></span><span class="row"><button class="sm" id="sadd">${t('+ Stage')}</button><button class="sm primary" id="ssave">${t('Save schedule')}</button></span></div>`;
  const bindSched = () => {
    const rows = () => $$('.srow', box).map(r => ({ label: $('[data-k=label]', r).value, pct: Number($('[data-k=pct]', r).value), trigger: $('[data-k=trigger]', r).value, task_id: Number($('[data-k=task_id]', r).value) || null }));
    const sum = () => { const s = rows().reduce((a, r) => a + (r.pct || 0), 0); $('#ssum', box).innerHTML = Math.abs(s - 100) < 0.01 ? `✓ ${t('Adds up to 100%')}` : `<span class="neg">${t('Adds up to {x}%: must be 100%', { x: Math.round(s * 100) / 100 })}</span>`; };
    $$('.srow', box).forEach(r => {
      $('[data-k=trigger]', r).onchange = e => { $('[data-k=task_id]', r).hidden = e.target.value !== 'tarea'; };
      $('[data-k=pct]', r).oninput = sum;
      $('[data-del]', r).onclick = () => { p.schedule = rows().filter((_, i) => i !== Number(r.dataset.i)); $('#schedbox', box).innerHTML = schedEditor(); bindSched(); };
    });
    $('#sadd', box).onclick = () => { p.schedule = [...rows(), { label: '', pct: 0, trigger: 'manual' }]; $('#schedbox', box).innerHTML = schedEditor(); bindSched(); };
    $('#ssave', box).onclick = async () => { await act(() => api('PUT', `/api/jobs/${id}/proposal`, { schedule: rows() }), t('Saved')); again(); };
    sum();
  };
  if (!p.signed && !b.contracted) {
    box.innerHTML = `<div class="card"><div class="row between wrap"><div><h2 style="margin:0">📝 ${t('Client proposal')}</h2>
        <div class="small muted">${p.sent_at ? t('Sent on {d}.', { d: fdate(p.sent_at) }) : t('Not sent yet.')} ${p.changed_after_send ? `<b class="neg">${t('It changed after it was sent: send it again so the client signs the new version.')}</b>` : ''}</div></div>
        <div class="row wrap">${pdfLinks}<button class="primary" id="psend">📤 ${p.sent_at ? t('Send again') : t('Send to client')}</button></div></div>
      <div class="money-strip"><div><span>${t('Client price')}</span><b>${fmt(p.total_cents)}</b></div><div><span>${t('Estimated cost')}</span><b>${fmt(p.est_cost_cents)}</b></div>
        <div class="${low ? 'neg' : ''}"><span>${t('Estimated margin')}</span><b>${p.margin_pct == null ? '—' : p.margin_pct + '%'}</b></div></div>
      ${low ? `<p class="small neg">⚠️ ${t('Estimated margin is below {x}%. Check prices or costs before sending.', { x: p.alert_pct })}</p>` : ''}</div>
    <div class="card"><div class="row between"><h2 style="margin:0">${t('Line items (what the client sees, no costs)')}</h2><button class="sm primary" id="pl">${t('+ Line item')}</button></div>
      ${p.lines.length ? `<div class="table-wrap"><table><thead><tr><th>${t('Line item')}</th><th class="num">${t('Price')}</th><th class="num">${t('Est. cost')}</th><th class="num">%</th><th></th></tr></thead><tbody>
        ${p.lines.map(l => `<tr data-l="${l.id}"><td><b>${esc(l.trade)}</b>${l.description ? `<div class="small muted">${esc(l.description.slice(0, 160))}</div>` : ''}</td><td class="num">${fmt(l.sold_cents)}</td><td class="num muted">${l.est_cost_cents ? fmt(l.est_cost_cents) : '—'}</td>
          <td class="num ${l.margin_pct != null && l.margin_pct < p.alert_pct ? 'neg' : ''}">${l.est_cost_cents && l.margin_pct != null ? l.margin_pct + '%' : '—'}</td><td><button class="sm" data-ed>✎</button></td></tr>`).join('')}</tbody></table></div>`
        : `<p class="empty">${t('Add each thing you\'ll sell (patio cover, electrical, kitchen…) with its price and estimated cost.')}</p>`}</div>
    <div class="card"><h2>${t('Proposal text')}</h2>
      <div class="field"><label>${t('Project description')}</label><textarea id="pdesc" rows="3">${esc(p.job.description)}</textarea></div>
      <div class="field"><label>${t('Terms')}</label><textarea id="pterms" rows="4">${esc(p.terms)}</textarea></div>
      <div class="field" style="max-width:240px"><label>${t('Valid until')}</label><input type="date" id="pvalid" value="${esc(p.valid_until)}"></div>
      <button class="primary" id="ptsave">${t('Save text')}</button></div>
    <div class="card"><h2>${t('Payment schedule')}</h2><p class="small muted">${t('Each stage is a % of the contract. When it\'s reached (at signing, when a task is done, or when you mark it), the app tells you it\'s time to bill.')}</p><div id="schedbox">${schedEditor()}</div></div>`;
    $('#pl', box).onclick = () => lineDialog(id, null, again);
    $$('[data-l]', box).forEach(tr => { $('[data-ed]', tr).onclick = async () => { const all = await api('GET', `/api/jobs/${id}/lines`); lineDialog(id, all.lines.find(x => x.id === Number(tr.dataset.l)), again); }; });
    $('#ptsave', box).onclick = async () => { await act(() => api('PUT', `/api/jobs/${id}/proposal`, { description: $('#pdesc', box).value, terms: $('#pterms', box).value, valid_until: $('#pvalid', box).value }), t('Saved')); again(); };
    bindSched();
    $('#psend', box).onclick = async () => {
      if (low && !confirm(t('Estimated margin is below {x}%. Send it anyway?', { x: p.alert_pct }))) return;
      try {
        const r = await api('POST', `/api/jobs/${id}/proposal/send`);
        const url = absUrl(r.url);
        const msg = tl(r.client_lang || 'en', 'Hola {n}, aquí está su propuesta de {c} por {m}. Puede verla y firmarla aquí: {u}', { n: r.client_name, c: r.company, m: fmt(r.total_cents), u: url });
        sendDialog(t('Proposal ready to send'), url, r.client_phone, r.client_email, msg, t('Proposal from {c}', { c: r.company }));
        again();
      } catch (e) { toast(e.message, true); }
    };
    return;
  }
  const ST = MS_ST();
  box.innerHTML = `<div class="card"><div class="row between wrap"><div>${p.signed ? `<h2 style="margin:0">✅ ${t('Proposal signed')}</h2><div class="small muted">${t('Signed by {n} on {d}.', { n: esc(p.signed.name), d: fdayLocal(p.signed.at) })}</div>` : `<h2 style="margin:0">✅ ${t('Job contract')}</h2><div class="small muted">${t('From the approved estimate (Plans tab).')}</div>`}</div><div class="row wrap">${pdfLinks}${b.link ? `<button class="sm" id="cpl">🔗 ${t('Client link')}</button>` : ''}</div></div></div>
    <div class="card"><h2>💵 ${t('Billing by stage')}</h2>
      <div class="money-strip"><div><span>${t('Contract')}</span><b>${fmt(b.contract_cents)}</b></div>${b.cos_cents ? `<div><span>${t('Change orders')}</span><b>${fmt(b.cos_cents)}</b></div>` : ''}<div><span>${t('Paid')}</span><b>${fmt(b.paid_cents)}</b></div><div><span>${t('Balance')}</span><b>${fmt(b.balance_cents)}</b></div></div>
      <div class="table-wrap"><table><thead><tr><th>${t('Stage')}</th><th class="num">${t('Amount')}</th><th>${t('Status')}</th><th></th></tr></thead><tbody>
      ${b.milestones.map(m => `<tr data-m="${m.id}"><td><b>${esc(m.label)}</b> <span class="small muted">${m.pct}%</span>${m.cos_cents ? `<div class="small muted">${t('includes change orders: {x}', { x: fmt(m.cos_cents) })}</div>` : ''}
          <div class="small muted">${m.trigger === 'firma' ? t('At signing') : m.trigger === 'tarea' ? t('When done: {x}', { x: esc(taskTitle((p.tasks.find(x => x.id === m.task_id) || {}).title || '')) }) : t('I\'ll mark it')}</div></td>
        <td class="num">${fmt(m.amount_cents)}${m.covered_cents && m.status !== 'pagado' ? `<div class="small muted">${t('paid {x}', { x: fmt(m.covered_cents) })}</div>` : ''}</td>
        <td><span class="badge ${ST[m.status][1]}">${ST[m.status][0]}</span>${m.invoice_number ? `<div class="small muted">${esc(m.invoice_number)} · ${t('due {d}', { d: fdate(m.due_date) })}</div>` : ''}</td>
        <td class="nowrap">${m.status === 'pendiente' ? `<button class="sm" data-ready>${t('Ready to bill')}</button>` : ''}${!m.invoice_number && m.status !== 'pagado' ? `<button class="sm primary" data-inv>${t('Invoice')}</button>` : ''}
          ${m.invoice_number ? `<a class="btn sm" target="_blank" rel="noopener" href="/api/milestones/${m.id}/pdf?lang=es">PDF</a> <a class="btn sm" target="_blank" rel="noopener" href="/api/milestones/${m.id}/pdf?lang=en">EN</a>${m.status !== 'pagado' ? ` <button class="sm" data-resend>📤</button> <button class="sm link" data-void>${t('Void')}</button>` : ''}` : ''}</td></tr>`).join('')}</tbody></table></div>
      <p class="small muted">${t('Payments you record in "Client payments" are applied to the stages in order. Change orders are billed separately, each with its own invoice.')}</p>
      ${b.milestones.some(m => m.invoice_number) ? '' : `<details><summary class="small">${t('Change the payment schedule')}</summary><div id="schedbox">${schedEditor()}</div></details>`}</div>
    <div class="card"><div class="row between"><h2>🧾 ${t('Change orders: billing')}</h2><a class="btn sm" href="#/obra/${id}/cambios">${t('View change orders')}</a></div>
      ${b.change_orders.filter(c => c.status !== 'rechazado').length ? `<div class="table-wrap"><table><thead><tr><th>${t('Code')}</th><th class="num">${t('Amount')}</th><th>${t('Status')}</th><th>${t('Work')}</th><th></th></tr></thead><tbody>
        ${b.change_orders.filter(c => c.status !== 'rechazado').map(c => `<tr data-co="${c.id}"><td><b class="code">${esc(c.code)}</b><div class="small muted">${esc(c.description.slice(0, 90))}</div></td><td class="num">${fmt(c.price_cents)}${c.paid_cents && c.state !== 'cobrado' ? `<div class="small muted">${t('collected {x}', { x: fmt(c.paid_cents) })}</div>` : ''}</td>
          <td>${c.status === 'pendiente' ? `<span class="badge">${t('Waiting for the client')}</span>` : `<span class="badge ${(CO_STATE()[c.state] || CO_STATE().aprobado)[1]}">${(CO_STATE()[c.state] || CO_STATE().aprobado)[0]}</span>`}${c.invoice_number ? `<div class="small muted">${esc(c.invoice_number)}${c.state !== 'cobrado' && c.due_date ? ' · ' + t('due {d}', { d: fdate(c.due_date) }) : ''}</div>` : ''}</td>
          <td class="small">${c.done_at ? '✓ ' + t('Done#hecho') : '—'}</td>
          <td class="nowrap">${c.status === 'aprobado' && c.price_cents > 0 && !c.invoice_number && c.state !== 'cobrado' ? `<button class="sm primary" data-coinv>${t('Invoice')}</button>` : ''}${c.invoice_number ? `<a class="btn sm" target="_blank" rel="noopener" href="/api/changes/${c.id}/pdf?lang=es">PDF</a> <a class="btn sm" target="_blank" rel="noopener" href="/api/changes/${c.id}/pdf?lang=en">EN</a>` : ''}</td></tr>`).join('')}</tbody></table></div>
        <div class="money-strip small"><div><span>${t('Change orders to collect')}</span><b>${fmt(b.cos_unpaid_cents)}</b></div><div><span>${t('Waiting for the client')}</span><b>${b.cos_waiting} · ${fmt(b.cos_waiting_cents)}</b></div></div>` : `<p class="empty">${t('No change orders.')}</p>`}</div>`;
  $$('[data-coinv]', box).forEach(btn => { btn.onclick = () => coInvoiceDialog(b.change_orders.find(c => c.id === Number(btn.closest('tr').dataset.co)), again); });
  if ($('#schedbox', box)) bindSched();
  if ($('#cpl', box)) $('#cpl', box).onclick = () => navigator.clipboard && navigator.clipboard.writeText(absUrl(b.link)).then(() => toast(t('Copied')));
  const sendInv = (r, m) => {
    const url = absUrl(r.url);
    const msg = tl(r.client_lang || 'en', 'Hola {n}, le mandamos el invoice {i} de {c} por {m} ({e}), con vencimiento el {d}. Puede verlo aquí: {u}', { n: r.client_name, i: r.invoice_number, c: r.company, m: fmt(r.amount_cents), e: m.label, d: fdateIn(r.client_lang || 'en', r.due_date), u: url });
    sendDialog(t('Invoice {x} ready', { x: r.invoice_number }), url, r.client_phone, r.client_email, msg, `${r.company} · ${r.invoice_number}`);
  };
  $$('[data-m]', box).forEach(tr => {
    const m = b.milestones.find(x => x.id === Number(tr.dataset.m));
    const q = s => $(s, tr);
    if (q('[data-ready]')) q('[data-ready]').onclick = async () => { await act(() => api('POST', `/api/milestones/${m.id}/ready`), t('Done')); again(); };
    if (q('[data-inv]')) q('[data-inv]').onclick = async () => {
      const v = await formDialog({ title: t('Invoice: {x}', { x: m.label }), submit: t('Invoice'), intro: `<p><b>${fmt(m.amount_cents)}</b></p>`, fields: [{ name: 'due_days', label: t('Days to pay'), type: 'number', value: '7' }],
        onSubmit: v => api('POST', `/api/milestones/${m.id}/invoice`, v) });
      if (v) { again(); const r = await api('GET', `/api/jobs/${id}/billing`); const mm = r.milestones.find(x => x.id === m.id); sendInv({ ...p.job, client_lang: p.client_lang, url: r.link + `&inv=${m.id}`, invoice_number: mm.invoice_number, amount_cents: mm.amount_cents, due_date: mm.due_date, company: COMPANY.name }, mm); }
    };
    if (q('[data-resend]')) q('[data-resend]').onclick = () => sendInv({ ...p.job, client_lang: p.client_lang, url: b.link + `&inv=${m.id}`, invoice_number: m.invoice_number, amount_cents: m.amount_cents, due_date: m.due_date, company: COMPANY.name }, m);
    if (q('[data-void]')) q('[data-void]').onclick = async () => { if (!confirm(t('Void invoice {x}?', { x: m.invoice_number }))) return; await act(() => api('DELETE', `/api/milestones/${m.id}/invoice`), t('Done')); again(); };
  });
}
function sendDialog(title, url, phone, email, msg, subject) {
  const dlg = document.createElement('dialog');
  dlg.innerHTML = `<h2>${esc(title)}</h2><p class="small muted">${t('Send it to the client however you prefer:')}</p>
    <div class="card small mono" style="word-break:break-all">${esc(url)}</div>
    <div class="row wrap" style="gap:.4rem">${sendButtons(phone, msg, email, subject)}<button class="sm" data-cp>🔗 ${t('Copy link')}</button></div>
    <div class="foot"><button data-x class="primary">${t('Done')}</button></div>`;
  document.body.appendChild(dlg);
  $('[data-x]', dlg).onclick = () => { dlg.close(); dlg.remove(); };
  $('[data-cp]', dlg).onclick = () => navigator.clipboard && navigator.clipboard.writeText(url).then(() => toast(t('Copied')));
  dlg.showModal();
}
// Inicio del dueño: lo que toca cobrar y lo vencido.
async function billingDueCard(app) {
  const due = await api('GET', '/api/billing/due').catch(() => []);
  if (!due.length || !app.isConnected) return;
  const c = document.createElement('div'); c.className = 'card notices';
  c.innerHTML = `<h2>💵 ${t('Billing')}</h2>${due.map(m => `<div class="notice small"><a href="#/obra/${m.job_id}/${m.kind === 'co' ? 'cambios' : 'propuesta'}"><b>${esc(m.client_name)}</b></a> · ${m.kind === 'co' ? '🧾 ' : ''}${esc(m.label)} · <b>${fmt(m.amount_cents - m.covered_cents)}</b>${m.kind === 'co' && m.status === 'por_cobrar' ? ` <span class="small muted">${t('work done, not invoiced')}</span>` : ''}
    <span class="badge ${m.status === 'vencido' ? 'b-late' : 'b-urg'}">${m.status === 'vencido' ? t('Overdue since {d}', { d: fdate(m.due_date) }) : t('Time to bill')}</span></div>`).join('')}`;
  const anchor = app.children[2] || null; app.insertBefore(c, anchor);
}
// Portal del cliente: su calendario de pagos y sus invoices.
async function clientBillingCard(app, j) {
  const b = await api('GET', `/api/jobs/${j.id}/billing`).catch(() => null);
  if (!b || !b.contracted || !b.milestones.length || !app.isConnected) return;
  const ST = MS_ST(); ST.por_cobrar = [t('Due'), 'b-pendiente']; ST.facturado = [t('Due'), 'b-pendiente'];
  const c = document.createElement('div'); c.className = 'card';
  c.innerHTML = `<h2>${t('Payment schedule')}</h2><table><tbody>${b.milestones.map(m => `<tr><td><b>${esc(m.label)}</b> <span class="small muted">${m.pct}%</span>${m.invoice_number && m.status !== 'pagado' ? `<div class="small muted">${t('due {d}', { d: fdate(m.due_date) })}</div>` : ''}</td>
    <td class="num">${fmt(m.amount_cents)}</td><td>${m.status === 'pendiente' ? '' : `<span class="badge ${ST[m.status][1]}">${ST[m.status][0]}</span>`}</td>
    <td>${m.invoice_number ? `<a class="btn sm" target="_blank" rel="noopener" href="/api/milestones/${m.id}/pdf?lang=${LANG}">${esc(m.invoice_number)}</a>` : ''}</td></tr>`).join('')}</tbody></table>`;
  const portal = $('.portal', app); if (portal) portal.insertBefore(c, portal.lastElementChild);
}

// =====================================================================
// PAPELES DE LOS SUBS: W-9, seguro, lien waivers y 1099 (Dinero → Subs: papeles y 1099)
// =====================================================================
const TAXC = () => ({ individual: t('Individual (sole proprietor)'), llc: t('LLC'), llc_corp: t('LLC taxed as a corporation'), corp: t('Corporation (C or S)'), otro: t('Other') });
const LWK = () => ({ cond_parcial: t('Conditional, progress payment'), incond_parcial: t('Unconditional, progress payment'), cond_final: t('Conditional, final payment'), incond_final: t('Unconditional, final payment') });
const COI_B = () => ({ ok: ['✓', 'b-hecho'], por_vencer: [t('Expires soon'), 'b-pendiente'], vencido: [t('Overdue'), 'b-late'], falta: [t('Missing'), ''] });
async function viewPapers(box, year) {
  const r = await api('GET', `/api/papers${year ? '?year=' + year : ''}`);
  const y = Number(r.year), CB = COI_B();
  box.innerHTML = `<div class="card"><div class="row between wrap"><div><h2 style="margin:0">📁 ${t('Sub paperwork')}</h2>
      <div class="small muted">${t('W-9, insurance with expiration, lien waivers for each payment and what to report on 1099.')}</div></div>
      <div class="row"><button class="sm" data-y="${y - 1}">‹</button><b>${y}</b><button class="sm" data-y="${y + 1}">›</button><a class="btn sm" href="/api/papers-1099?year=${y}">⬇ ${t('1099 report (CSV)')}</a></div></div>
    <p class="small muted">${t('1099-NEC: for each non-corporation sub paid {x} or more in {y}. Confirm with your accountant.', { x: fmt0(r.threshold_cents), y })}</p>
    ${r.people.length ? `<div class="table-wrap"><table><thead><tr><th>${t('Sub')}</th><th>W-9</th><th>${t('Insurance')}</th><th class="num">${t('Paid in {y}', { y })}</th><th>1099</th><th>${t('Lien waivers')}</th><th></th></tr></thead><tbody>
      ${r.people.map(p => `<tr data-k="${esc(p.key)}" class="${p.active ? '' : 'muted'}"><td><b>${esc(p.name)}</b>${p.trade ? `<div class="small muted">${esc(p.trade)}</div>` : ''}</td>
        <td>${p.w9 ? `<span class="badge b-hecho">✓</span><div class="small muted">${esc(TAXC()[p.tax_class] || '')}</div>` : `<span class="badge ${p.needs_1099 ? 'b-late' : ''}">${t('Missing')}</span>`}</td>
        <td><span class="badge ${CB[p.coi][1]}">${CB[p.coi][0]}</span>${p.coi_expires ? `<div class="small muted">${t('due {d}', { d: fdate(p.coi_expires) })}</div>` : ''}</td>
        <td class="num">${fmt0(p.paid_year_cents)}</td><td>${p.needs_1099 ? `<span class="badge b-pendiente">${t('Yes')}</span>` : '—'}</td>
        <td>${p.payments ? (p.missing_waivers ? `<span class="neg small">${t('{n} of {m} missing', { n: p.missing_waivers, m: p.payments })}</span>` : `<span class="badge b-hecho">✓ ${p.payments}</span>`) : '—'}</td>
        <td><button class="sm" data-open>${t('Open#abrir')}</button></td></tr>`).join('')}</tbody></table></div>`
      : `<p class="empty">${t('When you add subs to your jobs, they show up here.')}</p>`}
    <p class="small muted">${t('Official forms:')} <a href="${r.links.w9}" target="_blank" rel="noopener">W-9 (IRS)</a> · <a href="${r.links.lien_forms}" target="_blank" rel="noopener">${t('Texas lien waivers (Property Code 53.284)')}</a>. ${t('In Texas a waiver is only valid if it uses those forms as written: print them, have the sub sign, and upload them here.')}</p></div>`;
  $$('[data-y]', box).forEach(b => { b.onclick = () => viewPapers(box, b.dataset.y); });
  $$('[data-open]', box).forEach(b => { b.onclick = () => paperDialog(b.closest('tr').dataset.k, () => viewPapers(box, r.year)); });
}
async function paperDialog(key, after) {
  const p = await api('GET', `/api/papers/${encodeURIComponent(key)}`);
  const dlg = document.createElement('dialog'); dlg.className = 'wide';
  const fileLink = (n, label) => n ? `<a target="_blank" rel="noopener" href="/api/papers-file/${encodeURIComponent(n)}">📎 ${label}</a>` : '';
  const CB = COI_B();
  dlg.innerHTML = `<div class="row between"><h2 style="margin:0">${esc(p.name)}</h2><button class="sm" data-x>✕</button></div>
    <div class="grid two" style="margin-top:.6rem">
      <form class="card" id="pw9"><h3>W-9</h3><p class="small">${p.w9_file ? `✓ ${t('Received on {d}', { d: fdate(p.w9_date) })} · ${fileLink(p.w9_file, t('View'))}` : `<span class="neg">${t('W-9 missing')}</span>`}</p>
        <div class="field"><label>${t('Business type (W-9 box 3)')}</label><select name="tax_class"><option value="">—</option>${Object.entries(TAXC()).map(([k, l]) => `<option value="${k}" ${k === p.tax_class ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
        <div class="field"><label>${p.w9_file ? t('Replace W-9 (photo or PDF)') : t('Upload W-9 (photo or PDF)')}</label><input type="file" name="w9" accept="image/*,application/pdf"></div>
        <button class="primary sm">${t('Save')}</button></form>
      <form class="card" id="pcoi"><h3>${t('Insurance (certificate)')}</h3><p class="small"><span class="badge ${CB[p.coi][1]}">${CB[p.coi][0]}</span> ${fileLink(p.coi_file, t('View certificate'))}</p>
        <div class="field"><label>${t('Expires on')}</label><input type="date" name="coi_expires" value="${esc(p.coi_expires)}"></div>
        <div class="field"><label>${t('Insurance company')}</label><input name="coi_carrier" value="${esc(p.coi_carrier)}"></div>
        <div class="field"><label>${t('Certificate (photo or PDF)')}</label><input type="file" name="coi" accept="image/*,application/pdf"></div>
        <button class="primary sm">${t('Save')}</button></form></div>
    <div class="card"><h3>${t('Payments and lien waivers')}</h3>${p.payments.length ? `<table class="small"><tbody>${p.payments.map(x => `<tr data-p="${x.id}"><td class="nowrap">${fdate(x.date)}</td><td>${esc(x.client_name)}</td><td class="num">${fmt(x.amount_cents)}</td>
      <td>${x.waiver ? `✓ ${esc(LWK()[x.waiver.kind])} · ${fileLink(x.waiver.file, t('View'))}` : `<button class="sm" data-lw>${t('Upload waiver')}</button>`}</td></tr>`).join('')}</tbody></table>` : `<p class="empty small">${t('No payments to this sub yet.')}</p>`}</div>
    <div class="foot"><button data-x class="primary">${t('Done')}</button></div>`;
  document.body.appendChild(dlg);
  const close = () => { dlg.close(); dlg.remove(); after(); };
  $$('[data-x]', dlg).forEach(b => { b.onclick = close; });
  const file = async inp => inp.files[0] ? readDocFile(inp.files[0]) : undefined;
  $('#pw9', dlg).onsubmit = async e => { e.preventDefault(); const f = e.target; try { await api('PUT', `/api/papers/${encodeURIComponent(key)}`, { tax_class: f.tax_class.value, w9: await file(f.w9) }); toast(t('Saved')); dlg.close(); dlg.remove(); paperDialog(key, after); } catch (err) { toast(err.message, true); } };
  $('#pcoi', dlg).onsubmit = async e => { e.preventDefault(); const f = e.target; try { await api('PUT', `/api/papers/${encodeURIComponent(key)}`, { coi_expires: f.coi_expires.value, coi_carrier: f.coi_carrier.value, coi: await file(f.coi) }); toast(t('Saved')); dlg.close(); dlg.remove(); paperDialog(key, after); } catch (err) { toast(err.message, true); } };
  $$('[data-lw]', dlg).forEach(b => { b.onclick = async () => {
    const id = Number(b.closest('tr').dataset.p);
    const v = await formDialog({ title: t('Lien waiver'), submit: t('Save'), intro: `<p class="small">${t('Upload the waiver signed by the sub, on the official Texas form.')}</p>`, fields: [
      { name: 'kind', label: t('Type'), type: 'select', value: 'incond_parcial', options: Object.entries(LWK()) },
      { name: 'file', label: t('Signed waiver (photo or PDF)'), type: 'doc', required: true }],
      onSubmit: v => api('POST', `/api/papers/${encodeURIComponent(key)}/waivers`, { sub_payment_id: id, kind: v.kind, file: v.file }) });
    if (v) { toast(t('Saved')); dlg.close(); dlg.remove(); paperDialog(key, after); }
  }; });
  dlg.showModal();
}
async function papersAlertCard(app) {
  const a = await api('GET', '/api/papers-alerts').catch(() => []);
  if (!a.length || !app.isConnected) return;
  const c = document.createElement('div'); c.className = 'card notices';
  c.innerHTML = `<div class="row between"><h2>📁 ${t('Sub paperwork#papeles-de-subs')}</h2><a class="btn sm" href="#/dinero/subs">${t('View')}</a></div>${a.map(x => `<div class="notice small"><b>${esc(x.name)}</b> · ${x.kind === 'w9' ? t('W-9 missing (already paid {x} this year)', { x: fmt0(x.paid_cents) }) : x.kind === 'vencido' ? `<span class="neg">${t('insurance expired on {d}', { d: fdate(x.date) })}</span>` : t('insurance expires on {d}', { d: fdate(x.date) })}</div>`).join('')}`;
  app.insertBefore(c, app.children[2] || null);
}

// =====================================================================
// PUBLICIDAD: costo por cliente ganado (Dinero → Publicidad)
// =====================================================================
async function viewMarketing(box, months = 6) {
  const r = await api('GET', `/api/marketing?months=${months}`);
  const T = r.totals;
  box.innerHTML = `<div class="card"><div class="row between wrap"><div><h2 style="margin:0">📣 ${t('Which advertising brings clients?')}</h2>
      <div class="small muted">${t('Record what you spend each month on each channel. The app matches it with that channel\'s leads, estimates and sales.')}</div></div>
      <div class="row"><select id="mm" style="width:auto">${[3, 6, 12, 24].map(n => `<option value="${n}" ${n === r.months ? 'selected' : ''}>${t('Last {n} months', { n })}</option>`).join('')}</select><button class="primary" id="addsp">${t('+ Advertising cost')}</button></div></div>
    <div class="money-strip"><div><span>${t('Spent')}</span><b>${fmt0(T.spend_cents)}</b></div><div><span>${t('Leads')}</span><b>${T.leads}</b></div><div><span>${t('Sales won')}</span><b>${T.won} · ${fmt0(T.won_cents)}</b></div>
      <div><span>${t('Cost per client won')}</span><b>${T.won && T.spend_cents ? fmt0(Math.round(T.spend_cents / T.won)) : '—'}</b></div></div>
    ${r.rows.length ? `<div class="table-wrap"><table><thead><tr><th>${t('Channel')}</th><th class="num">${t('Spent')}</th><th class="num">${t('Leads')}</th><th class="num">${t('Estimates')}</th><th class="num">${t('Won')}</th><th class="num">${t('Sold')}</th><th class="num">${t('Cost per lead')}</th><th class="num">${t('Cost per sale')}</th><th class="num">${t('Return')}</th></tr></thead><tbody>
      ${r.rows.map(c => `<tr><td><b>${esc(t(c.channel))}</b></td><td class="num">${c.spend_cents ? fmt0(c.spend_cents) : '—'}</td><td class="num">${c.leads}</td><td class="num">${c.sent}</td><td class="num">${c.won}${c.close_pct != null ? `<div class="small muted">${c.close_pct}%</div>` : ''}</td>
        <td class="num">${fmt0(c.won_cents)}</td><td class="num">${c.cost_per_lead_cents != null ? fmt0(c.cost_per_lead_cents) : '—'}</td><td class="num"><b>${c.cost_per_won_cents != null ? fmt0(c.cost_per_won_cents) : '—'}</b></td>
        <td class="num ${c.return_x != null && c.return_x < 1 ? 'neg' : ''}">${c.return_x != null ? c.return_x + '×' : '—'}</td></tr>`).join('')}</tbody></table></div>`
      : `<p class="empty">${t('No data yet. Record what you spent this month and set where each lead came from.')}</p>`}
    <p class="small muted">${t('Return = sales divided by spend (3× means each $1 brought $3 in sales). Referrals cost almost nothing: nurture them with the review request when each job ends.')}</p></div>
    ${r.spends.length ? `<div class="card"><h3>${t('Recorded costs')}</h3><table class="small"><tbody>${r.spends.map(s => `<tr><td>${esc(s.month)}</td><td>${esc(t(s.channel))}</td><td class="num">${fmt0(s.amount_cents)}</td><td class="muted">${esc(s.note)}</td><td><button class="sm link" data-dsp="${s.id}">✕</button></td></tr>`).join('')}</tbody></table></div>` : ''}`;
  $('#mm', box).onchange = e => viewMarketing(box, Number(e.target.value));
  const now = new Date(); const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  $('#addsp', box).onclick = async () => { if (await formDialog({ title: t('Advertising cost'), fields: [
    { name: 'month', label: t('Month'), type: 'month', value: ym, required: true },
    { name: 'channel', label: t('Channel'), type: 'select', value: 'Google', options: r.channels_known.map(c => [c, t(c)]) },
    { name: 'amount_cents', label: t('Amount ($)'), type: 'money', required: true }, { name: 'note', label: t('Note') }],
    onSubmit: v => api('POST', '/api/marketing/spend', v) })) { toast(t('Saved')); viewMarketing(box, months); } };
  $$('[data-dsp]', box).forEach(b => { b.onclick = async () => { await act(() => api('DELETE', `/api/marketing/spend/${b.dataset.dsp}`), t('Deleted')); viewMarketing(box, months); }; });
}

// =====================================================================
// CIERRE DE OBRA: pendientes finales y firma de entrega del cliente (pestaña Tareas, dueños)
// =====================================================================
async function closeoutCard(box, jobId) {
  // v2.40: antes de entregar, recordar llenar "Lo que se usó" si está vacía.
  api('GET', `/api/jobs/${jobId}/used`).then(r => api('GET', `/api/jobs/${jobId}/materials`).then(m => {
    if ((r.items || []).length || (m || []).length) return;
    const w = document.createElement('div'); w.className = 'card warn-card';
    w.innerHTML = `📋 <b>${t('The what-was-used sheet is empty.')}</b> ${t('Before handing over, note the stain, shingles, lights… for when the client asks or you need to come back.')} <a href="#/obra/${jobId}/materiales">${t('Fill it in now')} ›</a>`;
    box.appendChild(w); })).catch(() => {});
  const r = await api('GET', `/api/jobs/${jobId}/closeout-list`).catch(() => null);
  if (!r || !box.isConnected) return;
  const c = document.createElement('div'); c.className = 'card';
  const open = r.items.filter(i => i.status !== 'hecho').length;
  c.innerHTML = `<div class="row between wrap"><h2 style="margin:0">🏁 ${t('Job handover')}</h2>${r.signed ? `<span class="badge b-hecho">✓ ${t('Signed by {n} on {d}', { n: esc(r.signed.name), d: fdayLocal(r.signed.at) })}</span>` : `<button class="sm" id="pnew">${t('+ Item')}</button>`}</div>
    <p class="small muted">${t('Before handover, list what\'s left (touch-ups, cleanup, a bulb). When everything is done, ask for the client\'s signature: the job is completed, the warranty starts and the client is asked for a review.')}</p>
    ${r.items.length ? `<ul class="punch">${r.items.map(i => `<li data-p="${i.id}"><label class="check"><input type="checkbox" ${i.status === 'hecho' ? 'checked' : ''} ${r.signed ? 'disabled' : ''}> <span>${esc(i.text)}</span></label>${r.signed ? '' : `<button class="sm link" data-del>✕</button>`}</li>`).join('')}</ul>` : `<p class="empty small">${t('No items listed.')}</p>`}
    ${r.signed ? `<p><a class="btn sm" target="_blank" rel="noopener" href="/api/jobs/${jobId}/closeout-signature">✍️ ${t('View signature')}</a></p>` : `<button class="primary" id="preq" ${open ? 'disabled' : ''}>✍️ ${r.requested ? t('Send the handover signature again') : t('Ask client to sign handover')}</button>${open ? ` <span class="small muted">${t('{n} items left', { n: open })}</span>` : ''}`}`;
  box.appendChild(c);
  const again = () => { c.remove(); closeoutCard(box, jobId); };
  if ($('#pnew', c)) $('#pnew', c).onclick = async () => { if (await formDialog({ title: t('Handover item'), fields: [{ name: 'text', label: t('What\'s left'), required: true }], onSubmit: v => api('POST', `/api/jobs/${jobId}/punch`, v) })) again(); };
  $$('[data-p]', c).forEach(li => {
    const cb = $('input', li); if (cb) cb.onchange = async () => { await api('PUT', `/api/punch/${li.dataset.p}`, { status: cb.checked ? 'hecho' : 'pendiente' }).catch(e => toast(e.message, true)); again(); };
    const del = $('[data-del]', li); if (del) del.onclick = async () => { await act(() => api('DELETE', `/api/punch/${li.dataset.p}`), t('Deleted')); again(); };
  });
  if ($('#preq', c)) $('#preq', c).onclick = async () => {
    try {
      const q = await api('POST', `/api/jobs/${jobId}/closeout-request`);
      const url = absUrl(q.url);
      sendDialog(t('Handover signature ready to send'), url, q.client_phone, q.client_email,
        tl(q.client_lang || 'en', 'Hola {n}, terminamos su proyecto. Por favor revíselo y firme la entrega aquí: {u} ¡Gracias por elegir a {c}!', { n: q.client_name, u: url, c: q.company }), `${q.company}`);
      again();
    } catch (e) { toast(e.message, true); }
  };
}

// =====================================================================
// v2.15 PLANTILLAS DE TAREAS (editables por tipo de obra) · SCHEDULE · LIMPIAR TAREAS
// =====================================================================
async function loadTemplates() { return api('GET', '/api/task-templates'); }
// Opciones de "Tareas" al crear una obra, según el tipo de proyecto.
function templateOptions(T, type) {
  const mine = T.saved.filter(x => x.project_type === type), others = T.saved.filter(x => x.project_type !== type);
  const def = mine.find(x => x.is_default);
  return { value: def ? String(def.id) : 'blank', options: [
    ...mine.map(x => [String(x.id), `📋 ${x.name}${x.is_default ? ' ★' : ''} (${t('{n} tasks', { n: x.tasks.length })})`]),
    ['base', `💡 ${t('App\'s suggested template')} (${t('{n} tasks', { n: (T.suggested.find(s => s.project_type === type) || { tasks: [] }).tasks.length })})`],
    ['blank', `⬜ ${t('Blank: I\'ll add them or import the SCHEDULE later')}`],
    ...others.map(x => [String(x.id), `📋 ${x.name} · ${typeLabel(x.project_type)}`]),
  ] };
}

async function viewTemplates(app) {
  const T = await loadTemplates();
  const can = ME.role === 'owner' && !ME.is_agent;
  const byType = CAT.projectTypes.map(p => ({ p, saved: T.saved.filter(x => x.project_type === p.key), sug: T.suggested.find(s => s.project_type === p.key) }));
  app.innerHTML = `<div class="row between wrap"><h1>📋 ${t('Task templates')}</h1>${can ? `<button class="primary" id="ntpl">${t('+ New template')}</button>` : ''}</div>
    <p class="muted small" style="margin-top:-.4rem">${t('You pick the template when you create a job. The one marked ★ is preselected for that job type. Tasks are no longer added automatically.')}</p>
    ${byType.map(({ p, saved, sug }) => `<div class="card tpl-type"><div class="row between wrap"><h2 style="margin:0">${esc(L(p))}</h2>
      ${can && sug ? `<button class="sm" data-sug="${p.key}">💡 ${t('Start from the suggested one')}</button>` : ''}</div>
      ${saved.length ? saved.map(x => `<div class="tpl-row" data-id="${x.id}"><div><b>${esc(x.name)}</b>${x.is_default ? ` <span class="badge b-hecho">★ ${t('Default')}</span>` : ''}
        <div class="small muted">${t('{n} tasks', { n: x.tasks.length })}: ${esc(x.tasks.slice(0, 6).map(k => k.title).join(' · '))}${x.tasks.length > 6 ? ' …' : ''}</div></div>
        ${can ? `<div class="row"><button class="sm" data-ed>✎ ${t('Edit')}</button><button class="sm" data-dup>${t('Duplicate')}</button>${x.is_default ? '' : `<button class="sm" data-def>★</button>`}<button class="sm danger" data-del>✕</button></div>` : ''}</div>`).join('')
        : `<p class="small muted">${t('No template of your own. When you create the job you can use the app\'s suggested one ({n} tasks) or leave it blank.', { n: sug ? sug.tasks.length : 0 })}</p>`}
    </div>`).join('')}`;
  const reload = () => viewTemplates(app);
  if (!can) return;
  $('#ntpl').onclick = async () => { if (await templateEditor({ name: '', project_type: 'patio_cover', tasks: [{ title: '', days: 1 }] })) reload(); };
  $$('[data-sug]', app).forEach(b => b.onclick = async () => { const s = T.suggested.find(x => x.project_type === b.dataset.sug);
    if (await templateEditor({ name: s.name + ' — ' + (COMPANY.short || COMPANY.name || ''), project_type: s.project_type, tasks: s.tasks.map(x => ({ ...x })), is_default: !T.saved.some(x => x.project_type === s.project_type) })) reload(); });
  $$('.tpl-row', app).forEach(el => {
    const x = T.saved.find(y => y.id === Number(el.dataset.id));
    $('[data-ed]', el).onclick = async () => { if (await templateEditor(x)) reload(); };
    $('[data-dup]', el).onclick = async () => { if (await templateEditor({ ...x, id: undefined, is_default: false, name: x.name + ' (2)', tasks: x.tasks.map(k => ({ ...k })) })) reload(); };
    const df = $('[data-def]', el); if (df) df.onclick = () => act(() => api('PUT', `/api/task-templates/${x.id}`, { is_default: true })).then(reload);
    $('[data-del]', el).onclick = async () => { if (await confirmDialog(t('Delete the template “{x}”? Jobs that already use it don\'t change.', { x: x.name }))) act(() => api('DELETE', `/api/task-templates/${x.id}`)).then(reload); };
  });
}

// Editor: nombre, tipo, por defecto y la lista de tareas (días, oficio, inspección), con pegar varias de un jalón.
function templateEditor(tpl) {
  return new Promise(resolve => {
    let rows = tpl.tasks.map(x => ({ title: x.title || '', days: x.days || 1, trade: x.inspection ? '' : (tradeKey(x.trade) || guessTrade(x.title)), inspection: !!x.inspection, notes: x.notes || '' }));
    const dlg = document.createElement('dialog'); dlg.className = 'wide';
    const read = () => $$('.te-row', dlg).forEach(el => { const x = rows[Number(el.dataset.i)];
      $$('[data-k]', el).forEach(inp => { const k = inp.dataset.k; x[k] = inp.type === 'checkbox' ? inp.checked : k === 'days' ? Math.max(1, Number(inp.value) || 1) : inp.value; }); });
    const head = { name: tpl.name, project_type: tpl.project_type, is_default: !!tpl.is_default };
    const readHead = () => { head.name = $('#tn', dlg).value; head.project_type = $('#tt', dlg).value; head.is_default = $('#td', dlg).checked; };
    const draw = () => {
      dlg.innerHTML = `<div class="pe"><h2 style="margin:0">${tpl.id ? t('Edit template') : t('New template')}</h2><div class="error"></div>
        <div class="row wrap"><label class="small" style="flex:2">${t('Name')}<input id="tn" value="${esc(head.name)}" placeholder="${t('E.g. Patio cover with shingle roof')}"></label>
          <label class="small" style="flex:1">${t('Job type')}<select id="tt">${CAT.projectTypes.map(p => `<option value="${p.key}" ${p.key === head.project_type ? 'selected' : ''}>${esc(L(p))}</option>`).join('')}</select></label>
          <label class="check small"><input type="checkbox" id="td" ${head.is_default ? 'checked' : ''}> ★ ${t('Default for this type')}</label></div>
        <div class="pe-rows">${rows.map((x, i) => `<div class="te-row" data-i="${i}"><span class="n">${i + 1}</span>
          <input data-k="title" value="${esc(x.title)}" placeholder="${t('Task')}" aria-label="${t('Task')}">
          <label class="small">${t('Days')}<input data-k="days" type="number" min="1" max="60" value="${x.days}"></label>
          <select data-k="trade" aria-label="${t('Trade')}"><option value="">${x.inspection ? t('— inspection —') : t('— trade —')}</option>${TRADES().map(([k, l]) => `<option value="${k}" ${k === x.trade ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
          <label class="check small"><input type="checkbox" data-k="inspection" ${x.inspection ? 'checked' : ''}> ${t('Inspection')}</label>
          <span class="row"><button type="button" class="sm" data-up aria-label="${t('Upload')}">↑</button><button type="button" class="sm" data-dn aria-label="${t('Move down')}">↓</button><button type="button" class="sm danger" data-rm aria-label="${t('Delete')}">✕</button></span></div>`).join('')}</div>
        <div class="row wrap"><button type="button" class="sm" id="addr">${t('+ Add task')}</button><button type="button" class="sm" id="paste">📋 ${t('Paste several (one per line)')}</button></div>
        <div class="foot"><button type="button" data-x>${t('Cancel')}</button><button class="primary" type="button" id="sv">${t('Save template')}</button></div></div>`;
      $$('.te-row', dlg).forEach(el => { const i = Number(el.dataset.i);
        $('[data-up]', el).onclick = () => { read(); readHead(); if (i > 0) [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; draw(); };
        $('[data-dn]', el).onclick = () => { read(); readHead(); if (i < rows.length - 1) [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]]; draw(); };
        $('[data-rm]', el).onclick = () => { read(); readHead(); rows.splice(i, 1); draw(); }; });
      $('#addr', dlg).onclick = () => { read(); readHead(); rows.push({ title: '', days: 1, trade: '', inspection: false, notes: '' }); draw(); const l = $$('.te-row [data-k="title"]', dlg).at(-1); if (l) l.focus(); };
      $('#paste', dlg).onclick = async () => { read(); readHead();
        const v = await formDialog({ title: t('Paste several tasks'), fields: [{ name: 'txt', label: t('One task per line (you can copy them from the Google sheet)'), type: 'textarea', required: true }], submit: t('Add') , onSubmit: async () => {} });
        if (v) { rows = rows.filter(x => x.title.trim()); v.txt.split('\n').map(l => l.split('\t').find(c => c.trim()) || '').map(l => l.trim()).filter(Boolean)
          .forEach(l => rows.push({ title: l.slice(0, 200), days: 1, trade: /inspec/i.test(l) ? '' : guessTrade(l), inspection: /inspec/i.test(l), notes: '' })); draw(); } };
      $('[data-x]', dlg).onclick = () => close(false);
      $('#sv', dlg).onclick = async () => {
        read(); readHead();
        const tasks = rows.filter(x => x.title.trim());
        if (!head.name.trim()) { $('.error', dlg).textContent = t('Missing: {x}', { x: t('Name') }); return; }
        if (!tasks.length) { $('.error', dlg).textContent = t('The template has no tasks'); return; }
        try { await api(tpl.id ? 'PUT' : 'POST', tpl.id ? `/api/task-templates/${tpl.id}` : '/api/task-templates', { ...head, tasks }); toast(t('Template saved')); close(true); }
        catch (err) { $('.error', dlg).textContent = err.message; }
      };
    };
    const close = v => { dlg.close(); dlg.remove(); resolve(v); };
    dlg.addEventListener('cancel', e => { e.preventDefault(); close(false); });
    document.body.appendChild(dlg); draw(); dlg.showModal();
  });
}

// Importar el SCHEDULE de la hoja de la obra: pegarlo de Google Sheets o subir el .xlsx. Vista previa antes de guardar.
async function scheduleImportDialog(d, { id, reload }) {
  const dlg = document.createElement('dialog'); dlg.className = 'wide';
  let input = null, pv = null;
  const close = () => { dlg.close(); dlg.remove(); };
  const step1 = () => {
    dlg.innerHTML = `<form method="dialog" novalidate><h2>📥 ${t('Import the job SCHEDULE')}</h2><div class="error"></div>
      <div class="intro small">${t('In the job sheet open the SCHEDULE tab, select from the headers (TASK NAME, STATUS, START PLANNED…) down to the last task, copy it and paste it here. You can also upload the whole workbook as .xlsx.')}</div>
      <div class="fields"><div class="field full"><label>${t('Paste here')}</label><textarea id="sx" rows="8" placeholder="TRADE ID	TASK NAME	STATUS	START PLANNED	END PLANNED…"></textarea></div>
        <div class="field full"><label>${t('Or upload the Excel file (.xlsx)')}</label><input type="file" id="sf" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></div></div>
      <div class="foot"><button type="button" data-x>${t('Cancel')}</button><button class="primary" type="submit">${t('Preview')}</button></div></form>`;
    $('[data-x]', dlg).onclick = close;
    $('form', dlg).onsubmit = async e => { e.preventDefault();
      try { const f = $('#sf', dlg).files[0]; input = f ? { file: await readAnyFile(f) } : { text: $('#sx', dlg).value };
        pv = await api('POST', `/api/jobs/${id}/schedule/preview`, input); step2(); } catch (err) { $('.error', dlg).textContent = err.message; } };
  };
  const ST = TASK_STATUS();
  const step2 = () => {
    dlg.innerHTML = `<div class="pe"><h2 style="margin:0">${t('Review what will be imported')}</h2><div class="error"></div>
      <div class="pe-rows">${pv.tasks.map((x, i) => `<label class="sch-row ${x.exists ? 'muted' : ''}"><input type="checkbox" data-i="${i}" ${x.exists ? '' : 'checked'}>
        <span><b>${esc(x.title)}</b><span class="small muted"> ${[x.code && (x.line ? '🔗 ' : '') + esc(x.code), ST[x.status], x.planned_date && dateRange(x), x.exists && t('already on the job')].filter(Boolean).join(' · ')}</span></span></label>`).join('')}</div>
      ${pv.current ? `<div class="field"><label>${t('The {n} tasks the job already has', { n: pv.current })}</label><select id="sm">
        <option value="replace">${t('Replace: remove the {n} that haven\'t been used (no photos, notices or progress)', { n: pv.removable })}</option>
        <option value="add">${t('Keep them and add these at the end')}</option></select></div>` : ''}
      <div class="foot"><button type="button" id="bk" style="margin-right:auto">← ${t('Back#volver')}</button><button type="button" data-x>${t('Cancel')}</button><button class="primary" type="button" id="go">${t('Import')}</button></div></div>`;
    $('[data-x]', dlg).onclick = close; $('#bk', dlg).onclick = step1;
    $('#go', dlg).onclick = async () => {
      const skip = $$('[data-i]', dlg).filter(c => !c.checked).map(c => Number(c.dataset.i));
      if (skip.length === pv.tasks.length) { $('.error', dlg).textContent = t('There are no tasks to import'); return; }
      try { const r = await api('POST', `/api/jobs/${id}/schedule/apply`, { ...input, skip, mode: $('#sm', dlg) ? $('#sm', dlg).value : 'add' });
        toast(t('{n} tasks imported', { n: r.created }) + (r.removed ? ' · ' + t('{n} removed', { n: r.removed }) : '')); close(); reload(); }
      catch (err) { $('.error', dlg).textContent = err.message; }
    };
  };
  document.body.appendChild(dlg); step1(); dlg.addEventListener('cancel', close); dlg.showModal();
}

// Quitar tareas que no se han usado (por ejemplo, las que la app ponía sola). Lo que tiene historia no se puede quitar.
async function taskCleanupDialog(d, { id, reload }) {
  const list = await api('GET', `/api/jobs/${id}/task-cleanup`);
  const WHY = { 'ya está hecha': t('already done'), 'está en progreso': t('in progress'), 'tiene fotos': t('has photos'), 'tiene avisos al sub': t('has notices to the sub'), 'tiene un cobro ligado': t('has a linked payment stage') };
  const dlg = document.createElement('dialog'); dlg.className = 'wide';
  const auto = list.filter(x => x.auto && !x.blocked.length).length, dupN = list.filter(x => x.dup).length;
  dlg.innerHTML = `<div class="pe"><h2 style="margin:0">🧹 ${t('Remove unused tasks')}</h2>
    <div class="intro small">${dupN ? `<b>⚠️ ${t('There are {n} repeated tasks: they are already checked. One of each is kept.', { n: dupN })}</b> ` : ''}${dupN ? '' : auto ? t('There are {n} tasks the app added on its own that haven\'t been used: they are already checked.', { n: auto }) : t('Check the tasks you want to remove.')} ${t('Tasks that already have photos, notices, progress or a linked payment stage can\'t be removed.')}</div>
    <div class="row"><button type="button" class="sm" id="all">${t('Check all that can be removed')}</button><button type="button" class="sm" id="none">${t('Uncheck all')}</button></div>
    <div class="pe-rows">${[...list.filter(x => x.dup), ...list.filter(x => !x.blocked.length && !x.dup), ...list.filter(x => x.blocked.length)].map((x, i, arr) => `${x.blocked.length && (i === 0 || !arr[i - 1].blocked.length) ? `<h3>🔒 ${t('Cannot be removed')}</h3>` : ''}<label class="sch-row ${x.blocked.length ? 'muted' : ''}"><input type="checkbox" data-id="${x.id}" ${x.blocked.length ? 'disabled' : (dupN ? x.dup : x.auto) ? 'checked' : ''}>
      <span><b>${esc(taskTitle(x.title))}</b>${x.auto ? ` <span class="badge">${t('automatic')}</span>` : ''}${x.dup ? ` <span class="badge b-pendiente">⚠️ ${t('repeated')}</span>` : ''}${x.blocked.length ? `<span class="small"> · 🔒 ${x.blocked.map(w => WHY[w] || w).join(', ')}</span>` : ''}</span></label>`).join('')}</div>
    <div class="foot"><button type="button" data-x>${t('Cancel')}</button><button class="danger" type="button" id="go">${t('Remove checked')}</button></div></div>`;
  const close = () => { dlg.close(); dlg.remove(); };
  $('[data-x]', dlg).onclick = close; dlg.addEventListener('cancel', close);
  $('#all', dlg).onclick = () => $$('[data-id]:not(:disabled)', dlg).forEach(c => { c.checked = true; });
  $('#none', dlg).onclick = () => $$('[data-id]', dlg).forEach(c => { c.checked = false; });
  $('#go', dlg).onclick = async () => {
    const ids = $$('[data-id]:checked', dlg).map(c => Number(c.dataset.id));
    if (!ids.length) { toast(t('Pick the tasks you want to remove'), true); return; }
    try { const r = await api('POST', `/api/jobs/${id}/task-cleanup`, { ids }); toast(t('{n} tasks removed', { n: r.removed })); close(); reload(); } catch (err) { toast(err.message, true); }
  };
  document.body.appendChild(dlg); dlg.showModal();
}

// Asignar por trade: cada trade de la obra con su crew. Un crew puede quedarse con varios trades de un jalón.
async function assignByTradeDialog(d, { id, workers, reload }) {
  const pend = d.tasks.filter(x => x.trade && x.status !== 'hecho');
  const trades = [...new Set(pend.map(x => x.trade))].sort((a, b) => TRADES().findIndex(x => x[0] === a) - TRADES().findIndex(x => x[0] === b));
  const onJob = new Set((d.subs || []).map(s => s.user_id).filter(Boolean));
  const tradesOf = w => { const s = (d.subs || []).find(x => x.user_id === w.id && x.trades); return s ? s.trades.split(',') : (w.trades || []); };
  const current = k => { const ids = [...new Set(pend.filter(x => x.trade === k).map(x => x.assignee_id || ''))]; return ids.length === 1 ? String(ids[0]) : ids.length ? 'mix' : ''; };
  const opts = k => { const fit = workers.filter(w => tradesOf(w).includes(k)), rest = workers.filter(w => !fit.includes(w)); const cur = current(k);
    return `<option value="">${t('— unassigned —')}</option>${cur === 'mix' ? `<option value="mix" selected>${t('(several — don\'t change)')}</option>` : ''}`
      + (fit.length ? `<optgroup label="${esc(t('Do this trade'))}">${fit.map(w => `<option value="${w.id}" ${String(w.id) === cur ? 'selected' : ''}>${esc(w.name)}${onJob.has(w.id) ? ' ✓' : ''}</option>`).join('')}</optgroup>` : '')
      + `<optgroup label="${esc(t('Others'))}">${rest.map(w => `<option value="${w.id}" ${String(w.id) === cur ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</optgroup>`; };
  const dlg = document.createElement('dialog');
  dlg.innerHTML = `<form method="dialog" novalidate><h2>👷 ${t('Assign by trade')}</h2><div class="error"></div>
    <div class="intro small">${t('Pick who does each trade. One crew can take several. Only tasks that aren\'t done change; ✓ = already on this job.')}</div>
    <div class="abt-rows">${trades.map(k => `<div class="abt-row"><div><b>${esc(tradeLabel(k))}</b><div class="small muted">${t('To do: {n}', { n: pend.filter(x => x.trade === k).length })}</div></div>
      <select data-tr="${k}" aria-label="${esc(tradeLabel(k))}">${opts(k)}</select></div>`).join('')}</div>
    <div class="foot"><button type="button" data-x>${t('Cancel')}</button><button class="primary" type="submit">${t('Assign')}</button></div></form>`;
  const close = () => { dlg.close(); dlg.remove(); };
  $('[data-x]', dlg).onclick = close; dlg.addEventListener('cancel', close);
  $('form', dlg).onsubmit = async e => { e.preventDefault();
    const map = {}; $$('[data-tr]', dlg).forEach(s => { if (s.value !== 'mix' && s.value !== current(s.dataset.tr)) map[s.dataset.tr] = s.value ? Number(s.value) : null; });
    if (!Object.keys(map).length) { close(); return; }
    try { const r = await api('POST', `/api/jobs/${id}/assign-by-trade`, { map }); toast(t('{n} tasks assigned', { n: r.changed })); close(); reload(); } catch (err) { $('.error', dlg).textContent = err.message; } };
  document.body.appendChild(dlg); dlg.showModal();
}

// =====================================================================
// v2.17 TICKETS: número, subtotal + impuesto, forma de pago, foto, dividir entre obras / empresa / personal
// =====================================================================
let RCP_SET = null;
async function receiptSettings() { if (!RCP_SET) { RCP_SET = await api('GET', '/api/receipts/settings'); setTimeout(() => { RCP_SET = null; }, 120000); } return RCP_SET; }
const PAYS = cur => vis(CAT.payMethods, cur).map(p => [p.key, L(p)]);
// Foto del ticket: cámara, o galería / archivos / Google Drive (también PDF, como los de Amazon).
const photoPickHtml = id => `<div class="photo-pick" id="${id}"><label class="btn pp-cam">📷 ${t('Take photo')}<input type="file" accept="image/*" capture="environment" hidden></label>
  <label class="btn">🖼️ ${t('Gallery or files')}<input type="file" accept="image/*,application/pdf" hidden></label><div class="pp-prev small muted">${t('No photo chosen')}</div></div>`;
// opts: { jobId, scan (escaneado por asignar), after(result) }
async function receiptDialog({ jobId = null, scan = null, items = false } = {}) {
  const [st, jobs] = await Promise.all([receiptSettings(), scanJobs()]);
  const da = (scan && scan.data) || {};
  const canCompany = !!st.company, linesCache = {};
  const getLines = async id => { if (!BOSS() || !id) return []; if (!linesCache[id]) linesCache[id] = await api('GET', `/api/jobs/${id}/lines`).then(r => (r.lines || r || []).filter(l => l.status !== 'cancelado')).catch(() => []); return linesCache[id]; };
  const rate = st.tax_rate_bp / 10000;
  const firstJob = jobId || (scan && scan.job_id) || (jobs.length === 1 ? jobs[0].id : '');
  const sub0 = da.subtotal_cents || (da.total_cents && da.tax_cents ? da.total_cents - da.tax_cents : da.total_cents ? Math.round(da.total_cents / (1 + rate)) : 0);
  const state = { taxAuto: !(da.tax_cents != null && sub0 && Math.abs(da.tax_cents - Math.round(sub0 * rate)) > 1), lines: [{ dest: firstJob ? 'obra:' + firstJob : '', category: da.category || 'material', line_id: '', description: '', amount: sub0 ? (sub0 / 100).toFixed(2) : '' }] };
  const dlg = document.createElement('dialog'); dlg.className = 'wide';
  const destOpts = sel => `<option value="">${t('— where does it go? —')}</option><optgroup label="${esc(t('Jobs'))}">${jobs.map(j => `<option value="obra:${j.id}" ${sel === 'obra:' + j.id ? 'selected' : ''}>${esc(j.client_name)} (${jobCode(j.id)})</option>`).join('')}</optgroup>`
    + `${canCompany ? `<option value="empresa" ${sel === 'empresa' ? 'selected' : ''}>🏢 ${t('Company overhead')}</option>` : ''}<option value="personal" ${sel === 'personal' ? 'selected' : ''}>🙅 ${t('Personal (not an expense)')}</option>`;
  const val = k => $(`#r_${k}`, dlg).value;
  const subtotal = () => toCents(val('sub')) || 0;
  const tax = () => (state.taxAuto ? Math.round(subtotal() * rate) : toCents(val('tax')) || 0);
  const readLines = () => $$('.rl', dlg).forEach(el => { const x = state.lines[Number(el.dataset.i)]; $$('[data-k]', el).forEach(i => { x[i.dataset.k] = i.value; }); });
  const totals = () => {
    const sum = state.lines.reduce((a, l) => a + (toCents(l.amount) || 0), 0), s = subtotal(), diff = s - sum;
    $('#r_taxv', dlg).value = state.taxAuto ? (tax() / 100).toFixed(2) : $('#r_taxv', dlg).value;
    $('#r_total', dlg).textContent = fmt(s + tax());
    const b = $('#r_rest', dlg);
    b.className = 'rest ' + (diff === 0 && s ? 'ok' : 'bad');
    b.textContent = !s ? t('Enter the ticket subtotal') : diff === 0 ? '✓ ' + t('Matches the subtotal') : diff > 0 ? t('{m} left to assign', { m: fmt(diff) }) : t('Over by {m}', { m: fmt(-diff) });
  };
  const drawLines = async () => {
    const box = $('#r_lines', dlg);
    const parts = await Promise.all(state.lines.map(async (l, i) => {
      const kind = l.dest.startsWith('obra:') ? 'obra' : l.dest;
      const jl = kind === 'obra' ? await getLines(Number(l.dest.slice(5))) : [];
      return `<div class="rl" data-i="${i}">
        <select data-k="dest" aria-label="${esc(t('Where it goes'))}">${destOpts(l.dest)}</select>
        ${kind === 'obra' ? `${jl.length ? `<select data-k="line_id" aria-label="${esc(t('Line item'))}"><option value="">${t('Line item (the app suggests it)')}</option>${jl.map(x => `<option value="${x.id}" ${String(x.id) === String(l.line_id) ? 'selected' : ''}>${esc([x.code, x.trade].filter(Boolean).join(' '))}</option>`).join('')}</select>` : ''}
          <select data-k="category" aria-label="${esc(t('Category'))}">${CATS().filter(c => c.key !== 'subcontratistas' && (BOSS() || c.key !== 'mano_obra')).map(c => `<option value="${c.key}" ${c.key === l.category ? 'selected' : ''}>${esc(L(c))}</option>`).join('')}</select>`
        : kind === 'empresa' ? `<select data-k="category" aria-label="${esc(t('Category'))}">${vis(CAT.companyCategories, l.category).map(c => `<option value="${c.key}" ${c.key === l.category ? 'selected' : ''}>${esc(L(c))}</option>`).join('')}</select>
          <input data-k="description" value="${esc(l.description)}" placeholder="${esc(t('What it is (e.g. DeWalt drill)'))}">` : ''}
        <input data-k="amount" inputmode="decimal" value="${esc(l.amount)}" placeholder="${esc(t('Subtotal $'))}" aria-label="${esc(t('Subtotal $'))}">
        ${state.lines.length > 1 ? `<button type="button" class="sm danger" data-rm aria-label="${esc(t('Remove'))}">✕</button>` : ''}</div>`;
    }));
    box.innerHTML = parts.join('');
    $$('.rl', box).forEach(el => {
      const i = Number(el.dataset.i);
      $('[data-k="dest"]', el).onchange = e => { readLines(); const l = state.lines[i]; l.dest = e.target.value; l.line_id = ''; l.category = l.dest === 'empresa' ? 'herramienta' : 'material'; drawLines(); };
      $$('[data-k]', el).forEach(x => { x.oninput = () => { readLines(); totals(); }; });
      const rm = $('[data-rm]', el); if (rm) rm.onclick = () => { readLines(); state.lines.splice(i, 1); drawLines(); };
    });
    totals();
  };
  const preview = scan ? `<a class="btn sm" target="_blank" rel="noopener" href="/api/scans/${scan.id}/file">🧾 ${t('View receipt#ver-ticket')}</a>` : '';
  dlg.innerHTML = `<form method="dialog" novalidate><h2>🧾 ${t('Record ticket')}</h2><div class="error"></div>
    ${scan ? `<div class="row small">${preview}<span class="muted">${t('Check what the app read.')}</span></div>` : `<div class="field full"><label>${t('Ticket photo')}</label>${photoPickHtml('r_photo')}</div>`}
    <div class="fields">
      <div class="field"><label>${t('Store or vendor')} *</label><input id="r_vendor" list="r_vlist" value="${esc(da.vendor || '')}" autocomplete="off"><datalist id="r_vlist">${st.vendors.map(v => `<option value="${esc(v)}">`).join('')}</datalist></div>
      <div class="field"><label>${t('Ticket number')}</label><input id="r_ticket" value="${esc(da.ticket || '')}" placeholder="${esc(t('E.g. 53997'))}"></div>
      <div class="field"><label>${t('Date')}</label><input id="r_date" type="date" value="${esc(da.date || today())}"></div>
      <div class="field"><label>${t('How it was paid')}</label><select id="r_pay">${PAYS().map(([k, l]) => `<option value="${k}" ${k === 'tarjeta' ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
      <div class="field"><label>${t('Subtotal (before tax) $')} *</label><input id="r_sub" inputmode="decimal" value="${sub0 ? (sub0 / 100).toFixed(2) : ''}"></div>
      <div class="field"><label>${t('Tax $')} <span class="small muted">(${(st.tax_rate_bp / 100).toFixed(2)}%)</span></label><div class="row" style="flex-wrap:nowrap"><input id="r_taxv" inputmode="decimal" value="${da.tax_cents != null ? (da.tax_cents / 100).toFixed(2) : ''}"><button type="button" class="sm" id="r_notax">${t('No tax')}</button></div><input id="r_tax" type="hidden"></div>
    </div>
    <div class="rtotal">${t('Ticket total')}: <b id="r_total">$0.00</b></div>
    <h3 style="margin:.6rem 0 .3rem">${t('Where does it go?')}</h3>
    <div class="small muted" style="margin-bottom:.4rem">${t('If the ticket has items for several jobs or line items, split it. Personal items are not recorded as expenses.')}</div>
    <div id="r_lines" class="rlines"></div>
    <div class="row between wrap"><span class="row wrap"><button type="button" class="sm" id="r_split">➗ ${t('Split the ticket')}</button>${da.lines && da.lines.length > 1 ? `<button type="button" class="sm primary" id="r_items">📋 ${t('Split by item ({n})', { n: da.lines.length })}</button>` : ''}</span><span id="r_rest" class="rest"></span></div>
    <div class="dup" id="r_dup" hidden></div>
    <div class="foot"><button type="button" data-x>${t('Cancel')}</button><button class="primary" type="submit" id="r_go">${t('Save ticket')}</button></div></form>`;
  const pick = $('.photo-pick', dlg); if (pick) bindPhotoPick(pick);
  $('#r_taxv', dlg).oninput = () => { state.taxAuto = false; $('#r_tax', dlg).value = $('#r_taxv', dlg).value; totals(); };
  $('#r_sub', dlg).oninput = () => { if (state.lines.length === 1) { const l = $('.rl [data-k="amount"]', dlg); if (l) { l.value = val('sub'); state.lines[0].amount = val('sub'); } } totals(); };
  $('#r_notax', dlg).onclick = () => { state.taxAuto = false; $('#r_taxv', dlg).value = '0.00'; $('#r_tax', dlg).value = '0'; totals(); };
  if (!state.taxAuto) $('#r_tax', dlg).value = $('#r_taxv', dlg).value;
  $('#r_split', dlg).onclick = () => { readLines(); const sum = state.lines.reduce((a, l) => a + (toCents(l.amount) || 0), 0), rest = Math.max(0, subtotal() - sum);
    state.lines.push({ dest: '', category: 'material', line_id: '', description: '', amount: rest ? (rest / 100).toFixed(2) : '' }); drawLines(); };
  // v2.38: dividir por artículo — cada artículo del ticket (lo que leyó la AI) se manda a su obra y su partida (trade).
  // Al aplicar, se juntan los que van al mismo lugar y quedan como renglones del ticket; el impuesto se reparte solo.
  const ib = $('#r_items', dlg);
  if (ib) ib.onclick = async () => {
    readLines();
    const items = da.lines.map((x, i) => ({ ...x, i, dest: (x._dest ?? state.lines[0].dest) || '', line_id: x._line ?? '', category: x._cat ?? (state.lines[0].category || 'material') }));
    const d = document.createElement('dialog'); d.className = 'wide itemsplit';
    const draw = async () => {
      const rows = await Promise.all(items.map(async it => {
        const kind = it.dest.startsWith('obra:') ? 'obra' : it.dest;
        const jl = kind === 'obra' ? await getLines(Number(it.dest.slice(5))) : [];
        return `<div class="isr" data-i="${it.i}"><div class="isr-t"><b>${esc(it.desc)}</b><span class="small muted">${it.qty !== 1 ? esc(String(it.qty)) + ' × ' : ''}${it.unit_cents != null ? fmt(it.unit_cents) : ''}</span><b class="num">${it.amount_cents != null ? fmt(it.amount_cents) : '—'}</b></div>
          <div class="row wrap"><select data-k="dest">${destOpts(it.dest)}</select>${kind === 'obra' && jl.length ? `<select data-k="line_id"><option value="">${t('Line item / trade')}</option>${jl.map(x => `<option value="${x.id}" ${String(x.id) === String(it.line_id) ? 'selected' : ''}>${esc([x.code, x.trade].filter(Boolean).join(' '))}</option>`).join('')}</select>` : ''}
          ${kind === 'obra' ? `<select data-k="category">${CATS().filter(c => c.key !== 'subcontratistas' && (BOSS() || c.key !== 'mano_obra')).map(c => `<option value="${c.key}" ${c.key === it.category ? 'selected' : ''}>${esc(L(c))}</option>`).join('')}</select>` : ''}</div></div>`;
      }));
      const sum = items.reduce((a, x) => a + (x.amount_cents || 0), 0), diff = subtotal() - sum;
      d.innerHTML = `<h2>📋 ${t('Split by item')}</h2><p class="small muted">${t('Choose which job and line item (trade) each item goes to. Items going to the same place are combined into one line.')}</p>
        <div class="row wrap small"><span>${t('Put all in')}:</span><select data-all>${destOpts('')}</select></div>
        <div class="isrs">${rows.join('')}</div>
        <p class="small ${diff ? 'neg' : ''}">${t('Items total')}: <b>${fmt(sum)}</b> · ${t('Receipt subtotal')}: <b>${fmt(subtotal())}</b>${diff ? ' · ' + t('Difference of {m}: added to the largest line. Check against the photo if it is a lot.', { m: fmt(diff) }) : ' ✓'}</p>
        <div class="foot"><button type="button" data-cx>${t('Cancel')}</button><button type="button" class="primary" data-ok>${t('Apply')}</button></div>`;
      $$('.isr', d).forEach(el => {
        const it = items[Number(el.dataset.i)];
        $('[data-k="dest"]', el).onchange = e => { it.dest = e.target.value; it.line_id = ''; it.category = it.dest === 'empresa' ? 'herramienta' : 'material'; draw(); };
        const ls = $('[data-k="line_id"]', el); if (ls) ls.onchange = e => { it.line_id = e.target.value; };
        const cs = $('[data-k="category"]', el); if (cs) cs.onchange = e => { it.category = e.target.value; };
      });
      $('[data-all]', d).onchange = e => { if (!e.target.value) return; items.forEach(it => { it.dest = e.target.value; it.line_id = ''; }); draw(); };
      $('[data-cx]', d).onclick = () => { d.close(); d.remove(); };
      $('[data-ok]', d).onclick = () => {
        if (items.some(it => !it.dest)) { toast(t('Say where each item goes'), true); return; }
        const groups = new Map();
        for (const it of items) {
          const k = `${it.dest}|${it.line_id || ''}|${it.dest.startsWith('obra:') ? it.category : ''}`;
          if (!groups.has(k)) groups.set(k, { dest: it.dest, line_id: it.line_id || '', category: it.dest === 'empresa' ? 'herramienta' : it.category || 'material', names: [], cents: 0 });
          const g = groups.get(k); g.names.push(it.desc); g.cents += it.amount_cents || 0;
          da.lines[it.i]._dest = it.dest; da.lines[it.i]._line = it.line_id; da.lines[it.i]._cat = it.category;
        }
        let list = [...groups.values()].sort((a, b) => b.cents - a.cents);
        // Un renglón no puede quedar en cero o negativo (p. ej. solo un descuento): se junta con el más grande.
        while (list.length > 1 && list[list.length - 1].cents <= 0) { const g = list.pop(); list[0].cents += g.cents; list[0].names.push(...g.names); }
        const rest = subtotal() - list.reduce((a, g) => a + g.cents, 0);
        if (rest && list.length) list.sort((a, b) => b.cents - a.cents)[0].cents += rest;
        state.lines = list.map(g => ({ dest: g.dest, line_id: g.line_id, category: g.category, description: g.names.join(', ').slice(0, 300), amount: (g.cents / 100).toFixed(2) }));
        d.close(); d.remove(); drawLines();
      };
    };
    document.body.appendChild(d); await draw(); d.showModal();
  };
  await drawLines();
  if (items && ib) setTimeout(() => ib.click(), 50);
  return new Promise(resolve => {
    const close = v => { dlg.close(); dlg.remove(); resolve(v); };
    $('[data-x]', dlg).onclick = () => close(null); dlg.addEventListener('cancel', e => { e.preventDefault(); close(null); });
    let extra = {};
    $('form', dlg).onsubmit = async e => {
      e.preventDefault(); readLines();
      const err = $('.error', dlg); err.textContent = '';
      try {
        if (state.lines.some(l => !l.dest)) throw new Error(t('Say which job each part of the ticket goes to'));
        const pf = pick && pick._files && pick._files[0], photo = pf ? await readDocFile(pf) : null;
        const body = { vendor: val('vendor'), ticket: val('ticket'), date: val('date'), pay_method: val('pay'), subtotal_cents: subtotal(),
          ...(state.taxAuto ? {} : { tax_cents: toCents($('#r_taxv', dlg).value) || 0 }), photo: photo || undefined, scan_id: scan ? scan.id : undefined,
          lines: state.lines.map(l => { const kind = l.dest.startsWith('obra:') ? 'obra' : l.dest; return { kind, job_id: kind === 'obra' ? Number(l.dest.slice(5)) : undefined, line_id: l.line_id ? Number(l.line_id) : undefined, category: l.category, description: l.description, subtotal_cents: toCents(l.amount) || 0 }; }), ...extra };
        const r = await api('POST', '/api/receipts', body);
        if (r && r.pending) { close(r); return; }
        toast(t('Ticket saved: {m}', { m: fmt(r.total_cents) }) + (r.personal_cents ? ' · ' + t('{m} personal', { m: fmt(r.personal_cents) }) : ''));
        close(r);
      } catch (x) {
        const dup = $('#r_dup', dlg);
        if (x.status === 409 && x.data && x.data.duplicate) {
          dup.hidden = false;
          if (x.data.possible) {
            dup.innerHTML = `⚠️ ${esc(x.message)}<div class="row"><button type="button" class="sm" id="r_same">${t('Yes, it\'s a different ticket')}</button></div>`;
            $('#r_same', dlg).onclick = () => { extra = { confirm_dup: true }; dup.hidden = true; $('form', dlg).requestSubmit(); };
          } else if (x.data.canOverride) {
            dup.innerHTML = `⛔ ${esc(x.message)}<div class="small">${t('If it really is a different ticket (for example, a return and a new purchase), write why:')}</div><div class="row" style="flex-wrap:nowrap"><input id="r_why" placeholder="${esc(t('Reason'))}"><button type="button" class="sm danger" id="r_force">${t('Record anyway')}</button></div>`;
            $('#r_force', dlg).onclick = () => { const w = $('#r_why', dlg).value.trim(); if (w.length < 3) { $('#r_why', dlg).focus(); return; } extra = { dup_reason: w }; dup.hidden = true; $('form', dlg).requestSubmit(); };
          } else dup.innerHTML = `⛔ ${esc(x.message)}<div class="small">${t('If you think it\'s a mistake, tell an owner.')}</div>`;
          dup.scrollIntoView({ block: 'nearest' });
        } else err.textContent = x.message;
      }
    };
    document.body.appendChild(dlg); dlg.showModal();
  });
}

// Gastos: pestañas Obras | Empresa | Tickets (Empresa y Tickets solo los dueños).
function expensesHead(own, mode) {
  return `<div class="row between wrap"><h1>${t('Expenses')}</h1><div class="row"><button id="xscan">📷 ${t('Scan receipts')}</button><button class="primary" id="xrcp">🧾 ${t('Record ticket')}</button></div></div>
    ${own ? `<nav class="seg" role="tablist">${[['obras', '🏗️ ' + t('Jobs')], ['empresa', '🏢 ' + t('Company (overhead)')], ['tickets', '🧾 ' + t('Tickets')]].filter(([k]) => officeModes().includes(k)).map(([k, l]) => `<button role="tab" class="${k === mode ? 'on' : ''}" data-xm="${k}" aria-selected="${k === mode}">${l}</button>`).join('')}</nav>` : ''}`;
}
function bindExpensesHead(app) {
  $$('[data-xm]', app).forEach(b => { b.onclick = () => { viewExpenses.mode = b.dataset.xm; viewExpenses(app); }; });
  $('#xscan', app).onclick = () => scanFlow(null, () => viewExpenses(app));
  $('#xrcp', app).onclick = async () => { if (await receiptDialog({})) viewExpenses(app); };
}
async function viewCompanyMoney(app, mode) {
  const f = viewCompanyMoney.f || { from: today().slice(0, 7) + '-01', to: today(), category: '' };
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v));
  const filters = `<div class="fields" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">
    <div class="field"><label>${t('From')}</label><input type="date" id="cf" value="${f.from}"></div><div class="field"><label>${t('To')}</label><input type="date" id="ct" value="${f.to}"></div>
    ${mode === 'empresa' ? `<div class="field"><label>${t('Category')}</label><select id="cc"><option value="">${t('All')}</option>${CAT.companyCategories.map(c => `<option value="${c.key}" ${c.key === f.category ? 'selected' : ''}>${esc(L(c))}</option>`).join('')}</select></div>` : ''}
    <div class="field"><label>&nbsp;</label><a class="btn" id="acsv" href="/api/accounting.csv?from=${f.from}&to=${f.to}" download>⬇ ${t('For the accountant (CSV)')}</a></div></div>`;
  const ccat = k => L(CAT.companyCategories.find(c => c.key === k) || { es: k, en: k });
  const pay = k => L((CAT.payMethods || []).find(p => p.key === k) || { es: '', en: '' });
  if (mode === 'empresa') {
    const d = await api('GET', '/api/company-expenses?' + qs), st = await receiptSettings();
    app.innerHTML = `${expensesHead(true, mode)}<div class="card"><div class="row between wrap"><p class="small muted" style="margin:0">${t('Anything that isn\'t for a job: tools, equipment, vehicles, fuel, insurance, office… The accountant gets it separate from job expenses.')}</p>
      <div class="row"><button class="sm" id="ctax">⚙ ${t('Tax {p}%', { p: (st.tax_rate_bp / 100).toFixed(2) })}</button><button id="cadd">${t('+ Company expense')}</button></div></div>${filters}
      ${Object.keys(d.by_category).length ? `<div class="row small" style="margin:.4rem 0 .8rem">${Object.entries(d.by_category).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<span class="badge b-pendiente">${esc(ccat(k))}: ${fmt0(v)}</span>`).join('')}</div>` : ''}
      <p>${t('{n} expenses · Total {m}', { n: `<b>${d.rows.length}</b>`, m: `<b>${fmt(d.total_cents)}</b>` })}</p>
      ${d.rows.length ? `<div class="table-wrap"><table class="exptable"><thead><tr><th>${t('Date')}</th><th>${t('What')}</th><th>${t('Category')}</th><th>${t('How it was paid')}</th><th class="num">${t('Amount')}</th><th></th></tr></thead><tbody>
        ${d.rows.map(c => `<tr data-id="${c.id}"><td class="nowrap" data-l="${t('Date')}">${fdate(c.date)}</td><td class="what">${esc(c.description)}<div class="small muted">${esc(c.vendor)}${c.ticket ? ' #' + esc(c.ticket) : ''}</div></td>
          <td data-l="${t('Category')}">${esc(ccat(c.category))}</td><td data-l="${t('How it was paid')}">${esc(pay(c.pay_method))}</td><td class="num" data-l="${t('Amount')}">${fmt(c.amount_cents)}</td>
          <td class="nowrap acts">${c.has_file ? `<a class="btn sm" data-viewer data-mime="${esc(c.mime || '')}" href="/api/receipts/${c.receipt_id}/file" title="${t('View receipt')}">🧾</a>` : ''}<button class="sm" data-ed>✎</button>${c.receipt_id ? '' : '<button class="sm danger" data-del>✕</button>'}</td></tr>`).join('')}
      </tbody></table></div>` : `<p class="empty">${t('No company expenses in this range.')}</p>`}</div>`;
    const fields = (c = {}) => [
      { name: 'date', label: t('Date'), type: 'date', required: true, value: c.date || today() },
      { name: 'category', label: t('Category'), type: 'select', value: c.category || 'herramienta', options: vis(CAT.companyCategories, c.category).map(x => [x.key, L(x)]) },
      { name: 'description', label: t('What was bought'), required: true, value: c.description || '' },
      { name: 'vendor', label: t('Where / paid to'), value: c.vendor || '' }, { name: 'ticket', label: t('Ticket number'), value: c.ticket || '' },
      { name: 'pay_method', label: t('How it was paid'), type: 'select', value: c.pay_method || 'tarjeta', options: PAYS(c.pay_method).filter(([k]) => k !== 'propio') },
      ...(c.receipt_id ? [] : [{ name: 'amount_cents', label: t('Amount ($)'), type: 'money', required: true, value: c.amount_cents ? centsToInput(c.amount_cents) : '' }]) ];
    $('#cadd', app).onclick = async () => { if (await formDialog({ title: t('Company expense'), fields: fields(), onSubmit: v => api('POST', '/api/company-expenses', v) })) viewCompanyMoney(app, mode); };
    $('#ctax', app).onclick = async () => { const v = await formDialog({ title: t('Ticket tax'), intro: t('It is calculated on each ticket\'s subtotal. In Texas (DFW) it is usually 8.25%.'),
      fields: [{ name: 'p', label: t('Tax (%)'), type: 'number', value: (st.tax_rate_bp / 100).toFixed(2), required: true }], onSubmit: v => api('PUT', '/api/receipts/settings', { tax_rate_bp: Math.round(Number(v.p) * 100) }) });
      if (v) { RCP_SET = null; viewCompanyMoney(app, mode); } };
    $$('tr[data-id]', app).forEach(tr => { const c = d.rows.find(x => x.id === Number(tr.dataset.id));
      $('[data-ed]', tr).onclick = async () => { if (await formDialog({ title: t('Company expense'), fields: fields(c), onSubmit: v => api('PUT', `/api/company-expenses/${c.id}`, v) })) viewCompanyMoney(app, mode); };
      const dl = $('[data-del]', tr); if (dl) dl.onclick = async () => { if (await confirmDialog(t('Delete the expense “{x}” for {m}?', { x: c.description, m: fmt(c.amount_cents) }))) act(() => api('DELETE', `/api/company-expenses/${c.id}`), t('Deleted')).then(() => viewCompanyMoney(app, mode)); }; });
  } else {
    const rows = await api('GET', '/api/receipts?' + qs);
    const where = l => l.kind === 'obra' ? esc(l.client_name) : l.kind === 'empresa' ? '🏢 ' + esc(ccat(l.category)) : '🙅 ' + t('personal');
    const tot = rows.reduce((a, r) => a + r.total_cents, 0), byPay = {};
    for (const r of rows) byPay[r.pay_method || ''] = (byPay[r.pay_method || ''] || 0) + r.total_cents;
    app.innerHTML = `${expensesHead(true, mode)}<div class="card"><p class="small muted">${t('All tickets for the period, as they appear on the card statement. Check every Friday that none are missing.')}</p>${filters}
      ${Object.keys(byPay).length ? `<div class="row small" style="margin:.4rem 0 .8rem">${Object.entries(byPay).map(([k, v]) => `<span class="badge b-pendiente">${esc(pay(k) || t('No payment method'))}: ${fmt0(v)}</span>`).join('')}</div>` : ''}
      <p>${t('{n} tickets · Total {m}', { n: `<b>${rows.length}</b>`, m: `<b>${fmt(tot)}</b>` })}</p>
      ${rows.length ? `<div class="table-wrap"><table class="exptable"><thead><tr><th>${t('Date')}</th><th>${t('Ticket')}</th><th>${t('Where it went')}</th><th>${t('How it was paid')}</th><th class="num">${t('Tax')}</th><th class="num">${t('Total')}</th><th></th></tr></thead><tbody>
        ${rows.map(r => `<tr data-id="${r.id}"><td class="nowrap" data-l="${t('Date')}">${fdate(r.date)}</td><td class="what"><b>${esc(r.vendor)}</b>${r.ticket ? ' #' + esc(r.ticket) : ` <span class="badge b-late">${t('no number')}</span>`}${r.dup_reason ? ` <span class="badge b-late" title="${esc(r.dup_reason)}">${t('duplicate approved')}</span>` : ''}<div class="small muted">${t('entered by {x}', { x: esc(r.by_name || '') })}</div></td>
          <td data-l="${t('Where it went')}" class="small">${r.lines.map(l => `${where(l)} ${fmt(l.amount_cents)}`).join('<br>')}</td><td data-l="${t('How it was paid')}">${esc(pay(r.pay_method))}</td>
          <td class="num" data-l="${t('Tax')}">${fmt(r.tax_cents)}</td><td class="num" data-l="${t('Total')}"><b>${fmt(r.total_cents)}</b></td>
          <td class="nowrap acts">${r.has_file ? `<a class="btn sm" data-viewer data-mime="${esc(r.mime || '')}" href="/api/receipts/${r.id}/file" title="${t('View receipt')}">🧾</a>` : `<span class="badge b-late" title="${t('No photo')}">📷?</span>`}<button class="sm danger" data-del>✕</button></td></tr>`).join('')}
      </tbody></table></div>` : `<p class="empty">${t('No tickets in this range.')}</p>`}</div>`;
    $$('tr[data-id]', app).forEach(tr => { const r = rows.find(x => x.id === Number(tr.dataset.id));
      $('[data-del]', tr).onclick = async () => { if (await confirmDialog(t('Delete the {x} ticket for {m}? Its job and company expenses are deleted too.', { x: r.vendor, m: fmt(r.total_cents) }))) act(() => api('DELETE', `/api/receipts/${r.id}`), t('Deleted')).then(() => viewCompanyMoney(app, mode)); }; });
  }
  bindExpensesHead(app); officeTrim(app);
  const upd = () => { viewCompanyMoney.f = { from: $('#cf').value, to: $('#ct').value, category: $('#cc') ? $('#cc').value : '' }; viewCompanyMoney(app, mode); };
  ['#cf', '#ct', '#cc'].forEach(x => { const el = $(x, app); if (el) el.onchange = upd; });
}

// =====================================================================
// v2.18 INSPECCIONES QUE PIDE LA CIUDAD: al aprobar el permiso se capturan y se ponen en el schedule entre los trades
// =====================================================================
const INSP_GROUPS = () => [['cimientos', t('Before pouring')], ['rough', t('Rough (before closing up)')], ['final', t('Finals')], ['otra', t('Others#otras')]];
// Lista de inspecciones: las de la app y las que la compañía agrega porque su ciudad las pide (dueños, PM y vendedores).
async function viewInspectionTypes(app) {
  const d = await api('GET', '/api/inspection-types');
  const G = INSP_GROUPS();
  const mine = d.types.filter(x => x.custom);
  app.innerHTML = `<div class="row between"><h1>🏛️ ${t('City inspections')}</h1><button class="primary" id="it_new">${t('+ New inspection')}</button></div>
    <p class="muted">${t('If your city requires an inspection that is not here, add it. It will then show up in each job\'s question, in its place between trades.')}</p>
    <div class="card"><h2>★ ${t('Company\'s own')} <span class="muted small">${mine.length}</span></h2>
      ${mine.length ? `<div class="ins-list">${mine.map(x => `<div class="it-row"><span><b>${esc(L(x))}</b>${x.en && x.es !== x.en ? `<span class="small muted"> · ${esc(LANG === 'en' ? x.es : x.en)}</span>` : ''}<br><span class="small muted">${esc((G.find(g => g[0] === x.group) || G[3])[1])}${x.after_trade ? ' · ' + t('after') + ' ' + esc(tradeLabel(x.after_trade)) : ''}${x.by ? ' · ' + t('added by') + ' ' + esc(x.by) : ''}</span></span>
        <span class="row"><button class="sm" data-ied="${x.id}">✎</button>${x.can_delete ? `<button class="sm danger" data-irm="${x.id}">✕</button>` : ''}</span></div>`).join('')}</div>` : `<p class="muted">${t('None added yet.')}</p>`}</div>
    <div class="card"><h2>${t('Built into the app')}</h2>${G.filter(([g]) => d.types.some(x => !x.custom && x.group === g)).map(([g, gl]) => `<h3 class="ins-h">${gl}</h3><div class="chips">${d.types.filter(x => !x.custom && x.group === g).map(x => `<span class="chip">${esc(L(x))}</span>`).join('')}</div>`).join('')}</div>`;
  const form = x => formDialog({ title: x ? t('Edit inspection') : t('New inspection'), fields: [
    { name: 'name_es', label: t('Name in Spanish'), value: x ? x.es : '', required: true, hint: t('e.g. Tie-down de huracán') },
    { name: 'name_en', label: t('Name in English (optional)'), value: x && x.en !== x.es ? x.en : '', hint: 'e.g. Hurricane tie-down' },
    { name: 'group', label: t('Stage'), type: 'select', value: x ? x.group : 'otra', options: G.map(([v, l]) => [v, l]) },
    { name: 'after_trade', label: t('Usually goes after (trade)'), type: 'select', value: x ? x.after_trade : '', options: [['', t('— the app suggests it by stage —')], ...TRADES()] },
  ], onSubmit: async v => { if (x) await api('PUT', `/api/inspection-types/${x.id}`, v); else await api('POST', '/api/inspection-types', v); toast(x ? t('Saved') : t('Added to the list#agregada-a-la-lista')); setTimeout(() => viewInspectionTypes(app), 0); } });
  $('#it_new').onclick = () => form(null);
  $$('[data-ied]').forEach(b => { b.onclick = () => form(mine.find(x => x.id === Number(b.dataset.ied))); });
  $$('[data-irm]').forEach(b => { b.onclick = async () => { if (!await confirmDialog(t('Remove this inspection from the list? Jobs that already have it do not change.'), t('Yes, remove'))) return; await api('DELETE', `/api/inspection-types/${b.dataset.irm}`); toast(t('Removed from the list')); viewInspectionTypes(app); }; });
}
async function inspectionsDialog(jobId, permitId) {
  const plan = await api('GET', `/api/jobs/${jobId}/inspection-plan${permitId ? `?permit_id=${permitId}` : ''}`);
  const GROUPS = INSP_GROUPS();
  const work = plan.tasks.filter(x => !x.inspection);
  const have = new Set(plan.existing.map(e => e.type));
  const sel = {}; const extra = [];
  const afterOpts = v => `<option value="0" ${v === 0 ? 'selected' : ''}>${t('— at the start —')}</option>${work.map(x => `<option value="${x.id}" ${x.id === v ? 'selected' : ''}>${esc(taskTitle(x.title))}${x.trade ? ' · ' + esc(tradeLabel(x.trade)) : ''}</option>`).join('')}`;
  const nameOf = k => { const x = plan.types.find(y => y.key === k); return x ? L(x) : k; };
  const dlg = document.createElement('dialog'); dlg.className = 'wide';
  const draw = () => {
    dlg.innerHTML = `<form method="dialog" novalidate><div class="row between"><h2>🏛️ ${plan.permit ? t('Which inspections did the city require?') : t('City inspections')}</h2>${plan.can_add ? `<a class="btn sm" href="#/inspecciones" data-list>✎ ${t('Inspection list')}</a>` : ''}</div><div class="error"></div>
      <div class="intro small">${plan.permit ? `${t('Permit')}: <b>${esc(plan.permit.name)}</b>${plan.permit.number ? ' #' + esc(plan.permit.number) : ''}. ` : ''}${t('Check the ones listed in the plan approval. The app places each one in the schedule after the task that comes before it; change it if it goes somewhere else on your job.')}</div>
      ${plan.existing.length ? `<h3 class="ins-h">${t('Already in the schedule')}</h3><div class="ins-list">${plan.existing.map(e => `<label class="ins-row exist"><input type="checkbox" data-keep="${e.id}" checked ${e.removable ? '' : 'disabled'}><span><b>${esc(taskTitle(e.title))}</b><span class="small muted"> ${e.planned_date ? fdate(e.planned_date) : ''}${e.removable ? '' : ' · 🔒 ' + t('already has progress')}</span></span><span class="small muted">${t('uncheck it if the city didn\'t require it')}</span></label>`).join('')}</div>` : ''}
      ${GROUPS.filter(([g]) => plan.types.some(x => x.group === g)).map(([g, gl]) => `<h3 class="ins-h">${gl}</h3><div class="ins-list">${plan.types.filter(x => x.group === g).map(x => `<div class="ins-row ${sel[x.key] ? 'on' : ''}">
        <label class="check"><input type="checkbox" data-type="${x.key}" ${sel[x.key] ? 'checked' : ''}> <b>${esc(L(x))}</b>${x.custom ? ` <span class="badge co">★ ${t('company')}</span>` : ''}${have.has(x.key) ? ` <span class="badge" title="${esc(t('The existing one is used and moved here'))}">${t('already in the schedule')} · ${t('not duplicated')}</span>` : ''}</label>
        ${sel[x.key] ? `<div class="ins-where"><label class="small">${t('Goes after')}<select data-after="${x.key}">${afterOpts(sel[x.key].after)}</select></label><label class="small">${t('Date (if you know it)')}<input type="date" data-date="${x.key}" value="${esc(sel[x.key].date || '')}"></label></div>` : ''}</div>`).join('')}</div>`).join('')}
      <h3 class="ins-h">${t('Other inspection the city required')}</h3><div class="ins-list">${extra.map((x, i) => `<div class="ins-row on"><input data-xname="${i}" value="${esc(x.name)}" placeholder="${esc(t('Name (e.g. Green Energy, pre-construction)'))}">
        <div class="ins-where"><label class="small">${t('Goes after')}<select data-xafter="${i}">${afterOpts(x.after)}</select></label><label class="small">${t('Date (if you know it)')}<input type="date" data-xdate="${i}" value="${esc(x.date || '')}"></label><button type="button" class="sm danger" data-xrm="${i}">✕</button></div>
        ${plan.can_add ? `<div class="ins-save"><label class="check small"><input type="checkbox" data-xsave="${i}" ${x.save ? 'checked' : ''}> 📌 ${t('Add it to the list for future jobs')}</label>${x.save ? `<select data-xgroup="${i}">${GROUPS.map(([g, gl]) => `<option value="${g}" ${x.group === g ? 'selected' : ''}>${gl}</option>`).join('')}</select>` : ''}</div>` : ''}</div>`).join('')}
        <button type="button" class="sm" id="ins_add">${t('+ Another inspection')}</button></div>
      <div class="foot"><button type="button" data-x>${t('Cancel')}</button><button class="primary" type="submit">${t('Put in the schedule')}</button></div></form>`;
    const read = () => { $$('[data-after]', dlg).forEach(s => { sel[s.dataset.after].after = Number(s.value); }); $$('[data-date]', dlg).forEach(s => { sel[s.dataset.date].date = s.value; });
      $$('[data-xname]', dlg).forEach(s => { extra[Number(s.dataset.xname)].name = s.value; }); $$('[data-xafter]', dlg).forEach(s => { extra[Number(s.dataset.xafter)].after = Number(s.value); }); $$('[data-xdate]', dlg).forEach(s => { extra[Number(s.dataset.xdate)].date = s.value; }); $$('[data-xsave]', dlg).forEach(s => { extra[Number(s.dataset.xsave)].save = s.checked; }); $$('[data-xgroup]', dlg).forEach(s => { extra[Number(s.dataset.xgroup)].group = s.value; });
      $$('[data-keep]', dlg).forEach(c => { keep[c.dataset.keep] = c.checked; }); };
    $$('[data-type]', dlg).forEach(c => { c.onchange = () => { read(); if (c.checked) sel[c.dataset.type] = { after: plan.suggest[c.dataset.type] ?? (work.at(-1) || {}).id ?? 0, date: '' }; else delete sel[c.dataset.type]; draw(); }; });
    $('#ins_add', dlg).onclick = () => { read(); extra.push({ name: '', after: (work.at(-1) || {}).id ?? 0, date: '', save: !!plan.can_add, group: 'otra' }); draw(); const l = $$('[data-xname]', dlg).at(-1); if (l) l.focus(); };
    $$('[data-xsave]', dlg).forEach(c => { c.onchange = () => { read(); draw(); }; });
    { const a = $('[data-list]', dlg); if (a) a.onclick = () => close(false); }
    $$('[data-xrm]', dlg).forEach(b => { b.onclick = () => { read(); extra.splice(Number(b.dataset.xrm), 1); draw(); }; });
    $$('[data-keep]', dlg).forEach(c => { if (c.dataset.keep in keep) c.checked = keep[c.dataset.keep]; });
    $('[data-x]', dlg).onclick = () => close(false);
    $('form', dlg).onsubmit = async e => { e.preventDefault(); read();
      const items = [...Object.entries(sel).map(([type, v]) => ({ type, after_task_id: v.after, date: v.date || undefined })), ...extra.filter(x => x.name.trim()).map(x => ({ type: 'otra', name: x.name.trim(), after_task_id: x.after, date: x.date || undefined, save: !!x.save, save_group: x.group || 'otra' }))];
      const remove_task_ids = Object.entries(keep).filter(([, k]) => !k).map(([id]) => Number(id));
      if (!items.length && !remove_task_ids.length && !plan.permit) { $('.error', dlg).textContent = t('Pick the inspections the city required'); return; }
      const sb = $('button[type=submit]', dlg); if (sb.disabled) return; sb.disabled = true;
      try { const r = await api('POST', `/api/jobs/${jobId}/inspections`, { permit_id: permitId || undefined, items, remove_task_ids });
        toast(t('{n} inspections in the schedule', { n: r.created.length }) + (r.removed ? ' · ' + t('{n} removed', { n: r.removed }) : '') + (r.saved && r.saved.length ? ' · ' + t('{n} new in the list', { n: r.saved.length }) : '')); close(true); }
      catch (err) { sb.disabled = false; $('.error', dlg).textContent = err.message; } };
  };
  const keep = {};
  let close;
  const p = new Promise(res => { close = v => { dlg.close(); dlg.remove(); res(v); }; });
  dlg.addEventListener('cancel', e => { e.preventDefault(); close(false); });
  document.body.appendChild(dlg); draw(); dlg.showModal();
  return p;
}

// ================= v2.20: FASE 3 (pagos a subs), PLANOS / ESTIMADO → INVOICE, SCOPE PARA SUBS =================
// Planos: PDF hasta 25 MB; las fotos se achican poco para que se lean las medidas.
function readPlanFile(file) {
  if (!file) return Promise.resolve(null);
  if (/^image\//.test(file.type)) return compressImage(file, 3200, 0.9);
  if (file.type !== 'application/pdf') return Promise.reject(new Error(t('Use a photo or a PDF')));
  if (file.size > 25 * 1024 * 1024) return Promise.reject(new Error(t('The file is too large (25 MB max)')));
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error(t('Could not read the file'))); r.readAsDataURL(file); });
}
const PAY_PLANS = () => [['50_50', t('50/50: half at start, half at finish')], ['progreso', t('By progress (% of their work done)')], ['final', t('One payment at the end')]];
const payStageLabel = (k, pct) => k === 'inicio' ? t('50% at start') : k === 'avance' ? (pct == null ? t('by progress') : t('{p}% progress', { p: pct })) : pct === 100 ? t('payment at finish') : t('50% at finish');
// Renglón del plan de pago debajo de cada sub (solo dueños): plan, qué toca pagar y lo que espera autorización.
async function subPlanRow(tr, s, reload) {
  let p; try { p = await api('GET', `/api/subs/${s.id}/pay-plan`); } catch { return; }
  tr._plan = p;
  const row = document.createElement('tr'); row.className = 'small payplan';
  const planL = (PAY_PLANS().find(x => x[0] === p.plan) || [])[1] || p.plan;
  row.innerHTML = `<td></td><td colspan="5"><div class="pp-line">
    <span>💵 <b>${esc(planL)}</b>${p.chosen ? '' : ` <span class="muted">(${t('suggested#sugerido')})</span>`}</span>
    ${p.plan === 'progreso' ? `<span>${t('Progress')}: <b>${p.pct}%</b> ${p.pct_manual ? '' : `<span class="muted">(${t('{a} of {b} tasks', { a: p.tasks_done, b: p.tasks_total })})</span>`}</span>` : ''}
    ${p.due_now_cents > 0 ? `<span class="badge b-pendiente">${t('Due now {m}', { m: fmt(p.due_now_cents) })} · ${esc(payStageLabel(p.next.key, p.next.pct))}</span>` : p.next && p.next.amount_cents > 0 ? `<span class="muted">${t('Next: {x} ({m}) when reached', { x: payStageLabel(p.next.key, p.next.pct), m: fmt(p.next.amount_cents) })}</span>` : p.paid_cents >= p.agreed_cents && p.agreed_cents > 0 ? `<span class="badge b-hecho">${t('Paid in full')}</span>` : p.waiting_cents ? '' : `<span class="muted">${t('Not due yet: paid by progress')}</span>`}
    ${p.awaiting.map(x => `<span class="badge">⏳ ${t('Waiting for approval: {m}', { m: fmt(x.amount_cents) })}</span>`).join('')}
    ${p.w9 ? '' : `<span class="badge b-urg" title="${esc(t('Ask for their W-9 before paying'))}">${t('No W-9')}</span>`}
    <button class="sm" data-plan>✎ ${t('Plan')}</button></div></td>`;
  tr.parentNode.insertBefore(row, tr.nextSibling);
  $('[data-plan]', row).onclick = async () => {
    if (await formDialog({ title: t('Payment plan for {x}', { x: s.name }), intro: `<p class="small muted">${t('For jobs under {m} the app suggests a single payment at the end.', { m: fmt0(p.small_cents) })}</p>`, fields: [
      { name: 'plan', label: t('How they get paid'), type: 'select', value: p.chosen ? p.plan : '', options: [['', t('Suggested by the app ({x})', { x: (PAY_PLANS().find(x => x[0] === p.suggested) || [])[1] })], ...PAY_PLANS()] },
      { name: 'progress_pct', label: t('Manual progress (%)'), type: 'number', value: p.pct_manual ? p.pct : '', hint: t('Only for "by progress". Empty = the app calculates it from their completed tasks.') },
    ], onSubmit: v => api('PUT', `/api/subs/${s.id}/pay-plan`, v) })) { toast(t('Saved')); reload(); }
  };
}
// Mi cuenta (dueños): reglas de pagos a subs y avisos de inspección.
async function rulesCard(app) {
  const [sp, st] = await Promise.all([api('GET', '/api/sub-pay/settings'), api('GET', '/api/settings')]);
  const box = document.createElement('div'); box.className = 'card';
  box.innerHTML = `<h2>💵 ${t('Sub payments and notices')}</h2>
    <label class="check"><input type="checkbox" id="r_dual" ${sp.dual ? 'checked' : ''}> ${t('Every sub payment is approved by both owners')}</label>
    <div class="field"><label>${t('Small job: single payment at the end if under ($)')}</label><input id="r_small" inputmode="decimal" value="${centsToInput(sp.small_cents)}" style="max-width:180px"></div>
    <label class="check"><input type="checkbox" id="r_is" ${st.insp_notify_subs ? 'checked' : ''}> ${t('Notify subs when an inspection passes (and whoever is next)')}</label>
    <label class="check"><input type="checkbox" id="r_ic" ${st.insp_notify_client ? 'checked' : ''}> ${t('Notify the client when an inspection passes')}</label>
    <button class="primary" id="r_save">${t('Save')}</button>`;
  app.appendChild(box);
  $('#r_save', box).onclick = () => act(async () => {
    await api('PUT', '/api/sub-pay/settings', { dual: $('#r_dual', box).checked, small_cents: toCents($('#r_small', box).value) });
    await api('PUT', '/api/settings', { insp_notify_subs: $('#r_is', box).checked, insp_notify_client: $('#r_ic', box).checked });
  }, t('Saved'));
}
const DOC_KIND = () => ({ plano: t('Plans'), estimado: t('Estimate'), invoice: 'Invoice', contrato: t('Contract'), garantia: t('Warranty'), otro: t('Document') });
const docLink = d => d.has_file ? `<a class="btn sm" target="_blank" rel="noopener" href="/api/job-docs/${d.id}/file">👁 ${t('View')}</a><a class="btn sm" href="/api/job-docs/${d.id}/file?download=1">⬇</a>` : '';
const docIcon = d => d.mime === 'application/pdf' ? '📄' : d.has_file ? '🖼️' : '🧾';
// Pestaña Planos de la obra: planos para los subs, estimado → invoice, y el scope sin precios.
async function tabPlans(box, d, { id, reload }) {
  const r = await api('GET', `/api/jobs/${id}/docs`);
  const owner = ME.role === 'owner';
  const planos = r.docs.filter(x => x.kind === 'plano' || x.kind === 'otro'), money = r.docs.filter(x => x.kind === 'estimado' || x.kind === 'invoice');
  box.innerHTML = `${r.missing.planos || r.missing.estimado ? `<div class="card warnbox">⚠️ ${[r.missing.planos && t('This job\'s plans are missing.'), r.missing.estimado && t('The estimate is missing.')].filter(Boolean).join(' ')} ${t('Upload them here so subs can review the work.')}</div>` : ''}
    <div class="card"><div class="row between"><h2>📐 ${t('Plans')}</h2><button class="primary" id="up_pl">${t('+ Upload plans')}</button></div>
      <p class="small muted">${t('The job\'s subs see the plans and scope in their app, with no prices or money.')}</p>
      ${planos.length ? `<div class="doc-list">${planos.map(x => `<div class="doc-row" data-id="${x.id}"><span class="doc-ic">${docIcon(x)}</span><div class="doc-main"><b>${esc(x.title)}</b><div class="small muted">${DOC_KIND()[x.kind]} · ${fdate(x.created_at.slice(0, 10))}${x.by ? ' · ' + esc(x.by) : ''}${x.size ? ' · ' + Math.max(1, Math.round(x.size / 1024)) + ' KB' : ''}</div>
        <div class="doc-share"><label class="check small"><input type="checkbox" data-ss ${x.share_subs ? 'checked' : ''}> 👷 ${t('Subs can see it')}</label><label class="check small"><input type="checkbox" data-sc ${x.share_client ? 'checked' : ''}> 🏠 ${t('Client can see it')}</label></div></div>
        <div class="row">${docLink(x)}<button class="sm danger" data-del>✕</button></div></div>`).join('')}</div>` : `<p class="empty">${t('No plans yet.')}</p>`}</div>
    <div class="card"><div class="row between"><h2>🧾 ${t('Estimate and invoice')}</h2>${owner ? `<button id="up_est">${t('+ Upload estimate')}</button>` : ''}</div>
      <p class="small muted">${t('When the client approves the estimate, tap "Approved": it becomes an invoice with the same amount and, if the job had no contract, that is the contract. Subs never see it.')}</p>
      ${money.length ? `<div class="doc-list">${money.map(x => `<div class="doc-row" data-id="${x.id}"><span class="doc-ic">${docIcon(x)}</span><div class="doc-main"><b>${esc(x.kind === 'invoice' ? 'Invoice ' + x.number : x.title)}</b> ${x.status === 'aprobado' ? `<span class="badge b-hecho">${x.kind === 'invoice' ? t('Invoice') : t('Approved')}</span>` : `<span class="badge b-pendiente">${t('Waiting for the client')}</span>`}
        <div class="small muted">${x.number && x.kind !== 'invoice' ? '#' + esc(x.number) + ' · ' : ''}<b>${fmt(x.amount_cents)}</b>${x.approved_at ? ' · ' + t('approved on {d}', { d: fdate(x.approved_at.slice(0, 10)) }) : ''}</div>
        ${x.kind === 'invoice' ? `<div class="doc-share"><label class="check small"><input type="checkbox" data-sc ${x.share_client ? 'checked' : ''}> 🏠 ${t('Client can see it')}</label></div>` : ''}</div>
        <div class="row">${docLink(x)}${owner && x.kind === 'estimado' && x.status !== 'aprobado' ? `<button class="sm primary" data-ok>✅ ${t('Approved → invoice')}</button><button class="sm" data-ed>✎</button><button class="sm danger" data-del>✕</button>` : ''}</div></div>`).join('')}</div>` : `<p class="empty">${t('No estimate yet.')}</p>`}</div>
    <div class="card"><div class="row between"><h2>📋 ${t('Scope of work (for subs)')}</h2>${owner ? `<button class="sm" id="sc_sug">${t('Copy from what was sold (no prices)')}</button>` : ''}</div>
      <p class="small muted">${t('What will be done, measurements, materials and colors. No prices: the app won\'t save amounts here.')}</p>
      <textarea id="sc_txt" rows="8" placeholder="${esc(t('E.g. 20x14 patio cover with Cedar stain, shingle roof, 4 fans and 6 lights…'))}">${esc(r.scope_text || '')}</textarea>
      <div class="row" style="margin-top:.5rem"><button class="primary" id="sc_save">${t('Save scope')}</button></div></div>`;
  $('#up_pl', box).onclick = async () => { if (await formDialog({ title: t('Upload plans'), fields: [
    { name: 'files', label: t('Plans (PDF or photos)'), type: 'docs', required: true },
    { name: 'share_subs', label: t('Let the job\'s subs see them'), type: 'check', value: true },
    { name: 'share_client', label: t('Let the client see them'), type: 'check', value: false }],
    onSubmit: async v => { for (const f of v.files) await api('POST', `/api/jobs/${id}/docs`, { kind: 'plano', title: f.name, file: f.data, share_subs: v.share_subs, share_client: v.share_client }); } })) { toast(t('Plans uploaded')); reload(); } };
  const estFields = (x = {}) => [
    ...(x.id ? [] : [{ name: 'file', label: t('Estimate (PDF or photo)'), type: 'doc', required: true }]),
    { name: 'number', label: t('Estimate number'), value: x.number || '' },
    { name: 'amount_cents', label: t('Total amount ($)'), type: 'money', required: true, value: centsToInput(x.amount_cents) },
    { name: 'share_client', label: t('Let the client see it in their portal'), type: 'check', value: !!x.share_client }];
  if ($('#up_est', box)) $('#up_est', box).onclick = async () => { if (await formDialog({ title: t('Upload estimate'), fields: estFields(),
    onSubmit: v => api('POST', `/api/jobs/${id}/docs`, { kind: 'estimado', ...v, title: v.number ? t('Estimate') + ' ' + v.number : t('Estimate') }) })) { toast(t('Estimate saved')); reload(); } };
  $$('.doc-row', box).forEach(el => {
    const x = r.docs.find(y => y.id === Number(el.dataset.id));
    const ss = $('[data-ss]', el); if (ss) ss.onchange = () => act(() => api('PUT', `/api/job-docs/${x.id}`, { share_subs: ss.checked }), t('Saved'));
    const sc = $('[data-sc]', el); if (sc) sc.onchange = () => act(() => api('PUT', `/api/job-docs/${x.id}`, { share_client: sc.checked }), t('Saved'));
    const del = $('[data-del]', el); if (del) del.onclick = async () => { if (await confirmDialog(t('Delete this document?'))) act(() => api('DELETE', `/api/job-docs/${x.id}`), t('Deleted')).then(reload); };
    const ed = $('[data-ed]', el); if (ed) ed.onclick = async () => { if (await formDialog({ title: t('Fix estimate'), fields: estFields(x), onSubmit: v => api('PUT', `/api/job-docs/${x.id}`, v) })) reload(); };
    const ok = $('[data-ok]', el); if (ok) ok.onclick = async () => {
      if (!await confirmDialog(t('Did the client approve the {m} estimate? It becomes an invoice and can no longer be changed.', { m: fmt(x.amount_cents) }), t('Yes, approved'))) return;
      try { const a = await api('POST', `/api/job-docs/${x.id}/approve`); toast(t('Done: Invoice {n}', { n: a.number }) + (a.contract ? ' · ' + t('it is now the job contract') : a.contract_unchanged ? ' · ' + t('the job contract did not change (it already had one)') : '')); reload(); } catch (e) { toast(e.message, true); }
    };
  });
  if ($('#sc_sug', box)) $('#sc_sug', box).onclick = async () => { const s = await api('GET', `/api/jobs/${id}/scope/suggest`); const ta = $('#sc_txt', box); ta.value = (ta.value.trim() ? ta.value.trim() + '\n' : '') + s.scope_text; ta.focus(); };
  $('#sc_save', box).onclick = () => act(() => api('PUT', `/api/jobs/${id}/scope`, { scope_text: $('#sc_txt', box).value }), t('Scope saved'));
}
// App del sub: planos y scope de la obra (sin precios).
async function workerPlansCard(app, jobId) {
  const r = await api('GET', `/api/jobs/${jobId}/docs`);
  if (!r.docs.length && !r.scope_text) return;
  const c = document.createElement('div'); c.className = 'card';
  c.innerHTML = `<h2>📐 ${t('Plans and scope of work')}</h2>
    ${r.docs.length ? `<div class="doc-list">${r.docs.map(x => `<div class="doc-row"><span class="doc-ic">${docIcon(x)}</span><div class="doc-main"><b>${esc(x.title)}</b><div class="small muted">${fdate(x.created_at.slice(0, 10))}</div></div><div class="row">${docLink(x)}</div></div>`).join('')}</div>` : ''}
    ${r.scope_text ? `<h3>${t('Scope of work')}</h3><div class="scope-text">${esc(r.scope_text_tr || r.scope_text)}</div>${r.scope_text_tr ? `<details class="small muted"><summary>${t('See original')}</summary><div class="scope-text">${esc(r.scope_text)}</div></details>` : ''}` : ''}`;
  const tasksCard = [...app.querySelectorAll('.card')].find(x => x.querySelector('.task'));
  app.insertBefore(c, tasksCard || null);
}
// Portal del cliente: documentos que la compañía le compartió (planos, estimado, invoice).
async function clientDocsCard(app, j) {
  const r = await api('GET', `/api/jobs/${j.id}/docs`);
  if (!r.docs.length) return;
  const c = document.createElement('div'); c.className = 'card';
  c.innerHTML = `<h2>📄 ${t('Your project documents')}</h2><div class="doc-list">${r.docs.map(x => `<div class="doc-row"><span class="doc-ic">${docIcon(x)}</span><div class="doc-main"><b>${esc(x.kind === 'invoice' ? 'Invoice ' + x.number : x.title)}</b>${x.amount_cents ? `<div class="small muted">${fmt(x.amount_cents)}</div>` : ''}</div><div class="row">${docLink(x)}</div></div>`).join('')}</div>`;
  ($('.portal', app) || app).appendChild(c);
}
// Inicio del dueño: a qué subs les toca pago según su plan.
async function subDueCard(box) {
  const due = await api('GET', '/api/sub-pay/due');
  if (!due.length) { box.remove(); return; }
  box.className = 'card';
  box.innerHTML = `<h2>💵 ${t('Subs due for payment')}</h2><p class="small muted">${t('Based on each sub\'s payment plan and their task progress. Every payment is approved by both owners.')}</p>
    ${due.map(x => `<div class="row between subdue"><span><b>${esc(x.name)}</b> <span class="small muted">· ${esc(x.client_name || '')} · ${esc(payStageLabel(x.stage, x.plan === 'final' ? 100 : x.plan === 'progreso' ? null : 50))}</span>${x.w9 ? '' : ` <span class="badge b-urg">${t('No W-9')}</span>`}</span><span class="row"><b>${fmt(x.due_now_cents)}</b><a class="btn sm" href="#/obra/${x.job_id}/subs">${t('View')}</a></span></div>`).join('')}`;
}

// ================= v2.21: FASE 4 — CHANGE ORDERS Y COBROS =================
// Facturar un change order y mandárselo al cliente.
async function coInvoiceDialog(c, after) {
  let r;
  const v = await formDialog({ title: t('Invoice change order {x}', { x: c.code }), submit: t('Invoice'), intro: `<p>${esc(c.description)}</p><p><b>${fmt(c.price_cents)}</b></p>`,
    fields: [{ name: 'due_days', label: t('Days to pay'), type: 'number', value: '7' }], onSubmit: async v => { r = await api('POST', `/api/changes/${c.id}/invoice`, v); } });
  if (!v) return;
  if (after) after();
  const url = absUrl(r.url), l = r.client_lang || 'en';
  const msg = tl(l, 'Hi {n}, here is invoice {i} from {c} for {m} (change order {e}), due {d}. You can view it here: {u}', { n: r.client_name, i: r.invoice_number, c: r.company, m: fmtIn(l, r.amount_cents), e: r.code, d: fdateIn(l, r.due_date), u: url });
  sendDialog(t('Invoice {x} ready', { x: r.invoice_number }), url, r.client_phone, r.client_email, msg, `${r.company} · ${r.invoice_number}`);
}
// Dinero → Cobros: por obra, contrato + change orders, cobrado, por cobrar, COs sin cobrar o esperando al cliente, y vencidos.
async function viewCollections(box) {
  const rows = await api('GET', '/api/billing/summary');
  const tot = k => rows.reduce((a, r) => a + r[k], 0);
  box.innerHTML = `<div class="card"><h2>🧾 ${t('Client billing')}</h2><p class="small muted">${t('Collected vs. outstanding for each job, with change orders still to collect or waiting on the client. For the Friday close.')}</p>
    <div class="money-strip"><div><span>${t('Contracts + change orders')}</span><b>${fmt(tot('total_cents'))}</b></div><div><span>${t('Collected')}</span><b>${fmt(tot('paid_cents'))}</b></div><div><span>${t('Balance due')}</span><b>${fmt(tot('balance_cents'))}</b></div>
      <div><span>${t('Change orders not collected')}</span><b>${fmt(tot('cos_unpaid_cents'))}</b></div><div class="${tot('overdue_cents') ? 'lowm' : ''}"><span>${t('Overdue')}</span><b class="${tot('overdue_cents') ? 'neg' : ''}">${fmt(tot('overdue_cents'))}</b></div></div>
    ${rows.length ? `<div class="table-wrap"><table><thead><tr><th>${t('Job')}</th><th class="num">${t('Contract')}</th><th class="num">${t('Change orders')}</th><th class="num">${t('Collected')}</th><th class="num">${t('Balance due')}</th><th>${t('Change orders not collected')}</th><th>${t('Waiting for the client')}</th><th class="num">${t('Overdue')}</th></tr></thead><tbody>
      ${rows.map(r => `<tr class="click" data-go="#/obra/${r.job_id}/propuesta"><td><b>${esc(r.client_name)}</b> <span class="badge b-${r.status}">${statusLabel(r.status)}</span></td><td class="num">${fmt0(r.contract_cents)}</td><td class="num">${fmt0(r.cos_cents)}</td><td class="num">${fmt0(r.paid_cents)}</td><td class="num"><b>${fmt0(r.balance_cents)}</b></td>
        <td>${r.cos_unpaid.length ? `${r.cos_unpaid.map(c => `<span class="code small">${esc(c)}</span>`).join(' ')} <span class="small muted">${fmt0(r.cos_unpaid_cents)}</span>` : '—'}</td><td>${r.cos_waiting ? `${r.cos_waiting} · <span class="small">${fmt0(r.cos_waiting_cents)}</span>` : '—'}</td><td class="num ${r.overdue_cents ? 'neg' : ''}">${r.overdue_cents ? fmt0(r.overdue_cents) : '—'}</td></tr>`).join('')}</tbody></table></div>` : `<p class="empty">${t('No jobs with a contract yet.')}</p>`}</div>`;
  $$('[data-go]', box).forEach(r => { r.onclick = () => { location.hash = r.dataset.go; }; });
}

// ================= v2.22: FASE 5 — RESULTADO DE INSPECCIONES Y ROUGH-IN ANTES DE CERRAR =================
// Cambiar el estado de una tarea. Si es de cerrar o forrar y falta el rough-in o la inspección, explica qué falta
// y, si es dueño, deja pasar con motivo.
async function setTaskStatus(tid, status, jobId, more = {}) {
  // v2.42.2: when a task is marked done, ask on which day it was finished (today by default), so it stays in its place by date.
  let extra = {};
  if (status === 'hecho') {
    let picked = null;
    const ok = await formDialog({ title: '✓ ' + t('When was it finished?'), submit: t('Mark done'),
      fields: [{ name: 'done_date', label: t('Date completed'), type: 'date', required: true, value: today(), max: today() }],
      onSubmit: v => { if (!v.done_date) throw new Error(t('Pick the date')); if (v.done_date > today()) throw new Error(t('The date cannot be in the future')); picked = v.done_date; } });
    if (!ok || !picked) return false;
    extra = { done_date: picked, ...more };
  }
  try { await api('PUT', `/api/tasks/${tid}`, { status, ...extra }); return true; } catch (e) {
    if (e.status !== 409 || !e.data || !e.data.roughin) { toast(e.message, true); return false; }
    const b = e.data.roughin;
    const list = [...b.items.map(i => `<li>📷 ${esc(i.label || roughLabel(i.key))}</li>`), ...b.inspections.map(x => `<li>🔍 ${esc(t('Pass the inspection: {x}', { x: taskTitle(x.title) }))}</li>`)].join('');
    let ok = false;
    await formDialog({ title: '🚧 ' + t('Cannot close yet'), submit: e.data.canOverride ? t('Close anyway') : t('Got it'), danger: !!e.data.canOverride,
      intro: `<p>${t('Before closing or wrapping, confirm with a photo what goes inside and pass the inspection. If it is closed early, it gets torn out and redone.')}</p><ul class="rough-miss">${list}</ul>
        ${jobId ? `<p><a href="#/obra/${jobId}/tareas" data-rlist>${t('View the rough-in list')}</a></p>` : ''}`,
      fields: e.data.canOverride ? [{ name: 'override_reason', label: t('If it really must be closed, write why (it stays in the history)'), type: 'textarea' }] : [],
      onSubmit: async v => { if (!e.data.canOverride) return; if (!v.override_reason || v.override_reason.trim().length < 3) throw new Error(t('Write the reason')); await api('PUT', `/api/tasks/${tid}`, { status, ...extra, override_reason: v.override_reason }); ok = true; } });
    return ok;
  }
}
const roughLabel = k => ({ plugs: t('Outlets (plugs) and switches in place'), luces: t('Light boxes, fans and conduit'), av: t('Speaker, TV and low-voltage wiring'), gas: t('Gas line and pressure test'), plomeria: t('Rough plumbing (water and drain)') }[k] || k);
// Resultado de una inspección: pasó, o no pasó con el motivo, fecha de reinspección y tarea para corregir.
async function inspResultDialog(p, result) {
  let res = result;
  if (!res) {
    const pick = await new Promise(r => { const dlg = document.createElement('dialog'); dlg.className = 'pick-res';
      dlg.innerHTML = `<h2>${esc(p.name || t('Inspection'))}</h2><p>${t('How did the inspection go?')}</p><div class="row"><button class="primary" data-r="paso">✅ ${t('Passed')}</button><button class="danger" data-r="fallo">❌ ${t('Failed')}</button><button data-r="">${t('Cancel')}</button></div>`;
      document.body.appendChild(dlg); dlg.showModal(); $$('[data-r]', dlg).forEach(b => { b.onclick = () => { dlg.close(); dlg.remove(); r(b.dataset.r); }; }); });
    if (!pick) return false; res = pick;
  }
  const fail = res === 'fallo';
  let out;
  const ok = await formDialog({ title: (fail ? '❌ ' + t('Failed') : '✅ ' + t('Passed')) + ' · ' + (p.name || ''), submit: fail ? t('Save and schedule reinspection') : t('Save'), danger: fail,
    intro: fail ? `<p class="small muted">${t('The reason is saved, a reinspection is created and a task to fix it first, for that trade\'s crew. Owners and the PM are notified; the client is not.')}</p>
      <div class="chips quick-r">${[t('New code'), t('Missing material or part'), t('Work not finished'), t('Measurements / clearances'), t('Missing paperwork or plans')].map(x => `<button type="button" class="chip" data-q="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : `<p class="small muted">${t('It is marked done in the schedule and subs and the client are told what is next.')}</p>`,
    fields: [
      ...(fail ? [{ name: 'reason', label: t('Why did it fail? (what the inspector said)'), type: 'textarea', required: true }, { name: 'reinspect_date', label: t('Reinspection date'), type: 'date', hint: t('If you don\'t know it yet, leave it empty.') }] : []),
      { name: 'date', label: t('Inspection date'), type: 'date', value: p.date && p.date <= today() ? p.date : today() },
      { name: 'inspector', label: t('Inspector (optional)'), value: p.inspector || '' },
      { name: 'photo', label: fail ? t('Photo of the notice or correction (optional)') : t('Photo (optional)'), type: 'photo', capture: true },
      ...(fail ? [{ name: 'fix', label: t('Create a task to fix it before the reinspection'), type: 'check', value: true }] : []),
    ],
    onOpen: dlg => { $$('[data-q]', dlg).forEach(b => { b.onclick = () => { const ta = $('[name=reason]', dlg); ta.value = (ta.value ? ta.value + ' — ' : '') + b.dataset.q + ': '; ta.focus(); }; }); },
    onSubmit: async v => { out = await api('POST', `/api/permits/${p.id}/result`, { result: res, ...v, photo: v.photo || undefined }); } });
  if (ok && out) toast(fail ? t('Saved: reinspection and fix task created') : t('Passed: we notified what is next'));
  return !!ok;
}
// Confirmar un renglón del rough-in con foto.
async function roughConfirmDialog(it) {
  return !!(await formDialog({ title: '📷 ' + (it.label || roughLabel(it.key)), submit: t('Confirm'),
    intro: `<p class="small muted">${t('Take a photo of how it was left before it is closed. No photo, no confirmation.')}</p>`,
    fields: [{ name: 'photo', label: t('Photo'), type: 'photo', capture: true, required: true }, { name: 'note', label: t('Note (optional)') }],
    onSubmit: v => api('POST', `/api/roughin/${it.id}/confirm`, v) }));
}
// Lista de rough-in de la obra (Tareas del dueño/PM y la obra del sub).
async function roughinCard(box, jobId, reload) {
  const r = await api('GET', `/api/jobs/${jobId}/roughin`);
  if (!r.items.length && !r.close_tasks.length) return;
  const boss = ME.role === 'owner' || ME.role === 'pm';
  if (!boss && !r.items.length) return;
  const c = document.createElement('div'); c.className = 'card rough';
  const blocked = r.close_tasks.filter(x => x.blocked && x.status !== 'hecho');
  c.innerHTML = `<div class="row between"><h2>🔌 ${t('Rough-in before closing')} <span class="badge ${r.done === r.total ? 'b-hecho' : 'b-pendiente'}">${r.done}/${r.total}</span></h2>${boss && ME.role === 'owner' ? `<button class="sm" data-radd>${t('+ Add')}</button>` : ''}</div>
    <p class="small muted">${t('Everything that goes inside is confirmed with a photo. Until everything is done and the rough inspection passes, the app won\'t let you close or wrap.')}</p>
    ${(() => { // v2.39.4: "Ya se puede cerrar" solo si no falta nada; si las tareas de cerrar ya están hechas y faltan fotos, se avisa.
      const pend = r.items.filter(i => i.status === 'pendiente').length, open = r.close_tasks.filter(x => x.status !== 'hecho');
      if (blocked.length) return `<div class="rough-block small">🚧 ${t('On hold:')} ${blocked.map(x => esc(taskTitle(x.title))).join(', ')}</div>`;
      if (open.length && !pend) return `<div class="small ok-line">✅ ${t('Ready to close.')}</div>`;
      if (pend && r.close_tasks.length && !open.length) return `<div class="rough-block small">⚠️ ${t('The closing tasks were already marked done, but {n} rough-in photos are missing.', { n: pend })}</div>`;
      return '';
    })()}
    <div class="rough-list">${r.items.map(i => `<div class="rough-row ${i.status}" data-rid="${i.id}"><span class="rough-ic">${i.status === 'ok' ? '✅' : i.status === 'na' ? '➖' : '⬜'}</span>
      <div style="flex:1;min-width:0"><b>${esc(i.label)}</b>${i.trade ? ` <span class="tr-chip small">${esc(tradeLabel(i.trade))}</span>` : ''}
        <div class="small muted">${i.status === 'ok' ? t('Confirmed by {x}', { x: esc(i.by) }) + (i.note ? ' · ' + esc(i.note) : '') : i.status === 'na' ? t('Not applicable: {x}', { x: esc(i.note) }) : t('Photo missing')}</div></div>
      ${i.photo_id ? `<span class="thumb"><img src="/files/${i.photo_id}" data-view="${i.photo_id}" alt="" loading="lazy"></span>` : ''}
      <span class="row">${i.status === 'pendiente' ? `<button class="sm primary" data-rok>📷 ${t('Confirm')}</button>${ME.role === 'owner' ? `<button class="sm" data-rna>${t('N/A')}</button>` : ''}` : ME.role === 'owner' ? `<button class="sm link" data-rreset>${t('Reopen')}</button>` : ''}${ME.role === 'owner' ? '<button class="sm danger" data-rdel>✕</button>' : ''}</span></div>`).join('')}</div>`;
  box.insertBefore(c, box.firstChild);
  if (typeof bindPhotoViews === 'function') bindPhotoViews(c);
  const again = () => { if (reload) reload(); };
  const ad = $('[data-radd]', c); if (ad) ad.onclick = async () => { if (await formDialog({ title: t('Add to the rough-in list'), fields: [{ name: 'label', label: t('What needs to be confirmed'), required: true, hint: t('E.g. conduit from the switch to the fireplace') }, { name: 'trade', label: t('Trade that confirms it'), type: 'select', value: '', options: [['', t('— any —')], ...TRADES()] }], onSubmit: v => api('POST', `/api/jobs/${jobId}/roughin`, v) })) again(); };
  $$('.rough-row', c).forEach(el => {
    const it = r.items.find(x => x.id === Number(el.dataset.rid));
    const okb = $('[data-rok]', el); if (okb) okb.onclick = async () => { if (await roughConfirmDialog(it)) { toast(t('Confirmed#confirmado')); again(); } };
    const na = $('[data-rna]', el); if (na) na.onclick = async () => { if (await formDialog({ title: t('Not applicable: {x}', { x: it.label }), fields: [{ name: 'reason', label: t('Why doesn\'t it apply on this job?'), required: true }], onSubmit: v => api('POST', `/api/roughin/${it.id}/na`, v) })) again(); };
    const rs = $('[data-rreset]', el); if (rs) rs.onclick = () => act(() => api('POST', `/api/roughin/${it.id}/reset`), t('Done')).then(again);
    const dl = $('[data-rdel]', el); if (dl) dl.onclick = async () => { if (await confirmDialog(t('Remove from the list?'), t('Yes, remove'))) act(() => api('DELETE', `/api/roughin/${it.id}`), t('Removed')).then(again); };
  });
}

// ================= v2.23: FILA DE ESPERA Y DISPONIBILIDAD DE SUBS =================
const Q_STATE = () => ({ listo: [t('Ready to start'), 'b-hecho'], opcion: [t('Can start'), 'b-en_progreso'], esperando: [t('Waiting for answers'), 'b-pendiente'], sin_preguntar: [t('Not asked'), ''], sin_clave: [t('Mark the key subs'), 'b-urg'] });
// El sub contesta si puede empezar: un calendario con sus obras activas (sus tareas) y el día que se le pide.
// Toca "Sí puedo" o toca en el calendario el día desde el que sí puede.
const CAL_COLORS = ['#3b7dd8', '#d9822b', '#7a5cc7', '#2f9e6e', '#c2416b', '#8a8a2a'];
async function availDialog(q) {
  let c; try { c = await api('GET', `/api/queue/answers/${q.id}/calendar`); } catch (e) { toast(e.message, true); return false; }
  const need = c.needed_date || q.needed_date;
  let month = need.slice(0, 7), sel = c.answer === 'no' && c.available_from ? c.available_from : '';
  const ym = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
  const mname = s => new Date(s + '-15T12:00:00Z').toLocaleDateString(LANG === 'en' ? 'en-US' : 'es-MX', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const wd = LANG === 'en' ? ['M', 'T', 'W', 'T', 'F', 'S', 'S'] : ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
  return await new Promise(resolve => {
    const dlg = document.createElement('dialog'); dlg.className = 'avail-dlg';
    const done = v => { dlg.close(); dlg.remove(); resolve(v); };
    const grid = () => {
      const [y, m] = month.split('-').map(Number);
      const first = new Date(Date.UTC(y, m - 1, 1)), days = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const pad = (first.getUTCDay() + 6) % 7;
      let h = wd.map(w => `<div class="cal-wd">${w}</div>`).join('') + '<div></div>'.repeat(pad);
      for (let d = 1; d <= days; d++) {
        const iso = `${month}-${String(d).padStart(2, '0')}`, busy = c.days[iso] || [];
        const past = iso < c.today, sun = new Date(iso + 'T12:00:00Z').getUTCDay() === 0;
        const jobs = [...new Set(busy.map(b => b.job))];
        h += `<button type="button" class="cal-d${past ? ' past' : ''}${sun ? ' sun' : ''}${iso === need ? ' need' : ''}${iso === sel ? ' sel' : ''}${busy.length ? ' busy' : ''}" data-d="${iso}" ${past ? 'disabled' : ''} title="${esc(busy.map(b => `${c.jobs[b.job].name}: ${taskTitle(b.task)}`).join('\n'))}">
          <span class="n">${d}</span><span class="bars">${jobs.slice(0, 3).map(k => `<i style="background:${CAL_COLORS[k % CAL_COLORS.length]}"></i>`).join('')}</span></button>`;
      }
      return h;
    };
    const draw = () => {
      const pick = sel && sel > need ? sel : '';
      dlg.innerHTML = `<h2>📅 ${esc(q.client_name || c.job)}</h2>
        <p>${t('We\'re asking you to start your part on {d}.', { d: `<b>${fdate(need)}</b>` })} ${t('The calendar shows your active jobs; tap the day you can start from.')}</p>
        ${c.jobs.length ? `<div class="cal-leg small">${c.jobs.map((jb, k) => `<span><i style="background:${CAL_COLORS[k % CAL_COLORS.length]}"></i>${esc(jb.name)}</span>`).join('')}<span><i class="need-i"></i>${t('Day we\'re asking for')}</span></div>` : `<p class="small muted">${t('You have no tasks on other active jobs on these dates.')}</p>`}
        <div class="row between cal-nav"><button type="button" class="sm" data-m="-1" ${month <= c.today.slice(0, 7) ? 'disabled' : ''}>‹</button><b>${mname(month)}</b><button type="button" class="sm" data-m="1">›</button></div>
        <div class="cal-grid">${grid()}</div>
        ${(c.days[need] || []).length ? `<div class="small neg">⚠️ ${t('On {d} you already have work at: {x}', { d: fdate(need), x: esc([...new Set(c.days[need].map(x => c.jobs[x.job].name))].join(', ')) })}</div>` : ''}
        <div class="cal-day small" id="cal_info"></div>
        <div class="row wrap cal-btns"><button class="primary" data-yes>✅ ${t('Yes, I can on {d}', { d: fdate(need) })}</button>
          ${pick ? `<button class="danger" data-from>📅 ${t('I can from {d}', { d: fdate(pick) })}</button>` : `<span class="small muted">${t('Can\'t that day? Tap the day you can on the calendar.')}</span>`}
          <button data-x>${t('Cancel')}</button></div>`;
      $$('[data-m]', dlg).forEach(b => { b.onclick = () => { const [y, m] = month.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + Number(b.dataset.m), 1)); month = ym(d.getUTCFullYear(), d.getUTCMonth() + 1); draw(); }; });
      $$('[data-d]', dlg).forEach(b => {
        b.onclick = () => { sel = b.dataset.d; draw(); const busy = c.days[sel] || []; $('#cal_info', dlg).innerHTML = `<span><b>${fdate(sel)}</b> — ${busy.length ? busy.map(x => `${esc(c.jobs[x.job].name)} — ${esc(taskTitle(x.task))}`).join(' · ') : t('free')}${sel <= need ? ' · ' + t('it is on or before the day we asked: then you can') : ''}</span>`; };
      });
      $('[data-x]', dlg).onclick = () => done(false);
      $('[data-yes]', dlg).onclick = async () => { try { await api('POST', `/api/queue/answers/${q.id}`, { answer: 'si' }); toast(t('Thanks: we\'ll let you know when it starts')); done(true); } catch (e) { toast(e.message, true); } };
      const fr = $('[data-from]', dlg); if (fr) fr.onclick = async () => { try { await api('POST', `/api/queue/answers/${q.id}`, { answer: 'no', available_from: pick }); toast(t('Done: we\'ll let them know you can from {d}', { d: fdate(pick) })); done(true); } catch (e) { toast(e.message, true); } };
    };
    document.body.appendChild(dlg); draw(); dlg.showModal();
    dlg.addEventListener('cancel', e => { e.preventDefault(); done(false); });
  });
}
// Fila de espera: trabajos vendidos en orden de aprobación, con la fecha que propone la app y quién puede.
async function viewQueue(app) {
  const d = await api('GET', '/api/queue');
  const boss = ME.role === 'owner';
  app.innerHTML = `<div class="row between wrap"><h1>⏳ ${t('Waiting line')}</h1>${boss ? `<button class="sm" id="q_set">⚙️ ${t('Line rules')}</button>` : ''}</div>
    <p class="muted">${t('Sold jobs waiting to start, in order of approval. The app proposes the date based on when subs free up, asks all of them and counts only the key ones. The rest can wait up to {n} days.', { n: d.max_wait })}</p>
    ${d.jobs.length ? d.jobs.map(j => queueCard(j)).join('') : `<div class="card"><p class="empty">${t('No jobs waiting. When an estimate is approved, the job comes in here.')}</p></div>`}`;
  const again = () => viewQueue(app);
  if ($('#q_set')) $('#q_set').onclick = async () => { if (await formDialog({ title: t('Line rules'), fields: [
    { name: 'max_wait', label: t('Days a non-key sub can wait'), type: 'number', value: String(d.max_wait) },
    { name: 'first_stages', label: t('How many first stages count as key (if you don\'t mark them)'), type: 'number', value: String(d.first_stages) }],
    onSubmit: v => api('PUT', '/api/queue-settings', v) })) again(); };
  $$('.qcard', app).forEach(el => {
    const j = d.jobs.find(x => x.job_id === Number(el.dataset.job));
    const keys = () => $$('[data-key]', el).filter(c => c.checked).map(c => Number(c.dataset.key));
    $$('[data-key]', el).forEach(c => { c.onchange = () => act(() => api('PUT', `/api/queue/${j.job_id}`, { key_ids: keys() }), t('Saved')).then(again); });
    const sd = $('[data-start]', el); sd.onchange = () => act(() => api('PUT', `/api/queue/${j.job_id}`, { start_date: sd.value }), t('Saved')).then(again);
    const rs = $('[data-reset]', el); if (rs) rs.onclick = () => act(() => api('PUT', `/api/queue/${j.job_id}`, { start_date: '' }), t('Done')).then(again);
    $('[data-ask]', el).onclick = async () => {
      if (!confirm(t('Ask the {n} subs if they can, starting {d}?', { n: j.subs.length, d: fdate(sd.value || j.proposed_start) }))) return;
      try { const r = await api('POST', `/api/queue/${j.job_id}/ask`, { start_date: sd.value || j.proposed_start }); toast(t('We asked {n} subs', { n: r.asked })); again(); } catch (e) { toast(e.message, true); }
    };
    $('[data-go]', el).onclick = async () => {
      const day = sd.value || j.proposed_start;
      const warn = j.state === 'listo' ? '' : `<p class="neg">⚠️ ${t('Not all key subs have confirmed yet ({p}% ready).', { p: j.readiness_pct })}</p>`;
      if (!await confirmDialog(`${warn}${t('Start {x} on {d}? The app moves the schedule to that date and notifies the subs.', { x: esc(j.client_name), d: fdate(day) })}`, t('Yes, start'))) return;
      try { await api('POST', `/api/queue/${j.job_id}/start`, { start_date: day }); toast(t('Start on {d}', { d: fdate(day) })); location.hash = `#/obra/${j.job_id}/tareas`; } catch (e) { toast(e.message, true); }
    };
    const rm = $('[data-out]', el); if (rm) rm.onclick = async () => { if (await confirmDialog(t('Remove {x} from the line? It can come back if another estimate is approved.', { x: esc(j.client_name) }), t('Yes, remove'))) act(() => api('POST', `/api/queue/${j.job_id}/remove`), t('Removed')).then(again); };
    $$('[data-phone]', el).forEach(b => { b.onclick = async () => {
      const s = j.subs.find(x => x.row_id === Number(b.dataset.phone));
      if (await availDialog({ id: s.row_id, client_name: `${s.name} · ${j.client_name}`, needed_date: s.needed_date })) again();
    }; });
  });
}
function queueCard(j) {
  const st = Q_STATE()[j.state] || ['', ''];
  const ansB = s => !s.asked_at ? `<span class="muted small">—</span>` : s.answer === 'si' ? `<span class="badge b-hecho">✅ ${t('Yes')}</span>` : s.answer === 'no' ? `<span class="badge b-urg">❌ ${t('From {d}', { d: fdate(s.available_from) })}</span>` : `<span class="badge">⏳ ${t('No answer')}</span>`;
  return `<div class="card qcard" data-job="${j.job_id}">
    <div class="row between wrap"><div><h2 style="margin:0"><span class="qpos">#${j.position}</span> <a href="#/obra/${j.job_id}">${esc(j.client_name)}</a></h2>
      <div class="small muted">${t('Sold on {d}', { d: fdate(j.queue_since) })} · ${t('{n} days waiting', { n: j.days_waiting })}${j.permit ? ' · ' + t('Permit: {x}', { x: PERMIT_ST()[j.permit] || j.permit }) : ' · ' + t('no permit entered')}</div></div>
      <span class="badge ${st[1]}">${st[0]}</span></div>
    <div class="qready"><div class="qbar"><span style="width:${j.readiness_pct}%"></span></div><b>${j.readiness_pct}%</b> <span class="small muted">${t('of key subs confirmed')}</span></div>
    <div class="row wrap qstart"><label class="small">${t('Start#arranque')}: <input type="date" data-start value="${j.proposed_start}"></label>${j.start_fixed ? `<button class="sm link" data-reset>${t('Let the app propose it')}</button>` : `<span class="small muted">${t('proposed by the app')}</span>`}</div>
    <div class="table-wrap"><table class="qsubs"><thead><tr><th>⭐ ${t('Key')}</th><th>${t('Sub')}</th><th>${t('Starts with')}</th><th>${t('We need them')}</th><th>${t('Free from')}</th><th>${t('Answer#respuesta')}</th><th>${t('Wait')}</th><th></th></tr></thead><tbody>
      ${j.subs.map(s => `<tr class="${s.key ? 'key' : ''}"><td><input type="checkbox" data-key="${s.user_id}" ${s.key ? 'checked' : ''} title="${esc(t('Key to start'))}"></td><td><b>${esc(s.name)}</b><div class="small muted">${s.trades.map(x => esc(tradeLabel(x))).join(', ')}</div></td>
        <td class="small">${s.first_task ? esc(taskTitle(s.first_task.title)) : '—'}</td><td class="nowrap">${fdate(s.needed_date)}</td><td class="nowrap ${s.free_from > s.needed_date ? 'neg' : ''}">${fdate(s.free_from)}</td>
        <td>${ansB(s)}</td><td class="nowrap ${s.too_long ? 'neg' : ''}">${s.wait_days ? t('{n} days', { n: s.wait_days }) + (s.too_long ? ' ⚠️' : '') : '—'}</td>
        <td>${s.row_id && s.asked_at ? `<button class="sm link" data-phone="${s.row_id}" title="${esc(t('If they answered by phone'))}">📞</button>` : ''}</td></tr>`).join('') || `<tr><td colspan="8" class="muted">${t('This job has no subs assigned yet.')}</td></tr>`}</tbody></table></div>
    <div class="row wrap" style="margin-top:.6rem"><button data-ask>📨 ${j.asked ? t('Ask again') : t('Ask the subs')}</button><button class="${['listo', 'opcion'].includes(j.state) ? 'primary' : ''}" data-go>🚀 ${t('Start on {d}#arrancar-el-d', { d: fdate(j.proposed_start) })}</button>${ME.role === 'owner' ? `<button class="sm link" data-out>${t('Remove from line')}</button>` : ''}</div></div>`;
}

// ================= v2.24: PLAN DEL DÍA =================
const PLAN_WHY = () => ({ tarea: t('Task'), atrasada: t('Late'), inspeccion: t('Inspection'), cita: t('Appointment'), seguimiento: t('Follow-up'), quedo: t('Left over') });
// Inicio: el plan de hoy arriba, para ir palomeando.
async function planTodayCard(app) {
  const p = await api('GET', '/api/plan?d=hoy');
  const c = document.createElement('div'); c.className = 'card plan-today';
  const open = p.items.filter(i => i.status !== 'movido');
  if (ME.role === 'worker' && !open.length) return; // al sub no se le muestra "no armó plan": menos ruido
  c.innerHTML = `<div class="row between"><h2>📋 ${t('My plan for today')} ${open.length ? `<span class="badge ${p.done === p.total ? 'b-hecho' : ''}">${p.done}/${p.total}</span>` : ''}</h2><a class="btn sm" href="#/plan?d=manana">${t('Tomorrow\'s plan')}</a></div>
    ${open.length ? `<div class="plan-list">${open.map(i => planRow(i, true)).join('')}</div>` : `<p class="small muted">${t('You didn\'t build a plan for today.')} <a href="#/plan">${t('Build it now')}</a></p>`}`;
  const h = app.querySelector('h1'); const anchor = h ? (h.closest('.row') || h) : null;
  if (anchor && anchor.parentNode === app) app.insertBefore(c, anchor.nextSibling); else app.insertBefore(c, app.firstChild);
  bindPlanRows(c, open, () => { c.remove(); planTodayCard(app); });
}
function planRow(i, compact) {
  return `<div class="plan-row ${i.status}" data-pid="${i.id}"><button type="button" class="pchk" data-done title="${esc(t('Done#hecho'))}">${i.status === 'hecho' ? '✓' : i.status === 'no' ? '✕' : ''}</button>
    <div class="pmain">${i.time ? `<span class="ptime">${esc(i.time)}</span> ` : ''}<span class="ptext">${esc(taskTitle(i.text))}</span>${i.job ? ` <span class="tr-chip small">${esc(i.job)}</span>` : ''}${i.assigned_by_name ? ` <span class="badge small">${t('requested by {x}', { x: esc(i.assigned_by_name.split(' ')[0]) })}</span>` : ''}${i.carried_from ? ` <span class="small muted">↻ ${t('from yesterday')}</span>` : ''}
      ${i.status === 'no' ? `<div class="small neg">${t('Could not: {x}', { x: esc(i.reason) })}</div>` : ''}</div>
    ${i.status === 'pendiente' ? `<button type="button" class="sm link" data-no>${t('Couldn\'t')}</button>` : `<button type="button" class="sm link" data-undo>${t('Undo')}</button>`}${compact ? '' : `${!i.assigned_by || i.mine_created ? '<button type="button" class="sm danger" data-del>✕</button>' : ''}`}</div>`;
}
function bindPlanRows(box, list, again) {
  $$('.plan-row[data-pid]', box).forEach(el => {
    const it = list.find(x => x.id === Number(el.dataset.pid)); if (!it) return;
    $('[data-done]', el).onclick = () => act(() => api('PUT', `/api/plan/items/${it.id}`, { status: it.status === 'hecho' ? 'pendiente' : 'hecho' })).then(again);
    const no = $('[data-no]', el); if (no) no.onclick = async () => { if (await formDialog({ title: t('Why couldn\'t it be done?'), fields: [{ name: 'reason', label: t('Reason'), required: true, hint: t('E.g. material didn\'t arrive, it rained, the client canceled') }], onSubmit: v => api('PUT', `/api/plan/items/${it.id}`, { status: 'no', reason: v.reason }) })) again(); };
    const un = $('[data-undo]', el); if (un) un.onclick = () => act(() => api('PUT', `/api/plan/items/${it.id}`, { status: 'pendiente' })).then(again);
    const del = $('[data-del]', el); if (del) del.onclick = () => act(() => api('DELETE', `/api/plan/items/${it.id}`)).then(again);
  });
}
// Pantalla del plan: hoy o mañana, de uno mismo o (si es jefe) de alguien de su equipo.
async function viewPlan(app, q) {
  const uid = q.get('user_id') || '', d = q.get('d') || (new Date().getHours() >= 14 ? 'manana' : 'hoy');
  const p = await api('GET', `/api/plan?d=${encodeURIComponent(d)}${uid ? '&user_id=' + uid : ''}`);
  const go = (nd, nu = uid) => { location.hash = `#/plan?d=${nd}${nu ? '&user_id=' + nu : ''}`; };
  const isSub = p.user.role === 'worker' && !p.mine;
  const jobs = ME.role === 'worker' ? [] : await api('GET', '/api/jobs').catch(() => []);
  const list = p.items.filter(i => i.status !== 'movido');
  app.innerHTML = `<div class="row between wrap"><h1 style="margin:0">📋 ${p.mine ? t('My plan') : t('{x}\'s plan', { x: esc(p.user.name) })}</h1>
      ${p.team.length > 1 ? `<select id="pl_who" style="width:auto">${p.team.map(u => `<option value="${u.id}" ${u.id === p.user.id ? 'selected' : ''}>${esc(u.name)}${u.role === 'worker' ? ' · ' + t('Sub') : u.role === 'pm' ? ' · PM' : u.role === 'sales' ? ' · ' + t('Sales') : ''}</option>`).join('')}</select>` : ''}</div>
    <nav class="seg"><a href="#" data-d="hoy" class="${p.date === p.today ? 'on' : ''}">${t('Today')} · ${fdate(p.today)}</a><a href="#" data-d="manana" class="${p.date === p.tomorrow ? 'on' : ''}">${t('Tomorrow')} · ${fdate(p.tomorrow)}</a></nav>
    <div class="card"><div class="row between"><h2>${t('Plan for {d}', { d: fdate(p.date) })} ${list.length ? `<span class="badge ${p.done === p.total ? 'b-hecho' : ''}">${p.done}/${p.total}</span>` : ''}</h2></div>
      ${!p.mine ? `<p class="small muted">${isSub ? t('For subs: say what is needed and on which job, no schedule. They are independent contractors.') : t('What you add is sent as a notice and marked "requested by {x}".', { x: esc(ME.name.split(' ')[0]) })}</p>` : ''}
      ${list.length ? `<div class="plan-list">${list.map(i => planRow({ ...i, mine_created: i.created_by === (ME.pmId || ME.id) }, false)).join('')}</div>` : `<p class="empty">${t('Nothing in this plan yet.')}</p>`}
      <form id="pl_add" class="plan-add"><input name="text" placeholder="${esc(t('What needs to be done?'))}" required>${isSub ? '' : `<input name="time" type="time" style="width:auto">`}
        ${jobs.length ? `<select name="job_id" style="width:auto"><option value="">${t('— job —')}</option>${jobs.filter(j => ['activo', 'cotizado', 'prospecto'].includes(j.status)).map(j => `<option value="${j.id}">${esc(j.client_name)}</option>`).join('')}</select>` : ''}
        <button class="primary">${t('+ Add')}</button></form></div>
    ${p.suggestions.length ? `<div class="card"><h2>💡 ${t('The app suggests')}</h2><p class="small muted">${t('What we already know for that day. Tap + to add it to the plan.')}</p>
      <div class="plan-list">${p.suggestions.map((s, k) => `<div class="plan-row sug"><span class="badge small">${esc(PLAN_WHY()[s.why] || '')}</span><div class="pmain">${s.time ? `<span class="ptime">${esc(s.time)}</span> ` : ''}${esc(taskTitle(s.text))}${s.job ? ` <span class="tr-chip small">${esc(s.job)}</span>` : ''}</div><button type="button" class="sm primary" data-sug="${k}">+</button></div>`).join('')}</div>
      <button class="sm" id="pl_all">${t('Add all')}</button></div>` : ''}
    ${p.team.length > 1 ? `<div class="card" id="pl_team"></div>` : ''}`;
  const again = () => viewPlan(app, q);
  $$('[data-d]', app).forEach(a => { a.onclick = e => { e.preventDefault(); go(a.dataset.d); }; });
  if ($('#pl_who')) $('#pl_who').onchange = e => go(d, Number(e.target.value) === (ME.pmId || ME.id) ? '' : e.target.value);
  bindPlanRows(app, list, again);
  const add = s => api('POST', '/api/plan/items', { user_id: p.user.id, date: p.date, text: s.text, job_id: s.job_id || null, ref: s.ref || '', time: s.time || '' });
  $('#pl_add').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target); try { await add({ text: f.get('text'), time: f.get('time') || '', job_id: f.get('job_id') ? Number(f.get('job_id')) : null }); again(); } catch (er) { toast(er.message, true); } };
  $$('[data-sug]', app).forEach(b => { b.onclick = async () => { try { await add(p.suggestions[Number(b.dataset.sug)]); again(); } catch (er) { toast(er.message, true); } }; });
  if ($('#pl_all')) $('#pl_all').onclick = async () => { for (const s of p.suggestions) { try { await add(s); } catch { /* */ } } again(); };
  const tb = $('#pl_team');
  if (tb) { const tm = await api('GET', `/api/plan/team?d=${p.date}`).catch(() => null); if (tm) {
    tb.innerHTML = `<h2>👥 ${t('Team plan · {d}', { d: fdate(tm.date) })}</h2><div class="table-wrap"><table><tbody>${tm.people.map(u => `<tr class="click" data-u="${u.id}"><td><b>${esc(u.name)}</b> <span class="small muted">${u.role === 'worker' ? t('Sub') : u.role === 'pm' ? 'PM' : u.role === 'sales' ? t('Sales') : t('Owner')}</span></td>
      <td>${u.total ? `<div class="bar" style="width:140px"><span style="width:${Math.round(u.done * 100 / u.total)}%"></span></div>` : `<span class="small muted">${t('no plan')}</span>`}</td><td class="small">${u.total ? t('{a} of {b} done', { a: u.done, b: u.total }) : ''}${u.no ? ` · <span class="neg">${t('{n} could not', { n: u.no })}</span>` : ''}</td><td><span class="btn sm">${t('Build')}</span></td></tr>`).join('')}</tbody></table></div>`;
    $$('[data-u]', tb).forEach(r => { r.onclick = () => go(d, Number(r.dataset.u) === (ME.pmId || ME.id) ? '' : r.dataset.u); });
  } }
}

// ===================== v2.25 — Historial diario de la obra =====================
// Lo que pasó cada día, junto solo. Se guarda en inglés; cada quien lo lee en su idioma. A las 10 PM se cierra solo.
const HIST_KIND = { report: () => t('Daily report'), internal: () => '🔒 ' + t('Internal note') };
async function tabHistory(box, d, { id }) {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const h = await api('GET', `/api/jobs/${id}/history${q.get('d') ? '?d=' + encodeURIComponent(q.get('d')) : ''}`);
  const L = LANG === 'en' ? 'en' : 'es';
  const go = day => { location.hash = `#/obra/${id}/historial?d=${day}`; };
  const i = h.days.indexOf(h.date);
  const prev = h.days[i + 1], next = i > 0 ? h.days[i - 1] : null;
  const isToday = h.date === h.today;
  box.innerHTML = `<div class="card hist">
    <div class="row between wrap"><h2>📒 ${t('Daily log')}</h2>
      <div class="row"><button class="sm" data-prev ${prev ? '' : 'disabled'}>‹</button><input type="date" data-day value="${h.date}" max="${h.today}"><button class="sm" data-next ${next ? '' : 'disabled'}>›</button></div></div>
    <div class="row between wrap hist-status"><div><b>${fdate(h.date)}</b>${isToday ? ` · ${t('today')}` : ''}
      ${h.closed ? `<span class="badge b-hecho">🔒 ${h.auto ? t('Closed automatically at 10 PM') : t('Closed by {x}', { x: esc(h.closed_by) })}</span>` : `<span class="badge">${t('Open')}</span> <span class="small muted">${t('Closes on its own at 10 PM')}</span>`}</div>
      <div class="row">${h.can_close ? `<button class="sm" data-close>🔒 ${t('Close the day')}</button>` : ''}
        <a class="btn sm" target="_blank" rel="noopener" href="/api/jobs/${id}/history/pdf?d=${h.date}">📄 ${t('Day PDF')}</a>
        <a class="btn sm" target="_blank" rel="noopener" href="/api/jobs/${id}/history/pdf">📚 ${t('Whole job PDF')}</a></div></div>
    <p class="small muted">${t('It builds itself from what happens on the job. It is stored in English (company record); you read it in your language. It never includes money amounts.')} <a target="_blank" rel="noopener" href="/api/jobs/${id}/history/pdf?d=${h.date}&lang=es">${t('PDF in Spanish')}</a></p>
    ${!h.closed && !h.report ? `<div class="hist-miss"><span>⚠️ ${isToday ? t('There is no daily report yet.') : t('That day had no report.')}</span> <button class="sm primary" data-report>${t('+ Today\'s report')}</button></div>` : ''}
    ${h.weather && (h.weather[L] || h.weather.en) || h.crew ? `<p class="small">${h.weather && (h.weather[L] || h.weather.en) ? `🌤️ ${esc(h.weather[L] || h.weather.en)}` : ''}${h.crew ? ` · 👷 ${esc(h.crew)}` : ''}</p>` : ''}
    ${h.lines.length ? `<ul class="hist-lines">${h.lines.map(l => `<li><span class="htime">${esc(l.t || '')}</span><span class="hicon">${l.icon}</span><span>${esc(l[L] || l.en)}</span></li>`).join('')}</ul>` : `<p class="empty">${t('Nothing recorded that day.')}</p>`}
    ${h.notes.map(n => `<div class="hist-note ${n.kind}"><div class="small"><b>${HIST_KIND[n.kind] ? HIST_KIND[n.kind]() : ''}</b> · ${esc(n.by)} ${esc(n.t || '')}</div><div>${esc(n[L] || n.orig)}</div>${n[L] && n.orig && n[L] !== n.orig ? `<div class="small muted">${t('Original')}: ${esc(n.orig)}</div>` : ''}</div>`).join('')}
    ${h.photos.length ? `<div class="pp">${h.photos.slice(0, 12).map(p => `<span class="thumb"><img src="/files/${p}" data-view="${p}" alt="" loading="lazy"></span>`).join('')}</div>` : ''}
    ${h.late.length ? `<h3>${t('Late entries')}</h3>${h.late.map(n => `<div class="hist-note late"><div class="small"><b>${esc(n.by)}</b> · ${esc(n.t)} · ${fdate(n.d)}</div><div>${esc(n[L] || n.orig)}</div></div>`).join('')}` : ''}
    ${h.closed ? `<form class="row hist-add" data-late><input name="text" placeholder="${esc(t('Late entry: something missing from that day'))}" maxlength="2000"><button class="primary sm">${t('Add')}</button></form><p class="small muted">${t('A closed day does not change. What you add is recorded with your name, date and time.')}</p>` : ''}
  </div>`;
  bindPhotoViews(box);
  $('[data-prev]', box).onclick = () => prev && go(prev);
  $('[data-next]', box).onclick = () => next && go(next);
  $('[data-day]', box).onchange = e => e.target.value && go(e.target.value);
  const rep = $('[data-report]', box); if (rep) rep.onclick = () => dailyDialog(d.job, () => tabHistory(box, d, { id }));
  const cl = $('[data-close]', box); if (cl) cl.onclick = async () => { if (await confirmDialog(t('Close the day? It will no longer change; afterwards only late entries can be added.'))) act(() => api('POST', `/api/jobs/${id}/history/close`, { date: h.date }), t('Day closed')).then(() => tabHistory(box, d, { id })); };
  const lf = $('[data-late]', box); if (lf) lf.onsubmit = e => { e.preventDefault(); const v = lf.text.value.trim(); if (!v) return; act(() => api('POST', `/api/jobs/${id}/history/notes`, { date: h.date, text: v }), t('Saved')).then(() => tabHistory(box, d, { id })); };
}
// Inicio de dueños y PM: después de las 6:30 PM, las obras que trabajaron hoy y no tienen reporte del día.
async function historyTodayCard(app) {
  const r = await api('GET', '/api/history/today');
  const miss = r.jobs.filter(j => !j.report && !j.closed);
  if (!r.after || !miss.length) return;
  const c = document.createElement('div'); c.className = 'card hist-today';
  c.innerHTML = `<h2>📒 ${t('Daily report missing')}</h2><p class="small muted">${t('These jobs had work today and nobody wrote what happened. The day closes on its own at 10 PM.')}</p>
    ${miss.map(j => `<a class="row between hist-job" href="#/obra/${j.id}/historial"><span><b>${esc(j.code)}</b> ${esc(j.name)}</span><span class="small muted">${j.lines} ${t('things recorded')}</span></a>`).join('')}`;
  const h = app.querySelector('h1'); const anchor = h ? (h.closest('.row') || h) : null;
  if (anchor && anchor.parentNode === app) app.insertBefore(c, anchor.nextSibling); else app.insertBefore(c, app.firstChild);
}

// ===================== v2.26 — Puestos y permisos =====================
// Qué pestañas de Gastos ve cada quien. Administración: empresa y tickets (y obras con el permiso). Contadora: las tres.
function officeModes() {
  if (ME.role === 'admin') return [...((ME.tools || []).includes('gastos_obras') ? ['obras'] : []), 'empresa', 'tickets'];
  return ['obras', 'empresa', 'tickets'];
}
// La oficina no edita ni borra lo ya registrado; la contadora solo ve.
function officeTrim(app) {
  if (!OFFICE()) return;
  $$('[data-ed], [data-del], #ctax', app).forEach(e => e.remove());
  if (ME.role === 'accountant') $$('#cadd, #xscan, #xrcp', app).forEach(e => e.remove());
  if (ME.role === 'admin') $$('#acsv, #csv', app).forEach(e => (e.closest('.field') || e).remove());
}
// Inicio de Administración y de la Contadora.
async function viewOffice(app) {
  const o = await api('GET', '/api/office');
  if (ME.role === 'admin') {
    app.innerHTML = `<div class="row between wrap"><h1>${t('Hi, {x}', { x: esc(ME.name.split(' ')[0]) })}</h1>
      <div class="row"><button class="primary" id="oscan">📷 ${t('Scan receipts')}</button><button id="orcp">🧾 ${t('Record ticket')}</button></div></div>
      <div class="okpis">
        <a class="card okpi" href="#/gastos"><div class="small muted">${t('Receipts to assign')}</div><div class="big">${o.scans_waiting}</div></a>
        <a class="card okpi" href="#/gastos"><div class="small muted">${t('Receipts this month')}</div><div class="big">${o.receipts_month}</div><div class="small muted">${t('{n} uploaded by you', { n: o.mine_month })}</div></a>
        <a class="card okpi" href="#/gastos"><div class="small muted">${t('Company spending this month')}</div><div class="big">${fmt0(o.company_month_cents)}</div></a></div>
      <div data-scans></div>
      <div class="card small muted">🏢 ${t('Your position: <b>Office admin</b>. You record receipts and company expenses. You do not see job prices, profit or payments; corrections and deletions are done by an owner.')}</div>`;
    $('#oscan').onclick = () => scanFlow(null, () => viewOffice(app));
    $('#orcp').onclick = async () => { if (await receiptDialog({})) viewOffice(app); };
    const sb = $('[data-scans]', app); ownerScansCard(sb, () => viewOffice(app)).catch(() => sb.remove());
    planTodayCard(app).catch(() => {});
    docsAlertCard(app).catch(() => {});
    return;
  }
  const y = new Date().getFullYear();
  const f = viewOffice.f || { from: `${y}-01-01`, to: today() };
  const prof = await api('GET', `/api/reports/profit?year=${f.from.slice(0, 4)}`).catch(() => null);
  const q = `from=${f.from}&to=${f.to}`;
  app.innerHTML = `<h1>${t('Accounting')}</h1>
    <div class="card"><div class="fields" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">
      <div class="field"><label>${t('From')}</label><input type="date" id="af" value="${f.from}"></div><div class="field"><label>${t('To')}</label><input type="date" id="at" value="${f.to}"></div></div>
      <h2>⬇ ${t('Download for Excel or QuickBooks')}</h2>
      <div class="dl-grid">
        <a class="btn" href="/api/accounting.csv?${q}" download>🧾 ${t('Job and company expenses')}</a>
        <a class="btn" href="/api/export/gastos?${q}" download>🏗️ ${t('Job expenses (QuickBooks)')}</a>
        <a class="btn" href="/api/export/pagos?${q}" download>💵 ${t('Client payments')}</a>
        <a class="btn" href="/api/export/bills?${q}" download>📄 ${t('Approved sub invoices')}</a>
        <a class="btn" href="/api/papers-1099?year=${f.from.slice(0, 4)}" download>🗂️ ${t('1099 report for {y}', { y: f.from.slice(0, 4) })}</a>
      </div></div>
    <div class="okpis">
      <div class="card okpi"><div class="small muted">${t('Receipts this month')}</div><div class="big">${o.receipts_month}</div></div>
      <div class="card okpi"><div class="small muted">${t('Company spending this month')}</div><div class="big">${fmt0(o.company_month_cents)}</div></div>
      ${prof ? `<div class="card okpi"><div class="small muted">${t('Job profit {y}', { y: prof.year })}</div><div class="big">${fmt0(prof.totals.profit_cents)}</div><div class="small muted">${prof.totals.margin_pct ?? '—'}% · ${t('{n} jobs', { n: prof.totals.jobs })}</div></div>` : ''}</div>
    ${prof && prof.by_type.length ? `<div class="card"><h2>${t('Profit by project type')}</h2><div class="table-wrap"><table><thead><tr><th>${t('Type')}</th><th class="num">${t('Jobs')}</th><th class="num">${t('Contract')}</th><th class="num">${t('Spent')}</th><th class="num">${t('Profit')}</th><th class="num">%</th></tr></thead><tbody>
      ${prof.by_type.map(r => `<tr><td>${esc(typeLabel(r.project_type))}</td><td class="num">${r.jobs}</td><td class="num">${fmt0(r.contract_cents)}</td><td class="num">${fmt0(r.spent_cents)}</td><td class="num">${fmt0(r.profit_cents)}</td><td class="num">${r.margin_pct ?? '—'}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    <div data-mc></div>
    <div class="card small muted">📒 ${t('Your position: <b>Accountant</b>. You can see and download all the money information, but you cannot change anything. In "Expenses" you see every expense and every receipt with its photo.')}</div>`;
  monthCloseCard($('[data-mc]', app)).catch(e => console.error(e));
  const upd = () => { viewOffice.f = { from: $('#af').value, to: $('#at').value }; viewOffice(app); };
  $('#af').onchange = upd; $('#at').onchange = upd;
}
// Equipo: qué puede hacer cada puesto (tabla clara) — para que el dueño escoja bien.
const PERM_LABEL = () => ({ ventas: t('Sales tool (calendar, appointments, estimates)'), cuadrilla: t('Crew lead: writes the daily report for their jobs'), gastos_obras: t('Sees job expenses (no prices or profit)'), reparto: t('Sees the profit split between partners') });
const PERM_ROLES = { ventas: ['owner', 'pm'], cuadrilla: ['worker'], gastos_obras: ['admin'], reparto: ['accountant'] };
function rolesMatrixCard() {
  const Y = '✅', N = '—', P = '🔸';
  const cols = ['owner', 'pm', 'sales', 'admin', 'accountant', 'worker', 'client'];
  const R = ROLE();
  const rows = [
    [t('See jobs'), [Y, t('Their own'), N, N, t('Numbers only'), t('Their own'), t('Their own#la-suya')]],
    [t('Prices, contract and profit'), [Y, Y, t('Their estimates'), N, Y, N, t('Their price')]],
    [t('Tasks, photos and calendar'), [Y, Y, N, N, N, Y, t('Progress')]],
    [t('Scan and record receipts'), [Y, Y, N, Y, N, Y, N]],
    [t('Company expenses'), [Y, N, N, Y, t('View'), N, N]],
    [t('Approve payments and money changes'), [Y, N, N, N, N, N, N]],
    [t('Daily report'), [Y, Y, N, N, N, P, t('Sees it')]],
    [t('Download reports for the accountant'), [Y, N, N, N, Y, N, N]],
    [t('Add users and permissions'), [Y, N, N, N, N, N, N]],
  ];
  return `<div class="card"><h2>🧩 ${t('Positions and permissions')}</h2><p class="small muted">${t('What each position can do. 🔸 = only with the per-person permission (turn it on when editing the person).')}</p>
    <div class="table-wrap"><table class="matrix"><thead><tr><th></th>${cols.map(c => `<th>${esc(R[c])}</th>`).join('')}</tr></thead><tbody>
    ${rows.map(([l, v]) => `<tr><td><b>${esc(l)}</b></td>${v.map(x => `<td class="c">${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="small muted">${t('Only the owners see all of the company\'s money and approve payments. The office admin and the accountant can never delete what is already recorded.')}</p></div>`;
}
// Encargado de cuadrilla: reporte del día de su obra (interno; lo ven los dueños y el PM, no el cliente).
function crewDailyDialog(job, after) {
  const d = document.createElement('dialog');
  d.innerHTML = `<form novalidate><h2>📒 ${t('Daily report')} · ${esc(job.client_name)}</h2>
    <p class="small muted">${t('The owners and the project manager see it. It stays in the job\'s daily log.')}</p><div class="fields">
    <div class="field"><label>${t('Date')}</label><input type="date" name="date" value="${today()}" max="${today()}"></div>
    <div class="field"><label>${t('Weather')}</label><input name="weather" placeholder="${esc(t('Sunny, 75°'))}"></div>
    <div class="field full"><label>${t('Crew')}</label><input name="crew" placeholder="${esc(t('Who worked'))}"></div>
    <div class="field full"><label>${t('What was done today')}</label><textarea name="notes" rows="4" required></textarea></div>
    <div class="field full"><label>${t('Photos')}</label><div data-pp></div></div></div>
    <p class="error-msg" hidden></p><div class="foot"><button type="button" data-x>${t('Cancel')}</button><button class="primary" type="submit">${t('Save')}</button></div></form>`;
  document.body.appendChild(d);
  const getPhotos = photoPicker($('[data-pp]', d));
  $('[data-x]', d).onclick = () => d.close();
  d.addEventListener('close', () => d.remove());
  $('form', d).onsubmit = async e => {
    e.preventDefault(); const f = e.target, btn = $('button[type=submit]', d); btn.disabled = true;
    try {
      await api('POST', `/api/jobs/${job.id}/logs`, { date: f.date.value, weather: f.weather.value, crew: f.crew.value, client_notes: f.notes.value, photos: getPhotos() });
      d.close(); toast(t('Report saved')); if (after) after();
    } catch (err) { const m = $('.error-msg', d); m.hidden = false; m.textContent = err.message; btn.disabled = false; }
  };
  d.showModal();
}

// ===================== v2.27 — Documentos =====================
const CDOC_KIND = () => ({ licencia: t('License'), seguro: t('Insurance'), registro: t('City registration'), w9: t('Company W-9'), contrato: t('Contract or agreement'), otro: t('Other') });
const DSTATE = () => ({ vigente: ['b-hecho', t('Current')], por_vencer: ['b-urg', t('Expires soon')], vencido: ['b-late', t('Overdue')], sin_fecha: ['', t('No expiration')] });
const dstate = s => { const [c, l] = DSTATE()[s] || ['', s]; return `<span class="badge ${c}">${esc(l)}</span>`; };
// Página Documentos: papeles de la compañía (y plantillas para los dueños).
async function viewCompanyDocs(app) {
  const r = await api('GET', '/api/company-docs');
  const own = ME.role === 'owner' && !ME.is_agent;
  app.innerHTML = `<div class="row between wrap"><h1>${t('Documents')}</h1>${r.can_manage ? `<button class="primary" id="cd_add">${t('+ Company document')}</button>` : ''}</div>
    <div class="card"><h2>🏢 ${t('Company documents')}</h2>
      <p class="small muted">${t('Licenses, insurance, registration in each city, company W-9… We alert you 30 days before they expire and on the day they expire.')}</p>
      ${r.docs.length ? `<div class="doc-list">${r.docs.map(x => `<div class="doc-row" data-id="${x.id}"><span class="doc-ic">${x.mime === 'application/pdf' ? '📄' : x.has_file ? '🖼️' : '📁'}</span>
        <div class="doc-main"><b>${esc(x.title)}</b> ${dstate(x.state)}<div class="small muted">${esc(CDOC_KIND()[x.kind] || x.kind)}${x.city ? ' · ' + esc(x.city) : ''}${x.number ? ' · #' + esc(x.number) : ''}${x.expires ? ' · ' + t('expires {d}', { d: fdate(x.expires) }) : ''}</div>${x.notes ? `<div class="small">${esc(x.notes)}</div>` : ''}</div>
        <div class="row">${x.has_file ? `<a class="btn sm" target="_blank" rel="noopener" href="/api/company-docs/${x.id}/file">👁 ${t('View')}</a>` : `<span class="badge b-late">${t('No file')}</span>`}${r.can_manage ? `<button class="sm" data-ed>✎</button>` : ''}${own ? `<button class="sm danger" data-del>✕</button>` : ''}</div></div>`).join('')}</div>`
        : `<p class="empty">${t('No documents yet. Upload the license, the insurance and the registration for each city where you work.')}</p>`}</div>
    <div data-tpl></div>`;
  const fields = (x = {}) => [
    { name: 'kind', label: t('Type'), type: 'select', value: x.kind || 'registro', options: Object.entries(CDOC_KIND()) },
    { name: 'title', label: t('Name'), required: true, value: x.title || '', hint: t('E.g. Contractor registration — Plano') },
    { name: 'city', label: t('City (if it applies)'), value: x.city || '' }, { name: 'number', label: t('Number'), value: x.number || '' },
    { name: 'issued', label: t('From'), type: 'date', value: x.issued || '' }, { name: 'expires', label: t('Expires'), type: 'date', value: x.expires || '', hint: t('Leave empty if it does not expire') },
    { name: 'file', label: x.id ? t('New file (if you renewed it)') : t('File (PDF or photo)'), type: 'doc' },
    { name: 'notes', label: t('Notes'), type: 'textarea', value: x.notes || '' }];
  const clean = v => { const o = { ...v }; if (!o.file) delete o.file; return o; };
  if ($('#cd_add', app)) $('#cd_add', app).onclick = async () => { if (await formDialog({ title: t('Company document'), fields: fields(), onSubmit: v => api('POST', '/api/company-docs', clean(v)) })) { toast(t('Saved')); viewCompanyDocs(app); } };
  $$('.doc-row', app).forEach(el => { const x = r.docs.find(y => y.id === Number(el.dataset.id));
    const ed = $('[data-ed]', el); if (ed) ed.onclick = async () => { if (await formDialog({ title: x.title, fields: fields(x), onSubmit: v => api('PUT', `/api/company-docs/${x.id}`, clean(v)) })) { toast(t('Saved')); viewCompanyDocs(app); } };
    const dl = $('[data-del]', el); if (dl) dl.onclick = async () => { if (await confirmDialog(t('Delete “{x}”?', { x: x.title }))) act(() => api('DELETE', `/api/company-docs/${x.id}`), t('Deleted')).then(() => viewCompanyDocs(app)); }; });
  if (own) templatesCard($('[data-tpl]', app)).catch(e => console.error(e));
}
const TPL_NAME = () => ({ contrato: t('Contract'), change_order: 'Change order', garantia: t('Warranty certificate') });
async function templatesCard(box) {
  const r = await api('GET', '/api/doc-templates');
  box.className = 'card';
  box.innerHTML = `<h2>📝 ${t('Templates')}</h2><p class="small muted">${t('They fill in with the job\'s information and come out as a PDF ready to sign (in the job → Contract and warranties). Change the text as you like and have your attorney review it.')}</p>
    <div class="doc-list">${r.templates.map(x => `<div class="doc-row" data-k="${x.key}"><span class="doc-ic">📝</span><div class="doc-main"><b>${esc(TPL_NAME()[x.key])}</b> ${x.custom ? `<span class="badge b-en_progreso">${t('Your text')}</span>` : `<span class="badge">${t('App text')}</span>`}</div>
      <div class="row"><button class="sm" data-ed>✎ ${t('Change text')}</button></div></div>`).join('')}</div>`;
  $$('.doc-row', box).forEach(el => { const x = r.templates.find(y => y.key === el.dataset.k);
    $('[data-ed]', el).onclick = async () => {
      const v = await formDialog({ title: TPL_NAME()[x.key], wide: true,
        intro: t('Data goes between double braces, for example {{client_name}}. Available:') + ' ' + r.fields.map(f => `{{${f}}}`).join(' ') + '. ' + t('A line starting with # is a title; with ## a subtitle; with - a list item.'),
        extraButton: x.custom ? { label: t('Go back to the app text'), onClick: async () => { await api('PUT', `/api/doc-templates/${x.key}`, { reset: true }); toast(t('Done')); templatesCard(box); } } : null,
        fields: [{ name: 'body', label: t('Text'), type: 'textarea', rows: 18, value: x.body, required: true }],
        onSubmit: v => api('PUT', `/api/doc-templates/${x.key}`, { body: v.body }) });
      if (v) { toast(t('Saved')); templatesCard(box); }
    }; });
}
// Pestaña de la obra: contrato, change orders en PDF y garantías.
async function tabDocuments(box, d, { id, reload }) {
  const [r, w] = await Promise.all([api('GET', `/api/jobs/${id}/docs`), api('GET', `/api/jobs/${id}/warranties`)]);
  const owner = ME.role === 'owner' && !ME.is_agent;
  const contr = r.docs.filter(x => x.kind === 'contrato'), gar = r.docs.filter(x => x.kind === 'garantia');
  const cos = (d.changes || []);
  const row = x => `<div class="doc-row" data-id="${x.id}"><span class="doc-ic">${docIcon(x)}</span><div class="doc-main"><b>${esc(x.title)}</b> ${x.status === 'aprobado' ? `<span class="badge b-hecho">✍️ ${t('Signed')}</span>` : `<span class="badge">${t('Not signed')}</span>`}
      <div class="small muted">${fdate(x.created_at.slice(0, 10))}${x.by ? ' · ' + esc(x.by) : ''}${x.approved_at ? ' · ' + t('signed {d}', { d: fdate(x.approved_at.slice(0, 10)) }) : ''}</div>
      <div class="doc-share"><label class="check small"><input type="checkbox" data-sc ${x.share_client ? 'checked' : ''}> 🏠 ${t('Client can see it')}</label></div></div>
    <div class="row">${docLink(x)}${owner && x.status !== 'aprobado' ? `<button class="sm primary" data-sig>✍️ ${t('Signed')}</button><button class="sm danger" data-del>✕</button>` : ''}</div></div>`;
  box.innerHTML = `<div class="card"><div class="row between wrap"><h2>✍️ ${t('Contract')}</h2><div class="row"><button class="primary" id="g_con">📝 ${t('Make contract')}</button><button id="u_con">⬆ ${t('Upload contract')}</button></div></div>
      <p class="small muted">${t('"Make contract" fills it in with the job\'s information (client, address, price, payments, dates). Print it or send it, and when it is signed tap "Signed" and upload the signed copy: it can no longer be changed or deleted. Subs never see it.')}</p>
      ${contr.length ? `<div class="doc-list">${contr.map(row).join('')}</div>` : `<p class="empty">${t('No contract yet.')}</p>`}
      ${cos.length ? `<div class="row" style="margin-top:.6rem"><select id="co_sel">${cos.map(c => `<option value="${c.id}">${esc(c.code || '#' + c.id)} · ${esc(c.description)} · ${fmt(c.price_cents)}</option>`).join('')}</select><button id="g_co">📝 ${t('Make change order PDF')}</button></div>` : ''}</div>
    <div class="card"><div class="row between wrap"><h2>🛡️ ${t('Warranties')}</h2><div class="row"><button id="w_add">${t('+ Manufacturer warranty')}</button><button id="g_gar" ${w.workmanship.completed ? '' : 'disabled'}>📝 ${t('Warranty certificate')}</button></div></div>
      <div class="wk">${w.workmanship.completed ? `🛠️ <b>${t('Workmanship warranty: {n} months', { n: w.workmanship.months })}</b> · ${t('completed {d}', { d: fdate(w.workmanship.completed) })} · ${t('valid until {d}', { d: fdate(w.workmanship.until) })} ${dstate(w.workmanship.state)}`
        : `🛠️ ${t('The workmanship warranty ({n} months) starts when the job is completed.', { n: w.workmanship.months })}`}</div>
      ${w.items.length ? `<div class="doc-list">${w.items.map(x => `<div class="doc-row" data-w="${x.id}"><span class="doc-ic">🏭</span><div class="doc-main"><b>${esc(x.item)}</b> ${dstate(x.state)}<div class="small muted">${esc([x.brand, x.model].filter(Boolean).join(' · '))}${x.serial ? ' · S/N ' + esc(x.serial) : ''} · ${t('until {d}', { d: fdate(x.expires) })}</div>${x.notes ? `<div class="small">${esc(x.notes)}</div>` : ''}</div>
        <div class="row">${x.has_file ? `<a class="btn sm" target="_blank" rel="noopener" href="/api/warranties/${x.id}/file">👁 ${t('View')}</a>` : ''}<button class="sm" data-wed>✎</button>${owner ? '<button class="sm danger" data-wdel>✕</button>' : ''}</div></div>`).join('')}</div>`
        : `<p class="small muted">${t('Add the manufacturer warranties for what was installed (heaters, fans, kitchen…). The client sees them in their portal and we alert you before they expire.')}</p>`}
      ${gar.length ? `<div class="doc-list">${gar.map(row).join('')}</div>` : ''}</div>`;
  const gen = async (template, extra = {}) => { try { const x = await api('POST', `/api/jobs/${id}/generate`, { template, ...extra }); toast(t('Done: {x}', { x: x.title })); window.open(`/api/job-docs/${x.id}/file`, '_blank'); reload(); } catch (e) { toast(e.message, true); } };
  $('#g_con', box).onclick = () => gen('contrato');
  if ($('#g_co', box)) $('#g_co', box).onclick = () => gen('change_order', { co_id: Number($('#co_sel', box).value) });
  $('#g_gar', box).onclick = () => gen('garantia');
  $('#u_con', box).onclick = async () => { if (await formDialog({ title: t('Upload contract'), fields: [{ name: 'file', label: t('Contract (PDF or photo)'), type: 'doc', required: true }, { name: 'title', label: t('Name'), value: t('Contract') }, { name: 'share_client', label: t('Let the client see it in their portal'), type: 'check', value: true }],
    onSubmit: v => api('POST', `/api/jobs/${id}/docs`, { kind: 'contrato', ...v }) })) { toast(t('Saved')); reload(); } };
  const wFields = (x = {}) => [
    { name: 'item', label: t('What it is'), required: true, value: x.item || '', hint: t('E.g. Electric heater') }, { name: 'brand', label: t('Brand'), value: x.brand || '' },
    { name: 'model', label: t('Model'), value: x.model || '' }, { name: 'serial', label: t('Serial number'), value: x.serial || '' },
    { name: 'starts', label: t('From'), type: 'date', value: x.starts || w.workmanship.completed || today() }, { name: 'years', label: t('Years of warranty'), type: 'number', value: x.id ? '' : '1', hint: t('Or enter the exact date below') },
    { name: 'expires', label: t('Expires'), type: 'date', value: x.expires || '' }, { name: 'file', label: t('Warranty or manual (PDF or photo)'), type: 'doc' }, { name: 'notes', label: t('Notes'), type: 'textarea', value: x.notes || '' }];
  const wclean = v => { const o = { ...v }; if (!o.file) delete o.file; if (!o.expires) delete o.expires; return o; };
  $('#w_add', box).onclick = async () => { if (await formDialog({ title: t('Manufacturer warranty'), fields: wFields(), onSubmit: v => api('POST', `/api/jobs/${id}/warranties`, wclean(v)) })) { toast(t('Saved')); reload(); } };
  $$('[data-w]', box).forEach(el => { const x = w.items.find(y => y.id === Number(el.dataset.w));
    $('[data-wed]', el).onclick = async () => { if (await formDialog({ title: x.item, fields: wFields(x), onSubmit: v => api('PUT', `/api/warranties/${x.id}`, wclean(v)) })) reload(); };
    const dl = $('[data-wdel]', el); if (dl) dl.onclick = async () => { if (await confirmDialog(t('Delete the warranty for {x}?', { x: x.item }))) act(() => api('DELETE', `/api/warranties/${x.id}`), t('Deleted')).then(reload); }; });
  $$('.doc-row[data-id]', box).forEach(el => { const x = r.docs.find(y => y.id === Number(el.dataset.id));
    const sc = $('[data-sc]', el); if (sc) sc.onchange = () => act(() => api('PUT', `/api/job-docs/${x.id}`, { share_client: sc.checked }), t('Saved'));
    const dl = $('[data-del]', el); if (dl) dl.onclick = async () => { if (await confirmDialog(t('Delete this document?'))) act(() => api('DELETE', `/api/job-docs/${x.id}`), t('Deleted')).then(reload); };
    const sg = $('[data-sig]', el); if (sg) sg.onclick = async () => { if (await formDialog({ title: t('Mark as signed'), intro: t('Once signed, this document cannot be changed or deleted. Upload the signed copy if you have it.'), submit: t('Signed'),
      fields: [{ name: 'file', label: t('Signed copy (PDF or photo)'), type: 'doc' }], onSubmit: v => api('POST', `/api/job-docs/${x.id}/signed`, v.file ? { file: v.file } : {}) })) { toast(t('Saved')); reload(); } }; });
}
// Portal del cliente: sus garantías.
async function clientWarrantyCard(app, j) {
  const w = await api('GET', `/api/jobs/${j.id}/warranties`);
  if (!w.workmanship.completed && !w.items.length) return;
  const c = document.createElement('div'); c.className = 'card';
  c.innerHTML = `<h2>🛡️ ${t('Your warranties')}</h2>
    ${w.workmanship.completed ? `<div class="wk">🛠️ <b>${t('Workmanship warranty: {n} months', { n: w.workmanship.months })}</b> · ${t('valid until {d}', { d: fdate(w.workmanship.until) })}</div>` : ''}
    ${w.items.map(x => `<div class="doc-row"><span class="doc-ic">🏭</span><div class="doc-main"><b>${esc(x.item)}</b><div class="small muted">${esc([x.brand, x.model].filter(Boolean).join(' · '))}${x.serial ? ' · S/N ' + esc(x.serial) : ''} · ${t('until {d}', { d: fdate(x.expires) })}</div></div><div class="row">${x.has_file ? `<a class="btn sm" target="_blank" rel="noopener" href="/api/warranties/${x.id}/file">👁 ${t('View')}</a>` : ''}</div></div>`).join('')}`;
  ($('.portal', app) || app).appendChild(c);
}
// Inicio de dueños y oficina: papeles por vencer.
async function docsAlertCard(app) {
  const r = await api('GET', '/api/company-docs');
  const list = r.docs.filter(x => ['vencido', 'por_vencer'].includes(x.state));
  if (!list.length) return;
  const c = document.createElement('div'); c.className = 'card notices';
  c.innerHTML = `<div class="row between"><h2>📁 ${t('Documents expiring')}</h2><a class="btn sm" href="#/documentos">${t('See documents')}</a></div>
    ${list.map(x => `<div class="notice small"><span><b>${esc(x.title)}</b> · ${x.state === 'vencido' ? t('expired {d}', { d: fdate(x.expires) }) : t('expires {d}', { d: fdate(x.expires) })}</span> ${dstate(x.state)}</div>`).join('')}`;
  const h = app.querySelector('h1'); const anchor = h ? (h.closest('.row') || h) : null;
  if (anchor && anchor.parentNode === app) app.insertBefore(c, anchor.nextSibling); else app.appendChild(c);
}

// ===================== v2.28 — Resumen de la mañana y borradores de texto =====================
async function viewDigest(app, q) {
  const own = ME.role === 'owner' && !ME.is_agent;
  const uid = q.get('u');
  const d = await api('GET', '/api/digest' + (uid && own ? `?user_id=${uid}` : ''));
  const L = LANG === 'en' ? 'en' : 'es';
  const team = own ? await api('GET', '/api/users').catch(() => []) : [];
  app.innerHTML = `<div class="row between wrap"><h1>☀️ ${d.for.id === ME.id ? t('Your day') : t('{x}\'s day', { x: esc(d.for.name) })} · ${fdate(d.date)}</h1>
      ${own ? `<select id="dg_who"><option value="">${t('Mine')}</option>${team.filter(u => u.active && !['client', 'accountant'].includes(u.role) && u.id !== ME.id).map(u => `<option value="${u.id}" ${String(u.id) === uid ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select>` : ''}</div>
    ${d.sections.length ? d.sections.map(s => `<div class="card dg"><h2>${s.icon} ${esc(s.title[L])} <span class="badge">${s.items.length}</span></h2>
      ${s.items.map(i => `<a class="dg-item" href="${esc(i.link || '#/')}">${esc(i[L])}</a>`).join('')}</div>`).join('')
      : `<div class="card"><p class="empty">${t('Nothing pending for today. Have a good day!')}</p></div>`}
    ${d.for.id === ME.id ? `<div class="card small"><label class="check"><input type="checkbox" id="dg_on" ${d.off ? '' : 'checked'}> ${t('Send me this summary every morning at {h}', { h: d.time })}</label>
      ${own ? `<div class="row" style="margin-top:.5rem"><span>${t('Summary time (for everyone)')}:</span><input type="time" id="dg_time" value="${d.time}" style="width:auto"></div>` : ''}</div>` : ''}`;
  const w = $('#dg_who', app); if (w) w.onchange = () => { location.hash = '#/resumen' + (w.value ? '?u=' + w.value : ''); };
  const on = $('#dg_on', app); if (on) on.onchange = () => act(() => api('PUT', '/api/digest/settings', { off: !on.checked }), t('Saved'));
  const tm = $('#dg_time', app); if (tm) tm.onchange = () => act(() => api('PUT', '/api/digest/settings', { time: tm.value }), t('Saved'));
}
const DRAFT_KIND = () => ({ encuesta: '⭐ ' + t('Client survey'), manana_cliente: '🏠 ' + t('Tomorrow at their home'), manana_sub: '👷 ' + t('Tomorrow for the sub'), insp_cliente: '🏛️ ' + t('Tomorrow\'s inspection'), insp_paso: '✅ ' + t('Inspection passed'), cobro: '💵 ' + t('Payment reminder') });
async function draftsCard(box, after) {
  const r = await api('GET', '/api/sms/drafts');
  if (!r.drafts.length) { box.remove(); return; }
  box.className = 'card drafts';
  box.innerHTML = `<h2>✉️ ${t('Texts ready to send')} <span class="badge b-late">${r.drafts.length}</span></h2>
    <p class="small muted">${r.enabled ? t('The app prepared them. Review them, edit them if you want and tap Send. They go in each person\'s language and never include money.') : t('The app prepared them. Since company texting is not connected yet, copy them or open them in your phone\'s Messages and then tap "I sent it".')}</p>
    ${r.drafts.map(d => `<div class="draft" data-id="${d.id}"><div class="row between wrap"><div><b>${esc(d.to)}</b> <span class="small muted">${esc(d.role_label ? t(d.role_label) : '')}${d.client_name ? ' · ' + esc(d.client_name) : ''}</span></div><span class="badge">${esc(DRAFT_KIND()[d.kind] || d.kind)} · ${d.lang === 'en' ? 'EN' : 'ES'}</span></div>
      <textarea rows="3">${esc(d.body)}</textarea>
      <div class="row">${r.enabled ? `<button class="sm primary" data-send>📤 ${t('Send#mandar')}</button>` : `<a class="btn sm primary" data-open href="sms:${esc(d.phone)}?&body=${encodeURIComponent(d.body)}">📱 ${t('Open in Messages')}</a><button class="sm" data-copy>📋 ${t('Copy')}</button><button class="sm" data-done>✔ ${t('I sent it')}</button>`}<button class="sm" data-drop>✕ ${t('Don\'t send')}</button></div></div>`).join('')}`;
  $$('.draft', box).forEach(el => { const id = el.dataset.id, ta = $('textarea', el);
    const s = $('[data-send]', el); if (s) s.onclick = () => act(() => api('POST', `/api/sms/drafts/${id}/send`, { body: ta.value }), t('Sent')).then(after);
    const o = $('[data-open]', el); if (o) ta.oninput = () => { o.href = o.href.split('&body=')[0] + '&body=' + encodeURIComponent(ta.value); };
    const c = $('[data-copy]', el); if (c) c.onclick = async () => { try { await navigator.clipboard.writeText(ta.value); toast(t('Copied')); } catch { ta.select(); } };
    const dn = $('[data-done]', el); if (dn) dn.onclick = () => act(() => api('POST', `/api/sms/drafts/${id}/done`, { body: ta.value }), t('Saved')).then(after);
    $('[data-drop]', el).onclick = () => act(() => api('POST', `/api/sms/drafts/${id}/done`, { discard: true }), t('Done')).then(after); });
}
async function draftsHomeCard(app) {
  const r = await api('GET', '/api/sms/drafts');
  if (!r.drafts.length) return;
  const c = document.createElement('a'); c.className = 'card row between drafts-home'; c.href = '#/textos';
  c.innerHTML = `<span>✉️ <b>${t('Texts ready to send')}</b> · ${(r.drafts.length === 1 ? t('1 draft') : t('{n} drafts', { n: r.drafts.length }))}</span><span class="btn sm">${t('Review')}</span>`;
  const h = app.querySelector('h1'); const anchor = h ? (h.closest('.row') || h) : null;
  if (anchor && anchor.parentNode === app) app.insertBefore(c, anchor.nextSibling); else app.appendChild(c);
}

// ===================== v2.31 — Gastos de subs por revisar y verificación =====================
const putTop = (app, c) => { const h = app.querySelector('h1'); const anchor = h ? (h.closest('.row') || h) : null; if (anchor && anchor.parentNode === app) app.insertBefore(c, anchor.nextSibling); else app.prepend(c); };
async function reviewHomeCard(app) {
  const list = await api('GET', '/api/expenses/review');
  if (!list.length) return;
  const c = document.createElement('div'); c.className = 'card review-card';
  const draw = rows => {
    if (!rows.length) { c.remove(); return; }
    c.innerHTML = `<h2>🧾 ${t('Sub expenses to review')} <span class="badge b-pendiente">${rows.length}</span></h2>
      <p class="small muted">${t('They already count on the job. Check that they are right; if something is wrong, open it on the job to fix or delete it.')}</p>
      ${rows.map(e => `<div class="rev-row" data-id="${e.id}"><div><b>${fmt(e.amount_cents)}</b> · ${esc(e.description)}${e.vendor ? ` · ${esc(e.vendor)}` : ''}
        <div class="small muted">${esc(e.by_name || '')} · ${esc(e.client_name)} · ${fdate(e.date)}${e.reimburse ? ` · <b>${t('asks for reimbursement')}</b>` : ''}</div></div>
        <div class="row">${receiptBtn({ receipt_id: e.file_id, receipt_file_mime: e.file_mime, ticket_receipt_id: e.ticket_receipt_id, ticket_receipt_mime: e.ticket_receipt_mime })}<a class="btn sm" href="#/obra/${e.job_id}/gastos">${t('Open#abrir')}</a><button class="sm primary" data-ok>✓ ${t('Looks good')}</button></div></div>`).join('')}`;
    $$('.rev-row', c).forEach(el => { $('[data-ok]', el).onclick = async () => { await act(() => api('POST', `/api/expenses/${el.dataset.id}/reviewed`), t('Reviewed')); draw(rows.filter(x => String(x.id) !== el.dataset.id)); }; });
  };
  draw(list); putTop(app, c);
}
function mfaNagCard(app) {
  if (!ME || ME.mfa || ME.isPm) return;
  const c = document.createElement('a'); c.className = 'card row between mfa-nag'; c.href = '#/cuenta';
  c.innerHTML = `<span>🔐 <b>${t('Protect your owner account')}</b> · ${t('Turn on 2-step sign-in: that way nobody can approve money in your name even if they know your password.')}</span><span class="btn sm primary">${t('Enable')}</span>`;
  putTop(app, c);
}
async function securityCard(box) {
  const r = await api('GET', '/api/security');
  box.className = 'card';
  box.innerHTML = `<h2>🛡️ ${t('Company security')}</h2>
    <p class="small muted">${t('When on, nobody can approve money without their 6-digit code. Turning it off needs the other owner.')}</p>
    <ul class="plain">${r.owners.map(o => `<li>${o.mfa ? '✅' : '⚠️'} ${esc(o.name)} · ${o.mfa ? t('Enabled') : t('Not enabled')}</li>`).join('')}</ul>
    <label class="check"><input type="checkbox" id="mfareq" ${r.mfa_required ? 'checked' : ''}> <span>${t('Require the 6-digit code to approve money')}</span></label>`;
  $('#mfareq', box).onchange = async e => { try { const x = await api('PUT', '/api/security', { mfa_required: e.target.checked }); if (!x.pending) toast(t('Saved')); } catch (err) { toast(err.message, true); } securityCard(box); };
}

// ===================== v2.29 — Webhooks y cierre de mes =====================
async function hooksCard(app) {
  const r = await api('GET', '/api/webhooks');
  const L = LANG === 'en' ? 'en' : 'es';
  const c = document.createElement('div'); c.className = 'card';
  const evName = k => k === '*' ? t('Everyone') : ((r.events.find(e => e.key === k) || {})[L] || k);
  c.innerHTML = `<div class="row between wrap"><h2>🔌 ${t('Connections to other systems (webhooks)')}</h2><button id="wh_add">${t('+ Connection')}</button></div>
    <p class="small muted">${t('The app notifies another system on its own (your Grok agent, Zapier, Google Sheets…) when something happens: an expense, an inspection, a payment, a case. Every notice is signed with a secret key.')}</p>
    ${r.hooks.length ? `<div class="doc-list">${r.hooks.map(h => `<div class="doc-row" data-id="${h.id}"><span class="doc-ic">${h.active ? '🔌' : '⏸️'}</span><div class="doc-main"><b>${esc(h.name)}</b> ${h.last_at ? (h.last_code >= 200 && h.last_code < 300 ? `<span class="badge b-hecho">${t('Working')}</span>` : `<span class="badge b-late">${t('Failed#fallo')} (${h.last_code || '—'})</span>`) : `<span class="badge">${t('No notices yet')}</span>`}
      <div class="small muted">${esc(h.url)}</div><div class="small">${h.events.map(evName).map(esc).join(' · ')}</div></div>
      <div class="row"><button class="sm" data-test>${t('Test')}</button><button class="sm" data-tog>${h.active ? t('Pause') : t('Turn on#prender')}</button><button class="sm" data-key>🔑</button><button class="sm danger" data-del>✕</button></div></div>`).join('')}</div>` : `<p class="empty small">${t('No connections.')}</p>`}`;
  app.appendChild(c);
  const reload = () => { c.remove(); hooksCard(app); };
  const showSecret = s => formDialog({ title: t('Secret key'), submit: t('Done'), intro: t('Save it in the other system: it is only shown now. Every notice carries the header X-EE-Signature = sha256=HMAC(key, body) to verify it comes from the app.'), fields: [{ name: 's', label: t('Key'), value: s }], onSubmit: () => {} });
  $('#wh_add', c).onclick = async () => { let made = null;
    if (await formDialog({ title: t('New connection'), fields: [{ name: 'name', label: t('Name'), value: 'Grok' }, { name: 'url', label: t('Address (https)'), required: true, hint: 'https://…' },
      { name: 'events', label: t('Which notices it sends'), type: 'checks', value: ['*'], options: [['*', t('Everyone')], ...r.events.map(e => [e.key, e[L]])] }],
      onSubmit: async v => { made = await api('POST', '/api/webhooks', { ...v, events: v.events && v.events.length ? v.events : ['*'] }); } })) { await showSecret(made.secret); reload(); } };
  $$('.doc-row', c).forEach(el => { const id = el.dataset.id, h = r.hooks.find(x => x.id === Number(id));
    $('[data-test]', el).onclick = async () => { const x = await api('POST', `/api/webhooks/${id}/test`); toast(x.ok ? t('Answered OK ({n})', { n: x.code }) : t('Did not answer ({n})', { n: x.code || x.error }), !x.ok); reload(); };
    $('[data-tog]', el).onclick = () => act(() => api('PUT', `/api/webhooks/${id}`, { active: !h.active }), t('Saved')).then(reload);
    $('[data-key]', el).onclick = async () => { if (await confirmDialog(t('Make a new key? The old one stops working.'))) { const x = await api('POST', `/api/webhooks/${id}/secret`); await showSecret(x.secret); } };
    $('[data-del]', el).onclick = async () => { if (await confirmDialog(t('Delete the connection {x}?', { x: h.name }))) act(() => api('DELETE', `/api/webhooks/${id}`), t('Deleted')).then(reload); }; });
}
// Cierre de mes: revisar, bajar el paquete para la contadora y cerrar.
async function monthCloseCard(box, m) {
  const prev = () => { const d = new Date(today() + 'T12:00:00Z'); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };
  m = m || monthCloseCard.m || prev();
  const r = await api('GET', `/api/month-close?month=${m}`);
  const L = LANG === 'en' ? 'en' : 'es';
  box.className = 'card';
  box.innerHTML = `<div class="row between wrap"><h2>📦 ${t('Month close')}</h2><input type="month" id="mc_m" value="${m}" max="${today().slice(0, 7)}" style="width:auto"></div>
    <p class="small muted">${t('Before sending the month to the accountant: check what is missing, download the package (all the files and the receipt photos) and close it so nobody changes anything in that month.')}</p>
    <div class="mc-checks">${r.checks.map(c => `<a class="mc-check ${c.n ? 'bad' : 'ok'}" href="${c.link}">${c.n ? '⚠️' : '✅'} ${esc(c[L])}: <b>${c.n}</b></a>`).join('')}</div>
    <div class="row small" style="margin:.5rem 0">${t('Job expenses#gastos-de-obra')}: <b>${fmt0(r.totals.job_expenses_cents)}</b> · ${t('Overhead')}: <b>${fmt0(r.totals.company_expenses_cents)}</b> · ${t('Client payments')}: <b>${fmt0(r.totals.client_payments_cents)}</b> · ${t('{n} receipts', { n: r.totals.receipts })}</div>
    <div class="row wrap"><a class="btn primary" href="/api/month-close/zip?month=${m}" download>⬇ ${t('Month package (.zip)')}</a>
      ${r.closed ? `<span class="badge b-hecho">🔒 ${t('Month closed (through {d})', { d: fdate(r.lock_date) })}</span>` : r.can_close ? `<button id="mc_close">🔒 ${t('Close the month')}</button>` : `<span class="small muted">${t('An owner closes it.')}</span>`}</div>`;
  $('#mc_m', box).onchange = e => { monthCloseCard.m = e.target.value; monthCloseCard(box, e.target.value); };
  const cl = $('#mc_close', box); if (cl) cl.onclick = async () => {
    if (!await confirmDialog(t('Close {m}? Nobody will be able to add, change or delete expenses, payments or receipts in that month or before. Reopening it needs the other owner.', { m }), t('Close the month'))) return;
    act(() => api('PUT', '/api/lock', { date: r.to }), t('Month closed')).then(() => monthCloseCard(box, m));
  };
}
async function viewMonthClose(app) {
  app.innerHTML = `<h1>${t('Month close')}</h1><div></div>`;
  await monthCloseCard(app.lastElementChild);
}

// ===================== v2.30 — Inventario de herramienta y equipo =====================
const TOOL_CAT = () => ({ electrica: t('Power tool'), manual: t('Hand tool'), equipo: t('Equipment & machinery'), vehiculo: t('Vehicle or trailer'), escalera: t('Ladders & scaffolding'), medicion: t('Measuring & laser'), seguridad: t('Safety'), otro: t('Other') });
const TOOL_LOC = () => ({ bodega: '🏠 ' + t('Yard / shop'), obra: '🏗️ ' + t('At a job'), reparacion: '🔧 ' + t('In repair'), baja: '🗑️ ' + t('Retired') });
const TOOL_ST = () => ({ bien: ['b-hecho', t('Good')], reparar: ['b-urg', t('Needs repair')], perdida: ['b-late', t('Missing#no-aparece')] });
async function viewInventory(app) {
  const r = await api('GET', '/api/inventory');
  const f = viewInventory.f || { loc: '', cat: '', q: '' };
  const S = r.summary;
  const match = x => (!f.loc ? x.location !== 'baja' : x.location === f.loc) && (!f.cat || x.category === f.cat) && (!f.q || `${x.tag} ${x.name} ${x.brand} ${x.model} ${x.serial} ${x.job_name}`.toLowerCase().includes(f.q.toLowerCase()));
  const rows = r.tools.filter(match);
  const ago = s => { if (!s) return t('never'); const d = Math.floor((Date.now() - Date.parse(s.replace(' ', 'T') + 'Z')) / 864e5); return d <= 0 ? t('today') : d === 1 ? t('yesterday') : t('{n} days ago', { n: d }); };
  app.innerHTML = `<div class="row between wrap"><h1>🧰 ${t('Inventory')}</h1>${r.can_manage ? `<button class="primary" id="iv_add">${t('+ Add')}</button>` : ''}</div>
    <div class="okpis">
      <div class="card okpi"><div class="small muted">${t('Tools and equipment')}</div><div class="big">${S.items}</div>${r.sees_cost ? `<div class="small muted">${t('Purchase value')}: ${fmt0(S.value_cents)}</div>` : ''}</div>
      <div class="card okpi"><div class="small muted">${t('At the yard / at jobs')}</div><div class="big">${S.at_bodega} / ${S.at_jobs}</div></div>
      <div class="card okpi"><div class="small muted">${t('To repair or missing')}</div><div class="big">${S.repair + S.lost}</div>${S.warranty_soon ? `<div class="small muted">${t('{n} warranties expiring', { n: S.warranty_soon })}</div>` : ''}</div></div>
    ${r.pending_expenses.length ? `<div class="card notices"><h2>🧾 ${t('Tool purchases not yet in the inventory')}</h2>${r.pending_expenses.map(e => `<div class="notice small row between"><span>${fdate(e.date)} · <b>${esc(e.description)}</b>${e.vendor ? ' · ' + esc(e.vendor) : ''} · ${fmt(e.amount_cents)}</span><button class="sm" data-pass="${e.id}">${t('Add to inventory')}</button></div>`).join('')}</div>` : ''}
    <div class="card"><div class="fields" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">
      <div class="field"><label>${t('Where')}</label><select id="iv_loc"><option value="">${t('Everything we have')}</option>${Object.entries(TOOL_LOC()).map(([k, l]) => `<option value="${k}" ${f.loc === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><label>${t('Type')}</label><select id="iv_cat"><option value="">${t('Everyone')}</option>${Object.entries(TOOL_CAT()).map(([k, l]) => `<option value="${k}" ${f.cat === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
      <div class="field"><label>${t('Search')}</label><input id="iv_q" value="${esc(f.q)}" placeholder="${esc(t('Tag, name, brand, serial, job…'))}"></div></div>
      ${rows.length ? `<div class="doc-list">${rows.map(x => { const [sc, sl] = TOOL_ST()[x.state] || ['', x.state]; return `<div class="doc-row tool" data-id="${x.id}">
        ${x.has_photo ? `<span class="thumb"><img src="/api/inventory/${x.id}/photo" data-view-src="/api/inventory/${x.id}/photo" alt="" loading="lazy"></span>` : `<span class="doc-ic">🧰</span>`}
        <div class="doc-main"><b><span class="code">${x.tag}</span> ${esc(x.name)}</b> <span class="badge ${sc}">${esc(sl)}</span>${x.warranty_state === 'por_vencer' ? ` <span class="badge b-urg">${t('Warranty expires {d}', { d: fdate(x.warranty_until) })}</span>` : ''}
          <div class="small muted">${esc([TOOL_CAT()[x.category], x.brand, x.model].filter(Boolean).join(' · '))}${x.serial ? ' · S/N ' + esc(x.serial) : ''}${r.sees_cost && x.cost_cents ? ' · ' + fmt(x.cost_cents) : ''}</div>
          <div class="small">${TOOL_LOC()[x.location]}${x.location === 'obra' ? ': <b>' + esc(x.job_name) + '</b>' : ''} · ${t('seen {x}', { x: ago(x.last_seen_at) })}</div></div>
        <div class="row">${x.location !== 'baja' ? `<button class="sm primary" data-mv>↔ ${t('Move')}</button><button class="sm" data-seen title="${esc(t('I saw it: it is where it says'))}">👁 ${t('Seen')}</button>` : ''}<button class="sm" data-hist>🕓</button>${r.can_manage ? '<button class="sm" data-ed>✎</button>' : ''}</div></div>`; }).join('')}</div>`
        : `<p class="empty">${r.tools.length ? t('Nothing with those filters.') : t('Nothing in the inventory yet. Add the company\'s tools and equipment.')}</p>`}</div>`;
  const upd = () => { viewInventory.f = { loc: $('#iv_loc').value, cat: $('#iv_cat').value, q: $('#iv_q').value }; viewInventory(app); };
  $('#iv_loc').onchange = upd; $('#iv_cat').onchange = upd; $('#iv_q').onchange = upd;
  const fields = (x = {}, pre = {}) => [
    { name: 'name', label: t('What it is'), required: true, value: x.name || pre.name || '', hint: t('E.g. Circular saw, 8 ft ladder, Laser level') },
    { name: 'category', label: t('Type'), type: 'select', value: x.category || 'electrica', options: Object.entries(TOOL_CAT()) },
    { name: 'brand', label: t('Brand'), value: x.brand || '' }, { name: 'model', label: t('Model'), value: x.model || '' }, { name: 'serial', label: t('Serial number'), value: x.serial || '' },
    ...(x.id ? [] : [{ name: 'qty', label: t('How many'), type: 'number', value: '1', hint: t('If you bought several of the same, each one gets its own tag') }]),
    { name: 'purchase_date', label: t('Purchase date'), type: 'date', value: x.purchase_date || pre.date || '' }, { name: 'cost_cents', label: t('Cost ($)'), type: 'money', value: x.cost_cents ? centsToInput(x.cost_cents) : pre.amount_cents ? centsToInput(pre.amount_cents) : '' },
    { name: 'vendor', label: t('Where it was bought'), value: x.vendor || pre.vendor || '' }, { name: 'warranty_until', label: t('Warranty until'), type: 'date', value: x.warranty_until || '' },
    ...(x.id ? [{ name: 'state', label: t('Status'), type: 'select', value: x.state, options: Object.entries(TOOL_ST()).map(([k, [, l]]) => [k, l]) }] : [{ name: 'location', label: t('Where it stays'), type: 'select', value: 'bodega', options: [['bodega', TOOL_LOC().bodega], ...r.jobs.map(j => ['obra:' + j.id, '🏗️ ' + j.client_name])] }]),
    { name: 'photo', label: t('Photo'), type: 'photo' }, { name: 'file', label: t('Receipt or warranty (PDF or photo)'), type: 'doc' }, { name: 'notes', label: t('Notes'), type: 'textarea', value: x.notes || '' }];
  const clean = v => { const o = { ...v }; ['photo', 'file'].forEach(k => { if (!o[k]) delete o[k]; }); if (o.location && o.location.startsWith('obra:')) { o.job_id = Number(o.location.slice(5)); o.location = 'obra'; } return o; };
  const addDlg = async (pre = {}) => { if (await formDialog({ title: pre.id ? t('Add to inventory') : t('Add to inventory#agregar-al-inventario'), fields: fields({}, pre), onSubmit: async v => { const x = await api('POST', '/api/inventory', { ...clean(v), ...(pre.id ? { company_expense_id: pre.id } : {}) }); toast(t('Done: {x}', { x: x.tags.join(', ') })); } })) viewInventory(app); };
  if ($('#iv_add', app)) $('#iv_add', app).onclick = () => addDlg();
  $$('[data-pass]', app).forEach(b => { const e = r.pending_expenses.find(x => x.id === Number(b.dataset.pass)); b.onclick = () => addDlg({ id: e.id, name: e.description, vendor: e.vendor, date: e.date, amount_cents: e.amount_cents }); });
  $$('.tool', app).forEach(el => { const x = r.tools.find(y => y.id === Number(el.dataset.id));
    const mv = $('[data-mv]', el); if (mv) mv.onclick = async () => {
      const opts = [['bodega', TOOL_LOC().bodega], ...r.jobs.map(j => ['obra:' + j.id, '🏗️ ' + j.client_name]), ...(ME.role !== 'pm' ? [['reparacion', TOOL_LOC().reparacion]] : []), ...(r.can_manage ? [['baja', TOOL_LOC().baja]] : [])];
      if (await formDialog({ title: t('Move {x}', { x: x.tag + ' ' + x.name }), intro: t('Tools are not lent out: they stay at the yard or at a job.'), submit: t('Move'),
        fields: [{ name: 'to', label: t('Where to'), type: 'select', value: x.location === 'obra' ? 'bodega' : (r.jobs[0] ? 'obra:' + r.jobs[0].id : 'bodega'), options: opts }, { name: 'note', label: t('Note (if retiring it, why)'), value: '' }],
        onSubmit: v => api('POST', `/api/inventory/${x.id}/move`, v.to.startsWith('obra:') ? { location: 'obra', job_id: Number(v.to.slice(5)), note: v.note } : { location: v.to, note: v.note }) })) { toast(t('Moved#movida')); viewInventory(app); } };
    const sn = $('[data-seen]', el); if (sn) sn.onclick = () => act(() => api('POST', `/api/inventory/${x.id}/seen`), t('Noted')).then(() => viewInventory(app));
    $('[data-hist]', el).onclick = async () => { const h = await api('GET', `/api/inventory/${x.id}/history`); const where = (l, j) => (TOOL_LOC()[l] || l) + (l === 'obra' && j ? ': ' + j : '');
      await formDialog({ title: t('History of {x}', { x: x.tag }), submit: t('Close'), intro: h.length ? h.map(m => `${fdate(String(m.at).slice(0, 10))} · ${m.from_loc === m.to_loc && m.from_job === m.to_job ? esc(m.note) : `${esc(where(m.from_loc, m.from_job_name))} → ${esc(where(m.to_loc, m.to_job_name))}${m.note ? ' (' + esc(m.note) + ')' : ''}`} · ${esc(m.by_name || '')}`).join('<br>') : t('No moves yet.'), fields: [], onSubmit: () => {} }); };
    const ed = $('[data-ed]', el); if (ed) ed.onclick = async () => { if (await formDialog({ title: x.tag + ' ' + x.name, fields: fields(x),
      extraButton: ME.role === 'owner' && !ME.is_agent ? { label: '✕ ' + t('Delete'), onClick: async () => { if (await confirmDialog(t('Delete {x} from the inventory? If it no longer works, better retire it so the history is kept.', { x: x.tag }))) { await api('DELETE', `/api/inventory/${x.id}`); toast(t('Deleted')); viewInventory(app); } } } : null,
      onSubmit: v => api('PUT', `/api/inventory/${x.id}`, clean(v)) })) viewInventory(app); }; });
  $$('img[data-view-src]', app).forEach(i => { i.onclick = () => window.open(i.dataset.viewSrc, '_blank'); });
}
// En la obra: la herramienta de la compañía que está ahí.
async function jobToolsCard(box, jobId) {
  const list = await api('GET', `/api/jobs/${jobId}/tools`);
  if (!list.length && ME.role === 'worker') return;
  const c = document.createElement('div'); c.className = 'card';
  c.innerHTML = `<h2>🧰 ${t('Company tools at this job')}</h2>${list.length ? list.map(x => `<div class="small tool-line"><span class="code">${x.tag}</span> ${esc(x.name)}${x.brand ? ' · ' + esc(x.brand) : ''}${x.state !== 'bien' ? ` <span class="badge b-urg">${esc((TOOL_ST()[x.state] || ['', x.state])[1])}</span>` : ''}</div>`).join('') : `<p class="small muted">${t('No company tools at this job.')}</p>`}
    ${ME.role !== 'worker' ? `<p class="small"><a href="#/inventario">${t('See inventory')}</a></p>` : `<p class="small muted">${t('It belongs to the company: it stays at the job or goes back to the yard. If something breaks or goes missing, tell the person in charge.')}</p>`}`;
  box.appendChild(c);
}

// ===================== v2.33 — Categorías y listas que ajusta la compañía =====================
async function viewLists(app, which) {
  const data = await api('GET', '/api/lists');
  const cur = data.find(x => x.list === which) || data[0];
  const owner = ME.role === 'owner' && !ME.isPm;
  const HELP = {
    gasto: t('What a job expense was for (materials, equipment rental, trash…).'),
    empresa: t('Company expenses that are not for a job: diesel, trailer tires, landfill, truck maintenance…'),
    pago: t('How a receipt was paid: card, check, Zelle…'),
    pagosub: t('How a sub is paid: Zelle, check, direct deposit…'),
    trade: t('Trades: they organize tasks, photos and materials, and say what each sub does.'),
  };
  app.innerHTML = `<h1>🏷️ ${t('Categories and lists')}</h1>
    <p class="muted">${t('Add, rename or hide what you don\'t use. Nothing is deleted: anything that already has expenses keeps its name.')}</p>
    <div class="seg lists-seg">${data.map(x => `<a class="btn ${x.list === cur.list ? 'on' : ''}" href="#/listas/${x.list}">${esc(t(x.name))}</a>`).join('')}</div>
    <div class="card"><div class="row between"><div><h2 style="margin:0">${esc(t(cur.name))}</h2><p class="small muted" style="margin:.2rem 0 0">${HELP[cur.list]}</p></div>
      ${owner ? `<button class="primary" id="addli">+ ${t('Add')}</button>` : ''}</div>
      <div class="li-rows">${cur.items.map(x => `<div class="li-row ${x.hidden ? 'off' : ''}" data-k="${esc(x.key)}">
        <div class="li-name"><b>${esc(LANG === 'en' ? x.en : x.es)}</b><span class="small muted">${esc(LANG === 'en' ? x.es : x.en)}</span></div>
        <div class="li-tags">${x.custom ? `<span class="badge b-en_progreso">${t('Added')}</span>` : ''}${x.hidden ? `<span class="badge b-pendiente">${t('Hidden')}</span>` : ''}${x.locked ? `<span class="small muted" title="${esc(t('The app needs it: it can be renamed, but not hidden.'))}">🔒</span>` : ''}
          ${x.used ? `<span class="small muted">${x.used === 1 ? t('Used once') : t('Used {n} times', { n: x.used })}</span>` : ''}</div>
        ${owner ? `<div class="row"><button class="sm" data-ed>${t('Rename')}</button>${x.locked ? '' : `<button class="sm" data-hide>${x.hidden ? t('Show') : t('Hide')}</button>`}</div>` : ''}</div>`).join('')}</div>
      ${owner ? '' : `<p class="small muted">${t('Only the owners change these lists.')}</p>`}</div>`;
  const reload = async () => { CAT = await api('GET', '/api/catalog'); viewLists(app, cur.list); };
  const ask = (title, x) => formDialog({ title, fields: [
    { name: 'es', label: t('Name in Spanish'), value: x ? x.es : '', required: true },
    { name: 'en', label: t('Name in English (if left empty, the Spanish one is used)'), value: x ? x.en : '' }] });
  if ($('#addli', app)) $('#addli', app).onclick = async () => { const v = await ask(t('Add to {x}', { x: t(cur.name) })); if (!v) return; await act(() => api('POST', `/api/lists/${cur.list}`, v), t('Added')); reload(); };
  $$('.li-row', app).forEach(el => {
    const x = cur.items.find(i => i.key === el.dataset.k);
    const ed = $('[data-ed]', el), hd = $('[data-hide]', el);
    if (ed) ed.onclick = async () => { const v = await ask(t('Rename'), x); if (!v) return; await act(() => api('PUT', `/api/lists/${cur.list}/${encodeURIComponent(x.key)}`, v), t('Saved')); reload(); };
    if (hd) hd.onclick = async () => { await act(() => api('PUT', `/api/lists/${cur.list}/${encodeURIComponent(x.key)}`, { hidden: !x.hidden }), x.hidden ? t('Visible again') : t('Hidden')); reload(); };
  });
}

// ===================== v2.35 — Selecciones del cliente =====================
// Lo que el cliente tiene que escoger antes de que se necesite. Fecha límite = tarea que lo necesita − días para pedirlo.
const optSw = o => swatch({ image: o.image, color_hex: o.hex, name: o.title, color_name: o.color });
const selLabel = s => (LANG === 'en' ? s.label_en || s.label : s.label);
function selDue(s) {
  if (s.status === 'aprobado') return '';
  if (!s.need_by) return `<span class="small muted">${t('No date yet (the task has no date)')}</span>`;
  const d = s.days_left;
  const txt = d < 0 ? t('{n} day(s) late', { n: -d }) : d === 0 ? t('Today is the last day') : t('Choose by {d} ({n} day(s) left)', { d: fdate(s.need_by), n: d });
  return `<span class="small ${d < 0 ? 'neg' : d <= 3 ? 'warnt' : 'muted'}">${d < 0 ? '⛔' : d <= 3 ? '⏰' : '📅'} ${txt}</span>`;
}
function selBadge(s) {
  if (s.status === 'aprobado') return `<span class="badge b-hecho">✓ ${t('Approved')}</span>`;
  if (s.status === 'escogido') return `<span class="badge b-en_progreso">${t('Chosen · needs approval')}</span>`;
  return `<span class="badge ${s.late ? 'b-late' : 'b-pendiente'}">${t('Needs a choice')}</span>`;
}
const HOW = () => ({ portal: t('in their portal'), 'en persona': t('in person'), 'por texto': t('by text'), 'por correo': t('by email'), 'por teléfono': t('by phone') });

async function selectionsCard(box, jobId, d) {
  const r = await api('GET', `/api/jobs/${jobId}/selections`);
  const c = document.createElement('div'); c.className = 'card selcard'; box.prepend(c);
  const draw = r2 => {
    const list = r2.selections;
    const open = list.filter(s => s.status !== 'aprobado').sort((a, b) => (a.days_left ?? 999) - (b.days_left ?? 999));
    const done = list.filter(s => s.status === 'aprobado');
    const row = s => `<div class="selrow ${s.late ? 'late' : ''}" data-sid="${s.id}">
      <div class="row between wrap"><div><b>${esc(selLabel(s))}</b> ${selBadge(s)}${s.changed_after_approval && s.status !== 'aprobado' ? ` <span class="badge b-late">${t('Changed an approved item')}</span>` : ''}</div>${selDue(s)}</div>
      ${s.task ? `<div class="small muted">${t('Needed for')}: ${esc(taskTitle(s.task.title))}${s.task.planned_date ? ' · ' + fdate(s.task.planned_date) : ''}${s.blocks ? ` · <b class="neg">${t('holds up this task')}</b>` : ''}</div>` : ''}
      ${s.options.length ? `<div class="selopts">${s.options.map(o => `<div class="selopt ${s.choice_option_id === o.id ? 'on' : ''}" data-oid="${o.id}">${optSw(o)}<div><b>${esc(o.title)}</b>${o.color ? `<div class="small muted">${esc(o.color)}</div>` : ''}${o.note ? `<div class="small">${esc(o.note)}</div>` : ''}</div>${s.status !== 'aprobado' ? `<button class="sm ghost" data-rmo="${o.id}" title="${esc(t('Remove'))}">✕</button>` : ''}</div>`).join('')}</div>` : ''}
      ${s.choice_text && !s.choice_option_id ? `<div class="selchoice">✍️ ${t('The client chose')}: <b>${esc(s.choice_text)}</b></div>` : ''}
      ${s.client_note ? `<div class="small">💬 ${esc(s.client_note)}</div>` : ''}
      ${s.status === 'aprobado' ? `<div class="small muted">✓ ${t('Approved by {n} {how} · {d}', { n: esc(s.approved_name), how: HOW()[s.approved_how] || esc(s.approved_how), d: fdate(String(s.approved_at).slice(0, 10)) })}</div>` : ''}
      <div class="row wrap selbtns">${s.status !== 'aprobado' ? `<button class="sm" data-opt>+ ${t('Option')}</button><button class="sm" data-note>✍️ ${t('Record their choice')}</button>${s.status === 'escogido' ? `<button class="sm primary" data-ok>✓ ${t('Mark approved')}</button>` : ''}` : ''}<button class="sm ghost" data-ed>${t('Edit')}</button><button class="sm ghost" data-del>✕</button></div></div>`;
    c.innerHTML = `<div class="row between wrap"><h2 style="margin:0">🎨 ${t('Client selections')}</h2><div class="row">${r2.suggest.length ? `<button class="sm" id="selauto">✨ ${t('Set up this job\'s selections ({n})', { n: r2.suggest.length })}</button>` : ''}<button class="sm primary" id="seladd">+ ${t('Selection')}</button></div></div>
      <p class="small muted">${t('What the client has to choose. We give options or they choose on their own, and they approve it in their portal. They get reminders and you get an alert if it runs late. Once approved, the material goes to the materials sheet.')}</p>
      ${list.length ? '' : `<p class="empty">${r2.suggest.length ? t('Tap "Set up this job\'s selections" to start with what is usually chosen: {x}.', { x: r2.suggest.map(x => esc(zoneName(x.zone))).join(', ') }) : t('Add what the client has to choose.')}</p>`}
      ${open.map(row).join('')}
      ${done.length ? `<details class="more"><summary>✓ ${t('Already approved')} (${done.length})</summary>${done.map(row).join('')}</details>` : ''}`;
    const reload = async () => draw(await api('GET', `/api/jobs/${jobId}/selections`));
    const tasks = r2.tasks || [];
    const edit = async s => {
      if (!MAT_ZONES) MAT_ZONES = (await api('GET', '/api/materials?q=%23none%23')).zones;
      const v = await formDialog({ title: s ? t('Edit selection') : t('New selection'), fields: [
        { name: 'zone', label: t('Area'), type: 'select', value: s ? s.zone : 'pintura', options: MAT_ZONES.map(z => [z.key, L(z)]) },
        { name: 'label', label: t('Name (optional, e.g. Cedar stain)'), value: s ? s.label : '' },
        { name: 'label_en', label: t('Name in English (optional)'), value: s ? s.label_en : '' },
        { name: 'task_id', label: t('Needed for the task'), type: 'select', value: s && s.task ? s.task.id : '', options: [['', t('— the app finds it —')], ...tasks.filter(x => x.status !== 'hecho' || (s && s.task && s.task.id === x.id)).map(x => [x.id, taskTitle(x.title) + (x.planned_date ? ' · ' + fdate(x.planned_date) : '')])] },
        { name: 'lead_days', label: t('Days ahead to order it'), value: s ? s.lead_days : 7 },
        { name: 'need_by', label: t('Or a fixed deadline (optional)'), type: 'date', value: s ? s.need_by_manual : '' },
        { name: 'notes', label: t('Internal note'), type: 'textarea', value: s ? s.notes : '' }] });
      if (!v) return;
      await act(() => (s ? api('PUT', `/api/selections/${s.id}`, v) : api('POST', `/api/jobs/${jobId}/selections`, v)), t('Saved')); reload();
    };
    $('#seladd', c).onclick = () => edit(null);
    if ($('#selauto', c)) $('#selauto', c).onclick = async () => { const x = await act(() => api('POST', `/api/jobs/${jobId}/selections/auto`), t('Done')); if (x) draw({ ...r2, selections: x.selections, suggest: [] }); };
    $$('.selrow', c).forEach(el => {
      const s = list.find(x => String(x.id) === el.dataset.sid);
      const b = sel => $(sel, el);
      if (b('[data-ed]')) b('[data-ed]').onclick = () => edit(s);
      if (b('[data-del]')) b('[data-del]').onclick = async () => { if (!confirm(t('Remove this selection?'))) return; await act(() => api('DELETE', `/api/selections/${s.id}`), t('Revoked')); reload(); };
      $$('[data-rmo]', el).forEach(x => { x.onclick = async () => { await act(() => api('DELETE', `/api/selection-options/${x.dataset.rmo}`), t('Revoked')); reload(); }; });
      if (b('[data-opt]')) b('[data-opt]').onclick = async () => {
        const m = await api('GET', `/api/materials?zone=${encodeURIComponent(s.zone)}`); MAT_ZONES = m.zones;
        const all = m.materials.length ? m.materials : (await api('GET', '/api/materials')).materials;
        const v = await formDialog({ title: t('Option for {x}', { x: selLabel(s) }), fields: [
          { name: 'material_id', label: t('From the materials catalog (with photo)'), type: 'select', value: '', options: [['', t('— or type the option below —')], ...all.map(x => [x.id, [x.brand, x.name, x.color_name].filter(Boolean).join(' · ')])] },
          { name: 'title', label: t('Option (if it is not in the catalog)'), value: '' },
          { name: 'note', label: t('Note for the client (optional, e.g. extra cost, lead time)'), value: '' }] });
        if (!v) return; await act(() => api('POST', `/api/selections/${s.id}/options`, v), t('Added')); reload();
      };
      if (b('[data-note]')) b('[data-note]').onclick = async () => {
        const v = await formDialog({ title: t('What the client chose'), fields: [
          ...(s.options.length ? [{ name: 'option_id', label: t('One of the options'), type: 'select', value: s.choice_option_id || '', options: [['', '—'], ...s.options.map(o => [o.id, o.title])] }] : []),
          { name: 'text', label: t('Or type what they chose (brand, color, model)'), value: s.choice_text || '' }] });
        if (!v) return; await act(() => api('POST', `/api/selections/${s.id}/choose`, v.option_id ? { option_id: v.option_id } : { text: v.text }), t('Noted')); reload();
      };
      if (b('[data-ok]')) b('[data-ok]').onclick = async () => {
        const v = await formDialog({ title: t('How did the client approve it?'), fields: [
          { name: 'how', label: t('Approved#lo-aprobo'), type: 'select', value: 'en persona', options: ['en persona', 'por texto', 'por correo', 'por teléfono'].map(k => [k, HOW()[k]]) },
          { name: 'note', label: t('Who / detail (optional)'), value: '' }] });
        if (!v) return; await act(() => api('POST', `/api/selections/${s.id}/approve`, v), t('Approved')); reload();
      };
    });
  };
  draw(r);
}

// Portal del cliente: qué le falta escoger, con fotos; aprueba con un toque.
async function clientSelectionsCard(app, j) {
  let r; try { r = await api('GET', `/api/jobs/${j.id}/selections`); } catch { return; }
  if (!r.selections.length) return;
  const c = document.createElement('div'); c.className = 'card selcard client';
  const hero = app.querySelector('.portal .hero'); if (hero) hero.after(c); else app.appendChild(c);
  const draw = list => {
    const open = list.filter(s => s.status !== 'aprobado').sort((a, b) => (a.days_left ?? 999) - (b.days_left ?? 999));
    const done = list.filter(s => s.status === 'aprobado');
    c.innerHTML = `<h2>🎨 ${open.length ? t('What you still need to choose') : t('Your selections')} ${open.length ? `<span class="badge b-late">${open.length}</span>` : ''}</h2>
      ${open.length ? `<p class="small muted">${t('So we can order materials on time and keep your project on schedule, please choose before each date.')}</p>` : `<p class="small muted">${t('Everything is approved. Thank you!')}</p>`}
      ${open.map(s => `<div class="selrow ${s.late ? 'late' : ''}" data-sid="${s.id}">
        <div class="row between wrap"><b class="big">${esc(selLabel(s))}</b>${selDue(s)}</div>
        ${s.options.length ? `<p class="small muted">${t('Tap the one you want:')}</p><div class="selopts big">${s.options.map(o => `<button type="button" class="selopt pick ${s.choice_option_id === o.id ? 'on' : ''}" data-pick="${o.id}">${optSw(o)}<div><b>${esc(o.title)}</b>${o.color ? `<div class="small muted">${esc(o.color)}</div>` : ''}${o.note ? `<div class="small">${esc(o.note)}</div>` : ''}</div></button>`).join('')}</div>` : ''}
        ${s.status === 'escogido' && s.choice_text && !s.choice_option_id ? `<div class="selchoice">${t('You chose')}: <b>${esc(s.choice_text)}</b></div><div class="row"><button class="primary" data-approve>✓ ${t('I approve')}</button><button class="sm ghost" data-write>${t('Change')}</button></div>`
          : `<div class="row"><button class="sm ${s.options.length ? 'ghost' : 'primary'}" data-write>✍️ ${s.options.length ? t('I want something else') : t('Write what I want')}</button></div>`}</div>`).join('')}
      ${done.length ? `<details class="more" ${open.length ? '' : 'open'}><summary>✓ ${t('Already approved')} (${done.length})</summary>${done.map(s => `<div class="selrow" data-sid="${s.id}"><div class="row between wrap"><span><b>${esc(selLabel(s))}</b>: ${esc(s.choice_text || '')}</span><button class="sm ghost" data-change>${t('I want to change it')}</button></div><div class="small muted">✓ ${t('Approved on {d}', { d: fdate(String(s.approved_at).slice(0, 10)) })}</div></div>`).join('')}</details>` : ''}`;
    const reload = async () => draw((await api('GET', `/api/jobs/${j.id}/selections`)).selections);
    $$('.selrow', c).forEach(el => {
      const s = list.find(x => String(x.id) === el.dataset.sid);
      $$('[data-pick]', el).forEach(b => { b.onclick = async () => {
        const o = s.options.find(x => String(x.id) === b.dataset.pick);
        if (!confirm(t('Do you approve "{o}" for {s}? We will order it based on this.', { o: o.title, s: selLabel(s) }))) return;
        await act(() => api('POST', `/api/selections/${s.id}/approve`, { option_id: o.id }), t('Thank you! It is approved.')); reload();
      }; });
      const write = async (title) => {
        const v = await formDialog({ title, fields: [{ name: 'text', label: t('What you want (brand, color, model or link)'), value: s.choice_text || '', required: true }, { name: 'note', label: t('Comment (optional)'), value: '' }] });
        if (!v) return null; return act(() => api('POST', `/api/selections/${s.id}/choose`, v), t('Received'));
      };
      if ($('[data-write]', el)) $('[data-write]', el).onclick = async () => { if (await write(selLabel(s))) reload(); };
      if ($('[data-approve]', el)) $('[data-approve]', el).onclick = async () => { await act(() => api('POST', `/api/selections/${s.id}/approve`, {}), t('Thank you! It is approved.')); reload(); };
      if ($('[data-change]', el)) $('[data-change]', el).onclick = async () => {
        if (!confirm(t('It is already approved and we may have ordered it. If you change it, we will let the company know and there may be an extra cost. Continue?'))) return;
        if (await write(t('Change {s}', { s: selLabel(s) }))) reload();
      };
    });
  };
  draw(r.selections);
}


// ===== v2.38: invoice a nombre de un sub =====
// Para cuando el sub no sabe o no puede usar la app (o no tiene usuario). Lo hace un dueño, PM, vendedor u oficina;
// queda "enviado" y lo aprueba un dueño que NO sea quien lo hizo. Al sub con app le llega aviso.
async function viewSubInvoice(app, jobId) {
  const [opt, mine] = await Promise.all([api('GET', '/api/sub-invoices/options'), api('GET', '/api/sub-invoices/mine')]);
  const jobs = opt.jobs || [];
  const ST = { enviado: ['⏳', t('Waiting for an owner to approve it')], aprobado: ['✅', t('Approved')], rechazado: ['✖', t('Rejected')], aceptado: ['✅', t('Accepted')] };
  const lineRow = (l = {}) => `<div class="sil"><input data-k="desc" placeholder="${t('What was done')}" value="${esc(l.desc || '')}" maxlength="300" aria-label="${t('What was done')}">
    <div class="row"><label class="small">${t('Qty')} <input data-k="qty" type="number" inputmode="decimal" min="0" step="0.01" value="${l.qty ?? 1}" style="width:5em"></label>
    <label class="small">${t('Price')} $ <input data-k="unit" type="number" inputmode="decimal" min="0" step="0.01" value="${l.unit ?? ''}" style="width:7.5em"></label>
    <button type="button" class="sm link" data-rm aria-label="${t('Remove')}">✕</button></div></div>`;
  app.innerHTML = `<h1>🧾 ${t('Invoice on behalf of a sub')}</h1>
    <p class="muted">${t('For when the sub cannot send it themselves. It waits: an owner who did not make it approves it. It is not an expense or a payment yet.')}</p>
    ${jobs.length ? `<form class="card" id="f">
      <div class="fields">
        <div class="field full"><label for="job">${t('Job')}</label><select id="job" required><option value="">${t('Choose the job#escoja-la-obra')}</option>${jobs.map(j => `<option value="${j.id}" ${j.id === jobId ? 'selected' : ''}>${esc(j.client_name)}${j.address ? ' · ' + esc(j.address) : ''}</option>`).join('')}</select></div>
        <div class="field full"><label for="sub">${t('Sub')}</label><select id="sub" required></select><p class="small muted" id="subnote"></p></div>
        <div class="field"><label for="num">${t('Invoice number')}</label><input id="num" maxlength="40" placeholder="${t('Automatic if left empty')}"></div>
        <div class="field"><label for="date">${t('Date')}</label><input id="date" type="date" value="${new Date().toISOString().slice(0, 10)}" required></div>
        <div class="field"><label for="due">${t('Payment date')}</label><input id="due" type="date"></div>
      </div>
      <h3>${t('Line items')}</h3><div id="lines">${lineRow()}</div>
      <button type="button" class="sm" id="addl">+ ${t('Line')}</button>
      <p class="big">${t('Total')}: <b id="tot">$0.00</b></p>
      <div class="fields"><div class="field full"><label for="notes">${t('Notes')}</label><textarea id="notes" maxlength="1500" rows="2"></textarea></div>
      <div class="field full"><label for="file">${t('Photo or PDF of the sub\'s invoice (if any)')}</label><input id="file" type="file" accept="image/*,application/pdf"></div></div>
      <button class="primary big" type="submit">${t('Send for approval')}</button>
    </form>` : `<div class="card"><p>${t('You have no jobs where you can make invoices on behalf of a sub.')}</p></div>`}
    <div class="card"><h2>${t('The ones you made')}</h2>${mine.length ? `<ul class="plain">${mine.map(d => `<li class="row between wrap">
      <span><b>${esc(d.number)}</b> · ${esc(d.sub_name)} · ${esc(d.client_name || '')}<br><span class="small muted">${esc(d.date)} · ${ST[d.status] ? ST[d.status][0] + ' ' + ST[d.status][1] : esc(d.status)}${d.owner_note ? ' · ' + esc(d.owner_note) : ''}</span></span>
      <span class="row"><b>${fmt(d.total_cents)}</b>${d.status === 'enviado' ? `<button class="sm" data-del="${d.id}">${t('Withdraw')}</button>` : ''}</span></li>`).join('')}</ul>` : `<p class="muted">${t('You have not made any yet.')}</p>`}</div>`;
  for (const b of $$('[data-del]', app)) b.onclick = async () => {
    if (!confirm(t('Withdraw this invoice? Nobody has reviewed it yet.'))) return;
    try { await api('DELETE', `/api/sub-invoices/${b.dataset.del}`); toast(t('Done')); route(); } catch (e) { toast(e.message, true); }
  };
  const f = $('#f', app); if (!f) return;
  const subs = () => { const j = jobs.find(x => x.id === Number($('#job', f).value)); const list = j ? j.subs : [];
    $('#sub', f).innerHTML = list.length ? `<option value="">${t('Choose the sub')}</option>` + list.map(s => `<option value="${s.id}">${esc(s.name)}${s.trade ? ' · ' + esc(s.trade) : ''}${s.has_app ? '' : ' · ' + t('no app')}</option>`).join('') : `<option value="">${t('This job has no subs: add them in the job, Subs tab')}</option>`;
    $('#subnote', f).textContent = ''; };
  const note = () => { const j = jobs.find(x => x.id === Number($('#job', f).value)); const s = j && j.subs.find(x => x.id === Number($('#sub', f).value));
    $('#subnote', f).textContent = !s ? '' : s.has_app ? t('The sub gets an alert and sees it in their list. They cannot change it.') : t('This sub does not have the app: the invoice stays on the job in their name.'); };
  const read = () => $$('#lines .sil', f).map(r => ({ desc: $('[data-k=desc]', r).value.trim(), qty: Number($('[data-k=qty]', r).value || 0), unit_cents: Math.round(Number($('[data-k=unit]', r).value || 0) * 100) })).filter(l => l.desc || l.unit_cents);
  const total = () => { $('#tot', f).textContent = fmt(read().reduce((a, l) => a + Math.round(l.qty * l.unit_cents), 0)); };
  $('#job', f).onchange = () => { subs(); note(); }; $('#sub', f).onchange = note; subs();
  $('#lines', f).addEventListener('input', total);
  $('#lines', f).addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b && $$('#lines .sil', f).length > 1) { b.closest('.sil').remove(); total(); } });
  $('#addl', f).onclick = () => { $('#lines', f).insertAdjacentHTML('beforeend', lineRow()); };
  f.onsubmit = async e => {
    e.preventDefault();
    const btn = $('button[type=submit]', f); btn.disabled = true;
    try {
      const fileIn = $('#file', f).files[0];
      const file = fileIn ? await readDocFile(fileIn, true) : undefined;
      const r = await api('POST', '/api/sub-invoices', { job_id: Number($('#job', f).value), sub_id: Number($('#sub', f).value), number: $('#num', f).value.trim(),
        date: $('#date', f).value, due_date: $('#due', f).value, lines: read(), notes: $('#notes', f).value.trim(), file });
      toast(`${r.number}: ${t('sent for approval')}`); route();
    } catch (err) { toast(err.message, true); btn.disabled = false; }
  };
}

// ===== v2.38: horas, fechas con hora y meses que se escogen con el mouse =====
// En computadora (mouse), los campos de hora/mes del navegador no se pueden mover con clics en todos los navegadores
// (Safari y Firefox solo dejan escribir). Ahí se cambian por listas: hora, minutos, AM/PM; mes y año.
// El campo original se queda escondido con el valor de siempre, así que el resto de la app no cambia.
// En teléfonos y tabletas (pantalla touch) se deja la rueda del teléfono, que funciona bien.
(() => {
  const fine = () => window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches;
  const pad = n => String(n).padStart(2, '0');
  const fire = inp => { inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); };
  const lang = () => (typeof LANG !== 'undefined' && LANG === 'en' ? 'en-US' : 'es-MX');
  function timeSelects(val, req, onch) {
    const [h0, m0] = (val || '').split(':').map(Number); const has = Number.isFinite(h0);
    const h12 = has ? ((h0 % 12) || 12) : '', ap = has ? (h0 >= 12 ? 'PM' : 'AM') : '';
    const mins = new Set(Array.from({ length: 12 }, (_, i) => i * 5)); if (has && Number.isFinite(m0)) mins.add(m0);
    const w = document.createElement('span'); w.className = 'tsel';
    w.innerHTML = `<select data-h aria-label="${esc(t('Time'))}">${req ? '' : '<option value="">--</option>'}${Array.from({ length: 12 }, (_, i) => i + 1).map(h => `<option ${h === h12 ? 'selected' : ''}>${h}</option>`).join('')}</select><b>:</b>`
      + `<select data-m aria-label="${esc(t('Minutes'))}">${req ? '' : '<option value="">--</option>'}${[...mins].sort((a, b) => a - b).map(m => `<option value="${m}" ${has && m === m0 ? 'selected' : ''}>${pad(m)}</option>`).join('')}</select>`
      + `<select data-ap aria-label="AM/PM">${req ? '' : '<option value="">--</option>'}<option ${ap === 'AM' ? 'selected' : ''}>AM</option><option ${ap === 'PM' ? 'selected' : ''}>PM</option></select>`;
    const get = () => { const h = w.querySelector('[data-h]').value, m = w.querySelector('[data-m]').value, a = w.querySelector('[data-ap]').value; if (!h || m === '' || !a) return ''; let H = Number(h) % 12; if (a === 'PM') H += 12; return `${pad(H)}:${pad(Number(m))}`; };
    w.addEventListener('change', e => { e.stopPropagation(); const v = get(); if (v || !req) onch(v); });
    if (req && !has) setTimeout(() => onch(get()), 0);
    return w;
  }
  function enhance(inp) {
    if (inp.dataset.enh || !fine()) return; inp.dataset.enh = '1';
    const req = inp.required; inp.required = false; if (req) inp.dataset.req = '1';
    const kind = inp.type, holder = document.createElement('span'); holder.className = 'enh-' + kind;
    const set = v => { if (inp.value !== v) { inp.value = v; fire(inp); } };
    if (kind === 'time') holder.appendChild(timeSelects(inp.value, req, set));
    else if (kind === 'datetime-local') {
      const [d0, t0] = (inp.value || '').split('T');
      const di = document.createElement('input'); di.type = 'date'; di.value = d0 || ''; di.style.width = 'auto';
      let tv = (t0 || '').slice(0, 5);
      const upd = () => set(di.value && tv ? `${di.value}T${tv}` : di.value ? `${di.value}T${tv || '09:00'}` : '');
      di.addEventListener('change', e => { e.stopPropagation(); upd(); }); di.addEventListener('input', e => e.stopPropagation());
      holder.append(di, timeSelects(tv || (req ? '09:00' : ''), req, v => { tv = v; upd(); }));
    } else if (kind === 'month') {
      const [y0, mo0] = (inp.value || '').split('-').map(Number), now = new Date(), maxY = inp.max ? Number(inp.max.slice(0, 4)) : now.getFullYear() + 1;
      const ys = []; for (let y = Math.max(maxY, y0 || 0); y >= Math.min(now.getFullYear() - 6, y0 || 9999); y--) ys.push(y);
      const fmtM = new Intl.DateTimeFormat(lang(), { month: 'long' });
      holder.innerHTML = `<select data-mo aria-label="${esc(t('Month'))}">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${i + 1 === mo0 ? 'selected' : ''}>${esc(fmtM.format(new Date(2026, i, 15)))}</option>`).join('')}</select>`
        + `<select data-y aria-label="${esc(t('Year'))}">${ys.map(y => `<option ${y === y0 ? 'selected' : ''}>${y}</option>`).join('')}</select>`;
      holder.addEventListener('change', e => { e.stopPropagation(); const v = `${holder.querySelector('[data-y]').value}-${pad(holder.querySelector('[data-mo]').value)}`; set(inp.max && v > inp.max ? inp.max : v); });
    } else return;
    inp.style.display = 'none'; inp.after(holder);
    // Si el formulario se limpia (p. ej. después de agregar), las listas también.
    if (inp.form) inp.form.addEventListener('reset', () => setTimeout(() => { holder.querySelectorAll('select').forEach(sl => { sl.selectedIndex = 0; }); holder.querySelectorAll('input').forEach(x => { x.value = ''; }); }, 0));
  }
  const scan = root => { if (root.querySelectorAll) root.querySelectorAll('input[type=time]:not([data-enh]),input[type=datetime-local]:not([data-enh]),input[type=month]:not([data-enh])').forEach(enhance); };
  const start = () => { scan(document); new MutationObserver(ms => { for (const m of ms) m.addedNodes.forEach(n => { if (n.nodeType === 1) { if (n.matches && n.matches('input[type=time],input[type=datetime-local],input[type=month]')) enhance(n); scan(n); } }); }).observe(document.body, { childList: true, subtree: true }); };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

// =====================================================================
// v2.40 — "Lo que se usó" en cada obra: material, marca, modelo, color y dónde quedó. Nunca lleva precios.
// La misma tarjeta sirve para dueño/PM (todo), sub (solo lo suyo, y puede agregar con foto de la etiqueta)
// y cliente (solo lo marcado "para el cliente", con PDF).
// =====================================================================
const usedLine = x => [x.brand && `${t('Brand')}: ${x.brand}`, x.model && `${t('Model')}: ${x.model}`, x.color && `${t('Color')}: ${x.color}`, x.finish && `${t('Finish')}: ${x.finish}`,
  x.sku && `${t('Item #')}: ${x.sku}`, x.supplier && `${t('Store')}: ${x.supplier}`, x.qty && `${t('Quantity')}: ${x.qty}`].filter(Boolean).join(' · ');
function usedFields(r, x = {}, pre = {}) {
  const v = k => x[k] ?? pre[k] ?? '';
  return [
    { name: 'item', label: t('What is it?'), required: true, value: v('item'), hint: t('For example: Ceiling stain, Shingles, Post lights, Kitchen granite') },
    { name: 'area', label: t('Where did it go?'), value: v('area'), hint: t('Patio ceiling, posts, fascia, kitchen…') },
    ...(ME.role !== 'worker' && ME.role !== 'client' ? [{ name: 'trade', label: t('Trade'), type: 'select', value: v('trade'), options: [['', '—'], ...TRADES()] }] : []),
    { name: 'brand', label: t('Brand'), value: v('brand') },
    { name: 'model', label: t('Model or line'), value: v('model') },
    { name: 'color', label: t('Color'), value: v('color') },
    { name: 'finish', label: t('Finish'), value: v('finish'), hint: t('Matte, satin, semi-transparent…') },
    { name: 'sku', label: t('Item # / SKU'), value: v('sku') },
    { name: 'supplier', label: t('Store or vendor'), value: v('supplier') },
    { name: 'qty', label: t('Quantity'), value: v('qty'), hint: t('For example: 3 gallons, 24 pieces') },
    ...(r.subs && r.subs.length > (ME.role === 'worker' ? 1 : 0) ? [{ name: 'sub_id', label: t('Which sub installed it?'), type: 'select', value: x.sub_id ?? '', options: [['', '—'], ...r.subs.map(s => [s.id, s.name + (s.trade ? ' · ' + s.trade : '')])] }] : []),
    ...(r.can_edit ? [{ name: 'client_visible', label: t('The client can see it (and it is on their PDF)'), type: 'check', value: x.id ? x.client_visible : true }] : []),
    { name: 'notes', label: t('Notes'), type: 'textarea', value: v('notes') },
    { name: 'photo', label: x.has_photo ? t('Change photo of the label or box') : t('Photo of the label or box'), type: 'photo', capture: true, pdf: true, hint: t('What helps most years later: the label with the name and color.') },
  ];
}
async function usedCard(box, jobId, opts = {}) {
  const r = await api('GET', `/api/jobs/${jobId}/used`);
  const c = document.createElement('div'); c.className = 'card used-card';
  if (opts.before) box.insertBefore(c, opts.before); else box.appendChild(c);
  const again = () => { c.remove(); usedCard(box, jobId, opts); };
  const groups = {};
  for (const x of r.items) (groups[x.trade || ''] ||= []).push(x);
  const client = ME.role === 'client';
  c.innerHTML = `<div class="row between wrap"><h2 style="margin:0">📋 ${client ? t('Your project\'s materials') : t('What was used')}</h2>
      <div class="row">${!client && r.can_edit ? `<a class="btn sm" href="/api/jobs/${jobId}/used/pdf" data-viewer data-mime="application/pdf">🖨️ ${t('PDF for client')}</a>` : ''}
      ${client && r.items.length ? `<a class="btn sm" href="/api/jobs/${jobId}/used/pdf" data-viewer data-mime="application/pdf">📄 ${t('Download PDF')}</a>` : ''}
      ${r.can_add ? `<button class="primary sm" data-add>${t('+ Add')}</button>` : ''}</div></div>
    <p class="small muted">${client ? t('Brand, model and color of what was installed. Keep it in case you ever need to repair or match something.')
      : ME.role === 'worker' ? t('Note what you installed (brand, color, model) and take a photo of the label. That way, if someone has to come back, they know what was used.')
      : t('Brand, model, color and where each thing went. No prices. The client sees what is marked 👁.')}</p>
    ${r.items.length ? Object.entries(groups).map(([tr, xs]) => `${tr ? `<h3>${esc(tradeLabel(tr))}</h3>` : ''}${xs.map(x => `<div class="used-row" data-u="${x.id}">
        <div class="used-tx"><b>${esc(x.item)}</b>${x.area ? ` <span class="muted">— ${esc(x.area)}</span>` : ''}
          ${usedLine(x) ? `<div class="small">${esc(usedLine(x))}</div>` : ''}
          ${!client && (x.sub_name || x.notes) ? `<div class="small muted">${[x.sub_name && '👷 ' + esc(x.sub_name), x.notes && esc(x.notes)].filter(Boolean).join(' · ')}</div>` : ''}
          ${!client ? `<span class="small ${x.client_visible ? '' : 'muted'}">${x.client_visible ? '👁 ' + t('Client can see it') : '🔒 ' + t('Only us')}</span>${x.source === 'ticket' ? ` <span class="small muted">· 🧾 ${t('from the receipt')}</span>` : ''}` : ''}</div>
        <div class="used-act">${x.has_photo ? `<a class="btn sm" href="/api/used/${x.id}/photo" data-viewer data-mime="${esc(x.photo_mime || '')}" title="${t('View photo')}">📷</a>` : ''}
          ${r.can_edit || x.mine ? `<button class="sm" data-ed>✎</button><button class="sm danger" data-rm>✕</button>` : ''}</div></div>`).join('')}`).join('')
      : `<p class="empty">${client ? t('No materials noted yet.') : t('Nothing yet. Add the stain, shingles, lights, granite… or bring it over from the receipts below.')}</p>`}
    ${r.suggestions && r.suggestions.length ? `<details class="used-sug"><summary>🧾 ${t('Items from this job\'s receipts ({n})', { n: r.suggestions.length })}</summary>
      <p class="small muted">${t('Bring over only what is worth remembering (not the screws): tap ➕ and fill in the color or where it went.')}</p>
      ${r.suggestions.map((s, i) => `<div class="used-row" data-s="${i}"><div class="used-tx"><b>${esc(s.desc)}</b><div class="small muted">${[s.sku && '#' + esc(s.sku), s.qty && '× ' + esc(s.qty), esc(s.supplier), fdate(s.date)].filter(Boolean).join(' · ')}</div></div>
        <div class="used-act"><button class="sm" data-take>➕</button></div></div>`).join('')}</details>` : ''}`;
  const send = async (x, v, ref) => {
    const body = { ...v, sub_id: v.sub_id ? Number(v.sub_id) : null, photo: v.photo || undefined, source_ref: ref };
    if (!r.can_edit) delete body.client_visible;
    return x ? api('PUT', `/api/used/${x.id}`, body) : api('POST', `/api/jobs/${jobId}/used`, body);
  };
  const open = async (x, pre = {}, ref) => { if (await formDialog({ title: x ? t('Change') : t('Add to what was used'), fields: usedFields(r, x || {}, pre), onSubmit: v => send(x, v, ref) })) { toast(t('Saved')); again(); } };
  const ab = $('[data-add]', c); if (ab) ab.onclick = () => open(null);
  $$('[data-u]', c).forEach(el => { const x = r.items.find(y => y.id === Number(el.dataset.u));
    const ed = $('[data-ed]', el); if (ed) ed.onclick = () => open(x);
    const rm = $('[data-rm]', el); if (rm) rm.onclick = async () => { if (await confirmDialog(t('Remove {x} from the sheet?', { x: x.item }), t('Remove'))) { await act(() => api('DELETE', `/api/used/${x.id}`), t('Removed')); again(); } }; });
  $$('[data-s]', c).forEach(el => { const s = r.suggestions[Number(el.dataset.s)];
    $('[data-take]', el).onclick = () => open(null, { item: s.desc, sku: s.sku, qty: s.qty, supplier: s.supplier }, s.ref); });
  return r;
}
// Buscar en todas las obras: "stain Witt", "tejas gris"… (dueños y PM).
async function viewUsedSearch(app) {
  app.innerHTML = `<h1>🔎 ${t('Search what was used')}</h1>
    <div class="card"><input id="uq" type="search" placeholder="${t('E.g. stain Witt, gray shingles, granite, lights…')}" autocomplete="off">
    <p class="small muted">${t('Searches every job: what was used, the materials sheet and the warranties. Type the material, brand, color or the client\'s name.')}</p></div>
    <div id="ures"></div>`;
  const res = $('#ures', app); let tmr = 0;
  const KIND = { used: '📋', catalog: '🎨', warranty: '🛡️' };
  const run = async () => { const q = $('#uq', app).value.trim(); if (q.length < 2) { res.innerHTML = ''; return; }
    const list = await api('GET', `/api/used-search?q=${encodeURIComponent(q)}`).catch(() => []);
    res.innerHTML = list.length ? `<div class="card">${list.map(x => `<a class="used-row link" href="#/obra/${x.job_id}/materiales"><div class="used-tx"><b>${KIND[x.kind] || ''} ${esc(x.item)}</b>${x.area ? ` <span class="muted">— ${esc(x.area)}</span>` : ''}
      ${usedLine(x) ? `<div class="small">${esc(usedLine(x))}</div>` : ''}<div class="small muted">${esc(x.client_name)} · ${esc(x.code)}</div></div><span class="mi-go">›</span></a>`).join('')}</div>`
      : `<p class="empty">${t('Nothing found for that.')}</p>`; };
  $('#uq', app).oninput = () => { clearTimeout(tmr); tmr = setTimeout(run, 250); };
  $('#uq', app).focus();
}
