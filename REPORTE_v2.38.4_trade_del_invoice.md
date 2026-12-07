# Reporte v2.38.4 — el sub escoge de qué trade es su estimado o invoice

**Lo que pidió:** un sub puede hacer dos o más trades en una obra; al mandar su invoice, que la app le deje escoger el trade.

**Cómo funciona**
- En la obra, el sub se agrega una vez por cada trade (cada uno con su monto y su partida). Ya se podía.
- **Servidor (`lib/subdocs.js`)**
  - Nuevo `GET /api/docs/trades?job=`: solo para el sub. Devuelve sus trades en esa obra (id, trade, código de partida), sin dinero.
  - `POST /api/docs` acepta `sub_id`:
    - Tiene que ser una de sus entradas en esa obra; si no, sale "Ese trade no es suyo en esta obra".
    - Si tiene dos o más trades y no escoge, sale "Escoja de qué trade es".
    - Si viene de un estimado ya aceptado, toma el trade del estimado.
    - Con un solo trade, todo queda igual que antes.
  - `PUT /api/docs/:id`: el sub puede corregir el trade mientras el documento sigue "enviado". Se guarda dentro de la misma transacción.
  - Al aprobar ya se usaba `sub_docs.sub_id` (`agreementFor`). Ahora el gasto y lo acordado caen en el trade escogido, y no en el primero.
  - `for_trade` va en la respuesta, por ejemplo "EL-01 · Electricidad".
- **Pantalla**
  - En el formulario del sub hay una lista **"¿De qué trade es?"**. Solo sale si tiene dos o más trades en la obra seleccionada y se recarga si cambia la obra.
  - El detalle del documento muestra **"🔧 Para el trade: …"**, para el dueño y para el sub.
- **Sin cambios** en la base de datos (la columna `sub_id` ya existía), ni en permisos, aprobaciones o la regla de dos dueños.

**Pruebas**
- Nueva: `test/v2384-trades.test.js`, con datos inventados. Revisa que:
  - la lista de trades no trae dinero y solo la ve el sub;
  - sin escoger trade no se puede mandar;
  - no puede usar el trade de otro sub;
  - puede corregir el trade antes de que se revise;
  - al aprobar, el gasto queda en ese trade y en su partida;
  - un sub con un solo trade sigue igual que antes.
- En el navegador: Pedro con 2 trades ve la lista, y si no escoge, sale el aviso. Después dejé la demo como estaba.
- Resultado: 266 de 267 pasan. Falla solo la misma prueba vieja que tiene la fecha 2026-11-30 escrita fija.

**Lo que vi y no cambié**
- En el teléfono, la casilla del precio en los renglones del invoice es angosta y corta el número ("250C" por "2500"). Ya era así antes.
