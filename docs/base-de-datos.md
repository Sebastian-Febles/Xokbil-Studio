# Base de datos de Xokbil Studio

La base de datos es PostgreSQL en Supabase. Guarda los clientes, los pedidos, los pagos, la producción, las fichas técnicas y el inventario del taller. Los permisos se aplican en la base de datos, no solo en la página: aunque alguien llame a la API directamente, recibe lo mismo que su rol puede ver.

El esquema se crea con las migraciones de [`back/supabase/migrations/`](../back/supabase/migrations/) y se prueba con los archivos de [`back/tests/sql/`](../back/tests/sql/).

## Diagrama entidad-relación

Todas las tablas llevan `workshop_id`. Las llaves primarias y foráneas incluyen el taller (`workshop_id`, `id`), así que un registro no puede apuntar a datos de otro taller.

```mermaid
erDiagram
    workshops ||--o{ workshop_members : "tiene"
    workshops ||--o{ customers : "atiende"
    workshops ||--o{ fabrics : "inventario"
    workshops ||--o{ inventory_adjustments : "registra"
    fabrics ||--o{ inventory_adjustments : "correcciones"
    threads ||--o{ inventory_adjustments : "correcciones"
    workshops ||--o{ threads : "inventario"
    workshops ||--o{ embroidery_designs : "catálogo"
    workshops ||--o{ garment_templates : "plantillas"
    workshops ||--o{ orders : "registra"
    customers ||--o{ orders : "solicita"
    orders ||--o{ order_garments : "incluye"
    orders ||--o{ payments : "recibe"
    orders ||--|| production_orders : "genera"
    orders ||--o{ technical_sheets : "documenta"
    fabrics ||--o{ order_garments : "tela"
    threads |o--o{ order_garments : "hilo"
    embroidery_designs |o--o{ order_garments : "bordado"
    fabrics |o--o{ garment_templates : "tela"
    threads |o--o{ garment_templates : "hilo"
    embroidery_designs |o--o{ garment_templates : "bordado"

    workshops {
        uuid id PK
        text slug UK
        text name
        timestamptz created_at
    }
    workshop_members {
        uuid workshop_id PK,FK
        uuid user_id PK,FK "auth.users"
        text role "admin | counter | production"
    }
    customers {
        uuid workshop_id PK,FK
        uuid id PK
        text name
        text phone "10 dígitos, único por taller"
        text usual_size
        timestamptz created_at
    }
    fabrics {
        uuid workshop_id PK,FK
        uuid id PK
        text code UK
        text name
        numeric stock_meters
        integer cost_per_meter_cents
    }
    threads {
        uuid workshop_id PK,FK
        uuid id PK
        text code UK
        text name
        integer stock_spools
    }
    embroidery_designs {
        uuid workshop_id PK,FK
        uuid id PK
        text code UK
        text name
        text reference_path
        text dst_path
        integer stitch_count
        smallint color_blocks
        numeric width_mm
        numeric height_mm
    }
    garment_templates {
        uuid workshop_id PK,FK
        uuid id PK
        text code UK
        text name
        uuid fabric_id FK
        uuid embroidery_design_id FK
        uuid thread_id FK
        jsonb configuration
    }
    orders {
        uuid workshop_id PK,FK
        uuid id PK
        uuid customer_id FK
        text folio UK "TK-AAAA-NNN"
        text status "draft | confirmed | cancelled"
        timestamptz created_at
        timestamptz confirmed_at
        date due_on
    }
    order_garments {
        uuid workshop_id PK,FK
        uuid id PK
        uuid order_id FK
        uuid fabric_id FK
        text garment
        text size
        integer quantity
        integer unit_price_cents
        text collar
        text sleeve
        smallint pockets
        smallint front_pleats
        smallint back_pleats
        numeric pleat_width_cm
        numeric pleat_gap_cm
        uuid embroidery_design_id FK
        uuid thread_id FK
        text embroidery_placement
        uuid_array embroidery_thread_ids "un hilo por bloque"
    }
    payments {
        uuid workshop_id PK,FK
        uuid id PK
        uuid order_id FK
        uuid request_id UK
        text kind "deposit | payment"
        integer amount_cents
        timestamptz paid_at
    }
    production_orders {
        uuid workshop_id PK,FK
        uuid id PK
        uuid order_id FK,UK
        text stage
        timestamptz updated_at
    }
    technical_sheets {
        uuid workshop_id PK,FK
        uuid id PK
        uuid order_id FK
        integer revision
        jsonb snapshot
        timestamptz issued_at
    }
    inventory_adjustments {
        uuid workshop_id PK,FK
        uuid id PK
        text item_kind "fabrics | threads"
        uuid item_id "tela o hilo"
        numeric previous_stock
        numeric new_stock
        text reason
        text note
        uuid adjusted_by FK "auth.users"
        text adjusted_by_email
        timestamptz adjusted_at
    }
```

