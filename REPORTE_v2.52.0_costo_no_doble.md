# REPORTE v2.52.0: el costo de un sub ya no se cuenta dos veces

Base: v2.51.0. Es una versión menor nueva. No se tocó producción, no hubo cambios a la base de datos y todo se probó solo con datos de ejemplo.

## Lo que pasaba (su ejemplo de Antonio)
En Gastos salían dos veces $1,250 de Antonio Lopez: el **Invoice INV-0002** (31 dic, hecho por Jack a nombre del sub) y el **Pago por Zelle** (1 ene). Los gastos de la obra quedaban $1,250 más altos de lo real.

Reproduje cómo pasa:
1. Un invoice hecho "a nombre del sub" lo tiene que aprobar **el otro dueño**. Mientras no se aprueba, queda "por revisar".
2. Se registra el pago **antes** de que se apruebe el invoice. Como todavía no está aprobado, **no sale en "Aplicar a"**. El pago queda "al acuerdo de la obra" y crea su propio gasto.
3. Se aprueba el invoice y crea **otro** gasto por lo mismo.

## Lo que cambia
1. **Para arreglar lo que ya pasó:** un pago que probablemente es el pago de un invoice sale marcado **"⚠ ¿Contado dos veces?"**:
   - **En Gastos**, en el renglón del pago, con la explicación de dónde arreglarlo.
   - **En Subcontratistas**, en el pago, con el botón **"↪ Aplicar al invoice INV-0002"**. Al aplicarlo:
     - el pago pasa al invoice;
     - **se quita el gasto propio del pago**, porque el invoice ya es el gasto, así que el costo cuenta una sola vez;
     - lo pagado al sub **no cambia** y el invoice queda como pagado;
     - el comprobante sigue en el pago.
   - Lo aprueban **los dos dueños**, porque quita un gasto. En la bitácora queda completo el gasto que se quitó.
2. **Al aprobar un invoice**, si el sub ya tiene un pago sin invoice que lo cubre, la app pregunta: *"Antonio Lopez ya tiene un pago de $1,250 (1 ene) registrado sin invoice. ¿Fue el pago del invoice INV-0002?"*, con el botón "Sí, aplicarlo".
3. **Al registrar un pago:**
   - Si el sub tiene un invoice **esperando aprobación**, la ventana avisa: *"primero apruebe el invoice y luego páguelo"*.
   - Si tiene un invoice **aprobado con saldo**, "Aplicar a" ya lo trae escogido. Si de verdad es un pago al acuerdo, se cambia ahí.

## Otro error que encontré y corregí (de la v2.44)
Cuando un invoice se reparte en **varias partidas**, la revisión automática de pagos viejos, que corre al registrar o editar un gasto, tomaba las **partes extra** como si fueran pagos al sub.
- **No** sumaba gastos, pero hacía ver **más "pagado"** al sub de lo real.
- Ya no pasa.
- Los renglones de pago que se crearon así **se quitan solos** la primera vez que corre esta versión, cada uno anotado en la bitácora. Ninguno fue un pago de verdad: un pago de verdad sobre un invoice no tiene gasto propio, y uno al acuerdo tiene un gasto sin invoice.

## Pruebas
- Nueva: `test/v252-paid-twice.test.js` (4 pruebas):
  - el caso de Antonio paso a paso: invoice de Jack, pago antes de aprobar, gasto doble de $2,500, marcado, aplicado con los dos dueños, y queda en $1,250, pagado una vez y el invoice pagado;
  - protecciones: no se aplica a un invoice sin aprobar, ni un pago más grande que el saldo;
  - las partes de un invoice repartido ya no se toman como pagos.
- **Una prueba vieja con fecha fija se venció con el año nuevo**: `test/api.test.js` "cálculos de dinero" revisaba "retrabajo de este año" con un gasto de noviembre de 2026. La cambié para que use la fecha de hoy; lo que comprueba es igual. No tiene que ver con estos cambios.
- **Resultado: 350 pasan, 0 fallan.**
- Navegador (demo, su caso con Antonio Lopez):
  - al aprobar INV-0002, la app preguntó por el pago del 1 ene;
  - en Gastos y en Subcontratistas salió "⚠ ¿Contado dos veces?";
  - al aplicarlo y aprobarlo Jack, quedó **un solo gasto de $1,250**.
  - Sin errores.

## Para su caso real
1. Suban esta versión.
2. En la obra → **Subcontratistas** → el pago de $1,250 de Antonio del 1 ene → **"↪ Aplicar al invoice INV-0002"**.
3. Escriban el motivo, y el otro dueño lo aprueba en **"Por revisar"**.
4. Revisen los otros pagos marcados "⚠ ¿Contado dos veces?" en sus obras (en Gastos se ven rápido).

**Regla para adelante:** si el sub manda (o ustedes le hacen) un invoice, primero se aprueba el invoice y después se paga **aplicándolo a ese invoice**.
