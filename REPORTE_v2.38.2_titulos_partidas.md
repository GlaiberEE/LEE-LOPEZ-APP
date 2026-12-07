# Reporte v2.38.2: títulos de las partidas (line items) alineados

**El problema:** en la pestaña Partidas / Line items de la obra, los títulos de las columnas (Código, Partida, Cuadrilla, Vendido…) no quedaban arriba de su información.

**La causa:** una regla vieja de estilo, `.lines { display: flex; … }`. Es para los renglones de los invoices, pero también le tocaba a la tabla de partidas, que tiene la misma clase (`table.lines`). Al volverse flexible, la fila de títulos y la de datos calculaban sus anchos cada una por su lado. El problema viene desde las primeras versiones; no lo causó la 2.38.

**El arreglo (solo `public/app.css`):**
- `table.lines { display: table; width: 100%; }`
- El código de la partida y los títulos ya no se parten en dos renglones.
- Los renglones de los invoices (`div.lines`) quedan igual.

**Revisado:**
- En la computadora (1440 px) los títulos quedan arriba de su columna.
- En el teléfono (390 px) quedan alineados, y la tabla se desliza de lado como antes.

**Pruebas:** 265 de 266 pasan. Falla solo la misma prueba vieja que tiene escrita la fecha fija 2026-11-30.

**Sin cambios en:** servidor, base de datos, permisos ni dinero.
