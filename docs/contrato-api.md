# Contrato de API — Xokbil Studio

La capa [`apis/`](../apis/) es la única parte de la aplicación web que se comunica con Supabase. Toda operación de escritura crítica pasa por **funciones RPC públicas** (`security invoker`) que delegan en funciones privadas del esquema `workshop_private` (`security definer`), donde se validan rol, pertenencia al taller, reglas de negocio e idempotencia dentro de una sola transacción.

Las 27 funciones públicas de PostgreSQL se definen en [`back/supabase/migrations/`](../back/supabase/migrations/).

## Convenciones generales

- **Moneda:** todos los importes (`*_cents`) son enteros en **centavos de peso mexicano (MXN)**.
- **Idempotencia:** las operaciones con parámetro `p_request uuid` registran la solicitud y su huella. Reintentar con el mismo `p_request` y los mismos datos devuelve el resultado original sin duplicar filas; reutilizar un `p_request` con datos distintos devuelve error `22023`.
- **Bloqueo optimista:** las operaciones sobre etapa de producción o existencias (`p_expected_stage`, `p_expected_stock`) rechazan la escritura si otra cuenta modificó el registro antes.
- **Códigos de error (SQLSTATE):**
  - `22023`: validación de negocio o dato inválido (el mensaje llega en español y se muestra directo en la interfaz vía `businessError` en [`apis/errors.ts`](../apis/errors.ts)).
  - `42501`: cuenta sin permiso para el rol o taller solicitado.
  - `40001`: conflicto de concurrencia en existencia de prenda terminada (`move_workshop_finished_stock`).
- **Zona horaria:** los folios (`TK-AAAA-NNN`, `COT-AAAA-NNN`, `V-AAAA-NNN`, `C-AAAA-NNN`) y cortes de fecha usan `America/Merida`.

---

## 1. Pedidos, abonos y producción

### `confirm_workshop_order`
- **Roles permitidos:** `admin`, `counter`.
- **Parámetros:**
  - `p_workshop uuid`
  - `p_request uuid` (idempotencia)
  - `p_customer uuid`
  - `p_garment jsonb` (tipo, talla, cantidad, tela, cuello, manga, bolsas, alforzas y lista `embroideries` por zonas o formato legado)
  - `p_unit_cents integer`
  - `p_deposit_cents integer`
- **Devuelve:** `text` — folio consecutivo generado (`TK-AAAA-NNN`).
- **Errores frecuentes:** `42501` sin permiso; `22023` cliente/tela/bordado/hilo fuera del taller, alforzas > 16 cm o > 3 decimales, anticipo > total, zonas duplicadas o > 6 bordados, número de hilos distinto a `color_blocks` del `.DST`, o `p_request` reutilizado con otros datos.

### `record_workshop_payment`
- **Roles permitidos:** `admin`, `counter`.
- **Parámetros:** `p_workshop uuid`, `p_folio text`, `p_request uuid`, `p_amount_cents integer`.
- **Devuelve:** `uuid` — identificador del abono registrado en `payments`.
- **Errores frecuentes:** `42501` sin permiso; `22023` importe ≤ 0, pedido no encontrado o ya entregado, importe mayor al saldo o pedido ya liquidado, o `p_request` usado con otros datos.

### `advance_workshop_production`
- **Roles permitidos:** `admin`, `production`.
- **Parámetros:** `p_workshop uuid`, `p_folio text`, `p_expected_stage text`.
- **Devuelve:** `jsonb` — `{ folio, stage, updatedAt }` con la nueva etapa alcanzada (`cutting`, `embroidery`, `assembly`, `ready` o `delivered`).
- **Errores frecuentes:** `42501` sin permiso; `22023` etapa inválida o final, orden no encontrada, etapa cambiada por otra cuenta, o saldo pendiente al intentar entregar (**Liquida el saldo antes de entregar.**).

