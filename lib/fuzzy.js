'use strict';
// v2.38 — Búsqueda que entiende como escribe la gente (la usa el catálogo de materiales).
// Sin acentos, palabra por palabra, singular/plural, faltas chicas ("granito negor") y palabras
// parecidas en español e inglés ("cedro" = "cedar", "gris" = "gray"). Regresa un puntaje: 0 = no tiene que ver.
const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ# ]+/g, ' ').replace(/\s+/g, ' ').trim();
const STOP = new Set('a al con de del el en la las lo los para por que un una y the of and or for with in color colores'.split(' '));
const stem = w => w.length >= 6 ? w.slice(0, 5) : w.length > 3 ? w.replace(/(es|s)$/, '') : w;
const SYN = [
  ['madera', 'wood', 'timber'], ['cedro', 'cedar'], ['pino', 'pine'], ['roble', 'oak'], ['nogal', 'walnut'], ['teca', 'teak'],
  ['piedra', 'stone', 'roca', 'rock'], ['granito', 'granite'], ['cuarzo', 'quartz'], ['marmol', 'marble'], ['ladrillo', 'brick'], ['concreto', 'concrete', 'cemento', 'cement'],
  ['adoquin', 'paver', 'pavers'], ['azulejo', 'tile', 'loseta', 'ceramica', 'porcelanato', 'porcelain'], ['metal', 'metalico', 'metallic'], ['acero', 'steel'], ['aluminio', 'aluminum'],
  ['negro', 'black'], ['blanco', 'white'], ['gris', 'gray', 'grey'], ['cafe', 'marron', 'brown', 'chocolate'], ['beige', 'arena', 'sand', 'tan'], ['crema', 'cream'],
  ['rojo', 'red'], ['azul', 'blue'], ['verde', 'green'], ['dorado', 'gold'], ['plateado', 'silver'], ['natural'], ['oscuro', 'dark'], ['claro', 'light'],
  ['techo', 'roof', 'teja', 'shingle'], ['cielo', 'ceiling', 'plafon'], ['piso', 'floor', 'flooring'], ['cocina', 'kitchen'], ['cubierta', 'countertop', 'encimera'],
  ['chimenea', 'fireplace', 'fogon', 'firepit'], ['luz', 'luces', 'light', 'lights', 'lampara', 'lamp', 'iluminacion'], ['ventilador', 'abanico', 'fan'],
  ['pintura', 'paint'], ['tinte', 'stain', 'mancha'], ['mate', 'matte', 'satin', 'satinado'], ['brillante', 'gloss', 'glossy'], ['poste', 'post'], ['viga', 'beam'],
];
function edit1(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, e = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++e > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
  return e + (a.length - i) + (b.length - j) <= 1;
}
const words = q => norm(q).split(' ').filter(w => w && !STOP.has(w));
function score(ws, text) {
  const toks = norm(text).split(' ').filter(Boolean), st = toks.map(stem), set = new Set(st);
  let total = 0, hit = 0;
  for (const w0 of ws) {
    const w = stem(w0), alts = new Set([w]);
    for (const g of SYN) if (g.some(x => stem(x) === w || (w.length >= 4 && edit1(w, stem(x))))) g.forEach(x => alts.add(stem(x)));
    let best = 0;
    for (const a of alts) {
      if (set.has(a)) best = Math.max(best, a === w ? 3 : 2);
      else if (a.length >= 3 && toks.some(t => t.startsWith(a))) best = Math.max(best, a === w ? 2 : 1.5);
    }
    if (!best && w.length >= 4 && st.some(t => t.length >= 3 && edit1(w, t))) best = 1;
    if (best) hit++;
    total += best;
  }
  if (!hit) return 0;
  return total * (hit === ws.length ? 2 : 0.6) / ws.length;
}
module.exports = { norm, words, score, edit1 };
