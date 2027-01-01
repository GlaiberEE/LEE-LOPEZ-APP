'use strict';
// Traduce al inglés los mensajes de error del servidor (escritos en español).
const MESSAGES = {
  'Este pago ya está en un invoice': 'This payment is already on an invoice',
  'Escoja un invoice aprobado de este sub': 'Choose an approved invoice of this sub',
  'Primero apruebe el invoice': 'Approve the invoice first',
  'Lo que falta del invoice es menos que este pago': 'The invoice balance is smaller than this payment',
  'Escoja el renglón que se queda': 'Choose the row that stays',
  'Estos dos renglones no son la misma persona': 'These two rows are not the same person',
  'No hay otro renglón de esta persona para juntar': 'There is no other row of this person to join',
  'Escoja una foto o PDF del comprobante de pago': 'Choose a photo or PDF of the proof of payment',
  'Este pago ya tiene 5 archivos': 'This payment already has 5 files',
  'Esa partida no es de esta obra.': 'That line item is not on this job',
  'Solo un change order pendiente se puede mandar al cliente': 'Only a pending change order can be sent to the client',
  'Este change order ya se mandó al cliente': 'This change order was already sent to the client',
  'Ponga el precio para el cliente antes de mandarlo': 'Enter the price for the client before sending it',
  'Solo un change order pendiente se puede autorizar para empezar': 'Only a pending change order can be authorized to start',
  'Ya estaba autorizado para empezar': 'It was already authorized to start',
  'Solo el change order de un sub se puede pasar al cliente': "Only a sub's change order can be passed to the client",
  'Este change order tiene una corrección esperando: termínela primero': 'This change order has a correction waiting: finish it first',
  'Ponga el precio para el cliente': 'Enter the price for the client',
  'Solo un invoice aprobado se puede repartir entre partidas': 'Only an approved invoice can be split across line items',
  'Este invoice tiene una corrección esperando: termínela primero': 'This invoice has a correction waiting: finish it first',
  'Registre el resultado de la inspección como Pasó en Permisos e inspecciones antes de cerrar esta tarea.': 'Record the city inspection result as Passed in Permits & Inspections before closing this task.',
  'Diga si la inspección pasó': 'Say whether the inspection passed',
  'Escoja de qué sub es este pago (o regístrelo en la pestaña Subs)': 'Pick which sub this payment is for (or record it in the Subs tab)',
  'Los pagos a subs se registran en la pestaña Subs (Pagar), para que cuenten para el sub y los autoricen los dos dueños': 'Payments to subs are recorded in the Subs tab (Pay), so they count for the sub and both owners approve them',
  'Solo un dueño o el PM registra el resultado de una inspección': 'Only an owner or the PM records the result of an inspection',
  'Esta inspección no pasó. Registre el resultado de la reinspección': 'This inspection did not pass. Record the result of the reinspection instead',
  'Ese gasto no es un pago a sub de esta obra, o ya está ligado': 'That expense is not a sub payment on this job, or it is already linked',
  'La fecha en que se terminó no puede ser en el futuro': 'The completion date cannot be in the future',
  'No autorizado': 'Not allowed',
  'Use una foto o un PDF': 'Use a photo or a PDF', 'El archivo es muy grande (máximo 8 MB)': 'The file is too large (8 MB max)', 'Valor inválido: tipo de waiver': 'Invalid value: waiver type', 'Valor inválido: tipo': 'Invalid value: type', 'No se pudo leer el archivo de Excel': 'Could not read the Excel file',
  'Categoría no permitida': 'Category not allowed',
  'Contraseña incorrecta': 'Wrong password',
  'Código incorrecto': 'Wrong code',
  'Código incorrecto. Revise la hora del teléfono.': "Wrong code. Check your phone's clock.",
  'Debe quedar al menos un dueño activo': 'At least one active owner is required',
  'Demasiados intentos. Espere 15 minutos.': 'Too many attempts. Wait 15 minutes.',
  'Teléfono inválido': 'Invalid phone number',
  'Conversación no encontrada': 'Conversation not found',
  'Los mensajes de texto no están configurados todavía (falta la cuenta de Twilio)': 'Texting is not set up yet (Twilio account missing)',
  'Esta persona no tiene un teléfono válido registrado': 'This person has no valid phone number on file',
  'No puede mandar textos a este número': 'You cannot text this number',
  'Escriba el mensaje': 'Write the message',
  'Grok no lee PDF: tome una foto del documento o llene los datos': 'Grok cannot read PDFs: take a photo of the document or fill in the data',
  'Google Drive no está conectado todavía': 'Google Drive is not connected yet',
  'No se encontró en Drive (¿la carpeta está compartida con la cuenta de la app?)': 'Not found in Drive (is the folder shared with the app account?)',
  'Ese archivo no es una hoja de cálculo': 'That file is not a spreadsheet',
  'Esa semana ya se marcó como pagada. Quite el pago en Nómina para corregir horas.': 'That week is already marked paid. Remove the payment in Payroll to fix hours.',
  'Más de 16 horas en una sola entrada: revise las horas': 'More than 16 hours in one entry: check the hours',
  'Trabajador no encontrado': 'Worker not found',
  'Esa semana ya está marcada como pagada': 'That week is already marked paid',
  'Tiene una entrada sin salida en esa semana: corríjala antes de pagar': 'There is an entry without clock-out that week: fix it before paying',
  'No hay horas en esa semana': 'No hours that week',
  'Ponga el pago por hora': 'Enter the hourly pay',
  'Horas inválidas': 'Invalid hours',
  'Multiplicador inválido': 'Invalid multiplier',
  'Agregue las partidas con su precio antes de mandar la propuesta': 'Add the line items with their price before sending the proposal',
  'La propuesta ya está firmada': 'The proposal is already signed',
  'Esta propuesta ya está firmada': 'This proposal is already signed',
  'Esta propuesta ya no se puede firmar': 'This proposal can no longer be signed',
  'Esta propuesta ya venció. Pídanos una nueva.': 'This proposal has expired. Ask us for a new one.',
  'Enlace no válido': 'Invalid link',
  'El calendario de pagos debe tener de 1 a 12 etapas': 'The payment schedule must have 1 to 12 stages',
  'Ya hay etapas facturadas: el calendario ya no se puede cambiar': 'Some stages are already invoiced: the schedule can no longer change',
  'Esta etapa ya está facturada': 'This stage is already invoiced',
  'Tarea no encontrada': 'Task not found',
  'Pago no encontrado': 'Payment not found',
  'Ese pago ya tiene su waiver': 'That payment already has its waiver',
  'Año inválido': 'Invalid year',
  'Mes inválido': 'Invalid month',
  'Escriba el monto': 'Enter the amount',
  'El cliente ya firmó la entrega': 'The client already signed the handover',
  'Termine primero todos los pendientes de la lista': 'Finish all items on the list first',
  'Todavía no se ha pedido la firma de entrega': 'The handover signature has not been requested yet',
  'La entrega ya está firmada': 'The handover is already signed',
  'Todavía hay pendientes en la lista': 'There are still items on the list',
  'El encargado de la obra tiene que ser un project manager o un dueño': 'The person in charge of the job must be a project manager or an owner', 'Solo puede cambiar sus propias fotos': 'You can only change your own photos', 'El libro no tiene la tab SCHEDULE': 'The workbook has no SCHEDULE tab', 'No se encontraron tareas. Copie la tab SCHEDULE con sus encabezados (TASK NAME…) o una tarea por renglón.': 'No tasks found. Copy the SCHEDULE tab with its headers (TASK NAME…) or one task per line.', 'Escoja las tareas que quiere quitar': 'Pick the tasks you want to remove', 'La plantilla no tiene tareas': 'The template has no tasks', 'No hay tareas que importar': 'There are no tasks to import', 'Escoja quién hace cada trade': 'Pick who does each trade', 'Trade desconocido': 'Unknown trade', 'Escriba la tienda o proveedor': 'Enter the store or vendor', 'Escriba el subtotal del ticket': 'Enter the ticket subtotal', 'Diga a qué obra va el ticket': 'Say which job the ticket goes to', 'Cada renglón necesita su monto': 'Each line needs its amount', 'Los pagos a subs se registran en Subcontratistas, no con un ticket': 'Sub payments are recorded in Subcontractors, not with a ticket', 'Partida no válida para esa obra': 'Invalid line item for that job', 'Solo los dueños registran gastos generales de la empresa': 'Only the owners record company overhead expenses', 'Un ticket solo personal no se registra': 'A ticket that is all personal is not recorded', 'Impuesto inválido (0% a 20%)': 'Invalid tax (0% to 20%)', 'Solo los dueños ven y registran gastos generales de la empresa': 'Only the owners see and record company overhead expenses', 'Este gasto viene de un ticket: para cambiar el monto, borre el ticket y regístrelo de nuevo': 'This expense comes from a ticket: to change the amount, delete the ticket and record it again', 'Este gasto viene de un ticket: borre el ticket completo': 'This expense comes from a ticket: delete the whole ticket', 'Esto solo lo pueden ver los dueños': 'Only the owners can see this', 'Escriba qué se compró': 'Write what was bought', 'Permiso no encontrado': 'Permit not found', 'Escoja las inspecciones que pidió la ciudad': 'Pick the inspections the city required', 'Escriba el nombre de la inspección': 'Enter the inspection name', 'Esa inspección ya está en la lista': 'That inspection is already on the list', 'Esa inspección no está en la lista': 'That inspection is not on the list', 'Solo el dueño o quien la agregó la puede quitar': 'Only the owner or whoever added it can remove it', 'El avance va de 0% a 100%': 'Progress goes from 0% to 100%', 'Usted ya lo autorizó; falta el otro dueño': 'You already approved it; the other owner still needs to', 'Tipo de documento inválido': 'Invalid document type', 'El invoice sale solo cuando se aprueba el estimado': 'The invoice is created when the estimate is approved', 'Archivo inválido (use PDF o foto)': 'Invalid file (use a PDF or photo)', 'El archivo es muy grande (máximo 25 MB)': 'The file is too large (25 MB max)', 'Un estimado aprobado o un invoice ya no se cambia. Si hay cambios, hagan un change order.': 'An approved estimate or an invoice can no longer be changed. For changes, make a change order.', 'Un estimado aprobado o un invoice no se borra': 'An approved estimate or an invoice cannot be deleted', 'Aprobar el estimado lo hace un dueño': 'An owner approves the estimate', 'Solo un estimado se aprueba': 'Only an estimate can be approved', 'Este estimado ya está aprobado': 'This estimate is already approved', 'Escriba el monto del estimado antes de aprobarlo': 'Enter the estimate amount before approving it', 'El scope es para los subs: quite los precios y montos': 'The scope is for subs: remove prices and amounts', 'Esto solo lo pueden cambiar los dueños': 'Only the owners can change this', 'Monto inválido': 'Invalid amount', 'Ya hay un change order con ese código en esta obra': 'There is already a change order with that code on this job', 'Este change order ya está facturado: anule el invoice antes de cambiar el monto o el estado': 'This change order is already invoiced: void the invoice before changing the amount or status', 'Este change order ya está facturado: anule el invoice antes de borrarlo': 'This change order is already invoiced: void the invoice before deleting it', 'Tiene pagos del cliente aplicados; bórrelos primero': 'It has client payments applied; delete them first', 'Ese change order no es de esta obra o no está aprobado': 'That change order is not from this job or is not approved', 'Solo un change order aprobado se factura': 'Only an approved change order can be invoiced', 'Este change order no tiene monto a cobrar': 'This change order has no amount to bill', 'Este change order ya está facturado': 'This change order is already invoiced', 'Este change order no está facturado': 'This change order is not invoiced', 'Esta inspección ya pasó': 'This inspection already passed', 'Esta inspección ya tiene resultado (no pasó); use su reinspección': 'This inspection already has a result (failed); use its reinspection', 'Escoja si pasó o no pasó': 'Choose pass or fail', 'Escriba por qué no pasó (lo que dijo el inspector)': 'Write why it failed (what the inspector said)', 'Escriba qué hay que confirmar': 'Write what needs to be confirmed', 'Esto lo confirma quien hace ese trade': 'This is confirmed by whoever does that trade', 'Tome o escoja la foto de cómo quedó: sin foto no se confirma': 'Take or pick a photo of how it was left: no photo, no confirmation', 'Escriba por qué no aplica': 'Write why it does not apply', 'Este trabajo ya no está en la fila de espera': 'This job is no longer in the waiting line', 'Este trabajo no tiene subs con usuario en la app para preguntarles': 'This job has no subs with an app user to ask', 'Conteste sí o no': 'Answer yes or no', 'Diga desde qué fecha sí puede': 'Say from what date you can', 'Esa fecha es antes de la que se le pidió: entonces sí puede': 'That date is before the one requested: then you can', 'Días inválidos': 'Invalid days', 'Etapas inválidas': 'Invalid stages', 'No puede armar el plan de esa persona': "You cannot build that person's plan", 'Escriba qué va a hacer': 'Write what will be done', 'Diga por qué no se pudo': 'Say why it could not be done', 'Lo que puso su jefe no se cambia; márquelo hecho o diga por qué no se pudo': 'What your boss added cannot be changed; mark it done or say why it could not be done', 'Lo que puso su jefe no se borra; márquelo hecho o diga por qué no se pudo': 'What your boss added cannot be deleted; mark it done or say why it could not be done', 'Estado inválido': 'Invalid status', 'Ese día todavía no llega': 'That day has not come yet', 'Ese día ya está cerrado; agregue una nota tardía': 'That day is already closed; add a late entry', 'Escriba la nota': 'Write the note', 'El día sigue abierto: use el reporte del día': 'The day is still open: use the daily report', 'La fecha de inicio no puede ser después del final': 'The start date cannot be after the end date', 'Ese permiso no es para este puesto': 'That permission is not for this position', 'Esto no es parte de su puesto': 'This is not part of your position', 'Un reembolso a su nombre lo registra un dueño': 'A reimbursement in your own name must be recorded by an owner', 'Un ticket repetido solo lo puede guardar un dueño': 'Only an owner can save a duplicate receipt', 'El reporte del día lo escribe el encargado de cuadrilla': 'The daily report is written by the crew lead', 'Los papeles de la compañía los manejan los dueños y la oficina': 'Company documents are managed by the owners and the office admin', 'Solo un dueño borra un papel de la compañía': 'Only an owner can delete a company document', 'Escriba el nombre del documento': 'Write the document name', 'Las plantillas las cambian los dueños': 'Templates are changed by the owners', 'Escriba el texto de la plantilla': 'Write the template text', 'Plantilla inválida': 'Invalid template', 'Escoja el change order': 'Choose the change order', 'La garantía empieza cuando la obra se termina: ponga la fecha en que se terminó': 'The warranty starts when the job is completed: enter the completion date', 'Marcar el contrato como firmado lo hace un dueño': 'Marking the contract as signed is done by an owner', 'Solo un contrato, change order o garantía se marca firmado': 'Only a contract, change order or warranty can be marked signed', 'Ya está marcado como firmado': 'It is already marked as signed', 'Escriba qué es (por ejemplo, Calentador)': 'Write what it is (for example, Heater)', 'Ponga hasta cuándo es la garantía (o el inicio y los años)': 'Enter when the warranty ends (or the start date and the years)', 'Solo un dueño borra una garantía': 'Only an owner can delete a warranty', 'La hora la cambian los dueños': 'The time is changed by the owners', 'Ponga una hora de la mañana, por ejemplo 06:30': 'Enter a morning time, for example 06:30', 'Ese borrador ya no está pendiente': 'That draft is no longer pending', 'Las conexiones las manejan los dueños': 'Connections are managed by the owners', 'Evento desconocido': 'Unknown event', 'Ponga una dirección https válida (no se permiten direcciones internas)': 'Enter a valid https address (internal addresses are not allowed)', 'Mes inválido (AAAA-MM)': 'Invalid month (YYYY-MM)', 'Esto solo lo pueden ver los dueños y la contadora': 'Only the owners and the accountant can see this', 'El inventario lo manejan los dueños y la oficina': 'The inventory is managed by the owners and the office admin', 'Escriba qué es': 'Write what it is', 'Categoría inválida': 'Invalid category', 'Ese gasto no existe': 'That expense does not exist', 'Ese gasto ya está en el inventario': 'That expense is already in the inventory', 'Escoja la obra': 'Choose the job', 'Escoja a dónde va': 'Choose where it goes', 'Esta herramienta está dada de baja': 'This tool is retired', 'El PM solo la mueve entre la bodega y sus obras': 'The PM only moves it between the yard and their jobs', 'Esa herramienta está en una obra que no es suya': 'That tool is at a job that is not yours', 'Dar de baja lo hacen los dueños y la oficina': 'Retiring is done by the owners and the office admin', 'Escriba por qué se da de baja': 'Write why it is being retired', 'Solo un dueño borra del inventario (o dé de baja la herramienta)': 'Only an owner can delete from the inventory (or retire the tool)', 'El archivo es muy grande (máximo 15 MB)': 'The file is too large (15 MB maximum)', 'El otro dueño está desactivado. Esto necesita su autorización: reactívenlo primero.': 'The other owner is deactivated. This needs their approval: reactivate them first.', 'Cada dueño cambia su propia contraseña': 'Each owner changes their own password', 'Escriba su código de 6 dígitos para autorizar': 'Enter your 6-digit code to approve', 'Para autorizar dinero, primero active la verificación en dos pasos en Mi cuenta.': 'To approve money, first turn on 2-step verification in My account.', 'Primero active su propia verificación en dos pasos.': 'First turn on your own 2-step verification.', 'Un agente no revisa gastos: lo hace una persona': 'An agent does not review expenses: a person does', 'Conteste las 5 preguntas con estrellas': 'Please answer the 5 star questions', 'Recomendación del 0 al 10': 'Recommendation from 0 to 10', 'Esta encuesta ya se contestó. ¡Gracias!': 'This survey was already answered. Thank you!', 'Las opiniones de los clientes solo las ven los dueños': 'Client feedback is only visible to the owners', 'Las listas solo las cambian los dueños': 'Only the owners change the lists', 'Lista no encontrada': 'List not found', 'Escriba el nombre': 'Enter the name', 'Ya hay una con ese nombre': 'There is already one with that name', 'Esta la necesita la app: se le puede cambiar el nombre, pero no esconder': 'The app needs this one: it can be renamed, but not hidden', 'Esa tarea no es de esta obra': 'That task is not from this job', 'Fecha inválida': 'Invalid date', 'Una selección aprobada solo la quita un dueño': 'Only an owner can remove an approved selection', 'Ya está aprobada. Para cambiarla, primero ábrala otra vez.': 'It is already approved. To change it, reopen it first.', 'Ese material no existe': 'That material does not exist', 'Escriba la opción o escoja un material': 'Type the option or pick a material', 'Esa opción ya está aprobada': 'That option is already approved', 'Esa opción no es de esta selección': 'That option is not from this selection', 'Escoja una opción o escriba lo que quiere': 'Pick an option or write what you want', 'Cambiar algo ya aprobado lo autoriza un dueño': 'Changing something already approved needs an owner', 'Primero hay que escoger': 'Something has to be chosen first', 'Diga cómo lo aprobó el cliente': 'Say how the client approved it', 'Un agente no escoge ni aprueba por el cliente': 'An agent does not choose or approve for the client', 'Ese project manager no tiene esta obra: asígnele la obra primero': 'That project manager does not have this job: assign the job to them first', 'No hay clave de AI en el servidor (ANTHROPIC_API_KEY o XAI_API_KEY).': 'There is no AI key on the server (ANTHROPIC_API_KEY or XAI_API_KEY).', 'Un agente no hace invoices a nombre de un sub: lo hace una persona': 'An agent does not make invoices on behalf of a sub: a person does', 'Esto solo lo pueden hacer los dueños, los PM, los vendedores y la oficina': 'Only the owners, PMs, salespeople and the office can do this', 'Escoja un sub de esta obra': 'Choose a sub from this job', 'Un invoice hecho a nombre de un sub lo aprueba un dueño': 'An invoice made on behalf of a sub is approved by an owner', 'Usted hizo este invoice a nombre del sub: lo tiene que aprobar el otro dueño': 'You made this invoice on behalf of the sub: the other owner has to approve it', 'El sub de este invoice ya no está en la obra': 'The sub on this invoice is no longer on the job', 'Este sub tiene invoices hechos a su nombre: no se puede borrar': 'This sub has invoices made in their name: it cannot be deleted', 'Este invoice se hizo a su nombre en la oficina. Si algo está mal, avísele a quien lo hizo.': 'This invoice was made in your name by the office. If something is wrong, let whoever made it know.', 'Gasto no encontrado': 'Expense not found', 'El respaldo en Google Drive no está configurado (faltan GOOGLE_SERVICE_ACCOUNT_JSON y GOOGLE_BACKUP_FOLDER_ID en Render)': 'The Google Drive backup is not set up (GOOGLE_SERVICE_ACCOUNT_JSON and GOOGLE_BACKUP_FOLDER_ID are missing in Render)', 'Suba el archivo .db que descargó de la app': 'Upload the .db file you downloaded from the app', 'El respaldo en Google Drive no está configurado': 'The Google Drive backup is not set up', 'El respaldo es demasiado grande para un solo archivo (más de 3.9 GB). Avísele a soporte.': 'The backup is too large for one file (over 3.9 GB). Tell support.', 'El archivo no es un respaldo válido (zip dañado)': 'The file is not a valid backup (damaged zip)', 'El archivo no es una base de datos de la app': 'The file is not an app database', 'La base de datos del respaldo está dañada': 'The backup database is damaged', 'Ese respaldo es de otra empresa: no se puede restaurar aquí': 'That backup belongs to the other company: it cannot be restored here', 'Ese respaldo no tiene usuarios: no se puede restaurar': 'That backup has no users: it cannot be restored', 'Copia no encontrada': 'Copy not found', 'Respaldo no encontrado': 'Backup not found', 'Ya se está haciendo un respaldo: espere unos minutos': 'A backup is already running: wait a few minutes', 'El archivo no es un respaldo completo de la app': 'The file is not a full app backup', 'Google no deja guardar en esa carpeta: tiene que estar en una UNIDAD COMPARTIDA (Shared Drive) y el robot de la app tiene que ser miembro con permiso de "Administrador de contenido".': 'Google does not allow saving in that folder: it must be in a SHARED DRIVE and the app robot must be a member with "Content manager" access.', 'No se encontró la carpeta de respaldos en Drive (o el robot de la app no es miembro de esa unidad compartida).': 'The backup folder was not found in Drive (or the app robot is not a member of that shared drive).', 'El robot de la app no tiene permiso en esa carpeta: agréguelo como "Administrador de contenido" de la unidad compartida.': 'The app robot has no access to that folder: add it as "Content manager" of the shared drive.', 'Eso ya está aprobado: si quiere cambiarlo, mándenos una pregunta': 'That is already approved: if you want to change it, send us a question', 'No tiene un proyecto activo': 'You have no active project', 'Escoja de qué trade es': 'Choose which trade it is for', 'Ese trade no es suyo en esta obra': 'That trade is not yours on this job', 'Para escanear tickets necesita estar en una obra. Pídale al dueño que lo agregue.': 'To scan receipts you need to be on a job. Ask the owner to add you.', 'Esa obra ya no está activa para usted': 'That job is no longer active for you', 'Parece que este ticket ya se registró o ya se escaneó. Revíselo; si de verdad es otro, guárdelo de todos modos.': 'This receipt seems to be already recorded or scanned. Check it; if it really is a different one, save it anyway.', 'Ese documento no está en esta obra': 'That document is not on this job', 'Ese documento es muy grande para leerlo con la AI (máximo 10 MB). Suba una foto o un PDF más chico.': 'That document is too large for the AI to read (10 MB max). Upload a smaller photo or PDF.', 'Este ticket ya se guardó como gasto: bórrelo desde los gastos de la obra': 'This receipt was already saved as an expense: delete it from the job expenses', 'Este ticket ya se descartó': 'This receipt was already discarded', 'Escriba el total del invoice': 'Enter the invoice total', 'Esto solo lo pueden hacer los dueños, los PM y la oficina': 'Only owners, PMs and the office can do this', 'Escriba qué es (por ejemplo, Stain del cielo)': 'Write what it is (for example, Ceiling stain)', 'Ese artículo ya está en la ficha': 'That item is already on the sheet', 'Solo puede cambiar lo que usted agregó': 'You can only change what you added', 'Solo puede borrar lo que usted agregó': 'You can only delete what you added', 'Solo un dueño puede borrar usuarios': 'Only an owner can delete users', 'No se puede borrar a usted mismo': 'You cannot delete yourself', 'Los agentes se quitan en Equipo → Agentes': 'Agents are removed in Team → Agents', 'A un dueño no se le borra: quítele el acceso (lo autoriza el otro dueño)': 'An owner is not deleted: remove their access (the other owner approves it)', 'Ese usuario no existe': 'That user does not exist', 'Ese project manager no lleva esta obra': 'That project manager does not handle this job', 'El responsable tiene que ser alguien de la empresa o un sub de la obra': 'The person in charge must be someone from the company or a sub on the job', 'Fecha límite no válida': 'Invalid due date',
  'Escriba su nombre': 'Enter your name', 'Escriba su teléfono': 'Enter your phone',
  'Código de instalación incorrecto': 'Wrong setup code',
  'El archivo no es una imagen válida': 'The file is not a valid image',
  'El monto debe ser mayor que cero': 'Amount must be greater than zero',
  'Ese usuario ya existe': 'That username already exists',
  'Imagen demasiado grande': 'Image too large',
  'Imagen inválida (use JPG, PNG o WEBP)': 'Invalid image (use JPG, PNG or WEBP)',
  'Inicie sesión': 'Please sign in',
  'La app ya está configurada': 'The app is already set up',
  'La configuración inicial solo se puede hacer desde la misma computadora': 'Initial setup can only be done on the same computer',
  'La contraseña actual no es correcta': 'Current password is not correct',
  'La contraseña debe tener al menos 10 caracteres': 'Password must be at least 10 characters',
  'La nueva contraseña debe tener al menos 10 caracteres': 'New password must be at least 10 characters',
  'La tarea no es de esta obra': 'That task is not part of this job',
  'No encontrado': 'Not found',
  'No tiene permiso': 'You do not have permission',
  'Obra no encontrada': 'Job not found',
  'Para borrar, escriba exactamente el nombre del cliente': 'To delete, type the client name exactly',
  'Solo puede actualizar sus propias tareas': 'You can only update your own tasks',
  'Solo puede borrar sus propias fotos': 'You can only delete your own photos',
  'Subcontratista no válido para esta obra': 'Subcontractor not valid for this job',
  'Tarea no encontrada': 'Task not found',
  'Tiene pagos registrados; bórrelos primero': 'There are payments recorded; delete them first',
  'Usuario no válido': 'Invalid user',
  'Usuario o contraseña incorrectos': 'Wrong username or password',
  'Usuario: solo letras, números, punto, guion (mínimo 3)': 'Username: letters, numbers, dot, dash only (min. 3)',
  'Usuario: solo letras, números, punto, guion': 'Username: letters, numbers, dot, dash only',
  'Ruta no encontrada': 'Route not found',
  'Origen no permitido': 'Origin not allowed',
  'Se requiere JSON': 'JSON required',
  'JSON inválido': 'Invalid JSON',
  'Error interno. Revise la ventana del servidor.': 'Internal error. Check the server window.',
  'Archivo demasiado grande': 'File too large',
  'Ponga la nueva fecha o avise al sub': 'Enter the new date or notify the sub',
  'Ponga la nueva fecha o asigne la tarea a alguien': 'Enter the new date or assign the task to someone',
  'La fecha de fin no puede ser antes del inicio': 'End date cannot be before the start date',
  'Aviso no encontrado': 'Notice not found',
  'Este aviso ya está cerrado': 'This notice is already closed',
  'La fecha está por definir: proponga la fecha en que puede regresar': 'The date is to be decided: propose the date you can come back',
  'Este aviso no tiene una fecha propuesta': 'This notice has no proposed date',
  'Archivo inválido (use foto o PDF)': 'Invalid file (use a photo or PDF)',
  'Agregue al menos un renglón': 'Add at least one line', 'Demasiados renglones': 'Too many lines',
  'El total debe ser mayor que cero': 'The total must be greater than zero',
  'Documento no encontrado': 'Document not found', 'La obra está cancelada': 'The job is cancelled',
  'Solo un estimado aceptado de esta obra se puede convertir en invoice': 'Only an accepted estimate for this job can be turned into an invoice',
  'Ya fue revisado: no se puede cambiar': 'Already reviewed: it can no longer be changed',
  'Ya fue revisado: no se puede retirar': 'Already reviewed: it can no longer be withdrawn',
  'Este documento ya fue revisado': 'This document was already reviewed',
  'Debe aceptar firmar electrónicamente': 'You must agree to sign electronically', 'Falta la firma': 'Signature missing',
  'Este estimado ya no se puede firmar': 'This estimate can no longer be signed', 'Este estimado ya está firmado': 'This estimate is already signed',
  'Change order no encontrado': 'Change order not found', 'Este change order ya está firmado': 'This change order is already signed',
  'El link debe empezar con https://': 'The link must start with https://', 'Ya tiene una entrada abierta: marque salida primero': 'You already clocked in: clock out first',
  'No tiene una entrada abierta': 'You are not clocked in', 'La salida debe ser después de la entrada': 'Clock-out must be after clock-in', 'Ubicación inválida': 'Invalid location',
  'Máximo 12 fotos por reporte': 'Maximum 12 photos per report', 'Escriba qué se hizo hoy o agregue fotos': 'Write what was done today or add photos',
  'Demasiadas solicitudes. Intente más tarde o llámenos.': 'Too many requests. Try later or call us.', 'Déjenos un teléfono o un email para contactarle': 'Leave a phone or email so we can contact you',
  'Email inválido': 'Invalid email', 'Suscripción inválida': 'Invalid subscription', 'Active primero las notificaciones en este teléfono': 'Turn on notifications on this phone first',
  'Capacidad inválida': 'Invalid capacity', 'El archivo está vacío': 'The file is empty', 'El archivo no tiene filas': 'The file has no rows',
  'Falta la columna de precio (precio / price)': 'Missing the price column (precio / price)', 'Falta una columna de fecha (fecha_prospecto o fecha_cierre)': 'Missing a date column (lead date or close date)',
  'Este invoice ya tiene pagos: para una diferencia, mande un invoice nuevo': 'This invoice already has payments: for a difference, send a new invoice',
  'El monto debe ser mayor a 0': 'The amount must be greater than 0', 'Ese invoice no es de este sub o no está aprobado': 'That invoice is not from this sub or is not approved',
  'Escriba el motivo del cambio': 'Write the reason for the change', 'Esta solicitud ya se decidió': 'This request was already decided',
  'El cambio lo tiene que autorizar el otro dueño': 'The other owner has to approve the change', 'Decisión inválida': 'Invalid decision',
  'El dueño que pidió el cambio ya no está activo': 'The owner who requested the change is no longer active',
  'Alguien cambió este registro mientras usted lo editaba. Cierre, recargue y vuelva a intentar.': 'Someone changed this record while you were editing it. Close, reload and try again.',
  'El registro cambió mientras esperaba la autorización, así que este cambio NO se aplicó. Pidan el cambio de nuevo con los datos actuales.': 'The record changed while waiting for approval, so this change was NOT applied. Request the change again with the current data.',
  'Cambio enviado al otro dueño para que lo autorice. No se aplica hasta que lo apruebe.': 'Change sent to the other owner for approval. It is not applied until they approve it.',
  'Esto solo lo pueden hacer los dueños': 'Only the owners can do this', 'Solo los dueños asignan project managers': 'Only the owners assign project managers',
  'No hay un dueño activo que pueda autorizar': 'There is no active owner who can approve', 'Nadie cambia sus propios límites': 'Nobody can change their own limits',
  'Ese project manager no existe': 'That project manager does not exist', 'Solo un sub o trabajador puede estar relacionado con un project manager': 'Only a sub or worker can be related to a project manager',
  'Los recibos son comprobantes: solo los dueños los borran': 'Receipts are proof: only the owners delete them',
  'Enviado a los dueños para que lo autoricen. No se aplica hasta que un dueño lo apruebe.': 'Sent to the owners for approval. It is not applied until an owner approves it.',
  'Caso no encontrado': 'Case not found', 'Ese sub no trabaja en esta obra': 'That sub does not work on this job',
  'Foto no encontrada en este caso': 'Photo not found in this case', 'Escriba un mensaje o agregue una foto': 'Write a message or add a photo',
  'Compartir fotos solo aplica a mensajes para el cliente': 'Sharing photos only applies to messages for the client',
  'Máximo 8 fotos por mensaje': 'Maximum 8 photos per message', 'Las fotos de un caso no se borran: son parte del historial': 'Case photos cannot be deleted: they are part of the record',
  'Ticket no encontrado': 'Ticket not found', 'Este ticket ya se guardó': 'This ticket was already saved',
  'Este ticket todavía no está guardado': 'This ticket is not saved yet',
  'Este ticket ya se guardó: bórrelo desde los gastos de la obra': "This ticket was already saved: delete it from the job's expenses",
  'No se pudo leer el ticket': 'Could not read the ticket',
  'Usted ya autorizó: falta el otro dueño': 'You already authorized: the other owner still needs to',
  'Usted ya aprobó: falta el otro dueño': 'You already approved: the other owner still needs to',
  'Un change order debe ser de un estimado aceptado': 'A change order must belong to an accepted estimate',
  'Solo se pide permiso para algo ya aceptado o aprobado': 'Permission is only requested for something already accepted or approved',
  'Ya pidió permiso: espere la respuesta del dueño': "You already asked for permission: wait for the owner's answer",
  'No hay una solicitud de permiso pendiente': 'There is no pending permission request',
  'Ya fue aceptado: para cambiarlo necesita la autorización de un dueño': 'Already accepted: an owner must authorize any change',
  'Este invoice ya está pagado: para una diferencia, mande un invoice nuevo': 'This invoice is already paid: for a difference, send a new invoice',
  'Solo un invoice aprobado se puede marcar como pagado': 'Only an approved invoice can be marked as paid',
  'Este gasto viene de un invoice aprobado del sub; no se puede borrar aquí': "This expense comes from a sub's approved invoice; it can't be deleted here",
  "Herramienta desconocida": "Unknown tool", "Esto no es parte de sus herramientas": "This is not part of your tools", "Esa persona no tiene la herramienta de ventas": "That person does not have the sales tool", "Este cliente ya no está en ventas": "This client is no longer in sales", "Solo los dueños asignan vendedor": "Only the owners assign a salesperson", "El próximo seguimiento no puede ser en el pasado": "The next follow-up cannot be in the past", "Escriba el monto del estimado": "Enter the estimate amount", "Fecha y hora inválidas": "Invalid date and time", "Solo puede agendar en su propia agenda": "You can only schedule in your own calendar", "Plantilla no encontrada": "Template not found", "El archivo del estimado debe ser PDF o foto": "The estimate file must be a PDF or photo", "Escriba la descripción del trabajo en la obra o suba el estimado (PDF o foto)": "Write the job description on the job or upload the estimate (PDF or photo)", "El plan no tiene tareas": "The plan has no tasks", "Sub no válido": "Invalid sub", "Color inválido (use #RRGGBB)": "Invalid color (use #RRGGBB)", "La foto debe ser JPG, PNG o WEBP": "The photo must be JPG, PNG or WEBP", "Foto demasiado grande": "Photo too large", "Ese material con ese color ya está en el catálogo": "That material in that color is already in the catalog", "Ese material ya se usó en obras: no se puede borrar (sí se puede editar)": "That material was already used on jobs: it can't be deleted (it can be edited)", "Material no encontrado": "Material not found", "Solo fotos de la obra pueden ir a la galería": "Only job photos can go to the gallery", "Esta tarea no tiene sub asignado": "This task has no sub assigned", "La nota se escribe el mismo día (o a más tardar al día siguiente)": "The note is written the same day (or the next day at the latest)", "Escriba qué hizo hoy": "Write what you did today", "Calificación de 1 a 5": "Rating from 1 to 5", "Podrá calificar cuando su proyecto esté terminado": "You can rate it when your project is finished",
  "La nueva contraseña debe ser diferente": "The new password must be different", "Primero cambie su contraseña temporal": "First change your temporary password", "Escriba su nombre, usuario o teléfono": "Enter your name, username or phone", "Esa persona está sin acceso: actívela primero en Equipo y accesos": "That person has no access: activate them first in Team and access", "Elija a qué persona le da el acceso": "Choose which person gets the access", "Su contraseña temporal ya venció. Pida una nueva desde “¿Olvidó su usuario o contraseña?”": "Your temporary password expired. Request a new one from “Forgot your username or password?”",
  "Llave inválida": "Invalid key", "Demasiadas peticiones. Espere un minuto.": "Too many requests. Wait a minute.", "Esta llave es solo de lectura": "This key is read-only", "Esa empresa ya tiene dueños": "That company already has owners", "Ya hay una partida con ese código en esta obra": "There is already a line item with that code on this job", "Esa partida no es de esta obra": "That line item is not from this job", "El reparto debe tener de 1 a 8 personas": "The split must have 1 to 8 people", "Porcentaje inválido": "Invalid percentage", "Los porcentajes deben sumar 100%": "Percentages must add up to 100%", "Suba el archivo de Excel (.xlsx)": "Upload the Excel file (.xlsx)", "Archivo de Excel demasiado grande": "Excel file too large", "No es un archivo de Excel (.xlsx). En Google Sheets: Archivo → Descargar → Microsoft Excel (.xlsx)": "Not an Excel file (.xlsx). In Google Sheets: File → Download → Microsoft Excel (.xlsx)", "Esa obra ya se importó. Bórrela primero si quiere importarla de nuevo.": "That job was already imported. Delete it first to import it again.", "El enlace debe empezar con https://": "The link must start with https://",
};
const PREFIXES = {
  'Google no aceptó la llave de la cuenta de servicio: ': 'Google did not accept the service account key: ',
  'Google Drive: ': 'Google Drive: ',
  'No se pudo mandar el texto: ': 'Could not send the text: ',
  'Cantidad inválida en el renglón ': 'Invalid quantity on line ',
  'Falta: ': 'Missing: ',
  'Fecha inválida: ': 'Invalid date: ',
  'El pago es mayor que lo que falta del invoice (': 'The payment is more than what is left on the invoice (',
  'Hora inválida: ': 'Invalid time: ',
  'Monto inválido: ': 'Invalid amount: ',
  'Valor inválido: ': 'Invalid value: ',
  'El monto no puede ser negativo: ': 'Amount cannot be negative: ',
};
const LABELS = { origen: 'source', salida: 'clock-out', 'monto del renglón': 'line amount', 'tipo de renglón': 'line type', 'fecha de reinspección': 'reinspection date', 'fecha de compra': 'purchase date', 'garantía': 'warranty', 'fecha de arranque': 'start date', 'plan de pago': 'payment plan', 'tipo de waiver': 'waiver type',
  'límite por gasto': 'limit per expense', 'límite al mes': 'monthly limit', 'fecha de cierre': 'closing date', 'forma de pago': 'payment method', 'monto': 'amount', 'nombre completo': 'full name', 'qué firma': 'what is signed', 'pago por hora': 'hourly pay', 'desde': 'from', 'hasta': 'to', 'qué exportar': 'what to export',
  'inicio de semana': 'week start', 'canal': 'channel', 'pendiente': 'item', 'tipo de waiver': 'waiver type', 'umbral': 'threshold', 'etapa': 'stage', 'semana': 'week',
  'de qué se trata': 'what it is about', 'la explicación': 'the explanation', 'la decisión': 'the decision', 'tipo': 'type', 'para quién': 'who it is for',
  'categoría': 'category', 'costo': 'cost', 'estado': 'status', 'fecha': 'date', 'idioma': 'language', 'monto': 'amount',
  'nombre del cliente': 'client name', 'nombre': 'name', 'precio cotizado': 'quoted price', 'precio': 'price',
  'qué cambió': 'what changed', 'qué se compró': 'what was bought', 'rol': 'role', 'tarea': 'task',
  'tipo de proyecto': 'project type', 'total acordado': 'agreed total', 'usuario': 'username',
  'fecha fin': 'end date', 'nueva fecha': 'new date', motivo: 'reason', respuesta: 'response', desde: 'from', hasta: 'to',
  'fecha en que puede regresar': 'date you can come back', mensaje: 'message',
  tipo: 'type', motivo: 'reason', 'fecha de pago': 'payment date', 'decisión': 'decision', 'fecha del gasto': 'expense date',
  start_date: 'start date', end_date: 'end date', completed_date: 'completion date', follow_up_date: 'follow-up date',
  "fecha de seguimiento": "follow-up date", "tipo de seguimiento": "follow-up type", "próximo seguimiento": "next follow-up", "monto del estimado": "estimate amount", "tipo de cita": "appointment type", "título": "title", "fecha de inicio": "start date", "nombre del material": "material name",
  "partida": "line item", "vendido": "sold", "costo estimado": "estimated cost", "problema": "issue",
};

