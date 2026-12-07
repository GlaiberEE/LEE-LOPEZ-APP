# Reporte v2.39.2: escoger la compañía al entrar

**El problema:** al hacer log in, a Glaiber lo mandaba a JKL Homes y no a Elevated.

**Por qué pasaba (`server.js`)**
1. La compañía se escoge con la cookie `ee_co`, que es la última que se usó en ese aparato y dura 400 días. Si la última vez se cambió a JKL con 🏢 ▾, al volver a entrar abría JKL.
2. Si la contraseña fallaba en la compañía de la cookie, pero el usuario existía en la otra, la app intentaba entrar a la otra. Si ahí sí servía, lo metía sin avisar. Esto pasa, por ejemplo, cuando la contraseña se cambió en una sola compañía.

**Qué cambié**
- **Pantalla de entrada (`public/app.js`):**
  - Hay una lista nueva, **"Entrar a"**, con las compañías activas. Solo sale si hay más de una. Empieza marcada la última que se usó en ese aparato.
  - La compañía escogida se manda en `X-Company` solo en `/api/login`. El servidor ya aceptaba ese encabezado.
- **Servidor (`server.js`):**
  - Si el usuario **no existe** en la compañía escogida, lo manda a la otra, como antes. Así un sub que solo trabaja con JKL entra directo.
  - Si el usuario **sí existe** en la escogida y la contraseña está mal, responde 401 ("incorrecta") y ya no lo manda a la otra.
  - Al entrar bien, se guarda `ee_co` con esa compañía, para que el aparato la recuerde.
- **Ayuda:** una línea en Contraseña y seguridad, en español e inglés.
- **Novedades 2.39.2:** agregadas, igual que LEEME y package.json.

**Sin cambios:** base de datos, permisos y entrada en 2 pasos. También sigue igual que al entrar se abran las dos compañías a la vez cuando el usuario y la contraseña son los mismos en las dos.

**Pruebas**
- Nueva prueba en `test/v2.test.js`. Revisa que:
  - con la contraseña de JKL y la compañía Elevated escogida, sale 401 y no se abre JKL;
  - escogiendo JKL, entra a JKL y queda recordada;
  - escogiendo Elevated, entra a Elevated y queda recordada.
- La prueba de antes ("un sub que solo existe en JKL entra directo a JKL") sigue pasando.
- En el navegador: la pantalla de entrada muestra "Entrar a: Elevated Exteriors / JKL Homes".
- Resultado: 272 de 273 pasan. Falla solo la prueba vieja de la fecha fija 2026-11-30. Hoy pasaron las 3 que dependen del día de la semana.

**Detalle que no cambié:** el logo de la pantalla de entrada sigue siendo el de la compañía recordada, aunque se escoja la otra en la lista.
