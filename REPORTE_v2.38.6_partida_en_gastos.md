# Reporte v2.38.6: la partida en cada gasto

**El problema:** el usuario abrió "Edit expense" de un ticket ya guardado (ABC Supply, $116.91) y no había dónde ver ni escoger su trade.

**Qué cambié (solo pantalla: `public/app.js` y `public/app.css`)**
- `expenseFields`: campo nuevo **Partida / trade** (sin partida, o el código y trade de la partida).
  - Solo aparece si la obra tiene partidas y quien edita es dueño o PM.
  - No aparece en pagos a subs, porque esos siguen la partida del sub.
- **Editar gasto:** si se cambia la partida, se manda `PUT /api/expenses/:id/line` y luego el `PUT /api/expenses/:id` de siempre, con sus mismas validaciones y aprobaciones.
- **Nuevo gasto:** después de crearlo se le pone la partida, si se escogió una.
- **Lista de gastos:** cada gasto muestra "🔧 CT-01 · COUNTER TOP" o "Sin partida". Se llena cuando llegan las partidas.
- **iPhone:** la fecha de los formularios se salía por la derecha. Ahora usa el ancho del formulario (solo los campos directos de los formularios, no los selectores de hora de la computadora).

**Sin cambios:** servidor, base de datos, permisos y aprobaciones. El endpoint de la partida ya existía y valida que sea de la misma obra.

**Probado en el navegador**, con una copia de la demo:
- La lista muestra la partida de cada gasto.
- En "Editar gasto" de "Block y mortero" escogí OK-01 y guardé. La lista mostró "🔧 OK-01 · OUTDOOR KITCHEN".
- Después dejé la demo como estaba.
- El arreglo de la fecha no se puede probar aquí en un iPhone de verdad. En Chrome se ve bien; hay que revisarlo en el teléfono.

**Pruebas:** pasan 266 de 267. Falla solo la misma prueba vieja que tiene escrita la fecha fija 2026-11-30.