// Old Spanish text (from before v2.42, or still in stored data) → English.
function legacyToEn(msg) {
  if (MESSAGES[msg]) return MESSAGES[msg];
  if (/^No se puede cerrar todavía\. Falta: /.test(msg)) return msg.replace('No se puede cerrar todavía. Falta:', 'Cannot close yet. Missing:').replace(/inspección: /g, 'inspection: ')
    .replace('Contactos (plugs) y switches en su lugar', 'Outlets (plugs) and switches in place').replace('Cajas de luces, abanicos y conduit', 'Light boxes, fans and conduit')
    .replace('Cables de bocinas, TV y bajo voltaje', 'Speaker, TV and low-voltage wiring').replace('Línea de gas y prueba de presión', 'Gas line and pressure test').replace('Plomería rough (agua y drenaje)', 'Rough plumbing (water and drain)');
  let m = /^Los renglones suman (\S+) y el subtotal del ticket es (\S+)$/.exec(msg);
  if (m) return `The lines add up to ${m[1]} and the ticket subtotal is ${m[2]}`;
  m = /^Ese ticket ya está registrado: (.*) del (\d{4}-\d{2}-\d{2})(?: por (\S+))?(.*)\.$/.exec(msg);
  if (m) return `That ticket is already recorded: ${m[1]} on ${m[2]}${m[3] ? ' for ' + m[3] : ''}${m[4]}.`;
  m = /^Parece repetido: ya hay un ticket de (.*) del (\d{4}-\d{2}-\d{2}) por (\S+)\./.exec(msg);
  if (m) return `Looks repeated: there is already a ticket from ${m[1]} on ${m[2]} for ${m[3]}. If it is a different ticket, confirm it.`;
  m = /^Ya hay alguien con ese nombre: (.*)\. ¿Es otra persona\?$/.exec(msg);
  if (m) return `There is already someone with that name: ${m[1]}. Is this a different person?`;
  m = /^No se puede borrar: ya tiene historial(?: \((.*)\))?\. /.exec(msg);
  if (m) { const W = { obras: 'jobs', tareas: 'tasks', 'subcontratos en obras': 'sub entries on jobs', gastos: 'expenses', 'fotos o archivos': 'photos or files', 'tickets escaneados': 'scanned receipts', horas: 'hours', pagos: 'payments', 'cambios registrados': 'logged changes', casos: 'cases', mensajes: 'messages', firmas: 'signatures', 'reportes del día': 'daily reports', 'nómina': 'payroll', recibos: 'receipts', citas: 'appointments', documentos: 'documents', 'plan de trabajo': 'work plan items' };
    const what = m[1] ? ' (' + m[1].replace(/(\d+) ([^,]+)/g, (_, n, w) => `${n} ${W[w.trim()] || w}`) + ')' : '';
    return `Cannot delete: they already have history${what}. To keep them from signing in or showing up in lists, remove their access.`; }
  const lk = /^Periodo cerrado hasta el (\d{4}-\d{2}-\d{2}):/.exec(msg);
  if (lk) return `Period closed through ${lk[1]}: nothing dated on or before it can be created, changed or deleted. To change it, reopen the period in My account.`;
  for (const [es, en] of Object.entries(PREFIXES)) {
    if (msg.startsWith(es)) {
      const label = msg.slice(es.length);
      const ln = /^(descripción del renglón|precio del renglón) (\d+)$/.exec(label);
      if (ln) return en + (ln[1] === 'precio del renglón' ? 'price on line ' : 'description on line ') + ln[2];
      return en + (LABELS[label] || label);
    }
  }
  return msg;
}

