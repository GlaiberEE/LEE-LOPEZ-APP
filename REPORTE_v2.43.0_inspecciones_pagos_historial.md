# REPORTE v2.43.0 — Inspecciones con resultado, pagos a subs ligados e historial de tareas

Fecha: 2026-12-11 · Base: v2.42.2 · **Sin migración** (usa `sub_payments`, `audit_log` y `permits.result_at`, que ya existen)

## Decisión
Glaiber pidió no cambiar la forma de la app, para no tener que aprender todo de nuevo, y simplificar. Por eso:
- **Se queda la app como está.** No se tomó el rediseño de pantallas de ChatGPT (inicio nuevo, obra en 5 áreas, botón "+" nuevo). La candidata v2.43.0-LAB de ChatGPT se probó y funciona, pero cambia cómo se ve todo.
- **Solo se cierran huecos de datos**, tomando lo mejor de las tres revisiones (Claude, Grok y ChatGPT). Lo visible son tres cosas pequeñas: la pregunta "¿Pasó o no pasó?", la tarjeta "Pagos sin ligar a un sub" y el botón 🕘.

## Qué cambió
1. **Inspecciones** (`lib/api.js`, `lib/pro.js`, `public/app.js`, `public/app2.js`):
   - "Hecho" en una inspección pregunta "¿Pasó o no pasó?". Si tiene renglón en Permisos, abre el registro de resultado que ya existía. Si no lo tiene, "Pasó" la cierra.
   - El servidor nunca da una inspección por pasada en silencio. Sin resultado, responde 409. Una que no pasó no se puede marcar hecha, y un sub no cierra inspecciones (regla estricta de Grok y ChatGPT).
   - "Hecho" ya no convierte un permiso "rechazado" en "aprobado". Cuando pasa, guarda la fecha del resultado.
   - Permisos marca en rojo las inspecciones viejas que no pasaron y no tienen reinspección, o cuya tarea quedó hecha.
2. **Pagos a subs** (`lib/api.js`, `lib/subpay.js`, `lib/guard.js`, `public/app.js`):
   - Un gasto de categoría Subcontratistas pide el sub. Uno con sub cuenta en ese momento como pagado: antes contaba hasta reiniciar el servidor, y sin sub nunca contaba ($0 pagado).
   - Un pago a sub escrito en Gastos lo aprueban los dos dueños, igual que en la pestaña Subs. Esa puerta se saltaba la regla.
   - En la pestaña Subs sale la tarjeta "Pagos sin ligar a un sub" con el botón "Ligar". Ligar usa la ruta normal de pago (dos dueños), no crea otro gasto y queda en la bitácora.
   - Al crear un gasto ya no se ofrece la categoría Subcontratistas. Los viejos se siguen editando igual.
3. **Historial de tareas** (nuevo `lib/tasklog.js`, `lib/api.js`, `lib/plan.js`, `lib/templates.js`, `public/app.js`):
   - Se guarda quién y cuándo: crear, renombrar, reasignar, cambiar fecha, trade o notas, mover ↑↓ y borrar. También los cambios de muchas tareas a la vez: plan, plantilla, SCHEDULE y limpieza de repetidas.
   - El botón 🕘 en cada tarea los muestra, con hora local. Ruta `GET /api/tasks/:id/history`, solo dueño y PM.
4. **Lo acordado con un sub** (`lib/subdocs.js`, hallazgo de Grok): cuando aceptar un estimado o invoice sube lo acordado, ahora también queda en el historial general de cambios.
   - **No** se agregó la aprobación de los dos dueños a esa aceptación, porque cambiaría cómo trabajan hoy con los documentos de subs. Queda como decisión de Rob y Jack.
5. **Agente (Grok):** su manual dice que una inspección se cierra mandando `inspection_result: "paso"` y que un pago a sub siempre lleva el sub.

## Pruebas
- **Nueva:** `test/v243-inspections-subpay-tasklog.test.js` (6): inspección, pagos con uno y con dos dueños, ligar pagos viejos y aprobarlos, e historial con quién y cuándo.
- **Pruebas viejas cambiadas (se dice cuáles y por qué):**
  - `test/phase3.test.js` ("pasa una inspección"): antes cerraba la inspección con un "Hecho" sin resultado. Ahora revisa que eso se rechace y manda `inspection_result: 'paso'`. Lo que revisa (avisos al cliente y al sub que sigue) no cambió.
  - `test/v2.test.js` (reporte del PM): tenía la fecha fija 30 de nov 2026 y fallaba desde diciembre. Ahora usa una fecha relativa a hoy (el mismo arreglo que hizo ChatGPT).
- **Total:** 307 pasan, 0 fallan.
- **Navegador** (datos demo, en otra carpeta): "Hecho" en "Inspección de zapata" preguntó, "Pasó" la cerró, y la tarjeta de pagos sueltos y el 🕘 se ven. Sin errores.

## Importante antes de subir
- La app en vivo reporta **v2.39.3**. Esta versión trae todo lo de v2.39.4 a v2.43.0 (rough-in, tareas repetidas, reinspecciones, fecha de "hecha", app en inglés, borrar usuarios).
- Falta unir la versión del descuento (v2.36.0) y renumerar su migración a la 049.
