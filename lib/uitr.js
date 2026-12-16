'use strict';
// v2.42 — The app is written in English. Spanish for the screens comes from public/i18n.js (ES_DICT).
// A screen text that has no Spanish yet (something new) is translated here ONCE with the AI key
// (ANTHROPIC_API_KEY, or XAI_API_KEY) and saved in the `translations` table, so it is never paid for twice.
// Rules:
//  - Only signed-in people can ask.
//  - Only texts that really are in the app's code are translated (nobody can use this to translate anything else).
//  - Without an AI key nothing breaks: the English shows.
const fs = require('node:fs');
const path = require('node:path');
const T = require('./translate');

const FILES = ['public/app.js', 'public/app2.js', 'public/help.js'];
let ALLOWED = null;
function allowed() {
  if (ALLOWED) return ALLOWED;
  ALLOWED = new Set();
  const re = /\b(?:t\(|tl\([A-Za-z_.$]+(?:\.[A-Za-z_]+)?,\s*)'((?:[^'\\\n]|\\.)*)'/g;
  for (const f of FILES) {
    let src = ''; try { src = fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); } catch { continue; }
    for (const m of src.matchAll(re)) {
      let s; try { s = JSON.parse('"' + m[1].replace(/\\'/g, "'").replace(/"/g, '\\"') + '"'); } catch { continue; }
      ALLOWED.add(s.replace(/#[a-z0-9-]+$/, ''));
    }
  }
  return ALLOWED;
}

const PROMPT = `You translate the screens of a construction management app (outdoor living company in Texas: patio covers, outdoor kitchens, pavers, pools) from English to Spanish for Mexican/Texan crews and office staff.
Use short, plain, friendly Spanish ("usted"). Keep construction words people use on the job (sub, trade, rough-in, change order, invoice, stain, footing).
Keep EXACTLY: {placeholders} like {n} or {x}, HTML tags, emojis, numbers, money, and the names "Elevated Exteriors" and "JKL Homes".
Return ONLY a JSON object mapping each English text to its Spanish translation.
Texts:
`;

function routes(db, add, H) {
  const { fail } = H;
  add('POST', '/api/ui-translate', async ({ user, body }) => {
    if (!user) fail(401, 'Please sign in');
    const ok = allowed();
    const list = [...new Set((Array.isArray(body.texts) ? body.texts : []).map(x => String(x || '').slice(0, 600)))].filter(x => ok.has(x)).slice(0, 40);
    if (!list.length) return { es: {} };
    T.ready(db);
    const get = db.prepare("SELECT out FROM translations WHERE h=? AND lang='es-ui'");
    const out = {}, todo = [];
    for (const s of list) { const r = get.get(T.hash('ui:' + s)); if (r) out[s] = r.out; else todo.push(s); }
    if (todo.length && T.enabled()) {
      try {
        const txt = await T.ask(PROMPT + JSON.stringify(todo));
        const m = String(txt || '').match(/\{[\s\S]*\}/);
        const j = m ? JSON.parse(m[0]) : {};
        const ins = db.prepare("INSERT OR REPLACE INTO translations(h,lang,src,out) VALUES(?, 'es-ui', 'en', ?)");
        for (const s of todo) {
          const es = typeof j[s] === 'string' ? j[s].trim().slice(0, 1200) : '';
          // the {placeholders} must survive the translation, or the text is not saved
          const ph = x => (x.match(/\{\w+\}/g) || []).sort().join();
          if (es && ph(es) === ph(s)) { ins.run(T.hash('ui:' + s), es); out[s] = es; }
        }
      } catch (e) { console.error('[ui-translate]', e.message); }
    }
    return { es: out };
  });
}

module.exports = { routes, allowed };
