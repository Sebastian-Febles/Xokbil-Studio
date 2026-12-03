# Requisitos funcionales — Xokbil Studio

Este documento describe los casos de uso implementados en **Xokbil Studio**. Todos los permisos por rol se aplican en la base de datos (PostgreSQL / Supabase) y la interfaz refleja exactamente lo que cada rol puede operar.

## Roles del taller

| Código | Nombre en pantalla | Responsabilidad principal |
| --- | --- | --- |
| `admin` | Administración | Control completo del taller: ventas, pedidos, producción, inventario, compras, proveedores, gastos, reportes, precios, preferencias y consulta del equipo. |
| `counter` | Mostrador | Atención en tienda: punto de venta, ventas de mostrador, pedidos a medida, abonos, cotizaciones, clientes, cuentas por cobrar y consulta de productos/etiquetas. |
| `production` | Producción | Operación de taller: tablero de producción, fichas técnicas, descarga de `.DST`, consulta de materiales/bordados y entrada de prendas terminadas desde producción. |

---

## Casos de uso

### CU-01 · Inicio y cierre de sesión
- **Actor:** Cualquier persona del equipo del taller.
- **Rol:** `admin`, `counter`, `production`.
- **Flujo principal:**
  1. El usuario abre la aplicación e ingresa correo y contraseña.
  2. El sistema autentica contra Supabase Auth (`apis/auth.ts`) y consulta la membresía activa del usuario en `workshop_members` y `workshops`.
  3. Al validar la membresía, carga la pantalla de inicio y muestra solo las secciones permitidas para su rol.
  4. Al pulsar **Salir**, cierra la sesión en Supabase Auth y regresa a la pantalla de acceso.
- **Reglas:**
  - Las cuentas sin membresía en `workshop_members` no acceden a ninguna sección ni tabla del taller.
  - Los clientes anónimos no tienen permisos de lectura ni escritura en el esquema `public`.

### CU-02 · Consulta de acceso y cambio de contraseña
- **Actor:** Usuario autenticado.
- **Rol:** `admin`, `counter`, `production`.
- **Flujo principal:**
  1. Abre **Mi cuenta** (`/cuenta`) para ver su correo, rol asignado y nombre del taller.
  2. Para cambiar la contraseña, captura su contraseña actual, la nueva contraseña y su confirmación.
  3. El sistema verifica primero la contraseña actual reautenticando al usuario, aplica el cambio y cierra sesiones en otros dispositivos (`scope: 'others'`).
- **Reglas:**
  - La contraseña exige al menos 8 caracteres combinando letras y números (misma regla en web y en Supabase Auth).
  - La nueva contraseña no puede coincidir con la actual ni diferir de su confirmación.

### CU-03 · Panel de inicio y tareas pendientes
- **Actor:** Usuario autenticado.
- **Rol:** `admin`, `counter`, `production`.
- **Flujo principal:**
  1. Al entrar a `/` (**Inicio**), el sistema consulta el resumen operativo (`loadDashboardSnapshot` en `apis/reports.ts`) según el rol.
  2. Muestra indicadores clave (KPIs) y una lista de **tareas pendientes** priorizadas con enlace directo a la pantalla donde se atienden (pedidos listos con saldo, cotizaciones por vencer, inventario bajo mínimo, pedidos en producción).
  3. El total de pendientes se muestra como insignia numérica en la navegación (**Inicio**).
- **Reglas:**
  - Cada rol solo recibe los contadores y tareas que corresponden a sus permisos en la base de datos.

### CU-04 · Directorio de clientes y cuentas por cobrar
- **Actor:** Encargado de mostrador o administrador.
- **Rol:** `admin`, `counter`.
- **Flujo principal:**
  1. Abre **Clientes** (`/clientes`) para buscar por nombre o teléfono, dar de alta un nuevo cliente o consultar la ficha con su historial de pedidos y saldo.
  2. En la vista **Cuentas por cobrar** (`/clientes?vista=por-cobrar`), revisa clientes con pedidos confirmados que aún tienen saldo pendiente y navega al pedido para registrar un abono.