### `workshop_production`
- **Roles permitidos:** `admin`, `counter`, `production` (filtrada por RLS sobre `production_orders` y `technical_sheets`).
- **Parámetros:** `p_workshop uuid`.
- **Devuelve:** `table(folio text, stage text, updated_at timestamptz, revision integer, snapshot jsonb, issued_at timestamptz)`.
- **Notas:** consulta base del tablero; la web consume `workshop_production_board`, que envuelve esta función y agrega `delivery_ready`.

### `workshop_production_board`
- **Roles permitidos:** `admin`, `counter`, `production`.
- **Parámetros:** `p_workshop uuid`.
- **Devuelve:** `table(folio text, stage text, updated_at timestamptz, revision integer, snapshot jsonb, issued_at timestamptz, delivery_ready boolean)`.
- **Notas:** cuando `stage = 'ready'`, `delivery_ready` indica si el pedido ya está liquidado sin exponer importes ni pagos a `production`.

---

## 2. Catálogo de materiales y colores

### `correct_workshop_stock`
- **Roles permitidos:** `admin`.
- **Parámetros:** `p_workshop uuid`, `p_kind text` (`'fabrics'` | `'threads'`), `p_item uuid`, `p_expected_name text`, `p_expected_stock numeric`, `p_name text`, `p_stock numeric`, `p_reason text default null`, `p_note text default null`.
- **Devuelve:** `jsonb` — registro actualizado (`id`, `name`, `stock`) tras anotar el cambio en `inventory_adjustments` cuando cambia la existencia.
- **Errores frecuentes:** `42501` sin permiso; `22023` material inexistente o fuera de catálogo, nombre > 100 caracteres, existencia fuera de rango, cambio concurrente por otra cuenta, motivo ausente al cambiar existencia, o falta de detalle cuando el motivo es **Otro** (máx. 200 caracteres).

### `set_workshop_material_color`
- **Roles permitidos:** `admin`.
- **Parámetros:** `p_workshop uuid`, `p_kind text` (`'fabrics'` | `'threads'`), `p_item uuid`, `p_color text` (hexadecimal `#RRGGBB` o vacío para limpiar).
- **Devuelve:** `void`.
- **Errores frecuentes:** `42501` sin permiso; `22023` tipo de material inválido, color hexadecimal inválido o registro no disponible.

---

## 3. Lista de precios y cotizaciones

### `set_workshop_price_list`
- **Roles permitidos:** `admin`.
- **Parámetros:** `p_workshop uuid`, `p_base_guayabera integer`, `p_base_guayamisa integer`, `p_base_filipina integer`, `p_long_sleeve integer`, `p_per_pleat integer`, `p_per_pocket integer`, `p_per_thousand_stitches integer`, `p_margin integer`.
- **Devuelve:** `void`.
- **Errores frecuentes:** `42501` sin permiso; `22023` tarifas negativas/nulas o margen fuera de `0..300`.

### `get_workshop_quote_fabric_costs`
- **Roles permitidos:** `admin`, `counter`.
- **Parámetros:** `p_workshop uuid`.
- **Devuelve:** `table(fabric_id uuid, cost_per_meter_cents integer)`.
- **Notas:** permite al cotizador calcular el costo de tela sin abrir privilegios de edición sobre `fabrics`.

### `save_workshop_quote`
- **Roles permitidos:** `admin`, `counter`.
- **Parámetros:** `p_workshop uuid`, `p_request uuid`, `p_customer uuid` (nullable), `p_prospect jsonb` (`{ name, phone }` si no hay `p_customer`), `p_garment jsonb`, `p_quantity integer`, `p_unit_cents integer`, `p_breakdown jsonb`, `p_valid_days integer`.
- **Devuelve:** `text` — folio consecutivo generado (`COT-AAAA-NNN`).
- **Errores frecuentes:** `42501` sin permiso; `22023` falta cliente o prospecto válido (teléfono de 10 dígitos), prenda inválida, cantidad distinta a la prenda, líneas de desglose que no suman `p_unit_cents`, vigencia inválida o `p_request` usado con otros datos.

