# REPORTE v2.49.0: un sub ya no se repite en la obra

Base: v2.48.0. Es una versión menor nueva. No se tocó producción, no hubo cambios a la base de datos y todo se probó solo con datos de ejemplo.

## Lo que pasaba (lo reproduje)
1. Se agrega al sub en la pestaña Subcontratistas **solo con su nombre**, sin escoger su **"Usuario en la app"**, y con **$0** acordado.
2. El sub ve la obra (por ejemplo, porque tiene tareas asignadas) y manda su **invoice** desde su app, sin estimado.
3. Al aprobar el invoice, la app buscaba "el renglón de este usuario" en la obra. No lo encontraba, porque el renglón no estaba ligado a su usuario, y **creaba un segundo renglón** con el mismo nombre. Ese segundo renglón se quedaba con el invoice y con lo acordado.

Pasaba lo mismo al usar "Asignar por trade" con un sub que ya estaba en la obra solo con su nombre.

## Lo que cambia
1. **Ya no se crea el segundo renglón.** La app primero busca a la misma persona agregada solo con su nombre (mismo nombre, sin importar acentos, mayúsculas ni espacios) y le **pone su usuario de la app** a ese renglón. El invoice cae ahí. Queda anotado en la bitácora.
2. **Al agregar un sub que ya está en la obra:**
   - Si está solo con su nombre y usted lo agrega ahora con su usuario, la app le dice: *"ya está en esta obra, agregado solo con su nombre. Ábralo con ✎ y escoja su usuario"*. No crea otro.
   - Si ya está con el **mismo trade**, la app pregunta primero. Solo lo agrega si usted confirma que es otro contrato.
   - Con **otro trade**, lo agrega sin preguntar, porque es otro contrato y está bien (como Pedro con Carpintería y Electricidad).
3. **Los repetidos de antes** salen marcados **"⚠ Repetido"** en Subcontratistas, con lo que hay que hacer:
   - Si el renglón **no tiene nada registrado** (ni acordado, ni pagos, ni invoices, ni gastos), trae el botón **"Quitar repetido"**. Pide el motivo, como todo lo que se borra.
   - Si está **solo con su nombre**, dice que lo abra con ✎ y escoja su usuario.
   - La app **no junta ni borra nada sola**.

## Pruebas
- Nueva: `test/v249-sub-not-twice.test.js` (4 pruebas):
  - su caso exacto (agregado por nombre, $0, solo invoice): queda **un** renglón, ligado a su usuario, con el invoice;
  - agregarlo otra vez: por usuario → avisa ✎; mismo trade → pregunta; otro trade → sí;
  - un repetido de antes sale marcado, y el vacío se puede quitar.
- No se cambió ninguna prueba vieja. La de "sub con dos trades" sigue pasando sin tocarla.
- **Resultado: 342 pasan, 0 fallan.**
- Navegador (demo): un repetido de Pedro sale marcado, y el vacío trae "Quitar repetido". Sin errores.

## Cosas que vi y NO cambié
- **Si los dos renglones repetidos ya tienen cosas** (por ejemplo, pagos en uno y el invoice en el otro), la app los marca pero **no los junta**: juntarlos cambiaría registros que ya existen. Para ese caso hay dos opciones:
  - dejarlo así: las cuentas de la obra suman bien y solo se ve en dos renglones;
  - o que yo le haga una función "Juntar repetidos" que pase pagos, invoices y gastos de un renglón al otro, con aprobación de los dos dueños y registro en la bitácora. Dígame si la quiere.
- Para que no vuelva a pasar: **cuando el sub usa la app, al agregarlo escojan siempre su "Usuario en la app"**.
