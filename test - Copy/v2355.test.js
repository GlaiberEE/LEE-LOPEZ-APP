'use strict';
// v2.35.5 — video para clientes y guion hablado de cada video.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const T = path.join(__dirname, '..', 'public', 'tutoriales');

test('cada video tiene mp4, portada y guion hablado en los dos idiomas', () => {
  for (const lg of ['es', 'en']) for (const v of ['instalar', 'duenos', 'pm', 'subs', 'clientes']) {
    for (const ext of ['mp4', 'jpg']) assert.ok(fs.existsSync(path.join(T, lg, `${v}.${ext}`)), `${lg}/${v}.${ext}`);
    const cues = JSON.parse(fs.readFileSync(path.join(T, lg, `${v}.voz.json`), 'utf8'));
    assert.ok(cues.length > 3, `${lg}/${v} tiene escenas`);
    for (let i = 1; i < cues.length; i++) assert.ok(cues[i].t > cues[i - 1].t, 'tiempos en orden');
    assert.ok(cues.every(c => typeof c.s === 'string' && c.s.length > 5));
  }
});

test('el guion del cliente no habla de costos ni ganancias de la empresa', () => {
  for (const lg of ['es', 'en']) {
    const txt = JSON.parse(fs.readFileSync(path.join(T, lg, 'clientes.voz.json'), 'utf8')).map(c => c.s).join(' ').toLowerCase();
    assert.ok(!/costo|ganancia|margen|\bcost\b|profit|margin/.test(txt), lg);
  }
});

test('el video de clientes aparece para el cliente en Ayuda', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'help.js'), 'utf8');
  assert.match(src, /id: 'clientes'[^\n]*roles: \[[^\]]*'client'/);
});