// ===== v2.42: server messages are written in English. Spanish users get them translated here. =====
const inv = o => { const r = {}; for (const [es, en] of Object.entries(o)) if (!(en in r)) r[en] = es; return r; };
const ES_MSG = inv(MESSAGES), ES_LABEL = inv(LABELS), ES_PREFIX = inv(PREFIXES);
const LINE_ES = { 'price on line ': 'precio del renglón ', 'description on line ': 'descripción del renglón ' };
const HIST_ES = { jobs: 'obras', tasks: 'tareas', 'sub entries on jobs': 'subcontratos en obras', expenses: 'gastos', 'photos or files': 'fotos o archivos', 'scanned receipts': 'tickets escaneados',
  hours: 'horas', payments: 'pagos', 'logged changes': 'cambios registrados', cases: 'casos', messages: 'mensajes', signatures: 'firmas', 'daily reports': 'reportes del día', payroll: 'nómina',
  receipts: 'recibos', appointments: 'citas', documents: 'documentos', 'work plan items': 'plan de trabajo' };
function toEs(msg) {
  if (ES_MSG[msg]) return ES_MSG[msg];
  let m = /^The lines add up to (\S+) and the ticket subtotal is (\S+)$/.exec(msg);
  if (m) return `Los renglones suman ${m[1]} y el subtotal del ticket es ${m[2]}`;
  m = /^That ticket is already recorded: (.*) on (\d{4}-\d{2}-\d{2})(?: for (\S+))?(.*)\.$/.exec(msg);
  if (m) return `Ese ticket ya está registrado: ${m[1]} del ${m[2]}${m[3] ? ' por ' + m[3] : ''}${m[4]}.`;
  m = /^Looks repeated: there is already a ticket from (.*) on (\d{4}-\d{2}-\d{2}) for (\S+)\./.exec(msg);
  if (m) return `Parece repetido: ya hay un ticket de ${m[1]} del ${m[2]} por ${m[3]}. Si es otro ticket, confírmelo.`;
  m = /^There is already someone with that name: (.*)\. Is this a different person\?$/.exec(msg);
  if (m) return `Ya hay alguien con ese nombre: ${m[1]}. ¿Es otra persona?`;
  m = /^Cannot delete: they already have history(?: \((.*)\))?\. /.exec(msg);
  if (m) { const what = m[1] ? ' (' + m[1].replace(/(\d+) ([^,]+)/g, (_, n, w) => `${n} ${HIST_ES[w.trim()] || w}`) + ')' : '';
    return `No se puede borrar: ya tiene historial${what}. Para que no entre ni salga en las listas, quítele el acceso.`; }
  m = /^Period closed through (\d{4}-\d{2}-\d{2}):/.exec(msg);
  if (m) return `Periodo cerrado hasta el ${m[1]}: no se puede crear, cambiar ni borrar nada con esa fecha o antes.`;
  m = /^(.+) is already on this job, added by name only\. Open it with ✎ and choose their app user instead of adding them again\.$/.exec(msg);
  if (m) return `${m[1]} ya está en esta obra, agregado solo con su nombre. Ábralo con ✎ y escoja su usuario de la app en vez de agregarlo otra vez.`;
  m = /^(.+) is already on this job\. Add them again only if it is a second contract \(another trade\)\.$/.exec(msg);
  if (m) return `${m[1]} ya está en esta obra. Agréguelo otra vez solo si es otro contrato (otro trade).`;
  m = /^This change order is waiting for the client \(([^)]+)\): it is decided when the client signs or turns it down$/.exec(msg);
  if (m) return `Este change order está esperando al cliente (${m[1]}): se decide cuando el cliente lo firme o lo rechace`;
  m = /^That line item is not on this job \(line (\d+)\)$/.exec(msg);
  if (m) return `Esa partida no es de esta obra (renglón ${m[1]})`;
  m = /^Maximum (\d+) photos per message$/.exec(msg);
  if (m) return `Máximo ${m[1]} fotos por mensaje`;
  for (const [en, es] of Object.entries(ES_PREFIX)) {
    if (msg.startsWith(en)) {
      const label = msg.slice(en.length);
      for (const [le, ls] of Object.entries(LINE_ES)) if (label.startsWith(le) && /^\d+$/.test(label.slice(le.length))) return es + ls + label.slice(le.length);
      return es + (ES_LABEL[label] || label);
    }
  }
  return msg;
}
// msg: English (or old Spanish). lang: who reads it.
function translateError(msg, lang) {
  if (typeof msg !== 'string') return msg;
  return lang === 'en' ? legacyToEn(msg) : toEs(msg);
}

module.exports = { translateError, toEs, legacyToEn, MESSAGES, PREFIXES, LABELS, ES_MSG };
