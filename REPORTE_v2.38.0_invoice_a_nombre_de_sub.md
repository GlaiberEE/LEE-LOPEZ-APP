# Reporte — v2.38.0: invoice a nombre de un sub

Versión aparte para revisión (incluye la 2.37.0 de los videos). **No se subió ni se tocó producción.** Pruebas solo con datos inventados.

## Lo que pidió y cómo quedó
| Decisión de ustedes | Cómo quedó |
|---|---|
| Lo hacen: dueños, PM, vendedores y oficina (admin) | Dueños en todas las obras; PM solo en sus obras; vendedor solo en las obras que vendió (`sales_id`); admin en todas. **No:** contadora, subs, clientes ni agentes de AI. |
| Lo aprueba otro dueño | Quien lo hizo no lo aprueba. PM y oficina tampoco, ni siquiera como "solicitud". Si lo hizo un PM, vendedor u oficina, lo aprueba cualquier dueño. |
| También subs sin usuario | Sí: el invoice queda ligado al sub de la obra. Requiere el cambio de base de datos de abajo. |

## Reglas que se mantienen
- Mientras espera **no es gasto ni pago**. Al aprobarlo se vuelve gasto de la obra igual que un invoice normal.
- Los pagos a subs siguen con los dos dueños. Nada de esto cambia cómo se paga.
- El sub con app recibe aviso y lo ve en su lista, pero **no lo puede cambiar, borrar ni pedir permiso para corregirlo**. Si algo está mal, avisa y quien lo hizo lo retira.
- Quien lo hizo lo retira solo mientras nadie lo ha revisado.
- El vendedor solo ve los invoices que él hizo; no ve costos, gastos, ganancias ni pagos de la obra (lo probé).
- Todo queda en el historial del documento y en la bitácora (`audit_log`).
- No se puede borrar un sub de la obra que tenga invoices a su nombre sin usuario.

## Base de datos (v47)
- `sub_docs.sub_user_id` puede quedar vacío y se agrega `sub_docs.made_by` (quién lo hizo).
- Se rehace la tabla copiando **todos** los documentos tal cual; revisa que el número de documentos sea el mismo y que no queden referencias rotas, y si algo falla no cambia nada.
- **Reversible:** `lib/migrations/047_sub_docs_for_sub.js` tiene `down()`. Se niega a regresar si ya hay invoices de subs sin usuario (no borra nada para poder regresar).
- **Ojo al juntar con la 2.36.0 (descuento):** las dos usan el número 47. Al juntarlas, la del descuento pasa a 48. Se debe hacer antes de subir.

## Archivos
Nuevos: `lib/subinvoice.js`, `lib/migrations/047_sub_docs_for_sub.js`, `test/v238-subinvoice.test.js`.
Cambiados: `lib/subdocs.js` (nombre del sub sin usuario, el sub no cambia lo hecho a su nombre, aprobar), `lib/api.js` (rutas, regla de aprobar antes de la capa de seguridad, borrar sub), `lib/pm.js`, `lib/roles.js`, `lib/sales.js` (permiso a las rutas nuevas), `lib/push.js` (avisos), `lib/printouts.js`, `lib/board.js`, `lib/pro.js` (nombre del sub sin usuario), `lib/db.js`, `lib/i18n.js`, `lib/agents.js`, `public/app.js`, `public/app2.js`, `public/app.css`, `public/help.js`, `lib/releases.js`, `LEEME.md`, `package.json`.
Prueba cambiada: `test/schedule.test.js` revisaba que la versión de la base fuera '46'; ahora es '47' porque hay una migración nueva (no se aflojó nada).

## Pruebas
8 pruebas nuevas, todas pasan: dueño que lo hizo no aprueba y el otro sí; PM solo en sus obras y no aprueba; vendedor solo en sus obras y no ve dinero; oficina sí y no aprueba; contadora, sub y agente no; validaciones; el invoice normal del sub sigue igual; la migración copia todo, se repite sin hacer nada y se regresa.
Toda la app: 264 pasan, 1 falla que **ya fallaba antes** (ver abajo).

