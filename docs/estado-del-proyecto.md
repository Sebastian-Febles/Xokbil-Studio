# Estado del proyecto

Corte al 30 de noviembre de 2026. Este documento resume lo que ya funciona en Xokbil Studio, cómo se verificó y lo que falta para cerrar el MVP.

## Resumen

Xokbil Studio ya funciona con datos reales en Supabase. Administración, Mostrador y Producción entran con su propia cuenta y trabajan sobre el mismo folio:
1. Mostrador registra al cliente y configura la prenda.
2. Al confirmar el pedido con su anticipo, se generan el folio y la ficha técnica.
3. Producción avanza el pedido por cada etapa.
4. La entrega se bloquea mientras quede saldo.

Todos los permisos se aplican en la base de datos.

La aplicación está publicada en **https://xokbil-studio.vercel.app** y también se puede ejecutar en local con `npm run dev`.

## Avance por actividad

| Actividad | Estado | Qué hay hoy | Qué falta |
| --- | --- | --- | --- |
| A1 · Base web | ✅ Hecho | Navegación por rol, diseño adaptable, barra inferior en celular e instalación como app web (`manifest.webmanifest`). | — |
| A2 · Base de datos | ✅ Hecho | 12 tablas en 5 migraciones, llaves por taller, restricciones y RLS. Ver [base-de-datos.md](base-de-datos.md). | — |
| A3 · Autenticación y roles | ✅ Hecho | Inicio de sesión con correo y contraseña. Roles Administración, Mostrador y Producción con permisos en la base de datos. En **Mi cuenta**, cada persona ve su correo, rol y taller, y cambia su contraseña: primero confirma la actual y al guardar se cierran sus sesiones en otros equipos. Supabase Auth exige al menos 8 caracteres con letras y números, la misma regla que la web. | La protección contra contraseñas filtradas de Supabase requiere el plan Pro; el proyecto está en el plan gratuito. |
| A4 · Clientes e historial | ✅ Hecho | Alta, búsqueda por nombre o teléfono, ficha del cliente y su historial de pedidos con saldo. | — |
| A5 · Inventario | 🟡 Parcial | Telas, hilos y bordados. Administración da de alta y corrige nombre y existencia sin sobrescribir cambios de otra cuenta. Cada alta y cada corrección de existencia quedan en un registro con motivo, detalle, autor y fecha, visible al corregir. | Capturar el conteo real (hoy las existencias están en cero). Acordar con el taller en qué etapa se descuenta el material. |
| A6 · Catálogo de bordados | ✅ Hecho | Catálogo con clave y nombre. Administración carga la imagen de referencia (PNG, JPG o WebP) y el archivo Tajima `.DST` de cada diseño en un espacio privado de Supabase Storage. La imagen se ve en el inventario, en el paso Bordado del configurador y en la ficha técnica; todos los roles descargan el `.DST`. La web decodifica el `.DST`: dibuja el diseño, cuenta puntadas y bloques de color y mide su tamaño. Al hacer el pedido se elige un hilo por bloque y la vista se pinta con esos hilos. | Cargar los archivos reales de cada diseño, como las tiras Meridana y 301 y la estrella del taller de Tekit. |
| A7 · Configurador | ✅ Hecho | Cuatro pasos, plantilla Clásica Tekit, validación por paso y vista de referencia que dibuja prenda, cuello, manga, bolsas, alforzas, tela y bordado con animaciones. Si el bordado tiene `.DST`, la guayabera muestra el diseño real a su tamaño con los hilos elegidos: las tiras largas bajan junto a la botonadura y los diseños chicos van en el pecho o la espalda. Un botón acerca la vista al bordado. | Mover el bordado arrastrándolo y guardar su posición en centímetros para la ficha. |
| A8 · Consumo y costos | ⏳ Pendiente | La tabla de telas ya tiene costo por metro. | Calcular el metraje con el patronaje validado por el taller y el costo del pedido. |
| A9 · Pedidos y cuentas por cobrar | ✅ Hecho | Folio `TK-AAAA-NNN`, anticipo, abonos parciales, liquidación, filtro de pedidos con saldo y total por cobrar. Un reintento no duplica pedidos ni abonos. | — |
| A10 · Producción | ✅ Hecho | Lista y tablero de Pendiente a Entregado. Si otra cuenta cambió la etapa, avisa en lugar de sobrescribir. Entrega bloqueada con saldo. | — |
| A11 · Ficha técnica | ✅ Hecho | Ficha de corte y bordado con la especificación aprobada, imagen de referencia del bordado, descarga del `.DST`, clave del hilo, hilos por bloque de color en el orden de la máquina, puntadas y dibujo del bordado con los hilos aprobados. Se imprime o guarda como PDF desde el navegador. | Agregar metraje (A8). Las claves de los hilos iniciales (`blue`, `ivory`, `green`) son provisionales: hay que dar de alta los hilos con su código real del proveedor. |
| A12 · Pruebas | 🟡 Parcial | Pruebas automáticas que GitHub Actions corre en cada pull request, pruebas de permisos en Supabase y recorrido con las tres cuentas del equipo. | Pruebas de usabilidad con el taller, con lector de pantalla y en un celular real. |
| Publicación | ✅ Hecho | Publicada en Vercel en https://xokbil-studio.vercel.app (antes en Netlify, https://xokbil-studio.netlify.app) desde `main` del repositorio `almeida-crypto/Xokbil-Studio`. Cada cambio en `main` se publica solo y cada pull request genera una vista previa. | Probarla en distintos dispositivos, incluido un celular real (ver A12). |

