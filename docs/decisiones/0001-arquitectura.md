# ADR 0001 · Arquitectura `front → apis → Supabase` sin servidor propio

- **Estado:** Aceptada
- **Fecha:** 2026-11-28 (actualizada 2026-12-02)

## Contexto

Xokbil Studio atiende la operación completa de un taller artesanal de guayaberas (ventas en mostrador, pedidos a medida, producción por etapas, catálogo con archivos `.DST`, compras, gastos y reportes) con un equipo reducido y presupuesto acotado. El sistema necesita:

- Aislamiento estricto por taller (`workshop_id`) y por rol (`admin`, `counter`, `production`).
- Operaciones transaccionales que actualicen varias tablas a la vez (por ejemplo, confirmar un pedido y generar su folio, prenda, anticipo, orden de producción y ficha técnica; o registrar una venta descontando existencias).
- Despliegue sencillo, económico y sin servidores Node/API que mantener o escalar por separado.

## Decisión

1. **Sin servidor backend propio (`front → apis → Supabase`):**
   - La interfaz web estática (React 19 + Vite + TypeScript) se publica en Netlify.
   - Toda comunicación de red pasa por la capa `apis/`, que usa el cliente oficial de Supabase con la **clave publicable** (`VITE_SUPABASE_PUBLISHABLE_KEY`).
   - No existe un backend intermedio ni secretos en el cliente.

2. **Seguridad aplicada en PostgreSQL mediante Row Level Security (RLS):**
   - Todas las tablas públicas llevan `workshop_id` y llaves compuestas `(workshop_id, id)` para impedir referencias cruzadas entre talleres.
   - Cada tabla tiene RLS activado con políticas basadas en `workshop_private.workshop_ids(roles)` y permisos por columna que bloquean modificaciones directas no autorizadas (por ejemplo, no se puede editar `stock_meters` ni `orders` directamente desde la API).
   - El almacenamiento de archivos de bordado usa el bucket privado `embroidery` con políticas de `storage.objects` y URLs firmadas temporales.

3. **Funciones `security invoker` públicas sobre `workshop_private` (`security definer`):**
   - Cada operación de negocio expone un envoltorio en `public` con `security invoker` y `set search_path = ''` que delega en una función de `workshop_private` con `security definer`.
   - El esquema `workshop_private` no está expuesto en PostgREST.
   - Dentro de `workshop_private`, cada función valida explícitamente la membresía y el rol del usuario autenticado (`auth.uid()`), aplica reglas de negocio, devuelve mensajes claros en español (`22023`, `42501`, `40001`) y ejecuta todos los cambios en una única transacción atómica.

4. **Folios consecutivos por taller e idempotencia con `p_request`:**
   - Los folios (`TK-AAAA-NNN`, `COT-AAAA-NNN`, `V-AAAA-NNN`, `C-AAAA-NNN`) se generan dentro de PostgreSQL bloqueando el contador del taller y tomando el año en la zona horaria `America/Merida`, evitando huecos o colisiones por concurrencia.
   - Las mutaciones críticas reciben un `p_request uuid` generado en la interfaz. Si la red falla y el cliente reintenta con los mismos datos, la base devuelve el resultado ya guardado; si el mismo UUID llega con otros datos, lo rechaza.

## Consecuencias

### Positivas
- Costo operativo mínimo (Netlify + Supabase plan gratuito) y cero infraestructura de servidor que administrar.
- La seguridad no depende de la interfaz: incluso una llamada directa con `curl` y un JWT válido recibe exactamente los mismos límites de rol y taller.
- Consistencia fuerte: pedidos, abonos, ventas, compras y ajustes de inventario nunca quedan a medias.
- Toda la lógica crítica de permisos y transacciones se puede probar de forma determinista en [`back/tests/sql/`](../../back/tests/sql/) usando transacciones con `rollback`.

### Compromisos asumidos
- La lógica transaccional se mantiene en PL/pgSQL dentro de migraciones versionadas en [`back/supabase/migrations/`](../../back/supabase/migrations/).
- Algunas funciones administrativas de Auth (como la detección de contraseñas filtradas) dependen del plan contratado en Supabase.
- La interfaz debe canalizar siempre el acceso a datos a través de `apis/` para que el contrato con PostgreSQL permanezca limpio y trazable (ver [ADR 0002](0002-estructura.md)).
