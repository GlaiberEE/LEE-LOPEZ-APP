# Reporte v2.39.5: invoices de sub desde el escáner y PDF más confiables

**Lo que pidió**
1. Jack metió un PDF como ticket de gastos y la app no lo leyó.
2. Al escanear un ticket, que la app lo clasifique o dé opciones para saber si es el invoice de un sub.

## 1. PDF
No hay forma de ver el error que le salió a Jack en el servidor de producción. Revisé el camino completo y encontré cuatro puntos que lo pueden causar. Los arreglé todos:

**a) El tipo de archivo**
- **Problema:** en el iPhone, un PDF que se escoge desde Google Drive o desde Archivos a veces llega sin tipo, o como "octet-stream". La app contestaba "Use una foto o un PDF" y no lo mandaba.
- **Arreglo:** ahora también se reconoce como PDF por el nombre `.pdf`, y se manda como `application/pdf`.

**b) El encabezado**
- **Problema:** algunos PDF (de correos o de sistemas de proveedores) traen bytes antes de `%PDF-`. El servidor los rechazaba como "no es una imagen válida".
- **Arreglo:** ahora busca el encabezado en los primeros 1024 bytes, igual que los lectores de PDF. Se cambió en los tres lugares donde se revisa: escanear, guardar archivos y tickets con número.

**c) El tiempo y el largo**
- **Problema:** un PDF de varias hojas tarda más en leerse, y con 60 segundos se cortaba. Además, con 4000 tokens la respuesta de un invoice largo podía quedar cortada.
- **Arreglo:** ahora tiene 120 segundos y 8000 tokens, solo para PDF. Leer un PDF cuesta más o menos lo mismo, porque el precio va por lo que se lee.

**d) El recibo de un gasto escrito a mano**
- **Problema:** el campo "Foto del recibo" solo dejaba escoger fotos.
- **Arreglo:** ahora acepta PDF, y el servidor lo guarda. El visor ya sabía abrir PDF.

Además, si un ticket no se puede leer, la tarjeta ahora muestra el motivo (por ejemplo, "HTTP 413" o "credit balance"), para saber qué pasó.

**Nota:** si en Render la clave de la AI es la de Grok (XAI) y no la de Anthropic, los PDF no se leen. Grok no lee PDF, y la app lo dice en la tarjeta.

## 2. ¿Ticket o invoice de un sub?
- **Las dos opciones:** la tarjeta del ticket escaneado tiene ahora "¿Qué es?" con 🧾 **Ticket de compra (gasto)** o 👷 **Invoice de un sub**. Solo la ven dueños, PMs y oficina.
- **Qué marca sola la app:**
  - Si la AI dice que es un invoice y el proveedor tiene una palabra en común con el nombre de un sub de esa obra, marca "Invoice de un sub" y ese sub.
  - Si es un invoice pero no reconoce al sub, deja marcado el ticket y muestra un aviso: "Parece un invoice. Si es de un sub, escoja…".
- **Al escoger "Invoice de un sub":**
  - Se esconden la partida, los artículos, la categoría y "Guardar gasto".
  - Salen el sub de la obra y el número del invoice, que viene del ticket.
- **"Mandar como invoice del sub":** llama a la ruta nueva `POST /api/scans/:id/sub-invoice`, que:
  - crea el invoice a nombre del sub con la misma función que `POST /api/sub-invoices`. Los permisos, avisos e historial son los mismos.
  - arma los renglones con los artículos del ticket, más el tax, si cuadran con el total. Si no, pone un solo renglón con el total.
  - adjunta el PDF o la foto del ticket.
  - deja el escaneo "descartado" (`why='subinv'`), para que no se guarde también como gasto, y lo anota en la bitácora.
- **Las reglas no cambian:** el invoice queda "enviado", quien lo mandó no lo puede aprobar, lo aprueba el otro dueño, y solo entonces es gasto del sub.
- **Permisos:** la ruta está agregada para PM (en sus obras) y oficina (admin). Los subs, la contadora, los vendedores y los agentes no la pueden usar.

## Pruebas
- Nueva: `test/v2395-scan-subinv.test.js`
  - Un PDF con bytes antes del encabezado se acepta y se lee.
  - El sub no puede usar la ruta nueva.
  - El invoice se crea "enviado", con 2 renglones, el PDF adjunto y el escaneo descartado.
  - Todavía no es gasto, y no se puede mandar dos veces.
  - Quien lo mandó no lo aprueba; el otro dueño sí, y entonces queda un gasto de $3,300 del sub.
  - El recibo PDF de un gasto escrito a mano se guarda.
- En el navegador, con una copia de la demo:
  - Un ticket de "Pedro Framing" sale con "Invoice de un sub" y "Pedro (demo)" ya marcados.
  - Al escoger "Ticket" vuelven la partida y "Guardar gasto".
  - Al mandarlo, se crea el invoice INV-88 "enviado".
  - Después dejé la demo como estaba.
- Resultado: 276 de 277 pasan. Falla solo la prueba vieja de la fecha fija 2026-11-30.

## Para revisar
- Que Jack vuelva a probar su PDF. Si no se lee, la tarjeta va a decir el motivo; mándenme una captura o el PDF.