## También en esta versión: tickets desglosados
- La AI lee cada artículo del ticket (descripción, SKU, cantidad, precio, importe; hasta 60). Se guarda junto con lo que ya leía; **no cambia la base de datos**.
- Se ve antes de guardar (en el ticket escaneado) y después con el botón 📋 en la lista de gastos (`GET /api/expenses/:id/items`, solo dueños, PMs de esa obra y oficina con permiso de gastos; los subs reciben 403).
- 2 pruebas nuevas (limpieza de lo que regresa la AI y el camino escanear → gasto → artículos).
- Los tickets escaneados antes de esta versión no traen desglose.

## También: modo escáner (solo en el teléfono)
- Tickets (Escanear) e invoices de subs: la foto se recorta, pasa a blanco y negro con contraste y se achica antes de subir (unas 3 veces menos peso). Si no encuentra la hoja, sube la foto completa.
- Las demás fotos (obra, avance, materiales) no cambian.

## También: regresar, trades, ayuda, visor y calendario (solo pantallas, sin cambio de datos)
- Botón ‹ para regresar en el teléfono en todas las pantallas que no son pestañas.
- Agregar un trade nuevo desde el formulario del sub o trabajador (usa la misma lista de Categorías y listas; solo dueños).
- Búsqueda de la Ayuda con acentos, plurales, faltas chicas, sinónimos y en inglés (4 pruebas nuevas).
- Visor de fotos/recibos: "Cerrar" grande abajo y espacio para la barra del iPhone.
- Calendario: "Mi calendario" y los demás usuarios (no solo subs), recordado por persona.

## También: respaldos completos, Google Drive y restaurar
- **Respaldo completo** (`GET /api/backup/full`): la base + todas las fotos/recibos/documentos de la empresa en un .zip. Solo dueños (no PM, oficina ni agentes).
- **Copia de cada noche en Google Drive** (`lib/backups.js`): 2 a.m. hora de la empresa, a una carpeta de una **unidad compartida** (`GOOGLE_BACKUP_FOLDER_ID`, con la misma llave `GOOGLE_SERVICE_ACCOUNT_JSON`). Se quedan 30; si falla reintenta cada hora y avisa a los dueños una vez al día. El permiso de escribir se pide solo para respaldos; importar sigue siendo solo lectura.
- **Restaurar** (`POST /api/restore`): de una copia del disco, de un .db subido o de Drive. Pasa por la capa de seguridad: si hay otro dueño, él lo autoriza (con motivo y código de 6 dígitos si lo tiene). Revisa que la base no esté dañada y que sea de **la misma empresa**. Se aplica al reiniciar (nunca con la base abierta), guarda antes `antes-de-restaurar-….db`, no borra fotos que ya están, no deja que un archivo del zip se salga de la carpeta, y anota en la bitácora de la base restaurada quién lo pidió.
- **Sin cambio de base de datos.** 7 pruebas nuevas (zip, respaldo completo y permisos, Drive falso con éxito y con el error de "unidad compartida", restaurar con dos dueños y reinicio, restaurar de Drive con fotos, otra empresa / archivo malo / PM, y que nada se salga de la carpeta).
- **Pendiente de probar con su cuenta real de Google Workspace:** no tengo acceso a Google desde aquí; el envío a Drive está probado con un Google falso.
- El respaldo completo se arma en el momento: con muchas fotos puede tardar y ocupar espacio en el disco mientras se manda (se borra al terminar).

## También: dividir el ticket por artículo y materiales para el cliente (sin cambio de base de datos)
- **Dividir por artículo** (pantalla): cada artículo leído se manda a obra + partida (trade) + categoría; se agrupan en los renglones normales del ticket, así que el servidor valida igual que siempre (suma = subtotal, permisos por obra, duplicados, impuesto repartido). Diferencias de lectura van al renglón más grande con aviso. Solo dueños y PMs (los subs no ven partidas).
- **Buscar materiales** sin escribir exacto (`lib/fuzzy.js`: acentos, plurales, faltas chicas, sinónimos español/inglés de materiales y colores).
- **❤️ Me gusta este** (cliente): `GET /api/materials/:id/for-me` y `POST /api/materials/:id/like`. Lo manda a una selección pendiente de SU obra (queda "escogido"; la empresa aprueba como siempre) o solo avisa. No cambia lo aprobado; no toca obras de otros; subs no.
- 2 pruebas nuevas.

