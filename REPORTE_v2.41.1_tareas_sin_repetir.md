# REPORTE v2.41.1 — Tareas que se duplicaban

Fecha: 2026-12-09 · Base: v2.41.0 · Sin migración

## Causas encontradas
1. **Plan de trabajo (AI o plantilla):** cuando la obra ya tenía tareas, el editor venía en "Agregar a las tareas actuales". Si se armaba un plan encima de la plantilla, o se volvía a armar, se ponía otra lista completa.
2. **Doble toque:** el botón "Guardar en el calendario" no se desactivaba. Con un celular lento, dos toques guardaban el plan dos veces. Lo mismo pasaba en "Poner en el schedule" de las inspecciones.
3. **Poner la plantilla otra vez** (`apply-template` en modo agregar) no revisaba lo que ya había.
4. **Inspecciones:** guardar dos veces las del mismo permiso creaba la tarea otra vez, porque la que ya estaba ligada al permiso no se reusaba.
(El importador del SCHEDULE ya brincaba las repetidas desde antes.)

## Arreglos
- Servidor (`lib/plan.js`, `lib/templates.js` `insertTasks`, `lib/inspections.js`):
  - No se crea una tarea si ya hay otra en la obra con el mismo nombre (sin acentos, mayúsculas ni espacios de más).
  - La respuesta dice cuántas brincó (`skipped`).
  - Solo se compara contra lo que ya estaba en la obra: si una plantilla trae dos tareas con el mismo nombre a propósito, las dos se ponen.
- Pantalla (`public/app2.js`):
  - El editor del plan viene en "Reemplazar las pendientes (no duplica)" si hay tareas pendientes.
  - Los botones se desactivan mientras guardan.
  - En la obra sale "🧹 Quitar N tareas repetidas". La limpieza marca solo las repetidas, las pone arriba y deja la que tiene historia (o la primera).
  - "Reemplazar" sigue sin borrar tareas con fotos, avisos, avance o cobro (regla de antes).

## Pendiente (no se hizo, va en la lista de UX)
- El orden de las tareas (↑↓) y quién creó cada tarea no quedan en el historial. La tabla `tasks` no tiene `created_by`. Hacerlo pide una migración aditiva y la dejo para cuando se apruebe.

## Pruebas
- `test/v2411-tasks-nodup.test.js` (6): plantilla dos veces, doble toque en paralelo, reemplazar con tarea hecha, limpieza de repetidas, inspecciones dos veces.
- Total: 293 pasan, 1 falla (la conocida del reporte del PM, que tiene fecha fija).
- Navegador (datos demo respaldados y restaurados): con 3 tareas repetidas en una obra salió el botón, la limpieza marcó solo esas 3 y la obra quedó como estaba. El plan venía en Reemplazar. Sin errores.
