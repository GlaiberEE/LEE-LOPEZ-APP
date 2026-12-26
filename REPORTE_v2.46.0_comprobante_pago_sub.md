# REPORTE v2.46.0: comprobante en cada pago a un sub

Base: v2.45.0, que todavía no está en producción, así que este zip trae v2.44, v2.45 y v2.46. Es una versión menor nueva. No se tocó producción. Todo se probó solo con datos de ejemplo.

## Lo que revisé (Subcontratistas → + Pago → comprobante)
Hice el flujo completo en el navegador de la demo, en el teléfono: pago de $1,250 con cheque, foto del cheque y aprobación del otro dueño.

**Lo que ya funcionaba:**
- El pago se registra y, con dos dueños, espera al otro dueño.
- La foto viaja con la solicitud y se guarda cuando el otro dueño aprueba.

**Lo que fallaba:**
1. **El comprobante no se veía en ningún lado de Subcontratistas.** Se guardaba pegado al gasto, pero la fila del pago no lo mostraba. Había que buscarlo en Gastos.
2. **No había cómo agregarlo después.** Si se le olvidaba la foto al registrar el pago, ya no se podía poner.
3. **No dejaba escoger un PDF** (por ejemplo, la confirmación de Zelle o del banco) desde "Galería o archivos", aunque el servidor sí lo acepta.
4. **Pagos sobre un invoice:** su comprobante quedaba mezclado con los archivos del invoice del sub, sin saber de qué pago era.

## Lo que cambia
- Cada pago, en Subcontratistas, muestra **"📎 Comprobante"** (o "PDF"). Al tocarlo se ve en la app, con acercar y "Abrir aparte".
- Si no tiene comprobante, sale **"📎 Agregar comprobante"**. Si ya tiene uno, sale "＋" para agregar otro (hasta 5 por pago). No cambia ningún monto, no necesita al otro dueño y queda en la bitácora.
- Al registrar el pago, "Galería o archivos" ya acepta **foto o PDF**.
- El comprobante queda ligado a **su pago** (y también a su gasto, como antes, así que en Gastos se sigue viendo 🧾).

## Quién puede
- Un dueño o un PM (los mismos que ven los pagos). Un agente no. Los subs no ven el dinero de la compañía.

## Base de datos (migración 051, aditiva y reversible)
- `files.sub_payment_id` (columna nueva, opcional) + índice.
- Los comprobantes que ya existen de **pagos al acuerdo** se ligan solos a su pago, a través de su gasto.
- Los comprobantes viejos de **pagos sobre un invoice** no se pueden ligar con seguridad (estaban mezclados con el invoice). Se quedan donde estaban, sin cambio, y se pueden volver a agregar en el pago si hace falta.
- `down()` quita la columna. Probado.
- schema_version: 50 → 51. **Al juntar la rama de descuentos (v2.36.0), su migración pasa a 052.**

## Pruebas
- Nueva: `test/v246-subpay-proof.test.js` (5 pruebas): pago con comprobante; agregar después (foto o PDF, máximo 5, sin cambiar montos); con dos dueños, el comprobante llega con la aprobación; migración de ida y vuelta.
- `test/schedule.test.js`: solo la versión del esquema (50 → 51).
- **Resultado: 325 pasan, 0 fallan.**
- Navegador (demo): el pago de $1,250 quedó con "📎 Comprobante" y se abre. Al pago viejo de $1,000 se le agregó el comprobante después. Sin errores.

## Cosas que vi y NO cambié
- El sub, en "Mis pagos", no ve el comprobante. Se podría mostrar (es su propio pago, no es dinero de la compañía). ¿Lo quiere?
- La forma de pago sale "Zelle" por defecto aunque en la referencia se escriba "cheque". Se podría adivinar por la referencia, pero no lo cambié.
