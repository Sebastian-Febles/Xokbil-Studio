# Estado del proyecto

Corte al 30 de noviembre de 2026. Este documento resume lo que ya funciona en Xokbil Studio, cómo se verificó y lo que falta para cerrar el MVP.

## Resumen

Xokbil Studio ya funciona con datos reales en Supabase. Administración, Mostrador y Producción entran con su propia cuenta y trabajan sobre el mismo folio:
1. Mostrador registra al cliente y configura la prenda.
2. Al confirmar el pedido con su anticipo, se generan el folio y la ficha técnica.
3. Producción avanza el pedido por cada etapa.
4. La entrega se bloquea mientras quede saldo.

Todos los permisos se aplican en la base de datos.

Hoy la aplicación se ejecuta en local (`npm run dev`). La publicación en Netlify está preparada, pero falta que el dueño del repositorio cree el sitio.

## Avance por actividad

| Actividad | Estado | Qué hay hoy | Qué falta |
| --- | --- | --- | --- |
| A1 · Base web | ✅ Hecho | Navegación por rol, diseño adaptable, barra inferior en celular e instalación como app web (`manifest.webmanifest`). | — |
| A2 · Base de datos | ✅ Hecho | 12 tablas en 5 migraciones, llaves por taller, restricciones y RLS. Ver [BASE_DE_DATOS.md](BASE_DE_DATOS.md). | — |
| A3 · Autenticación y roles | ✅ Hecho | Inicio de sesión con correo y contraseña. Roles Administración, Mostrador y Producción con permisos en la base de datos. | Cambio de contraseña desde la web. Activar en Supabase la protección contra contraseñas filtradas. |
| A4 · Clientes e historial | ✅ Hecho | Alta, búsqueda por nombre o teléfono, ficha del cliente y su historial de pedidos con saldo. | — |
| A5 · Inventario | 🟡 Parcial | Telas, hilos y bordados. Administración da de alta y corrige nombre y existencia sin sobrescribir cambios de otra cuenta. | Capturar el conteo real (hoy las existencias están en cero). Acordar en qué etapa se descuenta el material y si las correcciones se registran con motivo y autor. |
| A6 · Catálogo de bordados | 🟡 Parcial | Catálogo con clave y nombre. El configurador lo usa y la ilustración dibuja colibrí, greca o flor. | Imagen de referencia y archivo `.DST` en Supabase Storage. |
| A7 · Configurador | ✅ Hecho | Cuatro pasos, plantilla Clásica Tekit, validación por paso y vista de referencia que dibuja prenda, cuello, manga, bolsas, alforzas, tela y bordado con animaciones. | — |
| A8 · Consumo y costos | ⏳ Pendiente | La tabla de telas ya tiene costo por metro. | Calcular el metraje con el patronaje validado por el taller y el costo del pedido. |
| A9 · Pedidos y cuentas por cobrar | ✅ Hecho | Folio `TK-AAAA-NNN`, anticipo, abonos parciales, liquidación, filtro de pedidos con saldo y total por cobrar. Un reintento no duplica pedidos ni abonos. | — |
| A10 · Producción | ✅ Hecho | Lista y tablero de Pendiente a Entregado. Si otra cuenta cambió la etapa, avisa en lugar de sobrescribir. Entrega bloqueada con saldo. | — |
| A11 · Ficha técnica | ✅ Hecho | Ficha de corte y bordado con la especificación aprobada. Se imprime o guarda como PDF desde el navegador. | Agregar metraje (A8), archivo `.DST` y código de hilo (A6). |
| A12 · Pruebas | 🟡 Parcial | Pruebas automáticas, pruebas de permisos en Supabase y recorrido con las tres cuentas del equipo. | Pruebas de usabilidad con el taller, con lector de pantalla y en un celular real. |
| Publicación | ⏳ Pendiente | `netlify.toml` con compilación, Node 22 y encabezados de seguridad. | El dueño del repositorio debe importar el repo en Netlify y configurar las dos variables de Supabase. Después, probar los tres roles en la URL publicada. |

## Verificación

Resultados del 30 de noviembre de 2026:

