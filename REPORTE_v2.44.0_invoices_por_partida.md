# REPORTE v2.44.0: invoices de subs repartidos por partida

Base: v2.43.0. Versión menor nueva. No se tocó producción (v2.39.3 en vivo). Todo se probó solo con datos de ejemplo.

## El problema
Cuando se aprobaba un invoice de un sub, todo el costo caía en **una sola partida**: la del sub. Si el invoice cubría varias partidas (por ejemplo patio cover + pergola + trim), las otras partidas se veían sin gasto y el margen de cada una salía mal.

## Lo que cambia
1. **Al revisar el invoice** (dueño): sale la sección **Partidas**. Cada renglón del invoice trae un selector de partida (por defecto, la partida del sub, como antes). Abajo se ve en vivo cuánto va a cada partida y si **suma el total del invoice** (✓).
2. **Al aprobar**: se crea **un gasto por partida** (categoría subcontratistas, con el sub). Las partes siempre suman exactamente el total. El gasto principal (el más grande) sigue siendo "el gasto del invoice".
3. **Invoices ya aprobados**: se abren y se toca **"Guardar partidas"**. Solo cambia la partida, **nunca el total**. Queda en el historial del invoice ("Repartido entre partidas") y en la bitácora. Si la fecha está en un **periodo cerrado**, no se deja (423).
4. **Correcciones**: si se corrige el monto, la diferencia va al gasto principal y las partes siguen sumando el nuevo total. Si el nuevo total es menor que las otras partes, todo regresa a una sola parte (nunca un gasto negativo) y se puede volver a repartir.
5. **Cambiar la partida del sub** ya no deshace un invoice repartido: las partes guardan su partida.
6. Las partes de un invoice **no salen** en "Pagos sin ligar a un sub".

## Quién puede
- Repartir al aprobar: quien ya podía aprobar el invoice.
- Repartir un invoice ya aprobado: solo un dueño. PM, oficina, agentes y subs: no (403).
- El sub no ve dinero de la empresa ni escoge partidas.

## Base de datos (migración 049, aditiva y reversible)
- `expenses.doc_id` (nueva columna, opcional) + índice. Liga cada parte con su invoice.
- Los gastos viejos que ya eran "el gasto del invoice" quedan ligados a su invoice; **no se cambia ningún monto ni se borra nada**.
- `down()` quita el índice y la columna. Probado en la prueba nueva.
- schema_version: 48 → 49. **Al juntar la rama de descuentos (v2.36.0) su migración pasa a 050.**

## Pruebas
- Nueva: `test/v244-invoice-lines.test.js` (6 pruebas: reparto al aprobar, sumas exactas, partida de otra obra rechazada, sin escoger = como antes, repartir después, periodo cerrado, corrección, migración ida y vuelta).
- `test/schedule.test.js`: solo cambia la versión esperada del esquema (48 → 49).
- **Resultado: 313 pasan, 0 fallan.**
- Navegador (demo): invoice P-2044 de Pedro, $4,175 repartido en OK-01 $2,400 · CT-01 $1,350 · SP-01 $425; los gastos quedaron así en la base de datos. Sin errores en la página. Español e inglés.

## Cosas que vi y NO cambié
- Un **change order del cliente** (pestaña Cambios) sube el contrato pero **no se liga a ninguna partida** desde la pantalla (la columna `change_orders.line_id` existe, pero solo la llena el importador). Por eso un trabajo extra no aparece como partida para escoger en el invoice. Es una decisión suya (ver la propuesta en el chat).
- Repartir un invoice ya aprobado de más de $1,000 lo hace un dueño solo: no mueve dinero, solo la partida, y queda en la bitácora. Si prefiere que también lo apruebe el otro dueño, se agrega.