- **Reglas:**
  - El nombre del cliente es obligatorio.
  - El teléfono es opcional; si se captura, debe tener exactamente 10 dígitos y ser único dentro del taller.
  - `production` no tiene acceso a la tabla `customers`.

### CU-05 · Configuración de prenda a medida y confirmación de pedido
- **Actor:** Encargado de mostrador o administrador.
- **Rol:** `admin`, `counter`.
- **Flujo principal:**
  1. Abre **Nuevo pedido** (`/pedidos/configurador`) y opcionalmente parte de una plantilla (como **Clásica Tekit**).
  2. Recorre 4 pasos con vista paramétrica en vivo de la prenda: **Cliente y prenda**, **Confección y alforzas**, **Bordado** (hasta 6 zonas sin repetir, repeticiones y selección de un hilo por bloque de color del `.DST`) y **Precio y anticipo**.
  3. Al confirmar, `confirm_workshop_order` valida los datos, asigna el folio consecutivo `TK-AAAA-NNN` y crea en una sola transacción el pedido, la prenda, los bordados por zona, el anticipo (si existe), la orden de producción en etapa `pending` y la ficha técnica inicial.
- **Reglas:**
  - Cantidad y precio unitario deben ser mayores que cero; los importes se envían en centavos enteros.
  - El anticipo debe ser ≥ 0 y nunca mayor al total del pedido.
  - Cada grupo de alforzas admite hasta 3 decimales y un ancho total máximo de 16 cm.
  - Cada diseño con archivo `.DST` exige exactamente un hilo del taller por bloque de color, en orden de máquina.
  - La operación usa `p_request` (UUID) para garantizar idempotencia ante reintentos de red.

### CU-06 · Registro de abonos y liquidación de pedidos
- **Actor:** Encargado de mostrador o administrador.
- **Rol:** `admin`, `counter`.
- **Flujo principal:**
  1. Abre **Pedidos** (`/pedidos`), filtra por estado o por **Con saldo** y entra al detalle (`/pedidos/:id`).
  2. Captura el importe del abono (parcial o total) y confirma mediante `record_workshop_payment`.
  3. El saldo del pedido se actualiza inmediatamente; cuando llega a cero, el pedido queda elegible para entrega en producción.
- **Reglas:**
  - No se permiten abonos ≤ 0, superiores al saldo pendiente ni en pedidos ya liquidados o entregados.
  - Cada intento lleva un `p_request` único para evitar duplicados al reintentar.

### CU-07 · Cotizaciones a clientes o prospectos
- **Actor:** Encargado de mostrador o administrador.
- **Rol:** `admin`, `counter`.
- **Flujo principal:**
  1. Desde el configurador o desde **Pedidos → Cotizaciones** (`/pedidos?vista=cotizaciones`), calcula el precio sugerido usando la lista de precios del taller y los costos de tela (`get_workshop_quote_fabric_costs`).
  2. Guarda la cotización con `save_workshop_quote` para un cliente existente o un prospecto (nombre y teléfono de 10 dígitos), recibiendo un folio `COT-AAAA-NNN` con vigencia en días.
  3. Abre el detalle (`/cotizaciones/:folio`) para imprimir/guardar en A4, **cancelar** (`cancel_workshop_quote`) o **convertir a pedido** (creando cliente si era prospecto, confirmando el pedido y marcando la cotización con `accept_workshop_quote`).
- **Reglas:**
  - El desglose (`p_breakdown`) debe sumar exactamente el precio unitario en centavos.
  - Solo se pueden aceptar cotizaciones abiertas y vigentes; solo se pueden cancelar cotizaciones abiertas.
  - `save_workshop_quote` es idempotente mediante `p_request`.

