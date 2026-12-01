# Xokbil Studio

Aplicación web para talleres de confección de Tekit, Yucatán. Mostrador, Producción y Administración trabajan con el mismo folio desde que el cliente aprueba la prenda hasta que la recibe. Los datos y los permisos viven en Supabase.

**Versión publicada:** https://xokbil-studio.netlify.app

## Requisitos

- Node.js 22.12 o posterior.
- Acceso al proyecto de Supabase del taller y una cuenta con membresía en el taller.

## Configuración

1. Instala las dependencias con `npm ci`.
2. Copia `.env.example` a `.env.local` y completa `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` (la clave **publishable**, que empieza con `sb_publishable_`).
3. Inicia el servidor con `npm run dev` y abre la URL que indica Vite.

Sin `.env.local` la aplicación muestra **Configuración incompleta**.

## Comandos

| Comando | Uso |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm test` | Pruebas de reglas de pedidos, inventario, archivos de bordado, lectura de DST e ilustración de la prenda |
| `npm run build` | Revisión de tipos y compilación en `dist/` |
| `npm run preview` | Sirve la compilación local |

Las rutas usan fragmentos (`#/pedidos`), así que cualquier servidor estático puede servir `dist/` sin reglas adicionales.

## Publicación

La aplicación está publicada en https://xokbil-studio.netlify.app desde la rama `main` de `almeida-crypto/Xokbil-Studio`. `netlify.toml` define la compilación, la versión de Node y los encabezados de seguridad. En Netlify, en **Site configuration → Environment variables**, se configuran `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` con los mismos valores de `.env.local`. La clave publicable queda dentro de la página compilada, por eso nunca debe usarse la clave secreta.

Cada fusión en `main` publica una versión nueva, y cada pull request genera una URL de prueba.

## Revisión automática

`.github/workflows/revision.yml` corre `npm test` y `npm run build` con Node 22 en cada pull request y en cada cambio de `main`. El resultado aparece en el pull request como **Revisión / Pruebas y compilación**. Si falla, revisa el detalle en la pestaña **Checks** antes de fusionar.

## Cuentas y roles

Crea las cuentas en Supabase en **Authentication → Users → Add user → Create new user**. Después asigna el rol con el UID de la cuenta en SQL Editor:

```sql
insert into public.workshop_members (workshop_id, user_id, role)
select id, '<UID de Authentication>'::uuid, 'admin'
from public.workshops
where slug = 'xokbil-studio';
```

| Rol | Valor | Puede |
| --- | --- | --- |
| Administración | `admin` | Todo: clientes, pedidos, abonos, producción e inventario editable |
| Mostrador | `counter` | Clientes, pedidos y abonos |
| Producción | `production` | Tablero de producción, fichas técnicas y consulta del inventario, sin importes ni clientes |

Cada persona cambia su contraseña en **Mi cuenta**, en el encabezado. Primero confirma la actual. La nueva debe tener al menos 8 caracteres, con letras y números. Al guardarla, se cierran sus sesiones en otros equipos.

## Qué hace la aplicación

- **Clientes.** Alta, búsqueda por nombre o teléfono e historial de pedidos.
- **Pedidos.** El configurador captura prenda, talla, cantidad, tela, piezas, alforzas y bordado, y dibuja una vista de referencia que cambia con cada opción. Si el bordado tiene `.DST`, la vista muestra el diseño real a su tamaño sobre la guayabera, con los hilos elegidos y un botón para acercarse. Con el precio acordado, el anticipo y la aprobación del cliente, Supabase genera el folio y guarda el pedido, el anticipo, la orden de producción y la ficha técnica en una sola transacción.
- **Pagos.** Abonos parciales o liquidación del saldo. Supabase valida el saldo y no duplica un abono si se reintenta.
- **Producción.** Lista o tablero de Pendiente a Entregado. La entrega se bloquea mientras quede saldo.
- **Ficha técnica.** Conserva la especificación aprobada y se imprime o guarda como PDF desde el navegador.
- **Inventario.** Telas, hilos y bordados. Administración da de alta registros y corrige el nombre y la existencia contada. La clave no cambia después del alta. Si otra cuenta cambió el registro, se muestran los datos vigentes en lugar de sobrescribirlos. Cada cambio de existencia pide un motivo (conteo físico, compra recibida, uso en producción, merma o daño u otro) y queda en un registro con autor y fecha, que Administración consulta al corregir.
- **Archivos de bordado.** Administración carga la imagen de referencia y el archivo Tajima `.DST` de cada diseño. La imagen aparece en el inventario, en el paso Bordado del configurador y en la ficha técnica, y todos los roles pueden descargar el `.DST`. Los archivos viven en un bucket privado de Supabase Storage. La web lee el `.DST`, que es una lista de coordenadas sin colores, y lo dibuja con sus bloques de color. En el configurador se elige un hilo para cada bloque y la ficha técnica lista esos hilos en el orden en que la máquina se detiene.

