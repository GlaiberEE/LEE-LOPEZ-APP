# REPORTE v2.42.2 — Plan AI en inglés, tareas hechas con fecha y en orden, rough-in que regresaba

Fecha: 2026-12-10 · Base: v2.42.1 · Sin migración

## 1. El plan de trabajo de la AI salía en español
- `lib/plan.js`: a la AI ahora se le pide escribir las tareas, materiales, notas y avisos en inglés. Quien tiene la app en español las ve traducidas (desde la v2.42, las tareas que escribe la gente se traducen para quien lee).
- La plantilla base guarda sus tareas como siempre. Probé cambiarla a inglés y rompía la lógica que reconoce las tareas por nombre (inspecciones, rough-in, trades), así que se quedó igual. En pantalla esas tareas ya salen en el idioma de cada quien.
- **Anti-repetidas:** una tarea de plantilla en español y su nombre en inglés ("Demolición" = "Demolition") cuentan como la misma. Aplica al poner el plan, poner la plantilla y en la limpieza de repetidas.

## 2. Marcar una tarea como hecha
- **Lo que encontré:**
  - El servidor no movía ni duplicaba la tarea al marcarla. Lo revisé marcando 3 tareas en los datos demo y el orden quedó igual.
  - La repetición que se veía es la que corrigió la v2.41.1: un plan puesto encima de otro. El botón "🧹 Quitar N tareas repetidas" limpia las que ya están.
  - El desorden venía de que la lista iba por el orden del plan, no por fechas.
  - Además había un error real: la fecha "hecha hoy" usaba la hora UTC. Después de las 6 pm de Texas guardaba la fecha de mañana.
- **Arreglos:**
  - Al marcar hecha (dueño, PM o sub) sale "¿Cuándo se terminó?", con hoy por defecto. No se puede poner un día futuro, y el servidor también lo revisa.
  - La fecha de "hecha" usa el día de Texas.
  - **Orden:** primero lo hecho, por el día en que se terminó; luego lo que falta, en el orden del plan. Aplica a la vista del dueño/PM, del sub y del cliente.
  - Las flechas ↑↓ ya no salen en las tareas hechas, porque esas van por fecha.

## 3. Rough-in: al quitar el último punto regresaban todos
- **Lo que encontré:**
  - Con el código actual no pasa. Lo probé de las dos formas: por la API, y en la pantalla marcando N/A y luego quitando todos con la ✕. La lista quedó vacía.
  - Lo más probable es que la app en Render todavía tenga una versión anterior a la v2.39.4.
- **Lo hice más seguro de todos modos:**
  - La app llena la lista sola **una sola vez por obra**: al llenarla deja una marca en el historial.
  - Si en esa obra hubo cualquier movimiento de rough-in (creado, confirmado, N/A o quitado), no se vuelve a llenar sola.
- Los resúmenes del historial de rough-in quedaron en inglés.

## Pruebas
- Nuevo `test/v2422-tasks-done.test.js` (3): fecha de terminada y no futura, orden por fecha sin repetir, y rough-in que no regresa (aunque se borre el historial de "quitado").
- `test/inspections.test.js`: buscaba la primera tarea con `tasks[0]`; ahora busca la primera que falta, porque las hechas van primero. Lo que revisa no cambió.
- Total: 300 pasan y 1 falla (la conocida del reporte del PM, que tiene fecha fija).
- Navegador (datos demo respaldados y restaurados):
  - Marqué una tarea como hecha el 5 de dic: preguntó la fecha y la tarea quedó después de las de noviembre y antes de lo que falta, sin repetirse.
  - Rough-in: N/A y luego quitar todos dejó la lista vacía, también después de recargar.
  - Sin errores.