### CU-08 · Tablero de producción y avance de etapas
- **Actor:** Responsable de producción o administrador.
- **Rol:** `admin`, `production`.
- **Flujo principal:**
  1. Abre **Producción** (`/produccion`) en vista de tablero o lista (preferencia recordada localmente).
  2. Consulta los pedidos confirmados mediante `workshop_production_board`, ordenados por etapa: **Pendiente** (`pending`) → **Corte** (`cutting`) → **Bordado** (`embroidery`) → **Confección** (`assembly`) → **Listo para entrega** (`ready`) → **Entregado** (`delivered`).
  3. Pulsa avanzar etapa; `advance_workshop_production` valida que la etapa esperada coincida con la actual y actualiza el estado.
- **Reglas:**
  - Bloqueo optimista: si otra cuenta avanzó la etapa antes, la operación se rechaza y pide recargar el tablero.
  - Bloqueo financiero: no se puede pasar de `ready` a `delivered` mientras el pedido tenga saldo pendiente (**Liquida el saldo antes de entregar.**).
  - `production` no tiene acceso a datos de clientes, pagos ni importes; solo recibe el indicador `delivery_ready`.

### CU-09 · Ficha técnica de producción y descarga de `.DST`
- **Actor:** Producción, Mostrador o Administración.
- **Rol:** `admin`, `counter`, `production`.
- **Flujo principal:**
  1. Abre **Producción → Fichas técnicas** (`/produccion?vista=fichas`) o entra directamente a `/fichas/:id`.
  2. Consulta la especificación congelada (`technical_sheets.snapshot`): prenda, talla, cantidad, tela, cuello, manga, bolsas, alforzas, bordados por zona, imagen de referencia, dibujo vectorial del `.DST` coloreado con los hilos aprobados, puntadas y orden de bloques con clave de hilo.
  3. Puede imprimir o guardar en PDF (formato A4 limpio sin navegación) y descargar el archivo `.DST` mediante URL firmada de 5 minutos.
- **Reglas:**
  - El snapshot conserva los datos exactos aprobados al confirmar el pedido aunque el catálogo cambie después.
  - Los enlaces firmados caducan a 1 hora para imágenes de referencia y 5 minutos para descargas `.DST`.

### CU-10 · Catálogo de telas, hilos, bordados y correcciones de existencia
- **Actor:** Administrador (edición) y Mostrador/Producción (consulta).
- **Rol:** `admin` (alta, corrección, color, archivos), `counter` y `production` (solo consulta y descarga de `.DST`).
- **Flujo principal:**
  1. Abre **Productos → Materiales** (`/inventario?tab=telas` o `hilos`) o **Bordados** (`/inventario?tab=bordados`).
  2. Administración da de alta telas (metros con hasta 3 decimales y costo por metro), hilos (carretes enteros) o diseños de bordado.
  3. Para cambiar nombre o existencia de telas e hilos, usa `correct_workshop_stock` indicando la existencia esperada, el nuevo valor y un motivo cuando cambia la existencia.
  4. Puede asignar color hexadecimal a telas e hilos (`set_workshop_material_color`) y subir o reemplazar la imagen de referencia (PNG/JPG/WebP ≤ 5 MB) y el archivo Tajima `.DST` (≤ 5 MB) de cada bordado.
  5. En **Productos → Ajustes de stock** (`/inventario?tab=ajustes`), Administración consulta la bitácora de altas y correcciones (`inventory_adjustments`).
- **Reglas:**
  - La existencia de telas e hilos nunca se edita directamente sobre la tabla; solo mediante `correct_workshop_stock` o compras (`register_workshop_purchase`), dejando rastro con autor, fecha y motivo.
  - Si el motivo es **Otro**, el detalle (hasta 200 caracteres) es obligatorio.
  - La clave (`code`) y el costo por metro no se editan desde la corrección de stock.
  - Al subir un `.DST`, el navegador lo decodifica para guardar puntadas, bloques de color y dimensiones en milímetros.

### CU-11 · Prendas terminadas, movimientos e impresión de etiquetas
- **Actor:** Administrador, Mostrador y Producción (según tipo de movimiento).
- **Rol:**
  - Alta de prenda terminada: `admin`.
  - Movimientos en `move_workshop_finished_stock`: `Venta` y `Devolución` (`admin`, `counter`); `Producción terminada` (`admin`, `production`); `Ajuste` (`admin`).
  - Consulta y etiquetas: `admin`, `counter`, `production`.
