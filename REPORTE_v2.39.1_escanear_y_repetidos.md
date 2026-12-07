# Reporte v2.39.1: escanear sin gastar de más y detectar tickets repetidos

**Lo que pidió**
1. Que un sub solo pueda escanear si está por lo menos en una obra, para no gastar la lectura de Anthropic en tickets sin obra.
2. Que la app detecte si un recibo ya se escaneó antes.

## 1. Sub sin obra (`lib/scan.js`, `public/app.js`)
- `POST /api/scans` revisa al sub antes de guardar la foto y de llamar a la AI. Tiene que estar en al menos una obra activa, por tarea o como sub; no cuentan las terminadas ni las canceladas.
  - Si no está en ninguna, responde 403 ("Para escanear tickets necesita estar en una obra. Pídale al dueño que lo agregue.") y no se paga nada.
- Si escoge obra, tiene que ser una de las suyas activas.
- Si no escoge obra, la app la sugiere entre sus obras, igual que antes.
- En la pantalla del sub, "Foto del ticket" ya no ofrece obras terminadas. Si no tiene obras, avisa sin abrir la cámara.
- Dueños, PMs y oficina siguen igual.

## 2. Tickets repetidos
**Ya existía antes:**
- Aviso si la misma foto ya se había escaneado.
- Aviso si ya había un gasto con el mismo número de ticket, o con el mismo monto, fecha y tienda.

**Nuevo:**
- **La misma foto no se vuelve a leer.** Si los mismos bytes ya se leyeron bien, se usa esa lectura y no se llama a la AI.
- **El mismo ticket sin guardar.** Si ya hay otro escaneo pendiente del mismo ticket, el que llegó después muestra "⚠️ Posible ticket repetido. Ya se escaneó el {fecha} ({quién}) y todavía no se guarda. Descarte uno de los dos."
  - Cuenta como el mismo ticket: el mismo número de ticket y la misma tienda, o el mismo total, la misma fecha y la misma tienda.
  - Solo se marca el segundo, así el primero se guarda sin preguntas.
- **Al guardar se revisa otra vez.** `POST /api/scans/:id/file` vuelve a buscar el ticket entre los gastos, los tickets registrados y los escaneos pendientes. Si parece repetido, responde 409 y no lo guarda solo.
  - La pantalla pregunta "Sí, es otro ticket: guardar" (`confirm_duplicate`).
- **Al dividir por trades** (el camino de la 2.38.5): `/api/receipts` ya tenía su propia regla. Ahora la tarjeta también pregunta cuando dice "parece repetido".
  - Si el número de ticket ya está registrado, sigue sin dejar guardarlo, como antes. Solo un dueño puede guardarlo, dando un motivo.
- El aviso se ve más claro, en un recuadro naranja.

## Pruebas
- Nueva: `test/v2391-scan-guard.test.js`, 5 pruebas con datos inventados:
  - un sub sin obra recibe 403 y no se llama a la AI;
  - con una obra terminada, también 403;
  - con una obra activa sí puede escanear, y se le sugiere esa obra;
  - la misma foto no se vuelve a leer y sale como repetida;
  - otra foto del mismo ticket avisa, pide confirmar al guardar y se puede guardar confirmando.
- **Cambié una prueba mía de la 2.38.1** (`test/v238-items.test.js`). Su lector de prueba devuelve siempre el mismo ticket (Lowes 55821), así que con esta versión la app lo detecta como repetido, que es justo lo nuevo. Le agregué `confirm_duplicate: true` en sus dos guardados. Lo que revisa esa prueba (la partida) no cambió.
- En el navegador, con una copia de la demo: el aviso sale en el segundo escaneo del mismo ticket, y al guardar aparece la pregunta. Después dejé la demo como estaba.
- Resultado: 268 de 272 pasan. Las 4 que fallan son las mismas que fallan hoy con la 2.38.6 sin cambios, porque dependen del día y la hora.

## Sin cambios
- Base de datos: no hay migración.
- Permisos y aprobaciones.