### `accept_workshop_quote`
- **Roles permitidos:** `admin`, `counter`.
- **Parámetros:** `p_workshop uuid`, `p_quote_folio text`, `p_order_folio text`.
- **Devuelve:** `void` — marca la cotización como aceptada y la vincula al pedido confirmado.
- **Errores frecuentes:** `42501` sin permiso; `22023` cotización inexistente, ya cerrada/vencida, o pedido no perteneciente al taller.

### `cancel_workshop_quote`
- **Roles permitidos:** `admin`, `counter`.
- **Parámetros:** `p_workshop uuid`, `p_quote_folio text`.
- **Devuelve:** `void`.
- **Errores frecuentes:** `42501` sin permiso; `22023` la cotización no existe o ya no está abierta.

---

## 4. Prendas terminadas

### `create_workshop_finished_garment`
- **Roles permitidos:** `admin`.
- **Parámetros:** `p_workshop uuid`, `p_code text`, `p_garment text`, `p_size text`, `p_fabric uuid`, `p_collar text`, `p_sleeve text`, `p_design uuid` (nullable), `p_embroidery_note text` (nullable), `p_unit_cents integer`, `p_photo_path text` (nullable).
- **Devuelve:** `uuid` — identificador de la prenda creada en `finished_garments`.
- **Errores frecuentes:** `42501` sin permiso; `22023` campos obligatorios vacíos, código duplicado en el taller, tela o bordado fuera del taller, o precio/catálogo inválido.

### `move_workshop_finished_stock`
- **Roles permitidos:** según `p_kind`:
  - `'Venta'`, `'Devolución'`: `admin`, `counter`.
  - `'Producción terminada'`: `admin`, `production`.
  - `'Ajuste'`: `admin`.
- **Parámetros:** `p_workshop uuid`, `p_item uuid`, `p_expected_stock integer`, `p_kind text`, `p_quantity integer`, `p_unit_cents integer` (nullable salvo en `Venta`), `p_customer uuid` (nullable), `p_note text` (obligatorio en `Ajuste`).
- **Devuelve:** `integer` — nueva existencia de la prenda.
- **Errores frecuentes:** `42501` rol no autorizado para ese movimiento; `40001` la existencia cambió concurrentemente; `22023` tipo inválido, cantidad cero/fuera de rango, falta motivo en `Ajuste`, precio ausente en `Venta` o cliente/prenda fuera del taller.

---

## 5. Punto de venta y ventas de mostrador

### `register_workshop_sale`
- **Roles permitidos:** `admin`, `counter`.
- **Parámetros:** `p_workshop uuid`, `p_request uuid`, `p_customer uuid` (nullable), `p_lines jsonb` (`[{ garmentId, quantity, unitCents, expectedStock }]`), `p_discount_cents bigint`, `p_payments jsonb` (`[{ method, amountCents, receivedCents? }]`).
- **Devuelve:** `text` — folio consecutivo generado (`V-AAAA-NNN`).
- **Errores frecuentes:** `42501` sin permiso; `22023` líneas vacías (> 50 o prendas repetidas), > 2 pagos, existencia cambiada o insuficiente, descuento > subtotal, efectivo recibido menor a su parte o usado en otro método, suma de pagos distinta al total, o `p_request` reutilizado con otros datos.

### `cancel_workshop_sale`
- **Roles permitidos:** `admin`.
- **Parámetros:** `p_workshop uuid`, `p_folio text`, `p_reason text`.
- **Devuelve:** `void` — cancela la venta y reintegra las prendas al stock de `finished_garments`.
- **Errores frecuentes:** `42501` sin permiso; `22023` motivo vacío o > 200 caracteres, venta no encontrada o venta ya cancelada.

---

## 6. Proveedores, compras y gastos

### `save_workshop_supplier`
- **Roles permitidos:** `admin`.
- **Parámetros:** `p_workshop uuid`, `p_request uuid`, `p_supplier uuid` (nullable para alta), `p_name text`, `p_phone text`, `p_email text`, `p_notes text`, `p_active boolean`.
- **Devuelve:** `uuid` — identificador del proveedor creado o actualizado.
- **Errores frecuentes:** `42501` sin permiso; `22023` nombre/teléfono/correo inválidos, proveedor inexistente al editar, o `p_request` usado con otros datos.