- **Flujo principal:**
  1. En **Productos → Prendas terminadas** (`/inventario?tab=prendas`), Administración crea prendas listas para venta con código único, tipo, talla, tela, cuello, manga, bordado opcional, precio unitario y foto opcional (`create_workshop_finished_garment`).
  2. Los usuarios autorizados registran entradas/salidas con bloqueo optimista sobre la existencia esperada (`move_workshop_finished_stock`).
  3. En **Productos → Etiquetas** (`/inventario?tab=etiquetas`), el usuario selecciona prendas y copias para generar códigos de barras **Code 128-B** e imprimir etiquetas térmicas de **50 × 30 mm**.
- **Reglas:**
  - La existencia nunca puede quedar negativa; si otra cuenta modificó la existencia antes, la base responde conflicto (`40001`).
  - El tipo `Ajuste` exige una nota obligatoria explicando el motivo.

### CU-12 · Punto de venta (POS) de mostrador
- **Actor:** Encargado de mostrador o administrador.
- **Rol:** `admin`, `counter`.
- **Flujo principal:**
  1. Abre **Nueva venta** (`/venta`).
  2. Agrega prendas terminadas buscando por código/nombre, escaneando con lector de códigos USB (modo teclado rápido) o usando el escáner con cámara trasera del dispositivo.
  3. Opcionalmente vincula un cliente, aplica un descuento en pesos y selecciona uno o hasta dos métodos de pago (**Efectivo**, **Tarjeta**, **Transferencia**); si incluye efectivo, captura el monto recibido para calcular el cambio.
  4. Al cobrar, `register_workshop_sale` verifica existencias con bloqueo optimista, descuenta inventario, registra movimientos y genera el folio consecutivo `V-AAAA-NNN`.
  5. Muestra el comprobante listo para impresión térmica de **80 mm**.
- **Reglas:**
  - Una venta admite entre 1 y 50 prendas distintas (sin duplicar prenda en dos líneas) y hasta 2 formas de pago.
  - La suma de los pagos debe coincidir exactamente con el total neto (subtotal − descuento).
  - El efectivo recibido solo aplica al método **Efectivo** y debe cubrir al menos su parte del pago.
  - Idempotente mediante `p_request`.

### CU-13 · Historial, reimpresión y cancelación de ventas de mostrador
- **Actor:** Encargado de mostrador (consulta/reimpresión) y administrador (cancelación).
- **Rol:** Consulta y reimpresión: `admin`, `counter`. Cancelación: `admin`.
- **Flujo principal:**
  1. Abre **Ventas** (`/ventas`) para filtrar ventas de mostrador por estado, método de pago o búsqueda de folio/cliente.
  2. Selecciona una venta para consultar su desglose y reimprimir el ticket de 80 mm.
  3. Administración puede cancelar una venta completada indicando un motivo (`cancel_workshop_sale`), lo que marca la venta como `cancelled` y devuelve automáticamente todas las piezas al inventario de prendas terminadas.
- **Reglas:**
  - El motivo de cancelación es obligatorio y admite hasta 200 caracteres.
  - No se puede cancelar una venta que ya fue cancelada.

### CU-14 · Proveedores y compras de materiales
- **Actor:** Administrador.
- **Rol:** `admin`.
- **Flujo principal:**
  1. En **Proveedores** (`/proveedores`), crea, edita o desactiva proveedores del taller mediante `save_workshop_supplier`.
  2. En **Compras** (`/compras`), selecciona un proveedor activo, agrega entre 1 y 50 líneas de telas (metros) o hilos (carretes) con su costo unitario y confirma mediante `register_workshop_purchase`.
  3. El sistema asigna folio `C-AAAA-NNN`, incrementa la existencia de cada material, actualiza el costo por metro de telas (si cambia) y anota automáticamente cada entrada en `inventory_adjustments` con motivo **Compra recibida**.
