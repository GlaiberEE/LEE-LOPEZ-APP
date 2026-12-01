'use strict';
// v2.38 — la búsqueda de la Ayuda encuentra aunque no se escriba exacto.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'help.js'), 'utf8');
const code = src.slice(src.indexOf('const hNorm ='), src.indexOf('async function viewHelp('));
const { hNorm, hWords, hScore } = new Function(code + '\nreturn { hNorm, hWords, hScore };')();
const q = (query, text, title = '') => { const w = hWords(query); return hScore(w, hNorm(text), hNorm(title)); };

test('sin acentos, palabra por palabra y en cualquier orden', () => {
  assert.ok(q('contrasena', 'Cambie su contraseña en Mi cuenta') > 0);
  assert.ok(q('pago sub', 'Registrar pago a un sub con Zelle') > 0);
  assert.ok(q('sub pago', 'Registrar pago a un sub con Zelle') > 0);
});
test('faltas de ortografía chicas y plural/singular', () => {
  assert.ok(q('recivos', 'Escanear el recibo de la tienda') > 0);
  assert.ok(q('tickets', 'Toque Escanear para leer el ticket') > 0);
  assert.ok(q('cambiar idioma', 'Cambie el idioma con el botón ES | EN') > 0);
});
test('palabras parecidas y en inglés (recibo = receipt = ticket; password = contraseña)', () => {
  assert.ok(q('receipt', 'Escanear el ticket de Home Depot') > 0);
  assert.ok(q('password', 'Olvidé mi contraseña') > 0);
  assert.ok(q('calendar', 'Calendario por semana o mes') > 0);
});
test('lo que no tiene que ver no sale, y lo que trae todas las palabras gana', () => {
  assert.equal(q('garantia', 'Registrar pago a un sub'), 0);
  assert.ok(q('pago sub', 'Pago a un sub') > q('pago sub', 'Pago del cliente'));
  assert.deepEqual(hWords('¿Cómo hago para pagar a un sub?'), ['pagar', 'sub']);
});