### `register_workshop_purchase`
- **Roles permitidos:** `admin`.
- **Parámetros:** `p_workshop uuid`, `p_request uuid`, `p_supplier uuid`, `p_lines jsonb` (`[{ kind: 'fabrics'|'threads', itemId, quantity, unitCostCents }]`), `p_note text`.
- **Devuelve:** `text` — folio consecutivo generado (`C-AAAA-NNN`).
- **Errores frecuentes:** `42501` sin permiso; `22023` proveedor inactivo/ajeno, líneas vacías (> 50 o materiales repetidos), > 3 decimales en telas o cantidad no entera en hilos, nota > 200 caracteres, existencia resultante fuera de límite o `p_request` usado con otros datos.

### `record_workshop_expense`
- **Roles permitidos:** `admin`.
- **Parámetros:** `p_workshop uuid`, `p_request uuid`, `p_category text`, `p_amount_cents bigint`, `p_spent_on date`, `p_method text`, `p_note text`.
- **Devuelve:** `uuid` — identificador del gasto registrado.
- **Errores frecuentes:** `42501` sin permiso; `22023` categoría/importe/fecha/método inválidos, categoría **Otro** sin nota, o `p_request` usado con otros datos.

### `delete_workshop_expense`
- **Roles permitidos:** `admin`.
- **Parámetros:** `p_workshop uuid`, `p_request uuid`, `p_expense uuid`.
- **Devuelve:** `void`.
- **Errores frecuentes:** `42501` sin permiso; `22023` gasto no encontrado o `p_request` usado con otros datos.

---

## 7. Preferencias, equipo y reportes

### `set_workshop_settings`
- **Roles permitidos:** `admin`.
- **Parámetros:** `p_workshop uuid`, `p_request uuid`, `p_address text`, `p_phone text`, `p_email text`, `p_rfc text`, `p_ticket_footer text`, `p_default_quote_days integer`, `p_low_stock_fabric_m numeric`, `p_low_stock_thread_spools integer`, `p_low_stock_garments integer`.
- **Devuelve:** `void`.
- **Errores frecuentes:** `42501` sin permiso; `22023` datos de contacto, vigencia o mínimos inválidos, o `p_request` usado con otros datos.

### `workshop_team`
- **Roles permitidos:** `admin`.
- **Parámetros:** `p_workshop uuid`.
- **Devuelve:** `table(user_id uuid, email text, role text, joined_at timestamptz)`.
- **Errores frecuentes:** `42501` si el rol no es `admin`.

### `workshop_report`
- **Roles permitidos:** `admin`.
- **Parámetros:** `p_workshop uuid`, `p_from date`, `p_to date`.
- **Devuelve:** `jsonb` con las claves: `from`, `to`, `incomeCents`, `counterSalesCents`, `purchasesCents`, `expensesCents`, `profitApproxCents`, `counterSaleCount`, `averageTicketCents`, `dailyIncome`, `piecesByGarment`, `confirmedOrders`, `ordersByStage`, `topDesigns`, `purchasesByCategory`, `expensesByCategory`, `receivables` (`days0to15`, `days16to30`, `daysOver30`, `totalCents`).
- **Errores frecuentes:** `42501` sin permiso; `22023` fechas nulas/infinitas, `p_to < p_from` o periodo mayor a 366 días.

---

## 8. Registro de talleres e invitaciones

### `create_workshop`
- **Roles permitidos:** cualquier cuenta autenticada (`auth.uid() is not null`).
- **Parámetros:** `p_name text` (nombre del taller, de 2 a 100 caracteres).
- **Devuelve:** `uuid` — identificador del taller creado en `workshops`, con slug único derivado del nombre y membresía `'admin'` para la cuenta creadora.
- **Errores frecuentes:** `42501` sin sesión; `22023` nombre vacío/fuera de rango o límite de 3 talleres creados por cuenta superado.

