# `apis/` · Capa de datos con Supabase

Es la **única carpeta** autorizada para crear consultas, ejecutar funciones RPC, usar Storage o interactuar con Auth de Supabase. Aísla a `front/` de los nombres de tablas, columnas y firmas RPC.

## Qué contiene

| Archivo | Responsabilidad |
| --- | --- |
| `apis/supabaseClient.ts` | Carga diferida e inicialización del cliente de Supabase con variables `VITE_SUPABASE_*`. |
| `apis/errors.ts` | Tipo común `DataProps`, traducción de errores de negocio (`businessError`) y hook `useWorkshopData`. |
| `apis/auth.ts` | Inicio/cierre de sesión, registro, verificación OTP, recuperación de contraseña, retorno desde correo, membresías y cambio de contraseña. |
| `apis/workshops.ts` | Creación de talleres, aceptación de códigos de invitación, consulta de invitaciones vigentes/históricas y revocación. |
| `apis/customers.ts` | Listado paginado de clientes, alta idempotente y registro de prospectos. |
| `apis/inventory.ts` | Catálogo de telas, hilos y bordados, altas, corrección de existencias, color real e historial de ajustes. |
| `apis/finishedGarments.ts` | Catálogo de prendas terminadas, altas, movimientos de inventario e historial global o por prenda. |
| `apis/embroideryStorage.ts` | Carga en bucket privado `embroidery`, URLs firmadas de imágenes y descarga de archivos `.DST`. |
| `apis/orders.ts` | Serialización de borradores/fichas, plantillas, confirmación de pedidos, ventas, tablero de producción, abonos y avance de etapa. |
| `apis/quotes.ts` | Lista de precios, costos por metro para cotizar, consulta, guardado, aceptación y cancelación de cotizaciones. |
| `apis/sales.ts` | Ventas de mostrador: historial, registro transaccional con pagos y cancelación con devolución de stock. |
| `apis/purchases.ts` | Proveedores, compras de materiales (telas e hilos) y registro/eliminación de gastos operativos. |
| `apis/settings.ts` | Preferencias del taller (datos fiscales/ticket, vigencia, mínimos de stock) y consulta de miembros del equipo. |
| `apis/reports.ts` | Reporte consolidado por periodo (`workshop_report`) y carga paralela del resumen de Inicio. |

## Qué puede importar

- **Permitido:** otros módulos de `apis/`, `@supabase/supabase-js`, `react` (para el hook `useWorkshopData`) y **únicamente tipos (`import type`)** desde `front/src/domain/`.
- **Prohibido:** importar valores en tiempo de ejecución desde `front/`, importar componentes o páginas de `front/`, o importar cualquier archivo de `back/`.

## Cómo se prueba

```bash
# Verifica que apis/ respete las reglas de dependencia (solo import type desde front/src/domain/)
npm run check:estructura

# Verifica serialización de pedidos y tipos de toda la capa
npm test
npm run build
```

La lógica ejecutada del lado de PostgreSQL (RLS y funciones RPC que invoca esta capa) se valida con las pruebas SQL reversibles en [`back/tests/sql/`](../back/tests/sql/). Consulta también el catálogo completo de llamadas en [`docs/contrato-api.md`](../docs/contrato-api.md).
