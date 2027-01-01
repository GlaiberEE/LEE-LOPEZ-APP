# REPORTE v2.50.0: "Juntar repetidos"

Base: v2.49.0. Es una versión menor nueva. No se tocó producción, no hubo cambios a la base de datos y todo se probó solo con datos de ejemplo.

## Lo que pidió
"Sí" al botón "Juntar repetidos": que cuando el mismo sub está dos veces en una obra y **los dos renglones tienen cosas**, la app los junte en uno, con la aprobación de los dos dueños.

## Cómo funciona
1. En **Subcontratistas**, un renglón marcado "⚠ Repetido" que tiene cosas registradas trae el botón **"Juntar repetidos"**. Si no tiene nada, sigue saliendo "Quitar repetido".
2. Se abre una ventana:
   - arriba, "Este renglón", con su oficio, lo acordado y lo pagado;
   - abajo, **"Renglón que se queda"**, con los demás renglones de la misma persona.
3. Al tocar **Juntar**:
   - Pide el motivo.
   - **Con dos dueños, queda esperando al otro**: le llega en "Por revisar" y no se mueve nada hasta que lo apruebe.
   - Con un solo dueño, se hace de una vez.
4. Al aprobarse:
   - **Los pagos, invoices y estimados, gastos y compras** del renglón repetido pasan al renglón que se queda.
   - **Lo acordado se suma.**
   - Si al que se queda le faltaba el usuario de la app o la partida, toma los del otro.
   - El renglón repetido se quita.
5. **No cambia ningún monto ni fecha.** Solo cambia en qué renglón de la misma persona cuentan. En la bitácora queda el renglón quitado completo, con cuántos pagos, documentos y gastos se movieron.

## Protecciones
- Solo junta renglones de **la misma persona** (mismo nombre o mismo usuario). Si escoge a otra persona, lo rechaza de una vez, antes de pedirle la aprobación al otro dueño.
- Dos usuarios distintos de la app nunca se juntan.
- No junta si algún pago o gasto del renglón está en un **periodo cerrado**.
- Solo los dueños. El PM, la oficina y los agentes no pueden.

## Pruebas
- `test/v249-sub-not-twice.test.js` (ahora 5 pruebas). Agregué la de juntar:
  - pagos en un renglón y el invoice en el otro → quedan en uno solo;
  - lo acordado se suma;
  - el total de gastos y pagos de la obra queda **igual**;
  - queda en la bitácora;
  - con dos dueños espera al otro y se aplica cuando lo aprueba;
  - una persona distinta se rechaza.
- **Resultado: 343 pasan, 0 fallan.**
- Navegador (demo, con dos dueños): un repetido de Pedro con $800 acordados y un pago de $300 se mandó a juntar, Jack lo aprobó, y quedó **un solo renglón**: lo acordado pasó de $4,500 a $5,300 y los dos pagos quedaron juntos.

## Para su caso (Salomón)
1. Abran la obra → Subcontratistas.
2. En el renglón repetido de Salomón, toquen **"Juntar repetidos"**.
3. Escojan como **"Renglón que se queda"** el que tiene su **usuario de la app**, para que siga viendo la obra y mandando sus invoices.
4. Escriban el motivo y el otro dueño lo aprueba en "Por revisar".
