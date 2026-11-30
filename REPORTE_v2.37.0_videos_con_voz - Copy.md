# Reporte — v2.37.0: videos de Ayuda con voz grabada

Versión nueva y aparte (2.37.0). **No se subió, no se publicó y no se tocó producción.** No hay migración de base de datos.
La 2.36.0 (línea de descuento) sigue esperando su revisión: se juntan después.

## Archivos cambiados
| Archivo | Qué cambió |
|---|---|
| `lib/videos.js` (nuevo) | Regla de quién ve cada video (la usa el servidor). |
| `server.js` | Antes de mandar un archivo de `/tutoriales/…` revisa la regla: 401 si no entró, 403 si no es su papel. Los videos con permiso van con `Cache-Control: private`. Se mantienen los pedazos (Range) para iPhone. |
| `public/help.js` | Reproductor nuevo; lista `VIDEOS` con los mismos papeles que `lib/videos.js`; el video del papel sale primero y grande; se quitó la voz del teléfono. |
| `public/app.js` | "Videos de ayuda" en Mi cuenta. |
| `public/app.css` | Estilos del reproductor. |
| `public/tutoriales/{es,en}/*.mp4` | Los 10 videos nuevos: pantallas reales + voz de Grok + música. |
| `public/tutoriales/{es,en}/*.voz.json` | Texto de cada escena con su inicio y fin real (para el texto en pantalla y la lista de escenas). |
| `test/v237-videos.test.js`, `test/fixtures/scene_timings.json` (nuevos) | Pruebas de esta versión. |
| `lib/releases.js`, `LEEME.md`, `package.json` | Novedades, manual y versión. |

No se tocó: dinero, permisos de la app, datos, aprobaciones ni ninguna prueba que ya existía.

## Cómo se hicieron los videos
- Cada pantalla dura **exactamente su escena de voz** según `scene_timings.json` (el cambio de pantalla cae a la mitad del silencio de 1.5 s).
- Revisé los tiempos por mi cuenta (detección de silencios): coinciden con los de Grok a menos de 0.01 s en los 10 audios, y cada audio tiene el mismo número de escenas que el guion.
- Revisé con la computadora que en el medio de cada escena se ve la pantalla correcta (3 escenas por video, los 10 videos): todas bien.
- **La voz no se estiró, no se cortó y no se volvió a grabar.** Para meterla al MP4 con la música se tuvo que convertir a AAC (96 kbps); los MP3 originales quedan guardados aparte, sin cambios.
- Música abajo, unos **20 dB debajo de la voz** (medido: voz −22 dB, música en las pausas −42 dB).
- No pude escuchar los videos (aquí no hay bocinas). Hay que oírlos antes de aprobar.

## Cómo funciona el filtro por papel
La regla vive en el **servidor** (`lib/videos.js`) y la pantalla usa la misma lista (una prueba revisa que digan lo mismo):

| Papel | Ve |
|---|---|
| Dueño, admin, contadora | todos |
| PM | instalar, PM |
| Sub / trabajador | instalar, subs |
| Cliente | instalar, clientes |
| Vendedor | instalar, clientes *(no estaba en las instrucciones: ver decisiones)* |
| Sin entrar a la app | solo instalar |

Aunque alguien copie el enlace de un video, el servidor no lo manda si no es de su papel (403) o si no ha entrado (401). Esto también aplica a la portada y al texto de las escenas.

## Cómo se escoge el idioma
Abre en el idioma del usuario (el de su cuenta en la app). En el reproductor hay botones **ES / EN** para cambiarlo.

## Reproductor
Botón grande ▶ encima del video y botón ▶ Reproducir / ⏸ Pausa abajo · texto grande de lo que se dice en la escena · "Escenas: saltar a una parte" con la lista y el minuto · velocidad 0.75x / 1x / 1.25x · **no arranca solo** y **no baja nada hasta tocar ▶** (`preload="none"`).

## Pruebas por papel (usuarios de prueba, sin datos reales)
| Papel | Videos que ve | Videos que no puede bajar | Resultado |
|---|---|---|---|
| Dueño | 5 | — | ✅ |
| Admin (oficina) | 5 | — | ✅ |
| Contadora | 5 | — | ✅ |
| PM | instalar, PM | dueños, subs, clientes (403) | ✅ |
| Trabajador / sub | instalar, subs | dueños, PM, clientes (403) | ✅ |
| Cliente | instalar, clientes | dueños, PM, subs (403) | ✅ |
| Vendedor | instalar, clientes | dueños, PM, subs (403) | ✅ |
| Sin entrar | instalar | los demás (401) | ✅ |

Se probó en los dos idiomas y con los 3 tipos de archivo (video, portada, texto). También en el navegador con la demo: cliente, sub, PM y dueño ven solo lo suyo y el reproductor salta de escena y cambia la velocidad.
Todas las pruebas de la app pasan menos las 3 de siempre que dependen de la hora del servidor (no tienen que ver con esto).

## Lo que no hice o necesita decisión de los dueños
1. **Botón "?"**: hoy abre la Ayuda de la pantalla donde está (con sus preguntas). No lo cambié para que abra directo un video, porque se perderían esas preguntas y las instrucciones dicen "no arranca solo". En su lugar, el video de su papel sale **primero y grande** arriba en Ayuda. ¿Así está bien?
2. **Vendedores**: las instrucciones no dicen qué ven. Les dejé instalar + clientes (para enseñárselo a un cliente). ¿Les quito el de clientes?
3. **PM y el video de clientes**: antes el PM también veía el de clientes; ahora, como dicen las instrucciones, solo instalar + PM.
4. **WhatsApp**: el botón de mandar video solo sale en "instalar", porque los demás piden entrar a la app.
5. **Guardar videos en el teléfono sin internet** (opcional): no lo hice; pesan mucho para guardarlos solos.
6. El video de dueños en inglés va un poco más lento (lo avisó Grok). Si lo quieren más rápido, hay que pedirle otro audio a Grok; no lo aceleré.
7. La app pesa más: los 10 videos suman unos 85 MB (el de dueños es de 13–14 minutos).
