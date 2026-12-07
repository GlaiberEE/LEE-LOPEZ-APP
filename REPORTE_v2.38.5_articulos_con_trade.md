# Reporte v2.38.5: los artículos del ticket con su trade, directo en la tarjeta

**Lo que pidió:** que al escanear un ticket los artículos salgan separados solos y que se pueda poner de qué trade es cada uno.

**Antes:** los artículos estaban en una lista que solo se podía leer. Para darle un trade a cada uno había que abrir otra ventana: "📋 Dividir por artículo".

**Qué cambié (solo pantalla: `public/app.js` y `public/app.css`)**
- **Lo que se ve:** si el ticket trae 2 o más artículos, la tarjeta del ticket escaneado los muestra ya separados. Solo lo ven dueños y PMs.
  - Cada artículo trae su descripción, cantidad × precio, importe y su lista **Partida / trade**.
  - La lista dice por omisión "= la partida de arriba".
  - Si se cambia la obra, las listas se recargan.
  - Si un artículo ya se había puesto en una partida al dividir antes, se recuerda.
- **Al tocar ✓ Guardar gasto:**
  - Si todos los artículos quedan en la misma partida: se guarda un solo gasto, igual que antes (`POST /api/scans/:id/file`).
  - Si alguno va a otro trade: se manda como ticket dividido (`POST /api/receipts` con `scan_id`, el mismo endpoint que ya usa "Dividir"). Sale un renglón por trade.
- **Cómo se reparte:**
  - El subtotal es el monto menos el impuesto que leyó la app. Si el monto se corrigió a mano, se usa el monto corregido.
  - La diferencia con la suma de los artículos se le pone al trade más grande.
  - Un grupo en cero o negativo se junta con el más grande.
  - El servidor reparte el impuesto entre los trades, igual que en "Dividir".
- "📋 Dividir por artículo" sigue igual, para mandar artículos a otra obra, a la empresa o a lo personal.

**Sin cambios:** servidor, base de datos, permisos, aprobaciones y la regla de tickets repetidos.

**Probado:**
- En el navegador, contra una copia de la demo. Ticket de Home Depot de $692.80 con 5 artículos; el cable y la caja eléctrica pasaron a SP-01. Quedaron dos gastos:
  - CT-01: $528.26 ($488.00 + $40.26 de impuesto).
  - SP-01: $164.54 ($152.00 + $12.54 de impuesto).
  - Suman $692.80 y el ticket quedó "guardado". Después dejé la demo como estaba.
- También probé que, si todos van a la misma partida, se guarda un solo gasto como antes.
- Pruebas: 266 de 267 pasan. Falla solo la misma prueba vieja con la fecha 2026-11-30 fija.