- **Reglas:**
  - Solo se permiten proveedores activos del mismo taller y materiales no repetidos por compra.
  - Las telas admiten hasta 3 decimales; los hilos requieren cantidades enteras.
  - Tanto `save_workshop_supplier` como `register_workshop_purchase` son idempotentes vía `p_request`.

### CU-15 · Gastos operativos del taller
- **Actor:** Administrador.
- **Rol:** `admin`.
- **Flujo principal:**
  1. Abre **Gastos** (`/gastos`) para consultar los gastos registrados, filtrarlos por categoría/periodo y ver su total.
  2. Registra un nuevo gasto con categoría, importe en centavos, fecha, método de pago y nota (`record_workshop_expense`).
  3. Puede eliminar un gasto registrado por error (`delete_workshop_expense`).
- **Reglas:**
  - La categoría **Otro** exige una nota obligatoria.
  - Ambos movimientos son idempotentes mediante `p_request`.

### CU-16 · Reportes financieros, operativos y corte del día
- **Actor:** Administrador.
- **Rol:** `admin`.
- **Flujo principal:**
  1. Abre **Reportes** (`/reportes`) y elige un rango de fechas (hoy, semana, mes o personalizado hasta 366 días).
  2. Consulta el resumen consolidado de `workshop_report`: ingresos totales (ventas de mostrador + abonos/anticipos de pedidos), compras, gastos, utilidad aproximada, ingresos diarios por método de pago, piezas vendidas por prenda, pedidos por etapa, top 5 bordados más pedidos, compras y gastos por categoría y antigüedad de cuentas por cobrar (0–15, 16–30 y >30 días).
  3. Puede exportar los datos del periodo en CSV (protegido contra inyección de fórmulas en `front/src/domain/csv.ts`) o imprimir el corte del día.
- **Reglas:**
  - El rango debe ser finito, con `p_to >= p_from` y una duración máxima de 366 días (diferencia ≤ 365).
  - Los cortes diarios se calculan en la zona horaria `America/Merida`.

### CU-17 · Preferencias del taller, lista de precios y equipo
- **Actor:** Administrador.
- **Rol:** `admin`.
- **Flujo principal:**
  1. En **Preferencias → Taller** (`/preferencias?tab=taller`), actualiza dirección, teléfono, correo, RFC, pie de ticket, vigencia predeterminada de cotizaciones y umbrales de existencia baja para telas, hilos y prendas (`set_workshop_settings`).
  2. En **Preferencias → Precios** (`/preferencias?tab=precios`), ajusta las tarifas base de guayabera, guayamisa y filipina, recargo de manga larga, costo por alforza, por bolsa, por millar de puntadas y porcentaje de margen (`set_workshop_price_list`).
  3. En **Preferencias → Equipo** (`/preferencias?tab=equipo`), consulta las cuentas con acceso al taller, su rol y fecha de ingreso (`workshop_team`) y administra invitaciones del taller (`CU-21`).
- **Reglas:**
  - Las tarifas se guardan en centavos enteros ≥ 0 y el margen en un entero de 0 a 300 %.
  - La consulta del equipo solo expone usuarios con membresía en el taller actual.

### CU-18 · Página de inicio pública y registro de cuenta con verificación por correo
- **Actor:** Visitante sin sesión.
- **Rol:** Público (sin autenticación previa).
- **Flujo principal:**
  1. Al entrar sin sesión, visualiza la página pública de inicio con beneficios de la herramienta, franja de acceso por invitación, cambio de tema y botones **Crear cuenta** e **Iniciar sesión**.
  2. En **Crear cuenta**, captura nombre completo, correo electrónico, contraseña con indicador en vivo (mínimo 8 caracteres, letras y números), confirmación y acepta el aviso de privacidad (consultable en un cajón lateral).
  3. El sistema registra la cuenta en Supabase Auth (`signUp`) con `full_name` y `emailRedirectTo`. Si la confirmación de correo está activa, muestra la pantalla **Verifica tu correo** con 6 cuadros numéricos (pegar código completo, `inputmode="numeric"`, `autocomplete="one-time-code"`), botón **Reenviar código** con espera de 60 s y **Cambiar correo**.
  4. El usuario confirma escribiendo el código de 6 dígitos (`verifyOtp` tipo `signup`) o abriendo el enlace recibido por correo (absorbido antes de montar `HashRouter` en `front/src/main.tsx` y limpiando la URL hacia `#/`).
