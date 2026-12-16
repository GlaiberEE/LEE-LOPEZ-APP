'use strict';
// v2.42: the app is written in English. Every screen text must have its Spanish (ES_DICT),
// with the same {placeholders}. (Before v2.42 it was the other way around: Spanish original, English translation.)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { translateError, MESSAGES, LABELS } = require('../lib/i18n');
const C = require('../lib/catalog');

const root = path.join(__dirname, '..');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, 'public/i18n.js'), 'utf8'), sandbox);
const ES = sandbox.window.ES_DICT;

test('cada texto de la interfaz tiene español (el original es inglés)', () => {
  const js = ['public/app.js', 'public/app2.js', 'public/help.js'].map(f => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
  const keys = [...new Set([...js.matchAll(/\b(?:t\(|tl\([A-Za-z_.$]+(?:\.[A-Za-z_]+)?,\s*)'((?:[^'\\\n]|\\.)*)'/g)].map(m => vm.runInNewContext("'" + m[1] + "'")))];
  assert.ok(keys.length > 2500);
  const missing = keys.filter(k => !(k in ES) && k !== 'English text'); // 'English text' is in a comment
  assert.deepEqual(missing, [], 'Faltan traducciones al español');
  for (const k of keys.filter(x => x in ES)) {
    const ph = s => (s.match(/\{\w+\}/g) || []).sort().join();
    assert.equal(ph(ES[k]), ph(k), `Los {marcadores} no coinciden en: ${k}`);
  }
});

test('cada mensaje de error del servidor tiene español (el original es inglés)', () => {
  const lib = fs.readdirSync(path.join(root, 'lib')).filter(f => f.endsWith('.js') && f !== 'i18n.js').map(f => 'lib/' + f);
  const src = ['server.js', ...lib].map(f => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
  const plain = [...src.matchAll(/(?:fail\(\d+, |HttpError\(\d+, |error: )'((?:[^'\\\n]|\\.)+)'/g)].map(m => vm.runInNewContext("'" + m[1] + "'"));
  assert.ok(plain.length > 500);
  const noEs = [...new Set(plain)].filter(m => translateError(m, 'es') === m && !['Use POST', 'date', 'price'].includes(m)); // date/price: import row errors, translated on screen
  assert.deepEqual(noEs, [], 'Mensajes sin español');
  const spanish = [...new Set(plain)].filter(m => /[áéíóúñ¿¡]/.test(m));
  assert.deepEqual(spanish, [], 'Mensajes que siguen escritos en español');
  assert.equal(translateError('Missing: client name', 'es'), 'Falta: nombre del cliente');
  assert.equal(translateError('Missing: client name', 'en'), 'Missing: client name');
  assert.equal(translateError('Falta: nombre del cliente', 'en'), 'Missing: client name', 'lo viejo en español también se entiende');
});

test('catálogo y plantillas en los dos idiomas', () => {
  for (const list of [C.CATEGORIES, C.JOB_STATUS, C.PROJECT_TYPES]) for (const x of list) assert.ok(x.es && x.en, x.key);
  for (const p of C.PROJECT_TYPES) for (const t of p.tasks) assert.ok(t[0] && t[1] && (t[4] || t[2] === '' || require('../lib/trades').tradeOk(t[2])), p.key);
});
