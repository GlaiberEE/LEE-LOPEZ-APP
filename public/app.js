'use strict';
/* Elevated Exteriors — bilingual UI (English / Spanish). Plain JavaScript, no build step.
   The app is written in English: every visible text goes through t('English text').
   Spanish comes from i18n.js (ES_DICT); text with no Spanish yet is translated once by the AI and saved. */

// ================= idioma =================
let LANG = (() => { try { return localStorage.getItem('ee_lang') || ''; } catch { return ''; } })()
  || (/^es/i.test(navigator.language || '') ? 'es' : 'en');
function t(s, vars) { return tl(LANG, s, vars); }
// Text in a given language (also for messages to another person, in THEIR language).
const CTX = /#[a-z0-9-]+$/;
function tl(lang, s, vars) {
  s = String(s ?? '');
  let out;
  if (lang === 'es') out = window.ES_DICT[s] ?? (s in window.LEGACY_EN ? s : autoEs(s.replace(CTX, '')));
  else out = window.LEGACY_EN[s] ?? s.replace(CTX, '');
  if (vars) out = out.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  return coName(out);
}
// Spanish that is not in i18n.js yet: the server translates it once with the AI key and keeps it.
// Meanwhile the English shows; when the Spanish arrives, the screen redraws once.
const AUTO_ES = (() => { try { return JSON.parse(localStorage.getItem('ee_auto_es') || '{}'); } catch { return {}; } })();
const AUTO_ASKED = new Set(); let AUTO_TIMER = null;
function autoEs(s) {
  if (AUTO_ES[s]) return AUTO_ES[s];
  if (!/[a-z]{2}/i.test(s) || AUTO_ASKED.has(s)) return s;
  AUTO_ASKED.add(s);
  clearTimeout(AUTO_TIMER); AUTO_TIMER = setTimeout(askAutoEs, 400);
  return s;
}
async function askAutoEs() {
  if (typeof ME === 'undefined' || !ME) return; // only signed-in users can ask (the server checks it too)
  const list = [...AUTO_ASKED].filter(x => !AUTO_ES[x]).slice(0, 40);
  if (!list.length) return;
  try {
    const r = await fetch('/api/ui-translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texts: list }) });
    const d = await r.json().catch(() => ({}));
    const got = Object.entries((d && d.es) || {}).filter(([k, v]) => v && v !== k);
    if (!got.length) return;
    for (const [k, v] of got) AUTO_ES[k] = v;
    try { localStorage.setItem('ee_auto_es', JSON.stringify(AUTO_ES)); } catch { /* full */ }
    if (LANG === 'es' && typeof route === 'function' && !document.querySelector('dialog[open]')) route();
  } catch { /* offline: stays in English */ }
}
// Los mensajes dicen el nombre de la empresa en la que se está trabajando (Elevated Exteriors o JKL Homes).
const coName = s => (typeof COMPANY !== 'undefined' && COMPANY.name !== 'Elevated Exteriors') ? s.replace(/Elevated Exteriors/g, COMPANY.name) : s;
const L = o => (o ? (o[LANG] || o.en || o.es || '') : '');   // picks the catalog version in the current language (English is the original)
async function setLang(l) {
  LANG = l === 'en' ? 'en' : 'es';
  try { localStorage.setItem('ee_lang', LANG); } catch { /* sin almacenamiento */ }
  document.documentElement.lang = LANG;
  if (ME) { ME.lang = LANG; try { await api('POST', '/api/me/lang', { lang: LANG }); } catch { /* se intenta la próxima vez */ } }
  renderNav();
  if (ME) route(); else boot();
}
const langButton = () => `<button class="sm lang" data-lang title="${LANG === 'en' ? 'Cambiar a español' : 'Switch to English'}">
  <b class="${LANG === 'es' ? 'on' : ''}">ES</b> | <b class="${LANG === 'en' ? 'on' : ''}">EN</b></button>`;
function bindLang(root = document) { $$('[data-lang]', root).forEach(b => { b.onclick = () => setLang(LANG === 'en' ? 'es' : 'en'); }); }

// ================= utilidades =================
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Texto escrito por otra persona: se enseña traducido al idioma de quien lo lee, con "Ver original".
const LNAME = () => ({ es: t('Spanish'), en: t('English') });
function trx(orig, tr, from, opts = {}) {
  if (!tr) return esc(orig);
  return `<span class="trx" data-a="${esc(tr)}" data-b="${esc(orig)}">${esc(tr)}</span>${opts.inline ? ' ' : '<br>'}<a href="#" class="tr-tog" data-from="${esc(from || '')}">🌐 ${esc(t('Translated from {x}', { x: LNAME()[from] || from }))} · ${esc(t('See original'))}</a>`;
}
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('.tr-tog'); if (!a) return;
  e.preventDefault(); e.stopPropagation();
  const s = a.previousElementSibling && a.previousElementSibling.classList.contains('trx') ? a.previousElementSibling : a.parentElement.querySelector('.trx');
  if (!s) return;
  const showingOrig = s.dataset.showing === 'b';
  s.textContent = showingOrig ? s.dataset.a : s.dataset.b; s.dataset.showing = showingOrig ? 'a' : 'b';
  a.textContent = '🌐 ' + (showingOrig ? t('Translated from {x}', { x: LNAME()[a.dataset.from] || a.dataset.from }) + ' · ' + t('See original') : t('Original') + ' · ' + t('See translation'));
}, true);
const fmt = c => (c < 0 ? '-' : '') + '$' + (Math.abs(c || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt0 = c => (c < 0 ? '-' : '') + '$' + Math.round(Math.abs(c || 0) / 100).toLocaleString('en-US');
const toCents = s => { const x = String(s ?? '').replace(/[$,\s]/g, ''); if (x === '') return 0; const n = Number(x); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
const centsToInput = c => (c ? (c / 100).toFixed(2) : '');
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const fdate = s => s ? new Date(s + 'T12:00:00').toLocaleDateString(LANG === 'en' ? 'en-US' : 'es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

let ME = null, CAT = null, TASK_EN = new Map(), TASK_ES = new Map();
const typeLabel = k => L(CAT.projectTypes.find(x => x.key === k)) || k;
const catLabel = k => L(CAT.categories.find(c => c.key === k)) || k;
// Categorías para escoger: "Mano de obra (horas)" solo si la compañía tiene gente por hora.
// Lo escondido en Listas no sale para escoger (salvo el valor que ya tiene ese registro).
const vis = (list, cur) => (list || []).filter(x => !x.hidden || x.key === cur);
const CATS = cur => vis(CAT.categories, cur).filter(c => c.key !== 'mano_obra' || MOD('horas'));
const statusLabel = k => L(CAT.jobStatus.find(s => s.key === k)) || k;
// Las tareas de plantilla se muestran en el idioma de quien las lee; las escritas a mano, tal cual.
// What people wrote, translated by the AI to the reader's language (the server sends *_tr). The original is always kept.
const TEXT_TR = new Map();
function keepTr(data) {
  if (!data || typeof data !== 'object') return;
  for (const list of [data.tasks, data.expenses]) if (Array.isArray(list)) for (const x of list) for (const f of ['title', 'notes', 'description']) if (x && x[f] && x[f + '_tr']) TEXT_TR.set(LANG + '|' + x[f], x[f + '_tr']);
}
const ut = s => (s && TEXT_TR.get(LANG + '|' + s)) || s;
const taskTitle = s => (LANG === 'en' ? TASK_EN.get(s) : TASK_ES.get(s)) || ut(s);
const TASK_STATUS = () => ({ pendiente: t('Not started'), en_progreso: t('In progress'), hecho: t('Done#hecho') });
const CO_STATUS = () => ({ pendiente: t('Not started'), aprobado: t('Approved'), rechazado: t('Rejected') });
// Fase 4: estado de cobro de un change order aprobado, y categorías para su código.
const CO_STATE = () => ({ aprobado: [t('Not invoiced'), 'b-en_progreso'], facturado: [t('Invoiced'), 'b-pendiente'], vencido: [t('Overdue'), 'b-late'], cobrado: [t('Collected'), 'b-hecho'] });
const CO_CATS = () => [['CO', t('General')], ['GAS', t('Gas')], ['ELEC', t('Electrical')], ['AV', t('Audio / video')], ['PLUMB', t('Plumbing')], ['PERMIT', t('Permit / city')], ['CONC', t('Concrete')], ['FRAME', t('Framing')], ['ROOF', t('Roofing')], ['STONE', t('Stone')], ['GRAN', t('Granite / countertop')], ['PAINT', t('Paint / stain')], ['LIGHT', t('Lighting')], ['LAND', t('Landscaping')], ['CREDIT', t('Client credit')]];
const ROLE = () => ({ owner: t('Owner'), pm: t('Project manager'), sales: t('Salesperson'), worker: t('Worker / Sub'), client: t('Client'), admin: t('Office admin'), accountant: t('Accountant (view only)') });
const OFFICE = () => !!ME && ['admin', 'accountant'].includes(ME.role);
// Herramientas extra que se pueden prender a cualquier persona además de su papel.
const TOOL_LABEL = () => ({ ventas: t('Sales: calendar, appointments and estimate follow-up') });
// Dueños y project managers manejan obras (el servidor limita al PM a sus obras y a sus límites).
const BOSS = () => !!ME && (ME.role === 'owner' || ME.role === 'pm');

let loading = 0;
let LOGIN_CO = ''; // v2.39.2: empresa escogida en la pantalla de entrada
function busy(on) { loading += on ? 1 : -1; document.body.classList.toggle('loading', loading > 0); }
async function api(method, url, body) {
  busy(true);
  let res;
  try {
    res = await fetch(url, { method, headers: { 'Content-Type': 'application/json', 'X-Lang': LANG, ...(url === '/api/login' && LOGIN_CO ? { 'X-Company': LOGIN_CO } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch { throw new Error(t('No connection. Check your internet and try again.')); } finally { busy(false); }
  let data = null; try { data = await res.json(); } catch { /* sin cuerpo */ }
  if (res.status === 401 && ME) { ME = null; location.hash = '#/'; boot(); }
  // Cambiar o borrar dinero pide el motivo: se pregunta y se vuelve a intentar.
  if (res.status === 428 && data && data.needReason) {
    const reason = await reasonDialog(data.summary);
    if (!reason) throw new Error(t('Change cancelled: nothing was saved.'));
    return api(method, url, { ...(body || {}), reason });
  }
  // Autorizar dinero pide el código de 6 dígitos (verificación en dos pasos).
  if (res.status === 428 && data && data.needCode) {
    const code = await codeDialog();
    if (!code) throw new Error(t('Cancelled: nothing was approved.'));
    return api(method, url, { ...(body || {}), code });
  }
  if (!res.ok) throw Object.assign(new Error((data && data.error) || `Error ${res.status}`), { status: res.status, data });
  try { keepTr(data); } catch { /* nothing to keep */ }
  // El cambio quedó esperando al otro dueño: avisar claro y no decir "guardado".
  if (data && data.pending === true) {
    PENDING_UNTIL = Date.now() + 4000;
    toast('⏳ ' + (ME && ME.role === 'pm' ? t('Sent to the owners for approval. It is not applied until an owner approves it.') : t('Sent to the other owner for approval. It is not applied until they approve it.')), false, true);
    if (ME) { ME.pending = ME.pending || 0; }
  }
  return data;
}
let PENDING_UNTIL = 0;
function codeDialog() {
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.innerHTML = `<form novalidate><h2>🔐 ${t('Code to approve')}</h2>
      <p class="small muted">${t('Open your code app (Google Authenticator or Authy) and enter the 6 digits.')}</p>
      <div class="field full"><input name="c" inputmode="numeric" autocomplete="one-time-code" maxlength="8" style="font-size:1.6rem;letter-spacing:.3em;text-align:center"></div>
      <p class="error-msg" hidden></p><div class="foot"><button type="button" data-x>${t('Cancel')}</button><button class="primary" type="submit">${t('Approve')}</button></div></form>`;
    document.body.appendChild(d);
    const done = v => { d.close(); d.remove(); resolve(v); };
    $('[data-x]', d).onclick = () => done(null);
    d.addEventListener('cancel', e => { e.preventDefault(); done(null); });
    $('form', d).onsubmit = e => { e.preventDefault(); const v = e.target.c.value.replace(/\s/g, ''); if (!/^\d{6}$/.test(v)) { const m = $('.error-msg', d); m.hidden = false; m.textContent = t('It is 6 digits.'); return; } done(v); };
    d.showModal(); setTimeout(() => d.querySelector('input').focus(), 50);
  });
}
function reasonDialog(summary) {
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.innerHTML = `<form novalidate><h2>🔒 ${t('Reason for the change')}</h2>
      ${summary ? `<div class="compare small">${esc(summary)}</div>` : ''}
      <p class="small muted">${t('To change or delete a money record that\'s already saved, you have to write the reason. It stays in the history with your name, the date and how it was before.')}</p>
      <div class="field full"><label>${t('Reason')} *</label><textarea name="r" rows="3" placeholder="${esc(t('E.g.: recorded twice, check bounced, typing error…'))}"></textarea></div>
      <p class="error-msg" hidden></p><div class="foot"><button type="button" data-x>${t('Cancel')}</button><button class="primary" type="submit">${t('Continue')}</button></div></form>`;
    document.body.appendChild(d);
    const done = v => { d.close(); d.remove(); resolve(v); };
    $('[data-x]', d).onclick = () => done(null);
    d.addEventListener('cancel', e => { e.preventDefault(); done(null); });
    $('form', d).onsubmit = e => { e.preventDefault(); const v = e.target.r.value.trim(); if (v.length < 3) { const m = $('.error-msg', d); m.hidden = false; m.textContent = t('Write the reason (at least 3 letters).'); return; } done(v); };
    d.showModal(); setTimeout(() => d.querySelector('textarea').focus(), 50);
  });
}

function toast(msg, isErr, force) {
  if (!isErr && !force && Date.now() < PENDING_UNTIL) return; // no tapar el aviso de "espera autorización"
  const el = $('#toast'); el.textContent = msg; el.className = 'show' + (isErr ? ' err' : '');
  clearTimeout(toast.h); toast.h = setTimeout(() => { el.className = ''; }, isErr ? 5000 : force ? 4500 : 2500);
}
async function act(fn, okMsg) {
  try { const r = await fn(); if (okMsg) toast(okMsg); return r; } catch (e) { toast(e.message, true); throw e; }
}

// Reduce la foto en el teléfono antes de subirla (más rápido, menos espacio).
function compressImage(file, max = 1600, quality = 0.82) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) return reject(new Error(t('Choose an image (photo)')));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(t('Could not read the image'))); };
    img.src = url;
  });
}

// ================= formulario en ventana =================
// fields: [{ name, label, type: text|textarea|date|money|select|photo|password|tel|email, options:[[v,l]], value, required, hint, full }]
// Selector de fotos: cámara o galería/archivos (en Android sale Google Drive y Google Fotos; en iPhone, Fotos y Archivos).
function bindPhotoPick(w) {
  if (!matchMedia('(pointer: coarse)').matches) { const c = $('.pp-cam', w); if (c) c.hidden = true; }
  $$('input[type=file]', w).forEach(inp => { inp.onchange = () => {
    const fs = [...inp.files]; if (!fs.length) return;
    w._files = fs;
    const prev = $('.pp-prev', w);
    prev.innerHTML = `<b>${fs.length === 1 ? t('1 photo chosen') : t('{n} photos chosen', { n: fs.length })}</b><div class="pp-thumbs">${fs.slice(0, 8).map(() => '<span></span>').join('')}</div>`;
    const spans = $$('.pp-thumbs span', prev);
    fs.slice(0, 8).forEach((f, i) => { if (!/^image\//.test(f.type)) { spans[i].textContent = '📄'; spans[i].title = f.name; return; } const u = URL.createObjectURL(f); spans[i].style.backgroundImage = `url(${u})`; });
  }; });
}

// Trades (oficios) para clasificar fotos y materiales.
const TRADES_BASE = () => [['planos', t('Plans and permits')], ['demolicion', t('Demolition')], ['excavacion', t('Excavation and footing')], ['concreto', t('Concrete')], ['carpinteria', t('Carpentry / framing')],
  ['techo', t('Roofing')], ['electricidad', t('Electrical#electricidad')], ['av', t('Audio / video and low voltage')], ['plomeria', t('Plumbing')], ['gas', t('Gas')], ['piedra', t('Stone / masonry')],
  ['cubierta', t('Countertops / granite')], ['drywall', t('Drywall / finishes')], ['azulejo', t('Tile')], ['gabinetes', t('Cabinets')], ['pisos', t('Flooring')], ['pintura', t('Paint / stain')],
  ['vidrio', t('Glass')], ['equipos', t('Appliances')], ['paisajismo', t('Landscaping')], ['limpieza', t('Cleanup')], ['otro', t('Other')]];
// v2.33: los trades que la compañía agregó o renombró en Listas (CAT.trades); los escondidos no salen para escoger.
const TRADES_ALL = () => (CAT && CAT.trades ? CAT.trades.map(x => [x.key, L(x), x.hidden]) : TRADES_BASE().map(x => [x[0], x[1], false]));
const TRADES = () => TRADES_ALL().filter(x => !x[2]).map(x => [x[0], x[1]]);
const tradeLabel = k => (TRADES_ALL().find(x => x[0] === k) || [k, k])[1];
// Adivina el trade por el oficio del sub o por el nombre de la tarea.
function guessTrade(...texts) {
  const s = texts.filter(Boolean).join(' ').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const rules = [['av', /\ba\/?v\b|audio|video|bajo voltaje|low voltage|bocina|speaker|\btv\b/], ['electricidad', /electr|luces|lights|abanico|\bfan\b/], ['plomeria', /plom|plumb|fregadero|sink/],
    ['gas', /\bgas\b/], ['demolicion', /demol/], ['concreto', /concret|colar|pour|losa|slab/], ['excavacion', /excav|trazo|811|zapata|footing|pier|pilar/],
    ['techo', /techo|shingle|roof|teja/], ['azulejo', /azulejo|tile|backsplash|impermeab|waterproof/], ['gabinetes', /gabinet|cabinet|vanity/], ['pisos', /piso|floor/],
    ['vidrio', /cristal|vidrio|glass/], ['equipos', /equipos|appliance|parrilla|grill|refriger|fridge/], ['cubierta', /cubierta|granit|counter/],
    ['piedra', /piedra|stone|mason|block|ladrill|brick|chimenea|chimney|firebox|hogar|hearth/], ['drywall', /drywall|tablaroca|aislamiento|insulat|textur/],
    ['pintura', /pint|stain|paint|primer/], ['carpinteria', /carpin|estructur|fram|madera|hardie|siding|fascia|soffit|cedar|cedro|pergol|rafter|poste|post|viga|beam|deck|trim|puerta|door/],
    ['paisajismo', /paisaj|landsc|pasto|grass|riego|irrigat/], ['limpieza', /limpi|clean|punch/], ['planos', /plano|permis|plan\b|plans\b|permit|disen|design|medir|measure/]];
  for (const [k, re] of rules) if (re.test(s)) return k;
  return '';
}
const tradeKey = v => (TRADES().some(x => x[0] === v) ? v : guessTrade(v));
const tradeChips = list => (list || []).filter(Boolean).map(k => `<span class="tr-chip">${esc(tradeLabel(k))}</span>`).join('');
// Etapa y trade sugeridos: la tarea en progreso (o la siguiente) y el oficio de quien la hace.
function guessStage(d, taskId) {
  const tasks = d.tasks || [];
  const x = taskId ? tasks.find(y => y.id === Number(taskId)) : (tasks.find(y => y.status === 'en_progreso' && (ME.role !== 'worker' || y.mine)) || tasks.find(y => y.status === 'en_progreso') || tasks.find(y => y.status === 'pendiente'));
  if (!x) return { task_id: '', trade: guessTrade(ME.trade) };
  const sub = (d.subs || []).find(s => s.user_id && s.user_id === x.assignee_id);
  return { task_id: x.id, trade: x.trade || guessTrade(sub && sub.trade, ME.role === 'worker' ? ME.trade : '', taskTitle(x.title)) || guessTrade(ME.trade) };
}
// Subir fotos de avance clasificadas por etapa y trade (varias a la vez, de la cámara o la galería).
async function photoUploadDialog(jobId, d, taskId, after) {
  const g = guessStage(d, taskId);
  const n = await formDialog({ title: t('Upload progress photos'), submit: t('Upload'), fields: [
    { name: 'photos', label: t('Photos'), type: 'photo', required: true, multiple: true },
    { name: 'task_id', label: t('Stage'), type: 'select', value: g.task_id, options: [['', t('— general —')], ...(d.tasks || []).map(x => [x.id, taskTitle(x.title)])] },
    { name: 'trade', label: t('Trade'), type: 'select', value: g.trade, options: [['', '—'], ...TRADES()] },
    { name: 'caption', label: t('Comment (optional)') }],
    onSubmit: async v => { for (const p of v.photos) await api('POST', `/api/jobs/${jobId}/photos`, { dataUrl: p, task_id: v.task_id || null, trade: v.trade, caption: v.caption }); } });
  if (n) { toast(n.photos.length > 1 ? t('{n} photos uploaded', { n: n.photos.length }) : t('Photo uploaded')); if (after) after(); }
}

function formDialog({ title, fields, submit = t('Save'), onSubmit, danger, intro, extraButton, onOpen, wide }) {
  return new Promise(resolve => {
    const d = document.createElement('dialog'); if (wide) d.classList.add('wide');
    const input = f => {
      const id = 'f_' + f.name, req = f.required ? 'required' : '';
      if (f.type === 'textarea') return `<textarea id="${id}" name="${f.name}" ${f.rows ? `rows="${f.rows}"` : ''} ${req}>${esc(f.value)}</textarea>`;
      if (f.type === 'select') return `<select id="${id}" name="${f.name}" ${req}>${f.options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(f.value ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
      // Foto: tomarla con la cámara, o elegirla de la galería, Archivos, Google Drive, Google Fotos…
      if (f.type === 'photo') return `<div class="photo-pick" data-photo="${f.name}" id="${id}">
        <label class="btn pp-cam">📷 ${t('Take photo')}<input type="file" accept="image/*" capture="environment" ${f.multiple ? 'multiple' : ''} hidden></label>
        <label class="btn">🖼️ ${t('Gallery or files')}<input type="file" accept="${f.pdf ? 'image/*,application/pdf' : 'image/*'}" ${f.multiple ? 'multiple' : ''} hidden></label>
        <div class="pp-prev small muted">${t('No photo chosen')}</div></div>`;
      if (f.type === 'doc') return `<input id="${id}" name="${f.name}" type="file" accept="image/*,application/pdf" ${req}>`;
      // Varios archivos (planos): PDF o fotos, hasta 25 MB cada uno.
      if (f.type === 'docs') return `<input id="${id}" name="${f.name}" type="file" accept="image/*,application/pdf" multiple>`;
      if (f.type === 'check') return `<label class="check"><input id="${id}" name="${f.name}" type="checkbox" ${f.value ? 'checked' : ''}> ${esc(f.label)}</label>`;
      // Varias opciones (por ejemplo, los trades de un crew): chips que se prenden y apagan.
      if (f.type === 'checks') return `<div class="checks" id="${id}" data-checks="${f.name}">${f.options.map(([v, l]) => `<label class="chk"><input type="checkbox" value="${esc(v)}" ${(f.value || []).includes(v) ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>`
        + (f.addList && ME && ME.role === 'owner' ? `<div class="row addopt"><input data-newopt="${f.name}" maxlength="60" placeholder="${t('Not there? Type another')}"><button type="button" class="sm" data-addopt="${f.name}" data-list="${esc(f.addList)}">+ ${t('Add')}</button></div>` : '');
      if (f.type === 'money') return `<input id="${id}" name="${f.name}" inputmode="decimal" placeholder="0.00" value="${esc(f.value ?? '')}" ${req} autocomplete="off">`;
      if (f.type === 'datetime') return `<input id="${id}" name="${f.name}" type="datetime-local" value="${esc(f.value ?? '')}" ${req}>`;
      return `<input id="${id}" name="${f.name}" type="${f.type || 'text'}" value="${esc(f.value ?? '')}" ${req} ${f.max ? `max="${esc(f.max)}"` : ''} ${f.type === 'password' ? 'autocomplete="new-password"' : ''}>`;
    };
    d.innerHTML = `<form method="dialog" novalidate><h2>${esc(title)}</h2>${intro ? `<div class="intro">${intro}</div>` : ''}<div class="error"></div>
      <div class="fields">${fields.map(f => ` <div class="field ${f.full || ['textarea', 'photo', 'doc', 'docs', 'check', 'checks'].includes(f.type) ? 'full' : ''}" ${f.hidden ? 'hidden' : ''}>
        ${f.type === 'check' ? '' : `<label for="f_${f.name}">${esc(f.label)}${f.required ? ' *' : ''}</label>`}${input(f)}${f.hint ? `<div class="hint">${esc(f.hint)}</div>` : ''}</div>`).join('')}</div>
      <div class="foot">${extraButton ? `<button type="button" data-extra class="${extraButton.danger ? 'danger' : ''}" style="margin-right:auto">${esc(extraButton.label)}</button>` : ''}<button type="button" data-x>${t('Cancel')}</button><button class="${danger ? 'danger' : 'primary'}" type="submit">${esc(submit)}</button></div></form>`;
    document.body.appendChild(d);
    const close = v => { d.close(); d.remove(); resolve(v); };
    $('[data-x]', d).onclick = () => close(null);
    if (extraButton) $('[data-extra]', d).onclick = async () => {
      if (extraButton.danger && !confirm(t('Are you sure?'))) return;
      try { await extraButton.onClick(); close({}); } catch (err) { $('.error', d).textContent = err.message; }
    };
    d.addEventListener('cancel', e => { e.preventDefault(); close(null); });
    $('form', d).onsubmit = async e => {
      e.preventDefault();
      const errBox = $('.error', d), btn = $('button[type=submit]', d);
      const v = {};
      try {
        for (const f of fields) {
          const el = $(`[name="${f.name}"]`, d);
          if (f.type === 'check') { v[f.name] = el.checked; continue; }
          if (f.type === 'checks') { v[f.name] = $$(`[data-checks="${f.name}"] input:checked`, d).map(c => c.value); continue; }
          if (f.type === 'photo') {
            const w = $(`[data-photo="${f.name}"]`, d), files = (w && w._files) || [];
            if (f.multiple) { v[f.name] = []; for (const fl of files) v[f.name].push(await compressImage(fl)); if (f.required && !v[f.name].length) throw new Error(t('Missing: {x}', { x: f.label })); }
            else { v[f.name] = files[0] ? (f.pdf && !/^image\//.test(files[0].type) ? await readDocFile(files[0]) : await compressImage(files[0])) : null; if (f.required && !v[f.name]) throw new Error(t('Missing: {x}', { x: f.label })); }
            continue;
          }
          if (f.type === 'docs') { v[f.name] = []; for (const fl of el.files) v[f.name].push({ name: fl.name.replace(/\.[^.]+$/, ''), data: await readPlanFile(fl) }); if (f.required && !v[f.name].length) throw new Error(t('Missing: {x}', { x: f.label })); continue; }
          if (f.type === 'doc') { v[f.name] = el.files[0] ? await readDocFile(el.files[0]) : null; if (f.required && !v[f.name]) throw new Error(t('Missing: {x}', { x: f.label })); continue; }
          let val = el.value.trim();
          if (f.required && !val) throw new Error(t('Missing: {x}', { x: f.label }));
          if (f.type === 'money') { val = toCents(val); if (Number.isNaN(val)) throw new Error(t('Invalid amount: {x}', { x: f.label })); }
          v[f.name] = val;
        }
        btn.disabled = true;
        await onSubmit(v);
        close(v);
      } catch (err) { errBox.textContent = err.message; btn.disabled = false; d.scrollTop = 0; }
    };
    $$('.photo-pick', d).forEach(w => bindPhotoPick(w));
    d.showModal();
    if (onOpen) onOpen(d);
    const first = $('input:not([type=file]),select,textarea', d); if (first) first.focus();
  });
}
function confirmDialog(msg, yes = t('Yes, delete')) {
  return formDialog({ title: msg, fields: [], submit: yes, danger: true, onSubmit: async () => {} }).then(v => !!v);
}
// v2.35.1: visor de recibos y documentos dentro de la app (foto o PDF), sin descargar nada.
// Uso: viewFile('/files/…' o '/api/receipts/7/file', 'image/jpeg' | 'application/pdf'). Cualquier <a data-viewer> también lo abre.
function viewFile(url, mime, title) {
  const pdf = /pdf/.test(mime || '') || /\.pdf($|\?)/i.test(url);
  const d = document.createElement('dialog'); d.className = 'fileview';
  d.innerHTML = `<div class="fv-bar"><b>${esc(title || t('Receipt'))}</b><span class="row"><a class="btn sm" href="${esc(url)}" target="_blank" rel="noopener">↗ ${t('Open separately')}</a><button type="button" class="sm" data-x>✕ ${t('Close')}</button></span></div>
    <button type="button" class="fv-close" data-x2>✕ ${t('Close')}</button>
    <div class="fv-body">${pdf ? `<iframe src="${esc(url)}#view=FitH" title="${esc(title || t('Receipt'))}"></iframe><p class="small muted fv-hint">${t('If the PDF does not show on your phone, tap “Open separately”.')}</p>`
      : `<img src="${esc(url)}" alt="${esc(title || t('Receipt'))}"><p class="small muted fv-hint">${t('Tap the photo to zoom in.')}</p>`}</div>`;
  const close = () => { d.close(); d.remove(); };
  $('[data-x]', d).onclick = close; $('[data-x2]', d).onclick = close; d.addEventListener('cancel', e => { e.preventDefault(); close(); });
  d.addEventListener('click', e => { if (e.target === d) close(); });
  const img = $('img', d);
  if (img) {
    img.onclick = () => img.classList.toggle('zoom');
    // Si no era foto (p. ej. un PDF sin tipo conocido), se intenta como PDF; si tampoco, se avisa.
    img.onerror = async () => {
      const body = $('.fv-body', d);
      let type = ''; try { const r = await fetch(url, { cache: 'no-store' }); type = r.ok ? (r.headers.get('content-type') || '') : ''; } catch { /* */ }
      body.innerHTML = /pdf/.test(type) ? `<iframe src="${esc(url)}#view=FitH" title="${esc(title || t('Receipt'))}"></iframe><p class="small muted fv-hint">${t('If the PDF does not show on your phone, tap “Open separately”.')}</p>`
        : `<p class="empty">⚠️ ${t('The receipt could not be opened. It may have been deleted, or you may not have permission to see it.')}</p>`;
    };
  }
  document.body.appendChild(d); d.showModal();
}
// Probar la AI (lectura de tickets y traducción): dice si funciona o el error exacto.
document.addEventListener('click', async e => {
  if (!(e.target && e.target.closest && e.target.closest('#aichk'))) return;
  const b = e.target.closest('#aichk'); b.disabled = true; const old = b.textContent; b.textContent = '⏳ ' + t('Testing…');
  try {
    const r = await api('GET', '/api/ai/check');
    const lines = [r.ok ? `✅ ${t('The AI works')} (${esc(r.provider)} · ${esc(r.model)}).` : `❌ ${t('The AI does NOT work')}${r.provider ? ` (${esc(r.provider)} · ${esc(r.model)})` : ''}: <b>${esc(r.error || '')}</b>`];
    if (r.last_error) lines.push(`${t('Last translation error')} (${esc(String(r.last_error.at).slice(0, 16).replace('T', ' '))}): ${esc(r.last_error.msg)}`);
    if (r.last_scan_error) lines.push(`${t('Last receipt reading error')} (${esc(String(r.last_scan_error.at).slice(0, 16))}): ${esc(r.last_scan_error.msg)}`);
    if (!r.ok) lines.push(t('If it says "credit balance" or "billing": add credit at console.anthropic.com → Billing. If it says "invalid x-api-key" or "authentication": the key was copied wrong or deleted; make a new one and paste it in Render → Environment. If it says "model": let me know.'));
    await formDialog({ title: t('AI test'), fields: [], submit: t('Done'), onSubmit: async () => {}, intro: lines.map(x => `<p>${x}</p>`).join('') });
  } catch (err) { toast(err.message, true); }
  finally { b.disabled = false; b.textContent = old; }
});
document.addEventListener('click', e => {
  const a = e.target && e.target.closest && e.target.closest('a[data-viewer]');
  if (!a || e.ctrlKey || e.metaKey) return;
  e.preventDefault(); viewFile(a.getAttribute('href'), a.dataset.mime || '', a.dataset.title || '');
});
// Botón del recibo de un gasto: la foto suelta (receipt_id) o el ticket escaneado (ticket_receipt_id).
const receiptBtn = e => (e.receipt_id ? `<a class="btn sm" data-viewer data-mime="${esc(e.receipt_file_mime || '')}" href="/files/${e.receipt_id}" title="${t('View receipt')}">🧾</a>`
  : e.ticket_receipt_id && e.ticket_receipt_mime ? `<a class="btn sm" data-viewer data-mime="${esc(e.ticket_receipt_mime)}" href="/api/receipts/${e.ticket_receipt_id}/file" title="${t('View receipt')}">🧾</a>` : '')
  + (e.items_n > 0 ? `<button type="button" class="btn sm" data-items="${e.id}" title="${t('See receipt items')}">📋 ${e.items_n}</button>` : '');
// v2.38: desglose del ticket (cada artículo con cantidad y precio, como lo leyó la AI).
function itemsTable(lines, totals = {}) {
  if (!lines || !lines.length) return '';
  const m = c => (c === null || c === undefined ? '—' : fmt(c));
  const sum = lines.reduce((a, l) => a + (l.amount_cents || 0), 0);
  return `<div class="scroll"><table class="doc-lines items-t"><thead><tr><th>${t('Item#articulo')}</th><th class="num">${t('Qty')}</th><th class="num">${t('Price')}</th><th class="num">${t('Amount#importe')}</th></tr></thead><tbody>
    ${lines.map(l => `<tr><td>${esc(l.desc)}${l.sku ? `<div class="small muted">${esc(l.sku)}</div>` : ''}</td><td class="num">${esc(String(l.qty))}</td><td class="num">${m(l.unit_cents)}</td><td class="num">${m(l.amount_cents)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td colspan="3">${t('Items total')}</td><td class="num">${fmt(sum)}</td></tr>
    ${totals.tax_cents ? `<tr><td colspan="3">${t('Tax')}</td><td class="num">${fmt(totals.tax_cents)}</td></tr>` : ''}
    ${totals.total_cents ? `<tr><td colspan="3"><b>${t('Ticket total')}</b></td><td class="num"><b>${fmt(totals.total_cents)}</b></td></tr>` : ''}</tfoot></table></div>
    <p class="small muted">${t('The AI read this from the receipt: check it against the photo if something does not add up.')}</p>`;
}
document.addEventListener('click', async ev => {
  const b = ev.target.closest && ev.target.closest('[data-items]'); if (!b) return;
  ev.preventDefault();
  try {
    const r = await api('GET', `/api/expenses/${b.dataset.items}/items`);
    const d = document.createElement('dialog');
    d.innerHTML = `<h2>📋 ${t('Receipt items')}</h2><p class="small muted">${esc(r.vendor || '')}${r.ticket ? ' · #' + esc(r.ticket) : ''} · ${fdate(r.date)}</p>
      ${itemsTable(r.lines, { tax_cents: r.ticket_tax_cents, total_cents: r.ticket_total_cents }) || `<p>${t('This expense has no items read.')}</p>`}
      ${r.lines.length && r.ticket_total_cents !== r.amount_cents ? `<p class="small">${t('This expense is {m} of the receipt (the receipt was split).', { m: fmt(r.amount_cents) })}</p>` : ''}
      <div class="foot"><button class="primary" data-x>${t('Done')}</button></div>`;
    document.body.appendChild(d); d.showModal();
    const close = () => { d.close(); d.remove(); };
    $('[data-x]', d).onclick = close; d.addEventListener('cancel', e => { e.preventDefault(); close(); });
  } catch (e) { toast(e.message, true); }
});
function viewPhoto(id) {
  const d = document.createElement('dialog'); d.className = 'viewer';
  d.innerHTML = `<img src="/files/${esc(id)}" alt=""><button type="button" class="fv-close">✕ ${t('Close')}</button>`;
  d.onclick = () => { d.close(); d.remove(); };
  document.body.appendChild(d); d.showModal();
}

// ================= respaldos (v2.38) =================
// Respaldo completo (base + fotos), copia de cada noche en Google Drive y restaurar con la firma de los dos dueños.
async function backupCard(app) {
  const st = await api('GET', '/api/backups/status').catch(() => null);
  const c = document.createElement('div'); c.className = 'card'; c.id = 'respaldos';
  const mb = n => n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
  const when = s => s ? new Date(s).toLocaleString(LANG === 'en' ? 'en-US' : 'es-MX', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  const last = st && st.last, ok = st && st.last_ok;
  c.innerHTML = `<h2>🛟 ${t('Backups')}</h2>
    <p class="small muted">${t('Every day the app saves a copy on the Render disk (last 14 days) and Render takes a snapshot of the disk every day (7 days). To be safe, you also need a copy OUTSIDE Render.')}</p>
    <h3>☁️ ${t('Nightly copy in Google Drive')}</h3>
    ${!st ? '' : st.drive ? `<p>${ok ? `<span class="badge b-hecho">✓ ${t('Last copy')}: ${esc(when(ok.at))} · ${mb(ok.size)}</span>` : `<span class="badge b-pendiente">${t('None sent yet')}</span>`}
        ${last && !last.ok ? `<br><span class="small neg">⚠️ ${t('Last attempt failed')} (${esc(when(last.at))}): ${esc(last.error || '')}</span>` : ''}</p>
      <p class="small muted">${t('It is sent automatically at 2 a.m. with the database and all photos. Drive keeps the last 30.')}</p>
      <button type="button" class="sm" data-bk-now>☁️ ${t('Send a copy now')}</button>`
    : `<p><span class="badge b-pendiente">${t('Not set up#no-configurado')}</span></p>
      <details><summary class="small">${t('How to set it up (one time)')}</summary><ol class="small">
        <li>${t('In Google Drive (with your Google Workspace account) create a Shared drive, for example "App backups".')}</li>
        <li>${st.robot ? t('Add this email as a member, with "Content manager" access: {x}', { x: esc(st.robot) }) : t('You need the Google robot key (the same one used to import from Drive): GOOGLE_SERVICE_ACCOUNT_JSON in Render.')}</li>
        <li>${t('Open the shared drive, copy the page address and paste it in Render → Environment as GOOGLE_BACKUP_FOLDER_ID. Save and wait until it says Live.')}</li>
      </ol></details>`}
    <h3>⬇️ ${t('Download now')}</h3>
    <div class="row wrap"><a class="btn primary" href="/api/backup/full">📦 ${t('Full backup (database + photos)')}</a><a class="btn" href="/api/backup">${t('Database only')}</a></div>
    <details class="restore"><summary><b>♻️ ${t('Restore a backup')}</b></summary>
      <p class="small">${t('All the information goes back to how it was that day: anything done after is lost. Before restoring, the app saves a copy of how it is now. If there is another owner, they must authorize it. The app restarts by itself.')}</p>
      <h4>${t('Copies on the disk')}</h4>
      ${st && st.local.length ? `<ul class="plain bk-list">${st.local.map(x => `<li class="row between wrap"><span>${esc(x.name.startsWith('antes-de-restaurar') ? t('How it was before restoring') : x.name.startsWith('subido') ? t('File you uploaded') : t('Daily copy'))} · ${esc(when(x.at))} · <span class="muted">${mb(x.size)}</span></span><button type="button" class="sm" data-rs-local="${esc(x.name)}">${t('Restore')}</button></li>`).join('')}</ul>` : `<p class="small muted">${t('No copies yet.')}</p>`}
      ${st && st.drive ? `<h4>${t('Copies in Google Drive')}</h4><div data-drive-list><button type="button" class="sm" data-drive-load>${t('See the Drive copies')}</button></div>` : ''}
      <h4>${t('Upload a .db file')}</h4>
      <p class="small muted">${t('The one you downloaded with "Database only". Photos are not in that file.')}</p>
      <input type="file" accept=".db,application/octet-stream" data-rs-file>
    </details>`;
  app.appendChild(c);
  const ask = async (label, body) => {
    let r = null;
    const okd = await formDialog({ title: t('Restore backup'), intro: `<p><b>${esc(label)}</b></p><p class="small">${t('All the information goes back to how it was in that copy. Anything done after is lost (it is saved separately in case you change your mind).')}</p>`,
      fields: [{ name: 'reason', label: t('Why are you restoring?'), required: true }], submit: t('Restore'), onSubmit: async v => { r = await api('POST', '/api/restore', { ...body, reason: v.reason }); } });
    if (!okd || !r) return;
    if (r.pending) { toast(t('Sent to the other owner for approval. It is not applied until they approve it.')); return; }
    restartWait();
  };
  const now = $('[data-bk-now]', c);
  if (now) now.onclick = async () => { now.disabled = true; now.textContent = '⏳ ' + t('Sending… it can take a few minutes'); try { await api('POST', '/api/backups/offsite'); toast(t('Copy saved in Google Drive')); route(); } catch (e) { toast(e.message, true); now.disabled = false; now.textContent = '☁️ ' + t('Send a copy now'); } };
  $$('[data-rs-local]', c).forEach(b => { b.onclick = () => ask(b.closest('li').querySelector('span').textContent, { source: 'local', name: b.dataset.rsLocal }); });
  const dl = $('[data-drive-load]', c);
  if (dl) dl.onclick = async () => {
    dl.disabled = true;
    try {
      const list = await api('GET', '/api/backups/drive'); const box = $('[data-drive-list]', c);
      box.innerHTML = list.length ? `<ul class="plain bk-list">${list.map(x => `<li class="row between wrap"><span>${esc(when(x.at))} · <span class="muted">${mb(x.size)}</span></span><button type="button" class="sm" data-rs-drive="${esc(x.id)}">${t('Restore')}</button></li>`).join('')}</ul>` : `<p class="small muted">${t('No copies in Drive yet.')}</p>`;
      $$('[data-rs-drive]', box).forEach(b => { b.onclick = () => ask(t('Google Drive copy') + ' · ' + b.closest('li').querySelector('span').textContent, { source: 'drive', id: b.dataset.rsDrive }); });
    } catch (e) { toast(e.message, true); dl.disabled = false; }
  };
  const fi = $('[data-rs-file]', c);
  fi.onchange = async () => {
    const f = fi.files[0]; if (!f) return;
    try {
      const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });
      const up = await api('POST', '/api/backups/upload', { file: data });
      await ask(t('File you uploaded') + ': ' + f.name, { source: 'local', name: up.name });
    } catch (e) { toast(e.message, true); } finally { fi.value = ''; }
  };
}
// Después de restaurar: la app se reinicia; se espera y se recarga.
function restartWait() {
  const d = document.createElement('dialog');
  d.innerHTML = `<h2>♻️ ${t('Restoring…')}</h2><p>${t('The app is restarting with the backup. This takes less than a minute. Do not close this screen.')}</p>`;
  document.body.appendChild(d); d.showModal();
  let n = 0; const t0 = Date.now();
  const poll = async () => { n++; try { const r = await fetch('/api/status', { cache: 'no-store' }); if (r.ok && Date.now() - t0 > 4000) { location.reload(); return; } } catch { /* reiniciando */ } if (n < 90) setTimeout(poll, 2000); };
  setTimeout(poll, 3000);
}

// ================= navegación =================
// Íconos de la barra de abajo (dibujos simples en SVG).
const ICON = {
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  // v2.47: Jobs = casa con herramienta (engrane)
  jobs: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v10h6"/><path d="M19 10v1.5"/><circle cx="17" cy="17" r="2"/><path d="M17 13.6V15M17 19v1.4M20.4 17H19M15 17h-1.4M19.4 14.6l-1 1M15.6 18.4l-1 1M19.4 19.4l-1-1M15.6 15.6l-1-1"/>',
  clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9zM8.5 11h7M8.5 15h7"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M14.8 9.4A2.6 2.6 0 0 0 12.4 8h-1a2.2 2.2 0 0 0 0 4.4h1.2a2.2 2.2 0 0 1 0 4.4h-1.2a2.6 2.6 0 0 1-2.4-1.4M12 6.5V8M12 16.8v1.7"/>',
  handshake: '<path d="M19.5 12.6 12 20l-7.5-7.4A5 5 0 1 1 12 6a5 5 0 1 1 7.5 6.6"/><path d="M12 6 8.7 9.3a1.5 1.5 0 0 0 0 2.1c.6.6 1.5.6 2.1 0l1-1a2.1 2.1 0 0 1 3 0l2.2 2.2M12.5 15.5l2 2M15 13l2 2"/>',
  group: '<circle cx="12" cy="9" r="2.6"/><path d="M7.8 19v-1a3 3 0 0 1 3-3h2.4a3 3 0 0 1 3 3v1"/><circle cx="5.5" cy="7" r="2"/><path d="M2.8 15v-.5A2.5 2.5 0 0 1 5.3 12h1"/><circle cx="18.5" cy="7" r="2"/><path d="M21.2 15v-.5a2.5 2.5 0 0 0-2.5-2.5h-1"/>',
  bricks: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9.3h18M3 14.7h18M8 4v5.3M16 4v5.3M12 9.3v5.4M8 14.7V20M16 14.7V20"/>',
  gear: '<path d="M10.3 4.3c.4-1.8 3-1.8 3.4 0a1.7 1.7 0 0 0 2.6 1.1c1.5-.9 3.3.8 2.4 2.4a1.7 1.7 0 0 0 1 2.5c1.8.4 1.8 3 0 3.4a1.7 1.7 0 0 0-1 2.6c.9 1.5-.9 3.3-2.4 2.4a1.7 1.7 0 0 0-2.6 1c-.4 1.8-3 1.8-3.4 0a1.7 1.7 0 0 0-2.6-1c-1.5.9-3.3-.9-2.4-2.4a1.7 1.7 0 0 0-1-2.6c-1.8-.4-1.8-3 0-3.4a1.7 1.7 0 0 0 1-2.5c-.9-1.6.9-3.3 2.4-2.4a1.7 1.7 0 0 0 2.6-1.1z"/><circle cx="12" cy="12" r="3"/>',
  bell: '<path d="M10 5a2 2 0 1 1 4 0 7 7 0 0 1 4 6v3a4 4 0 0 0 2 3H4a4 4 0 0 0 2-3v-3a7 7 0 0 1 4-6"/><path d="M9 17v1a3 3 0 0 0 6 0v-1"/>',
  shield: '<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z"/><path d="m9 12 2 2 4-4"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12.2 2.4 2.4 4.6-4.8"/>',
  plus: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/>',
  money: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.5 3.5-5.5 6.5-5.5s5.5 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.7.8 3 2.6 3.5 5.2"/>',
  logout: '<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>',
};
// v2.47: the icon of a menu group (line drawing), or its old emoji if it has none
const gIc = g => ICON[g.ic] ? svg(g.ic) : esc(g.ic || '');
const svg = k => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;

// Menú según el papel de la persona y las herramientas que tenga prendidas.
const MOD = k => !!(COMPANY && COMPANY.modules ? COMPANY.modules[k] : ['importar'].includes(k));
const NAV = () => {
  const sells = (ME.tools || []).includes('ventas');
  return {
    owner: [['#/', t('Start')], ['#/plan', t('My plan')], ['#/calendario', t('Calendar')], ['#/obras', t('Jobs')], ['#/fila', t('Waiting line')], ...(sells ? [['#/ventas', t('Sales')]] : []), ['#/gastos', t('Expenses')], ['#/dinero', t('Money')], ['#/textos', t('Texts')], ['#/casos', t('Cases')], ['#/materiales', t('Materials')], ['#/equipo', t('Team')],
      ...(MOD('horas') ? [['#/horas', t('Hours and payroll')]] : []), ...(MOD('pm') ? [['#/pm', t('Project managers')]] : [])],
    pm: [['#/', t('Start')], ['#/plan', t('My plan')], ['#/obras', t('My jobs')], ['#/fila', t('Waiting line')], ['#/calendario', t('Calendar')], ...(sells ? [['#/ventas', t('Sales')]] : []), ['#/gastos', t('Expenses')], ['#/textos', t('Texts')], ['#/casos', t('Cases')], ['#/materiales', t('Materials')]],
    sales: [['#/', t('My day')], ['#/plan', t('My plan')], ['#/ventas/clientes', t('Clients and estimates')], ['#/ventas/agenda', t('Calendar#agenda')], ['#/materiales', t('Materials')]],
    worker: [['#/', t('My jobs')], ['#/calendario', t('Calendar')], ['#/docs', t('Estimates & invoices')], ['#/mis-pagos', t('My payments')]],
    client: [['#/', t('My project')], ['#/materiales', t('Materials')]],
    admin: [['#/', t('Office')], ['#/gastos', t('Expenses')], ['#/inventario', t('Inventory')], ['#/documentos', t('Documents')], ['#/plan', t('My plan')]],
    accountant: [['#/', t('Accounting')], ['#/gastos', t('Expenses')], ['#/inventario', t('Inventory')], ['#/documentos', t('Documents')]],
  };
};
// Abajo del menú, más chico: lo que se usa poco.
// v2.38: quién puede hacer invoices a nombre de un sub (el servidor lo vuelve a revisar).
const SUBINV = () => !!ME && !ME.is_agent && ['owner', 'pm', 'sales', 'admin'].includes(ME.role);
const NAV2 = () => [...(SUBINV() ? [['#/invoice-sub', '🧾 ' + t('Invoice on behalf of a sub')]] : []), ...(BOSS() ? [['#/usado', '🔎 ' + t('Search what was used')]] : []), ...(ME.role !== 'client' && ME.role !== 'accountant' ? [['#/resumen', '☀️ ' + t('Today\'s summary')]] : []), ...(['owner', 'pm'].includes(ME.role) ? [['#/inventario', t('Inventory')], ['#/documentos', t('Documents')]] : []), ...(ME.role === 'owner' ? [['#/opiniones', t('Client feedback')], ['#/listas', t('Categories and lists')], ['#/cierre', t('Month close')], ['#/historial', t('History')]] : []), ...(['owner', 'pm', 'sales'].includes(ME.role) ? [['#/inspecciones', t('City inspections')]] : []), ['#/cuenta', t('My account')]];
// v2.39: el menú agrupado por tema. Se arma con las mismas opciones de NAV() y NAV2() (ya filtradas por papel y permisos),
// así nadie ve una opción nueva y no se pierde ninguna: lo que no tiene grupo cae en "Otros".
const LAUNCH = () => !!ME && ['owner', 'pm', 'admin', 'accountant', 'sales'].includes(ME.role);
const MENU_GROUPS = () => [
  ['obras', 'jobs', t('Jobs'), ['#/obras', '#/fila', '#/calendario', '#/plan', '#/casos', '#/inspecciones', '#/resumen']],
  ['dinero', 'coin', t('Money'), ['#/gastos', '#/dinero', '#/invoice-sub', '#/cierre']],
  ['clientes', 'handshake', t('Sales and clients'), ['#/ventas', '#/ventas/clientes', '#/ventas/agenda', '#/textos', '#/opiniones']],
  ['equipo', 'group', t('Team'), ['#/equipo', '#/horas', '#/pm']],
  ['papeles', 'bricks', t('Materials and paperwork'), ['#/materiales', '#/usado', '#/inventario', '#/documentos']],
  ['ajustes', 'gear', t('Settings'), ['#/cuenta', '#/listas', '#/historial', '#/ayuda']],
];
const MENU_INFO = () => ({
  '#/obras': ['jobs', t('See and open each job')], '#/fila': ['⏳', t('Sold jobs waiting to start')], '#/calendario': ['📅', t('Tasks by day, week or month')],
  '#/plan': ['🎯', t('Your to-dos and goals')], '#/casos': ['🛠️', t('Warranties and open issues')], '#/inspecciones': ['🏛️', t('City inspections')],
  '#/resumen': ['☀️', t('The day\'s most important things on one page')], '#/gastos': ['🧾', t('Receipts and expenses')], '#/dinero': ['📊', t('Accounts, collections, reports and projections')],
  '#/invoice-sub': ['🧾', t('When the sub can\'t send it')], '#/cierre': ['📆', t('Review and close the month')], '#/ventas': ['🤝', t('Clients, estimates and schedule')],
  '#/ventas/clientes': ['🤝', t('Clients and estimates')], '#/ventas/agenda': ['📅', t('Client appointments')], '#/textos': ['💬', t('Messages with clients')],
  '#/opiniones': ['⭐', t('What clients say')], '#/equipo': ['👥', t('Users, permissions and subs')], '#/horas': ['⏱️', t('Hours, overtime and payroll')],
  '#/pm': ['🧑‍💼', t('PM limits and reports')], '#/materiales': ['🎨', t('Catalog with photos of finished work')], '#/inventario': ['📦', t('Tools and stored material')],
  '#/documentos': ['📁', t('Insurance, licenses and paperwork')], '#/usado': ['🔎', t('Which material, brand and color was used on each job')], '#/cuenta': ['👤', t('Password, company and backups')], '#/listas': ['🗂️', t('Trades, categories and options')],
  '#/historial': ['🕘', t('Who changed what')], '#/ayuda': ['❓', t('Guides and videos')],
});
// Lo que abre "el panel" (la pantalla de inicio de antes, con todo el detalle).
const PANEL_LABEL = () => ME.role === 'sales' ? t('My day') : ME.role === 'admin' ? t('Office') : ME.role === 'accountant' ? t('Accounting') : t('Today\'s dashboard');
const HOME_PREF_KEY = () => 'ee_home_' + (ME ? ME.id : '');
const homePref = () => { try { return localStorage.getItem(HOME_PREF_KEY()) || 'menu'; } catch { return 'menu'; } };
function menuGroups() {
  const seen = new Set(), items = [...NAV()[ME.role], ...NAV2(), ['#/ayuda', t('Help')]]
    .filter(([h]) => h !== '#/' && !seen.has(h) && seen.add(h)).map(([h, l]) => [h, String(l).replace(/^[\p{Extended_Pictographic}\uFE0F\u200D]+\s*/u, '')]);
  const used = new Set();
  const groups = MENU_GROUPS().map(([k, ic, name, hrefs]) => ({ k, ic, name, items: hrefs.map(h => items.find(x => x[0] === h)).filter(Boolean).map(x => (used.add(x[0]), x)) }));
  const rest = items.filter(x => !used.has(x[0]));
  if (rest.length) groups.push({ k: 'otros', ic: 'plus', name: t('Others'), items: rest });
  return groups.filter(g => g.items.length);
}
// Pestañas de la barra de abajo en el teléfono (como una app).
const TABS_MOBILE = () => {
  const sells = (ME.tools || []).includes('ventas');
  return {
    owner: [['#/', t('Start'), 'home'], ['#/obras', t('Jobs'), 'jobs'], ['#/calendario', t('Calendar'), 'cal'], sells ? ['#/ventas', t('Sales'), 'team'] : ['#/gastos', t('Expenses'), 'money'], ['more', t('More'), 'more']],
    pm: [['#/', t('Start'), 'home'], ['#/calendario', t('Calendar'), 'cal'], ['#/obras', t('Jobs'), 'jobs'], sells ? ['#/ventas', t('Sales'), 'team'] : ['#/casos', t('Cases'), 'more'], ['more', t('More'), 'more']],
    sales: [['#/', t('My day'), 'home'], ['#/ventas/clientes', t('Clients'), 'team'], ['#/ventas/agenda', t('Calendar#agenda'), 'cal'], ['#/materiales', t('Materials'), 'bricks'], ['#/cuenta', t('My account'), 'user']],
    worker: [['#/', t('My jobs'), 'jobs'], ['#/calendario', t('Calendar'), 'cal'], ['#/docs', 'Invoices', 'money'], ['#/mis-pagos', t('My payments'), 'money'], ['#/cuenta', t('My account'), 'user']],
    client: [['#/', t('My project'), 'home'], ['#/materiales', t('Materials'), 'bricks'], ['#/cuenta', t('My account'), 'user']],
    admin: [['#/', t('Office'), 'home'], ['#/gastos', t('Expenses'), 'money'], ['#/plan', t('My plan'), 'cal'], ['#/cuenta', t('My account'), 'user']],
    accountant: [['#/', t('Accounting'), 'home'], ['#/gastos', t('Expenses'), 'money'], ['#/cuenta', t('My account'), 'user']],
  };
};
async function logout() { await api('POST', '/api/logout'); ME = null; location.hash = '#/'; boot(); }
function renderNav() {
  // v2.48: the number on the app icon (phones and computers that support it), the same as "To review"
  try { if (ME && navigator.setAppBadge) { if (ME.pending) navigator.setAppBadge(ME.pending).catch(() => {}); else navigator.clearAppBadge().catch(() => {}); } } catch { /* */ }
  const nav = $('#nav'), top = $('#topbar'), tab = $('#tabbar');
  document.body.classList.toggle('signed-in', !!ME);
  if (!ME) { nav.hidden = true; top.hidden = true; tab.hidden = true; renderFab(); return; }
  nav.hidden = false; top.hidden = false; tab.hidden = false;
  // v2.39: en la computadora el menú de la izquierda también va por grupos (los mismos del Inicio).
  const homeA = ([h, l]) => `<a href="${h}">${esc(l)}${h === '#/' && ME.pending ? ` <span class="badge b-late">${ME.pending}</span>` : ''}</a>`;
  const navBody = LAUNCH()
    ? `${homeA(NAV()[ME.role].find(x => x[0] === '#/') || ['#/', t('Start')])}${menuGroups().map(g => `<div class="nav-g"><div class="nav-h">${gIc(g)} ${esc(g.name)}</div>${g.items.map(([h, l]) => `<a href="${h}" ${h === '#/ayuda' ? 'data-help class="helplink"' : ''}>${esc(l)}</a>`).join('')}</div>`).join('')}`
    : `${NAV()[ME.role].map(homeA).join('')}
    <div class="nav2">${NAV2().map(([h, l]) => `<a href="${h}">${esc(l)}</a>`).join('')}<a href="#/ayuda" data-help class="helplink">❓ ${LANG === 'en' ? 'Help' : 'Ayuda'}</a></div>`;
  nav.innerHTML = `${brandHtml('logo')}${companySwitcher()}
    ${navBody}
    <div class="who">${langButton()}<div style="margin-top:.75rem">${esc(ME.name)}</div><button class="sm" id="logout">${t('Log out')}</button><div class="appver" title="${t('App version')}">v${esc(window.APP_VERSION || '')}</div></div>`;
  top.innerHTML = `<button type="button" class="backbtn" data-back hidden aria-label="${t('Back')}">‹</button>${brandHtml('')}${companySwitcher(true)}<span style="flex:1"></span><a href="#/ayuda" data-help class="helpbtn" aria-label="${LANG === 'en' ? 'Help' : 'Ayuda'}">?</a>${langButton()}`;
  // Ayuda: abre los temas de la pantalla donde está.
  $$('[data-help]').forEach(a => { a.onclick = e => { e.preventDefault(); const h = (location.hash || '#/').replace(/^#\//, ''); if (!h.startsWith('ayuda')) location.hash = '#/ayuda/' + encodeURIComponent(h || 'inicio'); }; });
  $$('[data-cosw]').forEach(b => { b.onclick = companySheet; });
  tab.innerHTML = TABS_MOBILE()[ME.role].map(([h, l, ic]) => `<a href="${h === 'more' ? '#' : h}" data-tab="${h}" ${h === 'more' ? 'data-more' : ''}>
    <span class="ic">${svg(ic)}${h === '#/' && ME.pending ? `<span class="dot-alert">${ME.pending}</span>` : ''}</span><span class="lb">${esc(l)}</span></a>`).join('');
  $('#logout').onclick = logout;
  const more = $('[data-more]', tab); if (more) more.onclick = e => { e.preventDefault(); moreSheet(); };
  // Tocar la pestaña en la que ya está = recargar la pantalla (como en una app).
  $$('[data-tab]', tab).forEach(a => a.addEventListener('click', () => { if (a.dataset.tab === (location.hash || '#/')) route(); }));
  bindLang(nav); bindLang(top);
  markNav();
  renderFab();
}
function markNav() {
  const h = location.hash || '#/';
  document.body.classList.toggle('on-texts', h.startsWith('#/textos'));
  document.body.classList.toggle('on-summary', /^#\/obra\/\d+\/resumen/.test(h));
  const under = (x, base) => x === base || x.startsWith(base + '/');
  const isOn = href => href === h || (href !== '#/' && href !== 'more' && under(h, href)) || (href === '#/obras' && (h.startsWith('#/obra/') || h.startsWith('#/plantillas')))
    || (href === '#/plan' && h.startsWith('#/plan')) || (href === '#/' && (under(h, '#/hoy') || under(h, '#/menu') || under(h, '#/panel') || under(h, '#/revisar'))) || (href === '#/dinero' && ['#/cuentas', '#/reportes', '#/proyecciones'].some(b => under(h, b)))
    || (href === 'more' && ['#/equipo', '#/cuenta', '#/casos', '#/horas', '#/dinero', '#/cuentas', '#/proyecciones', '#/reportes', '#/historial', '#/pm', '#/materiales', '#/calendario', '#/gastos', '#/textos'].some(b => under(h, b)) && !$(`#tabbar [data-tab="${h}"]`))
    || (href === '#/ventas' && h.startsWith('#/ventas/'));
  $$('#nav a').forEach(a => a.classList.toggle('on', isOn(a.getAttribute('href'))));
  $$('#tabbar [data-tab]').forEach(a => a.classList.toggle('on', isOn(a.dataset.tab)));
  // v2.38: en las pantallas que no son una pestaña de abajo, sale "‹" para regresar.
  const bb = $('#topbar [data-back]');
  if (bb && ME) bb.hidden = TABS_MOBILE()[ME.role].some(([x]) => x === h) || h === '#/' || h === '#' || h === '#/menu';
}
// v2.38: agregar una opción nueva a una lista (p. ej. un trade) desde el mismo formulario; queda marcada.
document.addEventListener('click', async e => {
  const b = e.target.closest && e.target.closest('[data-addopt]'); if (!b) return;
  e.preventDefault();
  const name = b.dataset.addopt, root = b.closest('form') || document, inp = $(`[data-newopt="${name}"]`, root), es = inp.value.trim();
  if (!es) { inp.focus(); return; }
  b.disabled = true;
  try {
    const it = await api('POST', `/api/lists/${b.dataset.list}`, { es, en: es });
    if (CAT && b.dataset.list === 'trade' && Array.isArray(CAT.trades)) CAT.trades.push(it);
    $(`[data-checks="${name}"]`, root).insertAdjacentHTML('beforeend', `<label class="chk"><input type="checkbox" value="${esc(it.key)}" checked><span>${esc(LANG === 'en' ? it.en : it.es)}</span></label>`);
    inp.value = ''; toast(t('Added to the list'));
  } catch (err) { toast(err.message, true); } finally { b.disabled = false; }
});
// Regresar: a la pantalla anterior de la app, o a Inicio si se abrió directo (un enlace o aviso).
let NAV_DEPTH = 0;
window.addEventListener('hashchange', () => { NAV_DEPTH++; });
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-back]'); if (!b) return;
  e.preventDefault();
  if (NAV_DEPTH > 0 && history.length > 1) { NAV_DEPTH = Math.max(0, NAV_DEPTH - 2); history.back(); } else location.hash = '#/';
});
// Menú "Más" del dueño en el teléfono: hoja que sube desde abajo.
function moreSheet() {
  const d = document.createElement('dialog'); d.className = 'sheet';
  const tabs = new Set(TABS_MOBILE()[ME.role].map(x => x[0]));
  const IC = { '#/equipo': 'team', '#/cuenta': 'user', '#/calendario': 'cal', '#/horas': 'cal', '#/hoy': 'cal', '#/pm': 'team', '#/ventas': 'team', '#/materiales': 'bricks', '#/casos': 'clipboard', '#/historial': 'clipboard', '#/obras': 'jobs' };
  // v2.39: agrupado por tema, con títulos chicos, para no ver una lista larga.
  const flat = [...NAV()[ME.role], ...NAV2()].filter(([h]) => !tabs.has(h) && h !== '#/');
  const grouped = LAUNCH() ? menuGroups().map(g => ({ ...g, items: g.items.filter(([h]) => flat.some(x => x[0] === h)) })).filter(g => g.items.length) : [{ name: '', items: flat }];
  d.innerHTML = `<div class="grab"></div><div class="sheet-list">
    ${grouped.map(g => `${g.name ? `<div class="sheet-h">${gIc(g)} ${esc(g.name)}</div>` : ''}${g.items.map(([h, l]) => `<a href="${h}">${svg(IC[h] || 'money')}<span>${esc(l)}</span></a>`).join('')}`).join('')}
    <button data-l>${langButton().replace(/<\/?button[^>]*>/g, '')}<span>${t('Language')}</span></button>
    <button data-out>${svg('logout')}<span>${t('Log out')}</span></button></div>`;
  document.body.appendChild(d);
  const close = () => { d.close(); d.remove(); };
  d.addEventListener('click', e => { if (e.target === d) close(); });
  $$('a', d).forEach(a => { a.onclick = close; });
  $('[data-l]', d).onclick = () => { close(); setLang(LANG === 'en' ? 'es' : 'en'); };
  $('[data-out]', d).onclick = () => { close(); logout(); };
  d.addEventListener('cancel', close);
  d.showModal();
}

// ===== instalar como app =====
let installEvt = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; showInstall(); });
window.addEventListener('appinstalled', () => { installEvt = null; $('#install').hidden = true; });
function showInstall(force) {
  const box = $('#install');
  if (isStandalone()) { box.hidden = true; return; }
  let snoozed = 0; try { snoozed = Number(localStorage.getItem('ee_install_snooze') || 0); } catch { /* */ }
  if (!force && Date.now() < snoozed) return;
  const mobile = matchMedia('(max-width: 820px)').matches;
  if (!force && !mobile) return;
  if (!installEvt && !isIOS()) { if (force) toast(t('Open the app in your phone\'s browser (Chrome or Safari) to install it.')); return; }
  box.innerHTML = `<img src="/brand/icon-192.png" alt=""><div class="txt"><b>${t('Install the app')}</b>
    <span>${installEvt ? t('Opens like an app, with its own icon and no browser bar.') : t('On iPhone: tap Share, then “Add to Home Screen”.')}</span></div>
    ${installEvt ? `<button class="primary sm" data-i>${t('Install')}</button>` : ''}<button class="sm link" data-x aria-label="${t('Not now')}">✕</button>`;
  box.hidden = false;
  const i = $('[data-i]', box); if (i) i.onclick = async () => { installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; box.hidden = true; };
  $('[data-x]', box).onclick = () => { box.hidden = true; try { localStorage.setItem('ee_install_snooze', String(Date.now() + 7 * 86400000)); } catch { /* */ } };
}
// ================= VERSIÓN DE LA APP Y AVISO DE ACTUALIZACIÓN =================
// CODE_STAMP = la versión con la que se cargó esta pantalla (el servidor la escribe al mandar este archivo).
// Se compara con la del servidor al abrir, al volver a la app y cada 10 minutos: si es distinta, sale un aviso
// arriba con el número de versión. Nunca se recarga sola: la persona podría estar escribiendo algo.
const CODE_STAMP = '__CODE_STAMP__';
const verOf = stamp => String(stamp || '').split('-')[0];
let SW_REG = null;
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then(reg => { SW_REG = reg; }).catch(() => {});
  });
}
async function checkVersion(st) {
  try {
    st = st || await fetch('/api/status', { cache: 'no-store', headers: { 'X-Lang': LANG } }).then(r => r.json());
    if (!st || !st.stamp || CODE_STAMP.startsWith('__')) return;
    window.APP_VERSION = verOf(CODE_STAMP);
    if (st.stamp !== CODE_STAMP) showUpdateBar(st.version);
  } catch { /* sin internet: se revisa después */ }
}
setInterval(() => checkVersion(), 10 * 60 * 1000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { checkVersion(); if (SW_REG) SW_REG.update().catch(() => {}); } });
function showUpdateBar(newVer) {
  const cur = verOf(CODE_STAMP);
  let bar = $('#updbar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'updbar'; bar.setAttribute('role', 'status'); document.body.appendChild(bar); }
  bar.innerHTML = `<span>✨ <b>${t('There is a new version of the app')}${newVer ? ` (${esc(newVer)})` : ''}.</b> ${cur && newVer && cur !== newVer ? `<span class="small">${t('You have {v}.', { v: esc(cur) })}</span>` : ''}</span>
    <button class="sm primary" data-r>${t('Update now')}</button><button class="sm link" data-x aria-label="${t('Not now')}">✕</button>`;
  $('[data-r]', bar).onclick = () => updateNow();
  $('[data-x]', bar).onclick = () => { bar.remove(); setTimeout(() => checkVersion(), 30 * 60 * 1000); };
}
// Actualizar: baja la versión nueva, borra la copia vieja guardada en el teléfono y vuelve a abrir.
async function updateNow() {
  const bar = $('#updbar'); if (bar) bar.innerHTML = `<span>⏳ ${t('Updating…')}</span>`;
  try { if (SW_REG) await Promise.race([SW_REG.update(), new Promise(r => setTimeout(r, 4000))]); } catch { /* */ }
  try { if (window.caches) for (const k of await caches.keys()) await caches.delete(k); } catch { /* */ }
  location.reload();
}
// Después de actualizar: una sola vez, lo nuevo de cada versión que no había visto.
async function showWhatsNew() {
  const cur = verOf(CODE_STAMP); if (!cur || CODE_STAMP.startsWith('__')) return;
  let seen = ''; try { seen = localStorage.getItem('ee_seen_version') || ''; localStorage.setItem('ee_seen_version', cur); } catch { return; }
  if (!seen || seen === cur) return; // primera vez en este teléfono: no hay nada "nuevo" que enseñar
  const newer = (await api('GET', '/api/release-notes').catch(() => [])).filter(r => cmpVer(r.version, seen) > 0 && cmpVer(r.version, cur) <= 0);
  if (!newer.length) return;
  const d = document.createElement('dialog');
  d.innerHTML = `<form method="dialog"><h2>✨ ${t('What\'s new in version {v}', { v: esc(cur) })}</h2>
    ${newer.map(r => `<h3 style="margin:.6rem 0 .2rem">${esc(r.version)}</h3><ul>${(LANG === 'en' ? r.en : r.es).map(x => `<li>${esc(x)}</li>`).join('')}</ul>`).join('')}
    <div class="foot"><button class="primary">${t('Got it')}</button></div></form>`;
  document.body.appendChild(d); d.addEventListener('close', () => d.remove()); d.showModal();
}
const cmpVer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; };

async function route() {
  const root = $('#app');
  if (!ME) return;
  // Cada pantalla se dibuja en su propio contenedor: si el usuario cambia rápido de pantalla,
  // lo que termine tarde de la anterior ya no aparece en la nueva.
  const app = document.createElement('div'); app.className = 'view';
  root.replaceChildren(app);
  markNav();
  // Mantiene al día el número de avisos pendientes del menú.
  api('GET', '/api/status').then(st => { if (st.user && ME && st.user.pending !== ME.pending) { ME.pending = st.user.pending; renderNav(); } }).catch(() => {});
  const parts = (location.hash.replace(/^#\/?/, '') || '').split('/');
  try {
    root.className = '';
    if (parts[0].split('?')[0] === 'plan' && ME.role !== 'client') return await viewPlan(app, new URLSearchParams(location.hash.split('?')[1] || ''));
    if (parts[0] === 'cuenta') return await viewAccount(app);
    if (parts[0] === 'calendario' && !['client', 'sales'].includes(ME.role)) return await viewCalendar(app);
    if (parts[0] === 'materiales') return await viewMaterials(app);
    if (parts[0] === 'ventas' && SELLS()) {
      if (parts[1] === 'clientes') return await viewSalesPipeline(app);
      if (parts[1] === 'agenda') return await viewSalesAgenda(app);
      if (parts[1] === 'cliente') return await viewLead(app, Number(parts[2]));
      return await viewSalesHome(app);
    }
    if (parts[0] === 'ayuda') return await viewHelp(app, decodeURIComponent(parts.slice(1).join('/')));
    if (parts[0] === 'invoice-sub' && SUBINV()) return await viewSubInvoice(app, Number(parts[1]) || 0);
    // v2.39: Inicio sencillo (grupos). El panel con todo el detalle queda en #/panel (o al abrir, si así lo escogió).
    if (BOSS() && parts[0] === 'usado') return await viewUsedSearch(app); // v2.40
    if (LAUNCH() && parts[0] === 'menu') return await viewLauncher(app, parts[1] || '');
    if (BOSS() && parts[0] === 'revisar') return await viewReview(app); // v2.47: "To review" 
    if (LAUNCH() && !parts[0] && homePref() !== 'panel') return await viewLauncher(app, '');
    if (LAUNCH() && (parts[0] === 'panel' || !parts[0])) return await viewPanel(app);
    if (ME.role === 'sales') { await viewSalesHome(app); return planTodayCard(app).catch(e => console.error(e)); }
    if (parts[0] === 'documentos' && ['owner', 'pm', 'admin', 'accountant'].includes(ME.role)) return await viewCompanyDocs(app);
    if (parts[0] === 'inventario' && ['owner', 'pm', 'admin', 'accountant'].includes(ME.role)) return await viewInventory(app);
    if (parts[0].split('?')[0] === 'resumen' && !['client', 'accountant'].includes(ME.role)) return await viewDigest(app, new URLSearchParams(location.hash.split('?')[1] || ''));
    if (OFFICE()) { if (parts[0] === 'gastos') return await viewExpenses(app); return await viewOffice(app); }
    if (BOSS() && (parts[0] === 'hoy' || (!parts[0] && ME.role !== 'worker'))) return await viewHome(app, parts[0] === 'hoy' ? 'hoy' : 'resumen');
    if (parts[0] === 'textos' && BOSS()) return await viewTexts(app, decodeURIComponent(parts[1] || ''));
    if (parts[0] === 'pm' && ME.role === 'owner') return await viewPmReports(app);
    if (parts[0] === 'plantillas' && ME.role === 'owner') return await viewTemplates(app);
    if (parts[0] === 'inspecciones' && ['owner', 'pm', 'sales'].includes(ME.role)) return await viewInspectionTypes(app);
    if (parts[0] === 'fila' && ['owner', 'pm'].includes(ME.role)) return await viewQueue(app);
    if (ME.role === 'pm') {
      if (parts[0] === 'obras') return await viewJobs(app);
      if (parts[0] === 'obra' && parts[2] === 'resumen') return await viewJobSummary(app, Number(parts[1]));
      if (parts[0] === 'obra') return await viewJob(app, Number(parts[1]), (parts[2] || 'tareas').split('?')[0]);
      if (parts[0] === 'gastos') return await viewExpenses(app);
      if (parts[0] === 'casos') return await viewCases(app);
      return await viewPmHome(app);
    }
    if (ME.role === 'owner') {
      if (parts[0] === 'obras') return await viewJobs(app);
      if (parts[0] === 'obra' && parts[2] === 'resumen') return await viewJobSummary(app, Number(parts[1]));
      if (parts[0] === 'obra') return await viewJob(app, Number(parts[1]), (parts[2] || 'tareas').split('?')[0]);
      if (parts[0] === 'gastos') return await viewExpenses(app);
      if (parts[0] === 'casos') return await viewCases(app);
      if (parts[0] === 'horas') return await viewHours(app, parts[1] || 'nomina', parts[2] || '');
      if (parts[0] === 'dinero') return await viewMoney(app, parts[1] || 'cuentas');
      if (parts[0] === 'reportes') return await viewMoney(app, 'reportes');
      if (parts[0] === 'cuentas') return await viewMoney(app, 'cuentas');
      if (parts[0] === 'historial') return await viewAudit(app, parts[1] ? Number(parts[1]) : null);
      if (parts[0] === 'proyecciones') return await viewMoney(app, 'proyecciones');
      if (parts[0] === 'equipo') { await viewUsers(app); if (!ME.is_agent) await hooksCard(app).catch(e => console.error(e)); return MOD('agentes') ? await agentsCard(app) : null; }
      if (parts[0] === 'cierre') return await viewMonthClose(app);
      if (parts[0] === 'opiniones') return await viewOpinions(app);
      if (parts[0] === 'listas') return await viewLists(app, parts[1]);
      if (parts[0] === 'agentes') return await viewAgentManual(app);
      return await viewDashboard(app);
    }
    if (ME.role === 'worker' && parts[0] === 'mis-pagos') return await viewMyPayments(app);
    if (ME.role === 'worker' && parts[0] === 'docs') return await viewWorkerDocs(app, parts[1] === 'new' ? { type: parts[2], job: Number(parts[3]) } : null);
    if (ME.role === 'worker') return parts[0] === 'obra' ? await viewWorkerJob(app, Number(parts[1])) : await viewWorkerHome(app);
    return await viewClient(app, parts[0] === 'obra' ? Number(parts[1]) : null);
  } catch (e) {
    app.innerHTML = `<div class="card error">${esc(e.message)}</div>`;
  }
}
window.addEventListener('hashchange', route);

// ================= login / configuración =================
// v2.35.1: enlace de acceso (#/entrar/usuario/contraseña). Se lee una vez y se borra del historial enseguida.
let ACCESS_LINK = null;
(() => {
  const m = /^#\/entrar\/([^/]+)\/([^/]+)$/.exec(location.hash || '');
  if (m) { try { ACCESS_LINK = { u: decodeURIComponent(m[1]), p: decodeURIComponent(m[2]) }; } catch { /* enlace dañado */ } history.replaceState(null, '', location.pathname + '#/'); }
})();
async function boot() {
  const app = $('#app');
  document.documentElement.lang = LANG;
  const st = await api('GET', '/api/status');
  ME = st.user; COMPANY = st.company || COMPANY; window.APP_VERSION = CODE_STAMP.startsWith('__') ? (st.version || '') : verOf(CODE_STAMP);
  checkVersion(st);
  COMPANIES = await api('GET', '/api/companies').catch(() => []);
  document.body.dataset.company = COMPANY.key;
  // v2.51: if the server does not know this person's language yet (they never tapped ES | EN), it learns the one the
  // app is showing, so their phone notices come in that language
  if (ME && !ME.lang && LANG) { ME.lang = LANG; api('POST', '/api/me/lang', { lang: LANG }).catch(() => {}); }
  if (ME && ME.lang && ME.lang !== LANG) {   // el idioma elegido por la persona la sigue en cualquier dispositivo
    LANG = ME.lang; document.documentElement.lang = LANG;
    try { localStorage.setItem('ee_lang', LANG); } catch { /* */ }
  }
  document.body.classList.remove('locked');
  renderNav();
  if (!ME) {
    app.className = 'full';
    if (st.needsSetup) return viewSetup(app, st.setupAllowedHere, st.setupNeedsCode);
    return viewLogin(app);
  }
  // Abrió un enlace de acceso de OTRA persona en un teléfono donde ya hay alguien adentro: se pregunta antes de cambiar.
  if (ACCESS_LINK && ME && ACCESS_LINK.u.toLowerCase() !== String(ME.username || '').toLowerCase()) {
    const ok = await confirmDialog(t('This link is to sign in as “{x}”. You are signed in as {y}. Sign out and sign in as {x}?', { x: ACCESS_LINK.u, y: ME.name }), t('Yes, switch'));
    if (ok) { await api('POST', '/api/logout').catch(() => {}); ME = null; renderNav(); app.className = 'full'; return viewLogin(app); }
  }
  ACCESS_LINK = null;
  document.body.classList.toggle('locked', !!(ME && ME.must_change));
  if (ME.must_change) { app.className = 'full'; return viewMustChange(app); }
  CAT = await api('GET', '/api/catalog');
  setTimeout(() => showInstall(), 1500);
  if (BOSS()) loadSmsStatus();
  TASK_EN = new Map(CAT.taskPairs); TASK_ES = new Map(CAT.taskPairs.map(([es, en]) => [en, es]));
  route();
  setTimeout(() => showWhatsNew(), 1200);
}

function viewLogin(app) {
  app.innerHTML = `<div class="login"><form class="card" id="lf"><div class="row" style="justify-content:flex-end">${langButton()}</div>
    ${brandHtml('')}
    <div class="error" id="le"></div>
    <div class="field" id="cof" hidden><label for="co">${t('Sign in to')}</label><select id="co"></select></div>
    <div class="field"><label for="u">${t('Username')}</label><input id="u" autocomplete="username" autocapitalize="none" required></div>
    <div class="field"><label for="p">${t('Password')}</label><input id="p" type="password" autocomplete="current-password" required></div>
    <div class="field" id="cf" hidden><label for="c">${t('6-digit code')}</label><input id="c" inputmode="numeric" autocomplete="one-time-code" maxlength="6"></div>
    <button class="primary" style="width:100%;justify-content:center">${t('Sign in')}</button>
    <p style="text-align:center;margin:.9rem 0 0"><a href="#" id="forgot" class="small">${t('Forgot your username or password?')}</a></p>
    <div class="newacc"><b>${t('First time here?')}</b> <span class="small muted">${t('Your username and password come from {co}.', { co: esc(COMPANY.name) })}</span><button type="button" class="btn" id="newacc">${t('I don\'t have a user: request access')}</button>
      <a href="#" class="small" data-video="instalar" style="margin-top:.4rem">🎬 ${t('Video: how to install and sign in')}</a></div>
    <div class="appver" style="text-align:center">${t('Version')} ${esc(window.APP_VERSION || '')}</div></form></div>`;
  bindLang(app);
  // Llegó por el enlace de acceso: se llena solo y entra.
  if (ACCESS_LINK) {
    $('#u').value = ACCESS_LINK.u; $('#p').value = ACCESS_LINK.p; ACCESS_LINK = null;
    $('#le').textContent = ''; setTimeout(() => $('#lf').requestSubmit ? $('#lf').requestSubmit() : $('#lf').dispatchEvent(new Event('submit', { cancelable: true })), 150);
  }
  // v2.39.2: si hay más de una empresa, se escoge aquí a cuál entrar (empieza en la última que usó este aparato).
  api('GET', '/api/companies').then(list => {
    const live = (list || []).filter(c => !c.empty); if (live.length < 2) return;
    const sel = $('#co'); if (!sel) return;
    sel.innerHTML = live.map(c => `<option value="${esc(c.key)}" ${c.current ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
    LOGIN_CO = sel.value; $('#cof').hidden = false;
    sel.onchange = () => { LOGIN_CO = sel.value; };
  }).catch(() => {});
  $('#forgot').onclick = e => { e.preventDefault(); forgotDialog(); };
  $('#newacc').onclick = () => newAccessDialog();
  setTimeout(() => showInstall(), 1200);
  $('#lf').onsubmit = async e => {
    e.preventDefault();
    try {
      const r = await api('POST', '/api/login', { username: $('#u').value, password: $('#p').value, code: $('#c').value || undefined });
      if (r.needCode) { $('#cf').hidden = false; $('#c').focus(); $('#le').textContent = t('Enter the code from your authenticator app'); return; }
      LAST_PW = $('#p').value;
      location.hash = '#/'; boot();
    } catch (err) { $('#le').textContent = err.message; }
  };
}

function viewSetup(app, allowed, needsCode) {
  if (!allowed) {
    app.innerHTML = `<div class="login"><div class="card"><div class="row" style="justify-content:flex-end">${langButton()}</div><img src="/brand/ee-logo.png" alt=""><h2>${t('App not set up')}</h2>
      <p>${t('The first owner account must be created on the computer where the app runs (http://localhost).')}</p></div></div>`;
    bindLang(app);
    return;
  }
  app.innerHTML = `<div class="login"><form class="card" id="sf"><div class="row" style="justify-content:flex-end">${langButton()}</div><img src="/brand/ee-logo.png" alt="">
    <h2>${t('First time: create owner')}</h2><p class="muted small">${t('This will be the first account with full control. Afterwards you can create accounts for Jack, workers and clients.')}</p>
    <div class="error" id="se"></div>
    ${needsCode ? `<div class="field"><label>${t('Setup code')}</label><input id="sc" autocapitalize="none" autocomplete="off" required></div>` : ''}
    <div class="field"><label>${t('Name')}</label><input id="sn" required></div>
    <div class="field"><label>${t('Username (to sign in)')}</label><input id="su" autocapitalize="none" required></div>
    <div class="field"><label>${t('Password (10+ characters)')}</label><input id="sp" type="password" autocomplete="new-password" required></div>
    <button class="primary">${t('Create and sign in')}</button></form></div>`;
  bindLang(app);
  $('#sf').onsubmit = async e => {
    e.preventDefault();
    try {
      await api('POST', '/api/setup', { name: $('#sn').value, username: $('#su').value, password: $('#sp').value, setupCode: needsCode ? $('#sc').value : undefined });
      await api('POST', '/api/me/lang', { lang: LANG }).catch(() => {});
      boot();
    } catch (err) { $('#se').textContent = err.message; }
  };
}

// Tarjeta de obra (lista en el teléfono).
function jobCards(list) {
  return `<div class="jcards mobile-only">${list.map(j => `<a class="jcard" href="#/obra/${j.id}">
    <div class="row between"><b>${esc(j.client_name)}</b>${j.status ? `<span class="badge b-${j.status}">${statusLabel(j.status)}</span>` : ''}</div>
    <div class="small muted">${[esc(typeLabel(j.project_type)), esc(j.address || '')].filter(Boolean).join(' · ')}</div>
    <div class="row" style="margin:.45rem 0"><div class="bar" style="flex:1"><span style="width:${j.progress.pct}%"></span></div><span class="small">${j.progress.pct}%</span></div>
    <div class="jnums"><div><span>${t('Contract')}</span><b>${fmt0(j.money.contract)}</b></div><div><span>${t('Profit to date')}</span>${j.money.noCosts ? `<b class="muted small">${t('no costs entered')}</b>` : `<b class="${j.money.profit < 0 ? 'neg' : ''}">${fmt0(j.money.profit)}</b>`}</div>
      <div><span>${t('Balance due')}</span><b>${fmt0(j.money.balanceDue)}</b></div></div></a>`).join('')}</div>`;
}

// ================= DUEÑO: inicio =================
async function viewDashboard(app) {
  const d = await api('GET', '/api/dashboard');
  const maxCat = Math.max(1, ...d.byCategory.map(c => c.total));
  app.innerHTML = `<div class="row between"><h1>${t('Start')}</h1><button class="primary desktop-only" id="scanbtn">📷 ${t('Scan receipts')}</button></div>
  <div class="grid kpis">
    <div class="kpi"><div class="label">${t('Owed by clients')}</div><div class="value">${fmt0(d.totals.balanceDue)}</div></div>
    <div class="kpi"><div class="label">${t('Owed to subs')}</div><div class="value">${fmt0(d.totals.subsOwed)}</div></div>
    <div class="kpi"><div class="label">${t('Profit to date (active jobs)')}</div><div class="value">${fmt0(d.totals.profit)}</div></div>
    <div class="kpi"><div class="label">${t('Rework {y}', { y: d.year })}</div><div class="value">${fmt0(d.reworkYear)}</div></div>
  </div>
  <div class="card"><div class="row between"><h2>${t('Active jobs')}</h2><a class="btn" href="#/obras">${t('See all')}</a></div>
    ${d.active.length ? `${jobCards(d.active)}<div class="table-wrap desktop-only"><table><thead><tr><th>${t('Client')}</th><th>${t('Progress')}</th><th class="num">${t('Contract')}</th><th class="num">${t('Spent')}</th><th class="num">${t('Profit to date')}</th><th class="num">${t('Balance due')}</th></tr></thead><tbody>
    ${d.active.map(j => `<tr class="click" data-go="#/obra/${j.id}"><td><b>${esc(j.client_name)}</b><div class="small muted">${esc(typeLabel(j.project_type))}${j.end_date ? ' · ' + t('ends {d}', { d: fdate(j.end_date) }) : ''}</div></td>
      <td><div class="bar"><span style="width:${j.progress.pct}%"></span></div><div class="small muted">${t('{a}/{b} tasks', { a: j.progress.done, b: j.progress.total })}</div></td>
      <td class="num">${fmt0(j.money.contract)}</td><td class="num">${fmt0(j.money.spent)}</td>
      <td class="num ${j.money.profit < 0 ? 'neg' : ''}">${j.money.noCosts ? `<span class="muted">—</span><div class="small muted">${t('no costs entered')}</div>` : `${fmt0(j.money.profit)}${j.money.marginPct != null ? `<div class="small muted">${j.money.marginPct}%</div>` : ''}`}</td>
      <td class="num">${fmt0(j.money.balanceDue)}</td></tr>`).join('')}</tbody></table></div>` : `<p class="empty">${t('No active jobs. Set a job to “In progress” to see it here.')}</p>`}
  </div>
  <div class="grid two">
    <div class="card"><h2>${t('Tasks this week')}</h2>
      ${d.tasksSoon.length ? `<table><tbody>${d.tasksSoon.map(x => `<tr class="click" data-go="#/obra/${x.job_id}"><td>${esc(taskTitle(x.title))}<div class="small muted">${esc(x.client_name)}${x.assignee_name ? ' · ' + esc(x.assignee_name) : ''}</div></td>
        <td class="nowrap right">${x.overdue ? `<span class="badge b-late">${t('Late')}</span><br>` : ''}<span class="small">${fdate(x.planned_date)}</span></td></tr>`).join('')}</tbody></table>`
      : `<p class="empty">${t('No tasks scheduled for the next 7 days.')}</p>`}</div>
    <div class="card"><h2>${t('Lead follow-up')}</h2>
      ${d.followUps.length ? `<table><tbody>${d.followUps.map(f => `<tr class="click" data-go="#/obra/${f.id}"><td><b>${esc(f.client_name)}</b> <span class="badge b-${f.status}">${statusLabel(f.status)}</span>
        <div class="small muted">${esc(f.client_phone)}${f.quoted_cents ? ' · ' + fmt0(f.quoted_cents) : ''}</div></td>
        <td class="nowrap right small">${f.follow_up_date ? `${f.due ? `<span class="badge b-late">${t('Call#llamar')}</span><br>` : ''}${fdate(f.follow_up_date)}` : `<span class="muted">${t('no date')}</span>`}</td></tr>`).join('')}</tbody></table>`
      : `<p class="empty">${t('No open leads or estimates.')}</p>`}</div>
  </div>
  <div class="grid two">
    <div class="card"><h2>${t('Pending change orders')}</h2>
      ${d.pendingCO.length ? `<table><tbody>${d.pendingCO.map(c => `<tr class="click" data-go="#/obra/${c.job_id}/cambios"><td>${esc(c.description)}<div class="small muted">${esc(c.client_name)}</div></td><td class="num">${fmt(c.price_cents)}</td></tr>`).join('')}</tbody></table>`
      : `<p class="empty">${t('Nothing waiting for approval.')}</p>`}</div>
    <div class="card"><h2>${t('{y} expenses by category', { y: d.year })}</h2>
      ${d.byCategory.length ? CAT.categories.map(c => { const r = d.byCategory.find(x => x.category === c.key); if (!r) return ''; return `<div class="catbar"><span>${esc(L(c))}</span><div class="bar"><span style="width:${Math.round(r.total / maxCat * 100)}%"></span></div><span class="num right">${fmt0(r.total)}</span></div>`; }).join('')
      : `<p class="empty">${t('No expenses yet this year.')}</p>`}</div>
  </div>`;
  $$('[data-go]', app).forEach(r => { r.onclick = () => { location.hash = r.dataset.go; }; });
  $('#scanbtn').onclick = () => scanFlow(null, () => viewDashboard(app));
  const nb = document.createElement('div'); app.insertBefore(nb, app.children[1]);
  const db2 = document.createElement('div'); app.insertBefore(db2, app.children[2]);
  const sc = document.createElement('div'); app.insertBefore(sc, app.children[3]);
  const cs = document.createElement('div'); app.insertBefore(cs, app.children[1]);
  const crq = document.createElement('div'); app.insertBefore(crq, app.children[1]);
  const arq = document.createElement('div'); app.insertBefore(arq, app.children[1]);
  await accessRequestsCard(arq, () => viewDashboard(app)).catch(e => console.error(e));
  await changeRequestsCard(crq, () => viewDashboard(app)).catch(e => console.error(e));
  if (ME.role === 'owner') { const spd = document.createElement('div'); app.insertBefore(spd, crq.nextSibling); await subDueCard(spd).catch(e => console.error(e)); }
  const pma = document.createElement('div'); app.insertBefore(pma, app.children[2]);
  await pmActivityCard(pma).catch(e => console.error(e));
  const sal = document.createElement('div'); app.insertBefore(sal, app.children[1]);
  await salesHomeCard(sal).catch(e => console.error(e));
  const mal = document.createElement('div'); app.insertBefore(mal, app.children[1]);
  await marginAlertsCard(mal).catch(e => console.error(e));
  await ownerProCards(app, () => viewDashboard(app)).catch(e => console.error(e));
  await billingDueCard(app).catch(e => console.error(e));
  await papersAlertCard(app).catch(e => console.error(e));
  const mp = document.createElement('div'); app.insertBefore(mp, app.children[1]);
  await myPendingCard(mp, () => viewDashboard(app)).catch(e => console.error(e));
  await Promise.all([casesCard(cs, { title: '⚠️ ' + t('Open cases'), onlyOpen: true, showJob: true, after: () => viewDashboard(app) }), ownerNoticesCard(nb, () => viewDashboard(app)), ownerDocsCard(db2, () => viewDashboard(app)), ownerScansCard(sc, () => viewDashboard(app))]);
}

// ================= DUEÑO: obras =================
function jobFormFields(j = {}, pms = []) {
  return [
    ...(ME.role === 'owner' && pms.length ? [{ name: 'pm_id', label: t('Project manager in charge'), type: 'select', value: j.pm_id ?? '', hint: t('Can be a project manager or one of the owners. Gets the job\'s alerts and cases.'), options: [['', t('— None (owners run it) —')], ...pms.map(p => [p.id, p.role === 'owner' ? `${p.name} (${t('owner')})` : p.name])] }] : []),
    { name: 'client_name', label: t('Client'), required: true, value: j.client_name },
    { name: 'client_phone', label: t('Phone'), type: 'tel', value: j.client_phone },
    { name: 'client_email', label: t('Email'), type: 'email', value: j.client_email },
    { name: 'address', label: t('Job address'), value: j.address },
    { name: 'project_type', label: t('Project type'), type: 'select', value: j.project_type || 'patio_cover', options: CAT.projectTypes.map(x => [x.key, L(x)]) },
    { name: 'status', label: t('Status'), type: 'select', value: j.status || 'prospecto', options: CAT.jobStatus.map(s => [s.key, L(s)]) },
    { name: 'quoted_cents', label: t('Price quoted to client ($)'), type: 'money', value: centsToInput(j.quoted_cents) },
    { name: 'lead_source', label: t('How they found us'), value: j.lead_source, hint: t('Google, referral, neighbor…') },
    { name: 'start_date', label: t('Start date'), type: 'date', value: j.start_date },
    { name: 'end_date', label: t('Estimated end date'), type: 'date', value: j.end_date },
    { name: 'follow_up_date', label: t('Next follow-up'), type: 'date', value: j.follow_up_date, hint: t('For leads and estimates') },
    ...(j.id ? [{ name: 'completed_date', label: t('Completion date'), type: 'date', value: j.completed_date, hint: t('The 1-year warranty starts from this date') }] : []),
    { name: 'description', label: t('Scope of work'), type: 'textarea', value: j.description },
    { name: 'notes', label: t('Internal notes (owners only)'), type: 'textarea', value: j.notes },
  ];
}
async function newJob() {
  let id, made;
  const [pms, T] = await Promise.all([ME.role === 'owner' ? api('GET', '/api/users').then(us => us.filter(u => ['pm', 'owner'].includes(u.role) && u.active)).catch(() => []) : [], loadTemplates().catch(() => ({ saved: [], suggested: [] }))]);
  const fields = jobFormFields({}, pms);
  const o = templateOptions(T, 'patio_cover');
  fields.splice(fields.findIndex(f => f.name === 'project_type') + 1, 0, { name: 'template', label: t('Job tasks'), type: 'select', value: o.value, options: o.options,
    hint: t('Pick a template, or leave it blank to add tasks or import the SCHEDULE later.') });
  if (ME.role === 'owner') fields.push(
    { name: 'planos', label: t('📐 Plans (PDF or photos)'), type: 'docs', hint: t('The job\'s subs will see them, with no prices. You can upload them later in the Plans tab.') },
    { name: 'estimado', label: t('🧾 Estimate (PDF or photo)'), type: 'doc', hint: t('When the client approves it, it becomes an invoice.') },
    { name: 'est_number', label: t('Estimate number') }, { name: 'est_amount', label: t('Estimate amount ($)'), type: 'money' });
  const ok = await formDialog({ title: t('New job'), fields, submit: t('Create job'),
    // Al cambiar el tipo de obra, cambian las plantillas que se ofrecen (y la ★ sale escogida).
    onOpen: dlg => { const ty = $('[name=project_type]', dlg), tp = $('[name=template]', dlg);
      ty.onchange = () => { const x = templateOptions(T, ty.value); tp.innerHTML = x.options.map(([v, l]) => `<option value="${esc(v)}" ${v === x.value ? 'selected' : ''}>${esc(l)}</option>`).join(''); }; },
    onSubmit: async ({ planos, estimado, est_number, est_amount, ...v }) => {
      if (estimado && !(est_amount > 0)) throw new Error(t('Enter the estimate amount'));
      if (!id) { made = await api('POST', '/api/jobs', v); id = made.id; }
      // Planos y estimado de la obra (si falla uno, la obra ya quedó y se sube después en Planos).
      try {
        for (const p of planos || []) await api('POST', `/api/jobs/${id}/docs`, { kind: 'plano', title: p.name, file: p.data });
        if (estimado) await api('POST', `/api/jobs/${id}/docs`, { kind: 'estimado', file: estimado, number: est_number, amount_cents: est_amount, title: est_number ? t('Estimate') + ' ' + est_number : t('Estimate') });
      } catch (e) { setTimeout(() => toast(t('The job was created, but a file did not upload: {x}. Upload it in the Plans tab.', { x: e.message }), true), 600); }
    } });
  if (ok) { toast(made.tasks ? t('Job created with {n} tasks', { n: made.tasks }) : t('Job created. Add tasks or import the SCHEDULE')); location.hash = `#/obra/${id}`; }
}

async function viewJobs(app) {
  const jobs = await api('GET', '/api/jobs');
  const filter = viewJobs.filter || 'abiertas';
  const shown = jobs.filter(j => filter === 'todas' || (filter === 'abiertas' ? !['terminado', 'cancelado'].includes(j.status) : j.status === filter));
  app.innerHTML = `<div class="row between"><h1>${t('Jobs')}</h1><div class="row">${ME.role === 'owner' ? `<a class="btn" href="#/plantillas">📋 ${t('Templates')}</a>` : ''}${ME.role === 'owner' && MOD('importar') ? `<button id="imx">📥 ${t('Import from Excel')}</button>` : ''}<button class="primary" id="nj">${t('+ New job')}</button></div></div>
    <div class="row" style="margin-bottom:1rem"><select id="flt" style="width:auto">${[['abiertas', t('Open#abiertas')], ...CAT.jobStatus.map(s => [s.key, L(s)]), ['todas', t('All')]]
      .map(([k, l]) => `<option value="${k}" ${k === filter ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select><span class="muted small">${t('{n} job(s)', { n: shown.length })}</span></div>
    <div class="card">${shown.length ? `${jobCards(shown)}<div class="table-wrap desktop-only"><table><thead><tr><th>${t('Client')}</th><th>${t('Status')}</th><th>${t('Progress')}</th><th class="num">${t('Contract')}</th><th class="num">${t('Profit to date')}</th><th class="num">${t('Balance due')}</th></tr></thead><tbody>
      ${shown.map(j => `<tr class="click" data-go="#/obra/${j.id}"><td><b>${esc(j.client_name)}</b><div class="small muted">${esc(typeLabel(j.project_type))}${j.address ? ' · ' + esc(j.address) : ''}</div></td>
        <td><span class="badge b-${j.status}">${statusLabel(j.status)}</span></td>
        <td><div class="bar"><span style="width:${j.progress.pct}%"></span></div><div class="small muted">${j.progress.pct}%</div></td>
        <td class="num">${fmt0(j.money.contract)}</td><td class="num ${j.money.profit < 0 ? 'neg' : ''}">${j.money.noCosts && j.money.contract ? `<span class="muted small">${t('no costs entered')}</span>` : fmt0(j.money.profit)}</td><td class="num">${fmt0(j.money.balanceDue)}</td></tr>`).join('')}
      </tbody></table></div>` : `<p class="empty">${t('No jobs in this list.')}</p>`}</div>`;
  if ($('#imx')) $('#imx').onclick = () => importDialog(() => viewJobs(app));
  $('#nj').onclick = newJob;
  $('#flt').onchange = e => { viewJobs.filter = e.target.value; viewJobs(app); };
  $$('[data-go]', app).forEach(r => { r.onclick = () => { location.hash = r.dataset.go; }; });
}

const TABS = () => [['tareas', t('Tasks')], ['planos', t('Plans')], ['documentos', t('Contract and warranties')], ...(ME.role === 'owner' ? [['propuesta', t('Proposal and billing')]] : []), ['partidas', t('Line items#partidas')], ['materiales', t('Materials')], ['gastos', t('Expenses')], ['subs', t('Subcontractors')], ['cambios', t('Change orders')], ['pagos', t('Client payments#pagos-del-cliente')], ['diario', t('Daily report#reporte-diario')], ['historial', t('Daily log')], ['fotos', t('Photos')], ['permisos', t('Permits')], ['casos', t('Cases')], ['datos', t('Details & access')]];

// ===== Resumen de la obra para ver e imprimir (dentro de la app, con Volver e Imprimir) =====
async function viewJobSummary(app, id) {
  const d = await api('GET', `/api/jobs/${id}`);
  const j = d.job, m = d.money, isOwner = ME.role === 'owner';
  const mode = isOwner ? (viewJobSummary.mode || 'cliente') : 'cliente';
  const today = new Date().toLocaleDateString(LANG === 'en' ? 'en-US' : 'es-MX', { year: 'numeric', month: 'long', day: 'numeric' });
  const coOk = (d.changes || []).filter(c => c.status === 'aprobado');
  const coPend = (d.changes || []).filter(c => c.status === 'pendiente');
  const base = m.contract - (m.changeOrdersPrice || 0);
  const pays = [...(d.payments || [])].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const tasks = d.tasks || [];
  const ST = { pendiente: t('Not started'), en_progreso: t('In progress'), hecho: t('Done#hecho') };
  const groups = EXP_GROUPS().filter(g => g[0] !== 'todo').map(([k, l]) => [l, (d.expenses || []).filter(e => inGroup(e, k)).reduce((a, e) => a + e.amount_cents, 0)]);
  const row = (a, b, cls = '') => `<tr class="${cls}"><td>${a}</td><td class="num">${b}</td></tr>`;
  app.innerHTML = `<div class="no-print sum-bar">
      <a class="btn" href="#/obra/${id}/tareas">← ${t('Back to the job')}</a>
      ${isOwner ? `<div class="seg" role="group"><button type="button" data-mode="cliente" class="${mode === 'cliente' ? 'on' : ''}">${t('For the client')}</button><button type="button" data-mode="interno" class="${mode === 'interno' ? 'on' : ''}">${t('Internal (with costs)')}</button></div>` : ''}
      <span style="flex:1"></span>
      <button type="button" class="btn" id="pdfbtn">📄 PDF</button>
      <button type="button" class="primary" id="printbtn">🖨 ${t('Print')}</button></div>
    ${mode === 'interno' ? `<p class="no-print small neg">🔒 ${t('Internal version: includes costs and profit. Don\'t send it to the client.')}</p>` : ''}
    <article class="print-doc">
      <header class="pd-head"><div>${COMPANY.logo ? `<img src="/brand/ee-logo.png" alt="" class="pd-logo">` : ''}<b class="pd-co">${esc(COMPANY.name)}</b><div class="small muted">${esc(COMPANY.city || '')}</div></div>
        <div class="pd-title"><h1>${mode === 'interno' ? t('Internal job summary') : t('Contract summary')}</h1><div class="small">${esc(today)} · ${jobCode(j.id)}</div></div></header>
      <section class="pd-grid">
        <div><span>${t('Client')}</span><b>${esc(j.client_name)}</b></div>
        <div><span>${t('Address')}</span><b>${esc(j.address || '—')}</b></div>
        <div><span>${t('Project type')}</span><b>${esc(typeLabel(j.project_type))}</b></div>
        <div><span>${t('Status')}</span><b>${statusLabel(j.status)}</b></div>
        <div><span>${t('Start')}</span><b>${j.start_date ? fdate(j.start_date) : '—'}</b></div>
        <div><span>${t('Estimated finish')}</span><b>${j.end_date ? fdate(j.end_date) : '—'}</b></div>
        ${j.warranty_until ? `<div><span>${t('Warranty until')}</span><b>${fdate(j.warranty_until)}</b></div>` : ''}
        <div><span>${t('Progress')}</span><b>${d.progress.pct}% · ${t('{a} of {b} tasks', { a: d.progress.done, b: d.progress.total })}</b></div>
      </section>
      ${j.description ? `<h2>${t('Work to be done')}</h2><p style="white-space:pre-wrap">${esc(j.description)}</p>` : ''}
      <h2>${t('Contract and payments')}</h2>
      <table class="pd-table"><tbody>
        ${row(t('Original price'), fmt(base))}
        ${coOk.map(c => row(`${t('Change order')} · ${fdate(c.date)} · ${esc(c.description)}`, fmt(c.price_cents))).join('')}
        ${row(`<b>${t('Contract total')}</b>`, `<b>${fmt(m.contract)}</b>`, 'pd-total')}
        ${pays.map(p => row(`${t('Payment')} · ${fdate(p.date)}${p.method ? ' · ' + esc(payLabel(p.method)) : ''}`, '−' + fmt(p.amount_cents))).join('')}
        ${row(`<b>${t('Paid')}</b>`, `<b>${fmt(m.paid)}</b>`)}
        ${row(`<b>${t('Balance due#saldo-pendiente')}</b>`, `<b>${fmt(m.balanceDue)}</b>`, 'pd-total')}
      </tbody></table>
      ${coPend.length ? `<p class="small">${t('Change orders to approve')}: ${coPend.map(c => `${c.code ? esc(c.code) + ' ' : ''}${esc(c.description)} (${fmt(c.price_cents)})`).join(' · ')}</p>` : ''}
      ${mode === 'interno' ? `<h2>${t('Costs and profit')}</h2>
        <table class="pd-table"><tbody>
          ${groups.map(([l, v]) => row(esc(l), fmt(v))).join('')}
          ${row(`<b>${t('Spent')}</b>`, `<b>${fmt(m.spent)}</b>`, 'pd-total')}
          ${m.committed ? row(t('Still owed to subs'), fmt(m.committed)) : ''}
          ${row(`<b>${t('Profit to date')}</b>`, m.noCosts ? t('no costs entered yet') : `<b class="${m.profit < 0 ? 'neg' : ''}">${fmt(m.profit)}${m.marginPct != null ? ' · ' + m.marginPct + '%' : ''}</b>`)}
          ${m.projectedMarginPct != null ? row(t('Projected margin'), `${m.projectedMarginPct}%`) : ''}
          ${m.rework ? row(t('Rework'), fmt(m.rework)) : ''}
        </tbody></table>
        ${(d.subs || []).length ? `<h2>${t('Subcontractors')}</h2><table class="pd-table"><thead><tr><th>${t('Sub')}</th><th class="num">${t('Agreed')}</th><th class="num">${t('Paid')}</th><th class="num">${t('Owes')}</th></tr></thead><tbody>
          ${d.subs.map(x => `<tr><td>${esc(x.name)}${x.trade ? ` <span class="small muted">· ${esc(x.trade)}</span>` : ''}</td><td class="num">${fmt(x.agreed_cents)}</td><td class="num">${fmt(x.paid_cents)}</td><td class="num">${fmt(Math.max(0, x.agreed_cents - x.paid_cents))}</td></tr>`).join('')}</tbody></table>` : ''}` : ''}
      ${tasks.length ? `<h2>${t('Job progress')}</h2><table class="pd-table pd-tasks"><tbody>
        ${tasks.map(x => `<tr><td>${x.status === 'hecho' ? '✓' : x.status === 'en_progreso' ? '◐' : '○'} ${esc(taskTitle(x.title))}</td><td class="small">${ST[x.status] || ''}</td><td class="num small">${x.status === 'hecho' ? fdate(x.done_date) : x.planned_date ? fdate(x.planned_date) : ''}</td></tr>`).join('')}</tbody></table>` : ''}
      <footer class="pd-foot small muted">${esc(COMPANY.name)} · ${jobCode(j.id)} · ${esc(today)}</footer>
    </article>`;
  $('#printbtn', app).onclick = () => window.print();
  $('#pdfbtn', app).onclick = () => openDoc(`/api/jobs/${id}/pdf?lang=${LANG}`, `${jobCode(j.id)}.pdf`);
  $$('[data-mode]', app).forEach(b => { b.onclick = () => { viewJobSummary.mode = b.dataset.mode; viewJobSummary(app, id); }; });
}

// Abrir un documento (PDF, foto) sin perderse: en la app instalada no hay botón de regresar en una ventana aparte,
// así que se ofrece compartir / imprimir / guardar desde la propia app.
async function openDoc(url, name) {
  if (!isStandalone()) { window.open(url, '_blank', 'noopener'); return; }
  const d = document.createElement('dialog'); d.className = 'docdlg';
  d.innerHTML = `<h2>📄 ${t('Document')}</h2><p class="small muted" data-st>${t('Preparing…')}</p>
    <div class="row wrap"><button type="button" class="primary" data-share disabled>🖨 ${t('Print or share')}</button><a class="btn" data-dl hidden>⬇ ${t('Save')}</a><button type="button" data-x>${t('Close')}</button></div>`;
  document.body.appendChild(d); d.showModal();
  const close = () => { d.close(); d.remove(); };
  $('[data-x]', d).onclick = close; d.addEventListener('cancel', e => { e.preventDefault(); close(); });
  try {
    const r = await fetch(url, { credentials: 'same-origin' });
    if (!r.ok) throw new Error(t('The document could not be opened'));
    const blob = await r.blob();
    const fname = name || (blob.type.includes('pdf') ? 'documento.pdf' : blob.type.includes('png') ? 'imagen.png' : blob.type.includes('jpeg') ? 'imagen.jpg' : 'archivo');
    const file = new File([blob], fname, { type: blob.type });
    const href = URL.createObjectURL(blob);
    const dl = $('[data-dl]', d); dl.href = href; dl.download = fname; dl.hidden = false;
    const sb = $('[data-share]', d);
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      sb.disabled = false; sb.onclick = () => navigator.share({ files: [file], title: fname }).catch(() => {});
      $('[data-st]', d).textContent = t('Ready. “Print or share” opens the phone\'s menu (Print, WhatsApp, email, Files).');
    } else { sb.remove(); $('[data-st]', d).textContent = t('Ready. Tap Save to download and open it.'); }
  } catch (e) { $('[data-st]', d).textContent = e.message; }
}
// En la app instalada, los enlaces a documentos de la app (PDF, fotos, archivos) se abren con openDoc.
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[target="_blank"]'); if (!a || !isStandalone()) return;
  const u = new URL(a.href, location.href);
  if (u.origin !== location.origin || !/^\/(api|files)\//.test(u.pathname)) return;
  e.preventDefault(); openDoc(u.pathname + u.search);
});

async function viewJob(app, id, tab) {
  const [d, users] = await Promise.all([api('GET', `/api/jobs/${id}`), api('GET', '/api/users')]);
  const j = d.job, m = d.money;
  const workers = users.filter(u => u.role === 'worker' && u.active);
  // Quién puede hacer una tarea: dueños y PM (planos, permisos…) y subs/trabajadores. v2.35.2
  const assignable = [
    ...users.filter(u => u.active && !u.is_agent && u.role === 'owner').map(u => ({ ...u, tag: t('owner') })),
    ...users.filter(u => u.active && !u.is_agent && u.role === 'pm' && (u.pm_all || j.pm_id === u.id)).map(u => ({ ...u, tag: 'PM' })),
    ...workers.map(u => ({ ...u, tag: u.trade || '' })),
  ];
  const reload = () => viewJob(app, id, tab);
  app.innerHTML = `<a href="#/obras" class="small">← ${t('Jobs')}</a>
  <div class="row between" style="margin-top:.3rem"><div><h1 style="margin:0">${esc(j.client_name)}</h1>
    <div class="muted">${esc(typeLabel(j.project_type))}${j.address ? ' · ' + esc(j.address) : ''} · <span class="code" title="${t('Say it at checkout (Job name / PO) so the receipt files itself to this job')}">${jobCode(j.id)}</span></div></div>
    <div class="row"><span class="badge b-${j.status}">${statusLabel(j.status)}</span>${j.signed_at ? `<span class="badge b-hecho">✍️ ${t('Signed')}</span>` : ''}<button id="edit">${t('Edit job')}</button>
      <a class="btn" href="#/obra/${id}/resumen" title="${t('Estimate or contract summary for the client, with change orders and payments')}">🖨 ${t('Summary / print')}</a></div></div>
  <div class="card" style="margin-top:1rem"><div class="money-strip">
    <div><span>${t('Contract')}</span><b>${fmt(m.contract)}</b>${m.changeOrdersPrice ? `<span class="small">${t('incl. {x} in changes', { x: fmt0(m.changeOrdersPrice) })}</span>` : ''}</div>
    <div><span>${t('Spent')}</span><b>${fmt(m.spent)}</b></div>
    <div><span>${t('Profit to date')}</span>${m.noCosts ? `<b class="muted">—</b><span class="small">${t('no costs entered yet')}</span>` : `<b class="${m.profit < 0 ? 'neg' : 'pos'}">${fmt(m.profit)}</b>${m.marginPct != null ? `<span class="small">${t('{x}% margin', { x: m.marginPct })}</span>` : ''}`}</div>
    <div><span>${t('Collected')}</span><b>${fmt(m.paid)}</b></div>
    <div><span>${t('Balance due')}</span><b>${fmt(m.balanceDue)}</b></div>
    <div><span>${t('Rework')}</span><b class="${m.rework ? 'neg' : ''}">${fmt(m.rework)}</b></div>
    ${m.committed ? `<div><span>${t('Still owed to subs')}</span><b>${fmt(m.committed)}</b></div>` : ''}
    ${m.projectedMarginPct != null ? `<div class="${m.projectedMarginPct < (FIN_ALERT || 35) ? 'lowm' : ''}"><span>${t('Projected margin')}</span><b class="${m.projectedProfit < 0 ? 'neg' : ''}">${m.projectedMarginPct}%</b><span class="small">${fmt0(m.projectedProfit)}${m.projectedMarginPct < (FIN_ALERT || 35) ? ' · ⚠️ ' + t('low') : ''}</span></div>` : ''}
  </div>
  <div id="splitbox"></div>
  <div class="row" style="margin-top:.75rem"><div class="bar big" style="flex:1"><span style="width:${d.progress.pct}%"></span></div><b>${d.progress.pct}%</b><span class="muted small">${t('{a} of {b} tasks', { a: d.progress.done, b: d.progress.total })}</span></div></div>
  <nav class="tabs">${TABS().map(([k, l]) => `<a href="#/obra/${id}/${k}" class="${k === tab ? 'on' : ''}">${esc(l)}</a>`).join('')}</nav>
  <div id="tab"></div>`;
  $('#edit').onclick = async () => {
    let r;
    if (await formDialog({ title: t('Edit job'), fields: jobFormFields(j, users.filter(u => ['pm', 'owner'].includes(u.role) && u.active)), onSubmit: async v => { r = await api('PUT', `/api/jobs/${id}`, { ...v, _expect: { quoted_cents: j.quoted_cents, status: j.status } }); } })) { toast(t('Saved')); reload(); shareIfClient(r); }
  };
  const box = $('#tab');
  const tabs = { tareas: async (box, d, o) => { await tabTasks(box, d, o); await roughinCard(box, o.id, o.reload).catch(e => console.error(e)); if (ME.role === 'owner' && ['activo', 'terminado'].includes(d.job.status)) await closeoutCard(box, o.id); }, gastos: tabExpenses, subs: async (box, d, o) => { await tabSubs(box, d, o); if (ME.role === 'owner') await jobLaborCard(box, o.id); }, cambios: tabChanges, pagos: tabPayments, fotos: tabPhotos, casos: tabCases, datos: tabData, presupuesto: tabBudget, permisos: tabPermits, planos: tabPlans, documentos: tabDocuments, diario: tabDaily, historial: tabHistory, materiales: async (box, d, o) => { await tabMaterials(box, d, o); if (BOSS()) await selectionsCard(box, o.id, d).catch(e => console.error(e)); await jobToolsCard(box, o.id).catch(e => console.error(e)); }, propuesta: tabProposal, partidas: async (box, d, o) => { await tabLines(box, d, o); if (ME.role === 'owner') { const p = document.createElement('p'); p.className = 'small muted'; p.innerHTML = `${t('Prefer to see it by expense category?')} <a href="#/obra/${o.id}/presupuesto">${t('Budget by category')}</a>`; box.appendChild(p); } } };
  if (ME.role === 'owner') splitStrip($('#splitbox'), id).catch(() => {});
  await (tabs[tab] || tabTasks)(box, d, { id, workers, users, assignable, reload });
  if (!tabs[tab] || tab === 'tareas') await planCard(box, d, { id, workers, reload });
  if (tab === 'datos' && ME.role === 'owner') await closeoutCards(box, d, id).catch(e => console.error(e));
  if (j.lead_new) api('POST', `/api/jobs/${id}/lead-seen`).catch(() => {});
  if (tab === 'pagos') await ownerStatementCard(box, j);
  if (tab === 'cambios' || tab === 'pagos') { const sc = document.createElement('div'); box.appendChild(sc); await ownerSigningCard(sc, id); }
  if (tab === 'datos') { const lc = document.createElement('div'); box.appendChild(lc); ownerLocationCard(lc, j);
    if (ME.role === 'owner') { const hc = document.createElement('div'); hc.className = 'card'; hc.innerHTML = `<a href="#/historial/${id}">📜 ${t('Change history for this job')}</a>`; box.appendChild(hc); } }
  if (tab === 'subs') {
    const docs = await api('GET', `/api/docs?job=${id}`);
    const c = document.createElement('div'); c.className = 'card';
    c.innerHTML = `<h2>${t('Sub estimates & invoices')}</h2>
      <p class="small muted">${t('Subs send them from their app. Accepted estimate = added to the agreed amount. Approved invoice = job expense (profit recalculates automatically). Tap one to review, correct or mark it paid.')}</p>
      ${docRows(docs)}`;
    box.prepend(c);
    bindDocRows(c, docs, reload);
  }
}

function taskPhotos(d, taskId) {
  const ph = d.photos.filter(p => p.task_id === taskId);
  return ph.length ? `<div class="photos" style="grid-template-columns:repeat(auto-fill,minmax(70px,1fr));margin-top:.4rem">${ph.map(p => `<img src="/files/${p.id}" data-view="${p.id}" alt="">`).join('')}</div>` : '';
}
function bindPhotoViews(root) { $$('[data-view]', root).forEach(i => { i.onclick = () => viewPhoto(i.dataset.view); }); }

function tabTasks(box, d, { id, workers, assignable, reload }) {
  const wopts = [['', t('— unassigned —')], ...(assignable || workers).map(w => [w.id, w.name + (w.tag || w.trade ? ` (${w.tag || w.trade})` : '')])];
  const ST = TASK_STATUS();
  box.innerHTML = `<div class="card"><div class="row between"><h2>${t('Tasks')}</h2><button class="primary" id="at">${t('+ Task')}</button></div>
    ${d.tasks.length ? d.tasks.map((x, i) => `<div class="task ${x.status} ${x.sel_late ? 'sel-late' : ''}" data-id="${x.id}"><div class="n">${x.status === 'hecho' ? '✓' : i + 1}</div>
      <div><div class="title">${esc(taskTitle(x.title))}${x.trade ? ` <span class="tr-chip">${esc(tradeLabel(x.trade))}</span>` : ''}${x.sel_wait ? ` <a class="sel-wait ${x.sel_late ? 'late' : ''}" href="#/obra/${id}/materiales" title="${esc(t('Waiting for the client to approve'))}">🎨 ${x.sel_late ? t('On hold: the client still has to choose') : t('Waiting on selection')}: ${esc(x.sel_wait.join(', '))}</a>` : ''}</div>
        <div class="meta">${[x.assignee_name && '👷 ' + esc(x.assignee_name), x.planned_date && t('Scheduled {d}', { d: dateRange(x) }), x.done_date && t('Done {d}', { d: fdate(x.done_date) })].filter(Boolean).join(' · ')}</div>
        ${x.notes ? `<div class="meta">📝 ${esc(ut(x.notes))}</div>` : ''}${taskPhotos(d, x.id)}</div>
      <div class="actions"><select data-st aria-label="${t('Status')}">${Object.entries(ST).map(([k, l]) => `<option value="${k}" ${k === x.status ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <button class="sm" data-ed title="${t('Edit')}">✎</button><button class="sm" data-ph title="${t('Add photo')}">📷</button>
        <button class="sm" data-rs title="${t('Reschedule / report delay')}">📅</button><button class="sm" data-hist title="${t('Who changed it')}">🕘</button>
        ${x.status === 'hecho' ? '' : `<button class="sm" data-up title="${t('Upload')}">↑</button><button class="sm" data-dn title="${t('Move down')}">↓</button>`}<button class="sm danger" data-del title="${t('Delete')}">✕</button></div></div>`).join('')
    : `<p class="empty">${t('No tasks. Add the first one.')}</p>`}</div>`;
  const taskFields = (x = {}) => [
    { name: 'title', label: t('Task'), required: true, value: x.title ? taskTitle(x.title) : '', full: true },
    { name: 'trade', label: t('Trade'), type: 'select', value: x.trade ?? '', options: [['', '—'], ...TRADES()] },
    { name: 'assignee_id', label: t('Who does it'), type: 'select', value: x.assignee_id ?? '', options: wopts, hint: x.id ? '' : t('Empty: the app assigns it to the crew on the job that does that trade.') },
    { name: 'planned_date', label: t('Scheduled date'), type: 'date', value: x.planned_date },
    { name: 'planned_end', label: t('Until (if it takes several days)'), type: 'date', value: x.planned_end },
    ...(x.id ? [{ name: 'done_date', label: t('Date completed'), type: 'date', value: x.done_date }] : []),
    { name: 'notes', label: t('Notes'), type: 'textarea', value: x.notes },
  ];
  $('#at').onclick = async () => { if (await formDialog({ title: t('New task'), fields: taskFields(), onSubmit: v => api('POST', `/api/jobs/${id}/tasks`, v) })) reload(); };
  $$('.task', box).forEach(el => {
    const tid = Number(el.dataset.id), x = d.tasks.find(y => y.id === tid);
    $('[data-st]', el).onchange = async e => {
      // UX-1: an inspection is closed with its result (passed / did not pass), never with a plain "Done".
      if (e.target.value === 'hecho' && (x.inspection_type || /inspec/i.test(x.title))) { await inspectionDoneDialog(x, id); return reload(); }
      setTaskStatus(tid, e.target.value, id).then(reload, reload);
    };
    if ($('[data-up]', el)) $('[data-up]', el).onclick = () => act(() => api('POST', `/api/tasks/${tid}/move`, { dir: 'up' })).then(reload);
    if ($('[data-dn]', el)) $('[data-dn]', el).onclick = () => act(() => api('POST', `/api/tasks/${tid}/move`, { dir: 'down' })).then(reload);
    $('[data-ph]', el).onclick = () => photoUploadDialog(id, d, tid, reload);
    $('[data-ed]', el).onclick = async () => {
      if (await formDialog({ title: t('Edit task'), fields: taskFields(x), onSubmit: v => {
        // Si no cambió el nombre de una tarea de plantilla, se guarda el original (así sigue traduciéndose).
        const title = v.title === taskTitle(x.title) ? x.title : v.title;
        return api('PUT', `/api/tasks/${tid}`, { ...v, title, assignee_id: v.assignee_id || null });
      } })) reload();
    };
    $('[data-rs]', el).onclick = () => rescheduleDialog({ ...x, job_id: d.job.id }, reload);
    $('[data-hist]', el).onclick = () => taskHistoryDialog(x); // UX-3
    $('[data-del]', el).onclick = async () => {
      if (await confirmDialog(t('Delete the task “{x}” and its photos?', { x: taskTitle(x.title) }))) act(() => api('DELETE', `/api/tasks/${tid}`), t('Task deleted')).then(reload);
    };
  });
  bindPhotoViews(box);
}

// UX-3: who changed a task, and when.
async function taskHistoryDialog(x) {
  const rows = await api('GET', `/api/tasks/${x.id}/history`).catch(e => { toast(e.message, true); return null; }); if (!rows) return;
  await formDialog({ title: '🕘 ' + taskTitle(x.title), submit: t('Close'),
    intro: rows.length ? `<ul class="task-hist">${rows.map(r => `<li><b>${esc(r.user_name || t('The app'))}</b> · <span class="small muted">${(() => { const d = new Date(String(r.at).replace(' ', 'T') + 'Z'); return isNaN(d) ? esc(r.at) : esc(d.toLocaleString(LANG === 'es' ? 'es-MX' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' })); })()}</span><div class="small">${esc(r.summary)}</div></li>`).join('')}</ul>`
      : `<p class="muted">${t('No changes recorded yet.')}</p>`, fields: [], onSubmit: () => {} });
}
// UX-1: "Done" on an inspection asks how it went. Passed → done (and its permit approved). Did not pass → the failure dialog (reinspection + fix task).
async function inspectionDoneDialog(x, jobId) {
  const pick = await new Promise(r => { const dlg = document.createElement('dialog'); dlg.className = 'pick-res';
    dlg.innerHTML = `<h2>${esc(taskTitle(x.title))}</h2><p>${t('How did the inspection go?')}</p><div class="row"><button class="primary" data-r="paso">✅ ${t('Passed')}</button><button class="danger" data-r="fallo">❌ ${t('Failed')}</button><button data-r="">${t('Cancel')}</button></div>`;
    document.body.appendChild(dlg); dlg.showModal(); $$('[data-r]', dlg).forEach(b => { b.onclick = () => { dlg.close(); dlg.remove(); r(b.dataset.r); }; }); });
  if (!pick) return false;
  const permits = await api('GET', `/api/jobs/${jobId}/permits`).catch(() => []);
  const p = permits.find(y => y.task_id === x.id && y.kind === 'inspeccion');
  if (p) return inspResultDialog(p, pick);
  if (pick === 'paso') return setTaskStatus(x.id, 'hecho', jobId, { inspection_result: 'paso' }); // no Permits row: the owner says it passed
  toast(t('Record the failure in Permits and inspections, so the reinspection is scheduled.'), true);
  return false;
}
function expenseFields(d, e = {}, lines = []) {
  return [
    { name: 'date', label: t('Date'), type: 'date', required: true, value: e.date || today() },
    { name: 'amount_cents', label: t('Amount ($)'), type: 'money', required: true, value: centsToInput(e.amount_cents) },
    { name: 'category', label: t('Category'), type: 'select', value: e.category || 'material', options: CATS(e.category).filter(c => c.key !== 'subcontratistas' || e.category === 'subcontratistas').map(c => [c.key, L(c)]),
      hint: t('Payments to subcontractors: record them in the Subcontractors tab') }, // UX-2: one door for sub payments
    // v2.38.6: la partida (trade) del gasto. Un pago a un sub va con la partida del sub (se cambia en Subcontratistas).
    ...(lines.length && !e.sub_id ? [{ name: 'line_id', label: t('Line item / trade'), type: 'select', value: e.line_id ?? '', options: [['', t('— no line item —')], ...lines.map(l => [l.id, `${l.code} · ${l.trade}`])] }] : []),
    { name: 'description', label: t('What was bought'), required: true, value: e.description },
    { name: 'vendor', label: t('Where / paid to'), value: e.vendor, hint: t('Home Depot, Lowe’s, city…') },
    { name: 'ticket', label: t('Ticket number'), value: e.ticket || '', hint: t('With the number, the app won\'t let the same ticket be recorded twice') },
    { name: 'pay_method', label: t('How it was paid'), type: 'select', value: e.pay_method || '', options: [['', '—'], ...vis(CAT.payMethods, e.pay_method).filter(p => p.key !== 'propio').map(p => [p.key, L(p)])] },
    { name: 'bought_by', label: t('Who bought it'), value: e.bought_by ?? ME.name },
    ...(e.id ? [] : [{ name: 'reimburse', label: t('Did you pay with your own money?'), type: 'select', value: 'no', options: [['no', t('No, with company money')], ['si', t('Yes, I need to be reimbursed')]] }]),
    { name: 'receipt', label: e.id ? t('Replace receipt photo') : t('Receipt photo'), type: 'photo', capture: true, pdf: true, hint: t('Photo or PDF') },
  ];
}
function tabExpenses(box, d, { id, reload }) {
  const g = tabExpenses.g || 'todo';
  const list = d.expenses.filter(e => inGroup(e, g)), shown = list.reduce((s, e) => s + e.amount_cents, 0);
  const byCat = CAT.categories.map(c => [c, list.filter(e => e.category === c.key).reduce((s, e) => s + e.amount_cents, 0)]).filter(x => x[1]);
  box.innerHTML = `<div class="card"><div class="row between"><h2>${t('Expenses')}</h2><div class="row"><button id="scanj">📷 ${t('Scan receipts')}</button><button id="rcpj">🧾 ${t('Ticket')}</button><button class="primary" id="ae">${t('+ Expense')}</button></div></div>
    ${d.expenses.length ? expGroupBar(d.expenses, g) + expGroupSummary(list, g) : ''}
    ${byCat.length > 1 ? `<div class="row small" style="margin:.5rem 0 1rem">${byCat.map(([c, v]) => `<span class="badge ${c.key === 'retrabajo' ? 'b-late' : 'b-pendiente'}">${esc(L(c))}: ${fmt0(v)}</span>`).join('')}</div>` : ''}
    ${list.length ? `<div class="table-wrap"><table class="exptable"><thead><tr><th>${t('Date')}</th><th>${t('What')}</th><th>${t('Category')}</th><th>${t('Bought by')}</th><th class="num">${t('Amount')}</th><th></th></tr></thead><tbody>
      ${list.map(e => `<tr data-id="${e.id}"><td class="nowrap" data-l="${t('Date')}">${fdate(e.date)}</td><td class="what">${esc(ut(e.description))}<div class="small muted">${esc(e.vendor)}${e.ticket ? ' #' + esc(e.ticket) : ''}${e.tax_cents ? ' · ' + t('tax {m}', { m: fmt(e.tax_cents) }) : ''}${e.sub_name ? ' · Sub: ' + esc(e.sub_name) : ''}</div>${e.dup_invoice ? `<div class="small"><span class="badge b-late">⚠ ${t('Counted twice?')}</span> ${t('Invoice {x} is also an expense. Fix it in Subcontractors → this payment → "Apply to invoice".', { x: esc(e.dup_invoice) })}</div>` : ''}</td>
        <td data-l="${t('Category')}">${esc(catLabel(e.category))}</td><td data-l="${t('Bought by')}">${esc(e.bought_by)}${e.created_by_name && e.created_by_name !== e.bought_by ? `<div class="small muted">${t('entered by {x}', { x: esc(e.created_by_name) })}</div>` : ''}</td>
        <td class="num" data-l="${t('Amount')}">${fmt(e.amount_cents)}</td>
        <td class="nowrap acts">${receiptBtn(e)}<button class="sm" data-ed>✎</button><button class="sm danger" data-del>✕</button></td></tr>`).join('')}
      </tbody><tfoot><tr><td colspan="4">${t('Total')}${g !== 'todo' ? ' · ' + esc(EXP_GROUPS().find(x => x[0] === g)[1]) : ''}</td><td class="num">${fmt(g === 'todo' ? d.money.spent : shown)}</td><td></td></tr></tfoot></table></div>`
    : `<p class="empty">${d.expenses.length ? t('No expenses of this type on this job.') : t('No expenses recorded.')}</p>`}</div>`;
  $$('[data-grp]', box).forEach(b => { b.onclick = () => { tabExpenses.g = b.dataset.grp; tabExpenses(box, d, { id, reload }); }; });
  $('#scanj').onclick = () => scanFlow(id, reload);
  $('#rcpj').onclick = async () => { if (await receiptDialog({ jobId: id })) reload(); };
  const getLines = async () => BOSS() ? ((await api('GET', `/api/jobs/${id}/lines`).catch(() => null)) || {}).lines || [] : [];
  // La partida de cada gasto se ve en la lista (se llena cuando llegan las partidas).
  getLines().then(ls => { if (!ls.length) return; $$('tr[data-id]', box).forEach(tr => { const e = d.expenses.find(x => x.id === Number(tr.dataset.id)), l = e && ls.find(x => x.id === e.line_id); const w = $('td.what', tr);
    if (w && !$('.exp-line', w)) w.insertAdjacentHTML('beforeend', l ? `<div class="small exp-line">🔧 ${esc(l.code)} · ${esc(l.trade)}</div>` : `<div class="small exp-line muted">${t('No line item')}</div>`); }); });
  $('#ae').onclick = async () => { const lines = await getLines(); if (await formDialog({ title: t('New expense'), fields: expenseFields(d, {}, lines), onSubmit: async ({ line_id, ...v }) => { const r = await api('POST', `/api/jobs/${id}/expenses`, v); if (r && r.id && line_id) await api('PUT', `/api/expenses/${r.id}/line`, { line_id: Number(line_id) }); return r; } })) { toast(t('Expense saved')); reload(); } };
  $$('tr[data-id]', box).forEach(tr => {
    const e = d.expenses.find(x => x.id === Number(tr.dataset.id));
    $('[data-ed]', tr).onclick = async () => {
      const lines = await getLines();
      const fields = expenseFields(d, e, lines).map(f => f.name === 'category' && e.sub_id ? { ...f, type: 'select', options: [['subcontratistas', catLabel('subcontratistas')]] } : f);
      if (await formDialog({ title: t('Edit expense'), fields, onSubmit: async ({ line_id, ...v }) => {
        if (line_id !== undefined && String(line_id || '') !== String(e.line_id || '')) await api('PUT', `/api/expenses/${e.id}/line`, { line_id: line_id ? Number(line_id) : null });
        return api('PUT', `/api/expenses/${e.id}`, { ...v, sub_id: e.sub_id, receipt: v.receipt || undefined, _expect: { amount_cents: e.amount_cents, date: e.date } });
      } })) reload();
    };
    $('[data-del]', tr).onclick = async () => { if (await confirmDialog(t('Delete the expense “{x}” for {m}?', { x: e.description, m: fmt(e.amount_cents) }))) act(() => api('DELETE', `/api/expenses/${e.id}`), t('Deleted')).then(reload); };
  });
  bindPhotoViews(box);
}

async function tabSubs(box, d, { id, workers, reload }) {
  const wopts = [['', t('— no app access —')], ...workers.map(w => [w.id, w.name])];
  box.innerHTML = `<div class="card"><div class="row between"><h2>${t('Subcontractors and crew on this job')}</h2><span class="row wrap">${SUBINV() ? `<a class="btn" href="#/invoice-sub/${id}">🧾 ${t('Invoice on behalf of a sub')}</a>` : ''}<button class="primary" id="as">${t('+ Add')}</button></span></div>
    <p class="small muted">${t('Record what was agreed with each person and every payment (partial or full, with payment method and date). Payments on an invoice don\'t add another expense: the invoice is already an expense.')}</p>
    ${d.subs.length ? `<div class="table-wrap"><table><thead><tr><th>${t('Name')}</th><th>${t('Trade')}</th><th class="num">${t('Agreed')}</th><th class="num">${t('Paid')}</th><th class="num">${t('We owe')}</th><th></th></tr></thead><tbody>
      ${d.subs.map(s => `<tr data-id="${s.id}"><td><b>${esc(s.name)}</b>${s.user_name ? `<div class="small muted">${t('user: {x}', { x: esc(s.user_name) })}</div>` : ''}${s.dup ? `<div class="sub-dup"><span class="badge b-late">⚠ ${t('Repeated')}</span> <span class="small">${s.dup_empty ? t('This row has nothing recorded.') : !s.user_id ? t('Added by name only: open ✎ and choose their app user.') : t('The same person is on this job twice.')}</span>${s.dup_empty ? ` <button class="sm" data-dupdel>${t('Remove repeated')}</button>` : ME.role === 'owner' && !ME.isPm ? ` <button class="sm" data-dupjoin>${t('Join repeated')}</button>` : ''}</div>` : ''}</td><td>${esc(s.trade)}${s.trades ? `<div class="tr-chips">${tradeChips(s.trades.split(','))}</div>` : ''}</td>
        <td class="num">${fmt(s.agreed_cents)}</td><td class="num">${fmt(s.paid_cents)}</td><td class="num ${s.agreed_cents - s.paid_cents < 0 ? 'neg' : ''}"><b>${fmt(s.agreed_cents - s.paid_cents)}</b></td>
        <td class="nowrap"><button class="sm primary" data-pay>${t('+ Payment')}</button> <button class="sm" data-ed>✎</button></td></tr>
        ${(s.payments || []).map(p => `<tr class="small paym" data-pid="${p.id}"><td></td><td colspan="2" class="muted">↳ ${fdate(p.date)} · <b>${esc(payLabel(p.method) || '—')}</b>${p.reference ? ' ' + esc(p.reference) : ''}${p.doc_number ? ` · Invoice ${esc(p.doc_number)}` : ''}${p.note ? ` · ${esc(p.note)}` : ''}
          <div class="pay-proof">${(p.receipts || []).map((f, i) => `<a class="btn sm" data-viewer data-mime="${esc(f.mime)}" data-title="${esc(t('Proof of payment'))}" href="/files/${f.id}">📎 ${f.mime === 'application/pdf' ? 'PDF' : t('Proof')}${p.receipts.length > 1 ? ' ' + (i + 1) : ''}</a>`).join(' ')}
            ${p.maybe_for ? `<div class="pay-dup"><span class="badge b-late">⚠ ${t('Counted twice?')}</span> <span class="small">${t('This payment is on the job agreement, but invoice {x} ({m}) is also an expense. If it is the payment of that invoice, the cost is counted twice.', { x: esc(p.maybe_for.number), m: fmt(p.maybe_for.total_cents) })}</span>${ME.role === 'owner' && !ME.isPm ? ` <button class="sm" data-apply="${p.maybe_for.id}" data-num="${esc(p.maybe_for.number)}">↪ ${t('Apply to invoice {x}', { x: esc(p.maybe_for.number) })}</button>` : ''}</div>` : ''}
            ${ME.role === 'owner' && (p.receipts || []).length < 5 ? `<button class="sm" data-prec>${(p.receipts || []).length ? '＋' : '📎 ' + t('Add proof of payment')}</button>` : ''}</div></td><td class="num muted">${fmt(p.amount_cents)}</td><td></td><td><button class="sm danger" data-pdel title="${t('Delete payment')}">✕</button></td></tr>`).join('')}`).join('')}
      </tbody><tfoot><tr><td colspan="2">${t('Total')}</td><td class="num">${fmt(d.money.subsAgreed)}</td><td class="num">${fmt(d.money.subsPaid)}</td><td class="num">${fmt(d.money.subsOwed)}</td><td></td></tr></tfoot></table></div>`
    : `<p class="empty">${t('No one added yet.')}</p>`}</div>`;
  // v2.38.3: la partida (trade) del sub se escoge también aquí, al agregarlo o editarlo (solo dueños y PMs).
  const LINES = BOSS() ? ((await api('GET', `/api/jobs/${id}/lines`).catch(() => null)) || {}).lines || [] : [];
  const subFields = (s = {}) => [
    { name: 'name', label: t('Name or company'), required: true, value: s.name },
    { name: 'trade', label: t('Trade'), value: s.trade, hint: t('Roofing, electrical, concrete…') },
    { name: 'agreed_cents', label: t('Agreed total ($)'), type: 'money', value: centsToInput(s.agreed_cents) },
    ...(LINES.length ? [{ name: 'line_id', label: t('Line item / trade'), type: 'select', value: s.line_id ?? '', options: [['', t('— no line item —')], ...LINES.map(l => [l.id, `${l.code} · ${l.trade}`])], hint: t('Which line item their payments count toward') }] : []),
    { name: 'user_id', label: t('App user (optional)'), type: 'select', value: s.user_id ?? '', options: wopts, hint: t('If they have a user, they will see this job and its tasks (no money)') },
    { name: 'trades', label: t('Trades they do on this job'), type: 'checks', addList: 'trade', value: s.trades ? s.trades.split(',') : [], options: TRADES().filter(x => x[0] !== 'otro'), hint: s.id ? '' : t('If you leave it empty and they have a user, their user\'s trades are used.') },
    { name: 'notes', label: t('Notes'), type: 'textarea', value: s.notes },
  ];
  // Escoger un sub ya registrado (o su usuario) rellena nombre, qué hace, trades, usuario y notas. El monto es de cada obra.
  const fillSub = (dlg, k) => {
    if (!k) return;
    const set = (n, v) => { const el = $(`[name="${n}"]`, dlg); if (el && v != null && v !== '') el.value = v; };
    set('name', k.name); set('trade', k.trade); set('notes', k.notes);
    const u = $('[name="user_id"]', dlg); if (u) u.value = k.user_id ? String(k.user_id) : '';
    $$('[data-checks="trades"] input', dlg).forEach(c => { c.checked = (k.trades || []).includes(c.value); });
    const a = $('[name="agreed_cents"]', dlg); if (a && !a.value) a.focus();
  };
  const known = await api('GET', '/api/subs/known').catch(() => []);
  const pickField = known.length ? [{ name: 'pick', label: t('Pick an existing sub'), type: 'select', value: '', options: [['', t('— new —')], ...known.map(k => [k.key, k.name + (k.trade ? ` · ${k.trade}` : '') + (k.jobs ? ` · ${k.jobs === 1 ? t('1 job') : t('{n} jobs', { n: k.jobs })}` : '')])], hint: t('The rest fills in; just enter what was agreed for this job.') }] : [];
  const bindPick = dlg => {
    const p = $('[name="pick"]', dlg); if (p) p.onchange = () => fillSub(dlg, known.find(k => k.key === p.value));
    // Escoger solo el usuario también rellena lo que esté vacío.
    const u = $('[name="user_id"]', dlg); if (u) u.addEventListener('change', () => {
      const k = known.find(x => x.user_id === Number(u.value)); if (!k) return;
      const n = $('[name="name"]', dlg), tr = $('[name="trade"]', dlg);
      if (n && !n.value) n.value = k.name; if (tr && !tr.value) tr.value = k.trade;
      const boxes = $$('[data-checks="trades"] input', dlg); if (!boxes.some(c => c.checked)) boxes.forEach(c => { c.checked = k.trades.includes(c.value); });
    });
  };
  $('#as').onclick = async () => { if (await formDialog({ title: t('Add subcontractor / person'), fields: [...pickField, ...subFields()], onOpen: bindPick, onSubmit: async ({ trades, pick, line_id, ...v }) => { const send = { ...v, user_id: v.user_id || null, ...(trades.length ? { trades } : {}) };
      // v2.49: the same person already on this job → it says so; a second contract (same trade) only if confirmed
      let r; try { r = await api('POST', `/api/jobs/${id}/subs`, send); } catch (e) {
        if (e.status !== 409 || /✎/.test(e.message)) throw e;
        if (!await confirmDialog('⚠️ ' + e.message, t('Yes, it is another contract: add'))) throw new Error(t('Not added.'));
        r = await api('POST', `/api/jobs/${id}/subs`, { ...send, confirm_same: true });
      } if (r && r.id && line_id) await api('PUT', `/api/subs/${r.id}/line`, { line_id: Number(line_id) }); if (r && r.assigned) setTimeout(() => toast(t('{n} tasks from their trades were assigned to them', { n: r.assigned })), 300); } })) reload(); };
  // UX-2: sub payments recorded as expenses that count for no sub ($0 paid). Each one is linked here;
  // linking goes through the same approval as a payment (both owners) and does not add another expense.
  if (ME.role === 'owner' && d.subs.length) {
    const loose = await api('GET', `/api/jobs/${id}/loose-sub-payments`).catch(() => []);
    if (loose.length) {
      const c = document.createElement('div'); c.className = 'card loose-pay';
      c.innerHTML = `<h2>⚠️ ${t('Payments not linked to a sub ({n})', { n: loose.length })}</h2>
        <p class="small muted">${t('They were recorded as expenses but do not count as paid to any sub. Pick the sub for each one. Like any sub payment, both owners approve it.')}</p>
        ${loose.map(e => `<div class="row loose-row" data-eid="${e.id}"><div style="flex:1 1 14rem;min-width:0"><b>${fmt(e.amount_cents)}</b> · ${fdate(e.date)}<div class="small muted">${esc(e.description || '')}${e.vendor ? ' · ' + esc(e.vendor) : ''}</div></div>
          <select data-sub aria-label="${t('Sub')}"><option value="">${t('— pick the sub —')}</option>${d.subs.map(x => `<option value="${x.id}" ${x.id === e.sub_id ? 'selected' : ''}>${esc(x.name)}${x.trade ? ' · ' + esc(x.trade) : ''}</option>`).join('')}</select>
          <button class="sm primary" data-link>${t('Link')}</button></div>`).join('')}`;
      box.appendChild(c);
      $$('.loose-row', c).forEach(row => {
        const e = loose.find(x => x.id === Number(row.dataset.eid));
        $('[data-link]', row).onclick = async () => {
          const sid = Number($('[data-sub]', row).value); if (!sid) return toast(t('Pick the sub'), true);
          const r = await act(() => api('POST', `/api/subs/${sid}/payments`, { expense_id: e.id, amount_cents: e.amount_cents, date: e.date, reason: 'Link a sub payment that was recorded as an expense' })).catch(() => null);
          if (r && r.pending) toast(t('Sent to the other owner to approve')); else if (r) toast(t('Linked'));
          reload();
        };
      });
    }
  }
  $$('tr[data-pid]', box).forEach(tr => {
    // v2.46: the proof of a payment can be added later (photo or PDF)
    // v2.52: an agreement payment that is the payment of an approved invoice → it goes to the invoice (counted once)
    const ap = $('[data-apply]', tr); if (ap) ap.onclick = () => applyPaymentDialog(Number(tr.dataset.pid), Number(ap.dataset.apply), ap.dataset.num, reload);
    const pr = $('[data-prec]', tr); if (pr) pr.onclick = async () => {
      if (await formDialog({ title: t('Proof of payment'), fields: [{ name: 'receipt', label: t('Photo of the check, or Zelle or bank confirmation (photo or PDF)'), type: 'photo', pdf: true, required: true }],
        submit: t('Save'), onSubmit: v => { if (!v.receipt) throw new Error(t('Choose a photo or PDF of the proof of payment')); return api('POST', `/api/sub-payments/${tr.dataset.pid}/receipt`, v); } })) { toast(t('Proof saved')); reload(); }
    };
    $('[data-pdel]', tr).onclick = async () => { if (await confirmDialog(t('Delete this payment? If it was a payment on the agreement, the expense is deleted too.'))) act(() => api('DELETE', `/api/sub-payments/${tr.dataset.pid}`), t('Deleted')).then(reload); };
  });
  $$('tr[data-id]', box).forEach(tr => {
    const s = d.subs.find(x => x.id === Number(tr.dataset.id));
    $('[data-ed]', tr).onclick = async () => { if (await formDialog({ title: t('Edit'), fields: subFields(s), onSubmit: async ({ line_id, ...v }) => { if (line_id !== undefined && String(line_id || '') !== String(s.line_id || '')) await api('PUT', `/api/subs/${s.id}/line`, { line_id: line_id ? Number(line_id) : null }); return api('PUT', `/api/subs/${s.id}`, { ...v, user_id: v.user_id || null, _expect: { agreed_cents: s.agreed_cents } }); } })) reload(); };
    $('[data-pay]', tr).onclick = () => subPayDialog(s, { after: reload, suggest: tr._plan });
    // v2.49: a repeated row with nothing recorded can be removed here (the same rule as deleting a sub)
    // v2.49: join this repeated row into another row of the same person (both owners approve it)
    const dj = $('[data-dupjoin]', tr); if (dj) dj.onclick = async () => {
      const nm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
      const others = d.subs.filter(o => o.id !== s.id && o.dup && (nm(o.name) === nm(s.name) || (o.user_id && o.user_id === s.user_id)));
      if (!others.length) return toast(t('There is no other row of this person to join'), true);
      const lbl = o => `${o.name} · ${o.trade || '—'} · ${t('agreed')} ${fmt(o.agreed_cents)} · ${t('paid')} ${fmt(o.paid_cents)}${o.user_name ? ' · ' + t('user: {x}', { x: o.user_name }) : ''}`;
      const ok = await formDialog({ title: t('Join repeated rows of {x}', { x: s.name }), submit: t('Join'),
        intro: `<p class="small">${t('Everything recorded on this row (payments, invoices, expenses) goes to the row you choose, and the agreed amounts add up. No amount or date changes. Then this row is removed. Both owners approve it.')}</p><p class="small muted">${t('This row')}: ${esc(lbl(s))}</p>`,
        fields: [{ name: 'into', label: t('Row that stays'), type: 'select', value: String(others[0].id), options: others.map(o => [String(o.id), lbl(o)]) }],
        onSubmit: async v => { const r = await api('POST', `/api/subs/${s.id}/merge`, { into: Number(v.into) }); setTimeout(() => toast(r && r.pending ? t('Sent to the other owner for approval. It is not applied until they approve it.') : t('Joined')), 50); return r; } });
      if (ok) reload();
    };
    const dd = $('[data-dupdel]', tr); if (dd) dd.onclick = async () => {
      if (!await confirmDialog(t('Remove this repeated row of {x}? It has nothing recorded (no agreed amount, payments, invoices or expenses).', { x: s.name }), t('Remove repeated'))) return;
      try { await api('DELETE', `/api/subs/${s.id}`); toast(t('Removed')); reload(); } catch (x) { toast(x.message, true); }
    };
    if (ME.role === 'owner' && !ME.isPm) subPlanRow(tr, s, reload);
    if (false) $('[data-pay]', tr).onclick = async () => {
      const pend = (await api('GET', `/api/docs?job=${id}`)).filter(x => x.sub_id === s.id && x.type === 'invoice' && x.status === 'aprobado' && !x.paid_at);
      if (await formDialog({ title: t('Payment to {x}', { x: s.name }), submit: t('Record payment'),
        intro: pend.length ? `<div class="compare small">${t('This sub has approved unpaid invoices ({x}). If this payment is for those invoices, don\'t record it here: open them and tap “Mark paid”, so the expense isn\'t counted twice.', { x: pend.map(p => p.number + ' ' + fmt(p.total_cents)).join(', ') })}</div>` : '', fields: [
        { name: 'date', label: t('Date'), type: 'date', required: true, value: today() },
        { name: 'amount_cents', label: t('Amount ($)'), type: 'money', required: true, value: centsToInput(Math.max(0, s.agreed_cents - s.paid_cents)) },
        { name: 'description', label: t('Item'), required: true, value: t('Payment') + (s.trade ? ' — ' + s.trade : '') },
        { name: 'vendor', label: t('Payment method'), value: '', hint: t('Check #, Zelle, cash…') },
        { name: 'receipt', label: t('Photo of receipt / check'), type: 'photo' },
      ], onSubmit: v => api('POST', `/api/jobs/${id}/expenses`, { ...v, category: 'subcontratistas', sub_id: s.id, bought_by: ME.name }) })) { toast(t('Payment recorded')); reload(); }
    };
  });
}

async function tabChanges(box, d, { id, reload }) {
  const CS = CO_STATUS(), owner = ME.role === 'owner', ST = CO_STATE();
  // v2.45: line items, to choose where each change order goes (a new line item or one that exists)
  let JL = []; try { JL = (await api('GET', `/api/jobs/${id}/lines`)).lines || []; } catch { JL = []; }
  const lineName = c => c.line_id ? ((JL.find(l => l.id === c.line_id) || {}).code || '') : c.new_line ? t('New line item') : '';
  const realOwner = owner && !ME.isPm && !ME.officeId;
  const flow = c => c.status !== 'pendiente' ? (lineName(c) ? `<div class="small muted">🔧 ${esc(lineName(c))}</div>` : '') : `<div class="small co-flow">
      ${c.sent_at ? `<span class="badge b-en_progreso">📤 ${t('Sent to the client {d}', { d: fdate(c.sent_at) })}</span>` : `<span class="badge b-pendiente">🔒 ${t('Internal: the client does not see it yet')}</span>`}
      ${c.sub_doc_id ? `<span class="small muted">👷 ${t('From the sub\'s change order')}</span>` : ''}
      ${c.early_ok_at ? `<span class="small">▶ ${t('The sub was authorized to start')}</span>` : ''}
      ${lineName(c) ? `<span class="small muted">🔧 ${esc(lineName(c))}</span>` : ''}
      ${realOwner && !c.sent_at ? `<div><button class="sm primary" data-send>📤 ${t('Send to the client')}</button></div>` : ''}
      ${realOwner && c.sub_doc_id && !c.early_ok_at ? `<div><button class="sm" data-early>▶ ${t('Let the sub start before the client signs')}</button></div>` : ''}</div>`;
  const ok = d.changes.filter(c => c.status === 'aprobado');
  const unpaid = ok.reduce((a, c) => a + Math.max(0, c.price_cents - (c.paid_cents || 0)) * (c.price_cents > 0 ? 1 : 0), 0);
  const wait = d.changes.filter(c => c.status === 'pendiente');
  box.innerHTML = `<div class="card"><div class="row between"><h2>${t('Change orders')}</h2><button class="primary" id="ac">${t('+ Change order')}</button></div>
    <p class="small muted">${t('Every client change or extra with its code (GAS-01, PERMIT-02…). Approved adds to the contract; invoiced and collected show here. Work done is marked separately. The client sees the price, never the cost.')}</p>
    <div class="money-strip small" style="margin:.6rem 0"><div><span>${t('Approved (added to contract)')}</span><b>${fmt(ok.reduce((a, c) => a + c.price_cents, 0))}</b></div><div><span>${t('Change orders to collect')}</span><b class="${unpaid ? 'neg' : ''}">${fmt(unpaid)}</b></div><div><span>${t('Waiting for the client')}</span><b>${wait.length} · ${fmt(wait.reduce((a, c) => a + c.price_cents, 0))}</b></div></div>
    ${d.changes.length ? `<div class="table-wrap"><table class="cotable"><thead><tr><th>${t('Code')}</th><th>${t('What changed')}</th><th class="num">${t('Extra cost')}</th><th class="num">${t('Client price')}</th><th>${t('Status')}</th><th>${t('Work')}</th><th></th></tr></thead><tbody>
      ${d.changes.map(c => `<tr data-id="${c.id}"><td class="nowrap"><b class="code">${esc(c.code || '—')}</b><div class="small muted">${fdate(c.date)}</div></td><td>${esc(c.description)}${flow(c)}</td><td class="num">${fmt(c.cost_cents)}</td><td class="num">${fmt(c.price_cents)}${c.paid_cents && c.state !== 'cobrado' ? `<div class="small muted">${t('collected {x}', { x: fmt(c.paid_cents) })}</div>` : ''}</td>
        <td>${c.invoice_number ? '' : `<select data-st style="width:auto;min-height:32px">${Object.entries(CS).map(([k, l]) => `<option value="${k}" ${k === c.status ? 'selected' : ''}>${l}</option>`).join('')}</select>`}
          ${c.status === 'aprobado' ? `<span class="badge ${(ST[c.state] || ST.aprobado)[1]}">${(ST[c.state] || ST.aprobado)[0]}</span>` : ''}${c.invoice_number ? `<div class="small muted">${esc(c.invoice_number)}${c.state !== 'cobrado' && c.due_date ? ' · ' + t('due {d}', { d: fdate(c.due_date) }) : ''}</div>` : ''}</td>
        <td><label class="check small nowrap" title="${esc(t('The work for this change order is done'))}"><input type="checkbox" data-done ${c.done_at ? 'checked' : ''} ${c.status === 'rechazado' ? 'disabled' : ''}> ${t('Done#hecho')}</label></td>
        <td class="nowrap">${owner && c.status === 'aprobado' && c.price_cents > 0 && !c.invoice_number && c.state !== 'cobrado' ? `<button class="sm primary" data-inv>${t('Invoice')}</button>` : ''}
          ${c.invoice_number ? `<a class="btn sm" target="_blank" rel="noopener" href="/api/changes/${c.id}/pdf?lang=es">PDF</a><a class="btn sm" target="_blank" rel="noopener" href="/api/changes/${c.id}/pdf?lang=en">EN</a>${owner && c.state !== 'cobrado' ? `<button class="sm link" data-void>${t('Void')}</button>` : ''}` : ''}
          <button class="sm" data-ed>✎</button>${c.invoice_number ? '' : '<button class="sm danger" data-del>✕</button>'}</td></tr>`).join('')}</tbody></table></div>`
    : `<p class="empty">${t('No changes.')}</p>`}</div>`;
  const coFields = (c = {}) => [
    { name: 'category', label: t('Category (for the code)'), type: 'select', value: c.category || 'CO', options: CO_CATS().map(([k, l]) => [k, `${k} — ${l}`]) },
    { name: 'code', label: t('Code'), value: c.code || '', hint: c.id ? '' : t('Empty = the app sets it (e.g. GAS-01). You can type your own.') },
    { name: 'date', label: t('Date'), type: 'date', required: true, value: c.date || today() },
    { name: 'status', label: t('Status'), type: 'select', value: c.status || 'pendiente', options: Object.entries(CS) },
    { name: 'description', label: t('What changed'), type: 'textarea', required: true, value: c.description },
    { name: 'cost_cents', label: t('Extra cost to us ($)'), type: 'money', value: centsToInput(c.cost_cents) },
    { name: 'price_cents', label: t('Extra price to client ($)'), type: 'money', value: centsToInput(c.price_cents), hint: t('Negative if it is a credit to the client.') },
    { name: 'line_choice', label: t('Line item'), type: 'select', value: c.line_id && !c.new_line ? String(c.line_id) : c.new_line ? 'new' : (c.id ? '' : 'new'),
      options: [['new', '➕ ' + t('New line item (made when it is approved)')], ['', t('No line item')], ...JL.map(l => [String(l.id), `${l.code} ${l.trade || ''}`])],
      hint: t('So the sub can invoice it to the right line item.') },
  ];
  const clean = (v, c) => { const o = { ...v }; if (c && c.code === v.code && c.category === v.category) delete o.category; if (!o.code) delete o.code; if (c && c.invoice_number) { delete o.status; delete o.price_cents; } return o; };
  $('#ac').onclick = async () => { let r; if (await formDialog({ title: t('New change order'), fields: coFields(), onSubmit: async v => { r = await api('POST', `/api/jobs/${id}/changes`, clean(v)); } })) { toast(t('Change order {x}', { x: r.code })); reload(); shareIfClient(r); } };
  $$('tr[data-id]', box).forEach(tr => {
    const c = d.changes.find(x => x.id === Number(tr.dataset.id));
    const st = $('[data-st]', tr); if (st) st.onchange = e => act(() => api('PUT', `/api/changes/${c.id}`, { status: e.target.value, _expect: { status: c.status, price_cents: c.price_cents } }), t('Updated')).then(r => { reload(); shareIfClient(r); }, reload);
    $('[data-done]', tr).onchange = e => act(() => api('POST', `/api/changes/${c.id}/done`, { done: e.target.checked }), e.target.checked ? t('Work done') : t('Updated')).then(reload, reload);
    $('[data-ed]', tr).onclick = async () => { let r; if (await formDialog({ title: t('Edit change order {x}', { x: c.code }), fields: coFields(c), onSubmit: async v => { r = await api('PUT', `/api/changes/${c.id}`, { ...clean(v, c), _expect: { status: c.status, price_cents: c.price_cents } }); } })) { reload(); shareIfClient(r); } };
    const del = $('[data-del]', tr); if (del) del.onclick = async () => { if (await confirmDialog(t('Delete this change order?'))) act(() => api('DELETE', `/api/changes/${c.id}`), t('Deleted')).then(reload); };
    const inv = $('[data-inv]', tr); if (inv) inv.onclick = () => coInvoiceDialog(c, reload);
    const sd = $('[data-send]', tr); if (sd) sd.onclick = async () => {
      if (!(await confirmDialog(t('Send change order {x} to the client for {p}? From now on the client sees it and can sign it. The client sees the price, never the cost.', { x: c.code, p: fmt(c.price_cents) }), '📤 ' + t('Send to the client')))) return;
      act(() => api('POST', `/api/changes/${c.id}/send`, {}), null).then(r => { if (r && !r.pending) toast(t('Sent to the client')); reload(); }, reload);
    };
    const ea = $('[data-early]', tr); if (ea) ea.onclick = async () => {
      if (!(await confirmDialog(t('Let the sub start before the client signs? The company pays the sub ({p}) even if the client does not approve it.', { p: fmt(c.cost_cents) }), '▶ ' + t('Yes, let them start')))) return;
      act(() => api('POST', `/api/changes/${c.id}/early`, {}), null).then(r => { if (r && !r.pending) toast(t('The sub can start')); reload(); }, reload);
    };
    const vd = $('[data-void]', tr); if (vd) vd.onclick = async () => { if (!confirm(t('Void invoice {x}?', { x: c.invoice_number }))) return; await act(() => api('DELETE', `/api/changes/${c.id}/invoice`), t('Done')); reload(); };
  });
}

function tabPayments(box, d, { id, reload }) {
  const cos = d.changes.filter(c => c.status === 'aprobado' && c.price_cents > 0 && c.state !== 'cobrado');
  const coName = idd => (d.changes.find(c => c.id === idd) || {}).code || '';
  box.innerHTML = `<div class="card"><div class="row between"><h2>${t('Client payments#pagos-del-cliente')}</h2><button class="primary" id="ap">${t('+ Payment received')}</button></div>
    <div class="money-strip" style="margin:.75rem 0"><div><span>${t('Contract')}</span><b>${fmt(d.money.contract)}</b></div><div><span>${t('Collected')}</span><b>${fmt(d.money.paid)}</b></div><div><span>${t('Balance due')}</span><b>${fmt(d.money.balanceDue)}</b></div></div>
    ${d.payments.length ? `<table><thead><tr><th>${t('Date')}</th><th>${t('Method')}</th><th>${t('Note')}</th><th class="num">${t('Amount')}</th><th></th></tr></thead><tbody>
      ${d.payments.map(p => `<tr data-id="${p.id}"><td>${fdate(p.date)}</td><td>${esc(payLabel(p.method))}</td><td>${p.co_id ? `<span class="badge">→ ${esc(coName(p.co_id))}</span> ` : ''}${esc(p.note)}</td><td class="num">${fmt(p.amount_cents)}</td><td><button class="sm danger" data-del>✕</button></td></tr>`).join('')}
      </tbody></table>` : `<p class="empty">${t('No payments recorded.')}</p>`}</div>`;
  $('#ap').onclick = async () => {
    if (await formDialog({ title: t('Payment received from client'), submit: t('Record'), fields: [
      { name: 'date', label: t('Date'), type: 'date', required: true, value: today() },
      { name: 'amount_cents', label: t('Amount ($)'), type: 'money', required: true },
      // Se guarda la palabra en español y se muestra traducida.
      { name: 'method', label: t('Payment method'), type: 'select', value: 'Cheque', options: ['Cheque', 'Zelle', 'Transferencia', 'Tarjeta', 'Efectivo', 'Financiamiento', 'Otro'].map(x => [x, t(x)]) },
      { name: 'note', label: t('Note'), hint: t('Initial deposit, check #1234…') },
      ...(cos.length ? [{ name: 'co_id', label: t('Apply to'), type: 'select', value: '', options: [['', t('Contract (stages in order)')], ...cos.map(c => [String(c.id), `Change order ${c.code} — ${t('left')} ${fmt(c.price_cents - (c.paid_cents || 0))}`])] }] : []),
    ], onSubmit: v => api('POST', `/api/jobs/${id}/payments`, { ...v, co_id: v.co_id ? Number(v.co_id) : null }) })) { toast(t('Payment recorded')); reload(); }
  };
  $$('tr[data-id]', box).forEach(tr => {
    $('[data-del]', tr).onclick = async () => { if (await confirmDialog(t('Delete this payment?'))) act(() => api('DELETE', `/api/payments/${tr.dataset.id}`), t('Deleted')).then(reload); };
  });
}

function photoGrid(photos, d, canDelete, canTag) {
  if (!photos.length) return `<p class="empty">${t('No photos yet.')}</p>`;
  return `<div class="photos">${photos.map(p => { const x = d.tasks.find(y => y.id === p.task_id);
    return `<figure><img src="/files/${p.id}" data-view="${p.id}" alt="" loading="lazy">${canDelete(p) ? `<button class="del" data-delph="${p.id}" aria-label="${t('Delete')}">✕</button>` : ''}
    <figcaption>${x || p.trade ? `<span class="ph-tags">${x ? `<span>${esc(taskTitle(x.title))}</span>` : ''}${p.trade ? `<span class="tr">${esc(tradeLabel(p.trade))}</span>` : ''}</span>` : ''}${p.caption ? esc(p.caption) + '<br>' : ''}${fdate(p.created_at.slice(0, 10))}${canTag ? ` · <a href="#" data-tagph="${p.id}">✎ ${t('Classify')}</a>` : ''}</figcaption></figure>`; }).join('')}</div>`;
}
function tabPhotos(box, d, { id, reload }) {
  const f = tabPhotos.f || (tabPhotos.f = { stage: '', trade: '' });
  const usedStages = [...new Set(d.photos.map(p => p.task_id).filter(Boolean))], usedTrades = [...new Set(d.photos.map(p => p.trade).filter(Boolean))];
  const shown = d.photos.filter(p => (!f.stage || String(p.task_id || '') === f.stage || (f.stage === 'none' && !p.task_id)) && (!f.trade || (p.trade || 'none') === f.trade));
  box.innerHTML = `<div class="card"><div class="row between"><h2>${t('Progress photos')}</h2><button class="primary" id="aph">${t('+ Photos')}</button></div>
    <p class="small muted">${t('The client sees these photos in their portal. Each photo carries its stage and trade.')}</p>
    ${d.photos.length ? `<div class="row wrap photo-filter"><select id="fst"><option value="">${t('All stages')}</option>${d.tasks.filter(x => usedStages.includes(x.id)).map(x => `<option value="${x.id}" ${f.stage === String(x.id) ? 'selected' : ''}>${esc(taskTitle(x.title))}</option>`).join('')}<option value="none" ${f.stage === 'none' ? 'selected' : ''}>${t('— general —')}</option></select>
      <select id="ftr"><option value="">${t('All trades')}</option>${TRADES().filter(([k]) => usedTrades.includes(k)).map(([k, l]) => `<option value="${k}" ${f.trade === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}<option value="none" ${f.trade === 'none' ? 'selected' : ''}>${t('No trade')}</option></select>
      <span class="small muted">${t('{n} photos', { n: shown.length })}</span></div>` : ''}
    ${photoGrid(shown, d, () => true, true)}</div>`;
  $('#aph').onclick = () => photoUploadDialog(id, d, null, reload);
  if ($('#fst', box)) { $('#fst', box).onchange = e => { f.stage = e.target.value; tabPhotos(box, d, { id, reload }); }; $('#ftr', box).onchange = e => { f.trade = e.target.value; tabPhotos(box, d, { id, reload }); }; }
  $$('[data-tagph]', box).forEach(b => { b.onclick = async e => { e.preventDefault();
    const p = d.photos.find(x => x.id === b.dataset.tagph);
    if (await formDialog({ title: t('Classify photo'), fields: [
      { name: 'task_id', label: t('Stage'), type: 'select', value: p.task_id || '', options: [['', t('— general —')], ...d.tasks.map(x => [x.id, taskTitle(x.title)])] },
      { name: 'trade', label: t('Trade'), type: 'select', value: p.trade || '', options: [['', '—'], ...TRADES()] },
      { name: 'caption', label: t('Comment'), value: p.caption || '' }],
      onSubmit: v => api('PUT', `/api/files/${p.id}/tag`, { task_id: v.task_id || null, trade: v.trade, caption: v.caption }) })) { toast(t('Saved')); reload(); }
  }; });
  bindPhotoViews(box);
  $$('[data-delph]', box).forEach(b => { b.onclick = async e => { e.stopPropagation(); if (await confirmDialog(t('Delete this photo?'))) act(() => api('DELETE', `/api/files/${b.dataset.delph}`), t('Deleted#borrada')).then(reload); }; });
}

function tabData(box, d, { id, users, reload }) {
  const j = d.job, clients = users.filter(u => u.role === 'client' && u.active);
  box.innerHTML = `<div class="grid two">
    <div class="card"><h2>${t('Details')}</h2><table><tbody>
      <tr><th>${t('Phone')}</th><td>${j.client_phone ? `<a href="tel:${esc(j.client_phone)}">${esc(j.client_phone)}</a> · <a href="#/textos/${encodeURIComponent(smsPhone(j.client_phone))}">💬 ${t('Texts')}</a>` : '—'}</td></tr>
      <tr><th>${t('Email')}</th><td>${j.client_email ? `<a href="mailto:${esc(j.client_email)}">${esc(j.client_email)}</a>` : '—'}</td></tr>
      <tr><th>${t('Address')}</th><td>${j.address ? `<a target="_blank" rel="noopener" href="https://maps.google.com/?q=${encodeURIComponent(j.address)}">${esc(j.address)}</a>` : '—'}</td></tr>
      <tr><th>${t('Found us through')}</th><td>${esc(j.lead_source) || '—'}</td></tr>
      <tr><th>${t('Dates')}</th><td>${fdate(j.start_date) || '?'} → ${fdate(j.end_date) || '?'}</td></tr>
      <tr><th>${t('Completed')}</th><td>${fdate(j.completed_date) || '—'}</td></tr>
      <tr><th>${t('Warranty until')}</th><td>${fdate(j.warranty_until) || t('— (when marked completed)')}</td></tr>
      <tr><th>${t('Scope of work#que-se-hace')}</th><td style="white-space:pre-wrap">${esc(j.description) || '—'}</td></tr>
      <tr><th>${t('Internal notes')}</th><td style="white-space:pre-wrap">${esc(j.notes) || '—'}</td></tr></tbody></table></div>
    <div class="card"><h2>${t('Client access')}</h2>
      <p class="small muted">${t('The client signs in with their user and sees only this job: progress, photos, price and their payments. They never see costs or profit.')}</p>
      <div class="field"><label for="cu">${t('Client user')}</label><select id="cu"><option value="">${t('— no access —')}</option>
        ${clients.map(c => `<option value="${c.id}" ${c.id === j.client_user_id ? 'selected' : ''}>${esc(c.name)} (${esc(c.username)})</option>`).join('')}</select>
        <div class="hint">${t('Create the client user in “Team & access” with the Client role.')}</div></div>
      <button class="primary" id="savecu">${t('Save access')}</button>
      <hr style="margin:1.5rem 0;border:0;border-top:1px solid var(--line)">
      <h3>${t('Delete job')}</h3><p class="small muted">${t('Deletes the job with all its expenses, payments, tasks and photos. This cannot be undone (except from a backup).')}</p>
      <button class="danger" id="delj">${t('Delete this job…')}</button></div></div>`;
  const ub = document.createElement('div'); box.appendChild(ub);
  clientUpdatesCard(ub, id);
  $('#savecu').onclick = () => act(() => api('PUT', `/api/jobs/${id}`, { client_user_id: $('#cu').value || null }), t('Access saved')).then(reload);
  $('#delj').onclick = async () => {
    if (await formDialog({ title: t('Delete job'), danger: true, submit: t('Delete forever'), fields: [{ name: 'confirm', label: t('Type the client name: {x}', { x: j.client_name }), required: true, full: true }],
      onSubmit: v => api('DELETE', `/api/jobs/${id}`, v) })) { toast(t('Job deleted')); location.hash = '#/obras'; }
  };
}

// ================= DUEÑO: gastos de todas las obras =================
// Gastos separados en grupos: materiales, subs y trabajadores, y lo demás.
const EXP_GROUPS = () => [
  ['todo', t('All#todo'), null],
  ['material', '🧱 ' + t('Materials'), ['material']],
  ['gente', '👷 ' + t('Subs and workers'), ['subcontratistas', 'mano_obra']],
  ['otros', '📋 ' + t('Other expenses'), null],
];
const expGroup = cat => (cat === 'material' ? 'material' : ['subcontratistas', 'mano_obra'].includes(cat) ? 'gente' : 'otros');
const inGroup = (e, g) => !g || g === 'todo' || expGroup(e.category) === g;
function expGroupBar(rows, sel) {
  return `<div class="expgrp" role="group" aria-label="${t('Show expenses for')}">${EXP_GROUPS().map(([k, l]) => { const r = rows.filter(e => inGroup(e, k));
    return `<button type="button" data-grp="${k}" class="${k === sel ? 'on' : ''}" aria-pressed="${k === sel}"><span>${l}</span><b>${fmt0(r.reduce((s, e) => s + e.amount_cents, 0))}</b><small>${t('{n} expenses', { n: r.length })}</small></button>`; }).join('')}</div>`;
}
// Resumen del grupo: por persona (subs y trabajadores) o por tienda (materiales).
function expGroupSummary(rows, g) {
  if (g !== 'gente' && g !== 'material') return '';
  const PAY = /zelle|cheque|check|efectivo|cash|transfer|venmo|tarjeta|card|paypal/i;
  const person = e => { if (e.sub_name) return e.sub_name;
    const h = /^(?:Horas|Tiempo extra|Hours|Overtime):\s*(.+)\s+\([\d.]+\s*h\b/.exec(e.description || ''); if (h) return h[1];
    if (e.category === 'mano_obra') return e.bought_by || e.created_by_name || e.description;
    return e.vendor && !PAY.test(e.vendor) ? e.vendor : (e.description || '—'); };
  const key = e => (g === 'gente' ? person(e) : (e.vendor || '—'));
  const m = new Map(); rows.forEach(e => { const k = key(e); const x = m.get(k) || { n: 0, c: 0, h: 0 }; x.n++; x.c += e.amount_cents; if (e.category === 'mano_obra') x.h++; m.set(k, x); });
  const list = [...m.entries()].sort((a, b) => b[1].c - a[1].c);
  if (!list.length) return '';
  return `<div class="expsum"><b class="small">${g === 'gente' ? t('By person') : t('By store')}</b>${list.map(([k, x]) => `<span class="pchip">${esc(k)}${g === 'gente' && x.h ? ' ⏱' : ''} · <b>${fmt0(x.c)}</b></span>`).join('')}
    ${g === 'gente' ? `<span class="small muted">${t('⏱ = hourly worker')}</span>` : ''}</div>`;
}

async function viewExpenses(app) {
  const OWN = (ME.role === 'owner' && !ME.is_agent) || OFFICE();
  const modes = officeModes();
  const mode = OWN ? (modes.includes(viewExpenses.mode) ? viewExpenses.mode : modes[0]) : 'obras';
  if (mode !== 'obras') return viewCompanyMoney(app, mode);
  const f = viewExpenses.f || { from: today().slice(0, 4) + '-01-01', to: today(), category: '' };
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v));
  const all = await api('GET', '/api/expenses?' + qs);
  const g = viewExpenses.g || 'todo';
  const rows = all.filter(e => inGroup(e, g));
  const total = rows.reduce((s, e) => s + e.amount_cents, 0);
  app.innerHTML = `${expensesHead(OWN, 'obras')}
  <div class="card"><div class="fields" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">
    <div class="field"><label>${t('From')}</label><input type="date" id="ef" value="${f.from}"></div>
    <div class="field"><label>${t('To')}</label><input type="date" id="et" value="${f.to}"></div>
    <div class="field"><label>${t('Category')}</label><select id="ec"><option value="">${t('All')}</option>${CATS().map(c => `<option value="${c.key}" ${c.key === f.category ? 'selected' : ''}>${esc(L(c))}</option>`).join('')}</select></div>
    <div class="field"><label>&nbsp;</label><button id="csv">${t('Download for Excel (CSV)')}</button></div></div>
    ${expGroupBar(all, g)}${expGroupSummary(rows, g)}
    <p>${t('{n} expenses · Total {m}', { n: `<b>${rows.length}</b>`, m: `<b>${fmt(total)}</b>` })}</p>
    ${rows.length ? `<div class="table-wrap"><table class="exptable"><thead><tr><th>${t('Date')}</th><th>${t('Job')}</th><th>${t('What')}</th><th>${t('Category')}</th><th>${t('Bought by')}</th><th class="num">${t('Amount')}</th></tr></thead><tbody>
      ${rows.map(e => `<tr class="click" data-go="#/obra/${e.job_id}/gastos"><td class="nowrap" data-l="${t('Date')}">${fdate(e.date)}</td><td data-l="${t('Job')}">${esc(e.client_name)}</td><td class="what">${esc(e.description)}<div class="small muted">${esc(e.vendor)}${e.sub_name ? ' · ' + esc(e.sub_name) : ''}</div></td><td data-l="${t('Category')}">${esc(catLabel(e.category))}</td><td data-l="${t('Bought by')}">${esc(e.bought_by)}</td><td class="num" data-l="${t('Amount')}">${fmt(e.amount_cents)}</td></tr>`).join('')}
    </tbody></table></div>` : `<p class="empty">${t('No expenses in this range.')}</p>`}</div>`;
  bindExpensesHead(app); officeTrim(app);
  const upd = () => { viewExpenses.f = { from: $('#ef').value, to: $('#et').value, category: $('#ec').value }; viewExpenses(app); };
  ['#ef', '#et', '#ec'].forEach(s => { $(s).onchange = upd; });
  $$('[data-grp]', app).forEach(b => { b.onclick = () => { viewExpenses.g = b.dataset.grp; viewExpenses(app); }; });
  if (!OFFICE()) $$('[data-go]', app).forEach(r => { r.onclick = () => { location.hash = r.dataset.go; }; });
  $('#csv').onclick = () => {
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = [t('Date'), t('Job'), t('What was bought'), t('Where / paid to'), t('Category'), t('Who bought it'), t('Subcontractor'), t('Amount')];
    const lines = [head.map(q).join(',')]
      .concat(rows.map(e => [e.date, q(e.client_name), q(e.description), q(e.vendor), q(catLabel(e.category)), q(e.bought_by), q(e.sub_name), (e.amount_cents / 100).toFixed(2)].join(',')));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv' }));
    a.download = `${t('expenses')}${g !== 'todo' ? '-' + g : ''}-${f.from}-${f.to}.csv`; a.click();
  };
}

// ================= DUEÑO: equipo y accesos =================
// Crear usuario: la app inventa la contraseña temporal y enseña el mensaje para mandarle el acceso.
async function newUserDialog(pre = {}) {
  const R = ROLE(), langOpts = [['es', 'Español'], ['en', 'English']];
  // Cada rol pide solo lo suyo: oficio y pago para trabajadores/subs, límites para el PM, Ventas para dueño o PM.
  const SHOW = { worker: ['trade', 'trades', 'pay_type', 'rate_cents'], pm: ['pm_limit_cents', 'pm_month_cents', 'tool_ventas'], owner: ['tool_ventas'] };
  const ROLE_FIELDS = ['trade', 'trades', 'pay_type', 'rate_cents', 'pm_limit_cents', 'pm_month_cents', 'tool_ventas'];
  const ROLE_HINT = () => ({
    owner: t('Full control of the company.'),
    pm: t('Handles only the jobs assigned to them. Payments, prices and change orders are approved by an owner.'),
    sales: t('Their calendar, appointments and estimates. Never sees costs or profit.'),
    worker: t('Sees only the jobs where they have tasks or are listed as a sub. Never sees company money.'),
    client: t('Sees only their job: progress, photos, price and their payments. Never sees costs. Afterwards, pick them as the client in their job\'s details.'),
    admin: t('The office: scans and records receipts and expenses. Doesn\'t see job prices or profit.'),
    accountant: t('View only: expenses, receipts, profit and the 1099 report. Can\'t change anything.'),
  });
  let made = null;
  await formDialog({ title: t('New user'), submit: t('Create and send access'), intro: pre.intro || '', fields: [
      { name: 'role', label: t('Role'), type: 'select', value: pre.role || 'worker', options: Object.entries(R), hint: ' ' },
      { name: 'lang', label: t('Starting language'), type: 'select', value: pre.lang || 'es', options: langOpts, hint: t('They can change it later with the ES | EN button') },
      { name: 'name', label: t('Name'), required: true, value: pre.name || '' },
      { name: 'username', label: t('Username (to sign in)'), required: true, value: pre.username || '', hint: t('E.g. pedro.g — no spaces. The app makes up the password and the person sets their own when they log in.') },
      { name: 'phone', label: t('Phone'), type: 'tel', value: pre.phone || '', hint: t('To send their access by text or WhatsApp') },
      { name: 'trade', label: t('Trade / company'), value: pre.trade || '' },
      { name: 'trades', label: t('Trades they do (can be more than one)'), type: 'checks', addList: 'trade', value: pre.trades || [], options: TRADES().filter(x => x[0] !== 'otro'), hint: t('When you apply a template, the app assigns them the tasks of those trades on the jobs they are on.') },
      { name: 'pay_type', label: t('How they get paid'), type: 'select', value: 'sub', options: [['sub', t('As a sub (price per job)')], ['hora', t('Hourly')]] },
      { name: 'rate_cents', label: t('Hourly pay ($)'), type: 'money', hint: t('Only owners see it') },
      { name: 'pm_limit_cents', label: t('Limit per expense ($)'), type: 'money', value: '500', hint: t('Above this, an owner approves the expense') },
      { name: 'pm_month_cents', label: t('Monthly limit ($)'), type: 'money', value: '5000' },
      { name: 'tool_ventas', label: t('Turn on the Sales tool (calendar, appointments, estimates)'), type: 'check' },
    ],
    onOpen: dlg => {
      const role = $('[name=role]', dlg), pay = $('[name=pay_type]', dlg), lang = $('[name=lang]', dlg);
      const box = n => { const el = $(`[name="${n}"]`, dlg) || $(`[data-checks="${n}"]`, dlg); return el && el.closest('.field'); };
      let langTouched = !!pre.lang; lang.addEventListener('change', () => { langTouched = true; });
      const sync = () => {
        const r = role.value, show = SHOW[r] || [];
        for (const n of ROLE_FIELDS) { const f = box(n); if (!f) continue; let on = show.includes(n); if (n === 'rate_cents') on = on && pay.value === 'hora'; f.hidden = !on; f.style.display = on ? '' : 'none'; }
        const h = role.closest('.field').querySelector('.hint'); if (h) h.textContent = ROLE_HINT()[r] || '';
        if (!langTouched) lang.value = r === 'client' ? 'en' : 'es';
      };
      role.addEventListener('change', sync); pay.addEventListener('change', sync); sync();
    },
    onSubmit: async v => {
      const { tool_ventas, ...b } = v, keep = SHOW[b.role] || [];
      for (const n of ROLE_FIELDS) if (!keep.includes(n)) delete b[n];
      if (b.role === 'worker' && b.pay_type !== 'hora') delete b.rate_cents;
      if (b.role === 'worker' && b.pay_type === 'hora' && !Number(String(b.rate_cents || '').replace(/[^0-9.]/g, ''))) throw new Error(t('Enter the hourly pay'));
      const send = { ...b, request_id: pre.request_id || undefined, tools: tool_ventas && keep.includes('tool_ventas') ? ['ventas'] : [] };
      // v2.41: si ya hay alguien con ese nombre o teléfono, se pregunta antes de crear otro.
      try { made = await api('POST', '/api/users', send); }
      catch (e) {
        if (e.status !== 409) throw e;
        if (!await confirmDialog('⚠️ ' + e.message, t('Yes, it\'s a different person: create'))) throw new Error(t('Not created. If it\'s the same person, use the user they already have (✎ → Temporary password).'));
        made = await api('POST', '/api/users', { ...send, confirm_same: true });
      }
    } });
  if (made) { toast(t('User created')); await showTempAccess({ user: made, temp: made.temp, invite: true }); }
  return made;
}

// v2.41: el mismo nombre (sin acentos ni mayúsculas) o el mismo teléfono = puede ser la misma persona dos veces.
function userDupGroups(users) {
  const nn = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const pk = s => { const d = String(s || '').replace(/\D/g, ''); return d.length >= 7 ? d.slice(-10) : ''; };
  const act = users.filter(u => u.active && !u.is_agent), dup = new Map();
  for (const u of act) {
    const same = act.filter(o => o.id !== u.id && ((nn(o.name) && nn(o.name) === nn(u.name)) || (pk(o.phone) && pk(o.phone) === pk(u.phone))));
    if (same.length) dup.set(u.id, same);
  }
  return dup;
}
let USERS_SHOW_OFF = false;
async function viewUsers(app) {
  const all = await api('GET', '/api/users');
  const R = ROLE(), dups = userDupGroups(all), offN = all.filter(u => !u.active).length;
  const users = USERS_SHOW_OFF ? all : all.filter(u => u.active);
  const dupNames = [...new Set(all.filter(u => dups.has(u.id)).map(u => u.name))];
  const canDel = u => u.id !== ME.id && u.role !== 'owner' && !u.is_agent && !ME.is_agent;
  app.innerHTML = `<div class="row between"><h1>${t('Team & access')}</h1><button class="primary" id="nu">${t('+ User')}</button></div>
    ${dupNames.length ? `<div class="card dupwarn"><b>⚠️ ${t('Some people seem to be repeated')}</b><div class="small">${dupNames.map(esc).join(' · ')}</div>
      <div class="small muted">${t('They have the same name or phone. Tap 🗑 on the extra one: if it was never used, it is deleted; if it already has history, its access is removed and it stops showing in the list.')}</div></div>` : ''}
    <div class="card small muted">${t('<b>Office admin:</b> the office. Scans and records receipts and company expenses. Does not see job prices, profit or payments, and does not delete anything.')} ${t('<b>Accountant (view only):</b> sees and downloads expenses, receipts, profit and the 1099 report. Cannot change anything.')}</div>
    <div class="card small muted">${t('<b>Salesperson:</b> their calendar, appointments with new clients and follow-up of their estimates. They see the amount of their estimates, never costs or profit.')} ${t('<b>Extra tools:</b> any owner or project manager can have Sales turned on so they also get their calendar and estimates.')}</div>
    <div class="card small muted">${t('<b>Project manager:</b> runs only the jobs assigned to them; records and organizes, but payments, prices, change orders and money changes are approved by an owner.')} · ${t('<b>Owner:</b> full control. · <b>Worker / Sub:</b> sees only the jobs where they have assigned tasks (or are listed under Subcontractors), updates progress, uploads photos and records purchases; never sees money. · <b>Client:</b> sees only their job (progress, photos, price and their payments). · Everyone can switch language (ES/EN) at any time.')}</div>
    <div class="card"><div class="table-wrap"><table><thead><tr><th>${t('Name')}</th><th>${t('Username')}</th><th>${t('Role')}</th><th>${t('Language')}</th><th>${t('Phone')}</th><th>${t('Status')}</th><th></th></tr></thead><tbody>
      ${users.map(u => `<tr data-id="${u.id}"><td><b>${esc(u.name)}</b>${dups.has(u.id) ? ` <span class="badge b-pendiente" title="${esc(dups.get(u.id).map(o => o.name + ' (' + o.username + ')').join(', '))}">⚠️ ${t('Repeated?')}</span>` : ''}${u.in_use === false ? ` <span class="small muted">· ${t('never used')}</span>` : ''}${u.trade ? `<div class="small muted">${esc(u.trade)}</div>` : ''}${(u.trades || []).length ? `<div class="tr-chips">${tradeChips(u.trades)}</div>` : ''}</td><td>${esc(u.username)}</td><td>${R[u.role]}${(u.tools || []).map(k => ` <span class="badge b-en_progreso">${esc(({ ventas: t('Sales'), cuadrilla: t('Crew lead'), gastos_obras: t('Job expenses'), reparto: t('Profit split') })[k] || k)}</span>`).join('')}${u.pm_all ? ` <span class="badge b-en_progreso">${t('All jobs')}</span>` : ''}${u.mfa ? ` <span class="badge b-hecho">${t('2-step')}</span>` : ''}</td>
        <td>${u.lang === 'en' ? 'English' : 'Español'}</td><td>${esc(u.phone)}</td><td>${u.active ? `<span class="badge b-hecho">${t('Active')}</span>` : `<span class="badge b-cancelado">${t('No access')}</span>`}</td><td class="nowrap"><button class="sm" data-ed>✎</button>${canDel(u) ? ` <button class="sm danger" data-del title="${t('Delete')}">🗑</button>` : ''}</td></tr>`).join('')}
    </tbody></table></div>${offN ? `<label class="check small" style="margin-top:.6rem"><input type="checkbox" id="showoff" ${USERS_SHOW_OFF ? 'checked' : ''}> ${t('Also show people without access ({n})', { n: offN })}</label>` : ''}</div>${rolesMatrixCard()}`;
  const langOpts = [['es', 'Español'], ['en', 'English']];
  $('#nu').onclick = async () => { if (await newUserDialog()) viewUsers(app); };
  if ($('#showoff', app)) $('#showoff', app).onchange = e => { USERS_SHOW_OFF = e.target.checked; viewUsers(app); };
  $$('tr[data-id] [data-del]', app).forEach(b => b.onclick = async () => {
    const u = all.find(x => x.id === Number(b.closest('tr').dataset.id));
    if (u.in_use) {
      if (await confirmDialog('🔒 ' + t('{x} already has history (jobs, expenses, photos or changes) and cannot be deleted without losing records. Remove their access? They won\'t be able to sign in and won\'t show in the list.', { x: u.name }), t('Remove access'))) {
        try { await api('PUT', `/api/users/${u.id}`, { active: false }); toast(t('Access removed')); viewUsers(app); } catch (e) { toast(e.message, true); }
      }
      return;
    }
    if (!await confirmDialog(t('Delete {x} ({u})? It was never used, so nothing is lost.', { x: u.name, u: u.username }))) return;
    try { await api('DELETE', `/api/users/${u.id}`); toast(t('User deleted')); viewUsers(app); }
    catch (e) {
      if (e.status === 409 && await confirmDialog('🔒 ' + e.message, t('Remove access'))) { await api('PUT', `/api/users/${u.id}`, { active: false }).catch(x => toast(x.message, true)); viewUsers(app); return; }
      toast(e.message, true);
    }
  });
  $$('tr[data-id]', app).forEach(tr => {
    const u = users.find(x => x.id === Number(tr.dataset.id));
    $('[data-ed]', tr).onclick = async () => {
      if (await formDialog({ title: t('Edit {x}', { x: u.name }), extraButton: u.id !== ME.id && u.active ? { label: '🔑 ' + t('Temporary password'), onClick: async () => { const r = await api('POST', `/api/users/${u.id}/temp-password`); await showTempAccess(r); } } : null, fields: [
        { name: 'name', label: t('Name'), required: true, value: u.name },
        { name: 'lang', label: t('Language'), type: 'select', value: u.lang || 'es', options: langOpts },
        { name: 'phone', label: t('Phone'), type: 'tel', value: u.phone },
        { name: 'trade', label: t('Trade / company'), value: u.trade },
        ...(u.role === 'worker' ? [{ name: 'trades', label: t('Trades they do (can be more than one)'), type: 'checks', addList: 'trade', value: u.trades || [], options: TRADES().filter(x => x[0] !== 'otro') }] : []),
        { name: 'active', label: t('Access'), type: 'select', value: u.active ? '1' : '0', options: [['1', t('Active')], ['0', t('No access (blocked)')]] },
        { name: 'password', label: t('New password (leave blank to keep)'), type: 'password' },
        ...(u.role === 'pm' ? [{ name: 'pm_limit_cents', label: t('Limit per expense ($)'), type: 'money', value: centsToInput(u.pm_limit_cents), hint: t('Above this, an owner approves the expense') },
          { name: 'pm_month_cents', label: t('Monthly limit ($)'), type: 'money', value: centsToInput(u.pm_month_cents) }] : []),
        ...(u.role === 'worker' && users.some(x => x.role === 'pm') ? [{ name: 'related_pm_id', label: t('Is this person a relative or partner of a project manager?'), type: 'select', value: u.related_pm_id ?? '', options: [['', t('No')], ...users.filter(x => x.role === 'pm').map(x => [x.id, x.name])],
          hint: t('If yes, that PM cannot approve anything for this person: an owner approves it.') }] : []),
        ...Object.keys(PERM_ROLES).filter(k => PERM_ROLES[k].includes(u.role)).map(k => ({ name: 'perm_' + k, label: '🔸 ' + PERM_LABEL()[k], type: 'check', value: (u.tools || []).includes(k) })),
        ...(u.role === 'pm' ? [{ name: 'pm_all', label: '🔸 ' + t('Sees and manages all jobs (not only theirs)'), type: 'check', value: !!u.pm_all }] : []),
        ...(u.mfa && u.id !== ME.id ? [{ name: 'resetMfa', label: t('2-step code'), type: 'select', value: '', options: [['', t('Keep')], ['1', t('Remove (lost phone)')]] }] : []),
      ], onSubmit: v0 => { const perms = Object.keys(v0).filter(k => k.startsWith('perm_')); const v = Object.fromEntries(Object.entries(v0).filter(([k]) => !k.startsWith('perm_'))); return api('PUT', `/api/users/${u.id}`, { ...v, ...(perms.length ? { tools: perms.filter(k => v0[k]).map(k => k.slice(5)) } : {}), ...(u.role === 'pm' ? { pm_all: !!v0.pm_all } : {}), active: v.active === '1', password: v.password || undefined, resetMfa: v.resetMfa === '1', ...('related_pm_id' in v ? { related_pm_id: v.related_pm_id || null } : {}) }); } })) {
        if (u.id === ME.id) { boot(); return; }
        toast(t('Saved')); viewUsers(app);
      }
    };
  });
}

// ================= cuenta (todos) =================
async function viewAccount(app) {
  ME = (await api('GET', '/api/status')).user;
  app.innerHTML = `<h1>${t('My account')}</h1><div class="grid two">
    ${ME.role === 'sales' ? `<div class="card"><h2>🏛️ ${t('City inspections')}</h2><p class="small muted">${t('If your city requires an inspection that is not here, add it. It will then show up in each job\'s question, in its place between trades.')}</p><a class="btn" href="#/inspecciones">${t('Inspection list')}</a></div>` : ''}
    ${typeof videosCard === 'function' ? videosCard(ME.role) : ''}
    <div class="card"><h2>${t('Language')}</h2><p class="small muted">${t('Saved to your user: the app will open in this language on any computer or phone.')}</p>
      <div class="row"><button class="${LANG === 'es' ? 'primary' : ''}" data-setlang="es">Español</button><button class="${LANG === 'en' ? 'primary' : ''}" data-setlang="en">English</button></div></div>
    <form class="card" id="pwf"><h2>${t('Change password')}</h2><div class="error" id="pwe"></div>
      <div class="field"><label>${t('Current password')}</label><input type="password" id="pc" autocomplete="current-password" required></div>
      <div class="field"><label>${t('New password (10+ characters)')}</label><input type="password" id="pn" autocomplete="new-password" required></div>
      <button class="primary">${t('Save')}</button></form>
    <div class="card"><h2>${t('Two-step sign-in')}</h2><p>${ME.mfa ? `<span class="badge b-hecho">${t('Enabled')}</span>` : `<span class="badge b-pendiente">${t('Not enabled')}</span>`}</p>
      <p class="small muted">${t('In addition to the password, asks for a 6-digit code from an authenticator app (Google Authenticator, Authy). Recommended for owners.')}</p>
      <div id="mfabox"><button class="${ME.mfa ? 'danger' : 'primary'}" id="mfab">${ME.mfa ? t('Turn off') : t('Enable')}</button></div></div>
    ${ME.role === 'owner' && !ME.isPm ? '<div id="secbox"></div>' : ''}</div>`;
  if ($('#secbox')) securityCard($('#secbox')).catch(e => console.error(e));
  $$('[data-setlang]', app).forEach(b => { b.onclick = () => setLang(b.dataset.setlang); });
  $('#pwf').onsubmit = async e => {
    e.preventDefault();
    try { await api('POST', '/api/me/password', { current: $('#pc').value, password: $('#pn').value }); toast(t('Password changed. You were signed out on your other phones and computers.')); $('#pwf').reset(); $('#pwe').textContent = ''; }
    catch (err) { $('#pwe').textContent = err.message; }
  };
  $('#mfab').onclick = async () => {
    if (ME.mfa) {
      if (await formDialog({ title: t('Disable two-step sign-in'), danger: true, submit: t('Turn off'), fields: [{ name: 'password', label: t('Current password'), type: 'password', required: true }],
        onSubmit: v => api('POST', '/api/me/mfa/disable', v) })) viewAccount(app);
      return;
    }
    const s = await api('POST', '/api/me/mfa/start');
    $('#mfabox').innerHTML = `<ol class="small"><li>${t('Open your authenticator app → Add → “Enter a setup key”.')}</li>
      <li>${t('Account')}: <b>${esc(COMPANY.name)}</b> · ${t('Key')}:<br><code style="font-size:1.05rem;letter-spacing:.08em;word-break:break-all">${esc(s.secret.match(/.{1,4}/g).join(' '))}</code></li>
      <li>${t('Type the 6-digit code it shows:')}</li></ol>
      <div class="row"><input id="mc" inputmode="numeric" maxlength="6" style="width:9rem" autocomplete="one-time-code"><button class="primary" id="mok">${t('Enable')}</button></div><div class="error" id="me"></div>`;
    $('#mok').onclick = async () => {
      try { await api('POST', '/api/me/mfa/confirm', { code: $('#mc').value.trim() }); toast(t('Enabled')); viewAccount(app); }
      catch (err) { $('#me').textContent = err.message; }
    };
  };
  await pushCard(app);
  if (ME.role === 'owner') { await settingsCard(app); if (!ME.isPm) await rulesCard(app).catch(e => console.error(e)); await lockCard(app); }
  const ib = document.createElement('div'); ib.className = 'card mobile-only';
  ib.innerHTML = `<h2>${t('App on your phone')}</h2><p class="small muted">${isStandalone() ? '✓ ' + t('You\'re using the installed app.') : t('Install it to open it with one tap from your home screen.')}</p>
    <div class="row">${isStandalone() ? '' : `<button class="primary" id="inst">${t('Install the app#instalar-la-app')}</button>`}<button id="out">${t('Log out')}</button></div>`;
  app.appendChild(ib);
  if ($('#inst')) $('#inst').onclick = () => showInstall(true);
  $('#out').onclick = logout;
  if (ME.role === 'owner') {
    const ai = await api('GET', '/api/scans/status').catch(() => ({ ai: false }));
    const sc = document.createElement('div'); sc.className = 'card';
    sc.innerHTML = `<h2>📷 ${t('Automatic receipt reading')}</h2><p>${ai.ai ? `<span class="badge b-hecho">${t('Enabled')}</span>` : `<span class="badge b-pendiente">${t('Not set up')}</span>`}</p>
      <p class="small muted">${ai.ai ? t('Receipts are read automatically (store, date, total) and filed to the right job and line item when the app is sure. Reading with: {x}.', { x: ai.provider === 'grok' ? 'Grok (xAI)' : 'Claude' }) : t('Without automatic reading, scanning saves the photo and you fill in the amount with one tap. To turn it on, set ANTHROPIC_API_KEY (Claude) or XAI_API_KEY (Grok) in Render → Environment.')}</p>`;
    app.appendChild(sc);
    const tc = document.createElement('div'); tc.className = 'card';
    const trOn = !!ai.ai;
    tc.innerHTML = `<h2>🌐 ${t('Automatic translation')}</h2><p>${trOn ? `<span class="badge b-hecho">${t('Enabled')}</span>` : `<span class="badge b-pendiente">${t('Not set up')}</span>`}</p>
      <p class="small muted">${trOn ? t('What each person writes (cases, delay notices, daily notes, client updates and reports, texts) is translated automatically into the reader\'s language. You can always tap “See original”.') : t('It uses the same key as receipt reading. Without it, everyone reads messages in the language they were written in.')}</p>`;
    app.appendChild(tc);
    await modulesCard(app);
    await smsSettingsCard(app);
    await driveSettingsCard(app);
    if (!ME.isPm && !ME.isOffice) await backupCard(app);
  }
}

// ================= TRABAJADOR =================
// v2.31.1: iconos de línea (propios, estilo moderno: trazo 2, puntas redondeadas). Se pintan con currentColor.
const IC = {
  ticket: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
  alert: '<path d="M10.3 4.2 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4.5M12 17.5h.01"/>',
  wallet: '<path d="M19 7V5a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V6"/><path d="M17 14h.01"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01"/>',
  send: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 15h6M13 12.5l2.5 2.5-2.5 2.5"/>',
  estimate: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 12h6M9 16h4"/>',
  bag: '<path d="M6 7h12l1 13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z"/><path d="M9 10V6a3 3 0 0 1 6 0v4"/>',
  notebook: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3v18M12 8h4M12 12h4"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  hardhat: '<path d="M3 17h18v2H3z"/><path d="M5 17a7 7 0 0 1 14 0"/><path d="M10 10V6h4v4"/>',
  tasks: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9.5 1.5 1.5L11 8.5M7 15l1.5 1.5L11 14M14 10h3M14 15.5h3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.5 2.5L16 9.5"/>',
};
const ico = (k, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k] || ''}</svg>`;
// v2.31: pantalla del sub, sencilla. Botones grandes con dibujo y pocas palabras.
const NOW_ST = ['activo'], LATER_ST = ['prospecto', 'cotizado'];
function bigTiles(list) {
  return `<div class="tiles">${list.map(x => x.href ? `<a class="tile ${x.cls || ''}" href="${x.href}"><span class="ti">${ico(x.ic)}</span><span class="tl">${esc(x.label)}</span></a>`
    : `<button type="button" class="tile ${x.cls || ''}" data-tile="${x.k}"><span class="ti">${ico(x.ic)}</span><span class="tl">${esc(x.label)}</span></button>`).join('')}</div>`;
}
// Escoger obra con botones grandes (si tiene solo una, no pregunta).
function pickJob(jobs, title) {
  if (jobs.length === 1) return Promise.resolve(jobs[0]);
  if (!jobs.length) { toast(t('You have no jobs assigned yet. Ask the owner to assign you a task.'), true); return Promise.resolve(null); }
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.innerHTML = `<form method="dialog"><h2>${esc(title || t('Which job?'))}</h2><div class="pickjobs">${jobs.map(j => `<button type="button" class="pickjob" data-id="${j.id}"><b>${esc(j.client_name)}</b><span class="small muted">${esc(j.address || '')}</span></button>`).join('')}</div>
      <div class="foot"><button type="button" data-x>${t('Cancel')}</button></div></form>`;
    document.body.appendChild(d);
    const done = v => { d.close(); d.remove(); resolve(v); };
    $('[data-x]', d).onclick = () => done(null); d.addEventListener('cancel', e => { e.preventDefault(); done(null); });
    $$('[data-id]', d).forEach(b => { b.onclick = () => done(jobs.find(j => String(j.id) === b.dataset.id)); });
    d.showModal();
  });
}
async function viewWorkerHome(app) {
  const all = await api('GET', '/api/jobs');
  const jobs = all.filter(j => j.status !== 'cancelado');
  const now = jobs.filter(j => NOW_ST.includes(j.status)), later = jobs.filter(j => LATER_ST.includes(j.status)), done = jobs.filter(j => j.status === 'terminado');
  const first = (ME.name || '').split(' ')[0];
  const card = j => `<a class="card jobcard" href="#/obra/${j.id}">
    <div class="row between"><h2 style="margin:0">${esc(j.client_name)}</h2>${j.myOpenTasks ? `<span class="badge b-en_progreso">${t('{n} task(s) for me', { n: j.myOpenTasks })}</span>` : ''}</div>
    <div class="muted small row" style="gap:.3rem">${ico('pin', 'sm')} ${esc(j.address || typeLabel(j.project_type))}</div>
    <div class="row" style="margin-top:.5rem"><div class="bar" style="flex:1"><span style="width:${j.progress.pct}%"></span></div><span class="small">${j.progress.pct}%</span></div></a>`;
  app.innerHTML = `<h1 class="hello">${t('Hi, {x}', { x: esc(first) })}</h1>
    <div id="w_clock"></div>
    ${bigTiles([
      { k: 'ticket', ic: 'ticket', label: t('Ticket photo'), cls: 'main' },
      { k: 'foto', ic: 'camera', label: t('Photo of the work') },
      { k: 'problema', ic: 'alert', label: t('There is a problem'), cls: 'warn' },
      { href: '#/mis-pagos', ic: 'wallet', label: t('My payments') },
      { href: '#/calendario', ic: 'calendar', label: t('My week') },
      { href: '#/docs', ic: 'send', label: t('Send invoice') },
    ])}
    <div id="w_pend"></div><div id="w_next"></div><div id="w_notice"></div>
    <h2 class="sect">${ico('hardhat', 'h')} ${t('My jobs now')}</h2>
    ${now.length ? now.map(card).join('') : `<div class="card empty">${jobs.length ? t('You have no jobs in progress right now.') : t('You have no jobs assigned yet. Ask the owner to assign you a task.')}</div>`}
    ${later.length ? `<details class="card more"><summary>${ico('clock', 'h')} ${t('Upcoming jobs')} (${later.length})</summary>${later.map(card).join('')}</details>` : ''}
    ${done.length ? `<details class="card more"><summary>${ico('check', 'h')} ${t('Finished jobs')} (${done.length})</summary>${done.map(card).join('')}</details>` : ''}
    <div id="w_cases"></div><div id="w_plan"></div>`;
  const pick = title => pickJob(now.length ? now : jobs, title);
  // Primero la obra (botones grandes) para que el ticket quede donde debe; con una sola obra no pregunta.
  // v2.39.1: solo se escanea con una obra activa (terminadas no cuentan); sin obra no se manda a leer a la AI.
  $('[data-tile="ticket"]', app).onclick = async () => {
    const open = jobs.filter(j => j.status !== 'terminado');
    if (!open.length) { toast(t('To scan receipts you need to be on a job. Ask the owner to add you.'), true); return; }
    const j = await pickJob(now.length ? now : open, t('Which job is the receipt for?')); if (!j) return;
    scanFlow(j.id, () => viewWorkerHome(app));
  };
  $('[data-tile="foto"]', app).onclick = async () => { const j = await pick(t('Which job is the photo from?')); if (!j) return; const d = await api('GET', `/api/jobs/${j.id}`); photoUploadDialog(j.id, d, null, () => viewWorkerHome(app)); };
  $('[data-tile="problema"]', app).onclick = async () => { const j = await pick(t('Which job has the problem?')); if (!j) return; newCaseDialog({ jobId: j.id, after: () => viewWorkerHome(app) }); };
  const reload = () => viewWorkerHome(app);
  planTodayCard($('#w_plan', app)).catch(e => console.error(e));
  await Promise.all([myPendingCard($('#w_pend', app), reload).catch(e => console.error(e)), workerNextCard($('#w_next', app)).catch(e => console.error(e)),
    workerClockCard($('#w_clock', app), jobs, reload), workerNoticesCard($('#w_notice', app), reload),
    casesCard($('#w_cases', app), { title: '⚠️ ' + t('My cases'), onlyOpen: true, showJob: true, after: reload }).then(() => { const c = $('#w_cases', app); if (c && !$('[data-case]', c)) c.remove(); }).catch(() => {})]);
}

async function viewWorkerJob(app, id) {
  const d = await api('GET', `/api/jobs/${id}`);
  const reload = () => viewWorkerJob(app, id);
  const j = d.job, ST = TASK_STATUS();
  const crew = (ME.tools || []).includes('cuadrilla');
  const row = (x, i, big) => `<div class="task ${x.status} ${x.mine ? 'mine' : ''} ${big ? 'big' : ''}" data-id="${x.id}"><div class="n">${x.status === 'hecho' ? '✓' : i + 1}</div>
      <div><div class="title">${esc(taskTitle(x.title))}</div><div class="meta">${[x.mine ? `<b>${t('Your task')}</b>` : esc(x.assignee_name || ''), x.planned_date && dateRange(x), x.open_notice ? '⏳' : ''].filter(Boolean).join(' · ')}</div>
      ${x.notes ? `<div class="meta">📝 ${esc(ut(x.notes))}</div>` : ''}${taskPhotos(d, x.id)}</div>
      <div class="actions">${x.mine ? (x.status === 'pendiente' ? `<button class="${big ? 'go' : 'sm'}" data-s="en_progreso">▶ ${t('Start#empezar')}</button>`
        : x.status === 'en_progreso' ? ((x.inspection_type || /inspec/i.test(x.title)) ? `<span class="small muted">${t('The owner records the result')}</span>` : `<button class="${big ? 'go' : 'sm'} primary" data-s="hecho">✓ ${t('Done#termine')}</button>`) : `<button class="sm" data-s="en_progreso">${t('Reopen')}</button>`)
        + `<button class="sm" data-p title="${esc(t('Photo'))}">📷</button><button class="sm" data-n title="${esc(t('Note'))}">📝</button>` + (x.status !== 'hecho' ? `<button class="sm" data-dl title="${t('Request date change')}">⏰</button>` : '') : `<span class="badge b-${x.status}">${ST[x.status]}</span>`}</div></div>`;
  const idx = new Map(d.tasks.map((x, i) => [x.id, i]));
  const mine = d.tasks.filter(x => x.mine && x.status !== 'hecho'), others = d.tasks.filter(x => !x.mine && x.status !== 'hecho'), doneT = d.tasks.filter(x => x.status === 'hecho');
  app.innerHTML = `<a href="#/" class="back">← ${t('My jobs')}</a>
    <h1 style="margin-top:.3rem">${esc(j.client_name)}</h1>
    ${j.address ? `<a class="btn mapbtn" target="_blank" rel="noopener" href="https://maps.google.com/?q=${encodeURIComponent(j.address)}"><span class="mi">${ico('pin')}</span><span><b>${t('Directions')}</b><span class="small muted">${esc(j.address)}</span></span></a>` : ''}
    <div class="tiles">
      ${crew ? `<button type="button" class="tile main" id="crewrep"><span class="ti">${ico('notebook')}</span><span class="tl">${t('Daily report')}</span></button>` : ''}
      <button type="button" class="tile ${crew ? '' : 'main'}" id="scanw"><span class="ti">${ico('ticket')}</span><span class="tl">${t('Ticket photo')}</span></button>
      <button type="button" class="tile" id="ph"><span class="ti">${ico('camera')}</span><span class="tl">${t('Photo of the work')}</span></button>
      <button type="button" class="tile warn" id="rep"><span class="ti">${ico('alert')}</span><span class="tl">${t('There is a problem')}</span></button>
      <button type="button" class="tile" id="buy"><span class="ti">${ico('bag')}</span><span class="tl">${t('Purchase without receipt')}</span></button>
      <a class="tile" href="#/docs/new/invoice/${j.id}"><span class="ti">${ico('send')}</span><span class="tl">${t('Send invoice')}</span></a>
      <a class="tile" href="#/docs/new/estimate/${j.id}"><span class="ti">${ico('estimate')}</span><span class="tl">${t('Send estimate')}</span></a>
    </div>
    <details class="card codebox small"><summary>🏷️ ${t('Code for the store')}: <b class="code">${jobCode(j.id)}</b> <span class="muted">(${t('what is it?')})</span></summary>${t('When paying at the store, give this code as the "Job name" or "PO" so the receipt files itself. Then take a photo of the receipt with the Scan button.')}</details>
    ${j.description ? `<div class="card" style="white-space:pre-wrap">${esc(j.description)}</div>` : ''}
    <div class="card"><h2>${ico('tasks', 'h')} ${t('My tasks')}</h2>${mine.length ? mine.map(x => row(x, idx.get(x.id), true)).join('') : `<p class="muted">${t('You have no pending tasks on this job.')} 👍</p>`}</div>
    ${others.length ? `<details class="card more"><summary>${ico('tasks', 'h')} ${t('What others still have to do')} (${others.length})</summary>${others.map(x => row(x, idx.get(x.id))).join('')}</details>` : ''}
    ${doneT.length ? `<details class="card more"><summary>${ico('check', 'h')} ${t('Already done')} (${doneT.length})</summary>${doneT.map(x => row(x, idx.get(x.id))).join('')}</details>` : ''}`;
  bindPhotoViews(app);
  const upPhoto = taskId => photoUploadDialog(id, d, taskId, reload);
  $('#ph').onclick = () => upPhoto(null);
  $('#scanw').onclick = () => scanFlow(id, reload);
  if (crew) $('#crewrep').onclick = () => crewDailyDialog(j, reload);
  $('#rep').onclick = () => newCaseDialog({ jobId: id, after: reload });
  const wAnchor = app.firstElementChild;
  usedCard(app, id).catch(() => {}); // v2.40: lo que el sub instaló (marca, color, foto de la etiqueta)
  api('GET', `/api/jobs/${id}/permits`).then(ps => { if (!ps.length || !wAnchor.isConnected) return; const pc = document.createElement('div'); pc.className = 'card';
    pc.innerHTML = `<h2>🔍 ${t('Inspections')}</h2>${ps.map(p => `<div class="small">${esc(p.name)} · ${p.date ? fdate(p.date) : t('no date')} <span class="badge ${PERMIT_B[p.status]}">${PERMIT_ST()[p.status]}</span></div>`).join('')}`;
    app.insertBefore(pc, $('.card', app).nextSibling); }).catch(() => {});
  workerPlansCard(app, id).catch(() => {});
  jobToolsCard(app, id).catch(() => {});
  { const rb = document.createElement('div'); app.appendChild(rb); roughinCard(rb, id, () => viewWorkerJob(app, id)).catch(() => {}); }
  const cb = document.createElement('div'); app.appendChild(cb);
  casesCard(cb, { jobId: id, title: t('My cases on this job'), onlyOpen: false, after: reload }).then(() => { if (!$('[data-case]', cb)) cb.remove(); });
  $('#buy').onclick = async () => {
    if (await formDialog({ title: t('Record purchase'), submit: t('Save'), fields: [
      { name: 'amount_cents', label: t('Total amount ($)'), type: 'money', required: true },
      { name: 'description', label: t('What you bought'), required: true },
      { name: 'vendor', label: t('Where'), hint: t('Home Depot, Lowe’s…') },
      { name: 'category', label: t('Type'), type: 'select', value: 'material', options: CATS().filter(c => c.key !== 'subcontratistas').map(c => [c.key, L(c)]) },
      { name: 'date', label: t('Date'), type: 'date', required: true, value: today() },
      { name: 'receipt', label: t('Receipt photo'), type: 'photo', capture: true },
    ], onSubmit: v => api('POST', `/api/jobs/${id}/expenses`, v) })) toast(t('Purchase recorded. Thanks!'));
  };
  $$('.task[data-id]', app).forEach(el => {
    const tid = Number(el.dataset.id), x = d.tasks.find(y => y.id === tid);
    const s = $('[data-s]', el); if (s) s.onclick = () => setTaskStatus(tid, s.dataset.s, id).then(ok => { if (ok) toast(t('Updated')); reload(); });
    const p = $('[data-p]', el); if (p) p.onclick = () => upPhoto(tid);
    const dl = $('[data-dl]', el); if (dl) dl.onclick = () => delayDialog(x, reload, [j.client_name, j.address].filter(Boolean).join(', '));
    const n = $('[data-n]', el); if (n) n.onclick = async () => {
      if (await formDialog({ title: t('Note'), fields: [{ name: 'notes', label: t('Note for the owner'), type: 'textarea', value: x.notes }], onSubmit: v => api('PUT', `/api/tasks/${tid}`, v) })) reload();
    };
  });
}

// ================= CLIENTE =================
async function viewClient(app, id) {
  const jobs = await api('GET', '/api/jobs');
  if (!jobs.length) { app.innerHTML = `<div class="portal"><div class="card empty">${t('Your project will appear here soon.')}</div></div>`; return; }
  if (!id && jobs.length > 1) {
    app.innerHTML = `<div class="portal"><h1>${t('My projects')}</h1>${jobs.map(j => `<a class="card" style="display:block;color:inherit;text-decoration:none" href="#/obra/${j.id}"><b>${esc(j.address || j.client_name)}</b><div class="small muted">${statusLabel(j.status)} · ${j.progress.pct}%</div></a>`).join('')}</div>`;
    return;
  }
  const d = await api('GET', `/api/jobs/${id || jobs[0].id}`);
  const j = d.job, m = d.money, ST = TASK_STATUS();
  app.innerHTML = `<div class="portal">
    <div class="hero"><div class="muted small">${esc(typeLabel(j.project_type))}</div><h1>${esc(j.address || t('Your project'))}</h1>
      <div class="row between"><span class="pct">${d.progress.pct}%</span><span class="badge b-${j.status}">${statusLabel(j.status)}</span></div>
      <div class="bar big"><span style="width:${d.progress.pct}%"></span></div>
      <div class="muted small" style="margin-top:.5rem">${t('{a} of {b} steps complete', { a: d.progress.done, b: d.progress.total })}${j.end_date && j.status !== 'terminado' ? ' · ' + t('Estimated finish {d}', { d: fdate(j.end_date) }) : ''}</div></div>
    ${d.updates && d.updates.length ? `<div class="card"><h2>${t('Updates')}</h2><ul class="updates">${d.updates.slice(0, 8).map(u => `<li><span class="small muted">${fdate(u.created_at.slice(0, 10))}</span><div>${esc(updateText(u, LANG))}</div></li>`).join('')}</ul></div>` : ''}
    ${j.description ? `<div class="card"><h2>${t('Work to be done')}</h2><div style="white-space:pre-wrap">${esc(j.description)}</div></div>` : ''}
    <div class="card"><h2>${t('Progress')}</h2><ul class="steps">${d.tasks.map(x => `<li class="${x.status}"><span class="dot">${x.status === 'hecho' ? '✓' : ''}</span><span style="flex:1">${esc(taskTitle(x.title))}</span>
      <span class="small muted nowrap">${x.status === 'hecho' ? fdate(x.done_date) : ST[x.status]}</span></li>`).join('')}</ul></div>
    <div class="card"><h2>${t('Photos')}</h2>${d.photos.length ? `<div class="photos">${d.photos.map(p => `<figure><img src="/files/${p.id}" data-view="${p.id}" alt="" loading="lazy"><figcaption>${esc(p.caption)} ${fdate(p.created_at.slice(0, 10))}</figcaption></figure>`).join('')}</div>` : `<p class="empty">${t('Photos will be added as work progresses.')}</p>`}</div>
    <div class="card"><h2>${t('Payments')}</h2><div class="money-strip"><div><span>${t('Contract total')}</span><b>${fmt(m.contract)}</b></div><div><span>${t('Paid')}</span><b>${fmt(m.paid)}</b></div><div><span>${t('Balance')}</span><b>${fmt(m.balanceDue)}</b></div></div>
      ${d.changes.length ? `<h3 style="margin-top:1rem">${t('Change orders')}</h3><table><tbody>${d.changes.map(c => `<tr><td class="nowrap small"><b>${esc(c.code || '')}</b><br>${fdate(c.date)}</td><td>${esc(c.description_tr || c.description)}</td><td>${c.status !== 'aprobado' ? `<span class="badge b-pendiente">${t('Not started')}</span>` : c.state === 'cobrado' ? `<span class="badge b-hecho">${t('Paid')}</span>` : c.invoice_number ? `<span class="badge ${c.state === 'vencido' ? 'b-late' : 'b-pendiente'}">${t('Due')}</span>` : `<span class="badge b-hecho">${t('Approved')}</span>`}</td><td class="num">${fmt(c.price_cents)}${c.invoice_number ? `<div><a class="small" target="_blank" rel="noopener" href="/api/changes/${c.id}/pdf?lang=${LANG}">${esc(c.invoice_number)}</a></div>` : ''}</td></tr>`).join('')}</tbody></table>` : ''}
      ${d.payments.length ? `<h3 style="margin-top:1rem">${t('Payment history')}</h3><table><tbody>${d.payments.map(p => `<tr><td>${fdate(p.date)}</td><td>${esc(payLabel(p.method))}</td><td class="num">${fmt(p.amount_cents)}</td></tr>`).join('')}</tbody></table>` : ''}</div>
    ${j.warranty_until ? `<div class="card"><h2>${t('Warranty')}</h2><p>${t('Your work is covered by our 1-year warranty through {d}.', { d: `<b>${fdate(j.warranty_until)}</b>` })}</p></div>` : ''}
    <p style="text-align:center"><a class="btn primary" target="_blank" rel="noopener" href="/api/jobs/${j.id}/pdf?lang=${LANG}">📄 ${t('Download my project PDF')}</a></p>
    </div>`;
  bindPhotoViews(app);
  const qb = document.createElement('div'); $('.portal', app).insertBefore(qb, $('.portal', app).children[1]);
  await casesCard(qb, { jobId: j.id, title: '💬 ' + t('Questions and updates'), after: () => viewClient(app, id), newBtn: t('Ask a question') });
  await clientProCards(app, j, () => viewClient(app, id)).catch(e => console.error(e));
  await clientStatementCard(app, j).catch(e => console.error(e));
  await v2ClientCards(app, j);
  await clientBillingCard(app, j).catch(e => console.error(e));
  await clientDocsCard(app, j).catch(e => console.error(e));
  await clientWarrantyCard(app, j).catch(e => console.error(e));
  await clientSelectionsCard(app, j).catch(e => console.error(e));
}

// ================= CALENDARIO, AVISOS Y NOVEDADES =================
const fdateIn = (lang, s) => s ? new Date(s + 'T12:00:00').toLocaleDateString(lang === 'en' ? 'en-US' : 'es-MX', { weekday: 'short', day: 'numeric', month: 'short' }) : '';
const taskTitleIn = (lang, s) => (lang === 'en' ? TASK_EN.get(s) : TASK_ES.get(s)) || s;
const reasonIn = (lang, k) => { const r = (CAT.delayReasons || []).find(x => x.key === k); return r ? r[lang] || r.es : k; };
const dateRange = x => x.planned_end && x.planned_end !== x.planned_date ? `${fdate(x.planned_date)} → ${fdate(x.planned_end)}` : fdate(x.planned_date);
const appUrl = () => location.origin;

// Texto de una novedad para el cliente.
function updateText(u, lang) {
  let d = {}; try { d = JSON.parse(u.data || '{}'); } catch { /* */ }
  let txt = '';
  if (u.kind === 'schedule') {
    txt = tl(lang, '“{task}” was moved from {old} to {new}.', { task: taskTitleIn(lang, d.task), old: fdateIn(lang, d.old) || '—', new: fdateIn(lang, d.new) });
    if (d.moved) txt += ' ' + tl(lang, '{n} following steps were also adjusted.', { n: d.moved });
    if (d.end_date) txt += ' ' + tl(lang, 'New estimated finish date: {d}.', { d: fdateIn(lang, d.end_date) });
  } else if (u.kind === 'change_order') {
    txt = tl(lang, 'Change order approved: {x} ({m}).', { x: d.description, m: fmt(d.price) });
  } else if (u.kind === 'status') {
    if (d.status === 'activo') txt = tl(lang, 'Your project has started!') + (d.end_date ? ' ' + tl(lang, 'Estimated finish date: {d}.', { d: fdateIn(lang, d.end_date) }) : '');
    if (d.status === 'terminado') txt = tl(lang, 'Your project is complete. Warranty through {d}.', { d: fdateIn(lang, d.warranty_until) });
    if (d.status === 'inspeccion') txt = tl(lang, '✅ Inspection passed: {x}.', { x: taskTitleIn(lang, d.name) }) + ((d.next || []).length ? ' ' + tl(lang, 'Next: {n}{d}.', { n: d.next.map(x => taskTitleIn(lang, x)).join(', '), d: d.next_date ? ' (' + fdateIn(lang, d.next_date) + ')' : '' }) : '');
  }
  const note = ((lang === LANG ? u.note_tr : u.note_client) || u.note || '').trim();
  return [txt, note && note + (/[.!?]$/.test(note) ? '' : '.')].filter(Boolean).join(' ');
}

// Mensajes listos para WhatsApp / texto, en el idioma de quien los recibe.
function noticeMessage(n) {
  const lang = (n.to && n.to.lang) || 'es';
  const v = { name: n.to ? n.to.name.split(' ')[0] : '', task: taskTitleIn(lang, n.task_title), place: n.address || n.client_name, date: fdateIn(lang, n.new_date), reason: reasonIn(lang, n.reason) };
  let m = n.kind === 'moved' ? tl(lang, 'Hi {name}: due to a change on the job, “{task}” ({place}) was moved to {date}.', v)
    : n.new_date ? tl(lang, 'Hi {name}: Elevated Exteriors moved “{task}” ({place}) to {date}. Reason: {reason}.', v)
      : tl(lang, 'Hi {name}: Elevated Exteriors paused “{task}” ({place}). Reason: {reason}. The new date is to be decided.', v);
  if (n.note) m += ' ' + n.note.trim() + (/[.!?]$/.test(n.note.trim()) ? '' : '.');
  return m + ' ' + (n.new_date ? tl(lang, 'Please confirm, or reply in the app with the date you can come back: {url}', { url: appUrl() })
    : tl(lang, 'Please reply in the app with the date you can come back: {url}', { url: appUrl() }));
}
function clientMessage(client, row) {
  const lang = client.lang || 'en';
  let m = tl(lang, 'Hi {name}, this is Elevated Exteriors.', { name: (client.name || '').split(' ')[0] }) + ' ' + updateText(row, lang);
  if (client.hasPortal) m += ' ' + tl(lang, 'See the details in your portal: {url}', { url: appUrl() });
  return m;
}
const smsPhone = p => { const d = phoneDigits(p); return d ? '+' + d : ''; };
const phoneDigits = p => { let d = String(p || '').replace(/\D/g, ''); if (d.length === 10) d = '1' + d; return d; };
function sendButtons(phone, text, email, subject) {
  const d = phoneDigits(phone), body = encodeURIComponent(text);
  const b = [];
  if (d && BOSS() && typeof SMSST !== 'undefined' && SMSST.enabled) b.push(`<button class="sm primary" data-smsapp data-phone="+${d}" data-text="${esc(text)}">💬 ${t('Text from the app')}</button>`);
  if (d) b.push(`<a class="btn sm ${BOSS() && typeof SMSST !== 'undefined' && SMSST.enabled ? '' : 'primary'}" target="_blank" rel="noopener" href="https://wa.me/${d}?text=${body}">WhatsApp</a>`,
    `<a class="btn sm" href="sms:+${d}?&body=${body}">${t('Text message')}</a>`);
  if (email) b.push(`<a class="btn sm" href="mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject || 'Elevated Exteriors')}&body=${body}">Email</a>`);
  if (!b.length) b.push(`<span class="small muted">${t('No phone or email on file')}</span>`);
  b.push(`<button class="sm" data-copy="${esc(text)}">${t('Copy')}</button>`);
  return b.join(' ');
}
// Ventana para mandar los avisos por WhatsApp / texto / email.
function shareDialog(res) {
  const items = [];
  for (const n of res.notices || []) {
    items.push(`<div class="share-item"><b>${esc(n.to ? n.to.name : '')}</b> <span class="small muted">· ${t('Sub / worker')} · ${n.to && n.to.lang === 'en' ? 'English' : 'Español'}</span>
      <p class="small msg">${esc(noticeMessage(n))}</p><div class="row">${sendButtons(n.to && n.to.phone, noticeMessage(n))}</div></div>`);
  }
  if (res.clientUpdateRow && res.client) {
    const m = clientMessage(res.client, res.clientUpdateRow);
    items.push(`<div class="share-item"><b>${esc(res.client.name)}</b> <span class="small muted">· ${t('Client')} · ${res.client.lang === 'en' ? 'English' : 'Español'}</span>
      ${res.client.hasPortal ? `<div class="small pos">✓ ${t('It\'s already in the client\'s portal.')}</div>` : `<div class="small muted">${t('The client has no portal access: send it by message.')}</div>`}
      <p class="small msg">${esc(m)}</p><div class="row">${sendButtons(res.client.phone, m, res.client.email)}</div></div>`);
  }
  if (!items.length) return;
  const d = document.createElement('dialog');
  d.innerHTML = `<form method="dialog"><h2>${t('Notify people')}</h2>
    <p class="small muted">${t('The notices are already in each person\'s app. To make sure they see them, also send them by message from your phone.')}</p>
    ${items.join('')}<div class="foot"><button class="primary" type="submit">${t('Done')}</button></div></form>`;
  document.body.appendChild(d);
  $$('[data-copy]', d).forEach(b => { b.onclick = async e => { e.preventDefault(); try { await navigator.clipboard.writeText(b.dataset.copy); toast(t('Copied')); } catch { toast(t('Could not copy'), true); } }; });
  d.addEventListener('close', () => d.remove());
  d.showModal();
}
function shareIfClient(r) { if (r && r.clientUpdateRow) shareDialog({ notices: [], clientUpdateRow: r.clientUpdateRow, client: r.client }); }

const reasonOptions = () => (CAT.delayReasons || []).filter(r => r.key !== 'tarea_anterior').map(r => [r.key, L(r)]);

// Dueño: reprogramar una tarea / avisar atraso.
async function rescheduleDialog(task, after) {
  let res;
  const who = task.assignee_name;
  const ok = await formDialog({
    title: t('Reschedule: {x}', { x: taskTitle(task.title) }),
    intro: `<p class="small muted">${t('Current date')}: <b>${task.planned_date ? esc(dateRange(task)) : t('no date')}</b>${who ? ' · ' + t('Assigned to {x}', { x: esc(who) }) : ''}</p>`,
    submit: t('Save and notify'),
    fields: [
      { name: 'new_date', label: t('New date'), type: 'date', value: '', hint: t('Leave it blank if you don\'t know yet: the sub will propose the date they can come back.') },
      { name: 'new_end', label: t('Until (if it takes several days)'), type: 'date', value: '' },
      { name: 'reason', label: t('Reason'), type: 'select', value: 'inspeccion', options: reasonOptions() },
      { name: 'note', label: t('Note for the sub (the client does not see it)'), type: 'textarea', value: '' },
      { name: 'cascade', label: t('Also move the following tasks by the same number of days'), type: 'check', value: true },
      { name: 'move_end', label: t('Also move the job\'s estimated end date'), type: 'check', value: true },
      { name: 'notify_sub', label: who ? t('Notify {x} and ask them to confirm', { x: who }) : t('Notify the person in charge (this task has no one assigned)'), type: 'check', value: !!task.assignee_id },
      { name: 'notify_moved', label: t('Also notify the subs of tasks that move'), type: 'check', value: true },
      { name: 'inform_client', label: t('Inform the client of the change'), type: 'check', value: true },
      { name: 'client_note', label: t('Message for the client (optional)'), type: 'textarea', value: '', hint: t('The client sees the date change and this message, never the internal reason.') },
    ],
    onSubmit: async v => { res = await api('POST', `/api/tasks/${task.id}/reschedule`, v); },
  });
  if (!ok) return;
  toast(t('Calendar updated'));
  if (after) after();
  shareDialog(res);
}

// Dueño: aceptar la fecha que propuso el sub.
async function acceptDialog(n, after) {
  let res;
  const ok = await formDialog({
    title: t('Accept {x}\'s date', { x: n.to ? n.to.name : '' }),
    intro: `<p>${t('“{task}” moves to {d}.', { task: esc(taskTitle(n.task_title)), d: `<b>${fdate(n.response_date)}</b>` })}</p>`,
    submit: t('Accept date'),
    fields: [
      { name: 'cascade', label: t('Also move the following tasks by the same number of days'), type: 'check', value: true },
      { name: 'move_end', label: t('Also move the job\'s estimated end date'), type: 'check', value: true },
      { name: 'notify_moved', label: t('Also notify the subs of tasks that move'), type: 'check', value: true },
      { name: 'inform_client', label: t('Inform the client of the change'), type: 'check', value: true },
      { name: 'client_note', label: t('Message for the client (optional)'), type: 'textarea', value: '' },
    ],
    onSubmit: async v => { res = await api('POST', `/api/notices/${n.id}/accept`, v); },
  });
  if (!ok) return;
  toast(t('Calendar updated'));
  if (after) after();
  shareDialog(res);
}

// Trabajador: después de pedir un cambio, le ofrece mandarlo a los dueños por WhatsApp / texto.
async function shareToOwners(req) {
  let owners = [];
  try { owners = (await api('GET', '/api/contacts/owners')).filter(o => o.phone); } catch { return; }
  if (!owners.length) return;
  const msg = lang => {
    const v = { who: ME.name, task: taskTitleIn(lang, req.title), place: req.place || '', d: fdateIn(lang, req.date), reason: reasonIn(lang, req.reason) };
    let m = tl(lang, '{who} is asking to change the date of “{task}” ({place}): can come back on {d}. Reason: {reason}.', v);
    if (req.note) m += ' ' + req.note.trim() + (/[.!?]$/.test(req.note.trim()) ? '' : '.');
    return m + ' ' + tl(lang, 'Approve it in the app: {url}', { url: appUrl() });
  };
  const d = document.createElement('dialog');
  d.innerHTML = `<form method="dialog"><h2>${t('Notify the owners')}</h2>
    <p class="small muted">${t('Your request is already in the app. The calendar won\'t change until an owner approves it. So they see it quickly, also send them a message:')}</p>
    ${owners.map(o => `<div class="share-item"><b>${esc(o.name)}</b><p class="small msg">${esc(msg(o.lang))}</p><div class="row">${sendButtons(o.phone, msg(o.lang))}</div></div>`).join('')}
    <div class="foot"><button class="primary" type="submit">${t('Done')}</button></div></form>`;
  document.body.appendChild(d);
  $$('[data-copy]', d).forEach(b => { b.onclick = async e => { e.preventDefault(); try { await navigator.clipboard.writeText(b.dataset.copy); toast(t('Copied')); } catch { toast(t('Could not copy'), true); } }; });
  d.addEventListener('close', () => d.remove());
  d.showModal();
}

// Trabajador: avisar que se atrasa en su tarea.
async function delayDialog(x, after, place) {
  let sent;
  if (await formDialog({ title: t('Request date change: {x}', { x: taskTitle(x.title) }), submit: t('Send request'),
    intro: `<p class="small muted">${t('The owner receives your request and approves it. Once approved, the app changes the date automatically.')}</p>`, fields: [
    { name: 'date', label: t('What day can you come back?'), type: 'date', required: true },
    { name: 'reason', label: t('Reason'), type: 'select', value: 'sub', options: reasonOptions() },
    { name: 'note', label: t('Note for the owner'), type: 'textarea' },
  ], onSubmit: async v => { await api('POST', `/api/tasks/${x.id}/delay`, v); sent = v; } })) {
    toast(t('Request sent to the owner')); if (after) after();
    shareToOwners({ ...sent, title: x.title, place: place || [x.client_name, x.address].filter(Boolean).join(', ') });
  }
}

function noticeLine(n) {
  const v = { task: esc(taskTitle(n.task_title)), place: esc(n.client_name), who: esc(n.to ? n.to.name : ''), d: fdate(n.response_date), nd: fdate(n.new_date) };
  return v;
}
// Dueño: respuestas de subs y avisos esperando respuesta.
async function ownerNoticesCard(box, refresh, opts = {}) {
  const list = await api('GET', '/api/notices');
  // v2.47: on "To review" only the replies that need an answer (opts.ids)
  const only = opts.ids ? new Set(opts.ids) : null;
  const replied = list.filter(n => n.status === 'respondido' && (!only || only.has(n.id))), waiting = only ? [] : list.filter(n => n.status === 'enviado');
  const recent = only ? [] : list.filter(n => n.status === 'cerrado' && n.resolution === 'confirmado').slice(0, 5);
  if (!replied.length && !waiting.length && !recent.length) { box.remove(); return; }
  box.className = 'card notices';
  box.innerHTML = `<h2>📅 ${t('Calendar: notices to subs')}</h2>
    ${replied.map(n => { const v = noticeLine(n); return `<div class="notice reply" data-id="${n.id}">
      <div>${n.kind === 'worker' ? t('{who} reports a delay on “{task}” ({place}). Can come back on {d}.', v) : t('{who} can come back to “{task}” ({place}) on {d}.', v)}
      <div class="small muted">${t('Reason')}: ${esc(reasonIn(LANG, n.reason))}${n.response_note ? ' · “' + trx(n.response_note, n.response_note_tr, n.response_note_from, { inline: true }) + '”' : ''}</div></div>
      <div class="row"><button class="sm primary" data-acc>${t('Accept date')}</button><button class="sm" data-cl>${t('Dismiss')}</button></div></div>`; }).join('')}
    ${waiting.map(n => { const v = noticeLine(n); return `<div class="notice wait" data-id="${n.id}">
      <div>${t('Waiting for {who} to reply: “{task}” ({place})', v)} ${n.new_date ? `→ ${v.nd}` : `· <i>${t('date to be decided')}</i>`}</div>
      <div class="row"><button class="sm" data-rs>${t('Resend')}</button><button class="sm" data-cl>${t('Close')}</button></div></div>`; }).join('')}
    ${recent.map(n => { const v = noticeLine(n); return `<div class="notice ok small">✓ ${t('{who} confirmed “{task}” ({place}) for {d}.', v)}</div>`; }).join('')}`;
  $$('.notice[data-id]', box).forEach(el => {
    const n = list.find(x => x.id === Number(el.dataset.id));
    const acc = $('[data-acc]', el); if (acc) acc.onclick = () => acceptDialog(n, refresh);
    const rs = $('[data-rs]', el); if (rs) rs.onclick = () => shareDialog({ notices: [n] });
    const cl = $('[data-cl]', el); if (cl) cl.onclick = () => act(() => api('POST', `/api/notices/${n.id}/close`), t('Closed')).then(async () => { ME.pending = (await api('GET', '/api/status')).user.pending; renderNav(); refresh(); });
  });
}

// Trabajador: avisos que debe contestar.
async function workerNoticesCard(box, refresh) {
  const list = await api('GET', '/api/notices');
  const open = list.filter(n => n.status === 'enviado'), mine = list.filter(n => n.status === 'respondido'), closed = list.filter(n => n.status === 'cerrado' && ['aceptado', 'descartado'].includes(n.resolution)).slice(0, 4);
  if (!open.length && !mine.length && !closed.length) { box.remove(); return; }
  box.className = 'card notices';
  box.innerHTML = `<h2>📅 ${t('Schedule change notices')}</h2>
    ${open.map(n => { const v = noticeLine(n); return `<div class="notice reply" data-id="${n.id}">
      <div><b>${v.task}</b> · ${v.place}${n.address ? ' · ' + esc(n.address) : ''}
        <div>${n.new_date ? t('New date: {nd}', v) : `<i>${t('Date to be decided: tell us when you can come back')}</i>`}</div>
        <div class="small muted">${t('Reason')}: ${esc(reasonIn(LANG, n.reason))}${n.note ? ' · “' + trx(n.note, n.note_tr, n.note_from, { inline: true }) + '”' : ''}</div></div>
      <div class="row">${n.new_date ? `<button class="sm primary" data-ok>${t('I confirm')}</button>` : ''}<button class="sm ${n.new_date ? '' : 'primary'}" data-pr>${t('Propose another date')}</button></div></div>`; }).join('')}
    ${mine.map(n => { const v = noticeLine(n); return `<div class="notice wait small">${t('You proposed coming back to “{task}” on {d}. Waiting for the owner.', v)}</div>`; }).join('')}
    ${closed.map(n => { const v = noticeLine(n); return `<div class="notice ok small">${n.resolution === 'aceptado' ? '✓ ' + t('Accepted: “{task}” is set for {d}.', v) : t('The owner did not accept the change for “{task}”. Check your calendar.', v)}</div>`; }).join('')}`;
  const done = async () => { ME.pending = (await api('GET', '/api/status')).user.pending; renderNav(); refresh(); };
  $$('.notice[data-id]', box).forEach(el => {
    const n = list.find(x => x.id === Number(el.dataset.id));
    const ok = $('[data-ok]', el); if (ok) ok.onclick = () => act(() => api('POST', `/api/notices/${n.id}/respond`, { action: 'confirm' }), t('Thanks! Date confirmed')).then(done);
    $('[data-pr]', el).onclick = async () => {
      if (await formDialog({ title: t('What day can you come back?'), submit: t('Send'), fields: [
        { name: 'date', label: t('Date you can come back'), type: 'date', required: true },
        { name: 'note', label: t('Note for the owner'), type: 'textarea' },
      ], onSubmit: async v => { await api('POST', `/api/notices/${n.id}/respond`, { action: 'propose', ...v }); n._sent = v; } })) {
        toast(t('Reply sent')); done();
        shareToOwners({ ...n._sent, title: n.task_title, reason: n.reason, place: [n.client_name, n.address].filter(Boolean).join(', ') });
      }
    };
  });
}

// Dueño: novedades que ve el cliente en su portal.
async function clientUpdatesCard(box, jobId) {
  const r = await api('GET', `/api/jobs/${jobId}/updates`);
  box.className = 'card'; box.style.marginTop = '1rem';
  box.innerHTML = `<div class="row between"><h2>${t('Updates for the client')}</h2><button class="sm primary" id="nmsg">${t('+ Message to client')}</button></div>
    <p class="small muted">${t('Authorized changes (dates, approved change orders, job start and finish) are added automatically and the client sees them in their portal.')}</p>
    ${r.updates.length ? `<ul class="updates">${r.updates.map(u => `<li data-id="${u.id}"><span class="small muted">${fdate(u.created_at.slice(0, 10))}</span>
      <div style="flex:1">${esc(updateText(u, LANG))}</div><span class="nowrap"><button class="sm" data-sh>${t('Send')}</button><button class="sm danger" data-del>✕</button></span></li>`).join('')}</ul>`
    : `<p class="empty">${t('No updates yet.')}</p>`}`;
  $('#nmsg').onclick = async () => {
    let res;
    if (await formDialog({ title: t('Message to client'), fields: [{ name: 'note', label: t('Message'), type: 'textarea', required: true }],
      onSubmit: async v => { res = await api('POST', `/api/jobs/${jobId}/updates`, v); } })) {
      clientUpdatesCard(box, jobId); shareDialog({ notices: [], clientUpdateRow: res.row, client: res.client });
    }
  };
  $$('li[data-id]', box).forEach(li => {
    const u = r.updates.find(x => x.id === Number(li.dataset.id));
    $('[data-sh]', li).onclick = () => shareDialog({ notices: [], clientUpdateRow: u, client: r.client });
    $('[data-del]', li).onclick = async () => { if (await confirmDialog(t('Remove this update from the client\'s portal?'))) act(() => api('DELETE', `/api/updates/${u.id}`), t('Deleted')).then(() => clientUpdatesCard(box, jobId)); };
  });
}

// Calendario: vista por mes, semana o día (se recuerda la última que eligió).
async function viewCalendar(app) {
  const now = today();
  const iso = d => d.toISOString().slice(0, 10);
  const D = s => new Date(s + 'T00:00:00Z');
  const add = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  let mode = viewCalendar.mode; if (!mode) { try { mode = localStorage.getItem('ee_calview'); } catch { /* */ } }
  if (!['mes', 'semana', 'dia'].includes(mode)) mode = matchMedia('(max-width: 760px)').matches ? 'semana' : 'mes';
  const cur = viewCalendar.d || now;
  const ym = cur.slice(0, 7);
  const [y, m] = ym.split('-').map(Number);
  let start, end;
  if (mode === 'mes') {
    const first = new Date(Date.UTC(y, m - 1, 1)), last = new Date(Date.UTC(y, m, 0));
    start = add(iso(first), -first.getUTCDay()); end = add(iso(last), 6 - last.getUTCDay());
  } else if (mode === 'semana') { start = add(cur, -D(cur).getUTCDay()); end = add(start, 6); }
  else { start = end = cur; }
  // v2.38: cada quien puede ver "Mi calendario" (solo lo suyo). La app recuerda lo que escogió.
  if (viewCalendar.user === undefined) { try { viewCalendar.user = localStorage.getItem('ee_calwho_' + ME.id) || ''; } catch { viewCalendar.user = ''; } }
  const who = viewCalendar.user === 'me' ? String(ME.id) : (viewCalendar.user || '');
  const [rows, users] = await Promise.all([
    api('GET', `/api/calendar?from=${start}&to=${end}${who ? '&user=' + who : ''}`),
    BOSS() ? api('GET', '/api/users') : Promise.resolve([]),
  ]);
  const byDay = {};
  for (const r of rows) {
    const s0 = r.planned_date, e = r.planned_end && r.planned_end > s0 ? r.planned_end : s0;
    let d = s0 < start ? start : s0, k = 0;
    while (d <= e && d <= end && k++ < 62) { (byDay[d] = byDay[d] || []).push(r); d = add(d, 1); }
  }
  const late = r => r.status !== 'hecho' && (r.planned_end || r.planned_date) < now;
  const chip = r => `<button class="chip s-${r.status} ${late(r) ? 'late' : ''}" data-t="${r.id}" title="${esc(taskTitle(r.title))} — ${esc(r.client_name)}">
    ${r.open_notices ? '⏳ ' : ''}${esc(taskTitle(r.title))}<span>${esc(r.client_name)}${BOSS() && r.assignee_name ? ' · ' + esc(r.assignee_name) : ''}</span></button>`;
  const ST = { pendiente: t('Not started'), en_progreso: t('In progress'), hecho: t('Done#hecho') };
  const card = r => `<button class="dcard s-${r.status} ${late(r) ? 'late' : ''}" data-t="${r.id}"><div class="row between"><b>${r.open_notices ? '⏳ ' : ''}${esc(taskTitle(r.title))}</b>
      <span class="badge b-${r.status}">${late(r) ? t('Late') : ST[r.status] || ''}</span></div>
    <div>${esc(r.client_name)}${r.address ? ` · <span class="muted">${esc(r.address)}</span>` : ''}</div>
    <div class="small muted">${esc(dateRange(r))}${r.assignee_name ? ' · 👷 ' + esc(r.assignee_name) : ` · ${t('Unassigned')}`}</div></button>`;
  const cap = x => x.charAt(0).toUpperCase() + x.slice(1);
  const loc = LANG === 'en' ? 'en-US' : 'es-MX';
  const fmtD = (s, o) => D(s).toLocaleDateString(loc, { timeZone: 'UTC', ...o });
  const title = mode === 'mes' ? cap(fmtD(cur.slice(0, 7) + '-01', { month: 'long', year: 'numeric' }))
    : mode === 'semana' ? `${fmtD(start, { day: 'numeric', month: 'short' })} – ${fmtD(end, { day: 'numeric', month: 'short', year: 'numeric' })}`
    : cap(fmtD(cur, { weekday: 'long', day: 'numeric', month: 'long' }));
  const wd = [...Array(7)].map((_, i) => new Date(Date.UTC(2026, 10, 1 + i)).toLocaleDateString(loc, { weekday: 'short', timeZone: 'UTC' }));
  const days = []; for (let d = start; d <= end; d = add(d, 1)) days.push(d);
  const workers = users.filter(u => ['worker', 'owner', 'pm', 'admin', 'sales'].includes(u.role) && u.active && u.id !== ME.id && !u.is_agent);
  const L = { mes: [t('Previous month'), t('Next month')], semana: [t('Previous week'), t('Next week')], dia: [t('Previous day'), t('Next day')] }[mode];
  let body;
  if (mode === 'mes') body = `<div class="cal">${wd.map(w => `<div class="cal-h">${esc(w)}</div>`).join('')}
      ${days.map(d => `<div class="cal-d ${d.slice(0, 7) !== ym ? 'out' : ''} ${d === now ? 'today' : ''}"><a href="#" class="num" data-day="${d}">${Number(d.slice(8))}</a>${(byDay[d] || []).map(chip).join('')}</div>`).join('')}</div>
    <div class="agenda">${days.filter(d => d.slice(0, 7) === ym && byDay[d]).map(d => `<div class="ag-day ${d === now ? 'today' : ''}"><a href="#" class="ag-date" data-day="${d}">${esc(cap(fdateIn(LANG, d)))}</a>${byDay[d].map(chip).join('')}</div>`).join('')
      || `<p class="empty">${t('No tasks scheduled this month.')}</p>`}</div>`;
  else if (mode === 'semana') body = `<div class="cal-week">${days.map(d => `<div class="cw-d ${d === now ? 'today' : ''}"><a href="#" class="cw-h" data-day="${d}"><span>${esc(cap(fmtD(d, { weekday: 'short' })))}</span><b>${Number(d.slice(8))}</b></a>
      <div class="cw-items">${(byDay[d] || []).map(chip).join('') || `<div class="cw-empty small muted">—</div>`}</div></div>`).join('')}</div>`;
  else body = `<div class="cal-day">${(byDay[cur] || []).map(card).join('') || `<p class="empty">${t('No tasks scheduled this day.')}</p>`}</div>`;
  app.innerHTML = `<div class="row between wrap"><h1 style="margin:0">${esc(title)}</h1>
    <div class="row wrap calnav"><div class="seg" role="group">${[['dia', t('Day')], ['semana', t('Week')], ['mes', t('Month')]].map(([k, l]) => `<button class="${k === mode ? 'on' : ''}" data-mode="${k}" aria-pressed="${k === mode}">${l}</button>`).join('')}</div>
      <span class="row" style="gap:.4rem"><button id="prev" aria-label="${L[0]}">←</button><button id="tod">${t('Today')}</button><button id="next" aria-label="${L[1]}">→</button></span></div></div>
    ${BOSS() ? `<div class="row" style="margin:.75rem 0"><select id="who" style="width:auto"><option value="">${t('Everyone')}</option><option value="me" ${viewCalendar.user === 'me' ? 'selected' : ''}>📌 ${t('My calendar')}</option>${workers.map(w => `<option value="${w.id}" ${viewCalendar.user !== 'me' && String(w.id) === String(who) ? 'selected' : ''}>${esc(w.name)}${w.role !== 'worker' ? ' · ' + esc(ROLE()[w.role] || w.role) : ''}</option>`).join('')}</select>
      <span class="small muted">${t('Tap a task to reschedule it or report a delay.')}</span></div>`
      : `<p class="small muted">${t('Your scheduled tasks. Tap one to report if you\'ll be late.')}</p>`}
    ${mode === 'dia' ? '' : `<div class="legend small"><span class="chip s-pendiente">${t('Not started')}</span><span class="chip s-en_progreso">${t('In progress')}</span><span class="chip s-hecho">${t('Done#hecho')}</span><span class="chip late">${t('Late')}</span><span>⏳ ${t('waiting for reply')}</span></div>`}
    ${body}`;
  const go = (d, md = mode) => { viewCalendar.d = d; viewCalendar.mode = md; try { localStorage.setItem('ee_calview', md); } catch { /* */ } viewCalendar(app); };
  const step = k => mode === 'mes' ? go(iso(new Date(Date.UTC(y, m - 1 + k, 1)))) : go(add(cur, k * (mode === 'semana' ? 7 : 1)));
  $('#prev').onclick = () => step(-1); $('#next').onclick = () => step(1);
  $('#tod').onclick = () => go(now);
  $$('[data-mode]', app).forEach(b => { b.onclick = () => go(cur, b.dataset.mode); });
  $$('[data-day]', app).forEach(a => { a.onclick = e => { e.preventDefault(); go(a.dataset.day, 'dia'); }; });
  if ($('#who')) $('#who').onchange = e => { viewCalendar.user = e.target.value; try { localStorage.setItem('ee_calwho_' + ME.id, e.target.value); } catch { /* */ } viewCalendar(app); };
  const reload = () => viewCalendar(app);
  $$('[data-t]', app).forEach(b => {
    b.onclick = async () => {
      const r = rows.find(x => x.id === Number(b.dataset.t));
      if (BOSS()) {
        const ch = await formDialog({ title: taskTitle(r.title), intro: `<p>${esc(r.client_name)} · ${esc(dateRange(r))}${r.assignee_name ? ' · 👷 ' + esc(r.assignee_name) : ''}</p>`,
          fields: [{ name: 'go', label: t('What do you want to do?'), type: 'select', value: 'rs', options: [['rs', t('Reschedule / report delay')], ['job', t('Open the job')]] }],
          submit: t('Continue'), onSubmit: async () => {} });
        if (!ch) return;
        if (ch.go === 'job') location.hash = `#/obra/${r.job_id}`; else rescheduleDialog(r, reload);
      } else if (r.status !== 'hecho') delayDialog(r, reload);
      else location.hash = `#/obra/${r.job_id}`;
    };
  });
}

// ================= ESTIMADOS E INVOICES DE SUBS =================
const DOC_STATUS = () => ({ enviado: t('To review'), aceptado: t('Accepted'), aprobado: t('Approved'), rechazado: t('Rejected') });
const docKind = (type, lang = LANG) => type === 'estimate' ? tl(lang, 'Estimate') : type === 'change_order' ? 'Change order' : 'Invoice';
const pdfLink = d => `/api/docs/${d.id}/pdf?lang=${LANG}`;
const waitingOther = d => d.approvals_needed > 1 && ((d.unlock === 'pedido' && d.unlock_ok.length) || (d.prev && d.corr_ok.length));
const iApproved = d => (d.unlock === 'pedido' && d.unlock_ok.includes(ME.id)) || (d.prev && d.status === 'enviado' && d.corr_ok.includes(ME.id));
const docBadge = d => waitingOther(d) ? `<span class="badge b-cotizado">${t('1 owner missing')}</span>` : d.unlock === 'pedido' ? `<span class="badge b-cotizado">${t('Asking permission to correct')}</span>` : d.prev ? `<span class="badge b-cotizado">${t('Correction to review')}</span>` : d.type === 'invoice' && d.status === 'aprobado'
  ? (d.paid_at ? `<span class="badge b-hecho">${t('Paid')}</span>` : d.paid_cents ? `<span class="badge b-en_progreso">${t('Partial payment: {a} of {b}', { a: fmt(d.paid_cents), b: fmt(d.total_cents) })}</span>` : `<span class="badge b-en_progreso">${t('Approved: to pay')}</span>`)
  : `<span class="badge ${{ enviado: 'b-cotizado', aceptado: 'b-hecho', rechazado: 'b-rechazado' }[d.status] || ''}">${DOC_STATUS()[d.status]}</span>`;

// v2.38: "modo escáner" para tickets y documentos. Después de la foto: recorta el fondo (mesa, mano, carro),
// pasa a blanco y negro con buen contraste y la achica. Queda como una hoja escaneada, se lee igual o mejor
// y pesa mucho menos (unos 100–250 KB en vez de 0.5–1 MB).
function scanImage(file, max = 1700, quality = 0.72) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) return reject(new Error(t('Choose an image (photo)')));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      try {
        // 1) Versión chica para encontrar la hoja (la parte clara).
        const sw = 240, ss = sw / Math.max(img.width, img.height), w0 = Math.max(1, Math.round(img.width * ss)), h0 = Math.max(1, Math.round(img.height * ss));
        const sc = document.createElement('canvas'); sc.width = w0; sc.height = h0;
        const sx = sc.getContext('2d', { willReadFrequently: true }); sx.drawImage(img, 0, 0, w0, h0);
        const sd = sx.getImageData(0, 0, w0, h0).data, lum = new Float32Array(w0 * h0);
        for (let i = 0; i < w0 * h0; i++) lum[i] = 0.299 * sd[i * 4] + 0.587 * sd[i * 4 + 1] + 0.114 * sd[i * 4 + 2];
        const sorted = Array.from(lum).sort((a, b) => a - b), paper = sorted[Math.floor(sorted.length * 0.9)];
        const thr = Math.max(90, paper * 0.72);
        const rowOk = y => { let n = 0; for (let x = 0; x < w0; x++) if (lum[y * w0 + x] > thr) n++; return n / w0 > 0.25; };
        const colOk = x => { let n = 0; for (let y = 0; y < h0; y++) if (lum[y * w0 + x] > thr) n++; return n / h0 > 0.25; };
        let top = 0, bot = h0 - 1, left = 0, right = w0 - 1;
        while (top < bot && !rowOk(top)) top++; while (bot > top && !rowOk(bot)) bot--;
        while (left < right && !colOk(left)) left++; while (right > left && !colOk(right)) right--;
        // Si lo que queda es muy chico, no se recorta (mejor toda la foto que perder parte del ticket).
        if ((right - left + 1) * (bot - top + 1) < w0 * h0 * 0.18) { top = 0; left = 0; bot = h0 - 1; right = w0 - 1; }
        const m = 4; top = Math.max(0, top - m); left = Math.max(0, left - m); bot = Math.min(h0 - 1, bot + m); right = Math.min(w0 - 1, right + m);
        const cx = left / ss, cy = top / ss, cw = (right - left + 1) / ss, ch = (bot - top + 1) / ss;
        // 2) Recorte a buen tamaño, en grises, con contraste (lo oscuro más oscuro, el papel blanco).
        const scale = Math.min(1, max / Math.max(cw, ch));
        const c = document.createElement('canvas'); c.width = Math.round(cw * scale); c.height = Math.round(ch * scale);
        const cx2 = c.getContext('2d', { willReadFrequently: true }); cx2.drawImage(img, cx, cy, cw, ch, 0, 0, c.width, c.height);
        const id = cx2.getImageData(0, 0, c.width, c.height), d = id.data, hist = new Uint32Array(256);
        for (let i = 0; i < d.length; i += 4) { const g = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) | 0; d[i] = g; hist[g]++; }
        const n = d.length / 4; let acc = 0, lo = 0, hi = 255;
        for (let g = 0; g < 256; g++) { acc += hist[g]; if (acc > n * 0.02) { lo = g; break; } }
        acc = 0; for (let g = 255; g >= 0; g--) { acc += hist[g]; if (acc > n * 0.25) { hi = g; break; } }
        if (hi - lo < 40) { lo = Math.max(0, lo - 20); hi = Math.min(255, hi + 20); }
        const k = 255 / Math.max(1, hi - lo);
        for (let i = 0; i < d.length; i += 4) { let v = (d[i] - lo) * k; v = v < 0 ? 0 : v > 255 ? 255 : v; d[i] = d[i + 1] = d[i + 2] = v; }
        cx2.putImageData(id, 0, 0);
        URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', quality));
      } catch (e) { URL.revokeObjectURL(url); compressImage(file, 2000, 0.85).then(resolve, reject); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(t('Could not read the image'))); };
    img.src = url;
  });
}
// Lee un archivo (foto o PDF) para mandarlo. Con scan=true (tickets, invoices) la foto va en modo escáner.
function readDocFile(file, scan = false) {
  if (!file) return Promise.resolve(null);
  if (/^image\//.test(file.type)) return scan ? scanImage(file) : compressImage(file, 2000, 0.85);
  // v2.39.5: desde Google Drive o Archivos el teléfono a veces no dice que es PDF: se reconoce por el nombre.
  const isPdf = file.type === 'application/pdf' || (/\.pdf$/i.test(file.name || '') && (!file.type || /octet-stream|x-pdf|download/i.test(file.type)));
  if (!isPdf) return Promise.reject(new Error(t('Use a photo or a PDF')));
  if (file.size > 8 * 1024 * 1024) return Promise.reject(new Error(t('The PDF is too large (8 MB max)')));
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).replace(/^data:[^;,]*;base64,/, 'data:application/pdf;base64,')); r.onerror = () => rej(new Error(t('Could not read the file'))); r.readAsDataURL(file); });
}

// Ventana para crear / corregir un estimado o invoice, con renglones.
async function docDialog({ type, jobs, jobId, doc, fromEst, after, asOwner }) {
  const isInv = type === 'invoice';
  const decided = doc && ['aceptado', 'aprobado'].includes(doc.status);
  const isCO = type === 'change_order';
  const lines = doc ? doc.lines.map(l => ({ ...l })) : fromEst && !isCO ? fromEst.lines.map((l, i) => ({ ...l, src: `e:${fromEst.id}:${i}` })) : [{ desc: '', qty: 1, unit_cents: 0 }];
  // v2.48: on a sub's invoice each line can pick what it bills: what he quoted, or a line item of his trade
  const pickOpts = isInv && ME.role === 'worker' && !asOwner && (!doc || ['enviado', 'rechazado'].includes(doc.status) || decided);
  let OPT = { quoted: [], line_items: [] };
  const d = document.createElement('dialog');
  const jobSel = doc || fromEst ? `<input type="hidden" name="job_id" value="${(doc || fromEst).job_id}"><p><b>${esc((doc || fromEst).client_name)}</b> · ${esc((doc || fromEst).address || '')}</p>`
    : `<div class="field full"><label>${t('Job')} *</label><select name="job_id">${jobs.map(j => `<option value="${j.id}" ${j.id === jobId ? 'selected' : ''}>${esc(j.client_name)}${j.address ? ' — ' + esc(j.address) : ''}</option>`).join('')}</select></div>`;
  const corrNote = !doc ? '' : asOwner ? (decided && doc.approvals_needed > 1 ? t('It\'s over {x}: this change also needs the other owner\'s approval. Until then the approved version stays in effect.', { x: fmt0(doc.dual_limit_cents) })
      : decided ? t('Already approved: when you save, the expense and the agreed amount adjust automatically by the difference, and it is kept in the history.') : t('The change is saved and kept in the history.'))
    : decided ? t('The owner authorized the correction. Once you send it, the owner reviews it; until then the approved version stays in effect.')
      : doc.status === 'rechazado' ? t('Fix what is needed and it is sent to the owner again.') : '';
  d.innerHTML = `<form novalidate><h2>${doc ? t('Correct {x}', { x: docKind(type) + ' ' + doc.number }) : fromEst && isCO ? t('Change order to estimate {x}', { x: fromEst.number }) : fromEst ? t('Invoice from estimate {x}', { x: fromEst.number }) : isInv ? t('New invoice') : t('New estimate')}</h2>
    ${fromEst && isCO ? `<p class="small muted">${t('Additional work that wasn\'t in the estimate. Once the owner accepts it, it\'s added to the total and shows in the estimate PDF.')}</p>` : ''}
    ${corrNote ? `<p class="small muted">${corrNote}</p>` : ''}
    ${fromEst && !isCO ? `<p class="small muted">${t('You can bill all of it or just part (for example 50%). Already billed: {a} of {b}.', { a: fmt(fromEst.invoiced_cents), b: fmt(fromEst.with_cos_cents || fromEst.total_cents) })}</p>` : ''}
    <div class="error"></div><div class="fields">${jobSel}
      <div class="field full" data-tradefld hidden><label>${t('Which trade is it for?')} *</label><select name="sub_id"></select><div class="hint">${t('You have more than one trade on this job: pick which one it is for.')}</div></div>
      <div class="field"><label>${t('Number')}</label><input name="number" value="${esc(doc ? doc.number : '')}" placeholder="${t('Automatic')}"></div>
      <div class="field"><label>${t('Date')}</label><input type="date" name="date" value="${esc(doc ? doc.date : today())}"></div>
      ${isInv ? `<div class="field"><label>${t('Payment due date')}</label><input type="date" name="due_date" value="${esc(doc ? doc.due_date : '')}"></div>` : ''}
      <div class="field full"><label>${t('Work description')}</label><input name="description" value="${esc(doc ? doc.description : fromEst ? fromEst.description : '')}"></div></div>
    <label>${t('Line items')} *</label><div class="lines"></div>
    <button type="button" class="sm" data-addl>${t('+ Line')}</button>
    <div class="doc-total">${t('Total')}: <b data-total>$0.00</b></div>
    <div class="field full"><label>${t('Notes')}</label><textarea name="notes">${esc(doc ? doc.notes : '')}</textarea></div>
    ${doc ? `<div class="field full"><label>${t('What was corrected?')}</label><input name="reason" placeholder="${t('E.g. I forgot a line, the quantity changed…')}"></div>` : ''}
    <div class="field full"><label>${t('Photo or PDF of the document (optional)')}</label><input type="file" name="file" accept="image/*,application/pdf"></div>
    <div class="foot"><button type="button" data-x>${t('Cancel')}</button><button class="primary" type="submit">${!doc ? t('Send to owner') : asOwner ? t('Save correction') : decided || doc.status === 'rechazado' ? t('Send correction') : t('Save')}</button></div></form>`;
  document.body.appendChild(d);
  const box = $('.lines', d);
  const draw = () => {
    const hasOpt = pickOpts && (OPT.quoted.length || OPT.line_items.length);
    const cur = l => l.src ? 'q:' + l.src : l.line_id ? 'l:' + l.line_id : '';
    const optSel = l => !hasOpt ? '' : `<select class="line-opt" data-k="opt" aria-label="${t('What is this line for?')}"><option value="">${t('Choose what it is for…')}</option>
      ${OPT.quoted.length ? `<optgroup label="${t('What you quoted')}">${OPT.quoted.map(q => `<option value="q:${q.src}" ${cur(l) === 'q:' + q.src ? 'selected' : ''} ${q.left_cents <= 0 && cur(l) !== 'q:' + q.src ? 'disabled' : ''}>${esc(q.number)} · ${esc(q.desc)} — ${q.left_cents > 0 ? t('{x} left', { x: fmt(q.left_cents) }) : t('already billed')}</option>`).join('')}</optgroup>` : ''}
      ${OPT.line_items.length ? `<optgroup label="${t('Line items of your trade')}">${OPT.line_items.map(x => `<option value="l:${x.id}" ${cur(l) === 'l:' + x.id ? 'selected' : ''}>${esc(x.code)} ${esc(x.name)}</option>`).join('')}</optgroup>` : ''}
      <option value="other" ${!cur(l) && l.desc ? 'selected' : ''}>${t('Something else (write it)')}</option></select>`;
    box.innerHTML = lines.map((l, i) => `<div class="line ${hasOpt ? 'with-opt' : ''}" data-i="${i}">${optSel(l)}<input data-k="desc" placeholder="${t('Description')}" value="${esc(l.desc)}">
      <input data-k="qty" inputmode="decimal" value="${esc(l.qty)}" aria-label="${t('Quantity')}"><input data-k="unit" inputmode="decimal" placeholder="0.00" value="${l.unit_cents ? (l.unit_cents / 100).toFixed(2) : ''}" aria-label="${t('Price')}">
      <span class="amt">${fmt(Math.round((Number(l.qty) || 0) * (l.unit_cents || 0)))}</span>${lines.length > 1 ? '<button type="button" class="sm link" data-rm aria-label="✕">✕</button>' : '<span></span>'}</div>`).join('');
    $$('.line', box).forEach(row => {
      const l = lines[Number(row.dataset.i)];
      $$('input', row).forEach(inp => { inp.oninput = () => {
        if (inp.dataset.k === 'desc') l.desc = inp.value;
        if (inp.dataset.k === 'qty') l.qty = inp.value;
        if (inp.dataset.k === 'unit') l.unit_cents = toCents(inp.value);
        $('.amt', row).textContent = fmt(Math.round((Number(l.qty) || 0) * (l.unit_cents || 0))); total();
      }; });
      const rm = $('[data-rm]', row); if (rm) rm.onclick = () => { lines.splice(Number(row.dataset.i), 1); draw(); };
      const os = $('select[data-k="opt"]', row); if (os) os.onchange = () => {
        const v = os.value; delete l.src; delete l.line_id;
        if (v.startsWith('q:')) { const q = OPT.quoted.find(x => x.src === v.slice(2)); if (q) { l.src = q.src; l.desc = q.desc; l.qty = 1; l.unit_cents = q.left_cents || q.amount_cents; if (q.line_id) l.line_id = q.line_id; } }
        else if (v.startsWith('l:')) { const x = OPT.line_items.find(y => 'l:' + y.id === v); if (x) { l.line_id = x.id; if (!l.desc) l.desc = [x.code, x.name].filter(Boolean).join(' '); } }
        draw(); const di = $(`.line[data-i="${row.dataset.i}"] input[data-k="${v.startsWith('l:') || v === 'other' ? 'desc' : 'unit'}"]`, d); if (di) di.focus();
      };
    });
    total();
  };
  const total = () => { $('[data-total]', d).textContent = fmt(lines.reduce((s, l) => s + Math.round((Number(l.qty) || 0) * (l.unit_cents || 0)), 0)); };
  $('[data-addl]', d).onclick = () => { lines.push({ desc: '', qty: 1, unit_cents: 0 }); draw(); $$('.line input[data-k="desc"]', d).pop().focus(); };
  draw();
  // v2.38.4: si el sub está en esta obra con dos o más trades, escoge a cuál va el documento.
  const tf = $('[data-tradefld]', d), ts = $('[name="sub_id"]', d);
  const canPick = ME.role === 'worker' && !asOwner && (!doc || doc.status === 'enviado');
  const loadTrades = async () => {
    tf.hidden = true; ts.innerHTML = '';
    const jid = Number($('[name="job_id"]', d).value); if (!canPick || !jid) return;
    const list = await api('GET', `/api/docs/trades?job=${jid}`).catch(() => []);
    if (Number($('[name="job_id"]', d).value) !== jid || list.length < 2) return;
    const pre = (doc && doc.sub_id) || (fromEst && fromEst.sub_id) || '';
    ts.innerHTML = `<option value="">${t('Choose the trade…')}</option>` + list.map(x => `<option value="${x.id}" ${x.id === pre ? 'selected' : ''}>${esc([x.code, x.trade].filter(Boolean).join(' · ') || ('#' + x.id))}</option>`).join('');
    tf.hidden = false;
  };
  const loadOpts = async () => {
    if (!pickOpts) return;
    const jid = Number($('[name="job_id"]', d).value); if (!jid) return;
    const o = await api('GET', `/api/docs/options?job=${jid}`).catch(() => null);
    if (!o || Number($('[name="job_id"]', d).value) !== jid) return;
    OPT = o;
    // lines that came from the estimate take the line item of their option
    for (const l of lines) if (l.src && l.line_id === undefined) { const q = OPT.quoted.find(x => x.src === l.src); if (q && q.line_id) l.line_id = q.line_id; }
    draw();
  };
  const js = $('select[name="job_id"]', d); if (js) { js.addEventListener('change', loadTrades); js.addEventListener('change', () => { OPT = { quoted: [], line_items: [] }; for (const l of lines) { delete l.src; delete l.line_id; } loadOpts(); }); }
  loadTrades(); loadOpts();
  const close = () => { d.close(); d.remove(); };
  $('[data-x]', d).onclick = close;
  d.addEventListener('cancel', e => { e.preventDefault(); close(); });
  $('form', d).onsubmit = async e => {
    e.preventDefault();
    const f = e.target, btn = $('button[type=submit]', d), err = $('.error', d);
    try {
      if (lines.some(l => Number.isNaN(l.unit_cents))) throw new Error(t('Check the prices'));
      if (!tf.hidden && !ts.value) throw new Error(t('Choose which trade it is for'));
      btn.disabled = true;
      const body = { job_id: Number(f.job_id.value), type, number: f.number.value.trim(), date: f.date.value, due_date: f.due_date ? f.due_date.value : '',
        description: f.description.value.trim(), notes: f.notes.value.trim(), lines: lines.filter(l => l.desc.trim() || l.unit_cents).map(l => ({ desc: l.desc.trim(), qty: Number(l.qty), unit_cents: l.unit_cents, ...(l.src ? { src: l.src } : {}), ...('line_id' in l && l.line_id !== undefined ? { line_id: l.line_id } : {}) })),
        file: await readDocFile(f.file.files[0], true), from_estimate_id: fromEst ? fromEst.id : undefined, reason: f.reason ? f.reason.value.trim() : undefined,
        sub_id: !tf.hidden && ts.value ? Number(ts.value) : undefined };
      const r = doc ? await api('PUT', `/api/docs/${doc.id}`, body) : await api('POST', '/api/docs', body);
      close(); toast(!doc ? t('Sent to the owner for review') : asOwner && r.prev ? t('Saved. The other owner\'s approval is still needed.') : asOwner ? t('Correction saved') : r.status === 'enviado' && (decided || doc.status === 'rechazado') ? t('Correction sent to the owner') : t('Saved'));
      if (after) after();
      if (!doc || (!asOwner && r.status === 'enviado' && (decided || doc.status === 'rechazado'))) notifyOwnersDoc(r);
      if (asOwner && decided && !r.prev) notifySubDoc(r);
      if (asOwner && r.prev) notifyOtherOwner(r);
    } catch (x) { err.textContent = x.message; btn.disabled = false; d.scrollTop = 0; }
  };
  d.showModal();
}

// Mensaje del sub a los dueños avisando que mandó un documento.
async function notifyOwnersDoc(r) {
  let owners = [];
  try { owners = (await api('GET', '/api/contacts/owners')).filter(o => o.phone); } catch { return; }
  if (!owners.length) return;
  const msg = lang => tl(lang, '{who} sent {kind} {num} for {m} for {place}. Review it in the app: {url}',
    { who: ME.name, kind: docKind(r.type, lang), num: r.number, m: fmt(r.total_cents), place: [r.client_name, r.address].filter(Boolean).join(', '), url: appUrl() });
  const d = document.createElement('dialog');
  d.innerHTML = `<form method="dialog"><h2>${t('Notify the owners')}</h2><p class="small muted">${t('It\'s already in the owner\'s app. So they see it quickly, also send them a message:')}</p>
    ${owners.map(o => `<div class="share-item"><b>${esc(o.name)}</b><p class="small msg">${esc(msg(o.lang))}</p><div class="row">${sendButtons(o.phone, msg(o.lang))}</div></div>`).join('')}
    <div class="foot"><button class="primary" type="submit">${t('Done')}</button></div></form>`;
  document.body.appendChild(d);
  d.addEventListener('close', () => d.remove());
  d.showModal();
}

// Un dueño ya aprobó: avisa al otro dueño para que también lo revise.
async function notifyOtherOwner(r) {
  let owners = [];
  try { owners = (await api('GET', '/api/contacts/owners')).filter(o => o.phone && o.name !== ME.name); } catch { return; }
  if (!owners.length) return;
  const msg = lang => tl(lang, '{who} already approved a change over {lim} on {kind} {num} ({place}). Your approval is needed: {url}',
    { who: ME.name, lim: fmt0(r.dual_limit_cents), kind: docKind(r.type, lang), num: r.number, place: [r.client_name, r.address].filter(Boolean).join(', '), url: appUrl() });
  const d = document.createElement('dialog');
  d.innerHTML = `<form method="dialog"><h2>${t('Notify the other owner')}</h2><p class="small muted">${t('It already shows in their app. So they see it quickly, also send them a message:')}</p>
    ${owners.map(o => `<div class="share-item"><b>${esc(o.name)}</b><p class="small msg">${esc(msg(o.lang))}</p><div class="row">${sendButtons(o.phone, msg(o.lang))}</div></div>`).join('')}
    <div class="foot"><button class="primary" type="submit">${t('Done')}</button></div></form>`;
  document.body.appendChild(d); d.addEventListener('close', () => d.remove()); d.showModal();
}

async function notifyOwnersPermission(r) {
  let owners = [];
  try { owners = (await api('GET', '/api/contacts/owners')).filter(o => o.phone); } catch { return; }
  if (!owners.length) return;
  const msg = lang => tl(lang, '{who} is asking permission to correct {kind} {num} ({place}). Reason: {why}. Authorize or deny it in the app: {url}',
    { who: ME.name, kind: docKind(r.type, lang), num: r.number, place: [r.client_name, r.address].filter(Boolean).join(', '), why: r.unlock_reason, url: appUrl() });
  const d = document.createElement('dialog');
  d.innerHTML = `<form method="dialog"><h2>${t('Notify the owners')}</h2><p class="small muted">${t('It\'s already in the owner\'s app. So they see it quickly, also send them a message:')}</p>
    ${owners.map(o => `<div class="share-item"><b>${esc(o.name)}</b><p class="small msg">${esc(msg(o.lang))}</p><div class="row">${sendButtons(o.phone, msg(o.lang))}</div></div>`).join('')}
    <div class="foot"><button class="primary" type="submit">${t('Done')}</button></div></form>`;
  document.body.appendChild(d); d.addEventListener('close', () => d.remove()); d.showModal();
}

// Detalle de un documento (renglones, total, archivo).
function docDetail(d) {
  return `<div class="doc-head"><div><b>${docKind(d.type)} ${esc(d.number)}</b> ${docBadge(d)}<div class="small muted">${esc(d.sub_name || '')} · ${esc(d.client_name)} · ${fdate(d.date)}${d.due_date ? ' · ' + t('pay by {d}', { d: fdate(d.due_date) }) : ''}</div></div></div>
    ${d.for_trade ? `<p class="small fortrade">🔧 ${t('For the trade: {x}', { x: esc(d.for_trade) })}</p>` : ''}
    ${d.made_by ? `<p class="small onbehalf">🧾 ${t('Made by {n} on behalf of the sub', { n: esc(d.made_by_name || '') })}${d.sub_has_app ? '' : ' · ' + t('the sub does not have the app')}</p>` : ''}
    ${d.description ? `<p>${esc(d.description)}</p>` : ''}
    <table class="doc-lines"><thead><tr><th>${t('Description')}</th><th class="num">${t('Qty')}</th><th class="num">${t('Price')}</th><th class="num">${t('Amount#importe')}</th></tr></thead><tbody>
    ${d.lines.map(l => `<tr><td>${esc(l.desc)}</td><td class="num">${l.qty}</td><td class="num">${fmt(l.unit_cents)}</td><td class="num">${fmt(l.amount_cents)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td colspan="3">${t('Total')}</td><td class="num">${fmt(d.total_cents)}</td></tr></tfoot></table>
    ${d.estimate ? `<p class="small muted">${t('From estimate {x} ({m}).', { x: esc(d.estimate.number), m: fmt(d.estimate.total_cents) })}</p>` : ''}
    ${d.type === 'estimate' && d.change_orders && d.change_orders.length ? `<div class="cos"><b>${t('Change orders on this estimate')}</b>${d.change_orders.map(c => `<div class="row between small"><span>${esc(c.number)} — ${esc(c.description)} ${c.status !== 'aceptado' ? `<span class="badge b-cotizado">${t('To review')}</span>` : ''}</span><b>${fmt(c.total_cents)}</b></div>`).join('')}
      <div class="row between"><span>${t('Total with approved change orders')}</span><b>${fmt(d.with_cos_cents)}</b></div></div>` : ''}
    ${d.type === 'estimate' && d.status === 'aceptado' ? `<p class="small">${t('Billed so far: {a} of {b}.', { a: fmt(d.invoiced_cents), b: fmt(d.with_cos_cents || d.total_cents) })}</p>` : ''}
    ${d.unlock === 'pedido' ? `<div class="compare small"><b>${t('Asking permission to correct')}:</b> “${esc(d.unlock_reason)}”</div>` : ''}
    ${ME.role === 'owner' && d.approvals_needed > 1 && (d.unlock === 'pedido' || (d.prev && d.status === 'enviado')) ? `<div class="dual small">👥 ${t('Over {x}: needs both owners.', { x: fmt0(d.dual_limit_cents) })}
      ${(d.unlock === 'pedido' ? d.unlock_ok_names : d.corr_ok_names).length ? ' ' + t('Already approved: {x}.', { x: esc((d.unlock === 'pedido' ? d.unlock_ok_names : d.corr_ok_names).join(', ')) }) : ''}</div>` : ''}
    ${d.unlock === 'negado' && d.unlock_note ? `<p class="small"><b>${t('Permission denied')}:</b> ${esc(d.unlock_note)}</p>` : ''}
    ${d.notes ? `<p class="small">📝 ${esc(d.notes)}</p>` : ''}
    ${d.owner_note ? `<p class="small"><b>${t('Owner\'s note')}:</b> ${esc(d.owner_note)}</p>` : ''}
    ${d.type === 'invoice' && d.status === 'aprobado' ? `<div class="paybox"><div class="row between"><b>${d.paid_cents >= d.total_cents ? '✓ ' + t('Paid in full') : d.paid_cents ? t('Partial payment') : t('Unpaid')}</b><span class="small">${t('Paid {a} of {b}', { a: fmt(d.paid_cents || 0), b: fmt(d.total_cents) })}</span></div>
      <div class="bar"><span style="width:${Math.min(100, Math.round((d.paid_cents || 0) * 100 / (d.total_cents || 1)))}%"></span></div>
      ${(d.payments || []).map(p => `<div class="small">↳ ${fdate(p.date)} · <b>${esc(payLabel(p.method) || '—')}</b>${p.reference ? ' ' + esc(p.reference) : ''} · ${fmt(p.amount_cents)}${p.note ? ' · ' + esc(p.note) : ''}</div>`).join('')}
      ${d.paid_cents < d.total_cents ? `<div class="small muted">${t('Remaining: {m}', { m: fmt(d.total_cents - (d.paid_cents || 0)) })}</div>` : ''}</div>` : (d.paid_at ? `<p class="small pos">✓ ${t('Paid on {d}', { d: fdate(d.paid_at) })}${d.paid_method ? ' · ' + esc(t(d.paid_method)) : ''}</p>` : '')}
    ${d.prev ? `<div class="compare"><b>${t('Correction')}:</b> ${t('before {a} → now {b}', { a: fmt(d.prev.total_cents), b: `<b>${fmt(d.total_cents)}</b>` })}
      <div class="small muted">${t('Before')}: ${d.prev.lines.map(l => `${esc(l.desc)} (${l.qty} × ${fmt(l.unit_cents)})`).join(' · ')}</div></div>` : ''}
    <p class="row"><a class="btn sm primary" target="_blank" rel="noopener" href="${pdfLink(d)}">📄 ${t('Printable PDF')}</a>
    ${d.file_id ? `<a class="btn sm" data-viewer data-mime="${esc(d.file_mime || '')}" href="/files/${d.file_id}">${d.file_mime === 'application/pdf' ? '📎 ' + t('Sub\'s original PDF') : '🧾 ' + t('View photo')}</a>` : ''}</p>
    ${d.history && d.history.length ? `<details class="hist"><summary>${t('History')} (${d.history.length})</summary><ul>${d.history.map(h => `<li><span class="small muted">${fdate(h.at.slice(0, 10))}</span>
      ${esc(HIST()[h.action] || h.action)}${h.user_name ? ' · ' + esc(h.user_name) : ''}${h.total_before != null && h.total_after != null && h.total_before !== h.total_after ? ` · ${fmt(h.total_before)} → ${fmt(h.total_after)}` : ''}${h.note ? ` · “${esc(h.note)}”` : ''}</li>`).join('')}</ul></details>` : ''}`;
}
const HIST = () => ({ enviado: t('Sent#enviado'), corregido: t('Corrected by the sub'), reenviado: t('Corrected and resent'), correccion_pedida: t('Correction requested by the sub'),
  correccion_aprobada: t('Correction approved'), correccion_rechazada: t('Correction rejected: previous version restored'), corregido_dueno: t('Corrected by the owner'), repartido: t('Split across line items'), permiso_pedido: t('Asked permission to correct'), permiso_autorizado_1: t('Authorized (other owner still needed)'), correccion_aprobada_1: t('Approved the correction (other owner still needed)'),
  corregido_dueno_pendiente: t('Corrected by an owner (waiting for the other owner)'), permiso_autorizado: t('Permission authorized'), permiso_negado: t('Permission denied'),
  hecho_a_nombre_del_sub: t('Made on behalf of the sub'), aceptado: t('Accepted'), aprobado: t('Approved (recorded as expense)'), rechazado: t('Rejected'), pagado: t('Paid'), no_pagado: t('Marked as unpaid') });

// Dueño: revisar y aprobar / rechazar.
// v2.44: which line item (partida) each invoice line goes to, with live totals that must add up to the invoice.
function lineSplitBox(doc) {
  const rows = doc.lines || [];
  const html = rows.length ? `<div class="lsplit" data-split-box><h3>${t('Line items#partidas')}</h3>
    <p class="small muted">${t('Choose the line item for each invoice line. The cost is split so each line item shows what it really cost.')}</p>
    <div data-split-rows class="small muted">${t('Loading…')}</div><div data-split-sum class="small"></div></div>` : '';
  let sel = [];
  async function mount(dlg) {
    const box = $('[data-split-rows]', dlg); if (!box) return;
    let jl = [];
    try { jl = (await api('GET', `/api/jobs/${doc.job_id}/lines`)).lines || []; } catch { jl = []; }
    if (!jl.length) { $('[data-split-box]', dlg).hidden = true; return; }
    const opts = v => `<option value="">${t('No line item')}</option>` + jl.map(l => `<option value="${l.id}" ${String(v) === String(l.id) ? 'selected' : ''}>${esc(l.code)} ${esc(l.trade || '')}</option>`).join('');
    box.classList.remove('muted');
    box.innerHTML = rows.map((l, i) => `<div class="lsplit-row"><span class="lsplit-desc">${esc(l.desc)}</span><b>${fmt(l.amount_cents)}</b>
      <select data-li="${i}">${opts('line_id' in l ? (l.line_id ?? '') : (doc.sub_line_id ?? ''))}</select></div>`).join('');
    sel = $$('select[data-li]', box);
    const sum = () => {
      const by = new Map();
      rows.forEach((l, i) => { const k = sel[i].value; by.set(k, (by.get(k) || 0) + l.amount_cents); });
      const tot = [...by.values()].reduce((a, b) => a + b, 0);
      const name = k => { const l = jl.find(x => String(x.id) === k); return l ? esc(l.code) : t('No line item'); };
      $('[data-split-sum]', dlg).innerHTML = [...by.entries()].map(([k, v]) => `${name(k)}: <b>${fmt(v)}</b>`).join(' · ')
        + ` — ${tot === doc.total_cents ? '✓ ' + t('Adds up to the invoice total') : '⚠ ' + t('Does not match the invoice total')} (${fmt(doc.total_cents)})`;
    };
    sel.forEach(x => { x.onchange = sum; }); sum();
  }
  return { html, mount, ids: () => sel.length ? sel.map(x => x.value === '' ? null : Number(x.value)) : undefined };
}

function reviewDocDialog(doc, after) {
  const isInv = doc.type === 'invoice';
  const dlg = document.createElement('dialog');
  const over = doc.estimate && doc.status === 'enviado' ? doc.total_cents > 0 : false;
  const isCorr = !!doc.prev;
  // v2.44: the owner picks a line item per invoice line (before approving, or later on an approved invoice)
  const canSplit = isInv && ME.role === 'owner' && !isCorr && (doc.status === 'enviado' || (doc.status === 'aprobado' && !ME.isPm && !ME.officeId));
  const split = canSplit ? lineSplitBox(doc) : { html: '', mount() {}, ids: () => undefined };
  // v2.45: a sub's change order goes first to the company, which prepares the client's change order
  const isSubCO = doc.type === 'change_order' && ME.role === 'owner' && !isCorr && doc.status === 'enviado';
  const coWaiting = isSubCO && doc.client_co && doc.client_co.status === 'pendiente';
  const coBox = isSubCO && !coWaiting ? `<div class="lsplit co-client"><h3>📤 ${t('Change order for the client')}</h3>
      <p class="small muted">${t('Recommended: set the price for the client and its line item. It stays internal until an owner sends it to the client. The sub\'s change order is accepted when the client signs.')}</p>
      <div class="fields"><div class="field"><label>${t('Price for the client ($)')}</label><input name="cprice" inputmode="decimal" placeholder="0.00" autocomplete="off"></div>
        <div class="field"><label>${t('Line item')}</label><select name="cline"><option value="new">➕ ${t('New line item (made when it is approved)')}</option><option value="">${t('No line item')}</option></select></div></div>
      <div class="field full"><label>${t('What the client sees')}</label><textarea name="cdesc">${esc(doc.description || '')}</textarea></div>
      <p class="small muted" data-cmargin></p>
      <div class="foot" style="padding-top:0"><button type="button" class="primary" data-tocli>📤 ${t('Prepare change order for the client')}</button></div></div>` : '';
  dlg.innerHTML = `<form novalidate><h2>${isCorr ? t('Review correction') : t('Review {x}', { x: docKind(doc.type) })}</h2><div class="error"></div>${docDetail(doc)}
    ${doc.status === 'enviado' && isCorr ? `<div class="decide"><p class="small muted">${isInv ? t('If you approve it, the job expense changes to {m} and profit is recalculated. If you reject it, the version you already approved stays.', { m: fmt(doc.total_cents) })
        : t('If you approve it, the amount agreed with the sub adjusts by the difference. If you reject it, the version you already accepted stays.')}</p>
      <div class="field full"><label>${t('Note for the sub (optional)')}</label><textarea name="note"></textarea></div><input type="checkbox" name="add" hidden></div>
      <div class="foot"><button type="button" data-x>${t('Cancel')}</button><button type="button" class="danger" data-rej>${t('Reject correction')}</button><button class="primary" type="submit">${t('Approve correction')}</button></div>`
    : doc.status === 'enviado' ? `<div class="decide">${coBox}
      <p class="small muted">${isInv ? t('When approved, it is recorded as a job expense and profit recalculates automatically.') : t('When accepted, it is added to the amount agreed with this sub. It\'s not an expense yet: it will be when you approve their invoices.')}</p>
      <label class="check"><input type="checkbox" name="add" ${isInv && doc.estimate ? '' : 'checked'}> ${isInv && doc.estimate ? t('Also add to the agreed amount (usually not: it was added with the estimate)') : t('Add to the total agreed with this sub')}</label>
      ${split.html}
      ${isInv ? `<div class="fields"><div class="field"><label>${t('Expense date')}</label><input type="date" name="exp_date" value="${esc(doc.date)}"></div></div>
        <label class="check"><input type="checkbox" name="paid"> ${t('Already paid in full')}</label>
        <div class="fields" data-pm hidden><div class="field"><label>${t('Payment method')}</label><select name="pm">${(SUBPAYS().length ? SUBPAYS() : PAY_METHODS_FALLBACK).map(m => `<option value="${esc(m)}">${esc(payLabel(m))}</option>`).join('')}</select></div>
          <div class="field"><label>${t('Reference')}</label><input name="pref" placeholder="${t('Check # or confirmation')}"></div></div>` : ''}
      <div class="field full"><label>${t('Note for the sub (optional)')}</label><textarea name="note"></textarea></div></div>
      <div class="foot"><button type="button" data-x>${t('Cancel')}</button><button type="button" class="danger" data-rej>${t('Reject')}</button><button class="${coBox ? '' : 'primary'}" type="submit">${isInv ? t('Approve#aprobar') : coBox ? t('Only accept (the company pays it)') : t('Accept')}</button></div>`
    : doc.unlock === 'pedido' ? `<div class="decide"><p class="small muted">${t('If you authorize, the sub can correct it once and the correction comes back to you for approval. Until then, nothing changes.')}</p>
      <div class="field full"><label>${t('Note for the sub (optional)')}</label><textarea name="note"></textarea></div></div>
      <div class="foot"><button type="button" data-x>${t('Close')}</button><button type="button" class="danger" data-deny>${t('Deny')}</button><button type="button" class="primary" data-auth>${t('Authorize correction')}</button></div>`
    : `<div class="foot">${!doc.paid_at && !doc.paid_cents && doc.status !== 'rechazado' ? `<button type="button" data-fix>${t('Correct')}</button>` : ''}${isInv && doc.status === 'aprobado' ? (doc.paid_cents ? `<button type="button" data-unpay>${t('Remove this invoice\'s payments')}</button>` : '') + (doc.paid_cents < doc.total_cents ? `<button type="button" class="primary" data-pay>${t('Record payment')}</button>` : '') : ''}<button type="button" data-x>${t('Close')}</button></div>`}</form>`;
  document.body.appendChild(dlg);
  // v2.38: quien lo hizo a nombre del sub no lo aprueba (tampoco un PM o la oficina): lo aprueba otro dueño.
  if (doc.made_by && doc.status === 'enviado' && !doc.prev && (doc.made_by === ME.id || ME.role !== 'owner')) {
    $$('button[type=submit]', dlg).forEach(b => b.remove());
    const fo = $('.foot', dlg); if (fo) fo.insertAdjacentHTML('afterbegin', `<span class="small muted" style="margin-right:auto">${doc.made_by === ME.id ? t('You made it on behalf of the sub: the other owner approves it.') : t('An owner approves it.')}</span>`);
  }
  if (coWaiting) {
    // decided by the client's answer: nothing to accept or reject here
    const dc = $('.decide', dlg); if (dc) dc.innerHTML = `<p class="small">⏳ ${t('Waiting for the client: change order {x}', { x: esc(doc.client_co.code) })} · ${doc.client_co.sent_at ? t('sent to the client') : t('internal, not sent yet (Changes tab)')}${doc.client_co.early_ok_at ? ' · ▶ ' + t('The sub was authorized to start') : ''}</p>`;
    $$('[data-rej], button[type=submit]', dlg).forEach(b => b.remove());
  }
  if (iApproved(doc)) {
    $$('[data-auth], button[type=submit]', dlg).forEach(b => b.remove());
    const fo = $('.foot', dlg); if (fo) fo.insertAdjacentHTML('afterbegin', `<span class="small muted" style="margin-right:auto">✓ ${t('You already approved. The other owner still needs to.')}</span>`);
  }
  const close = () => { dlg.close(); dlg.remove(); };
  $('[data-x]', dlg).onclick = close;
  dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
  const f = $('form', dlg), err = $('.error', dlg);
  if (f.paid) f.paid.onchange = () => { $('[data-pm]', dlg).hidden = !f.paid.checked; };
  const decide = async action => {
    try {
      if (action === 'reject' && !isCorr && !f.note.value.trim()) { f.note.focus(); throw new Error(t('Tell the sub why you are rejecting it')); }
      const r = await api('POST', `/api/docs/${doc.id}/decide`, { action, note: f.note.value.trim(),
        ...(isCorr ? {} : { add_to_agreed: f.add.checked }),
        expense_date: f.exp_date ? f.exp_date.value : undefined, line_ids: action === 'accept' && !isCorr ? split.ids() : undefined, paid: f.paid ? f.paid.checked : false, paid_method: f.pm ? f.pm.value : '', paid_reference: f.pref ? f.pref.value.trim() : '' });
      close();
      if (action === 'accept' && isCorr && r.status === 'enviado') {
        toast(t('Approved by you. The other owner\'s approval is still needed.')); ME.pending = Math.max(0, (ME.pending || 1) - 1); renderNav();
        if (after) after(); notifyOtherOwner(r); return;
      }
      toast(isCorr ? (action === 'reject' ? t('Correction rejected') : t('Correction approved')) : action === 'reject' ? t('Rejected') : isInv ? t('Approved: recorded as expense') : t('Accepted'));
      ME.pending = Math.max(0, (ME.pending || 1) - 1); renderNav();
      if (after) after();
      if (action === 'accept' && isInv && !isCorr && r && r.sub_id && r.status === 'aprobado') askPaidBefore(r, after);
      notifySubDoc(r);
    } catch (x) { err.textContent = x.message; dlg.scrollTop = 0; }
  };
  f.onsubmit = e => { e.preventDefault(); decide('accept'); };
  const rej = $('[data-rej]', dlg); if (rej) rej.onclick = () => decide('reject');
  const pay = $('[data-pay]', dlg); if (pay) pay.onclick = () => { close(); subPayDialog({ id: doc.sub_id, name: doc.sub_name }, { docId: doc.id, after }); };
  if (false) pay.onclick = async () => {
    close(); let res;
    if (await formDialog({ title: t('Mark paid: {x}', { x: 'Invoice ' + doc.number }), fields: [
      { name: 'date', label: t('Payment date'), type: 'date', value: today(), required: true },
      { name: 'method', label: t('Payment method'), hint: t('Check #, Zelle, cash…') }],
    intro: `<p class="small muted">${t('It\'s only marked as paid: the expense was already recorded when approved, so it isn\'t counted twice.')}</p>`,
    onSubmit: async v => { res = await api('POST', `/api/docs/${doc.id}/paid`, v); } })) { toast(t('Marked as paid')); if (after) after(); notifySubDoc(res); }
  };
  const unl = async action => {
    try {
      const r = await api('POST', `/api/docs/${doc.id}/unlock-decide`, { action, note: f.note.value.trim() });
      const half = action === 'authorize' && r.unlock === 'pedido';
      close(); toast(half ? t('Authorized by you. The other owner\'s authorization is still needed.') : action === 'authorize' ? t('Correction authorized') : t('Permission denied'));
      ME.pending = Math.max(0, (ME.pending || 1) - 1); renderNav();
      if (after) after();
      if (half) notifyOtherOwner(r); else notifySubDoc(r);
    } catch (x) { err.textContent = x.message; }
  };
  const au = $('[data-auth]', dlg); if (au) au.onclick = () => unl('authorize');
  const de = $('[data-deny]', dlg); if (de) de.onclick = () => unl('deny');
  const fix = $('[data-fix]', dlg); if (fix) fix.onclick = () => { close(); docDialog({ type: doc.type, doc, asOwner: true, after }); };
  // v2.44: an approved invoice can be split across line items later (the total doesn't change)
  if (canSplit && doc.status === 'aprobado' && split.html) {
    const fo = $('.foot', dlg);
    fo.insertAdjacentHTML('beforebegin', split.html + `<div class="foot" style="padding-top:0"><button type="button" data-dosplit>${t('Save line items')}</button></div>`);
    $('[data-dosplit]', dlg).onclick = async () => {
      try { await api('POST', `/api/docs/${doc.id}/split`, { line_ids: split.ids() }); close(); toast(t('Line items saved')); if (after) after(); }
      catch (x) { err.textContent = x.message; dlg.scrollTop = 0; }
    };
  }
  split.mount(dlg);
  if (coBox) {
    api('GET', `/api/jobs/${doc.job_id}/lines`).then(r => { const sel = $('[name=cline]', dlg); for (const l of (r.lines || [])) sel.insertAdjacentHTML('beforeend', `<option value="${l.id}">${esc(l.code)} ${esc(l.trade || '')}</option>`); }).catch(() => {});
    const pr = $('[name=cprice]', dlg), mg = $('[data-cmargin]', dlg);
    pr.oninput = () => { const p = toCents(pr.value); mg.textContent = p > 0 ? t('Sub: {c} · Client: {p} · Margin: {m}', { c: fmt(doc.total_cents), p: fmt(p), m: fmt(p - doc.total_cents) }) : ''; };
    $('[data-tocli]', dlg).onclick = async () => {
      try {
        const p = toCents(pr.value); if (!(p > 0)) { pr.focus(); throw new Error(t('Enter the price for the client')); }
        await api('POST', `/api/docs/${doc.id}/decide`, { action: 'to_client', client_price_cents: p, line_choice: $('[name=cline]', dlg).value, description: $('[name=cdesc]', dlg).value.trim(), note: f.note.value.trim() });
        close(); toast(t('Change order prepared. Send it to the client from the Changes tab.')); if (after) after();
      } catch (x) { err.textContent = x.message; dlg.scrollTop = 0; }
    };
  }
  const unpay = $('[data-unpay]', dlg); if (unpay) unpay.onclick = async () => { if (await confirmDialog(t('Remove all recorded payments from this invoice?'))) act(() => api('POST', `/api/docs/${doc.id}/paid`, { paid: false }), t('Updated')).then(() => { close(); if (after) after(); }); };
  dlg.showModal();
}

// Mensaje al sub con la decisión, en su idioma.
function notifySubDoc(d) {
  if (!d || !d.sub_phone) return;
  const L2 = d.sub_lang || 'es';
  const v = { name: (d.sub_name || '').split(' ')[0], kind: docKind(d.type, L2), num: d.number, m: fmt(d.total_cents), place: [d.client_name, d.address].filter(Boolean).join(', ') };
  const last = (d.history || []).at(-1) || {};
  let m = last.action === 'permiso_autorizado' ? tl(L2, 'Hola {name}: le autorizamos corregir su {kind} {num} ({place}). Corríjalo en la app y nos llega para aprobarlo.', v)
    : last.action === 'permiso_negado' ? tl(L2, 'Hola {name}: no autorizamos cambiar su {kind} {num} ({place}); se queda como se aceptó.', v)
      : last.action === 'correccion_aprobada' ? tl(L2, 'Hola {name}: aprobamos la corrección de su {kind} {num} ({place}). Nuevo total: {m}.', v)
    : last.action === 'correccion_rechazada' ? tl(L2, 'Hola {name}: no aprobamos la corrección de su {kind} {num} ({place}); queda la versión anterior por {m}.', v)
      : last.action === 'corregido_dueno' ? tl(L2, 'Hola {name}: corregimos su {kind} {num} ({place}). Nuevo total: {m}.', v)
        : d.status === 'rechazado' ? tl(L2, 'Hola {name}: su {kind} {num} por {m} ({place}) fue rechazado.', v)
    : d.paid_at ? tl(L2, 'Hola {name}: su invoice {num} por {m} ({place}) fue pagado.', v)
      : d.type === 'invoice' ? tl(L2, 'Hola {name}: su invoice {num} por {m} ({place}) fue aprobado.', v)
        : tl(L2, 'Hola {name}: su estimado {num} por {m} ({place}) fue aceptado. Cuando haga el trabajo, conviértalo en invoice desde la app.', v);
  const extra = ['permiso_autorizado', 'permiso_negado'].includes(last.action) ? last.note : d.owner_note;
  if (extra) m += ' ' + extra;
  m += ' ' + appUrl();
  const dlg = document.createElement('dialog');
  dlg.innerHTML = `<form method="dialog"><h2>${t('Notify the sub')}</h2><p class="small muted">${t('The sub already sees it in their app. If you want, also send them a message:')}</p>
    <div class="share-item"><b>${esc(d.sub_name)}</b><p class="small msg">${esc(m)}</p><div class="row">${sendButtons(d.sub_phone, m)}</div></div>
    <div class="foot"><button class="primary" type="submit">${t('Done')}</button></div></form>`;
  document.body.appendChild(dlg); dlg.addEventListener('close', () => dlg.remove()); dlg.showModal();
}

// Lista de documentos (para el dueño en la obra y en Inicio).
function docRows(list, opts = {}) {
  if (!list.length) return `<p class="empty">${opts.empty || t('No estimates or invoices.')}</p>`;
  return `<div class="docs">${list.map(d => `<button type="button" class="doc-row" data-doc="${d.id}">
    <span class="dk ${d.type}">${{ estimate: 'EST', invoice: 'INV', change_order: 'CO' }[d.type]}</span>
    <span class="dm"><b>${esc(d.sub_name || '')}</b> · ${esc(d.number)}${opts.showJob ? ' · ' + esc(d.client_name) : ''}<span class="small muted">${esc(d.description)}</span></span>
    <span class="dr"><b>${fmt(d.total_cents)}</b>${docBadge(d)}</span></button>`).join('')}</div>`;
}
function bindDocRows(box, list, after) { $$('[data-doc]', box).forEach(b => { b.onclick = () => reviewDocDialog(list.find(x => x.id === Number(b.dataset.doc)), after); }); }

// Dueño, Inicio: lo que hay que revisar o pagar.
async function ownerDocsCard(box, refresh) {
  const all = await api('GET', '/api/docs');
  const review = all.filter(d => d.status === 'enviado' || d.unlock === 'pedido'), unpaid = all.filter(d => d.type === 'invoice' && d.status === 'aprobado' && !d.paid_at);
  if (!review.length && !unpaid.length) { box.remove(); return; }
  box.className = 'card notices';
  box.innerHTML = `<h2>🧾 ${t('Sub estimates & invoices')}</h2>
    ${review.length ? `<h3>${t('To review')}</h3>${docRows(review, { showJob: true })}` : ''}
    ${unpaid.length ? `<h3 style="margin-top:.8rem">${t('Approved invoices to pay')} · ${fmt(unpaid.reduce((s, d) => s + d.total_cents, 0))}</h3>${docRows(unpaid, { showJob: true })}` : ''}`;
  bindDocRows(box, all, refresh);
}

// Sub: sus estimados e invoices.
async function viewWorkerDocs(app, newForJob) {
  const [docs, jobs] = await Promise.all([api('GET', '/api/docs'), api('GET', '/api/jobs')]);
  const reload = () => viewWorkerDocs(app);
  const S = DOC_STATUS();
  app.innerHTML = `<h1>${t('Estimates & invoices')}</h1>
    <p class="small muted">${t('Send your estimates and invoices to the owner from here. Once an estimate is accepted, you can turn it into an invoice.')}</p>
    <div class="row" style="margin-bottom:1rem"><button class="primary" id="ne">+ ${t('Estimate')}</button><button class="primary" id="ni">+ Invoice</button></div>
    ${docs.length ? docs.map(d => `<div class="card wdoc" data-id="${d.id}">
      <div class="row between"><b>${docKind(d.type)} ${esc(d.number)}</b>${docBadge(d)}</div>
      <div class="small muted">${esc(d.client_name)} · ${fdate(d.date)}</div>
      <div class="row between" style="margin-top:.35rem"><span>${esc(d.description)}</span><b>${fmt(d.total_cents)}</b></div>
      ${d.type === 'estimate' && d.status === 'aceptado' ? `<div class="small" style="margin-top:.35rem">${d.change_orders && d.change_orders.length ? t('With change orders: {x}', { x: fmt(d.with_cos_cents) }) + ' · ' : ''}${t('Billed: {a} of {b}', { a: fmt(d.invoiced_cents), b: fmt(d.with_cos_cents || d.total_cents) })}</div>` : ''}
      ${d.unlock === 'pedido' ? `<div class="small muted" style="margin-top:.35rem">⏳ ${t('You asked permission to correct. Waiting for the owner.')}</div>` : ''}
      ${d.unlock === 'negado' ? `<div class="small" style="margin-top:.35rem">${t('Permission denied')}${d.unlock_note ? ': ' + esc(d.unlock_note) : ''}</div>` : ''}
      ${d.owner_note ? `<div class="small" style="margin-top:.35rem"><b>${t('Owner\'s note')}:</b> ${esc(d.owner_note)}</div>` : ''}
      <div class="row" style="margin-top:.6rem"><button class="sm" data-v>${t('View')}</button>
        ${d.status === 'enviado' && !d.prev ? `<button class="sm" data-e>${t('Correct')}</button><button class="sm danger" data-r>${t('Withdraw')}</button>` : ''}
        ${d.status === 'rechazado' ? `<button class="sm primary" data-e>${t('Correct and resend')}</button>` : ''}
        ${['aceptado', 'aprobado'].includes(d.status) && !d.paid_at && !d.paid_cents && d.unlock === 'autorizado' ? `<button class="sm primary" data-e>${t('Correct (authorized)')}</button>` : ''}
        ${['aceptado', 'aprobado'].includes(d.status) && !d.paid_at && !d.paid_cents && ['', 'negado'].includes(d.unlock) ? `<button class="sm" data-u>${t('Ask permission to correct')}</button>` : ''}
        ${d.type === 'estimate' && d.status === 'aceptado' ? `<button class="sm" data-co>+ Change order</button>` : ''}
        <a class="btn sm" target="_blank" rel="noopener" href="${pdfLink(d)}">📄 PDF</a>
        ${d.type === 'estimate' && d.status === 'aceptado' && d.invoiced_cents < d.total_cents ? `<button class="sm primary" data-c>${t('Turn into invoice')}</button>` : ''}</div></div>`).join('')
    : `<div class="card empty">${t('You haven\'t sent any estimates or invoices yet.')}</div>`}`;
  if (!jobs.length) { $('#ne').disabled = true; $('#ni').disabled = true; }
  $('#ne').onclick = () => docDialog({ type: 'estimate', jobs, after: reload });
  $('#ni').onclick = () => docDialog({ type: 'invoice', jobs, after: reload });
  $$('.wdoc', app).forEach(c => {
    const d = docs.find(x => x.id === Number(c.dataset.id));
    $('[data-v]', c).onclick = () => { const dl = document.createElement('dialog'); dl.innerHTML = `<form method="dialog">${docDetail(d)}<div class="foot"><button class="primary" type="submit">${t('Close')}</button></div></form>`; document.body.appendChild(dl); dl.addEventListener('close', () => dl.remove()); dl.showModal(); };
    const e = $('[data-e]', c); if (e) e.onclick = () => docDialog({ type: d.type, doc: d, after: reload });
    const r = $('[data-r]', c); if (r) r.onclick = async () => { if (await confirmDialog(t('Withdraw {x}?', { x: docKind(d.type) + ' ' + d.number }), t('Yes, withdraw'))) act(() => api('DELETE', `/api/docs/${d.id}`), t('Withdrawn')).then(reload); };
    const cv = $('[data-c]', c); if (cv) cv.onclick = () => docDialog({ type: 'invoice', fromEst: d, after: reload });
    const co = $('[data-co]', c); if (co) co.onclick = () => docDialog({ type: 'change_order', fromEst: d, after: reload });
    const u = $('[data-u]', c); if (u) u.onclick = async () => {
      let r;
      if (await formDialog({ title: t('Ask permission to correct {x}', { x: docKind(d.type) + ' ' + d.number }), submit: t('Ask permission'),
        intro: `<p class="small muted">${t('It was already accepted, so an owner must authorize any change. Explain what you need to correct.')}</p>`,
        fields: [{ name: 'reason', label: t('What do you need to correct, and why?'), type: 'textarea', required: true }],
        onSubmit: async v => { r = await api('POST', `/api/docs/${d.id}/unlock`, v); } })) {
        toast(t('Request sent to the owner')); reload(); notifyOwnersPermission(r);
      }
    };
  });
  if (newForJob) docDialog({ type: newForJob.type, jobs, jobId: newForJob.job, after: reload });
}

// ================= ESCANEAR TICKETS =================
const jobCode = id => 'EE-' + String(id).padStart(4, '0');
const WHY = () => ({ codigo: t('by the job code on the receipt'), direccion: t('by the address on the receipt'), cliente: t('by the client name on the receipt'),
  unica: t('it is the only active job'), obra: t('scanned from the job'), movido: t('moved by hand') });
let scanJobsCache = null;
async function scanJobs() {
  if (!scanJobsCache) scanJobsCache = (await api('GET', '/api/jobs')).filter(j => !['cancelado', 'terminado'].includes(j.status))
    .sort((x, y) => (x.status === 'activo' ? 0 : 1) - (y.status === 'activo' ? 0 : 1));
  setTimeout(() => { scanJobsCache = null; }, 60000);
  return scanJobsCache;
}
// Abre la cámara / archivos y sube cada ticket.
function scanFlow(jobId, after) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*,application/pdf'; inp.multiple = true;
  if (/android|iphone|ipad/i.test(navigator.userAgent)) inp.setAttribute('capture', 'environment');
  inp.onchange = async () => {
    const files = [...inp.files]; if (!files.length) return;
    toast(files.length > 1 ? t('Reading {n} receipts…', { n: files.length }) : t('Reading receipt…'));
    const results = [];
    for (const f of files) {
      try { results.push(await api('POST', '/api/scans', { file: await readDocFile(f, true), job_id: jobId || undefined })); }
      catch (e) { toast(e.message, true); }
    }
    if (results.length) scanResults(results, after);
  };
  inp.click();
}
function scanSummary(s) {
  const d = s.expense ? { vendor: s.expense.vendor, total_cents: s.expense.amount_cents, date: s.expense.date } : s.data || {};
  return `${esc(d.vendor || t('Store not read'))} · <b>${d.total_cents ? fmt(d.total_cents) : '—'}</b>${d.date ? ' · ' + fdate(d.date) : ''}`;
}
// Ventana con el resultado de cada ticket.
// v2.39.5: subs de cada obra (para "Invoice de un sub") y adivinar el sub por el nombre que leyó la AI.
let SUBOPTS = null;
function guessSub(s, jobId) {
  const da = s.data || {}, j = (SUBOPTS || []).find(x => x.id === (jobId || s.job_id)); if (!j || !da.vendor) return null;
  const w = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(y => y.length >= 4 && !['construction', 'services', 'llc', 'inc', 'demo', 'roofing'].includes(y));
  const vw = new Set(w(da.vendor + ' ' + (da.text || '').slice(0, 120)));
  return j.subs.find(x => w(x.name).some(y => vw.has(y))) || null;
}
async function scanResults(list, after) {
  const jobs = await scanJobs();
  if (SUBINV() && ME.role !== 'sales') SUBOPTS = ((await api('GET', '/api/sub-invoices/options').catch(() => null)) || {}).jobs || [];
  const opts = sel => jobs.map(j => `<option value="${j.id}" ${j.id === sel ? 'selected' : ''}>${esc(j.client_name)} (${jobCode(j.id)})</option>`).join('');
  const d = document.createElement('dialog');
  const render = () => {
    d.innerHTML = `<form method="dialog" novalidate><h2>${t('Scanned receipts')}</h2>${list.map((s, i) => {
      const da = s.data || {};
      if (s.status === 'guardado') return `<div class="scan ok" data-i="${i}"><div>✓ <b>${t('Saved to {x}', { x: esc(s.job ? s.job.client_name : '') })}</b></div>
        <div class="small">${scanSummary(s)}</div><div class="small muted">${WHY()[s.why] || ''}</div>
        <div class="row"><select data-mv style="width:auto;min-height:36px">${opts(s.job_id)}</select><button type="button" class="sm" data-move>${t('Change job')}</button></div></div>`;
      if (s.status === 'descartado') return s.why === 'subinv' ? `<div class="scan ok small">✓ <b>${t('Sent as the sub\'s invoice')}</b>${s.subinv ? ' · ' + esc(s.subinv) : ''} — ${t('the other owner approves it.')}</div>` : `<div class="scan small muted">${t('Discarded')}</div>`;
      return `<div class="scan todo" data-i="${i}"><div>${s.job && !s.duplicate ? `<b>👀 ${t('Check it and tap Save')}</b> <span class="small muted">· ${t('the app thinks it belongs to')} <b>${esc(s.job.client_name)}</b></span>` : `<b>${t('To assign')}</b> ${s.job ? `<span class="small muted">· ${t('suggested')}: ${esc(s.job.client_name)} (${WHY()[s.why] || ''})</span>` : ''}`}</div>
        ${s.duplicate ? `<div class="compare small dupwarn">⚠️ <b>${t('Possible duplicate receipt.')}</b> ${s.duplicate.same_scan ? t('This same photo was already scanned.') : s.duplicate.pending_scan ? t('It was already scanned on {d}{x} and is not saved yet. Discard one of the two.', { d: fdate(String(s.duplicate.scanned_at || '').slice(0, 10)), x: s.duplicate.by_name ? ' (' + esc(s.duplicate.by_name) + ')' : '' }) : t('Looks like a duplicate: there is already an expense of {m} on {d} at {x}.', { m: fmt(s.duplicate.amount_cents), d: fdate(s.duplicate.date), x: esc(s.duplicate.client_name) })}</div>` : ''}
        ${s.error || !s.data ? (ME.role === 'worker'
          ? `<div class="scan-help">📷 ${t('The app could not read this receipt.')} ${t('If you know the total, type it and tap Save. If not, tap “Let the office finish it”.')}</div>`
          : `<div class="small muted">${t('The receipt could not be read automatically: fill in the details.')}${s.error ? ` <span class="small">(${esc(String(s.error).slice(0, 160))})</span>` : ''}</div>${s.why === 'oficina' ? `<div class="small">📨 ${t('The sub sent it for the office to finish.')}</div>` : ''}`) : ''}
        ${SUBINV() && ME.role !== 'sales' ? `<div class="kind-row" role="radiogroup"><span class="small"><b>${t('What is it?')}</b></span>
          <label class="kind-opt"><input type="radio" name="kind${i}" value="gasto" ${guessSub(s) ? '' : 'checked'}> 🧾 ${t('Purchase receipt (expense)')}</label>
          <label class="kind-opt"><input type="radio" name="kind${i}" value="subinv" ${guessSub(s) ? 'checked' : ''}> 👷 ${t('Invoice from a sub')}</label></div>
          ${da.doc_type === 'invoice' ? `<div class="small muted">💡 ${guessSub(s) ? t('Looks like an invoice from {x}.', { x: esc(guessSub(s).name) }) : t('Looks like an invoice. If it is from a sub, choose “Invoice from a sub”.')}</div>` : ''}
          <div class="subinv-p" hidden><div class="fields"><div class="field full"><label>${t('Which sub?')}</label><select data-k="sub_id"><option value="">—</option></select></div>
            <div class="field"><label>${t('Invoice number')}</label><input data-k="number" value="${esc(da.ticket || '')}"></div></div>
            <div class="hint">${t('It is sent as an invoice on behalf of the sub: it waits and the other owner approves it. The receipt is not saved as an expense, so it is not counted twice.')}</div></div>` : ''}
        ${da.lines && da.lines.length && !(BOSS() && da.lines.length > 1) ? `<details class="items-d"><summary>📋 ${t('Receipt items ({n})', { n: da.lines.length })}</summary>${itemsTable(da.lines, { tax_cents: da.tax_cents, total_cents: da.total_cents })}</details>` : ''}
        <div class="fields"><div class="field full"><label>${t('Job')}</label><select data-k="job_id"><option value="">—</option>${opts(s.job_id)}</select></div>
        ${BOSS() ? `<div class="field full" data-gasto><label>${t('Line item / trade')}</label><select data-k="line_id" data-lines><option value="">${t('Line item (the app suggests it)')}</option></select></div>` : ''}
        ${BOSS() && da.lines && da.lines.length > 1 ? `<div class="field full" data-gasto><label>📋 ${t('Receipt items ({n})', { n: da.lines.length })} · ${t('trade for each one')}</label>
          <div class="iitems">${da.lines.map((l, k) => `<div class="iit" data-li="${k}"><div class="iit-t"><span>${esc(l.desc)}${l.qty && l.qty !== 1 ? ` <span class="small muted">${esc(String(l.qty))} × ${l.unit_cents != null ? fmt(l.unit_cents) : ''}</span>` : ''}</span><b class="num">${l.amount_cents != null ? fmt(l.amount_cents) : '—'}</b></div>
            <select data-iline aria-label="${t('Line item / trade')}"><option value="">${t('= the line item above')}</option></select></div>`).join('')}</div>
          <div class="hint">${t('All go to the line item above. Change only the ones from another trade: when you save, the receipt splits itself and the tax is shared out.')}</div></div>` : ''}
        <div class="field"><label>${t('Amount ($)')}</label><input data-k="amount" inputmode="decimal" value="${da.total_cents ? (da.total_cents / 100).toFixed(2) : ''}"></div>
        <div class="field"><label>${t('Date')}</label><input data-k="date" type="date" value="${esc(da.date || today())}"></div>
        <div class="field"><label>${t('Where')}</label><input data-k="vendor" value="${esc(da.vendor || '')}"></div>
        <div class="field" data-gasto><label>${t('Category')}</label><select data-k="category">${CATS().filter(c => BOSS() || c.key !== 'subcontratistas').map(c => `<option value="${c.key}" ${c.key === (da.category || 'material') ? 'selected' : ''}>${esc(L(c))}</option>`).join('')}</select></div></div>
        <div class="row"><a class="btn sm" data-viewer data-mime="${esc(s.mime || '')}" href="/api/scans/${s.id}/file">🧾 ${t('View receipt#ver-ticket')}</a><button type="button" class="sm" data-gasto data-full>➗ ${t('With number / split')}</button>${(s.data || {}).lines && s.data.lines.length > 1 && BOSS() ? `<button type="button" class="sm" data-gasto data-items>📋 ${t('Split by item ({n})', { n: s.data.lines.length })}</button>` : ''}${ME.role === 'worker' && s.why !== 'oficina' ? `<button type="button" class="sm" data-office>📨 ${t('Let the office finish it')}</button>` : ''}<button type="button" class="sm danger" data-disc>${t('Dismiss')}</button><button type="button" class="sm primary" data-gasto data-save>✓ ${t('Save expense')}</button><button type="button" class="sm primary" data-subsend hidden>👷 ${t('Send as the sub\'s invoice')}</button></div></div>`;
    }).join('')}<div class="foot"><button class="primary" type="submit">${t('Done')}</button></div></form>`;
    $$('.scan[data-i]', d).forEach(el => {
      const i = Number(el.dataset.i), s = list[i];
      // v2.39.5: ¿ticket de compra o invoice de un sub?
      const kinds = $$(`input[name="kind${i}"]`, el), sp = $('.subinv-p', el), ss = $('[data-k="sub_id"]', el), sb = $('[data-subsend]', el);
      const fillSubs = () => { if (!ss) return; const jid = Number($('[data-k="job_id"]', el).value), j = (SUBOPTS || []).find(x => x.id === jid), g = guessSub(s, jid);
        ss.innerHTML = `<option value="">${j ? t('Choose the sub…') : t('First choose the job')}</option>` + (j ? j.subs.map(x => `<option value="${x.id}" ${g && g.id === x.id ? 'selected' : ''}>${esc(x.name)}${x.trade ? ' · ' + esc(x.trade) : ''}</option>`).join('') : ''); };
      const setKind = () => { const sub = kinds.some(k => k.checked && k.value === 'subinv');
        $$('[data-gasto]', el).forEach(x => { x.hidden = sub; }); if (sp) sp.hidden = !sub; if (sb) sb.hidden = !sub; if (sub) fillSubs(); };
      kinds.forEach(k => { k.onchange = setKind; }); if (kinds.length) { setKind(); $('[data-k="job_id"]', el).addEventListener('change', () => { if (!sp.hidden) fillSubs(); }); }
      if (sb) sb.onclick = async () => {
        const v = k => $(`[data-k="${k}"]`, el).value;
        try {
          if (!v('job_id')) throw new Error(t('Choose the job'));
          if (!v('sub_id')) throw new Error(t('Choose the sub…'));
          const r = await api('POST', `/api/scans/${s.id}/sub-invoice`, { job_id: Number(v('job_id')), sub_id: Number(v('sub_id')), number: v('number'), date: v('date'), vendor: v('vendor'), total_cents: toCents(v('amount')) });
          list[i] = { ...s, status: 'descartado', why: 'subinv', subinv: r.number }; toast(t('Invoice {x} sent on behalf of the sub. The other owner approves it.', { x: r.number })); render();
        } catch (e) { toast(e.message, true); }
      };
      const sv = $('[data-save]', el); if (sv) sv.onclick = async () => {
        const v = k => $(`[data-k="${k}"]`, el).value;
        try {
          if (!v('job_id')) throw new Error(t('Choose the job'));
          const ln = $('[data-k="line_id"]', el), top = ln ? ln.value : '';
          // v2.38.5: si algún artículo va a otro trade, el ticket se divide solo (un gasto por trade, impuesto repartido).
          const da = s.data || {}, its = $$('[data-iline]', el).map((x, k) => ({ k, line: x.value || top }));
          if (its.length && new Set(its.map(x => x.line)).size > 1) {
            const total = toCents(v('amount')), tax = da.tax_cents || 0, sub = total - tax;
            if (!(sub > 0)) throw new Error(t('Check the amount'));
            const groups = new Map();
            for (const x of its) { const l = da.lines[x.k]; if (!groups.has(x.line)) groups.set(x.line, { line: x.line, names: [], cents: 0 }); const g = groups.get(x.line); g.names.push(l.desc); g.cents += l.amount_cents || 0; }
            let gl = [...groups.values()].sort((a, b) => b.cents - a.cents);
            while (gl.length > 1 && gl[gl.length - 1].cents <= 0) { const g = gl.pop(); gl[0].cents += g.cents; gl[0].names.push(...g.names); }
            gl[0].cents += sub - gl.reduce((a, g) => a + g.cents, 0);
            if (gl.some(g => g.cents <= 0)) throw new Error(t('The items do not match the amount: use “With number / split”.'));
            const rb = { vendor: v('vendor'), ticket: da.ticket || '', date: v('date'), pay_method: '', subtotal_cents: sub, tax_cents: tax, scan_id: s.id,
              lines: gl.map(g => ({ kind: 'obra', job_id: Number(v('job_id')), line_id: g.line ? Number(g.line) : undefined, category: v('category'), description: g.names.join(', ').slice(0, 300), subtotal_cents: g.cents })) };
            // v2.39.1: si parece repetido se pregunta; si el número de ticket ya está registrado, no se guarda aquí.
            let r;
            try { r = await api('POST', '/api/receipts', rb); }
            catch (e) {
              if (e.status !== 409 || !(e.data && e.data.possible)) throw e;
              if (!await confirmDialog('⚠️ ' + e.message, t('Yes, it\'s a different receipt: save'))) return;
              r = await api('POST', '/api/receipts', { ...rb, confirm_dup: true });
            }
            if (r && r.pending) { render(); return; }
            list[i] = { ...s, status: 'guardado', why: '', job: r.expenses.length ? s.job : null, expense: { vendor: v('vendor'), amount_cents: r.total_cents, date: v('date') } };
            toast(t('Receipt split into {n} trades: {m}', { n: gl.length, m: fmt(r.total_cents) })); render(); return;
          }
          const body = { job_id: Number(v('job_id')), line_id: top ? Number(top) : undefined, amount_cents: toCents(v('amount')), date: v('date'), vendor: v('vendor'), category: v('category') };
          // v2.39.1: si parece repetido, el servidor no lo guarda solo: se pregunta.
          try { list[i] = await api('POST', `/api/scans/${s.id}/file`, body); }
          catch (e) {
            if (e.status !== 409) throw e;
            if (!await confirmDialog('⚠️ ' + e.message, t('Yes, it\'s a different receipt: save'))) return;
            list[i] = await api('POST', `/api/scans/${s.id}/file`, { ...body, confirm_duplicate: true });
          }
          toast(t('Expense saved')); render();
        } catch (e) { toast(e.message, true); }
      };
      // v2.38.1: cuando todo el ticket va a un solo trade, se escoge aquí la partida (antes solo al dividirlo).
      const ls = $('[data-lines]', el), js = $('[data-k="job_id"]', el);
      const isel = $$('[data-iline]', el);
      const fillLines = async () => {
        const id = Number(js.value); ls.innerHTML = `<option value="">${t('Line item (the app suggests it)')}</option>`; ls.disabled = !id;
        isel.forEach(x => { x.innerHTML = `<option value="">${t('= the line item above')}</option>`; x.disabled = !id; });
        if (!id) return;
        const r = await api('GET', `/api/jobs/${id}/lines`).catch(() => []);
        if (Number(js.value) !== id) return;
        (r.lines || r || []).filter(l => l.status !== 'cancelado').forEach(l => { const name = [l.code, l.trade].filter(Boolean).join(' ') || l.description || ('#' + l.id);
          [ls, ...isel].forEach(x => { const o = document.createElement('option'); o.value = l.id; o.textContent = name; x.appendChild(o); }); });
        // Los artículos que ya se habían puesto en una partida (al dividir antes) se recuerdan.
        isel.forEach((x, k) => { const l = ((s.data || {}).lines || [])[k]; if (l && l._line && [...x.options].some(o => o.value === String(l._line))) x.value = String(l._line); });
      };
      if (ls && js) { js.addEventListener('change', fillLines); fillLines(); }
      const itb = $('[data-items]', el); if (itb) itb.onclick = async () => { const r = await receiptDialog({ scan: s, items: true }); if (r && !r.pending) { list[i] = { ...s, status: 'guardado', why: '', job: r.expenses.length ? s.job : null, expense: { vendor: (s.data || {}).vendor, amount_cents: r.total_cents, date: (s.data || {}).date } }; render(); } };
      const fu = $('[data-full]', el); if (fu) fu.onclick = async () => { const r = await receiptDialog({ scan: s }); if (r && !r.pending) { list[i] = { ...s, status: 'guardado', why: '', job: r.expenses.length ? s.job : null, expense: { vendor: (s.data || {}).vendor, amount_cents: r.total_cents, date: (s.data || {}).date } }; render(); } };
      const of = $('[data-office]', el); if (of) of.onclick = async () => { try { list[i] = await api('POST', `/api/scans/${s.id}/office`); toast(t('Done: the office will finish it.')); render(); } catch (e) { toast(e.message, true); } };
      const ds = $('[data-disc]', el); if (ds) ds.onclick = async () => { await act(() => api('POST', `/api/scans/${s.id}/discard`)); list[i] = { ...s, status: 'descartado' }; render(); };
      const mv = $('[data-move]', el); if (mv) mv.onclick = async () => {
        try { list[i] = await api('POST', `/api/scans/${s.id}/move`, { job_id: Number($('[data-mv]', el).value) }); toast(t('Moved')); render(); } catch (e) { toast(e.message, true); }
      };
    });
  };
  render();
  document.body.appendChild(d);
  d.addEventListener('close', () => {
    // Un sub que cierra sin guardar: el ticket no se pierde, se le manda a la oficina para que lo termine.
    if (ME.role === 'worker') { const left = list.filter(x => x.status === 'por_asignar' && x.why !== 'oficina'); if (left.length) { Promise.all(left.map(x => api('POST', `/api/scans/${x.id}/office`).catch(() => {}))).then(() => toast(t('Your receipt was left for the office to finish.'))); } }
  }, { once: true });
  d.addEventListener('close', () => { d.remove(); if (after) after(); ME.pending !== undefined && api('GET', '/api/status').then(st => { ME.pending = st.user.pending; renderNav(); }).catch(() => {}); });
  d.showModal();
}
// Dueño: tickets que esperan obra.
async function ownerScansCard(box, refresh) {
  const [all, st] = await Promise.all([api('GET', '/api/scans'), api('GET', '/api/scans/status').catch(() => ({ ai: true }))]);
  const todo = all.filter(s => s.status === 'por_asignar');
  if (!todo.length) { box.remove(); return; }
  box.className = 'card notices';
  const why = s => [s.why === 'oficina' ? `📨 ${t('the sub asked the office to finish it')}` : '', (s.error || !s.data) ? `⚠️ ${t('could not be read')}${s.error ? ': ' + esc(s.error.slice(0, 140)) : ''}` : s.job ? `${t('suggested')}: ${esc(s.job.client_name)}` : t('no job')].filter(Boolean).join(' · ');
  box.innerHTML = `<div class="row between"><h2>📷 ${t('Receipts to finish')}</h2><button class="sm primary" data-all>${t('Review ({n})', { n: todo.length })}</button></div>
    ${st.ai === false ? `<p class="small neg">⚠️ ${t('Automatic receipt reading is off: the AI key is missing on the server (Render → Environment). Until then, receipts have to be filled in by hand.')}</p>` : todo.some(s => s.error) && BOSS() && !ME.isPm ? `<p class="small">${t('Some receipts could not be read.')} <button type="button" class="sm" id="aichk">🧪 ${t('Test the AI')}</button></p>` : ''}
    ${todo.slice(0, 6).map(s => `<div class="scanrow"><a class="scanthumb" data-viewer data-mime="${esc(s.mime || '')}" href="/api/scans/${s.id}/file">${/pdf/.test(s.mime || '') ? '📄' : `<img src="/api/scans/${s.id}/file" alt="" loading="lazy">`}</a>
      <div class="small"><b>${esc(s.by_name || '')}</b> · ${fdate(String(s.created_at || '').slice(0, 10))}<div>${scanSummary(s)}</div><div class="muted">${why(s)}${s.duplicate ? ' · ⚠️ ' + t('possible duplicate') : ''}</div></div></div>`).join('')}`;
  $('[data-all]', box).onclick = () => scanResults(todo, refresh);
}
// Botón flotante de escanear (teléfono).
function renderFab() {
  let fab = $('#fab');
  if (!ME || !['owner', 'pm', 'admin'].includes(ME.role)) { if (fab) fab.remove(); return; } // el sub tiene su botón grande en la pantalla
  if (!fab) { fab = document.createElement('button'); fab.id = 'fab'; document.body.appendChild(fab); }
  fab.innerHTML = `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg><span>${t('Scan')}</span>`;
  fab.setAttribute('aria-label', t('Scan receipt'));
  fab.onclick = () => { const m = /^#\/obra\/(\d+)/.exec(location.hash); scanFlow(m ? Number(m[1]) : null, () => route()); };
}

// ================= CASOS: problemas y preguntas con fotos =================
const CASE_ST = () => ({ abierto: BOSS() ? t('Open') : t('Under review'), esperando_cliente: ME.role === 'client' ? t('Waiting for your answer') : t('Waiting for the client'), resuelto: t('Resolved') });
const CASE_BADGE = { abierto: 'b-en_progreso', esperando_cliente: 'b-pendiente', resuelto: 'b-hecho' };
const fstamp = s => s ? new Date(s.replace(' ', 'T') + 'Z').toLocaleString(LANG === 'en' ? 'en-US' : 'es-MX', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
// Responsable y fecha límite de un caso, en una línea.
function caseMeta(c) {
  if (ME.role === 'client') return '';
  const who = c.assignee_name ? `📌 ${c.mine ? t('You are in charge') : t('In charge: {x}', { x: esc(c.assignee_name) })}` : (BOSS() ? `<span class="muted">📌 ${t('Nobody in charge')}</span>` : '');
  const due = c.due_date ? `<span class="badge ${c.overdue ? 'b-late' : 'b-pendiente'}">${c.overdue ? t('Overdue') + ' · ' : ''}${t('due {d}#para-el-d', { d: fdate(c.due_date) })}</span>` : '';
  return [who, due].filter(Boolean).map(x => `<span>${x}</span>`).join('');
}
function caseRows(list, showJob) {
  if (!list.length) return `<p class="empty">${ME.role === 'client' ? t('If you have a question about your project, ask us here with photos.') : t('No cases. When there is a problem or a question, open it here with photos.')}</p>`;
  return list.map(c => `<div class="case-row ${c.unread ? 'unread' : ''}" data-case="${c.id}">
    <div class="ic">${c.kind === 'pregunta' ? '❓' : '⚠️'}</div>
    <div style="flex:1;min-width:0"><div class="title">${c.urgent ? `<span class="badge b-urg">${t('Urgent')}</span> ` : ''}${esc(c.title_tr || c.title)}${c.title_tr ? ' <span class="small muted" title="' + esc(c.title) + '">🌐</span>' : ''}</div>
      <div class="small muted">${[showJob ? esc(c.client_name) : '', esc(c.by_name), c.last ? fstamp(c.last.at) : ''].filter(Boolean).join(' · ')}</div>
      ${c.last ? `<div class="small ellip">${c.last.by ? `<b>${esc(c.last.by)}:</b> ` : ''}${esc(c.last.body_tr || c.last.body)}</div>` : ''}
      ${c.status !== 'resuelto' && (c.assignee_name || c.due_date) ? `<div class="case-plan small">${caseMeta(c)}</div>` : ''}</div>
    <div class="col-end"><span class="badge ${CASE_BADGE[c.status]}">${CASE_ST()[c.status]}</span>${c.unread ? `<span class="dot-new">${c.unread}</span>` : ''}
      ${BOSS() && c.client_visible ? `<span class="small muted">👁 ${t('client')}</span>` : ''}</div></div>`).join('');
}
function bindCaseRows(root, after) { $$('[data-case]', root).forEach(r => { r.onclick = () => openCase(Number(r.dataset.case), after); }); }

// Selector de varias fotos (se achican antes de subir).
function photoPicker(el) {
  const files = [];
  const draw = () => {
    el.innerHTML = `<div class="pp">${files.map((f, i) => `<span class="thumb"><img src="${f}" alt=""><button type="button" data-rm="${i}" aria-label="x">×</button></span>`).join('')}
      <label class="btn sm">📷 ${t('Add photos')}<input type="file" accept="image/*" multiple hidden></label></div>`;
    $('input', el).onchange = async e => {
      for (const f of [...e.target.files].slice(0, 8 - files.length)) { try { files.push(await compressImage(f, 1600, 0.8)); } catch { toast(t('Could not read the file'), true); } }
      draw();
    };
    $$('[data-rm]', el).forEach(b => { b.onclick = () => { files.splice(Number(b.dataset.rm), 1); draw(); }; });
  };
  draw();
  return () => files.slice();
}

// "Mis pendientes": lo que le toca a esta persona (casos a su cargo, sin leer o esperando su respuesta, y tareas atrasadas).
async function myPendingCard(box, after) {
  let list = [];
  try { list = await api('GET', '/api/my-pending'); } catch { box.remove(); return; }
  if (!list.length) { box.className = 'card mypend ok'; box.innerHTML = `<h2>✅ ${t('My to-dos')}</h2><p class="small muted">${t('Nothing pending. Cases in your charge, cases waiting for your answer and late tasks will show here.')}</p>`; return; }
  const WHY = { unread: t('New message'), your_turn: t('Your turn to answer'), assigned: t('In your charge') };
  box.className = 'card mypend';
  box.innerHTML = `<div class="row between"><h2>📌 ${t('My to-dos')} <span class="badge b-late">${list.length}</span></h2></div>
    ${list.slice(0, 12).map(x => `<div class="pend-row" ${x.kind === 'case' ? `data-pcase="${x.id}"` : x.kind === 'permit_insp' ? `data-pinsp="${x.id}" data-job="${x.job_id}"` : x.kind === 'insp_result' ? `data-pres="${x.id}"` : x.kind === 'roughin' ? `data-prough="${x.id}" data-job="${x.job_id}"` : x.kind === 'avail' ? `data-pavail="${x.id}"` : `data-go="#/obra/${x.job_id}${x.kind === 'selection' ? '/materiales' : ''}"`}>
      <span class="ic">${x.kind === 'selection' ? '🎨' : x.kind === 'case' ? (x.urgent ? '🚨' : '💬') : x.kind === 'permit_insp' ? '🏛️' : x.kind === 'insp_result' ? '⏰' : x.kind === 'roughin' ? '📷' : x.kind === 'avail' ? '📅' : '🗓️'}</span>
      <div style="flex:1;min-width:0"><b>${x.kind === 'selection' ? (x.changed ? t('The client changed an approved item: {x}', { x: esc(x.title) }) : t('The client still has to choose: {x}', { x: esc(x.title) })) + (x.blocks ? ` <span class="badge b-late">${t('Holds up the task')}</span>` : '') : x.kind === 'permit_insp' ? t('Permit approved: which inspections did the city require?') : x.kind === 'insp_result' ? t('Did the inspection pass? {x}', { x: esc(x.title) }) : x.kind === 'roughin' ? t('Confirm with a photo before they close: {x}', { x: esc(x.title) }) : x.kind === 'avail' ? t('Can you start this job on {d}?', { d: fdate(x.due) }) : esc(x.kind === 'task' ? taskTitle(x.title) : (x.title_tr || x.title))}</b><div class="small muted">${esc(x.job)}${x.kind === 'permit_insp' ? ' · ' + esc(x.title) : ''}${x.who ? ' · ' + esc(x.who) : ''}</div></div>
      <div class="col-end">${x.kind === 'case' ? `<span class="badge ${x.why === 'assigned' ? 'b-pendiente' : 'b-en_progreso'}">${WHY[x.why]}</span>` : x.kind === 'permit_insp' ? `<span class="badge b-late">${t('Enter')}</span>` : x.kind === 'insp_result' ? `<span class="badge b-late">${t('No result')}</span>` : x.kind === 'roughin' ? `<span class="badge b-pendiente">📷 ${t('Photo')}</span>` : x.kind === 'avail' ? `<span class="badge b-late">${t('Answer')}</span>` : `<span class="badge ${x.overdue ? 'b-late' : 'b-en_progreso'}">${x.overdue ? t('Late') : t('Today')}</span>`}
        ${x.due ? `<span class="small ${x.overdue ? 'neg' : 'muted'}">${x.kind === 'case' && x.overdue ? t('Overdue') + ' · ' : ''}${fdate(x.due)}</span>` : ''}</div></div>`).join('')}
    ${list.length > 12 ? `<p class="small muted">${t('And {n} more.', { n: list.length - 12 })}</p>` : ''}`;
  $$('[data-pcase]', box).forEach(r => { r.onclick = () => openCase(Number(r.dataset.pcase), after); });
  $$('[data-pres]', box).forEach(r => { r.onclick = async () => { if (await inspResultDialog({ id: Number(r.dataset.pres), name: (list.find(x => x.kind === 'insp_result' && x.id === Number(r.dataset.pres)) || {}).title })) { if (after) after(); else myPendingCard(box, after); } }; });
  $$('[data-prough]', box).forEach(r => { r.onclick = async () => { if (await roughConfirmDialog({ id: Number(r.dataset.prough), label: (list.find(x => x.kind === 'roughin' && x.id === Number(r.dataset.prough)) || {}).title })) { if (after) after(); else myPendingCard(box, after); } }; });
  $$('[data-pavail]', box).forEach(r => { r.onclick = async () => { const x = list.find(y => y.kind === 'avail' && y.id === Number(r.dataset.pavail)); if (await availDialog({ id: x.id, client_name: x.job, needed_date: x.due })) { if (after) after(); else myPendingCard(box, after); } }; });
  $$('[data-pinsp]', box).forEach(r => { r.onclick = async () => { if (await inspectionsDialog(Number(r.dataset.job), Number(r.dataset.pinsp))) { if (after) after(); else myPendingCard(box, after); } }; });
  $$('[data-go]', box).forEach(r => { r.onclick = () => { location.hash = r.dataset.go; }; });
}

// Abrir un caso nuevo.
async function newCaseDialog({ jobId, jobs, after }) {
  const isOwner = BOSS(), isClient = ME.role === 'client';
  let people = [];
  const loadPeople = async jid => { try { people = jid ? await api('GET', `/api/issues-people?job_id=${jid}`) : []; } catch { people = []; } };
  if (isOwner && jobId) await loadPeople(jobId);
  const ROLEN = { owner: t('Owner'), pm: 'PM', worker: t('Sub') };
  const peopleFields = () => `<div class="field full"><label>${t('Subs on the case')}</label><div class="pick-people">${people.filter(p => p.role === 'worker').map(p => `<label class="check"><input type="checkbox" name="member" value="${p.id}"> <span>${esc(p.name)}${p.trade ? `<br><span class="small muted">${esc(p.trade)}</span>` : ''}</span></label>`).join('') || `<span class="small muted">${t('This job has no subs with app access.')}</span>`}</div>
      <div class="small muted">${t('They see and answer the internal part of the case. They never see what is said with the client.')}</div></div>
    <div class="field"><label>${t('Person in charge')}</label><select name="assignee"><option value="">${t('— nobody in charge —')}</option>${people.map(p => `<option value="${p.id}">${esc(p.name)}${p.me ? ' (' + t('me') + ')' : ''} · ${ROLEN[p.role] || ''}</option>`).join('')}</select></div>
    <div class="field"><label>${t('Due date')}</label><input type="date" name="due"></div>`;
  const d = document.createElement('dialog');
  d.innerHTML = `<form novalidate><h2>${isClient ? t('Ask a question') : t('New case')}</h2>
    <p class="small muted">${isClient ? t('Tell us your question and send photos if they help. We\'ll answer you in the app.')
      : ME.role === 'worker' ? t('Explain the problem and send photos. Only the company sees it: they decide and, if needed, talk to the homeowner. Don\'t continue with that part until they answer.')
      : t('Internal: seen by the owners (and the sub you choose). For the client: they get the explanation with the photos.')}</p>
    <div class="fields">
    ${jobId ? '' : `<div class="field full"><label>${t('Job')}</label><select name="job_id">${(jobs || []).map(j => `<option value="${j.id}">${esc(j.client_name)}${j.address ? ' — ' + esc(j.address) : ''}</option>`).join('')}</select></div>`}
    ${isClient ? '' : `<div class="field"><label>${t('Type')}</label><select name="kind"><option value="problema">⚠️ ${t('Problem or obstacle')}</option><option value="pregunta">❓ ${t('Question')}</option></select></div>
      <div class="field"><label class="check"><input type="checkbox" name="urgent"> ${t('Urgent: work is stopped')}</label></div>`}
    ${isOwner ? `<div class="field full"><label>${t('Who sees it?')}</label><select name="who"><option value="int">${t('Internal (company and the subs you pick)')}</option><option value="cli">${t('For the client (homeowner)')}</option></select></div>
      <div data-people class="fields full" style="grid-column:1/-1">${peopleFields()}</div>` : ''}
    <div class="field full"><label>${t('What is it about?')} *</label><input name="title" maxlength="140" placeholder="${esc(isClient ? t('E.g.: Is this the stone color we chose?') : t('E.g.: Gas line where the footing goes'))}"></div>
    <div class="field full"><label>${t('Explanation')} *</label><textarea name="body" rows="5" placeholder="${esc(isClient ? '' : t('What you found, where, what options you see and what needs to be decided.'))}"></textarea></div>
    <div class="field full"><label>${t('Photos')}</label><div data-pp></div></div></div>
    <p class="error-msg" hidden></p>
    <div class="foot"><button type="button" data-x>${t('Cancel')}</button><button class="primary" type="submit">${t('Send')}</button></div></form>`;
  document.body.appendChild(d);
  const getPhotos = photoPicker($('[data-pp]', d));
  $('[data-x]', d).onclick = () => d.close();
  d.addEventListener('close', () => d.remove());
  if (isOwner && !jobId) {
    const sel = $('[name=job_id]', d);
    const refresh = async () => { await loadPeople(Number(sel.value)); $('[data-people]', d).innerHTML = peopleFields(); };
    sel.onchange = refresh; refresh();
  }
  $('form', d).onsubmit = async e => {
    e.preventDefault();
    const f = e.target, btn = $('button[type=submit]', d);
    const who = f.who ? f.who.value : '';
    const memberIds = $$('[name=member]:checked', d).map(x => Number(x.value));
    const body = { job_id: jobId || Number(f.job_id.value), title: f.title.value, body: f.body.value, kind: f.kind ? f.kind.value : 'pregunta', urgent: f.urgent ? f.urgent.checked : false,
      photos: getPhotos(), member_ids: isOwner ? memberIds : undefined, assignee_id: isOwner && f.assignee && f.assignee.value ? Number(f.assignee.value) : undefined,
      due_date: isOwner && f.due ? f.due.value : undefined, to_client: who === 'cli' };
    btn.disabled = true;
    try {
      const c = await api('POST', '/api/issues', body);
      d.close(); toast(t('Sent#enviado'));
      if (after) after();
      caseShare(c, who === 'cli' ? 'cliente' : 'interno', body.title);
    } catch (err) { const m = $('.error-msg', d); m.hidden = false; m.textContent = err.message; btn.disabled = false; }
  };
  d.showModal();
}

// Después de mandar: avisar por WhatsApp a quien corresponde (en su idioma).
async function caseShare(c, visibility, title) {
  const job = c.client_name || '';
  if (ME.role === 'client') return;
  let people = [];
  if (ME.role === 'worker') {
    try { people = (await api('GET', '/api/contacts/owners')).filter(o => o.phone).map(o => ({ ...o, text: tl(o.lang, '{who} opened a case at {job}: “{x}”. See it with photos in the app: {url}', { who: ME.name, job, x: title, url: appUrl() }) })); } catch { /* */ }
  } else {
    let full; try { full = await api('GET', `/api/issues/${c.id}`); } catch { return; }
    if (visibility === 'cliente' && full.client) {
      const l = full.client.lang || 'es';
      people.push({ name: full.client.name, phone: full.client.phone, email: full.client.email, lang: l, client: true,
        text: tl(l, 'Elevated Exteriors: we have something to discuss about your project: “{x}”. See it with photos in the app: {url}', { x: title || full.title, url: appUrl() })
          + (full.client.has_portal ? '' : ' ' + tl(l, '(Ask us for your app access if you don\'t have it yet.)')) });
    }
    if (visibility === 'interno') for (const w of (full.workers || (full.worker ? [full.worker] : []))) {
      const l = w.lang || 'es';
      people.push({ name: w.name, phone: w.phone, lang: l, text: tl(l, 'Elevated Exteriors: there is a reply about “{x}” at {job}. See it in the app: {url}', { x: title || full.title, job: full.client_name, url: appUrl() }) });
    }
  }
  if (!people.length) return;
  const d = document.createElement('dialog');
  d.innerHTML = `<form method="dialog"><h2>${t('Notify by message')}</h2><p class="small muted">${t('It\'s already in the app. So they see it fast, also send them a message:')}</p>
    ${people.map(p => `<div class="share-item"><b>${esc(p.name)}</b> <span class="small muted">· ${p.client ? t('Client') : ''} ${p.lang === 'en' ? 'English' : 'Español'}</span><p class="small msg">${esc(p.text)}</p><div class="row">${sendButtons(p.phone, p.text, p.email, 'Elevated Exteriors')}</div></div>`).join('')}
    <div class="foot"><button class="primary" type="submit">${t('Done')}</button></div></form>`;
  document.body.appendChild(d);
  $$('[data-copy]', d).forEach(b => { b.onclick = async e => { e.preventDefault(); try { await navigator.clipboard.writeText(b.dataset.copy); toast(t('Copied')); } catch { toast(t('Could not copy'), true); } }; });
  d.addEventListener('close', () => d.remove());
  d.showModal();
}

// Ver la conversación de un caso y responder.
async function openCase(id, after) {
  let c;
  try { c = await api('GET', `/api/issues/${id}`); } catch (e) { toast(e.message, true); return; }
  const isOwner = BOSS();
  const d = document.createElement('dialog'); d.className = 'case-dlg';
  const allPhotos = c.messages.flatMap(m => m.visibility === 'interno' ? m.photos : []);
  const draw = () => {
    d.innerHTML = `<form novalidate><div class="row between"><h2 style="margin:0">${c.kind === 'pregunta' ? '❓' : '⚠️'} ${esc(c.title_tr || c.title)}</h2><span class="badge ${CASE_BADGE[c.status]}">${CASE_ST()[c.status]}</span></div>
      <div class="small muted">${esc(c.client_name)}${c.urgent ? ' · <b>' + t('Urgent') + '</b>' : ''}${isOwner ? (c.client_visible ? ' · 👁 ' + t('the client sees it') : ' · 🔒 ' + t('the client doesn\'t see it')) : ''}</div>
      ${ME.role !== 'client' ? `<div class="case-plan">${caseMeta(c)}
        ${(c.members || []).length ? `<span>👥 ${c.members.map(m => esc(m.name)).join(', ')}</span>` : isOwner ? `<span class="muted">👥 ${t('No subs on this case')}</span>` : ''}</div>` : ''}
      ${c.status === 'resuelto' && c.decision && ME.role !== 'client' ? `<div class="decision">✔ <b>${t('Decision')}:</b> ${esc(c.decision)}</div>` : ''}
      <div class="thread">${c.messages.map(m => `<div class="msg-b ${m.mine ? 'mine' : ''} ${m.visibility === 'cliente' && isOwner ? 'to-client' : ''}">
        <div class="small muted">${esc(m.by)} · ${fstamp(m.at)}${isOwner ? ` · ${m.visibility === 'cliente' ? '👁 ' + t('for the client') : '🔒 ' + t('internal')}` : ''}</div>
        ${m.body ? `<div class="txt">${trx(m.body, m.body_tr, m.body_from)}</div>` : ''}
        ${m.photos.length ? `<div class="pp">${m.photos.map(p => `<span class="thumb"><img src="/files/${p}" data-view="${p}" alt="" loading="lazy"></span>`).join('')}</div>` : ''}</div>`).join('')}</div>
      <div class="compose">
        ${isOwner ? `<div class="row seg"><label><input type="radio" name="vis" value="interno" checked> 🔒 ${t('Internal')}${(c.members || []).length ? ' (+ ' + c.members.map(m => esc(m.name)).join(', ') + ')' : ''}</label>
          <label><input type="radio" name="vis" value="cliente"> 👁 ${t('For the client')}</label></div>
          <div data-cli hidden class="small">
            ${allPhotos.length ? `<div>${t('Case photos the client may see:')}</div><div class="pp">${allPhotos.map(p => `<label class="thumb pick"><img src="/files/${p}" alt=""><input type="checkbox" name="share" value="${p}"></label>`).join('')}</div>` : ''}
            <label class="check"><input type="checkbox" name="wait" checked> ${t('I need an answer or authorization from the client')}</label>
            <div class="muted">${t('The client never sees internal messages or costs. Only what you send here.')}</div></div>` : ''}
        <textarea name="body" rows="3" placeholder="${esc(t('Write your message…'))}"></textarea>
        <div data-pp></div>
        <p class="error-msg" hidden></p>
        <div class="foot">${isOwner ? (c.status === 'resuelto' ? `<button type="button" data-reopen>${t('Reopen')}</button>` : `<button type="button" data-resolve>✔ ${t('Close with decision')}</button>`) + `<button type="button" data-plan>📌 ${t('Owner and due date')}</button><button type="button" data-sub>👥 ${t('Subs')}</button>` : ''}
          <button type="button" data-x>${t('Close')}</button><button class="primary" type="submit">${t('Send')}</button></div></div></form>`;
    bindPhotoViews(d);
    const getPhotos = photoPicker($('[data-pp]', d));
    const f = $('form', d);
    if (isOwner) $$('[name=vis]', d).forEach(r => { r.onchange = () => { $('[data-cli]', d).hidden = f.vis.value !== 'cliente'; }; });
    $('[data-x]', d).onclick = () => d.close();
    f.onsubmit = async e => {
      e.preventDefault();
      const vis = isOwner ? f.vis.value : undefined;
      const btn = $('button[type=submit]', d); btn.disabled = true;
      try {
        await api('POST', `/api/issues/${id}/messages`, { body: f.body.value, photos: getPhotos(), visibility: vis,
          share_photos: vis === 'cliente' ? $$('[name=share]:checked', d).map(x => x.value) : undefined, wait_client: vis === 'cliente' ? f.wait.checked : undefined });
        toast(t('Sent#enviado'));
        c = await api('GET', `/api/issues/${id}`); draw();
        if (ME.role !== 'client') caseShare(c, vis || 'interno', c.title);
      } catch (err) { const m = $('.error-msg', d); m.hidden = false; m.textContent = err.message; btn.disabled = false; }
    };
    const rs = $('[data-resolve]', d); if (rs) rs.onclick = async () => {
      if (await formDialog({ title: t('Close with decision'), submit: t('Close case'), intro: `<p class="small muted">${t('The decision stays in the record (the sub sees it, not the client). If you want, also write a final message for the client.')}</p>`, fields: [
        { name: 'decision', label: t('Decision made'), type: 'textarea', required: true },
        { name: 'client_message', label: t('Message for the client (optional)'), type: 'textarea' }],
        onSubmit: v => api('POST', `/api/issues/${id}/resolve`, v) })) { toast(t('Case closed')); c = await api('GET', `/api/issues/${id}`); draw(); }
    };
    const ro = $('[data-reopen]', d); if (ro) ro.onclick = async () => { await act(() => api('POST', `/api/issues/${id}/reopen`)); c = await api('GET', `/api/issues/${id}`); draw(); };
    const pl = $('[data-plan]', d); if (pl) pl.onclick = async () => {
      let people = []; try { people = await api('GET', `/api/issues-people?job_id=${c.job_id}`); } catch { /* */ }
      const ROLEN = { owner: t('Owner'), pm: 'PM', worker: t('Sub') };
      if (await formDialog({ title: t('Person in charge and due date'), intro: `<p class="small muted">${t('The person in charge gets the alert and the reminders if the case goes unanswered. If it is a sub, they join the case.')}</p>`, fields: [
        { name: 'assignee_id', label: t('Person in charge'), type: 'select', value: c.assignee_id || '', options: [['', t('— nobody in charge —')], ...people.map(p => [p.id, `${p.name}${p.me ? ' (' + t('me') + ')' : ''} · ${ROLEN[p.role] || ''}`])] },
        { name: 'due_date', label: t('Due date'), type: 'date', value: c.due_date || '' }],
        onSubmit: v => api('PUT', `/api/issues/${id}/plan`, { assignee_id: v.assignee_id ? Number(v.assignee_id) : null, due_date: v.due_date || '' }) })) { toast(t('Saved')); c = await api('GET', `/api/issues/${id}`); draw(); }
    };
    const sb = $('[data-sub]', d); if (sb) sb.onclick = async () => {
      let people = []; try { people = (await api('GET', `/api/issues-people?job_id=${c.job_id}`)).filter(p => p.role === 'worker'); } catch { /* */ }
      const now = new Set((c.members || []).map(m => m.id));
      const dd = document.createElement('dialog');
      dd.innerHTML = `<form novalidate><h2>${t('Subs on this case')}</h2><p class="small muted">${t('They see and answer the case\'s internal messages (never what is said with the client). They get an alert when added.')}</p>
        <div class="pick-people">${people.map(p => `<label class="check"><input type="checkbox" value="${p.id}" ${now.has(p.id) ? 'checked' : ''}> <span>${esc(p.name)}${p.trade ? `<br><span class="small muted">${esc(p.trade)}</span>` : ''}</span></label>`).join('') || `<p class="empty">${t('This job has no subs with app access.')}</p>`}</div>
        <p class="error-msg" hidden></p><div class="foot"><button type="button" data-x>${t('Cancel')}</button><button class="primary" type="submit">${t('Save')}</button></div></form>`;
      document.body.appendChild(dd); dd.addEventListener('close', () => dd.remove()); $('[data-x]', dd).onclick = () => dd.close();
      $('form', dd).onsubmit = async e => {
        e.preventDefault();
        const want = new Set($$('input[type=checkbox]:checked', dd).map(x => Number(x.value)));
        try {
          for (const uid of want) if (!now.has(uid)) await api('POST', `/api/issues/${id}/members`, { user_id: uid });
          for (const uid of now) if (!want.has(uid)) await api('DELETE', `/api/issues/${id}/members/${uid}`);
          dd.close(); toast(t('Saved')); c = await api('GET', `/api/issues/${id}`); draw();
        } catch (err) { const m = $('.error-msg', dd); m.hidden = false; m.textContent = err.message; }
      };
      dd.showModal();
    };
  };
  draw();
  document.body.appendChild(d);
  d.addEventListener('close', () => { d.remove(); if (after) after(); api('GET', '/api/status').then(st => { if (st.user) { ME.pending = st.user.pending; renderNav(); } }).catch(() => {}); });
  d.showModal();
  const th = $('.thread', d); if (th) th.scrollTop = th.scrollHeight;
}

// Tarjeta de casos (inicio del dueño, obra, portal del cliente, obra del sub).
async function casesCard(box, { jobId, title, onlyOpen, showJob, after, newBtn }) {
  let list = await api('GET', '/api/issues' + (jobId ? `?job_id=${jobId}` : ''));
  if (onlyOpen) list = list.filter(c => c.status !== 'resuelto' || c.unread);
  if (onlyOpen && !list.length && !newBtn) { box.remove(); return; }
  box.className = 'card' + (list.some(c => c.unread || c.urgent && c.status !== 'resuelto') ? ' notices' : '');
  box.innerHTML = `<div class="row between"><h2>${title}</h2><div class="row">${!jobId && BOSS() ? `<a class="btn sm" href="#/casos">${t('See all#ver-todos')}</a>` : ''}${newBtn ? `<button class="sm primary" data-new>${newBtn}</button>` : ''}</div></div>${caseRows(list.slice(0, onlyOpen ? 6 : 100), showJob)}`;
  bindCaseRows(box, after);
  const nb = $('[data-new]', box); if (nb) nb.onclick = async () => newCaseDialog({ jobId, jobs: jobId ? null : await api('GET', '/api/jobs'), after });
}
async function viewCases(app) {
  app.innerHTML = `<h1>${t('Cases')}</h1><p class="muted small">${t('Problems and questions from all jobs. The client never sees internal items.')}</p><div></div>`;
  await casesCard(app.lastElementChild, { title: t('All cases'), showJob: true, after: () => viewCases(app), newBtn: t('+ New case') });
}
function tabCases(box, d, { id, reload }) {
  const c = document.createElement('div'); box.appendChild(c);
  casesCard(c, { jobId: id, title: t('Cases on this job'), after: reload, newBtn: t('+ New case') });
}

// ================= v1.6: FUNCIONES PRO =================
const hm = m => `${Math.floor((m || 0) / 60)}h ${String((m || 0) % 60).padStart(2, '0')}m`;
const utcToLocal = s => s ? new Date(s.replace(' ', 'T') + 'Z') : null;
const ftime = s => s ? utcToLocal(s).toLocaleTimeString(LANG === 'en' ? 'en-US' : 'es-MX', { hour: 'numeric', minute: '2-digit' }) : '';
const fdayLocal = s => s ? utcToLocal(s).toLocaleDateString(LANG === 'en' ? 'en-US' : 'es-MX', { weekday: 'short', day: 'numeric', month: 'short' }) : '';
const localInput = s => { if (!s) return ''; const d = utcToLocal(s); const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const inputToUtc = v => v ? new Date(v).toISOString().replace('T', ' ').slice(0, 16) : '';
const distLabel = m => m == null ? '' : m < 300 ? `<span class="badge b-hecho">📍 ${t('on site')}</span>` : `<span class="badge b-urg">📍 ${t('{x} from the job', { x: m >= 1000 ? (m / 1000).toFixed(1) + ' km' : m + ' m' })}</span>`;
function getGps() {
  return new Promise(res => {
    if (!navigator.geolocation) return res({});
    navigator.geolocation.getCurrentPosition(p => res({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) }), () => res({}), { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  });
}
const PERMIT_ST = () => ({ pendiente: t('To do'), solicitado: t('Applied'), programada: t('Scheduled'), aprobado: t('Approved'), rechazado: t('Rejected / corrections') });
const PERMIT_B = { pendiente: 'b-pendiente', solicitado: 'b-en_progreso', programada: 'b-en_progreso', aprobado: 'b-hecho', rechazado: 'b-urg' };

// ---------- 2) Presupuesto por categoría ----------
async function tabBudget(box, d, { id, reload }) {
  const b = await api('GET', `/api/jobs/${id}/budget`);
  const rows = CAT.categories.map(c => b.rows.find(r => r.category === c.key) || { category: c.key, budget_cents: 0, spent_cents: 0, pct: null });
  const color = p => p == null ? '' : p >= 100 ? 'over' : p >= 90 ? 'warn' : '';
  box.innerHTML = `<div class="card"><div class="row between"><h2>${t('Budget vs. spent')}</h2><button class="primary" id="eb">${t('Edit budget')}</button></div>
    <p class="small muted">${t('Enter how much you plan to spend in each category. The app alerts you (with a notification) when a category reaches 90% and when it goes over.')}</p>
    <div class="money-strip"><div><span>${t('Contract')}</span><b>${fmt(b.contract_cents)}</b></div><div><span>${t('Total budget')}</span><b>${fmt(b.total_budget_cents)}</b></div>
      <div><span>${t('Spent')}</span><b>${fmt(b.total_spent_cents)}</b></div><div><span>${t('Planned profit')}</span><b>${b.planned_profit_cents == null ? '—' : fmt(b.planned_profit_cents)}</b></div></div>
    <div class="budget">${rows.filter(r => r.budget_cents || r.spent_cents).map(r => `<div class="brow ${color(r.pct)}"><div class="row between"><b>${esc(L(CAT.categories.find(c => c.key === r.category)))}</b>
      <span class="small">${fmt(r.spent_cents)} / ${r.budget_cents ? fmt(r.budget_cents) : `<span class="muted">${t('no budget')}</span>`}${r.pct != null ? ` · <b>${r.pct}%</b>` : ''}</span></div>
      <div class="bar"><span style="width:${Math.min(100, r.pct ?? 0)}%"></span></div></div>`).join('') || `<p class="empty">${t('No budget or expenses yet.')}</p>`}</div></div>`;
  $('#eb').onclick = async () => {
    if (await formDialog({ title: t('Budget by category'), fields: CATS().map(c => ({ name: c.key, label: L(c) + ' ($)', type: 'money', value: centsToInput((rows.find(r => r.category === c.key) || {}).budget_cents || '') })),
      onSubmit: v => api('PUT', `/api/jobs/${id}/budget`, { items: v }) })) { toast(t('Saved')); reload(); }
  };
}

// ---------- 4) Permisos e inspecciones ----------
async function tabPermits(box, d, { id, reload }) {
  const list = await api('GET', `/api/jobs/${id}/permits`);
  const ST = PERMIT_ST();
  // v2.45: what is finished (a passed inspection, an approved permit with its inspections entered) goes into "Passed / approved",
  // closed, at the bottom. Nothing is deleted: tap it to see them.
  const card = p => `<div class="permit" data-id="${p.id}"><div class="ic">${p.kind === 'permiso' ? '📋' : '🔍'}</div>
      <div style="flex:1;min-width:0"><b>${esc(p.name)}</b>${p.number ? ` <span class="small muted">#${esc(p.number)}</span>` : ''}
        <div class="small muted">${p.date ? fdate(p.date) : t('no date')}${p.attempt > 1 ? ' · ' + t('attempt {n}', { n: p.attempt }) : ''}${p.reinspect_of ? ` · ↻ ${t('previous one failed: {x}', { x: esc((list.find(y => y.id === p.reinspect_of) || {}).fail_reason || '') })}` : ''}${p.notes ? ' · ' + esc(p.notes) : ''}</div>
        ${p.problem ? `<div class="small neg"><b>⚠️ ${p.problem === 'done_but_failed' ? t('Its task was marked done, but this inspection did not pass and has no reinspection.') : t('Did not pass and has no reinspection scheduled.')}</b></div>` : ''}
        ${p.kind === 'inspeccion' && p.result_at ? `<div class="small ${p.status === 'aprobado' ? '' : 'neg'}">${p.status === 'aprobado' ? '✅ ' + t('Passed on {d}', { d: fdate(p.result_at) }) : '❌ ' + t('Failed on {d}: {x}', { d: fdate(p.result_at), x: esc(p.fail_reason) })}${p.inspector ? ' · ' + esc(p.inspector) : ''}</div>` : ''}
        ${p.kind === 'inspeccion' && !p.result_at && p.date && p.date < today() && !['aprobado', 'rechazado'].includes(p.status) ? `<div class="small neg">⏰ ${t('The date has passed and there is no result.')}</div>` : ''}</div>
      ${p.kind === 'inspeccion' && !['aprobado', 'rechazado'].includes(p.status) ? `<button class="sm primary" data-pass>✅ ${t('Passed')}</button><button class="sm danger" data-fail>❌ ${t('Failed')}</button>` : `<span class="badge ${PERMIT_B[p.status]}">${p.kind === 'inspeccion' && p.status === 'rechazado' ? t('Failed') : p.kind === 'inspeccion' && p.status === 'aprobado' ? t('Passed') : ST[p.status]}</span>`}${p.kind === 'permiso' && p.status === 'aprobado' ? `<button class="sm ${p.inspections_set ? '' : 'primary'}" data-insp="${p.id}">🏛️ ${p.inspections_set ? t('Inspections') : t('Which inspections were required?')}</button>` : ''}<button class="sm" data-ed>✎</button></div>
      ${p.kind === 'permiso' && p.status === 'aprobado' && !p.inspections_set ? `<div class="insp-ask small">🏛️ ${t('The city approved this permit. Enter the inspections they require so they go into the schedule, between the trades.')}</div>` : ''}`;
  const shown = list.filter(p => !list.some(y => y.reinspect_of === p.id));
  const finished = p => p.status === 'aprobado' && (p.kind === 'inspeccion' || p.inspections_set);
  const open = shown.filter(p => !finished(p)), closed = shown.filter(finished);
  box.innerHTML = `<div class="card"><div class="row between"><h2>${t('Permits and inspections')}</h2><button class="primary" id="ap">${t('+ Add')}</button></div>
    <p class="small muted">${t('Track every permit and inspection here with its date. The subs on this job also see the inspections (without the notes).')}</p>
    ${list.length ? (open.map(card).join('') || `<p class="empty">✅ ${t('Nothing pending: everything passed or was approved.')}</p>`)
      + (closed.length ? `<details class="permits-done"><summary>✅ ${t('Passed / approved ({n})', { n: closed.length })}</summary>${closed.map(card).join('')}</details>` : '')
      : `<p class="empty">${t('No permits or inspections.')}</p>`}</div>`;
  const fields = (p = {}) => [
    { name: 'kind', label: t('Type'), type: 'select', value: p.kind || 'permiso', options: [['permiso', t('Permit')], ['inspeccion', t('Inspection')]] },
    { name: 'name', label: t('Name'), required: true, value: p.name, hint: t('E.g.: Building permit, Footing inspection, Final') },
    { name: 'status', label: t('Status'), type: 'select', value: p.status || 'pendiente', options: Object.entries(ST) },
    { name: 'date', label: t('Date (application or inspection)'), type: 'date', value: p.date },
    { name: 'number', label: t('Permit number'), value: p.number },
    { name: 'notes', label: t('Notes'), type: 'textarea', value: p.notes, hint: t('Inspector, requested corrections, city…') },
  ];
  let made = null;
  $('#ap').onclick = async () => { if (await formDialog({ title: t('Permit or inspection'), fields: fields(), onSubmit: async v => { made = await api('POST', `/api/jobs/${id}/permits`, v); } })) { if (made && made.ask_inspections) await inspectionsDialog(id, made.id); reload(); } };
  $$('[data-insp]', box).forEach(b => { b.onclick = async () => { if (await inspectionsDialog(id, Number(b.dataset.insp))) reload(); }; });
  $$('.permit[data-id]', box).forEach(el => {
    const p = list.find(x => x.id === Number(el.dataset.id));
    const ps = $('[data-pass]', el); if (ps) ps.onclick = async () => { if (await inspResultDialog(p, 'paso')) reload(); };
    const fl = $('[data-fail]', el); if (fl) fl.onclick = async () => { if (await inspResultDialog(p, 'fallo')) reload(); };
    $('[data-ed]', el).onclick = async () => {
      let r = null;
      if (await formDialog({ title: t('Permit or inspection'), fields: fields(p), extraButton: { label: t('Delete'), danger: true, onClick: () => api('DELETE', `/api/permits/${p.id}`) }, onSubmit: async v => { r = await api('PUT', `/api/permits/${p.id}`, v); } })) {
        if (r && r.ask_inspections) await inspectionsDialog(id, p.id);
        reload();
      }
    };
  });
}

// ---------- 5) Reporte diario ----------
function logCard(l, owner) {
  return `<div class="log" data-id="${l.id}"><div class="row between"><b>${fdate(l.date)}</b><span class="small muted">${[l.weather, l.crew && '👷 ' + esc(l.crew)].filter(Boolean).join(' · ')}${owner && !l.shared ? ' · 🔒 ' + t('not shared') : ''}</span></div>
    ${l.client_notes ? `<div class="txt">${trx(l.client_notes, l.client_notes_tr, l.client_notes_from)}</div>` : ''}
    ${owner && l.internal_notes ? `<div class="small muted">🔒 ${esc(l.internal_notes)}</div>` : ''}
    ${l.photos.length ? `<div class="pp">${l.photos.map(p => `<span class="thumb"><img src="/files/${p}" data-view="${p}" alt="" loading="lazy"></span>`).join('')}</div>` : ''}
    ${owner ? `<div class="row" style="justify-content:flex-end"><button class="sm danger" data-del>✕</button></div>` : ''}</div>`;
}
async function tabDaily(box, d, { id, reload }) {
  const list = await api('GET', `/api/jobs/${id}/logs`);
  box.innerHTML = `<div class="card"><div class="row between"><h2>${t('Daily report#reporte-diario')}</h2><button class="primary" id="al">${t('+ Today\'s report')}</button></div>
    <p class="small muted">${t('What was done today, with photos. The client sees it in their app and gets a notification. They never see the internal notes.')}</p>
    ${list.map(l => logCard(l, true)).join('') || `<p class="empty">${t('No reports yet.')}</p>`}</div>`;
  bindPhotoViews(box);
  $('#al').onclick = () => dailyDialog(d.job, reload);
  $$('.log[data-id]', box).forEach(el => { $('[data-del]', el).onclick = async () => { if (await confirmDialog(t('Delete this report?'))) act(() => api('DELETE', `/api/logs/${el.dataset.id}`), t('Deleted')).then(reload); }; });
}
function dailyDialog(job, after) {
  const d = document.createElement('dialog');
  d.innerHTML = `<form novalidate><h2>${t('Daily report')} · ${esc(job.client_name)}</h2><div class="fields">
    <div class="field"><label>${t('Date')}</label><input type="date" name="date" value="${today()}"></div>
    <div class="field"><label>${t('Weather')}</label><input name="weather" placeholder="${esc(t('Sunny, 75°'))}"></div>
    <div class="field full"><label>${t('Crew')}</label><input name="crew" placeholder="${esc(t('Who worked'))}"></div>
    <div class="field full"><label>${t('What was done today (the client sees it)')}</label><textarea name="client_notes" rows="4"></textarea></div>
    <div class="field full"><label>🔒 ${t('Internal notes (owners only)')}</label><textarea name="internal_notes" rows="2"></textarea></div>
    <div class="field full"><label>${t('Photos')}</label><div data-pp></div></div>
    <div class="field full"><label class="check"><input type="checkbox" name="shared" checked> ${t('Share with the client')}</label></div></div>
    <p class="error-msg" hidden></p><div class="foot"><button type="button" data-x>${t('Cancel')}</button><button class="primary" type="submit">${t('Save')}</button></div></form>`;
  document.body.appendChild(d);
  const getPhotos = photoPicker($('[data-pp]', d));
  $('[data-x]', d).onclick = () => d.close();
  d.addEventListener('close', () => d.remove());
  $('form', d).onsubmit = async e => {
    e.preventDefault(); const f = e.target, btn = $('button[type=submit]', d); btn.disabled = true;
    try {
      await api('POST', `/api/jobs/${job.id}/logs`, { date: f.date.value, weather: f.weather.value, crew: f.crew.value, client_notes: f.client_notes.value, internal_notes: f.internal_notes.value, shared: f.shared.checked, photos: getPhotos() });
      d.close(); toast(t('Report saved')); if (after) after();
    } catch (err) { const m = $('.error-msg', d); m.hidden = false; m.textContent = err.message; btn.disabled = false; }
  };
  d.showModal();
}

// ---------- 1) Firmas (vista del dueño) ----------
async function ownerSigningCard(box, id) {
  const s = await api('GET', `/api/jobs/${id}/signing`);
  const es = s.estimate.signature;
  box.className = 'card';
  box.innerHTML = `<h2>✍️ ${s.pay ? t('Client signature and online payment') : t('Client signature')}</h2>
    <p>${es ? (es.valid ? `<span class="badge b-hecho">${t('Estimate signed')}</span> ${esc(es.signer_name)} · ${fdayLocal(es.signed_at)}`
      : `<span class="badge b-urg">${t('The estimate changed after it was signed: it must be signed again')}</span>`)
      : s.estimate.can_sign ? `<span class="badge b-pendiente">${t('Waiting for the client\'s signature')}</span>` : `<span class="small muted">${t('For the client to sign: job in Lead or Quoted, with a price and client access.')}</span>`}</p>
    ${s.change_orders.filter(c => c.signature).map(c => `<div class="small">✍️ ${esc(c.description)} · ${esc(c.signature.signer_name)} ${c.signature.valid ? '' : '⚠️ ' + t('changed after signing')}</div>`).join('')}
    <div class="row" style="margin-top:.6rem">${s.pay ? `<button class="sm" id="pl">💳 ${t('Payment link for this job')}</button>` : ''}${es ? `<a class="btn sm" target="_blank" rel="noopener" href="/api/signatures/${es.id}/image">${t('View signature')}</a>` : ''}</div>
    ${s.pay ? `<p class="small muted">${s.pay.link ? t('The client sees the "Pay online" button.') : t('No payment link. Add it here or a general one in My account (Stripe, Square or QuickBooks Payments).')}</p>` : ''}`;
  if ($('#pl', box)) $('#pl', box).onclick = async () => {
    if (await formDialog({ title: t('Payment link for this job'), intro: `<p class="small muted">${t('Paste a Stripe, Square or QuickBooks Payments link (starts with https://). If left empty, the general one from My account is used.')}</p>`,
      fields: [{ name: 'pay_link', label: t('Payment link'), value: s.pay.link }], onSubmit: v => api('PUT', `/api/jobs/${id}/pay-link`, v) })) { toast(t('Saved')); ownerSigningCard(box, id); }
  };
}
async function ownerLocationCard(box, j) {
  box.className = 'card';
  box.innerHTML = `<h2>📍 ${t('Job location (for the time clock)')}</h2>
    <p class="small muted">${j.lat != null ? t('Saved. The clock flags anyone clocking in far from the job.') : t('No location. Stand at the job and tap the button so the clock knows whether workers clock in on site.')}</p>
    <div class="row">${j.lat != null ? `<a class="btn sm" target="_blank" rel="noopener" href="https://maps.google.com/?q=${j.lat},${j.lng}">${t('View on map')}</a>` : ''}<button class="sm primary" data-here>${t('I\'m at the job: save location')}</button></div>`;
  $('[data-here]', box).onclick = async () => {
    const g = await getGps();
    if (g.lat == null) return toast(t('Couldn\'t get the location. Allow location access.'), true);
    await act(() => api('PUT', `/api/jobs/${j.id}/location`, g), t('Location saved'));
    j.lat = g.lat; j.lng = g.lng; ownerLocationCard(box, j);
  };
}

// ---------- 3) Reloj: trabajador ----------
async function workerClockCard(box, jobs, refresh) {
  const c = await api('GET', '/api/clock');
  const active = jobs.filter(j => j.status === 'activo');
  box.className = 'card clock' + (c.open ? ' on' : '');
  box.innerHTML = c.open ? `<div class="row between"><div><div class="small muted">⏱️ ${t('Working at')}</div><b>${esc(c.open.client_name)}</b>
      <div class="small">${t('Since {h}', { h: ftime(c.open.in_at) })} · <b>${hm(c.open.minutes)}</b> ${distLabel(c.open.in_dist)}</div></div>
      <button class="danger" data-out>${t('Clock out')}</button></div><div class="small muted">${t('This week: {x}', { x: hm(c.week_minutes) })}</div>`
    : `<div class="row between"><div><b>⏱️ ${t('Time clock')}</b><div class="small muted">${t('This week: {x}', { x: hm(c.week_minutes) })}</div></div></div>
      ${active.length ? `<div class="row"><select data-job style="flex:1">${active.map(j => `<option value="${j.id}">${esc(j.client_name)}</option>`).join('')}</select><button class="primary" data-in>${t('Clock in')}</button></div>`
        : `<p class="small muted">${t('You have no active jobs.')}</p>`}`;
  const inB = $('[data-in]', box); if (inB) inB.onclick = async () => {
    inB.disabled = true; toast(t('Getting location…'));
    const g = await getGps();
    try { await api('POST', '/api/clock/in', { job_id: Number($('[data-job]', box).value), ...g }); toast(t('Clocked in')); } catch (e) { toast(e.message, true); }
    workerClockCard(box, jobs, refresh);
  };
  const outB = $('[data-out]', box); if (outB) outB.onclick = async () => {
    outB.disabled = true; toast(t('Getting location…'));
    const g = await getGps();
    try { const r = await api('POST', '/api/clock/out', g); toast(t('Clocked out: {x}', { x: hm(r.minutes) })); } catch (e) { toast(e.message, true); }
    workerClockCard(box, jobs, refresh);
  };
}

// ---------- 3) Reloj: página del dueño ----------
// ---------- Dueño: tarjetas del inicio ----------
async function ownerProCards(app, refresh) {
  const anchor = app.firstElementChild;
  const [leads, alerts, permits, fu, time] = await Promise.all([api('GET', '/api/leads/new'), api('GET', '/api/budget/alerts'), api('GET', '/api/permits/upcoming'),
    api('GET', '/api/followups'), api('GET', '/api/time').catch(() => ({ entries: [] }))]);
  const box = document.createElement('div');
  const cards = [];
  if (leads.length) cards.push(`<div class="card notices"><h2>🌐 ${t('New website leads')}</h2>${leads.map(l => `<div class="notice"><a href="#/obra/${l.id}/datos" data-lead="${l.id}"><b>${esc(l.client_name)}</b></a>
    <span class="small muted">${esc(typeLabel(l.project_type))} · ${[l.client_phone, l.client_email].filter(Boolean).map(esc).join(' · ')}</span><div class="small">${esc((l.description || '').slice(0, 140))}</div></div>`).join('')}</div>`);
  const working = time.entries.filter(e => e.open);
  if (working.length) cards.push(`<div class="card"><div class="row between"><h2>⏱️ ${t('Working now')}</h2><a class="btn sm" href="#/horas">${t('Hours')}</a></div>${working.map(e => `<div class="small">${e.forgot ? '⚠️ ' : ''}<b>${esc(e.user_name)}</b> · ${esc(e.client_name)} · ${t('since {h}', { h: ftime(e.in_at) })} ${distLabel(e.in_dist)}</div>`).join('')}</div>`);
  if (alerts.length) cards.push(`<div class="card notices"><h2>📊 ${t('Budget: categories at the limit')}</h2>${alerts.map(a => `<div class="notice small"><a href="#/obra/${a.job_id}/presupuesto"><b>${esc(a.client_name)}</b></a> · ${esc(L(CAT.categories.find(c => c.key === a.category) || { es: a.category, en: a.category }))}: ${fmt(a.spent_cents)} / ${fmt(a.budget_cents)} <b class="${a.pct >= 100 ? 'neg' : ''}">${a.pct}%</b></div>`).join('')}</div>`);
  const pSoon = permits.filter(p => p.overdue || p.soon || p.status === 'rechazado');
  if (pSoon.length) cards.push(`<div class="card"><h2>🔍 ${t('Upcoming permits and inspections')}</h2>${pSoon.map(p => `<div class="notice small"><a href="#/obra/${p.job_id}/permisos"><b>${esc(p.name)}</b></a> · ${esc(p.client_name)} · ${p.date ? fdate(p.date) : ''} <span class="badge ${PERMIT_B[p.status]}">${PERMIT_ST()[p.status]}</span>${p.overdue ? ` <b class="neg">${t('overdue')}</b>` : ''}</div>`).join('')}</div>`);
  if (fu.items.length) cards.push(`<div class="card"><h2>⭐ ${t('Client follow-up (reviews and warranty)')}</h2>${fu.items.map((f, i) => `<div class="notice small"><span><b>${esc(f.client_name)}</b> · ${FU_LABEL()[f.kind]} · ${fdate(f.due)}${f.overdue ? '' : ' (' + t('upcoming') + ')'}</span>
    <span class="row"><button class="sm primary" data-fu="${i}">${t('Send message')}</button><button class="sm" data-fd="${i}">✓</button></span></div>`).join('')}</div>`);
  if (!cards.length || !anchor || !anchor.isConnected) return; // el usuario ya cambió de pantalla
  box.innerHTML = cards.join('');
  app.insertBefore(box, app.children[2] || null);
  $$('[data-lead]', box).forEach(a => { a.onclick = () => api('POST', `/api/jobs/${a.dataset.lead}/lead-seen`).catch(() => {}); });
  $$('[data-fu]', box).forEach(b => { b.onclick = () => followupShare(fu.items[Number(b.dataset.fu)], fu, refresh); });
  $$('[data-fd]', box).forEach(b => { b.onclick = async () => { const f = fu.items[Number(b.dataset.fd)]; await act(() => api('POST', '/api/followups', { job_id: f.job_id, kind: f.kind }), t('Done')); refresh(); }; });
}
const FU_LABEL = () => ({ review: t('Ask for review and referrals'), m6: t('6-month check-up'), m11: t('Warranty ends soon') });
function followupMsg(f, fu) {
  const l = f.lang || 'es', v = { name: f.client_name, review: fu.review_link || '', phone: fu.company_phone || '', d: fdateIn(l, f.warranty_until) };
  if (f.kind === 'review') return tl(l, 'Hi {name}, thank you for trusting Elevated Exteriors. Would you help us with a review? {review} And if you know anyone who wants to upgrade their backyard, we\'d be glad to help them.', v);
  if (f.kind === 'm6') return tl(l, 'Hi {name}, it\'s been 6 months since we finished your project. Is everything good? We offer a free maintenance check-up (sealant, hardware, cleaning). Reply to this message to schedule.', v);
  return tl(l, 'Hi {name}, your Elevated Exteriors warranty ends on {d}. If you\'ve noticed anything, let us know before then and we\'ll check it at no cost.', v);
}
function followupShare(f, fu, refresh) {
  const msg = followupMsg(f, fu);
  const d = document.createElement('dialog');
  d.innerHTML = `<form method="dialog"><h2>${FU_LABEL()[f.kind]} · ${esc(f.client_name)}</h2>${!fu.review_link && f.kind === 'review' ? `<p class="small muted">${t('Add your Google review link in My account so it appears in the message.')}</p>` : ''}
    <div class="share-item"><p class="small msg">${esc(msg)}</p><div class="row">${sendButtons(f.phone, msg, f.email, 'Elevated Exteriors')}</div></div>
    <div class="foot"><button type="button" data-done>${t('I sent it')}</button><button class="primary" type="submit">${t('Close')}</button></div></form>`;
  document.body.appendChild(d);
  $$('[data-copy]', d).forEach(b => { b.onclick = async e => { e.preventDefault(); try { await navigator.clipboard.writeText(b.dataset.copy); toast(t('Copied')); } catch { toast(t('Could not copy'), true); } }; });
  $('[data-done]', d).onclick = async () => { await act(() => api('POST', '/api/followups', { job_id: f.job_id, kind: f.kind }), t('Done')); d.close(); refresh(); };
  d.addEventListener('close', () => d.remove());
  d.showModal();
}

// ---------- 8 y 9) Reportes, exportar y QuickBooks ----------
async function viewReports(app, year) {
  year = year || new Date().getFullYear();
  const r = await api('GET', `/api/reports/profit?year=${year}`);
  const yrs = [0, 1, 2, 3].map(k => new Date().getFullYear() - k);
  const maxP = Math.max(1, ...r.by_type.map(x => Math.abs(x.profit_cents)));
  app.innerHTML = `<div class="row between"><h1>${t('Reports')}</h1><select id="yr" style="width:auto">${yrs.map(y => `<option ${y === year ? 'selected' : ''}>${y}</option>`).join('')}</select></div>
    <div class="grid kpis"><div class="kpi"><div class="label">${t('Jobs won')}</div><div class="value">${r.totals.jobs}</div></div>
      <div class="kpi"><div class="label">${t('Contracts')}</div><div class="value">${fmt0(r.totals.contract_cents)}</div></div>
      <div class="kpi"><div class="label">${t('Profit')}</div><div class="value">${fmt0(r.totals.profit_cents)}</div></div>
      <div class="kpi"><div class="label">${t('Margin')}</div><div class="value">${r.totals.margin_pct ?? '—'}%</div></div></div>
    <div class="card"><h2>💰 ${t('Profit by project type')}</h2><p class="small muted">${t('Active and finished jobs this year. Shows which type of work earns you the most per dollar.')}</p>
      ${r.by_type.length ? `<div class="table-wrap"><table><thead><tr><th>${t('Type')}</th><th class="num">${t('Jobs')}</th><th class="num">${t('Contracts')}</th><th class="num">${t('Profit')}</th><th class="num">${t('Margin')}</th><th class="num">${t('Average per job')}</th><th>${t('Rework')}</th></tr></thead><tbody>
      ${r.by_type.map(x => `<tr><td><b>${esc(typeLabel(x.project_type))}</b><div class="bar" style="margin-top:.3rem"><span style="width:${Math.max(0, x.profit_cents) * 100 / maxP}%"></span></div></td><td class="num">${x.jobs}</td><td class="num">${fmt0(x.contract_cents)}</td>
        <td class="num ${x.profit_cents < 0 ? 'neg' : 'pos'}">${fmt0(x.profit_cents)}</td><td class="num"><b>${x.margin_pct ?? '—'}%</b></td><td class="num">${fmt0(x.avg_contract_cents)}</td><td class="num">${fmt0(x.rework_cents)}</td></tr>`).join('')}</tbody></table></div>` : `<p class="empty">${t('No jobs this year.')}</p>`}</div>
    <div class="card"><h2>📣 ${t('Where clients come from')}</h2><p class="small muted">${t('How many leads came from each source, how many closed and how much they sold.')}</p>
      ${r.by_source.length ? `<div class="table-wrap"><table><thead><tr><th>${t('Source')}</th><th class="num">${t('Leads')}</th><th class="num">${t('Closed#cerrados')}</th><th class="num">${t('Close %')}</th><th class="num">${t('Sold')}</th></tr></thead><tbody>
      ${r.by_source.map(x => `<tr><td>${esc(x.source)}</td><td class="num">${x.leads}</td><td class="num">${x.won}</td><td class="num">${x.close_pct}%</td><td class="num">${fmt0(x.contract_cents)}</td></tr>`).join('')}</tbody></table></div>` : `<p class="empty">—</p>`}</div>
    <div class="card"><h2>📤 ${t('Export for your accountant / QuickBooks')}</h2><p class="small muted">${t('CSV files that QuickBooks, Excel or your accountant can import.')}</p>
      <div class="row"><input type="date" id="ef" value="${year}-01-01" style="width:auto"><input type="date" id="et" value="${year}-12-31" style="width:auto"></div>
      <div class="row" style="margin-top:.6rem">${[['gastos', t('Expenses')], ['pagos', t('Client payments')], ['bills', t('Sub invoices (bills)')], ['horas', t('Hours')]].map(([k, l]) => `<button class="sm" data-exp="${k}">⬇ ${l}</button>`).join('')}</div></div>
    <div class="card qb"><h2>🔗 QuickBooks Online</h2><p><span class="badge b-pendiente">${t('Future option')}</span></p>
      <p class="small muted">${t('When you\'re ready, it can connect directly so expenses, payments and invoices flow into QuickBooks automatically. Requires a QuickBooks Online account and registering the app with Intuit. Meanwhile, use the CSV files above.')}</p>
      <button class="sm" disabled>${t('Connect QuickBooks (coming soon)')}</button></div>`;
  $('#yr').onchange = e => viewReports(app, Number(e.target.value));
  $$('[data-exp]', app).forEach(b => { b.onclick = () => { location.href = `/api/export/${b.dataset.exp}?from=${$('#ef').value}&to=${$('#et').value}`; }; });
  await financeReports(app, year).catch(e => console.error(e));
}

// ---------- 10) Notificaciones push ----------
async function pushCard(app) {
  const box = document.createElement('div'); box.className = 'card';
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const isIOS = /iphone|ipad/i.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  let sub = null; try { const reg = await navigator.serviceWorker.ready; sub = await reg.pushManager.getSubscription(); } catch { /* */ }
  box.innerHTML = `<h2>🔔 ${t('Notifications on this phone')}</h2>
    ${!supported ? `<p class="small muted">${isIOS && !standalone ? t('On iPhone: first install the app (Share → Add to Home Screen) and open it from the icon. There you can turn on notifications.') : t('This browser doesn\'t allow notifications.')}</p>`
      : `<p>${sub ? `<span class="badge b-hecho">${t('On#activadas')}</span>` : Notification.permission === 'denied' ? `<span class="badge b-urg">${t('Blocked in the phone settings')}</span>` : `<span class="badge b-pendiente">${t('Off')}</span>`}</p>
      <p class="small muted">${t('Alerts you instantly: new cases, invoices, signatures, date changes, website leads and more.')}</p>
      <div class="row">${sub ? `<button class="sm" data-test>${t('Test')}</button><button class="sm" data-off>${t('Turn off')}</button>` : `<button class="sm primary" data-on>${t('Turn on notifications')}</button>`}</div>`}`;
  app.appendChild(box);
  const on = $('[data-on]', box); if (on) on.onclick = async () => {
    try {
      if (await Notification.requestPermission() !== 'granted') throw new Error(t('Permission denied. Turn it on in the phone settings.'));
      const { key } = await api('GET', '/api/push/key');
      const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
      const reg = await navigator.serviceWorker.ready;
      const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
      await api('POST', '/api/push/subscribe', { endpoint: s.endpoint });
      toast(t('Notifications on')); box.remove(); pushCard(app);
    } catch (e) { toast(e.message, true); }
  };
  const te = $('[data-test]', box); if (te) te.onclick = () => act(() => api('POST', '/api/push/test'), t('Sent: it should arrive in a few seconds'));
  const off = $('[data-off]', box); if (off) off.onclick = async () => { try { await api('POST', '/api/push/unsubscribe', { endpoint: sub.endpoint }); await sub.unsubscribe(); } catch { /* */ } box.remove(); pushCard(app); };
}
async function settingsCard(app) {
  const s = await api('GET', '/api/settings');
  const box = document.createElement('div'); box.className = 'card';
  box.innerHTML = `<h2>🏢 ${t('Company settings')}</h2><table><tbody>
    <tr><th>${t('Online payments')}</th><td>${s.pay_enabled ? `<span class="badge b-hecho">${t('On')}</span>` : `<span class="badge b-pendiente">${t('Off#apagados')}</span> <span class="small muted">${t('The client sees nothing about payments.')}</span>`}</td></tr>
    ${s.pay_enabled ? `<tr><th>${t('General payment link')}</th><td>${s.pay_link ? esc(s.pay_link) : '—'}</td></tr>
    <tr><th>${t('Other payment methods')}</th><td style="white-space:pre-wrap">${s.pay_info ? esc(s.pay_info) : '—'}</td></tr>` : ''}
    <tr><th>${t('Google review link')}</th><td>${s.review_link ? esc(s.review_link) : '—'}</td></tr>
    <tr><th>${t('Company phone')}</th><td>${s.company_phone ? esc(s.company_phone) : '—'}</td></tr></tbody></table>
    <div class="row" style="margin-top:.6rem"><button class="sm" data-ed>${t('Edit')}</button>${!ME.isPm ? `<a class="btn sm" href="#/listas">🏷️ ${t('Categories and lists')}</a>` : ''}${!ME.isPm ? `<button type="button" class="sm" id="aichk">🧪 ${t('Test the AI')}</button>` : ''}<a class="btn sm" target="_blank" rel="noopener" href="/cotizar.html">🌐 ${t('View form for your website')}</a></div>
    <p class="small muted">${t('Quote form for your website: {url} — add it as a "Get a quote" button on your site. Every request arrives here as a new lead.', { url: location.origin + '/cotizar.html' })}</p>`;
  app.appendChild(box);
  $('[data-ed]', box).onclick = async () => {
    if (await formDialog({ title: t('Company settings'), fields: [
      { name: 'pay_enabled', label: t('Online payments'), type: 'select', value: s.pay_enabled ? 'si' : 'no', options: [['no', t('Off (the client sees no payments)')], ['si', t('On')]] },
      { name: 'pay_link', label: t('General payment link'), value: s.pay_link, hint: t('Stripe, Square or QuickBooks Payments. Starts with https://') },
      { name: 'pay_info', label: t('Other payment methods'), type: 'textarea', value: s.pay_info, hint: t('E.g.: Zelle to pay@…, check payable to…') },
      { name: 'review_link', label: t('Google review link'), value: s.review_link },
      { name: 'company_phone', label: t('Company phone'), value: s.company_phone }],
      onSubmit: v => api('PUT', '/api/settings', v) })) { toast(t('Saved')); box.remove(); settingsCard(app); }
  };
}

// ---------- 1) Cliente: firmar y pagar ----------
function signatureDialog({ title, summary, amount, onSign }) {
  const d = document.createElement('dialog'); d.className = 'sign-dlg';
  d.innerHTML = `<form novalidate><h2>${title}</h2>
    <div class="sign-sum">${summary ? `<div style="white-space:pre-wrap">${esc(summary)}</div>` : ''}<div class="row between" style="margin-top:.4rem"><span>${t('Total')}</span><b>${fmt(amount)}</b></div></div>
    <div class="field"><label>${t('Full name')} *</label><input name="name" autocomplete="name" value="${esc(ME.name || '')}"></div>
    <label>${t('Sign here with your finger')}</label><canvas class="pad" width="600" height="220"></canvas>
    <div class="row between"><button type="button" class="sm" data-clear>${t('Clear signature')}</button><span class="small muted">${t('Your signature is saved with the date and time.')}</span></div>
    <label class="check" style="margin-top:.6rem"><input type="checkbox" name="agree"> ${t('I agree to sign electronically and that my signature has the same validity as a signature on paper.')}</label>
    <p class="error-msg" hidden></p><div class="foot"><button type="button" data-x>${t('Cancel')}</button><button class="primary" type="submit">✍️ ${t('Sign')}</button></div></form>`;
  document.body.appendChild(d);
  const cv = $('canvas', d), ctx = cv.getContext('2d');
  const reset = () => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.strokeStyle = '#ccc'; ctx.beginPath(); ctx.moveTo(20, 180); ctx.lineTo(580, 180); ctx.stroke(); };
  reset(); let drawing = false, ink = 0, last = null;
  const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
  cv.onpointerdown = e => { drawing = true; last = pos(e); cv.setPointerCapture(e.pointerId); e.preventDefault(); };
  cv.onpointermove = e => { if (!drawing) return; const p = pos(e); ctx.strokeStyle = '#0b1a4a'; ctx.lineWidth = 3.2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(...p); ctx.stroke(); ink += Math.hypot(p[0] - last[0], p[1] - last[1]); last = p; e.preventDefault(); };
  cv.onpointerup = cv.onpointercancel = () => { drawing = false; };
  $('[data-clear]', d).onclick = () => { reset(); ink = 0; };
  $('[data-x]', d).onclick = () => d.close();
  d.addEventListener('close', () => d.remove());
  $('form', d).onsubmit = async e => {
    e.preventDefault(); const f = e.target, err = $('.error-msg', d), btn = $('button[type=submit]', d);
    try {
      if (!f.name.value.trim()) throw new Error(t('Type your full name'));
      if (ink < 80) throw new Error(t('Sign in the box'));
      if (!f.agree.checked) throw new Error(t('Check the box to agree'));
      btn.disabled = true;
      await onSign({ name: f.name.value.trim(), signature: cv.toDataURL('image/jpeg', 0.85), agree: true });
      d.close(); toast(t('Signed! Thank you.'));
    } catch (x) { err.hidden = false; err.textContent = x.message; btn.disabled = false; }
  };
  d.showModal();
}
async function clientProCards(app, j, reload) {
  const portal = $('.portal', app); if (!portal) return;
  const [s, logs] = await Promise.all([api('GET', `/api/jobs/${j.id}/signing`), api('GET', `/api/jobs/${j.id}/logs`)]);
  if (!portal.isConnected) return;
  const top = document.createElement('div');
  const pendCO = s.change_orders.filter(c => c.status === 'pendiente' && !(c.signature && c.signature.valid));
  let html = '';
  if (s.estimate.can_sign) html += `<div class="card sign-card"><h2>✍️ ${t('Your estimate is ready to sign')}</h2><p>${t('Review the estimate and sign it here. Total')}: <b>${fmt(s.estimate.amount_cents)}</b></p>
    <div class="row"><a class="btn" target="_blank" rel="noopener" href="/api/jobs/${j.id}/pdf?lang=${LANG}">📄 ${t('View estimate')}</a><button class="primary" data-sign-est>✍️ ${t('Sign estimate')}</button></div></div>`;
  else if (s.estimate.signature && s.estimate.signature.valid) html += `<div class="card small">✅ ${t('Estimate signed by {x} on {d}', { x: esc(s.estimate.signature.signer_name), d: fdayLocal(s.estimate.signature.signed_at) })}</div>`;
  if (pendCO.length) html += `<div class="card sign-card"><h2>✍️ ${t('Change orders to approve')}</h2>${pendCO.map(c => `<div class="notice"><span>${c.code ? `<span class="code small">${esc(c.code)}</span> ` : ''}<b>${esc(c.description_tr || c.description)}</b><br><span class="small">${fmt(c.price_cents)}</span></span><button class="sm primary" data-sign-co="${c.id}">✍️ ${t('Approve and sign')}</button></div>`).join('')}</div>`;
  if (s.pay && (s.pay.link || s.pay.info) && s.pay.balance_cents > 0 && !['prospecto', 'cotizado'].includes(j.status)) html += `<div class="card"><h2>💳 ${t('Pay')}</h2><p>${t('Balance due#saldo-pendiente')}: <b>${fmt(s.pay.balance_cents)}</b></p>
    ${s.pay.link ? `<p><a class="btn primary" target="_blank" rel="noopener" href="${esc(s.pay.link)}">💳 ${t('Pay online')}</a></p>` : ''}${s.pay.info ? `<p class="small" style="white-space:pre-wrap">${esc(s.pay.info)}</p>` : ''}
    <p class="small muted">${t('Your payment appears under "Payments" once we confirm it.')}</p></div>`;
  top.innerHTML = html;
  portal.insertBefore(top, portal.children[1]);
  if (logs.length) {
    const lb = document.createElement('div'); lb.className = 'card';
    lb.innerHTML = `<h2>📅 ${t('Daily report#reporte-diario')}</h2>${logs.slice(0, 10).map(l => logCard(l, false)).join('')}`;
    const after = $$('.card', portal).find(c => /Avance|Progress/.test(c.textContent.slice(0, 20)));
    portal.insertBefore(lb, after || null);
    bindPhotoViews(lb);
  }
  const se = $('[data-sign-est]', top); if (se) se.onclick = () => signatureDialog({ title: t('Sign estimate'), summary: s.estimate.description, amount: s.estimate.amount_cents,
    onSign: v => api('POST', `/api/jobs/${j.id}/sign`, { ...v, target: 'estimate' }).then(reload) });
  $$('[data-sign-co]', top).forEach(b => { const c = pendCO.find(x => x.id === Number(b.dataset.signCo));
    b.onclick = () => signatureDialog({ title: t('Approve change order'), summary: c.description, amount: c.price_cents, onSign: v => api('POST', `/api/jobs/${j.id}/sign`, { ...v, target: 'change_order', target_id: c.id }).then(reload) }); });
}

// ================= v1.7: CUENTAS Y PROYECCIONES =================
// ---------- Cuentas: por cobrar (clientes) y por pagar (subs) ----------
async function viewAccounts(app) {
  const [rec, pay] = await Promise.all([api('GET', '/api/receivables'), api('GET', '/api/payables')]);
  app.innerHTML = `<h1>${t('Accounts')}</h1>
    <div class="grid kpis"><div class="kpi"><div class="label">${t('Clients owe us')}</div><div class="value">${fmt0(rec.totals.balance_cents)}</div></div>
      <div class="kpi"><div class="label">${t('We owe subs (total)')}</div><div class="value">${fmt0(pay.totals.owed_cents)}</div></div>
      <div class="kpi"><div class="label">${t('Sub invoices due now')}</div><div class="value">${fmt0(pay.totals.due_now_cents)}</div></div>
      <div class="kpi"><div class="label">${t('Collected from clients')}</div><div class="value">${fmt0(rec.totals.paid_cents)}</div></div></div>
    <div class="card"><h2>💵 ${t('Clients: how much they\'ve paid and how much they owe')}</h2>${rec.rows.length ? `<div class="table-wrap"><table><thead><tr><th>${t('Client')}</th><th class="num">${t('Contract')}</th><th class="num">${t('Paid')}</th><th class="num">${t('Owes')}</th><th>${t('Payment progress')}</th><th>${t('Last payment')}</th><th></th></tr></thead><tbody>
      ${rec.rows.map(r => `<tr data-job="${r.job_id}"><td><a href="#/obra/${r.job_id}/pagos"><b>${esc(r.client_name)}</b></a><div class="small muted">${statusLabel(r.status)}</div></td><td class="num">${fmt(r.contract_cents)}</td><td class="num">${fmt(r.paid_cents)}</td>
        <td class="num ${r.balance_cents > 0 ? '' : 'pos'}"><b>${fmt(r.balance_cents)}</b></td><td style="min-width:110px"><div class="bar"><span style="width:${Math.min(100, r.pct_paid)}%"></span></div><span class="small">${r.pct_paid}%</span></td>
        <td class="small nowrap">${r.last_payment ? fdate(r.last_payment) + (r.days_since_payment > 30 && r.balance_cents > 0 ? ` <b class="neg">(${t('{n} days ago', { n: r.days_since_payment })})</b>` : '') : '—'}</td>
        <td class="nowrap"><a class="btn sm" target="_blank" rel="noopener" href="/api/jobs/${r.job_id}/statement/pdf">📄 PDF</a></td></tr>`).join('')}</tbody></table></div>` : `<p class="empty">—</p>`}</div>
    <div class="card"><h2>👷 ${t('Subs: how much they\'ve been paid and how much we owe')}</h2><p class="small muted">${t('Paid = direct payments + invoices marked as paid. "Due now" = approved invoices not yet paid.')}</p>
      ${pay.subs.length ? pay.subs.map((g, i) => `<details class="subacc"><summary><span><b>${esc(g.name)}</b>${g.trade ? ` <span class="small muted">${esc(g.trade)}</span>` : ''}</span>
        <span class="nums"><span>${t('Agreed')} <b>${fmt(g.agreed_cents)}</b></span><span>${t('Paid')} <b>${fmt(g.paid_cents)}</b></span><span>${t('We owe#debemos')} <b>${fmt(g.owed_cents)}</b></span>${g.due_now_cents ? `<span class="badge b-urg">${t('Due now')}: ${fmt(g.due_now_cents)}</span>` : ''}</span></summary>
        <div class="table-wrap"><table><thead><tr><th>${t('Job')}</th><th class="num">${t('Agreed')}</th><th class="num">${t('Paid')}</th><th class="num">${t('We owe#debemos')}</th><th class="num">${t('Due now')}</th></tr></thead><tbody>
        ${g.jobs.map(a => `<tr><td><a href="#/obra/${a.job_id}/subs">${esc(a.client_name)}</a></td><td class="num">${fmt(a.agreed_cents)}</td><td class="num">${fmt(a.paid_cents)}</td><td class="num"><b>${fmt(a.owed_cents)}</b></td><td class="num">${a.due_now_cents ? fmt(a.due_now_cents) : '—'}</td></tr>
          ${(a.payments || []).map(p => `<tr class="small"><td colspan="2" class="muted">↳ ${fdate(p.date)} · <b>${esc(payLabel(p.method) || '—')}</b>${p.reference ? ' ' + esc(p.reference) : ''}${p.doc_number ? ' · Invoice ' + esc(p.doc_number) : ''}</td><td class="num muted">${fmt(p.amount_cents)}</td><td colspan="2"></td></tr>`).join('')}`).join('')}</tbody></table></div>
        <div class="row"><a class="btn sm" target="_blank" rel="noopener" href="/api/subs/statement/pdf?key=${encodeURIComponent(g.key)}">📄 ${t('Statement PDF')}</a>${g.user_id ? `<button class="sm" data-share="${i}">💬 ${t('Send to sub')}</button>` : ''}</div></details>`).join('') : `<p class="empty">—</p>`}</div>`;
  $$('[data-share]', app).forEach(b => { b.onclick = async () => {
    const g = pay.subs[Number(b.dataset.share)];
    const users = await api('GET', '/api/users'); const u = users.find(x => x.id === g.user_id) || {};
    const l = u.lang || 'es';
    const msg = tl(l, 'Elevated Exteriors: your account statement. Agreed {a}, paid {p}, we owe you {o}. See it in the app (My payments): {url}', { a: fmtIn(l, g.agreed_cents), p: fmtIn(l, g.paid_cents), o: fmtIn(l, g.owed_cents), url: appUrl() });
    msgDialog({ title: t('Send to sub'), people: [{ name: g.name, phone: u.phone, lang: l, text: msg }] });
  }; });
}
const fmtIn = (l, c) => (c / 100).toLocaleString(l === 'en' ? 'en-US' : 'es-MX', { style: 'currency', currency: 'USD' });
function msgDialog({ title, people }) {
  const d = document.createElement('dialog');
  d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${people.map(p => `<div class="share-item"><b>${esc(p.name)}</b> <span class="small muted">· ${p.lang === 'en' ? 'English' : 'Español'}</span><p class="small msg">${esc(p.text)}</p><div class="row">${sendButtons(p.phone, p.text, p.email, 'Elevated Exteriors')}</div></div>`).join('')}
    <div class="foot"><button class="primary" type="submit">${t('Done')}</button></div></form>`;
  document.body.appendChild(d);
  $$('[data-copy]', d).forEach(b => { b.onclick = async e => { e.preventDefault(); try { await navigator.clipboard.writeText(b.dataset.copy); toast(t('Copied')); } catch { toast(t('Could not copy'), true); } }; });
  d.addEventListener('close', () => d.remove());
  d.showModal();
}
// Pestaña Pagos de la obra: estado de cuenta y mandar saldo al cliente.
async function ownerStatementCard(box, job) {
  const s = await api('GET', `/api/jobs/${job.id}/statement`);
  const c = document.createElement('div'); c.className = 'card';
  c.innerHTML = `<div class="row between"><h2>📄 ${t('Client account statement')}</h2><div class="row"><a class="btn sm" target="_blank" rel="noopener" href="/api/jobs/${job.id}/statement/pdf">PDF</a><button class="sm primary" data-send>💬 ${t('Send balance to client')}</button></div></div>
    ${stmtTable(s)}${s.pending_change_orders.count ? `<p class="small muted">${t('{n} pending change order(s) for {m} are not added until approved.', { n: s.pending_change_orders.count, m: fmt(s.pending_change_orders.amount_cents) })}</p>` : ''}`;
  box.appendChild(c);
  $('[data-send]', c).onclick = async () => {
    let l = 'es';
    if (job.client_user_id) { try { l = ((await api('GET', '/api/users')).find(u => u.id === job.client_user_id) || {}).lang || 'es'; } catch { /* */ } }
    const msg = tl(l, 'Elevated Exteriors: your project account statement. Total {c}, paid {p}, balance {b}. You can view and download it in the app: {url}', { c: fmtIn(l, s.totals.contract_cents), p: fmtIn(l, s.totals.paid_cents), b: fmtIn(l, s.totals.balance_cents), url: appUrl() });
    msgDialog({ title: t('Send balance to client'), people: [{ name: job.client_name, phone: job.client_phone, email: job.client_email, lang: l, text: msg }] });
  };
}
function stmtTable(s) {
  const lbl = { contract: t('Project price'), change_order: t('Change order'), payment: t('Payment') };
  return `<div class="money-strip" style="margin:.6rem 0"><div><span>${t('Total')}</span><b>${fmt(s.totals.contract_cents)}</b></div><div><span>${t('Paid')}</span><b>${fmt(s.totals.paid_cents)}</b></div><div><span>${t('Balance')}</span><b>${fmt(s.totals.balance_cents)}</b></div><div><span>${t('Paid')} %</span><b>${s.totals.pct_paid}%</b></div></div>
    <div class="bar big" style="margin-bottom:.6rem"><span style="width:${Math.min(100, s.totals.pct_paid)}%"></span></div>
    <div class="table-wrap"><table class="stmt"><thead><tr><th>${t('Item')}</th><th class="num">${t('Charge')}</th><th class="num">${t('Payment')}</th><th class="num">${t('Balance')}</th></tr></thead><tbody>
    ${s.moves.map(m => `<tr><td><div class="small muted">${fdate(m.date)}</div>${lbl[m.kind]}${m.desc ? ` <span class="small muted">· ${esc(t(m.desc))}</span>` : ''}</td><td class="num" data-l="${t('Charge')}">${m.amount_cents > 0 ? fmt(m.amount_cents) : ''}</td><td class="num pos" data-l="${t('Payment')}">${m.amount_cents < 0 ? fmt(-m.amount_cents) : ''}</td><td class="num" data-l="${t('Balance')}"><b>${fmt(m.balance_cents)}</b></td></tr>`).join('')}</tbody></table></div>`;
}
// Cliente: estado de cuenta en su portal.
async function clientStatementCard(app, j) {
  const portal = $('.portal', app); if (!portal) return;
  const s = await api('GET', `/api/jobs/${j.id}/statement`);
  if (!portal.isConnected || !s.totals.contract_cents) return;
  const old = $$('.card', portal).find(c => $('h2', c) && $('h2', c).textContent === t('Payments'));
  const c = document.createElement('div'); c.className = 'card';
  c.innerHTML = `<div class="row between"><h2>${t('Your account')}</h2><a class="btn sm" target="_blank" rel="noopener" href="/api/jobs/${j.id}/statement/pdf?lang=${LANG}">📄 ${t('Download statement')}</a></div>${stmtTable(s)}`;
  if (old) old.replaceWith(c); else portal.appendChild(c);
}
// Sub: Mis pagos.
async function viewMyPayments(app) {
  const g = await api('GET', '/api/subs/statement');
  app.innerHTML = `<h1>${t('My payments')}</h1><p class="small muted">${t('What was agreed with Elevated Exteriors on each job, what you\'ve been paid and what\'s left.')}</p>
    <div class="grid kpis"><div class="kpi"><div class="label">${t('Agreed')}</div><div class="value">${fmt0(g.agreed_cents)}</div></div><div class="kpi"><div class="label">${t('Paid')}</div><div class="value">${fmt0(g.paid_cents)}</div></div>
      <div class="kpi"><div class="label">${t('We owe')}</div><div class="value">${fmt0(g.owed_cents)}</div></div><div class="kpi"><div class="label">${t('Approved invoices to pay')}</div><div class="value">${fmt0(g.due_now_cents)}</div></div></div>
    ${g.jobs.length ? g.jobs.map(a => `<div class="card"><div class="row between"><h2 style="margin:0">${esc(a.client_name)}</h2><span class="small">${t('We owe')} <b>${fmt(a.owed_cents)}</b></span></div>
      <div class="small muted">${esc(a.address || '')}</div>
      <table style="margin-top:.5rem"><tbody><tr><td>${t('Agreed')}</td><td class="num"><b>${fmt(a.agreed_cents)}</b></td></tr>
      ${a.payments.map(p => `<tr><td class="small">${fdate(p.date)} · ${t('Payment')} · <b>${esc(payLabel(p.method) || '—')}</b>${p.reference ? ' ' + esc(p.reference) : ''}${p.doc_number ? ' · Invoice ' + esc(p.doc_number) : ''}</td><td class="num pos">−${fmt(p.amount_cents)}</td></tr>`).join('')}
      ${a.invoices.filter(i => i.remaining_cents > 0).map(i => `<tr><td class="small">${fdate(i.date)} · Invoice ${esc(i.number)} <span class="badge b-pendiente">${i.paid_cents ? t('partial payment: {m} left', { m: fmt(i.remaining_cents) }) : t('approved, to be paid')}</span></td><td class="num">${fmt(i.total_cents)}</td></tr>`).join('')}
      <tr><td><b>${t('We owe')}</b></td><td class="num"><b>${fmt(a.owed_cents)}</b></td></tr></tbody></table></div>`).join('')
      : `<div class="card empty">${t('There are no agreements recorded with you yet.')}</div>`}
    ${g.jobs.length ? `<a class="btn primary" target="_blank" rel="noopener" href="/api/subs/statement/pdf?lang=${LANG}">📄 ${t('Download statement')}</a>` : ''}`;
}

// ---------- Proyecciones ----------
const FC = { horizon: 6, close: 1, leads: 1, price: 1, material: 0 };
function monthName(m) { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1, 15)).toLocaleDateString(LANG === 'en' ? 'en-US' : 'es-MX', { month: 'short', year: '2-digit', timeZone: 'UTC' }); }
// Barras (lo más probable) con bigote del rango P10–P90. Una sola serie por gráfica: sin leyenda.
function rangeChart(rows, key, { cap } = {}) {
  const W = 720, H = 240, L = 64, Rm = 12, T = 14, B = 34;
  const max = Math.max(1, ...rows.map(r => r[key].p90), cap || 0);
  const nice = (() => { const e = Math.pow(10, Math.floor(Math.log10(max))); for (const k of [1, 2, 2.5, 5, 10]) if (k * e >= max) return k * e; return 10 * e; })();
  const y = v => T + (H - T - B) * (1 - v / nice);
  const bw = (W - L - Rm) / rows.length, barW = Math.min(44, bw * 0.5);
  const money = key !== 'active_jobs';
  const lab = v => money ? (v >= 100000000 ? '$' + Math.round(v / 100000000) + 'M' : v >= 100000 ? '$' + Math.round(v / 100000) + 'k' : '$' + Math.round(v / 100)) : String(v);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => f * nice);
  return `<div class="rchart"><svg viewBox="0 0 ${W} ${H}" role="img" preserveAspectRatio="xMidYMid meet">
    ${ticks.map(v => `<line x1="${L}" x2="${W - Rm}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" class="ax">${lab(v)}</text>`).join('')}
    ${cap ? `<line x1="${L}" x2="${W - Rm}" y1="${y(cap)}" y2="${y(cap)}" class="cap"/><text x="${W - Rm}" y="${y(cap) - 5}" text-anchor="end" class="ax">${t('Capacity')}: ${cap}</text>` : ''}
    ${rows.map((r, i) => { const cx = L + bw * i + bw / 2, v = r[key]; const top = y(v.p50), base = y(0); const h = Math.max(0, base - top);
      return `<g class="mk" data-i="${i}"><rect x="${L + bw * i}" y="${T}" width="${bw}" height="${H - T - B}" fill="transparent"/>
        ${h > 0 ? `<path d="M${cx - barW / 2},${base} V${top + Math.min(4, h)} q0,-4 4,-4 h${barW - 8} q4,0 4,4 V${base} Z" class="bar50"/>` : ''}
        <line x1="${cx}" x2="${cx}" y1="${y(v.p10)}" y2="${y(v.p90)}" class="wh"/><line x1="${cx - 7}" x2="${cx + 7}" y1="${y(v.p90)}" y2="${y(v.p90)}" class="wh"/><line x1="${cx - 7}" x2="${cx + 7}" y1="${y(v.p10)}" y2="${y(v.p10)}" class="wh"/>
        <text x="${cx}" y="${H - B + 18}" text-anchor="middle" class="ax">${monthName(r.month)}</text></g>`; }).join('')}
    <line x1="${L}" x2="${W - Rm}" y1="${y(0)}" y2="${y(0)}" class="base"/></svg><div class="tip" hidden></div></div>`;
}
function bindChart(el, rows, key) {
  const tip = $('.tip', el), money = key !== 'active_jobs', f = v => money ? fmt0(v) : v;
  $$('.mk', el).forEach(g => {
    g.onmouseenter = g.onclick = () => {
      const r = rows[Number(g.dataset.i)], v = r[key];
      tip.innerHTML = `<b>${monthName(r.month)}</b><br>${t('Most likely')}: <b>${f(v.p50)}</b><br><span class="muted">${t('Range')}: ${f(v.p10)} – ${f(v.p90)}</span>`;
      tip.hidden = false;
      const box = el.getBoundingClientRect(), gb = g.getBoundingClientRect();
      tip.style.left = Math.min(box.width - 190, Math.max(0, gb.left - box.left + gb.width / 2 - 90)) + 'px'; tip.style.top = '4px';
      g.classList.add('on');
    };
    g.onmouseleave = () => { tip.hidden = true; g.classList.remove('on'); };
  });
}
async function viewForecast(app) {
  const q = new URLSearchParams(Object.entries(FC).map(([k, v]) => [k, String(v)]));
  const [f, h] = await Promise.all([api('GET', '/api/forecast?' + q), api('GET', '/api/history')]);
  const A = f.assumptions, D = f.data;
  const QL = { poca: t('Little data: ranges are wide. Load the history of past jobs to sharpen it.'), media: t('Enough data for a reasonable picture. Improves with more history.'), buena: t('Good history: reliable projection within the ranges.') };
  const slow = f.months.filter(m => m.prob_negative >= 30);
  const capWarn = f.capacity ? f.months.filter(m => m.active_jobs.p50 > f.capacity) : [];
  const sl = (k, label, min, max, step, fmtv) => `<label class="sl"><span>${label}: <b data-v="${k}">${fmtv(FC[k])}</b></span><input type="range" min="${min}" max="${max}" step="${step}" value="${FC[k]}" data-k="${k}"></label>`;
  const pctv = v => (v >= 1 ? '+' : '') + Math.round((v - 1) * 100) + '%';
  app.innerHTML = `<div class="row between"><h1>${t('Projections')}</h1><div class="row">${[3, 6, 12].map(n => `<button class="sm ${FC.horizon === n ? 'primary' : ''}" data-h="${n}">${t('{n} months', { n })}</button>`).join('')}</div></div>
    <div class="card quality q-${D.quality}"><b>${t('Data quality')}: ${D.quality === 'poca' ? t('low#poca') : D.quality === 'media' ? t('medium') : t('good')}</b> · ${t('{w} jobs won, {l} lost, {m} months of history', { w: D.won, l: D.lost, m: D.months })}${D.hist ? ` · ${t('{n} from imported history', { n: D.hist })}` : ''}
      <div class="small">${QL[D.quality]}</div><div class="row" style="margin-top:.5rem"><button class="sm primary" id="imp">⬆ ${t('Import history (Excel/CSV)')}</button>${h.count ? `<button class="sm" id="delh">${t('Delete imported history ({n})', { n: h.count })}</button>` : ''}</div></div>
    <div class="grid kpis">
      <div class="kpi"><div class="label">${t('New sales ({n} months)', { n: FC.horizon })}</div><div class="value">${fmt0(f.totals.bookings.p50)}</div><div class="small">${fmt0(f.totals.bookings.p10)} – ${fmt0(f.totals.bookings.p90)}</div></div>
      <div class="kpi"><div class="label">${t('Expected collections')}</div><div class="value">${fmt0(f.totals.cash_in.p50)}</div><div class="small">${fmt0(f.totals.cash_in.p10)} – ${fmt0(f.totals.cash_in.p90)}</div></div>
      <div class="kpi"><div class="label">${t('Profit on what\'s sold')}</div><div class="value">${fmt0(f.totals.profit.p50)}</div><div class="small">${fmt0(f.totals.profit.p10)} – ${fmt0(f.totals.profit.p90)}</div></div>
      <div class="kpi"><div class="label">${t('New jobs')}</div><div class="value">${f.totals.new_jobs.p50}</div><div class="small">${f.totals.new_jobs.p10} – ${f.totals.new_jobs.p90}</div></div></div>
    <p class="small muted">${t('Big number = most likely. Below = range: 8 out of 10 simulated futures fall between those two values (2,000 simulations with your history).')}</p>
    ${slow.length ? `<div class="card notices"><b>⚠️ ${t('Months that may run short on cash')}:</b> ${slow.map(m => `${monthName(m.month)} (${t('{p}% chance of spending more than comes in', { p: m.prob_negative })})`).join(' · ')}</div>` : ''}
    ${capWarn.length ? `<div class="card notices"><b>⚠️ ${t('Possible overload')}:</b> ${t('more simultaneous jobs than your capacity ({c}) are expected in', { c: f.capacity })} ${capWarn.map(m => monthName(m.month)).join(', ')}.</div>` : ''}
    <div class="card"><h2>${t('New sales per month')}</h2><p class="small muted">${t('Contracts expected to be signed. Bar = most likely; line = range.')}</p><div data-c="bookings"></div></div>
    <div class="card"><h2>${t('Expected collections per month')}</h2><p class="small muted">${t('Money coming in: balances on active jobs + deposits and payments on what closes.')}</p><div data-c="cash_in"></div></div>
    <div class="card"><div class="row between"><h2>${t('Jobs at the same time')}</h2><button class="sm" id="cap">${t('Capacity')}: ${f.capacity || '—'}</button></div><div data-c="active_jobs"></div></div>
    <div class="card"><h2>${t('Table by month')}</h2><div class="table-wrap"><table><thead><tr><th>${t('Month')}</th><th class="num">${t('Sales (likely)')}</th><th class="num">${t('Collections (likely)')}</th><th class="num">${t('Expenses (likely)')}</th><th class="num">${t('Net cash')}</th><th class="num">${t('Negative-month risk')}</th><th class="num">${t('New jobs')}</th></tr></thead><tbody>
      ${f.months.map(m => `<tr><td>${monthName(m.month)}</td><td class="num">${fmt0(m.bookings.p50)}</td><td class="num">${fmt0(m.cash_in.p50)}</td><td class="num">${fmt0(m.cash_out.p50)}</td><td class="num ${m.net.p50 < 0 ? 'neg' : 'pos'}">${fmt0(m.net.p50)}</td><td class="num">${m.prob_negative >= 30 ? `<b class="neg">${m.prob_negative}%</b>` : m.prob_negative + '%'}</td><td class="num">${m.new_jobs.p50}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><h2>🧪 ${t('Scenarios: what if…?')}</h2><div class="sliders">
      ${sl('close', t('We close more or less'), 0.5, 1.5, 0.05, pctv)}${sl('leads', t('More or fewer leads arrive'), 0.5, 2, 0.05, pctv)}
      ${sl('price', t('We raise or lower prices'), 0.8, 1.3, 0.01, pctv)}${sl('material', t('Material goes up or down'), -0.2, 0.5, 0.05, v => (v >= 0 ? '+' : '') + Math.round(v * 100) + '%')}</div>
      <div class="row"><button class="primary" id="run">${t('Recalculate')}</button><button id="reset">${t('Back to normal')}</button></div></div>
    <div class="card"><h2>📐 ${t('What it\'s based on (assumptions from your history)')}</h2><table><tbody>
      <tr><th>${t('Leads per month')}</th><td>${A.leads_per_month}</td></tr><tr><th>${t('Overall close probability')}</th><td>${A.close_rate}%</td></tr>
      <tr><th>${t('Average job')}</th><td>${A.avg_deal_cents ? fmt0(A.avg_deal_cents) : t('no data ($25,000 used)')}</td></tr><tr><th>${t('Typical margin')}</th><td>${A.margin_pct}%</td></tr>
      <tr><th>${t('Days from lead to signing')}</th><td>${A.days_to_close ?? t('no data (14–60)')}</td></tr><tr><th>${t('Job duration (days)')}</th><td>${A.duration_days ?? t('no data (30–75)')}</td></tr>
      <tr><th>${t('Typical deposit')}</th><td>${A.deposit_pct}%</td></tr><tr><th>${t('Material share of cost')}</th><td>${A.material_share}%</td></tr>
      <tr><th>${t('Open now')}</th><td>${t('{a} leads/estimates · {b} active jobs', { a: A.open_deals, b: A.active_jobs })}</td></tr></tbody></table>
      ${A.by_source.length ? `<h3>${t('Close probability by source')}</h3><table><thead><tr><th>${t('Source')}</th><th class="num">${t('Won')}</th><th class="num">${t('Lost#perdidas')}</th><th class="num">${t('Probability')}</th></tr></thead><tbody>${A.by_source.map(s => `<tr><td>${esc(s.source)}</td><td class="num">${s.won}</td><td class="num">${s.lost}</td><td class="num"><b>${s.p}%</b></td></tr>`).join('')}</tbody></table>
        <p class="small muted">${t('With few cases, the probability is pulled toward the overall average to avoid exaggerating (a source with 1 of 1 is not assumed to be 100%).')}</p>` : ''}
      ${A.by_type.length ? `<h3>${t('By project type')}</h3><table><thead><tr><th>${t('Type')}</th><th class="num">${t('Jobs')}</th><th class="num">${t('Average')}</th><th class="num">${t('Margin')}</th></tr></thead><tbody>${A.by_type.map(x => `<tr><td>${esc(typeLabel(x.project_type))}</td><td class="num">${x.jobs}</td><td class="num">${fmt0(x.avg_cents)}</td><td class="num">${x.margin_pct}%</td></tr>`).join('')}</tbody></table>` : ''}
      ${A.season.some(v => v !== 1) ? `<h3>${t('Seasonality (1.00 = normal month)')}</h3><div class="season">${A.season.map((v, i) => `<span><small>${new Date(Date.UTC(2026, i, 15)).toLocaleDateString(LANG === 'en' ? 'en-US' : 'es-MX', { month: 'short', timeZone: 'UTC' })}</small><b class="${v > 1.1 ? 'pos' : v < 0.9 ? 'neg' : ''}">${v.toFixed(2)}</b></span>`).join('')}</div>` : ''}</div>`;
  for (const key of ['bookings', 'cash_in', 'active_jobs']) { const el = $(`[data-c="${key}"]`, app); el.innerHTML = rangeChart(f.months, key, key === 'active_jobs' ? { cap: f.capacity } : {}); bindChart(el, f.months, key); }
  $$('[data-h]', app).forEach(b => { b.onclick = () => { FC.horizon = Number(b.dataset.h); viewForecast(app); }; });
  $$('input[data-k]', app).forEach(i => { i.oninput = () => { const k = i.dataset.k; FC[k] = Number(i.value); $(`[data-v="${k}"]`, app).textContent = k === 'material' ? (FC[k] >= 0 ? '+' : '') + Math.round(FC[k] * 100) + '%' : pctv(FC[k]); }; });
  $('#run', app).onclick = () => { $$('input[data-k]', app).forEach(i => { FC[i.dataset.k] = Number(i.value); }); viewForecast(app); };
  $('#reset', app).onclick = () => { Object.assign(FC, { close: 1, leads: 1, price: 1, material: 0 }); viewForecast(app); };
  $('#cap', app).onclick = async () => { if (await formDialog({ title: t('Capacity'), intro: `<p class="small muted">${t('How many jobs can you run at the same time with your current crew?')}</p>`, fields: [{ name: 'capacity', label: t('Jobs at the same time'), value: f.capacity || '', required: true }], onSubmit: v => api('PUT', '/api/forecast/capacity', v) })) viewForecast(app); };
  if ($('#delh', app)) $('#delh', app).onclick = async () => { if (await confirmDialog(t('Delete all imported history? Jobs in the app are not affected.'))) { await act(() => api('DELETE', '/api/history'), t('Deleted')); viewForecast(app); } };
  $('#imp', app).onclick = () => importHistoryDialog(() => viewForecast(app));
}
function importHistoryDialog(after) {
  const d = document.createElement('dialog');
  d.innerHTML = `<form method="dialog"><h2>${t('Import history of past jobs')}</h2>
    <p class="small">${t('One row per lead or job from the last 1–2 years (including those that did NOT close, to know the close probability). Save your Excel as CSV.')}</p>
    <p class="small muted">${t('Columns: fecha_prospecto (lead date), fecha_cierre (close date), fecha_terminado (completed), cliente, tipo, origen (source), precio, costo, cerrado (yes/no). Dates like 2025-03-15 or 3/15/2025; prices with or without $ and commas.')}</p>
    <p><a class="btn sm" href="/api/history/template">⬇ ${t('Download template')}</a></p>
    <label class="btn primary">📄 ${t('Choose CSV file')}<input type="file" accept=".csv,text/csv" hidden></label>
    <div class="res small" style="margin-top:.6rem"></div>
    <div class="foot"><button class="primary" type="submit">${t('Close')}</button></div></form>`;
  document.body.appendChild(d);
  $('input', d).onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    if (file.size > 3e6) return toast(t('File too large (max 3 MB)'), true);
    try {
      const r = await api('POST', '/api/history/import', { csv: await file.text() });
      $('.res', d).innerHTML = `<b class="pos">✓ ${t('{n} rows imported', { n: r.imported })}</b>${r.skipped ? `<br>${t('{n} rows could not be read', { n: r.skipped })}: ${r.errors.map(x => `${t('row')} ${x.row} (${t(x.error)})`).join(', ')}` : ''}`;
    } catch (x) { $('.res', d).innerHTML = `<b class="neg">${esc(x.message)}</b>`; }
  };
  d.addEventListener('close', () => { d.remove(); after(); });
  d.showModal();
}

// ---------- Pagos a subs (parciales, con forma de pago) ----------
// v2.34: las formas de pago a los subs las ajustan los dueños en Categorías y listas.
const SUBPAYS = cur => vis(CAT && CAT.subPayMethods, cur).map(x => x.key);
const PAY_METHODS_FALLBACK = ['Zelle', 'Cheque', 'Depósito directo', 'Transferencia', 'Efectivo', 'Tarjeta', 'Otro'];
const payLabelIn = (l, m) => { const x = ((CAT && CAT.subPayMethods) || []).find(i => i.key === m); return x ? (l === 'en' ? x.en || x.es : x.es) : tl(l, m); };
const payLabel = m => (m ? payLabelIn(LANG, m) : '');
// v2.52: move an agreement payment to its invoice (its own expense is removed: the cost counts once). Both owners.
async function applyPaymentDialog(pid, docId, number, after) {
  if (!await confirmDialog(t('Apply this payment to invoice {x}? The invoice already counts as the expense, so the payment\'s own expense is removed and the cost counts once. No money changes. Both owners approve it.', { x: number }), '↪ ' + t('Apply to invoice {x}', { x: number }))) return;
  try {
    const r = await api('POST', `/api/sub-payments/${pid}/apply`, { doc_id: docId });
    toast(r && r.pending ? t('Sent to the other owner for approval. It is not applied until they approve it.') : t('Applied: the cost counts once'));
    if (after) after();
  } catch (x) { toast(x.message, true); }
}
// v2.52: right after approving an invoice, if the sub already has a payment on the agreement that covers it, ask.
async function askPaidBefore(doc, after) {
  let info; try { info = await api('GET', `/api/subs/${doc.sub_id}/payments`); } catch { return; }
  const inv = info.invoices.find(i => i.id === doc.id); if (!inv) return;
  const cand = info.payments.filter(p => !p.doc_id && p.expense_id && p.amount_cents <= inv.remaining_cents)
    .sort((a, b) => Math.abs(a.amount_cents - inv.total_cents) - Math.abs(b.amount_cents - inv.total_cents));
  if (!cand.length) return;
  const p = cand[0];
  const yes = await confirmDialog(t('{n} already has a payment of {m} ({d}) recorded without an invoice. Was it the payment of invoice {x}? If so, apply it so the cost is not counted twice.', { n: esc(info.sub.name), m: fmt(p.amount_cents), d: fdate(p.date), x: esc(doc.number) }), '↪ ' + t('Yes, apply it to {x}', { x: esc(doc.number) }));
  if (!yes) return;
  try {
    const r = await api('POST', `/api/sub-payments/${p.id}/apply`, { doc_id: doc.id });
    toast(r && r.pending ? t('Sent to the other owner for approval. It is not applied until they approve it.') : t('Applied: the cost counts once'));
    if (after) after();
  } catch (x) { toast(x.message, true); }
}

async function subPayDialog(s, { docId = null, after, suggest = null } = {}) {
  let info; try { info = await api('GET', `/api/subs/${s.id}/payments`); } catch (e) { toast(e.message, true); return; }
  const dual = suggest && suggest.dual && ME.role === 'owner';
  const open = info.invoices.filter(i => i.remaining_cents > 0);
  // v2.52: when there is an approved invoice with a balance, the payment goes to it unless they choose otherwise
  const sel = docId ? open.find(i => i.id === docId) : open.length ? open[0] : null;
  const waitInv = (info.waiting_invoices || []);
  let res;
  const ok = await formDialog({ title: t('Payment to {x}', { x: s.name || info.sub.name }), submit: dual ? t('Request payment approval') : t('Record payment'),
    intro: `${waitInv.length ? `<div class="compare small warn">⚠️ ${t('{n} has an invoice waiting for approval: {x}. If this payment is for it, approve the invoice first and then pay it, so the cost is not counted twice.', { n: esc(s.name || info.sub.name), x: waitInv.map(i => `${esc(i.number)} (${fmt(i.total_cents)})`).join(', ') })}</div>` : ''}${dual ? `<div class="compare small">🔒 ${t('Every sub payment is approved by both owners: it is recorded when the other owner approves it.')}</div>` : ''}${suggest && !suggest.w9 ? `<div class="compare small">⚠️ ${t('This sub has no W-9 in Sub papers.')}</div>` : ''}<div class="money-strip small" style="margin-bottom:.6rem"><div><span>${t('Agreed')}</span><b>${fmt(info.agreed_cents)}</b></div><div><span>${t('Paid')}</span><b>${fmt(info.paid_cents)}</b></div><div><span>${t('We owe')}</span><b>${fmt(info.owed_cents)}</b></div></div>
      ${open.length && !docId ? `<div class="compare small">${t('They have approved invoices with a balance: {x}. If this payment is for one of them, choose it in "Apply to" (so the expense isn\'t counted twice).', { x: open.map(i => `${i.number} (${t('left')} ${fmt(i.remaining_cents)})`).join(', ') })}</div>` : ''}`,
    fields: [
      ...(open.length ? [{ name: 'doc_id', label: t('Apply to'), type: 'select', value: sel ? String(sel.id) : '', options: [['', t('Payment on the job agreement (no invoice)')], ...open.map(i => [String(i.id), `Invoice ${i.number} — ${t('left')} ${fmt(i.remaining_cents)}`])] }] : []),
      { name: 'amount_cents', label: t('Amount ($)'), type: 'money', required: true, value: centsToInput(sel ? sel.remaining_cents : suggest && suggest.due_now_cents > 0 ? suggest.due_now_cents : suggest && suggest.next && suggest.next.amount_cents > 0 ? suggest.next.amount_cents : Math.max(0, info.owed_cents)), hint: suggest && suggest.next ? t('Per their plan, now due: {x}', { x: payStageLabel(suggest.next.key, suggest.next.pct) }) : t('It can be a partial payment.') },
      { name: 'date', label: t('Payment date#fecha-del-pago'), type: 'date', required: true, value: today() },
      { name: 'method', label: t('Payment method'), type: 'select', value: 'Zelle', options: (SUBPAYS().length ? SUBPAYS() : PAY_METHODS_FALLBACK).map(m => [m, payLabel(m)]) },
      { name: 'reference', label: t('Reference'), hint: t('Check #, Zelle or deposit confirmation') },
      { name: 'note', label: t('Note') },
      { name: 'receipt', label: t('Photo of the check or receipt (optional)'), type: 'photo', pdf: true, hint: t('Photo or PDF (Zelle or bank confirmation). You can also add it later from the payment.') },
    ],
    onSubmit: async v => { res = await api('POST', `/api/subs/${s.id}/payments`, { ...v, doc_id: v.doc_id ? Number(v.doc_id) : null }); } });
  if (!ok) return;
  if (res && res.pending) { if (after) after(); return; }
  toast(t('Payment recorded'));
  if (after) after();
  // Avisar al sub por WhatsApp (en su idioma).
  if (info.sub.user_id) {
    try {
      const u = (await api('GET', '/api/users')).find(x => x.id === info.sub.user_id);
      const last = res.payments.at(-1); const l = (u && u.lang) || 'es';
      if (u && last) {
        const msg = tl(l, 'Elevated Exteriors: we sent you a payment of {m} by {how}{ref}{inv}. Paid to date: {p}. Remaining: {o}. See it in the app (My payments).',
          { m: fmtIn(l, last.amount_cents), how: payLabelIn(l, last.method), ref: last.reference ? ' (' + last.reference + ')' : '', inv: last.doc_number ? ' — Invoice ' + last.doc_number : '', p: fmtIn(l, res.paid_cents), o: fmtIn(l, Math.max(0, res.owed_cents)) });
        msgDialog({ title: t('Notify the sub'), people: [{ name: u.name, phone: u.phone, lang: l, text: msg }] });
      }
    } catch { /* aviso opcional */ }
  }
}

// ================= SEGURIDAD DE CAMBIOS =================
const FIELD_L = () => ({ amount_cents: t('Amount'), date: t('Date'), category: t('Category'), description: t('Description'), price_cents: t('Client price'), cost_cents: t('Cost'),
  status: t('Status'), quoted_cents: t('Project price'), agreed_cents: t('Agreed'), in_at: t('In'), out_at: t('Out'), method: t('Payment method'), reference: t('Reference'), note: t('Note'), vendor: t('Where'), name: t('Name') });
const isMoneyKey = k => /_cents$/.test(k);
function diffRows(before, proposed) {
  const L = FIELD_L();
  const keys = Object.keys(proposed || {}).filter(k => k in L && String(proposed[k] ?? '') !== String((before || {})[k] ?? ''));
  if (!keys.length) return '';
  const f = (k, v) => v == null || v === '' ? '—' : isMoneyKey(k) ? fmt(Number(v)) : esc(t(String(v)));
  return `<table class="diff"><tbody>${keys.map(k => `<tr><th>${L[k]}</th><td class="neg"><s>${f(k, before[k])}</s></td><td>→</td><td class="pos"><b>${f(k, proposed[k])}</b></td></tr>`).join('')}</tbody></table>`;
}
// Inicio del dueño: cambios que esperan su autorización.
async function changeRequestsCard(box, refresh) {
  const r = await api('GET', '/api/change-requests');
  if (!r.to_approve.length && !r.mine.length) { box.remove(); return; }
  box.className = 'card notices';
  box.innerHTML = `<h2>🔒 ${t('Changes to approve')}</h2>
    ${r.to_approve.map(c => `<div class="creq" data-id="${c.id}"><div><b>${esc(c.by)}</b> ${t('requests')}: <b>${esc(c.summary_tr || c.summary)}</b>${c.client_name ? ` <span class="small muted">· ${esc(c.client_name)}</span>` : ''}</div>
      <div class="small">${t('Reason')}: “${esc(c.reason_tr || c.reason)}” · ${fdayLocal(c.created_at)}${c.first_by_name ? ` · <span class="badge b-hecho">✔ ${t('{x} already signed off', { x: esc(c.first_by_name) })}</span>` : ''}</div>${diffRows(c.before, c.proposed)}
      <div class="row"><input data-note placeholder="${esc(t('Note (optional)'))}" style="flex:1;min-width:140px"><button class="sm danger" data-rej>${t('Don\'t approve')}</button><button class="sm primary" data-ok>✓ ${t('Approve')}</button></div></div>`).join('')}
    ${r.mine.length ? `<h3>${t('My requests waiting for the other owner')}</h3>${r.mine.map(c => `<div class="creq mine" data-id="${c.id}"><span class="small">⏳ ${esc(c.summary_tr || c.summary)} · “${esc(c.reason_tr || c.reason)}”</span><button class="sm" data-cancel>${t('Cancel')}</button></div>`).join('')}` : ''}`;
  $$('.creq', box).forEach(el => {
    const id = el.dataset.id, note = () => ($('[data-note]', el) || {}).value || '';
    const ok = $('[data-ok]', el); if (ok) ok.onclick = async () => { try { const r = await api('POST', `/api/change-requests/${id}/decide`, { action: 'approve', note: note() }); toast(r && r.first ? t('Done: the other owner still needs to approve it') : t('Approved: the change was applied')); } catch (e) { toast(e.message, true); } refresh(); };
    const rj = $('[data-rej]', el); if (rj) rj.onclick = async () => { try { await api('POST', `/api/change-requests/${id}/decide`, { action: 'reject', note: note() }); toast(t('Not approved: nothing changed')); } catch (e) { toast(e.message, true); } refresh(); };
    const cc = $('[data-cancel]', el); if (cc) cc.onclick = async () => { await act(() => api('POST', `/api/change-requests/${id}/cancel`), t('Request cancelled')); refresh(); };
  });
}
// Historial de cambios (bitácora).
const ACT_L = () => ({ 'visto bueno': t('Signed off'), crear: t('Recorded'), editar: t('Changed'), borrar: t('Deleted#borro'), solicitud: t('Requested approval'), aprobar: t('Approved#autorizo'), rechazar: t('Did not approve'),
  cancelar: t('Cancelled their request'), conflicto: t('Not applied (the record changed)'), 'cerrar periodo': t('Closed the period') });
const ACT_C = { crear: 'b-hecho', editar: 'b-en_progreso', borrar: 'b-urg', solicitud: 'b-pendiente', aprobar: 'b-hecho', rechazar: 'b-urg', cancelar: 'b-pendiente', conflicto: 'b-urg', 'cerrar periodo': 'b-pendiente' };
async function viewAudit(app, jobId) {
  const rows = await api('GET', '/api/audit' + (jobId ? `?job_id=${jobId}` : ''));
  app.innerHTML = `<h1>${t('Change history')}</h1><p class="small muted">${t('Everything recorded, changed or deleted involving money stays here: who, when, how it was before and the reason. It cannot be deleted.')}</p>
    <div class="card">${rows.length ? rows.map(a => `<div class="audit"><div class="row between"><span><span class="badge ${ACT_C[a.action] || ''}">${ACT_L()[a.action] || esc(a.action)}</span> <b>${esc(a.user_name || '—')}</b> · ${esc(t(a.entity))}</span><span class="small muted">${fdayLocal(a.at)} ${ftime(a.at)}</span></div>
      <div>${esc(a.summary)}${a.client_name ? ` <span class="small muted">· <a href="#/obra/${a.job_id}">${esc(a.client_name)}</a></span>` : ''}</div>
      ${a.reason ? `<div class="small">${t('Reason')}: “${esc(a.reason)}”</div>` : ''}${a.action === 'editar' && a.before && a.after ? diffRows(a.before, a.after) : ''}</div>`).join('') : `<p class="empty">${t('No changes recorded yet.')}</p>`}</div>`;
}
// Mi cuenta: cierre de periodo.
async function lockCard(app) {
  const l = await api('GET', '/api/lock');
  const box = document.createElement('div'); box.className = 'card';
  box.innerHTML = `<h2>🔒 ${t('Period closing')}</h2>
    <p>${l.date ? `<span class="badge b-hecho">${t('Closed through {d}', { d: fdate(l.date) })}</span>` : `<span class="badge b-pendiente">${t('Not closed')}</span>`}</p>
    <p class="small muted">${t('Once the accountant has reviewed a month (or you\'ve exported it to QuickBooks), close it: nothing dated on or before it can be created, changed or deleted. Reopening needs the other owner\'s approval.')}</p>
    <div class="row"><input type="date" id="lockd" value="${esc(l.date || '')}" style="width:auto"><button class="sm primary" id="lockb">${t('Close through this date')}</button>${l.date ? `<button class="sm" id="unlockb">${t('Reopen')}</button>` : ''}</div>
    <p class="small" style="margin-top:.6rem"><a href="#/historial">📜 ${t('View change history')}</a></p>`;
  app.appendChild(box);
  $('#lockb', box).onclick = async () => { const d = $('#lockd', box).value; if (!d) return toast(t('Choose the date'), true);
    try { const r = await api('PUT', '/api/lock', { date: d }); if (!r.pending) toast(t('Period closed')); box.remove(); lockCard(app); } catch (e) { toast(e.message, true); } };
  const ub = $('#unlockb', box); if (ub) ub.onclick = async () => { try { const r = await api('PUT', '/api/lock', { date: '' }); if (!r.pending) toast(t('Period reopened')); box.remove(); lockCard(app); } catch (e) { toast(e.message, true); } };
}

// ================= PROJECT MANAGER =================
async function viewPmHome(app) {
  ME = (await api('GET', '/api/status')).user;
  const left = Math.max(0, ME.pm_month_cents - (ME.pm_month_spent_cents || 0));
  app.innerHTML = `<h1>${t('Hi, {x}', { x: esc(ME.name.split(' ')[0]) })}</h1>
    <div class="card small pmlim">💼 ${t('Your limit per expense: {a} · Monthly limit: {b} ({c} left)', { a: `<b>${fmt(ME.pm_limit_cents)}</b>`, b: `<b>${fmt(ME.pm_month_cents)}</b>`, c: `<b>${fmt(left)}</b>` })}
      <div class="muted">${t('Anything above your limit, payments to subs, prices, change orders and money changes or deletions are sent to the owners for approval.')}</div></div>
    <div></div><div></div><div></div><div></div><div></div><div></div><div></div>`;
  const [rq, nb, db2, cs, sc, note, sal] = [...app.children].slice(2);
  app.insertBefore(note, app.children[1]); app.insertBefore(sal, app.children[2]);
  const mp = document.createElement('div'); app.insertBefore(mp, app.children[1]);
  await Promise.all([myPendingCard(mp, () => viewPmHome(app)), pmNoteCard(note), salesHomeCard(sal),pmRequestsCard(rq), ownerNoticesCard(nb, () => viewPmHome(app)), ownerDocsCard(db2, () => viewPmHome(app)),
    casesCard(cs, { title: '⚠️ ' + t('Open cases'), onlyOpen: true, showJob: true, after: () => viewPmHome(app) }), ownerScansCard(sc, () => viewPmHome(app))].map(p => p.catch(e => console.error(e))));
  const anchor = app.firstElementChild;
  const jobs = await api('GET', '/api/jobs');
  if (!anchor.isConnected) return; // ya cambió de pantalla
  const jb = document.createElement('div'); jb.className = 'card';
  jb.innerHTML = `<div class="row between"><h2>${t('My jobs')}</h2><a class="btn sm" href="#/obras">${t('See all')}</a></div>${jobs.length ? jobs.filter(j => !['terminado', 'cancelado'].includes(j.status)).map(j => `<a class="pmjob" href="#/obra/${j.id}"><div class="row between"><b>${esc(j.client_name)}</b><span class="badge b-${j.status}">${statusLabel(j.status)}</span></div>
    <div class="small muted">${[esc(typeLabel(j.project_type)), esc(j.address || '')].filter(Boolean).join(' · ')}</div>
    <div class="row"><div class="bar" style="flex:1"><span style="width:${j.progress.pct}%"></span></div><span class="small">${j.progress.pct}%</span></div></a>`).join('') : `<p class="empty">${t('The owners haven\'t assigned you any jobs yet.')}</p>`}`;
  app.appendChild(jb);
}
async function pmRequestsCard(box) {
  const r = await api('GET', '/api/change-requests');
  if (!r.mine.length && !r.recent.length) { box.remove(); return; }
  const ST = { aprobado: ['b-hecho', t('Approved#autorizado')], rechazado: ['b-urg', t('Not approved')], cancelado: ['b-pendiente', t('Cancelled')], conflicto: ['b-urg', t('Not applied')] };
  box.className = 'card';
  box.innerHTML = `<h2>🔒 ${t('My requests to the owners')}</h2>
    ${r.mine.map(c => `<div class="creq mine" data-id="${c.id}"><span class="small">⏳ ${esc(c.summary_tr || c.summary)}</span><button class="sm" data-cancel>${t('Cancel')}</button></div>`).join('')}
    ${r.recent.slice(0, 6).map(c => `<div class="creq mine"><span class="small"><span class="badge ${(ST[c.status] || [])[0]}">${(ST[c.status] || [])[1] || c.status}</span> ${esc(c.summary_tr || c.summary)}${c.decision_note ? ` · “${esc(c.decision_note)}”` : ''}</span></div>`).join('')}`;
  $$('[data-cancel]', box).forEach(b => { b.onclick = async () => { await act(() => api('POST', `/api/change-requests/${b.closest('[data-id]').dataset.id}/cancel`), t('Request cancelled')); pmRequestsCard(box); }; });
}
// Dueños: vigilancia de project managers.
async function pmActivityCard(box) {
  const list = await api('GET', '/api/pm-activity');
  if (!list.length) { box.remove(); return; }
  const FL = f => f.kind === 'near_limit' ? t('{n} expenses just under their limit (possible split expense)', { n: f.n }) : f.kind === 'self' ? t('{n} expense(s) in their own name', { n: f.n })
    : f.kind === 'month' ? t('Already used more than 80% of their monthly limit ({m})', { m: fmt(f.v) }) : f.kind === 'rejected' ? t('{n} requests not approved this month', { n: f.n }) : f.kind;
  box.className = 'card' + (list.some(p => p.flags.length) ? ' notices' : '');
  box.innerHTML = `<h2>👷‍♂️ ${t('Project managers (last 30 days)')}</h2>${list.map(p => `<div class="pmrow"><div class="row between"><b>${esc(p.name)}${p.active ? '' : ' (' + t('no access') + ')'}</b>
      <span class="small">${t('Expenses: {n} for {m}', { n: p.expenses_30d.n, m: fmt(p.expenses_30d.total_cents) })} · ${t('Approved {n} docs for {m}', { n: p.docs_approved_30d.n, m: fmt(p.docs_approved_30d.v) })} · ${t('This month: {a} of {b}', { a: fmt(p.month_spent_cents), b: fmt(p.month_cap_cents) })}</span></div>
      <div class="small muted">${t('Jobs')}: ${p.jobs.map(j => esc(j.client_name)).join(', ') || '—'}</div>
      ${p.flags.map(f => `<div class="small neg">🚩 ${FL(f)}</div>`).join('')}</div>`).join('')}`;
}

// app2.js (pantallas de la v2) se carga después de este archivo: arrancar cuando ya estén las dos.
window.addEventListener('DOMContentLoaded', () => boot().catch(e => { $('#app').innerHTML = `<div class="card error pad">${esc(e.message)}</div>`; }));
