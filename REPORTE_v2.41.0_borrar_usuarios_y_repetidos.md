# REPORTE v2.41.0 — Borrar usuarios y encontrar repetidos

Fecha: 2026-12-09 · Base: v2.40.1 · Esquema sin cambios (sigue '48', no hay migración)

## Por qué
Glaiber pidió poder borrar usuarios y vio usuarios repetidos que él no creó.
- En los datos de prueba, los 13 "Carlos Ruiz" los dejó un script de grabación de los tutoriales (crea a "Carlos Ruiz" cada vez que corre). Ese script no corre en Render.
- En producción no puedo ver la base, así que no sé de dónde vienen los repetidos. Ahora la app los marca para que se encuentren y se limpien, y frena que se cree a alguien con un nombre que ya existe sin preguntar.

## Qué hace
1. **🗑 en Equipo** (`DELETE /api/users/:id`, archivo nuevo `lib/userdel.js`):
   - Solo lo puede usar un dueño de verdad. PM, oficina, contadora, agentes y subs reciben 403.
   - No se borra a uno mismo, a un dueño ni a un agente. Al dueño se le quita el acceso, y eso ya requiere a los dos dueños.
   - **Solo se borra a quien nunca se usó.** La app revisa todas las tablas que apuntan a usuarios (75 llaves foráneas y 6 columnas sin llave). Si la persona tiene obras, tareas, gastos, horas, pagos, fotos, mensajes, firmas o cambios registrados, contesta 409 y no borra nada. La pantalla ofrece "Quitar acceso" (el mismo `active=false` de antes).
   - Al borrar solo se limpia lo de sesión: sesiones, suscripciones push, notificaciones y "leídos". La solicitud de acceso se queda, solo sin el enlace al usuario.
   - Cada borrado queda en `audit_log` (acción 'borrar', entidad 'usuario').
2. **Repetidos:**
   - En la lista salen con "⚠️ ¿Repetido?" los que tienen el mismo nombre (sin acentos ni mayúsculas) o el mismo teléfono (últimos 10 dígitos). Arriba de la lista hay un aviso.
   - `GET /api/users` ahora trae `in_use` para el dueño. Con eso sale "nunca se usó" junto al nombre. El PM no recibe ese dato.
3. **Crear un usuario con un nombre que ya existe** → 409 "¿Es otra persona?". La pantalla pregunta y, si el dueño confirma, se crea (`confirm_same`).
   - El mismo teléfono **no** frena la creación, porque una cuadrilla o la oficina pueden compartir número. Además, varias pruebas existentes crean a todos con el mismo teléfono, y no las cambié.
4. Los que no tienen acceso ya no salen en la lista. Hay una casilla "Ver también a los que no tienen acceso (N)".

## Archivos
- Nuevo: `lib/userdel.js`, `test/v241-users-delete.test.js` (5 pruebas).
- Cambiados:
  - `lib/api.js`: rutas registradas, `in_use`, aviso de nombre repetido.
  - `lib/i18n.js`: mensajes del servidor en inglés.
  - `public/app.js`: `viewUsers`, `userDupGroups`, `newUserDialog`.
  - `public/i18n.js`, `public/help.js`, `lib/releases.js`, `LEEME.md`, `package.json`.

## Lo que no cambió
- No se aflojó ningún permiso ni validación. No se borra ningún registro histórico.
- No se cambió ninguna prueba existente.

## Pruebas
- `node --test test/*.test.js`: pasan 287 y falla 1. Es la conocida "reporte diario del PM", que tiene la fecha fija 2026-11-30.
- En el navegador, con los datos demo (los respaldé y los restauré):
  - El aviso de repetidos sale en computadora y en celular.
  - Se borró un "Carlos Ruiz" que nunca se usó.
  - Pedro (tiene historial) muestra "Quitar acceso" y no se borró.
  - No hubo errores en la consola.
