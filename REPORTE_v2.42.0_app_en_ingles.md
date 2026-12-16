# REPORTE v2.42.0 — La app escrita en inglés (el español sale traducido)

Fecha: 2026-12-09 · Base: v2.41.1 · Sin migración. La tabla de traducciones ya existía y se crea sola si falta.

## Qué se pidió
"Hacer todo en inglés y que la clave de Anthropic lo traduzca si el usuario habla español; todo tiene que estar original en inglés."
La pregunta de cómo hacer el español no se contestó. Tomé la opción recomendada: el inglés es el original y el español que ya existía se guarda como traducción lista. La clave de AI solo traduce lo nuevo que no tenga español, una vez, y lo guarda.

## Qué cambió
1. **Pantallas** (`public/app.js`, `app2.js`, `help.js`):
   - Se cambiaron 4,221 llamadas `t('español')` por `t('English')`.
   - `public/i18n.js` ahora tiene `ES_DICT` (inglés → español, 2,965 textos). También trae `LEGACY_EN` (el diccionario viejo) solo para palabras en español que todavía llegan como datos.
   - Cuando la misma palabra en inglés lleva distinto español (Done = Hecho / Hecha / Terminé), se usa un sufijo de contexto: `t('Done#hecha')`. En inglés el `#…` nunca se ve. Hay 81 casos.
   - Texto sin español → el teléfono lo pide a `POST /api/ui-translate` (`lib/uitr.js`):
     - solo pueden pedirlo usuarios con sesión;
     - solo se traducen textos que de verdad están en el código, para que nadie use la clave para otra cosa;
     - se revisa que los `{marcadores}` lleguen iguales;
     - se guarda en `translations` y en el teléfono;
     - sin clave, sale en inglés.
2. **Mensajes del servidor:**
   - Se pasaron a inglés 666 mensajes `fail(...)`, 121 etiquetas, los prefijos ("Missing: …") y los 11 mensajes con variables.
   - `lib/i18n.js` los traduce al español con el diccionario invertido. Los textos viejos en español todavía se entienden.
   - Sin el encabezado `X-Lang: en`, la respuesta sale en español, igual que antes.
3. **Ayuda y novedades:** ya tenían las dos versiones. Ahora, si falta el español, sale el inglés.
4. **Manual del agente:** reglas, 60 acciones y ejemplos en inglés. El manual dice que `X-Lang: en` es el original.
5. **Lo que escribe la gente:**
   - Los nombres y notas de las tareas y la descripción de los gastos se muestran traducidos al idioma de quien lee. Antes ya se traducían casos, notas del día, novedades y textos.
   - Los nombres de tareas de las plantillas ya vienen en los dos idiomas y no gastan AI.
   - El original siempre se guarda.

## Lo que falta (siguiente parte)
Quedan unos 280 textos en español dentro del código del servidor. No son pantallas ni mensajes de error: son resúmenes que se guardan en el historial de cambios, el resumen de las solicitudes de autorización, las descripciones de herramientas del conector MCP, borradores de textos e historial diario. Pasarlos a inglés cambia cómo quedan guardados los registros nuevos, así que lo dejé para una entrega aparte. Los ya guardados no se tocan.

## Pruebas
- `test/i18n.test.js` se actualizó porque cambió la regla: antes pedía inglés para cada texto en español, ahora pide español para cada texto en inglés, con los mismos marcadores, y que ningún `fail()` siga en español.
- Nuevo `test/v242-english.test.js` (3): mensajes en los dos idiomas, la AI traduce solo textos de la app y una sola vez, tareas traducidas para quien lee.
- Total: 296 pasan, 1 falla (la conocida del reporte del PM, que tiene fecha fija). No se cambió ninguna otra prueba.
- Navegador, como dueño en ES y EN y como sub en ES, en 20 pantallas: se ven igual que antes en español, en inglés salen en inglés, no se ve ningún `#contexto` y no hubo errores.

## Al unir con la versión del descuento (v2.36.0)
Esa versión tiene textos `t('español')` nuevos. Antes de unir hay que pasarlos con el mismo script. También sigue pendiente renumerar su migración a la 049.
