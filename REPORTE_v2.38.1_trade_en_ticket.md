# Reporte v2.38.1 — escoger el trade cuando todo el ticket va a uno solo

**Lo que pidió:** cuando se registra un ticket y todo va a un solo trade, no había dónde escoger ese trade. Solo se podía al dividir el ticket, línea por línea.

**Qué pasaba:** en la ventana "Tickets escaneados", la tarjeta de cada ticket tenía Obra, Monto, Fecha, Dónde y Categoría, pero no la partida (trade). La partida solo aparecía en "Con número / dividir" y en "📋 Dividir por artículo".

**Qué cambié (solo pantalla, `public/app.js`):**
- La tarjeta tiene ahora **"Partida / trade"** debajo de la obra. La ven solo dueños y PMs, igual que en las otras pantallas de tickets, porque los subs no ven partidas.
- Se llena con las partidas de la obra escogida (sin las canceladas). Si cambia la obra, la lista cambia. Si no escoge nada, la app la sigue sugiriendo como antes.
- Al tocar "✓ Guardar gasto", se manda `line_id` al mismo endpoint de siempre (`POST /api/scans/:id/file`). El servidor ya lo aceptaba y solo lo usa si la partida es de esa misma obra.

**Sin cambios** en el servidor, la base de datos, los permisos, las aprobaciones ni el dinero.

**Ayuda y notas:**
- La Ayuda de Gastos tiene una línea nueva, en español e inglés.
- Hay una entrada nueva en Novedades (2.38.1), y LEEME y package.json están actualizados.

**Pruebas:**
- Prueba nueva en `test/v238-items.test.js`, con datos inventados: la partida escogida se guarda en el gasto, y la partida de otra obra no se usa.
- En el navegador: la lista muestra las partidas de la obra, se manda `line_id: 5` al guardar, y se vacía al cambiar a una obra sin partidas.
- Resultado: 265 de 266 pasan. Falla solo la misma prueba vieja que tiene la fecha 2026-11-30 escrita fija.

**Lo que vi y no cambié:**
- El servidor deja que un sub mande `line_id` aunque la pantalla no se lo muestre. Solo lo usa si la partida es de la misma obra, así que no se mezclan obras. Ya era así antes, y también en la ventana completa del ticket. Si quieren, en otra versión se puede limitar a dueños y PMs.
