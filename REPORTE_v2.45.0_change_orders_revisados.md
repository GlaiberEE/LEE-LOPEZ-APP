# REPORTE v2.45.0: change orders revisados por la compañía antes del cliente

Base: v2.44.0, que todavía no está en producción, así que este zip trae las dos versiones. Es una versión menor nueva. No se tocó producción. Todo se probó solo con datos de ejemplo.

## Lo que pidió
"El change order no debe ser aprobado por el cliente sin antes recibirlo la compañía, analizarlo y después pasarlo al cliente." Usted contestó "sí" a construirlo y "sí" a la segunda pregunta. **La tomé como la primera opción:** si un dueño autorizó al sub a empezar y el cliente no aprueba, la compañía sí le debe al sub (costo de la compañía). Si quería "por decidir", es un cambio chico.

## El flujo
1. **El sub manda su change order** desde la app (como ya funcionaba: tiene que venir de un estimado ya aceptado de ese sub). El cliente no ve nada.
2. **La compañía lo revisa.** En "Revisar change order" sale arriba **"📤 Change order para el cliente"**. Ahí se pone el precio para el cliente, la partida (por defecto una **partida nueva**) y el texto que ve el cliente. La app enseña el margen (sub / cliente / margen). Luego se toca **"Preparar change order para el cliente"**.
   - El change order del sub queda **esperando al cliente**: ya no se puede aceptar ni rechazar a mano, y no cuenta como "por revisar".
   - **"Solo aceptar (lo paga la compañía)"** sigue existiendo, como antes, para un extra que no se le cobra al cliente.
3. **En la pestaña Cambios** el change order nuevo sale **🔒 Interno: el cliente todavía no lo ve**. Un dueño toca **"📤 Mandar al cliente"**. Si es de **$1,000 o más**, se manda al otro dueño para que lo apruebe (pide el motivo, como los otros cambios de dinero). Un PM, la oficina, un agente o un sub no pueden mandarlo.
4. **El cliente lo ve y lo firma.** Al firmar:
   - el change order queda aprobado (sube el contrato),
   - se crea la **partida nueva** (código igual al del change order, p. ej. CO-04), que toma el precio y el costo del change order,
   - el change order del sub queda **aceptado solo** y lo acordado con el sub sube por su monto. Esto queda en la bitácora y al sub le llega un aviso.
5. **El sub manda su invoice** y, al revisarlo, ese renglón se pone en la partida CO-04 (lo de la v2.44.0).
6. **El cliente no lo aprueba** (un dueño lo marca como rechazado): el change order del sub queda rechazado y al sub le llega un aviso. No sube lo acordado y no se crea partida.
7. **Trabajo urgente:** **"▶ Dejar que el sub empiece antes de la firma"**. El change order del sub queda aceptado en ese momento, y si el cliente después no aprueba, se le sigue debiendo al sub (en la bitácora queda como costo de la compañía). Si lo del sub es de $1,000 o más, también lo aprueban los dos dueños.

Un change order que el dueño escribe a mano (no viene de un sub) sigue el mismo flujo: queda interno hasta que un dueño lo manda. Si se registra ya **aprobado** (firmado en papel), queda visible y aprobado como antes.

## Lo que el cliente ve
- Solo los change orders que ya se le mandaron: en su portal, en la firma, en sus cobros y en el PDF. Si intenta firmar uno interno, la app responde "no encontrado".
- Ve el precio, nunca el costo, igual que antes.

## También en esta versión: inspecciones que ya pasaron
En Permisos e inspecciones, lo terminado (inspecciones que pasaron y permisos aprobados que ya tienen sus inspecciones puestas) se va abajo a **"✅ Pasadas / aprobadas (N)"**, cerrado. Se abre con un toque. No se borra nada.

## Base de datos (migración 050, aditiva y reversible)
- Columnas nuevas en `change_orders`: `sent_at`, `sent_by`, `sub_doc_id`, `new_line`, `early_ok_at`, `early_ok_by`, y un índice.
- **Los change orders que ya existen se quedan visibles para el cliente** (a `sent_at` se le pone su fecha de aprobación o su fecha). Esto corre **una sola vez** y queda marcado en `meta.co_review_from`. No se cambia ningún monto ni se borra nada.
- `down()` quita las columnas, el índice y la marca. Probado.
- schema_version: 49 → 50. **Al juntar la rama de descuentos (v2.36.0), su migración pasa a 051.**

## Pruebas
- Nueva: `test/v245-change-order-review.test.js` (7 pruebas). Cubre: interno/mandado/firmado con partida nueva; del sub al cliente, con aceptación automática al firmar y el invoice del sub a esa partida; rechazo; empezar antes de la firma; dos dueños para $1,000 o más; migración de ida y vuelta.
- **Pruebas viejas cambiadas porque cambió la regla que usted pidió (no para que pasen):**
  - `test/phase4.test.js`: ahora manda los change orders al cliente antes de revisar lo que ve el cliente, y revisa que antes de mandarlos no los ve.
  - `test/pro.test.js`: antes de firmar, revisa que un change order no mandado no se puede firmar, y luego lo manda.
  - `test/schedule.test.js`: solo la versión del esquema (49 → 50).
- **Resultado: 320 pasan, 0 fallan.**
- Navegador (demo, en español): el change order de Pedro ($850 → cliente $1,450, margen $600) quedó como CO-04 interno. Con dos dueños, "Mandar al cliente" quedó esperando al otro dueño. Las inspecciones pasadas quedaron juntadas abajo. Sin errores en la página.

## Cosas que vi y NO cambié
- Un sub solo puede mandar un change order si tiene un **estimado aceptado** en esa obra (regla de antes). Si Salomón trabaja sin estimado, primero hay que tener uno. ¿Quiere permitir un change order sin estimado?
- En Cambios, "Esperando al cliente" también cuenta los internos que no se han mandado. Se puede separar en "Internos" y "Con el cliente".
- En la demo, el nombre de una reinspección sale con "Reinspection:" en inglés estando en español. Es un dato viejo de la demo; no lo toqué.