- **Reglas:**
  - Si la confirmación por correo está desactivada en Supabase y se devuelve sesión inmediata, se omite el paso de verificación.
  - Nunca se revela si un correo ya existía en el sistema.
  - Si un usuario intenta iniciar sesión con correo sin confirmar, se ofrece un botón directo para reenviar el código y pasar a verificación.

### CU-19 · Recuperación de contraseña por código o enlace
- **Actor:** Usuario sin sesión que olvidó su contraseña.
- **Rol:** Público (correo registrado).
- **Flujo principal:**
  1. Desde **Iniciar sesión**, abre **¿Olvidaste tu contraseña?** e ingresa su correo electrónico (`resetPasswordForEmail`).
  2. El sistema responde siempre con el mensaje neutro **«Si el correo está registrado, te enviamos un código.»** y muestra la pantalla de 6 dígitos (con espera de 60 s para reenviar y opción de cambiar correo).
  3. Al confirmar el código (`verifyOtp` tipo `recovery`) o al volver desde el enlace de recuperación del correo (`type=recovery` o PKCE `redirectType=recovery`), abre directamente la pantalla **Nueva contraseña**.
  4. Captura y confirma la nueva contraseña (`updateUser`), muestra **Contraseña actualizada** y entra al taller.
- **Reglas:**
  - Nunca se confirma ni niega la existencia de un correo electrónico.
  - La nueva contraseña cumple los mismos requisitos de longitud y combinación de letras y números que el registro y **Mi cuenta**.

### CU-20 · Bienvenida para cuentas sin taller (registrar taller o aceptar invitación)
- **Actor:** Usuario autenticado sin membresía en `workshop_members`.
- **Rol:** Autenticado (sin taller asignado).
- **Flujo principal:**
  1. Al iniciar sesión sin talleres asociados, el sistema muestra la pantalla de bienvenida con dos opciones y botón **Cerrar sesión**.
  2. **Registrar mi taller:** captura el nombre del taller (2 a 100 caracteres) y ejecuta `create_workshop`; el usuario queda asignado como `admin` y entra de inmediato al taller.
  3. **Tengo un código de invitación:** captura un código legible de 8 caracteres y ejecuta `accept_workshop_invite`; entra de inmediato con el rol asignado en la invitación.
- **Reglas:**
  - Una cuenta puede crear como máximo **3 talleres**.
  - El slug del taller se genera de forma única a partir del nombre.
  - Si la cuenta ya pertenece al taller de la invitación, la operación se rechaza sin consumir el código.

### CU-21 · Invitaciones del equipo (Preferencias → Equipo)
- **Actor:** Administrador del taller.
- **Rol:** `admin`.
- **Flujo principal:**
  1. En **Preferencias → Equipo** (`/preferencias?tab=equipo`), pulsa **Invitar persona** para abrir el cajón de nueva invitación.
  2. Elige el rol (**Mostrador** o **Producción**) con vigencia de 7 días y ejecuta `create_workshop_invite`.
  3. Recibe el código legible de 8 caracteres (sin `0`/`O` ni `1`/`I`), con acciones **Copiar código** y **Compartir por WhatsApp** (`wa.me` sin número, solo texto).
  4. En la tabla de invitaciones consulta código, rol, vencimiento y estado (**Vigente**, **Usada**, **Vencida** o **Revocada**), y puede **Revocar** cualquier invitación vigente mediante `revoke_workshop_invite`.
- **Reglas:**
  - Solo `admin` puede leer `workshop_invites`, generar códigos o revocarlos; `counter`, `production` y usuarios de otros talleres no tienen acceso.
  - Una invitación usada, vencida o revocada no puede reutilizarse; una invitación ya usada no puede revocarse.