## También: horas y meses con el mouse (solo pantalla)
- En computadora con mouse, los campos de hora, fecha+hora y mes se muestran como listas (hora / minutos / AM-PM; mes / año). El campo original sigue escondido con el mismo valor, así que nada más cambia. En pantallas touch se deja la rueda del teléfono.
- Probado en el navegador: 7:00 AM → 07:00, 5:45 PM → 17:45, 15 dic 10:30 AM → 2026-12-15T10:30, marzo 2026 → 2026-03.

## Cosas que vi y no cambié
1. La prueba "reporte diario del PM… calificación del cliente" falla desde hoy también en la 2.37.0: tiene la fecha 2026-11-30 escrita fija y ya pasó. Es de la prueba, no de la app.
2. En la ventana de aprobar un invoice, "Forma de pago" y "Referencia" se ven aunque no esté marcado "Ya está pagado completo". Ya pasaba antes.
3. Si la empresa tiene un solo dueño y él hace el invoice, nadie lo puede aprobar. Con Rob y Jack no pasa.

## Agregado después: Ayuda y videos al día (misma versión 2.38.0, sin cambio de datos, permisos ni dinero)
- **Ayuda (`public/help.js`)**, español e inglés:
  - Tema nuevo "Moverse por la app: regresar, cerrar y poner la hora", para todos los papeles.
  - Líneas nuevas en temas que ya existían:
    - Gastos: modo escáner.
    - Subs: "¿No está? Escriba otro".
    - Calendario: "📌 Mi calendario".
    - Materiales: la búsqueda que entiende faltas y "❤️ Me gusta este" para el cliente.
  - Revisé que los nombres en inglés sean los mismos que salen en la app en inglés.
- **Videos**: 13 escenas nuevas preparadas con pantallas reales, en español e inglés:
  - Instalar: regresar y cerrar.
  - Dueños: dividir por artículo, invoice a nombre de un sub, trade que no está, Mi calendario, respaldos y Probar la AI.
  - PM: Mi calendario, dividir por artículo e invoice a nombre de un sub.
  - Subs: modo escáner e invoice a su nombre.
  - Clientes: Me gusta este.
- **La voz nueva todavía no está.** La pide el guion `Guion_voz_v2.38_escenas_nuevas.md`: 26 audios, uno por escena, con las mismas voces que antes. Mientras no lleguen, los videos de la app no cambian.
- **Cómo entran las voces nuevas:**
  - `tut/splice238.py` corta la voz ya grabada en los silencios entre escenas (igual que `build_voz.py`) y mete cada audio nuevo en su lugar, con 1.5 s entre escenas.
  - La narración vieja no se vuelve a grabar ni se le cambia una palabra. Solo se corta y se vuelve a pegar, igual que ya pasaba al mezclar la música.
  - Lo probé completo con audios de prueba (un tono) en una carpeta aparte: las pantallas nuevas caen justo cuando entra su voz.
- **Para la demo de las pantallas** puse un ticket inventado con 5 artículos (datos de prueba, solo en `datos-demo`).
- `capture.js` ahora puede hacer dos clics seguidos y correr un paso antes de la foto. Solo es para grabar los videos; la app no cambia.
- Pruebas: 264 de 265 pasan. Falla solo la misma prueba de la fecha fija (punto 1 de abajo).

4. Si uno se sale de Inicio antes de que termine de cargar (por ejemplo, toca otra cosa muy rápido), sale un error en la consola ("Cannot set properties of null"). No hace nada malo porque la pantalla ya cambió, pero conviene que esa pantalla revise que sigue abierta antes de terminar. Ya pasaba antes; no lo cambié.
