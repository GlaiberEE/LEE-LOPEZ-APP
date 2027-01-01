# REPORTE v2.51.0: avisos en el idioma de cada persona

Base: v2.50.0. Es una versión menor nueva. No se tocó producción, no hubo cambios a la base de datos, y se probó solo con datos de ejemplo y un traductor de prueba: no se mandó nada afuera.

## Lo que pasaba
"Las notificaciones llegan en español cuando deberían llegar en el idioma que el usuario tiene en la app." Había dos causas:
1. **El servidor no sabía el idioma de la persona.** Solo lo guardaba cuando la persona **tocaba el botón ES | EN**. Si alguien abría la app y salía en inglés porque así está su teléfono, pero nunca tocaba el botón, el servidor no lo sabía y mandaba los avisos en español, que es lo que hace cuando no sabe.
2. **El texto de adentro del aviso no se traducía.** Por ejemplo, en un aviso de "aprobar", el resumen de la solicitud ("Pago a Luis $1,200 por Zelle…", "Borrar pago a sub…") se quedaba como se escribió, aunque el título saliera en inglés. Lo mismo en las pantallas de solicitudes, como se ve en su captura.

## Lo que cambia
1. **Al abrir la app, si el servidor no tiene el idioma de la persona, la app se lo dice.** Desde ahí, sus avisos llegan en ese idioma. Si después toca ES | EN, se cambia como antes.
2. **Lo escrito dentro del aviso** (el resumen de una solicitud, el título de una tarea) **se traduce al idioma de quien lo recibe** antes de que le llegue al teléfono. Usa la misma traducción que la app ya usa para lo que escribe la gente, con la clave de Anthropic que ya está en Render.
   - Los nombres, números, montos y fechas no se tocan.
   - Si la traducción tarda más de 6 segundos o la clave no está, el aviso llega como estaba, para no atrasarlo.
3. **Las solicitudes entre dueños** ("Aprobar: lo pidió el otro dueño", "Mis solicitudes esperando al otro dueño" y las recientes) se ven en el idioma de quien las lee, **con el motivo también** (por ejemplo, "Double Entry"). La primera vez que una solicitud se ve en el otro idioma puede salir como se escribió, y ya traducida al volver a abrir la pantalla.

## Lo que no cambió
- Si el servidor no sabe el idioma de alguien que no ha abierto la app desde esta versión, sus avisos siguen saliendo en español, como antes. Al abrir la app una vez, se corrige solo.

## Pruebas
- Nueva: `test/v251-notice-language.test.js` (3 pruebas, con un traductor de prueba):
  - Jack en inglés recibe el aviso de "aprobar" con el resumen en inglés;
  - en su pantalla la solicitud sale en inglés;
  - Rob en español la ve como se escribió.
- No se cambió ninguna prueba vieja. Las 5 pruebas que esperan español cuando no se sabe el idioma siguen pasando sin tocarlas.
- **Resultado: 346 pasan, 0 fallan.**
- Navegador (demo): Jack, sin idioma guardado, abrió la app en un teléfono en inglés sin tocar ES | EN, y el servidor quedó con "en".

## Para que funcione
- Que **cada persona abra la app una vez** después de subir esta versión (Jack, los subs, todos). Con eso el servidor aprende su idioma.
- Si a alguien le llega en el idioma equivocado: que toque **ES | EN** en la app y escoja el suyo.