### `create_workshop_invite`
- **Roles permitidos:** `admin`.
- **Parámetros:** `p_workshop uuid`, `p_role text` (`'counter'` | `'production'`), `p_days integer default 7` (entre 1 y 30 días).
- **Devuelve:** `text` — código único legible de 8 caracteres (alfabeto `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, sin `0`/`O` ni `1`/`I`).
- **Errores frecuentes:** `42501` sin permiso de Administración en el taller; `22023` rol inválido o vigencia fuera de `1..30`.

### `accept_workshop_invite`
- **Roles permitidos:** cualquier cuenta autenticada (`auth.uid() is not null`).
- **Parámetros:** `p_code text` (8 caracteres; acepta espacios, guiones y minúsculas).
- **Devuelve:** `uuid` — `workshop_id` al que se incorporó la cuenta con el rol de la invitación; marca `used_by` y `used_at`.
- **Errores frecuentes:** `42501` sin sesión; `22023` formato inválido, código inexistente, invitación revocada, usada o vencida, o cuenta que ya pertenece al taller (no consume el código).

### `revoke_workshop_invite`
- **Roles permitidos:** `admin`.
- **Parámetros:** `p_workshop uuid`, `p_invite uuid`.
- **Devuelve:** `void` — marca `revoked_at` en la invitación del taller.
- **Errores frecuentes:** `42501` sin permiso de Administración; `22023` invitación inexistente en el taller, ya utilizada o ya revocada.

---

## 9. Consultas directas por RLS y Storage

Además de las 27 funciones RPC, `apis/` realiza lecturas `SELECT` protegidas por **Row Level Security** y contadas escrituras con permisos acotados por columna:

| Módulo en `apis/` | Tablas / servicios consultados | Escrituras directas permitidas |
| --- | --- | --- |
| `auth.ts` | Supabase Auth (`signInWithPassword`, `signUp`, `verifyOtp`, `resend`, `resetPasswordForEmail`, `exchangeCodeForSession`, `setSession`, `updateUser`), `workshop_members`, `workshops` | Solo sesión, registro, OTP y contraseña vía `auth` |
| `workshops.ts` | `workshop_invites` (RLS solo `admin`) | Solo vía RPCs (`create_workshop`, `create_workshop_invite`, `accept_workshop_invite`, `revoke_workshop_invite`) |
| `customers.ts` | `customers`, `orders`, `order_garments`, `payments` | `INSERT` en `customers` (`admin`, `counter`) |
| `inventory.ts` | `fabrics`, `threads`, `embroidery_designs`, `inventory_adjustments` | `INSERT` en `fabrics`, `threads`, `embroidery_designs`; `UPDATE` de `name` en `embroidery_designs` (`admin`) |
| `embroideryStorage.ts` | Bucket privado `embroidery` (límite 5 MB, URLs firmadas: 1 h imagen, 5 min descarga `.DST`), `embroidery_designs` | Carga/reemplazo y actualización de metadatos DST solo por `admin`, restringido a `<taller>/<bordado>/reference.(png\|jpg\|webp)` y `design.dst` |
| `finishedGarments.ts` | `finished_garments`, `finished_garment_movements` | Solo vía RPCs (`create_workshop_finished_garment`, `move_workshop_finished_stock`) |
| `orders.ts` | `orders`, `order_garments`, `order_garment_embroideries`, `payments`, `production_orders`, `technical_sheets`, `garment_templates` | Solo vía RPCs |
| `quotes.ts` | `quotes`, `price_lists` | Solo vía RPCs |
| `sales.ts` | `counter_sales`, `counter_sale_lines`, `counter_sale_payments` | Solo vía RPCs |
| `purchases.ts` | `suppliers`, `purchases`, `purchase_lines`, `expenses` | Solo vía RPCs |
| `settings.ts` | `workshop_settings`, `price_lists` | Solo vía RPCs |
| `reports.ts` | Lecturas agregadas para panel de inicio + RPC `workshop_report` | Ninguna |
