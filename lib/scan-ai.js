'use strict';
// Lee un ticket o documento de gasto con IA. Necesita internet y una de estas variables:
//   ANTHROPIC_API_KEY (Claude: fotos y PDF)   o   XAI_API_KEY (Grok: fotos; los PDF quedan para llenar a mano).
// Sin clave, la app sigue funcionando: guarda la foto y usted llena los datos con un toque.
const C = require('./catalog');

const MODEL = process.env.SCAN_MODEL || 'claude-haiku-5-5';
const API_VERSION = process.env.ANTHROPIC_VERSION || '2023-06-01';

const PROMPT = `You are reading a purchase receipt, ticket, invoice or delivery ticket for a construction company (outdoor living: patio covers, outdoor kitchens, fireplaces).
Return ONLY a JSON object, no other text, with these keys:
{
 "vendor": store or company name (string, "" if unknown),
 "date": purchase date as "YYYY-MM-DD" ("" if unknown),
 "ticket": the receipt / ticket / invoice / transaction number printed on it, exactly as printed ("" if none),
 "subtotal": subtotal before tax in dollars as a number (null if unknown),
 "total": final total paid in dollars as a number (null if unknown),
 "tax": tax in dollars as a number (null if unknown),
 "items": up to 8 short item descriptions (array of strings),
 "lines": EVERY item line printed on the document, in order, up to 60 (array of objects: {"desc": item description as printed, short; "sku": item/SKU number if printed or ""; "qty": quantity as a number (1 if not printed); "unit_price": price per unit in dollars as a number or null; "amount": line total in dollars as a number or null}). Do not include subtotal, tax, total, payment or change lines. Discounts go as their own line with a negative amount.
 "category": one of ${C.CATEGORIES.map(c => `"${c.key}"`).join(', ')} (material = building materials/hardware; renta_equipo = equipment rental; basura = dumpster/hauling; permisos = city permits/fees; otro = anything else),
 "job_hint": any job name, PO number, project name, customer name or delivery/job-site address printed on the document, copied exactly ("" if none),
 "doc_type": "receipt" | "invoice" | "delivery" | "other",
 "text": the main readable text of the document, up to 600 characters
}`;

const XAI_MODEL = process.env.XAI_SCAN_MODEL || 'grok-4.3';
function provider() { return process.env.ANTHROPIC_API_KEY ? 'claude' : process.env.XAI_API_KEY ? 'grok' : ''; }
function enabled() { return !!provider(); }

// Grok (xAI): API compatible con OpenAI, la imagen va como data URL.
async function extractGrok({ buf, mime }) {
  if (mime === 'application/pdf') throw new Error('Grok no lee PDF: tome una foto del documento o llene los datos');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90000);
  try {
    const res = await fetch('https://api.x.ai/v1/chat/completions', {
      method: 'POST', signal: ctrl.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.XAI_API_KEY}` },
      body: JSON.stringify({ model: XAI_MODEL, max_tokens: 4000, temperature: 0, messages: [{ role: 'user', content: [
        { type: 'image_url', image_url: { url: `data:${mime};base64,${buf.toString('base64')}`, detail: 'high' } }, { type: 'text', text: PROMPT }] }] }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((body.error && (body.error.message || body.error)) || `HTTP ${res.status}`);
    const txt = ((body.choices || [])[0] || {}).message ? body.choices[0].message.content : '';
    return parseResult(Array.isArray(txt) ? txt.map(c => c.text || '').join('') : txt);
  } finally { clearTimeout(timer); }
}

async function extract({ buf, mime }) {
  if (!enabled()) return null;
  if (provider() === 'grok') return extractGrok({ buf, mime });
  const data = buf.toString('base64');
  const block = mime === 'application/pdf'
    ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }
    : { type: 'image', source: { type: 'base64', media_type: mime, data } };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), mime === 'application/pdf' ? 120000 : 60000); // v2.39.5: un PDF de varias hojas tarda más
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: ctrl.signal,
      headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': API_VERSION },
      body: JSON.stringify({ model: MODEL, max_tokens: mime === 'application/pdf' ? 8000 : 4000, messages: [{ role: 'user', content: [block, { type: 'text', text: PROMPT }] }] }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((body.error && body.error.message) || `HTTP ${res.status}`);
    const txt = (body.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
    return parseResult(txt);
  } finally { clearTimeout(timer); }
}

// Renglones del ticket (desglose): descripción, SKU, cantidad, precio y total de cada artículo.
function cleanLines(raw) {
  if (!Array.isArray(raw)) return [];
  const money = v => { if (v === null || v === undefined || v === '') return null; const n = Number(String(v).replace(/[$,\s]/g, '')); return Number.isFinite(n) && Math.abs(n) < 1e6 ? Math.round(n * 100) : null; };
  return raw.slice(0, 60).map(l => {
    if (!l || typeof l !== 'object') return null;
    const desc = String(l.desc || l.description || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!desc) return null;
    let qty = Number(String(l.qty ?? 1).replace(/[,\s]/g, '')); if (!Number.isFinite(qty) || qty <= 0 || qty > 1e5) qty = 1;
    qty = Math.round(qty * 1000) / 1000;
    const unit = money(l.unit_price), amt = money(l.amount);
    return { desc, sku: String(l.sku || '').trim().slice(0, 40), qty, unit_cents: unit, amount_cents: amt !== null ? amt : unit !== null ? Math.round(unit * qty) : null };
  }).filter(Boolean);
}

// Convierte la respuesta en datos limpios (nunca confía ciegamente en lo que regresa).
function parseResult(txt) {
  const m = /\{[\s\S]*\}/.exec(String(txt || ''));
  if (!m) throw new Error('No se pudo leer el ticket');
  let j; try { j = JSON.parse(m[0]); } catch { throw new Error('No se pudo leer el ticket'); }
  const num = v => { const n = Number(String(v ?? '').replace(/[$,\s]/g, '')); return Number.isFinite(n) && n > 0 && n < 1e7 ? Math.round(n * 100) : null; };
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(j.date || '')) ? j.date : '';
  return {
    vendor: String(j.vendor || '').slice(0, 120),
    date,
    ticket: String(j.ticket || '').replace(/\s+/g, ' ').trim().slice(0, 40),
    subtotal_cents: num(j.subtotal),
    total_cents: num(j.total),
    tax_cents: num(j.tax),
    items: Array.isArray(j.items) ? j.items.map(x => String(x).slice(0, 120)).slice(0, 8) : [],
    lines: cleanLines(j.lines),
    category: C.CATEGORIES.some(c => c.key === j.category) && j.category !== 'subcontratistas' ? j.category : 'material',
    job_hint: String(j.job_hint || '').slice(0, 300),
    doc_type: ['receipt', 'invoice', 'delivery', 'other'].includes(j.doc_type) ? j.doc_type : 'receipt',
    text: String(j.text || '').slice(0, 1500),
  };
}

module.exports = { extract, enabled, provider, parseResult, cleanLines, MODEL, XAI_MODEL };
