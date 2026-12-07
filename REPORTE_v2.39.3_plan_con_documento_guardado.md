# Reporte v2.39.3: el plan de trabajo puede usar un documento ya guardado en la obra

**Lo que pidió:** al hacer el plan de trabajo, poder escoger el invoice o estimado que ya se guardó en la app, en vez de tener que volver a subirlo.

**Qué cambié**
- **Pantalla (`public/app2.js`, ventana "Plantilla o AI"):**
  - Hay una lista nueva: **"Usar un documento que ya está en la obra"**.
  - Muestra los PDF y fotos de la obra (estimados, invoices, contratos, planos, otros), con un ícono por tipo.
  - Primero salen estimados e invoices. Si hay uno, viene marcado solo.
  - Abajo sigue "…o suba otro (PDF o foto)". Si se sube un archivo, ese manda.
- **Servidor (`lib/plan.js`):** `POST /api/jobs/:id/plan/draft` acepta `doc_id`.
  - Lee el archivo guardado del disco.
  - Solo lo usa si el documento es de esa misma obra y es PDF o foto. Si no, responde 404.
  - Tope de 10 MB para mandarlo a la AI.
  - La regla de quién puede hacer planes no cambió: dueños, y PMs en sus obras.
- **Ayuda:** una línea nueva en el tema de tareas y plan, en español e inglés.
- **Novedades:** 2.39.3. También se actualizaron LEEME y package.json.

**Sin cambios:** base de datos, permisos, el costo de la AI (se lee el mismo documento una vez) y los planes con plantilla.

**Pruebas**
- Nueva prueba en `test/v2.test.js`:
  - la AI recibe exactamente el PDF guardado;
  - un documento de otra obra da 404.
- En el navegador: la lista muestra "🧾 Estimado 1043" ya marcado, "💵 Invoice INV-1043" y "📐 Planos…".
- Resultado: 273 de 274 pasan. Falla solo la prueba vieja de la fecha fija 2026-11-30.

**Lo que vi y no cambié**
- La lista de documentos y el campo para subir archivo se ven aunque en "Partir de" se escoja una plantilla. En ese caso no se usan, igual que ya pasaba con el campo de subir.
