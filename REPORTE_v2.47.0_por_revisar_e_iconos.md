# REPORTE v2.47.0: "Por revisar" ordenado e íconos nuevos

Base: la v2.46.0 que usted me volvió a mandar (zip `Elevated_Exteriors_App_v2_46_0-REVISION.zip`), que trae juntas la v2.44, la v2.45 y la v2.46. Es una versión menor nueva. No se tocó producción, no hubo cambios a la base de datos y todo se probó solo con datos de ejemplo.

## El problema
El aviso del Inicio ("1 things to review") abría el **tablero completo del día**. Ahí salían cosas que no contaban (borradores de texto, plan del día, la tarea atrasada) y no decía cuál era "la cosa" que había que revisar. Además:
- **El número y la pantalla no salían de la misma lista.** Por ejemplo, decía 1 y "My to-dos" decía 2.
- **Un cliente nuevo podía contar dos veces**, y un caso con mensaje nuevo y atrasado, también dos veces.
- Decía "1 things".

## Lo que cambia
1. **El aviso abre "Por revisar"** (`#/revisar`), en el dueño y en el PM. Ahí sale **solo lo que suma al número**, agrupado y lo más urgente primero:
   - **Aprobar: lo pidió el otro dueño**, con Autorizar y No autorizar ahí mismo.
   - **Estimados e invoices de subs.** Al tocar uno se abre la revisión de siempre (con partidas y change orders).
   - **Tickets por terminar.**
   - **Los subs contestaron un aviso de calendario**, con Aceptar fecha y Descartar.
   - **Casos**, cuando hay mensaje nuevo, o cuando está atrasado y a su cargo.
   - **Clientes por llamar** (clientes nuevos y seguimientos que tocan hoy).
   - **Mensajes de texto** sin leer.
2. **Lo que usted pidió y espera al otro dueño sale aparte**, abajo: "no le toca a usted", y no cuenta.
3. **El número sale de la misma lista** (`lib/toreview.js`), así que siempre cuadran. Al resolver algo, el número baja en ese momento: en la demo, al autorizar un pago, pasó de 11 a 10, y el globito de la barra de abajo también.
4. **Cada cosa cuenta una sola vez**, aunque sea cliente nuevo y seguimiento a la vez, o caso con mensaje nuevo y atrasado.
5. Dice **"1 cosa por revisar"** / "1 thing to review".
6. "Resumen completo ›" sigue abriendo el panel de todo el día, como antes. Nada se quitó.
7. Oficina, contadora y vendedora: su aviso sigue abriendo su panel de siempre.

## Íconos nuevos (los que usted escogió)
| Sección | Ícono |
|---|---|
| Obras / Jobs | casa con herramienta |
| Dinero / Money | moneda con dólar |
| Ventas y clientes | apretón de manos |
| Equipo / Team | grupo de personas |
| Materiales y papeles | ladrillos |
| Ajustes / Settings | engrane |
| Aviso "Por revisar" | campana |

- Son dibujos de línea en el verde oscuro de la marca. Salen en el Inicio, en el menú lateral de la computadora, en la hoja "Más" y en la barra de abajo del teléfono, donde "Obras" ya trae la casa.
- Están dibujados dentro de la app: no se descarga nada de afuera.
- Los íconos de cada renglón adentro de los grupos (calendario, casos, etc.) se quedaron como estaban; solo "Obras" se cambió a la casa. Si quiere los demás también en línea, es otro paso.

## Corrección de la v2.46
- En el reporte de la v2.46 dije que el **PM** podía agregar comprobantes a un pago a sub, pero esa ruta no estaba en su lista de permisos. Ya está: el PM lo puede hacer **solo en sus obras**.

## Pruebas
- Nueva: `test/v247-to-review.test.js` (8 pruebas). Cubren:
  - sin nada pendiente, el aviso marca 0;
  - un documento de sub cuenta una vez, y al revisarlo sale de la lista;
  - un cliente nuevo cuenta una sola vez;
  - con dos dueños: lo que pide Jack le sale a Rob como "Aprobar" y a Jack como "esperando" (no cuenta);
  - el sub solo ve lo suyo;
  - el PM ve su lista y cuadra con su número;
  - el PM agrega un comprobante en su obra.
- No se cambió ninguna prueba vieja.
- **Resultado: 333 pasan, 0 fallan.**
- Navegador (demo, teléfono y computadora, español e inglés): el aviso decía 11 y la lista sumaba 11. Probé también con el PM, la oficina, la vendedora, el sub, la contadora y Jack. Sin errores en la página.

## Cosas que vi y NO cambié
- **Su cuenta de dueño no tiene la verificación de 2 pasos** (se veía en su captura: "Protect your owner account"). La aprobación de los dos dueños depende de eso. Le recomiendo activarla, y que Jack haga lo mismo.
- "Gastos de subs por revisar" (gastos que registró un sub) sigue en el Resumen completo, pero **nunca contó en el número**. No lo metí a "Por revisar" para no cambiar el número sin preguntarle. ¿Lo quiere ahí?
- Una tarea atrasada que no es un caso (como la de Geoff Witt en su captura) tampoco cuenta en el número; sale en "Mis pendientes" del Resumen. ¿La quiere en "Por revisar"?