## Diccionario de datos

Los importes se guardan en **centavos** (`integer`) para evitar errores de redondeo. Las fechas usan `timestamptz`, y el folio toma el año con la zona horaria `America/Merida`.

### Acceso

| Tabla | Para qué sirve | Reglas |
| --- | --- | --- |
| `workshops` | Taller que usa el sistema. Hoy existe `xokbil-studio`. | `slug` único en minúsculas y guiones; nombre no vacío. |
| `workshop_members` | Relaciona una cuenta de Supabase Auth con un taller y su rol. | Un rol por cuenta y taller: `admin`, `counter` (Mostrador) o `production` (Producción). |

### Clientes

| Tabla | Para qué sirve | Reglas |
| --- | --- | --- |
| `customers` | Directorio de clientes del taller. | Nombre obligatorio. Teléfono opcional de 10 dígitos y único por taller. |

### Catálogo e inventario

| Tabla | Para qué sirve | Reglas |
| --- | --- | --- |
| `fabrics` | Telas con existencia en metros y costo por metro. | Clave única por taller. Existencia entre 0 y 999,999,999.999 m. Costo ≥ 0. |
| `threads` | Hilos con existencia en carretes. | Clave única por taller. Existencia entera ≥ 0. |
| `inventory_adjustments` | Registro de existencias de telas e hilos: el alta y cada corrección, con existencia anterior y nueva, motivo, detalle, autor (cuenta y correo) y fecha. | Motivos: Alta del registro, Conteo físico, Compra recibida, Uso en producción, Merma o daño u Otro. «Otro» exige detalle, de hasta 200 caracteres. Solo el alta deja vacía la existencia anterior. |
| `embroidery_designs` | Diseños de bordado con referencia visual y archivo `.DST`. | Clave única por taller. Las rutas de archivo se reservan para Supabase Storage. |
| `garment_templates` | Plantillas del configurador, como **Clásica Tekit**. | `configuration` debe ser un objeto JSON. Tela, hilo y bordado son opcionales. |

### Pedidos, pagos y producción

| Tabla | Para qué sirve | Reglas |
| --- | --- | --- |
| `orders` | Pedido del cliente con su folio. | Folio único por taller (`TK-2026-001`, `TK-2026-002`…). Estado `draft`, `confirmed` o `cancelled`. |
| `order_garments` | Prenda aprobada: tipo, talla, cantidad, precio, cuello, manga, bolsas, alforzas y bordado. | Cantidad y precio mayores que cero. Ancho de alforza > 0 y separación ≥ 0, con hasta tres decimales. Ubicación del bordado: `front-left`, `front-right` o `back`. |
| `payments` | Anticipo y abonos. | Importe > 0. Un solo anticipo por pedido. `request_id` único: si la página reintenta, no se duplica el abono. |
| `production_orders` | Etapa del pedido en el taller. | Una orden por pedido. Etapas: `pending`, `cutting`, `embroidery`, `assembly`, `ready`, `delivered`. |
| `technical_sheets` | Ficha técnica con la especificación aprobada. | `snapshot` conserva la prenda tal como se aprobó. Revisión única por pedido. |

### Esquema privado

`workshop_private` no se expone a la API. Contiene las funciones internas y `order_requests`, que guarda la solicitud original de cada pedido confirmado para reconocer un reintento sin duplicar el pedido.

## Roles y permisos

Cada tabla tiene **Row Level Security** activado. Las políticas usan `workshop_private.workshop_ids(roles)`, que devuelve los talleres donde la cuenta tiene alguno de esos roles.

