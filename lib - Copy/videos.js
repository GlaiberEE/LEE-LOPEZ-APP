'use strict';
// Quién puede ver cada video de Ayuda. Es la regla del servidor: aunque alguien copie el enlace,
// un cliente nunca recibe los videos de dueños, PMs o subs (hablan de dinero y del trabajo interno).
// "instalar" es abierto: se manda por WhatsApp a gente que todavía no entra a la app.
// Debe ser igual a la lista VIDEOS de public/help.js (una prueba lo revisa).
const OFFICE = ['owner', 'admin', 'accountant'];
const ACCESS = {
  instalar: null,
  duenos: [...OFFICE],
  pm: [...OFFICE, 'pm'],
  subs: [...OFFICE, 'worker'],
  clientes: [...OFFICE, 'sales', 'client'],
};
const RE = /^\/tutoriales\/(es|en)\/([a-z]+)\.(mp4|jpg|voz\.json)$/;
// null = se puede; 401/403/404 = no.
function check(p, user) {
  const m = RE.exec(p); if (!m) return { ok: true, gated: false };
  const id = m[2];
  if (!(id in ACCESS)) return { ok: false, status: 404 };
  const roles = ACCESS[id];
  if (!roles) return { ok: true, gated: false };
  if (!user) return { ok: false, status: 401 };
  if (user.is_agent || !roles.includes(user.role)) return { ok: false, status: 403 };
  return { ok: true, gated: true };
}
module.exports = { ACCESS, check };