En pantallas estrechas la navegación pasa a una barra inferior. `public/manifest.webmanifest` permite instalar la web desde navegadores compatibles.

## Estructura

```
src/
  main.tsx                 Punto de entrada
  app/                     Rutas por rol, encabezado y navegación
  auth/                    Inicio de sesión y membresías del taller
  domain/                  Reglas sin dependencias: pedidos e inventario
  features/
    account/               Mi cuenta y cambio de contraseña
    customers/             Directorio de clientes
    dashboard/             Panel principal
    inventory/             Catálogo e inventario editable
    orders/                Configurador, pedidos, abonos y ficha técnica
    production/            Tablero de producción
  lib/                     Cliente de Supabase, carga de datos y formatos
  ui/                      Iconos e ilustración de la prenda (`garmentShape.ts` tiene sus reglas)
  styles.css               Tailwind, paleta y componentes
supabase/
  migrations/              Esquema, permisos y funciones de negocio
  seed.sql                 Datos para un Supabase local
tests/
  *.test.ts                Pruebas con `node --test`
  sql/                     Pruebas de permisos por rol; terminan en `rollback`
docs/                      Documentos del proyecto
```

Cada funcionalidad tiene una vista (`Customers.tsx`), una página que carga los datos (`CustomersPage.tsx`) y, si hace falta, sus consultas (`customerData.ts`).

## Base de datos

Las migraciones de `supabase/migrations/` se aplican en orden. Crean el taller `xokbil-studio`, el catálogo inicial (telas, hilos, bordados y la plantilla Clásica Tekit) y las reglas de acceso por rol. Las existencias empiezan en cero hasta capturar el conteo del taller.

Para probar los permisos, ejecuta un archivo de `tests/sql/` en SQL Editor después de las migraciones. Cada prueba crea cuentas temporales y deshace todo al final.

`supabase/seed_demo.sql` carga datos ficticios para demostraciones: telas e hilos con existencias, los bordados Tira Meridana, Tira 301 y Estrella de mar, 8 clientes y 10 pedidos en todas las etapas. Usa las mismas funciones que la web y no duplica nada si se ejecuta otra vez.

[`docs/BASE_DE_DATOS.md`](docs/BASE_DE_DATOS.md) contiene el diagrama entidad-relación, el diccionario de datos, los permisos por rol y las funciones de negocio.

## Estado y pendientes

[`docs/ESTADO_DEL_PROYECTO.md`](docs/ESTADO_DEL_PROYECTO.md) resume el avance por actividad, las pruebas realizadas y los pendientes. Los principales:

- Capturar el inventario real y acordar con el taller en qué etapa se descuenta el material y si las correcciones de existencia se registran con motivo y autor.
- Cargar los archivos reales de bordado de cada diseño.
- Calcular el metraje con el patronaje validado. Hoy el configurador guarda un solo diseño por pedido.
- Probar la aplicación con el taller, con lector de pantalla y en un celular real usando la versión publicada.

[Cronograma](https://app.notion.com/p/939fe7032df2425a85d822b387956294) · [Prototipo](https://www.figma.com/proto/GV7G3XNhdq0gYMi5aNc5Cl?node-id=9-828)