| Datos | Administración | Mostrador | Producción |
| --- | --- | --- | --- |
| Taller y su propia membresía | Consulta | Consulta | Consulta |
| Clientes | Consulta y alta | Consulta y alta | Sin acceso |
| Pedidos, prendas y pagos | Consulta | Consulta | Sin acceso |
| Confirmar pedido y registrar abonos | Sí | Sí | No |
| Órdenes de producción y fichas técnicas | Consulta | Consulta | Consulta |
| Avanzar etapa de producción | Sí | No | Sí |
| Telas, hilos y bordados | Consulta, alta y corrección | Consulta | Consulta |
| Imagen y `.DST` de los bordados | Consulta, carga y reemplazo | Consulta y descarga | Consulta y descarga |
| Registro de correcciones de inventario | Consulta | Sin acceso | Sin acceso |
| Plantillas | Consulta | Consulta | Consulta |

Además de las políticas, los permisos por columna limitan lo que se puede escribir desde la API:
- En el inventario, el alta acepta clave, nombre y existencia. El nombre y la existencia de telas e hilos solo cambian con `correct_workshop_stock`, que deja la corrección en el registro. Los bordados cambian su nombre directamente.
- Nadie escribe `inventory_adjustments` desde la API: las filas las agregan el alta (por trigger) y `correct_workshop_stock`.
- La clave y el costo por metro no se editan desde la web.
- Las rutas de los archivos de bordado solo pueden apuntar al mismo bordado y taller del registro (`<taller>/<bordado>/reference.png|jpg|webp` o `<taller>/<bordado>/design.dst`).
- Pedidos, pagos y producción no se escriben directamente: se modifican solo con las funciones de la siguiente sección.

## Archivos de bordado

Las imágenes de referencia y los archivos `.DST` se guardan en el bucket privado `embroidery` de Supabase Storage, con un límite de 5 MB por archivo. La web los muestra y descarga con URL firmadas que caducan: una hora para las imágenes y cinco minutos para las descargas.

Las políticas de `storage.objects` permiten:
- **Consultar:** a cualquier cuenta con rol en el taller de la carpeta.
- **Subir, reemplazar o borrar:** solo a Administración, y solo los dos nombres permitidos de un bordado que exista en su taller.

Antes de subir, la web revisa el formato y el tamaño, y decodifica el `.DST`. Un `.DST` no es una imagen: es la lista de movimientos de la máquina, en décimas de milímetro. Cada movimiento cose, salta o detiene la máquina para cambiar el hilo. El archivo no guarda colores. Lo que define es qué partes van con un hilo y cuáles con otro: los **bloques de color** entre cada cambio. La web dibuja el diseño a partir de esas coordenadas y guarda en el bordado sus puntadas (`stitch_count`), su número de bloques (`color_blocks`) y su tamaño (`width_mm`, `height_mm`). Esos datos solo existen si hay un `.DST`.

Al confirmar un pedido con un bordado de varios bloques, `confirm_workshop_order` exige en `threadIds` un hilo del taller por cada bloque, en el orden en que la máquina se detiene. El primero debe ser el hilo del pedido. La lista queda en `order_garments.embroidery_thread_ids`, y la ficha técnica guarda `threadBlocks` con el nombre y la clave de cada hilo y `designStitches`. Un bordado sin `.DST` sigue aceptando un solo hilo.

La ficha técnica guarda el `designId` y el `threadId` aprobados, que agrega el trigger `technical_sheets_design_ids`. Así, Producción encuentra los archivos del bordado sin consultar las prendas del pedido, que son datos de ventas.

## Funciones de negocio

La página llama a funciones públicas `security invoker`. Estas delegan en funciones de `workshop_private` con `security definer`, que validan el rol y escriben en una sola transacción.

