# REPORTE v2.42.1 — Reinspección que pasó y seguía en pendientes

Fecha: 2026-12-10 · Base: v2.42.0 · Sin migración

## Lo que reportó Glaiber
"Rough plumbing" no pasó el 4 de dic (la tubería de gas va con funda) y la reinspección pasó el 7 de dic. Aun así:
1. Seguía saliendo en pendientes.
2. La inspección que no pasó seguía en la lista, como otro renglón.
3. El nombre salía en español y repetido: "Reinspección: Inspection: Rough plumbing".

## Causas
1. Cuando una inspección no pasa, la app crea la tarea "Corregir para reinspección: …". Al pasar la reinspección, se marcaba como hecha la tarea de la inspección, pero no la de corregir. Esa tarea quedaba atrasada en "Mis pendientes".
2. La lista enseñaba todos los intentos.
3. El nombre se armaba con "Reinspección: " más el nombre completo, que ya traía "Inspection: ".

## Arreglos (`lib/inspections.js`, `public/app.js`, `public/app.css`)
- **Al pasar una reinspección**, las tareas de corregir de esa inspección y de sus intentos anteriores quedan hechas.
- **Nombres en inglés:** "Reinspection: Rough plumbing", "Fix before reinspection: …", la nota "Failed on …" y los resúmenes del historial.
- **La lista** ya no enseña el intento que falló cuando hay uno más nuevo. El nuevo sigue diciendo "intento 2 · el anterior falló: …". En la base no se borra nada.
- **Al arrancar la app**, se arregla lo que ya pasó antes de esta versión:
  - las tareas de corregir de reinspecciones que ya pasaron quedan hechas;
  - los nombres "Reinspección: …" y "Corregir para reinspección: …" se cambian a inglés.
  - Solo se cambian el estado y el nombre de esas tareas; no se borra nada.
- **En el teléfono**, los botones de cada permiso van debajo del nombre. Antes "Permiso de construcción" se apretaba a una palabra por renglón.

## Pruebas
- `test/phase5.test.js`: la prueba esperaba "Corregir para reinspección" y ahora espera "Fix before reinspection", porque desde la v2.42 la app está escrita en inglés. Se agregaron revisiones de que la tarea de corregir queda hecha y de que el nombre no se repite.
- Nuevo `test/v2421-inspection-repair.test.js`: el arreglo de datos viejos al arrancar.
- Total: 297 pasan y 1 falla (la conocida del reporte del PM, que tiene fecha fija).
- Navegador (datos demo respaldados y restaurados): se armó el mismo caso de la captura. Al pasar la reinspección, la tarea de corregir quedó hecha y la lista enseña solo "Reinspection: Rough plumbing", aprobada. Sin errores.
