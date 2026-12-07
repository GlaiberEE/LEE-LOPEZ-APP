# Reporte v2.39.0 — Inicio sencillo, por grupos

**Lo que pidió:** agrupar las tareas relacionadas en una pantalla principal desde donde escoger, sin ver mucha información al abrir la app.

## Qué cambié (solo pantalla: `public/app.js`, `public/app2.js`, `public/app.css`, `public/help.js`, `public/i18n.js`)

**Inicio nuevo (`#/`)**
- Lo ven dueños, PMs, vendedores, admin y contadora.
- Arriba:
  - Un saludo.
  - Una tarjeta "🔔 N cosas por revisar" (o "✅ Todo al día"), que abre el panel completo.
  - Para dueños y PMs, "📍 Hoy en las obras".
- Abajo, 6 grupos en botones grandes. Cada uno lleva solo un ícono y el nombre:
  - 🏗️ Obras
  - 💵 Dinero
  - 🤝 Ventas y clientes
  - 👷 Equipo
  - 📦 Materiales y papeles
  - ⚙️ Ajustes
- La contadora tiene además "📷 Escanear ticket". Los demás ya tienen el botón verde flotante.

**Cada grupo (`#/menu/<grupo>`)**
- Una lista de botones grandes, cada uno con su línea de explicación ("Cuentas, cobros, reportes y proyecciones"…).
- Se regresa con ‹.

**El panel de antes (`#/panel`)**
- Sigue completo:
  - Dueños y PMs: Resumen y Hoy en las obras.
  - Vendedores: Mi día.
  - Admin y contadora: Oficina y Contabilidad.
- Tiene "▦ Menú" para volver a los grupos.
- La casilla de abajo del menú hace que la app abra directo en el panel. Se guarda en cada aparato (`localStorage`, por usuario).

**Menús agrupados**
- En el teléfono, "Más" va por grupos, con títulos chicos.
- En la computadora, el menú de la izquierda también. "Ayuda" sigue abriendo la ayuda de la pantalla donde está.

**Cómo se arman los grupos**
- Salen de `NAV()` y `NAV2()` de siempre, que ya vienen filtrados por papel, herramientas (ventas) y módulos (horas, PM).
- Por eso nadie ve una opción que antes no veía, y no se pierde ninguna: lo que no tiene grupo cae en "Otros".
- Las rutas y los permisos del servidor no cambiaron.

**Sin cambios**
- Subs y clientes: su inicio ya era de botones grandes.
- Servidor, base de datos, permisos y aprobaciones.

**Ayuda y traducciones**
- Tema nuevo "El Inicio: las tareas por grupos", en español e inglés.
- 36 textos nuevos traducidos.
- Novedades 2.39.0, LEEME y package.json actualizados.

## Probado en el navegador
- **dueño:** 6 grupos.
- **PM:** Obras, Dinero, Ventas y clientes (Textos), Materiales y papeles, Ajustes.
- **vendedora:** Obras (Mi plan, Inspecciones, Resumen de hoy), Dinero (Invoice a nombre de un sub), Ventas y clientes (Clientes y estimados, Agenda), Materiales y papeles, Ajustes.
- **admin:** Obras, Dinero, Materiales y papeles, Ajustes.
- **contadora:** Dinero, Materiales y papeles, Ajustes.
- **sub y cliente:** su pantalla de siempre.
- Ningún error de JavaScript.
- La casilla "abrir en el panel" funciona, y "▦ Menú" regresa. Revisado en teléfono (390 px) y computadora (1440 px).

## Pruebas
- 263 de 267 pasan.
- Las 4 que fallan también fallan hoy con la 2.38.6 sin tocar, así que dependen de la fecha y la hora en que se corren (hoy es domingo):
  - "6:30 PM aviso al encargado"
  - "marcar los subs clave"
  - "un sub no clave que tarda…"
  - la de la fecha fija 2026-11-30
- Ninguna tiene que ver con este cambio.

## Pendiente / para decidir
- Las escenas de "Inicio" en los videos de dueños y PM muestran la pantalla de antes. Conviene agregar una escena "El Inicio por grupos" al guion de Grok que está pendiente.
- Las 3 pruebas que dependen del día de la semana se pueden arreglar para que no fallen según cuándo se corran. No las toqué.
