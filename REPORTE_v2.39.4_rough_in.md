# Reporte v2.39.4: arreglos del rough-in

**Lo que reportó**
- Al marcar N/A o borrar los puntos del rough-in con la ✕, en cuanto borraba el último volvían a salir los tres puntos.
- En la captura, además, decía "✅ Ready to close" con 0/3 confirmados.

**Causas (`lib/roughin.js` y `public/app2.js`)**
1. **Los puntos volvían a salir.** `ensure()` llena la lista sugerida cuando la obra no tiene ningún punto. Al borrar el último, la lista quedaba vacía y la siguiente vez que se abría la obra se volvía a llenar.
2. **Decía "listo" con fotos pendientes.** El mensaje "Ya se puede cerrar" salía cuando ninguna tarea de cerrar estaba frenada. Eso también pasa cuando las tareas de cerrar ya se marcaron como hechas (por ejemplo, antes de que existiera la lista o con permiso de un dueño), aunque falten fotos.

**Arreglos**
1. **La lista ya no se vuelve a llenar.** Si en el historial de esa obra ya hay un "borrar" de rough-in, queda vacía a propósito y `ensure()` no la llena otra vez. No hay migración: se usa el historial (`audit_log`) que ya se escribía al borrar. Se pueden agregar puntos a mano con "+ Agregar".
2. **"Ya se puede cerrar" solo cuando de verdad se puede**, es decir, cuando hay tareas de cerrar abiertas y no falta ninguna foto.
   - Si las tareas de cerrar ya están hechas y faltan fotos, sale un aviso naranja: "Las tareas de cerrar ya se marcaron como hechas, pero faltan N fotos del rough-in".
3. **En el teléfono** los botones (Confirmar, N/A, ✕) van abajo del texto, para que el texto no quede apretado en una columna angosta.

**Sin cambios:** la regla de que no se cierra sin las fotos y sin pasar la inspección de rough, los permisos y la base de datos.

**Pruebas**
- Nueva prueba en `test/phase5.test.js`:
  - sale la lista sugerida;
  - se marca uno N/A y se borran todos;
  - la lista queda vacía y no vuelve a salir;
  - se puede agregar un punto a mano.
- En el navegador (teléfono): los renglones se ven completos y el aviso de "Frenadas" sale bien.
- Resultado: 274 de 275 pasan. Falla solo la prueba vieja de la fecha fija 2026-11-30.
