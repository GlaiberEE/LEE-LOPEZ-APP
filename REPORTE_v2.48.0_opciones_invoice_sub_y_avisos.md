# REPORTE v2.48.0: opciones en los renglones del invoice del sub, y avisos al teléfono

Base: v2.47.0. Es una versión menor nueva. No se tocó producción, no hubo cambios a la base de datos y todo se probó solo con datos de ejemplo.

## Lo que pidió
1. "Cuando los subs manden invoice, que los renglones den opción dependiendo de quién es." Usted escogió **"Las dos"** (lo que cotizó y las partidas de su oficio) y que **la partida le llegue ya puesta**.
2. "¿Puedes mandar notificación como alerta a los teléfonos cuando la app tenga notificaciones?"

## 1. Opciones en cada renglón del invoice del sub
Cuando el sub hace un invoice, cada renglón trae arriba un menú **"Escoja de qué es…"**. Lo que sale depende de quién es el sub y de la obra:
- **Lo que usted cotizó:** los renglones de **su estimado aceptado** y de **sus change orders aceptados** en esa obra. Cada uno dice **cuánto le falta por cobrar** (por ejemplo, "E-50 · Posts and beams — faltan $4,200.00"). Al escogerlo, se llenan la descripción y el precio con lo que falta; si cobra solo una parte (por ejemplo 50%), cambia el precio. Lo que ya cobró completo sale como "ya cobrado" y no se puede volver a escoger.
- **Partidas de su oficio:** las partidas de la obra que le tocan. Son las que usted le asignó, las de sus change orders y las que en el nombre tienen su oficio. Salen **solo con código y nombre, nunca con los precios de la compañía**. Sirven para algo que no estaba en el estimado.
- **Otra cosa (escríbala):** como antes.

**Lo que le llega a usted:** al revisar el invoice, la sección **Partidas** ya trae puesta la partida de cada renglón. Si está bien, solo aprueba. Si no, la cambia antes de aprobar.
- La partida de un renglón del estimado es la partida del sub.
- La de un change order es la partida que usted le dio a ese change order.
- Un renglón sin opción va a la partida del sub, como antes.

Se lleva la cuenta de cuánto se ha cobrado de cada renglón del estimado. Los invoices viejos, de antes de esta versión, no traen esa marca: no cuentan en "faltan", pero el total cobrado del estimado se sigue viendo como antes.

## 2. Avisos al teléfono
**Esto ya existía.** La app manda avisos al teléfono sin depender de servicios de afuera. Hoy avisa de:
- invoices y estimados nuevos de subs,
- aprobaciones que pide el otro dueño,
- casos y respuestas,
- clientes nuevos de la página web,
- tickets por terminar,
- firmas,
- respuestas de calendario,
- textos que llegan,
- y otras cosas.

**Cada persona lo activa en su propio teléfono:** **Mi cuenta → "Notificaciones en este teléfono" → "Activar notificaciones"**, y luego "Probar".
- **iPhone:** primero hay que **instalar la app en la pantalla de inicio** (Compartir → "Agregar a inicio") y abrirla desde ese ícono. Desde el navegador Safari, el iPhone no deja recibir avisos.
- **Android:** se activa directo desde Chrome.

**Mejoras de esta versión:**
- Al tocar un aviso de algo **por revisar** (aprobación del otro dueño, documento de un sub, ticket, respuesta de calendario), se abre directo **"Por revisar"**.
- **El ícono de la app muestra el número** de cosas por revisar, en los teléfonos y computadoras que lo permiten (Android, y iPhone con la app instalada). Se actualiza al abrir la app y cuando llega un aviso.

## Pruebas
- Nueva: `test/v248-invoice-options.test.js` (5 pruebas). Cubren:
  - las opciones dependen del sub: su estimado y las partidas de su oficio, no las de otro oficio, sin precios de la compañía; un dueño no puede pedirlas;
  - una partida de otra obra se rechaza;
  - lo que falta por cobrar baja después de un invoice;
  - al aprobar sin tocar nada, el gasto se reparte como lo escogió el sub;
  - un renglón sin opción va a la partida del sub;
  - el aviso al teléfono trae el número.
- No se cambió ninguna prueba vieja.
- **Resultado: 338 pasan, 0 fallan.**
- Navegador (demo, teléfono, español): Pedro hizo un invoice escogiendo un renglón de su estimado ($2,100 de $4,200) y una partida de su oficio para un extra. Al revisarlo, el dueño vio las partidas ya puestas. Sin errores en la página.

## Cosas que vi y NO cambié
- La coincidencia por oficio se hace por el **nombre** de la partida (por ejemplo, un sub de "Pergola" ve la partida "Pergola framing"). Si una partida se llama distinto a su oficio, no le sale por nombre. Para que sí le salga, asígnesela al sub desde la partida (✎ → "Subs en esta partida").
- Si el sub escoge una partida equivocada, no pasa nada hasta que usted aprueba: usted siempre la puede cambiar.
