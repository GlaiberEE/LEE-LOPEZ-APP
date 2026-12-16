# REPORTE v2.40.1 — Formulario de nuevo usuario según el rol

Fecha: 2026-12-09 · Base: v2.40.0

## Qué cambió
Equipo → "+ Usuario" ahora enseña solo los campos de cada rol:

| Rol | Campos extra |
|---|---|
| Trabajador / Sub | Oficio / empresa, Trades que hace, Cómo se le paga, Pago por hora (solo si es "Por hora") |
| Project manager | Límite por gasto, Límite al mes, Prender Ventas |
| Dueño | Prender Ventas |
| Cliente, Vendedor, Administración, Contadora | Ninguno (nombre, usuario, teléfono, idioma) |

- Debajo del rol hay una línea que explica qué ve esa persona.
- Al escoger Cliente, el idioma se pone en English solo (si no se tocó a mano). Es lo mismo que ya hacía el servidor.
- Lo que se marcó antes de cambiar el rol no se manda al servidor.
- Se quitaron los prefijos "Si es trabajador:" / "Si es project manager:" de las etiquetas.

## Archivos
- `public/app.js` — `newUserDialog` (mostrar/esconder por rol con `onOpen`, limpiar lo que se manda).
- `public/i18n.js` — 7 textos nuevos en inglés.
- `public/help.js` — Primeros pasos (es/en).
- `lib/releases.js`, `LEEME.md`, `package.json` (2.40.1).

## Lo que NO cambió
- El servidor (`POST /api/users`) quedó igual: no se quitó ni se aflojó ninguna validación ni permiso. Sigue aceptando oficio/trades de cualquier rol si alguien los manda por fuera de la pantalla (hay pruebas que crean subs con oficio vía API). Si quiere que el servidor también los rechace para roles que no son trabajador, se puede hacer aparte.
- El formulario de "Editar usuario" ya condicionaba los trades al rol; no se tocó.

## Pruebas
- `node --test test/*.test.js`: 282 pasan, 1 falla (la conocida "reporte diario del PM", fecha fija 2026-11-30).
- Navegador (datos demo, respaldados y restaurados): se revisaron los 7 roles; se creó un Cliente después de haber marcado trades y oficio como Trabajador → lo que se mandó fue solo `role, lang=en, name, username, phone, tools=[]`. Sin errores en la consola.
