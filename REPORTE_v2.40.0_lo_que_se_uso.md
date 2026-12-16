# Reporte v2.40.0: "Lo que se usó" en cada obra

**Lo que pidió (por voz):** que cada obra tenga un formulario con todo lo que se usó, para saber qué material, marca, color y modelo se puso cuando el cliente pregunte o cuando haya que regresar.

**Decisión que tomé (no hubo respuesta a la pregunta):** el cliente ve en su app los renglones marcados 👁 y puede bajar el PDF cuando quiera. Ustedes deciden renglón por renglón qué ve.

## Base de datos
- **Migración 048** (`lib/migrations/048_job_used.js`):
  - **Aditiva:** solo crea la tabla `job_used` y sus índices. No toca ningún renglón que ya existe.
  - **Reversible:** `down()` quita la tabla, pero se niega si ya tiene renglones, para no borrar nada.
  - El esquema pasa a '48'. Por eso cambié la prueba `test/schedule.test.js`, que revisa el número de esquema, de '47' a '48'.
- **Al juntar con la rama de descuentos (2.36.0):** esa migración tiene que pasar a **049**.

## Servidor (`lib/used.js`, conectado en `lib/api.js`)
**Rutas:**
- `GET /api/jobs/:id/used` → los renglones que ve cada quien, más las sugerencias de los tickets (solo para quien edita).
- `POST /api/jobs/:id/used`, `PUT /api/used/:id`, `DELETE /api/used/:id`, con foto o PDF de la etiqueta (hasta 15 MB).
- `GET /api/used/:id/photo`.
- `GET /api/jobs/:id/used/pdf` → "Materiales de su proyecto". Solo lleva lo marcado 👁 y no lleva precios.
- `GET /api/used-search?q=` → busca en todas las obras que la persona puede ver. Revisa "lo que se usó", la ficha de materiales del catálogo y las garantías de fábrica.

**Reglas:**
- **Nunca lleva precios ni costos.**
- **Dueños y PM** (en sus obras): agregan, cambian y borran.
- **Contadora y agentes de AI:** solo ven.
- **Oficina:** no abre obras, así que no la ve.
- **El sub:**
  - Ve lo de su entrada de sub y lo que él agregó.
  - Lo que agrega queda a nombre de su propia entrada de sub y visible para el cliente.
  - Solo cambia o borra lo suyo.
- **El cliente:** solo lo marcado 👁, sin notas, sin tienda y sin el nombre del sub.
- **Sugerencias:** salen de los artículos de los tickets ya guardados de esa obra. Un mismo artículo no se puede pasar dos veces; hay un índice único `source_ref`.
- **Permisos:** las rutas están en la lista del PM (`lib/pm.js`), y el manual de agentes dice que ellos solo leen.

## PDF
- `printouts.usedPdf` junta la ficha del catálogo, "lo que se usó" (👁) y las garantías de fábrica.
- Trae una nota para el cliente: "Guarde esta hoja…".
- `pdf.js` tiene la opción nueva `noAmount`, para tablas sin columna de importe. Los demás PDF no cambian.

## Pantalla
**Dueño y PM:** en la obra → pestaña Materiales, tarjeta "📋 Lo que se usó", debajo de la ficha de materiales del catálogo.
- Los renglones van agrupados por trade.
- Cada renglón muestra marca, modelo, color, acabado, número de artículo, tienda, cantidad, qué sub lo puso, 👁 o 🔒 y la foto de la etiqueta.
- Botones: "+ Agregar" y "🖨️ PDF para el cliente".
- Abajo: "🧾 Artículos de los tickets de esta obra", con ➕ para pasar cada uno.

**Sub:** en su obra, la misma tarjeta, para anotar lo que instaló con foto de la etiqueta.

**Cliente:** en "Mi proyecto", "📋 Materiales de su proyecto" con "📄 Bajar PDF".

**Búsqueda:** página nueva `#/usado`, "🔎 Buscar lo que se usó", en el grupo Materiales y papeles.

**Entrega:** en la tarjeta de entrega de la obra, si la ficha está vacía, sale un aviso con "Llenar ahora".

**Ayuda, Novedades, LEEME:** tema nuevo en la Ayuda, en español e inglés. Novedades 2.40.0, LEEME y package.json actualizados. Se tradujeron unos 45 textos nuevos.

## Pruebas
- Nueva: `test/v240-used.test.js`, 6 pruebas:
  - el dueño agrega con foto, y el cliente ve solo lo 👁, sin notas ni tienda;
  - el sub agrega lo suyo, que queda en su entrada, y no ve ni cambia lo de otros;
  - un artículo de un ticket guardado se pasa una sola vez y ya no sale como sugerencia;
  - el PDF lo pueden bajar el dueño y el cliente, pero no el sub;
  - la búsqueda funciona para el dueño y no para el sub;
  - la migración no se deshace si hay renglones.
- En el navegador, con una copia de la demo:
  - el dueño ve la tarjeta y el formulario;
  - la búsqueda "tejas charcoal" encuentra el renglón;
  - el PDF sale bien (24 KB);
  - el sub ve solo lo de su entrada;
  - el cliente ve solo los 2 renglones 👁 de su obra.
  - Después dejé la demo como estaba.
- Resultado: 282 de 283 pasan. Falla solo la prueba vieja de la fecha fija 2026-11-30.