| Prueba | Resultado | Qué cubre |
| --- | --- | --- |
| `npm test` | 21 de 21 | Pedidos: validación por paso, importes en centavos, conteos del panel, datos enviados a Supabase. Inventario: altas, límites y conflictos. Ilustración: mangas, siluetas, bolsas, colores, bordado y alforzas. |
| `npm run build` | Correcto | Revisión de tipos de TypeScript y compilación. |
| `tests/sql/supabase-a2.sql` | Correcto | Esquema: importes, clientes y pagos de otro taller, duplicados, negativos y RLS. |
| `tests/sql/supabase-a3.sql` | Correcto | Acceso por rol: anónimo, sin membresía, Mostrador limitado a su taller y Producción sin datos de ventas. |
| `tests/sql/supabase-a12.sql` | Correcto | Inventario: alta y corrección solo por Administración, clave y costo protegidos. |
| `tests/sql/supabase-pedidos.sql` | Correcto | Flujo completo con las funciones de la web: confirmación con anticipo y reintento, folio consecutivo, rechazos (anticipo mayor al total, alforzas de más de 16 cm, cliente de otro taller), abonos sin duplicar ni exceder el saldo, avance por etapas, entrega bloqueada con saldo, liquidación, entrega y aislamiento entre talleres. |
| Revisión en el navegador | Correcto | Panel, pedidos con filtro de saldo, detalle del pedido, ficha técnica, producción, inventario, clientes y configurador con la cuenta de Administración. Los importes coinciden entre pantallas. Por ejemplo, TK-2026-001: $1,000.00 total, $550.00 pagado, $450.00 de saldo. |

Las pruebas SQL crean cuentas y talleres ficticios dentro de una transacción y terminan con `rollback`, así que no dejan datos en Supabase.

El 28 de noviembre también se recorrió el flujo completo en la web con las tres cuentas del equipo, sobre el pedido TK-2026-002:
1. Alta del cliente y pedido con anticipo.
2. Avance hasta Listo para entrega.
3. Bloqueo de la entrega por saldo.
4. Abonos, liquidación y entrega.

## Historial

| Fecha | Cambio |
| --- | --- |
| 21 nov 2026 | Base web: navegación, configurador y tablero de producción con datos de ejemplo. |
| 25 nov 2026 | PR #1: flujo de pedidos y producción de la demo. PR #2: rediseño y experiencia móvil. |
| 28 nov 2026 | PR #3: conexión a Supabase, cuentas por rol, inventario editable y retiro del modo de demostración. El código se reorganizó por funcionalidad (`src/features/`). |
| 28 nov 2026 | PR #4: mejoras de diseño (filas de pedidos, filtro por saldo, resumen de cuenta, navegación entre pasos del configurador, vista de producción recordada) y configuración de Netlify. |
| 30 nov 2026 | Ilustración paramétrica de la prenda en el configurador, documentación de la base de datos, prueba SQL del flujo de pedidos y este documento. |

## Pendientes en orden propuesto

1. **Publicar en Netlify.** Lo hace el dueño del repositorio. Los pasos están en el README, en la sección **Publicación**. Después hay que probar los tres roles en la URL publicada y en distintos dispositivos.
2. **Capturar el inventario real** y acordar con el taller el descuento de material por etapa y el registro de correcciones.
3. **Pruebas con usuarios del taller:** usabilidad (formativa y sumativa), lector de pantalla y celular real, siguiendo los protocolos del reporte de la Unidad 3.
4. **Archivos de bordado:** imagen de referencia y `.DST` en Supabase Storage, visibles en la ficha.
5. **Metraje y costo** a partir del patronaje validado.
6. **Cuentas:** cambio de contraseña desde la web y protección contra contraseñas filtradas en la configuración de Authentication de Supabase.
7. **Integración continua:** correr `npm test` y `npm run build` en cada pull request con GitHub Actions.

## Datos de prueba que se conservan

Los pedidos TK-2026-001 y TK-2026-002 y sus clientes son datos de prueba que se conservan a propósito para mostrar el recorrido. Antes de usar la aplicación con clientes reales, hay que decidir si se eliminan.