| Función pública | Quién la usa | Qué hace |
| --- | --- | --- |
| `confirm_workshop_order` | Administración y Mostrador | Valida cliente, prenda, catálogo, alforzas (máx. 16 cm por grupo) e importes. Genera el folio y guarda juntos el pedido, la prenda, el anticipo, la orden de producción y la ficha técnica. Si se reintenta con la misma solicitud, devuelve el mismo pedido. |
| `record_workshop_payment` | Administración y Mostrador | Registra un abono. Rechaza importes que superen el saldo, pedidos ya liquidados o entregados y reintentos con otros datos. |
| `advance_workshop_production` | Administración y Producción | Avanza una etapa. Si otra cuenta ya cambió la etapa, avisa en lugar de sobrescribir. Bloquea la entrega mientras quede saldo. |
| `workshop_production_board` | Todos los roles | Devuelve el tablero con la última ficha de cada pedido y si ya se puede entregar. |
| `correct_workshop_stock` | Administración | Corrige el nombre y la existencia de una tela o un hilo. Si otra cuenta ya cambió el registro, avisa en lugar de sobrescribir. Exige motivo cuando cambia la existencia y anota la corrección con autor y fecha en la misma transacción. Un reintento no la anota dos veces. |

Los errores de negocio llegan en español y la página los muestra tal cual, por ejemplo **Liquida el saldo antes de entregar.**

## Migraciones

| Archivo | Contenido |
| --- | --- |
| `20261128163937_workshop_schema.sql` | Tablas, llaves, restricciones e índices. |
| `20261128165023_workshop_access.sql` | Roles, Row Level Security, permisos de lectura y alta del taller `xokbil-studio`. |
| `20261128170338_workshop_orders.sql` | Confirmación de pedidos, consulta de producción y catálogo inicial (3 telas, 3 hilos, 2 bordados y la plantilla Clásica Tekit). |
| `20261128173710_workshop_payments_delivery.sql` | Abonos, saldo, avance de producción y bloqueo de entrega. |
| `20261128180427_workshop_inventory_admin.sql` | Alta y corrección del inventario por Administración. |
| `20261130212239_workshop_embroidery_files.sql` | Bucket `embroidery`, sus políticas, rutas de archivos de bordado y bordado aprobado en la ficha técnica. |
| `20261201151127_workshop_embroidery_blocks.sql` | Datos del `.DST` en el bordado, hilos por bloque en la prenda y en la ficha, y validación en `confirm_order`. |
| `20261130220311_workshop_inventory_log.sql` | Registro de correcciones de inventario, función `correct_workshop_stock` y fin de la edición directa de existencias. |

## Pruebas de la base de datos

Los archivos de `back/tests/sql/` se ejecutan en SQL Editor. Cada uno crea cuentas temporales con distintos roles, comprueba lo que pueden y no pueden hacer y termina con `rollback`, así que no deja datos.

| Archivo | Qué comprueba |
| --- | --- |
| `supabase-a2.sql` | Esquema: importes del pedido, clientes de otro taller, pagos duplicados o negativos, una sola orden de producción por pedido, metraje numérico y RLS activado sin acceso anónimo. |
| `supabase-a3.sql` | Acceso por rol: sin permisos para anónimos ni cuentas sin membresía, Mostrador limitado a su taller, Producción sin datos de ventas y sin escritura directa de pedidos o pagos. |
| `supabase-a12.sql` | Inventario: alta y corrección solo por Administración, con motivo y una sola anotación por corrección. Revisa además: existencia anterior protegida, cambio de nombre sin anotación, sin edición directa de existencias ni del registro, clave y costo sin cambios, registro visible solo para Administración y aislamiento entre talleres. |
| `supabase-a6-bloques.sql` | Bloques de color: datos del DST solo con archivo, un hilo del taller por bloque en orden, ficha con nombre y clave de cada hilo, diseños sin DST con un solo hilo y Producción de solo consulta. |
| `supabase-a6.sql` | Archivos de bordado: carga solo por Administración con nombres permitidos, consulta para Mostrador y Producción, aislamiento entre talleres, rutas del mismo bordado y bordado aprobado en la ficha. |
| `supabase-pedidos.sql` | Flujo de pedido con las funciones de la web: confirmación con anticipo y reintento, folio consecutivo, rechazos de datos inválidos, abonos sin duplicar ni exceder el saldo, avance por etapas, entrega bloqueada con saldo, liquidación, entrega y permisos de cada rol. |

Las cinco pruebas pasaron el 30 de noviembre de 2026. El recorrido con las tres cuentas del equipo en la web se hizo el 28 de noviembre de 2026.
