# Reporte v2.38.3: poner cada sub en su trade desde la partida

**Lo que pidió:** poder agregar los subs a cada trade desde la partida (line item), para que sea más fácil y rápido.

**Qué cambié (solo pantalla):**
- `public/app2.js`, ventana de editar o crear partida: lista nueva con casillas **"Subs de esta partida"**, con todos los subs de la obra.
  - Los que ya están en esta partida salen marcados.
  - Si un sub está en otra partida, dice "· ahora en OK-01".
  - Al guardar se manda `PUT /api/subs/:id/line` solo para los subs que cambiaron: los marcados pasan a esta partida y los desmarcados quedan sin partida. También funciona al crear una partida nueva.
- `public/app.js`, pestaña Subcontratistas: al agregar o editar un sub hay una lista **"Partida / trade"**, que solo ven dueños y PMs.
  - Esto también arregla lo que le comenté antes: una vez puesto en una partida, el sub ya no se podía cambiar.

**Sin cambios en el servidor:**
- Se usa el mismo endpoint de siempre. Solo lo pueden usar dueños y PMs, y la partida tiene que ser de la misma obra.
- Lo que ya se le pagó al sub se mueve con él a la nueva partida, como ya pasaba antes.
- No cambió la base de datos, ni los permisos, ni las aprobaciones, ni el dinero.

**Traducciones, Ayuda y notas:**
- 5 textos nuevos traducidos al inglés.
- Una línea nueva en el tema de Subs de la Ayuda, en español e inglés.
- Novedades 2.38.3, LEEME y package.json actualizados.

**Probado en el navegador:**
- Pedro estaba en OK-01. Al marcarlo en CT-01, pasó a CT-01.
- Al quitarle la partida desde el sub, quedó en "Sin partida".
- Después dejé la demo como estaba.

**Pruebas:** ver el resultado abajo.
265 de 266 pasan; falla solo la misma prueba vieja con la fecha 2026-11-30 escrita fija.