## Verificación

Resultados del 30 de noviembre de 2026:

| Prueba | Resultado | Qué cubre |
| --- | --- | --- |
| `npm test` | 42 de 42 | Pedidos: validación por paso, importes en centavos, conteos del panel, datos enviados a Supabase. Inventario: altas, límites, filtro de existencias y conflictos. Ilustración: mangas, siluetas, bolsas, colores, bordado y alforzas. Archivos de bordado: formatos, tamaño, encabezado Tajima, rutas y nombre de descarga. Contraseña: largo, letras y números, confirmación y mensajes de error de Supabase. |
| `npm run build` | Correcto | Revisión de tipos de TypeScript y compilación. |
| `back/tests/sql/supabase-a2.sql` | Correcto | Esquema: importes, clientes y pagos de otro taller, duplicados, negativos y RLS. |
| `back/tests/sql/supabase-a3.sql` | Correcto | Acceso por rol: anónimo, sin membresía, Mostrador limitado a su taller y Producción sin datos de ventas. |
| `back/tests/sql/supabase-a12.sql` | Correcto | Inventario: alta y corrección solo por Administración, clave y costo protegidos. |
| `back/tests/sql/supabase-a6-bloques.sql` | Correcto | Bloques de color: datos del DST solo con archivo y por Administración. Un hilo del taller por cada bloque, en orden y con el primero igual al hilo del pedido. La ficha guarda nombre y clave de cada hilo. Los diseños sin DST siguen con un solo hilo. Producción solo consulta. |
| `back/tests/sql/supabase-a6.sql` | Correcto | Archivos de bordado: solo Administración sube la imagen y el `.DST` de un bordado de su taller y con nombres permitidos; Mostrador y Producción los consultan sin modificarlos; otro taller no los ve; las rutas guardadas pertenecen al mismo bordado; la ficha guarda el bordado y el hilo aprobados. |
| `back/tests/sql/supabase-pedidos.sql` | Correcto | Flujo completo con las funciones de la web: confirmación con anticipo y reintento, folio consecutivo, rechazos (anticipo mayor al total, alforzas de más de 16 cm, cliente de otro taller), abonos sin duplicar ni exceder el saldo, avance por etapas, entrega bloqueada con saldo, liquidación, entrega y aislamiento entre talleres. |
| Versión publicada | Correcto | En https://xokbil-studio.netlify.app: acceso público sin cuenta de Netlify, encabezados de seguridad activos y solo la clave publicable de Supabase en la página. Recorrido con las tres cuentas: Administración ve todo; Mostrador ve panel, pedidos con abonos y clientes, y no entra a Producción ni a Inventario; Producción ve panel, tablero, fichas e inventario de solo consulta, y no entra a Pedidos ni a Clientes. |
| Celular y tablet (1 dic 2026) | Correcto | Revisión de las 9 pantallas a 320 y 375 px (celular), 768 × 1024 (tablet vertical), 1024 × 768 (tablet horizontal) y escritorio: nada se sale de la pantalla, botones y enlaces de al menos 44 px, texto de 12 px o más y campos de 16 px para que el iPhone y el iPad no hagan zoom al tocarlos. En tablet vertical la prenda queda junto al formulario y en celular arriba de él. Se probaron menú inferior, filtros de producción, saldo completo, corrección de inventario, validación del configurador y Mi cuenta, sin guardar datos. |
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
| 30 nov 2026 | PR #5: ilustración paramétrica de la prenda en el configurador, documentación de la base de datos, prueba SQL del flujo de pedidos y este documento. |
| 30 nov 2026 | El repositorio pasa a `almeida-crypto/Xokbil-Studio` y la aplicación se publica en https://xokbil-studio.netlify.app. PR #7: filtro de existencias en el inventario. |
| 30 nov 2026 | PR #8: archivos de bordado (A6), imagen de referencia y `.DST` en Supabase Storage, visibles en inventario, configurador y ficha técnica. |
| 30 nov 2026 | PR #9: revisión automática con GitHub Actions, pruebas y compilación en cada pull request. |
| 30 nov 2026 | PR #10: Mi cuenta, con consulta del acceso y cambio de contraseña desde la web. |
| 30 nov 2026 | PR #11: la ficha técnica muestra la clave del hilo junto a su nombre. |
| 30 nov 2026 | PR #12: registro de correcciones de inventario con motivo, autor y fecha (A5). PR #13: logo oficial. |
| 1 dic 2026 | Lectura de archivos `.DST`: dibujo del bordado, bloques de color, hilo por bloque en configurador y ficha, y diseño real a tamaño sobre la guayabera con acercamiento. |
| 3 dic 2026 | PR #27: intro animado del emblema en punto de cruz, sección «Puntada por puntada» y «Hecho para Tekit». La publicación pasa a Vercel (https://xokbil-studio.vercel.app) porque el plan gratuito de Netlify pausó los despliegues al agotar sus créditos del mes. |

## Pendientes en orden propuesto

1. **Capturar el inventario real** con el motivo «Conteo físico» y acordar con el taller en qué etapa se descuenta el material.
2. **Pruebas con usuarios del taller:** usabilidad (formativa y sumativa), lector de pantalla y celular real en la versión publicada, siguiendo los protocolos del reporte de la Unidad 3.
3. **Cargar los archivos reales de bordado** (imagen y `.DST`) de cada diseño desde Inventario, por ejemplo las tiras Meridana y 301 y la estrella que compartió el taller de Tekit.
4. **Metraje y costo** a partir del patronaje validado.
5. **Contraseñas filtradas:** si el proyecto pasa al plan Pro de Supabase, activar **Prevent use of leaked passwords** en **Authentication → Sign In / Providers → Email**. El plan gratuito no lo permite.
6. **Proteger `main`:** en GitHub, exigir que la revisión automática pase antes de fusionar un pull request.

## Datos de prueba que se conservan

Los pedidos TK-2026-001, TK-2026-002 y TK-2026-003 y sus clientes son datos de prueba que se conservan a propósito para mostrar el recorrido. Antes de usar la aplicación con clientes reales, hay que decidir si se eliminan.
