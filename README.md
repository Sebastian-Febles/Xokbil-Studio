# Xokbil Studio

Aplicación web para talleres de confección de Tekit, Yucatán. Mostrador, Producción y Administración trabajan sobre el mismo folio desde que el cliente cotiza o aprueba una prenda hasta su entrega, además del punto de venta en tienda, inventario de materiales y prendas terminadas, compras, gastos, etiquetas y reportes. Los datos y los permisos viven en Supabase.

- **Aplicación publicada:** https://xokbil-studio.vercel.app
- **Documentación técnica:** [`docs/`](docs/README.md)

## Estructura del repositorio

| Ruta | Contenido |
| --- | --- |
| `front/` | Interfaz React + TypeScript, reglas puras de dominio (`front/src/domain/`), estilos y pruebas unitarias (`front/tests/`). |
| `apis/` | Capa de datos: único lugar que consulta a Supabase (`from`, `rpc`, `storage`, `auth`). |
| `back/` | Migraciones SQL (`back/supabase/migrations/`), seeds (`back/supabase/seeds/`), pruebas SQL de permisos (`back/tests/sql/`) y script de estructura (`back/scripts/check-structure.mjs`). |
| `docs/` | Requisitos (casos de uso), sistema de diseño, contrato API, diccionario de base de datos, estado del proyecto y decisiones de arquitectura (ADRs). |
| `public/` | Manifiesto PWA (`manifest.webmanifest`) e íconos estáticos. |

## Reglas de dependencia

Estas reglas se verifican automáticamente en `npm run check:estructura` y en cada compilación (`npm run build`):

1. `front/` importa `apis/`; **nunca** importa `back/`.
2. **Solo `apis/` crea consultas a Supabase.** Ningún archivo de `front/` usa `client.from`, `client.rpc`, `client.storage` ni `client.auth`.
3. `apis/` puede importar **solo tipos** (`import type`) desde `front/src/domain/`; nunca valores, componentes ni páginas.
4. `back/` no importa código de `front/` ni de `apis/`.

## Cómo arrancar

Requisitos: **Node.js 22.12 o posterior** y acceso al proyecto de Supabase del taller.

```bash
npm install
cp .env.example .env.local
# Completa VITE_SUPABASE_URL y VITE_SUPABASE_PUBLISHABLE_KEY (clave sb_publishable_) en .env.local
npm run dev
```

Sin `.env.local`, la aplicación muestra la pantalla **Configuración incompleta**.

### Comandos principales

| Comando | Uso |
| --- | --- |
| `npm run dev` | Servidor local de desarrollo (Vite) |
| `npm test` | Pruebas unitarias de dominio, ilustración y validación de estructura (`front/tests/*.test.ts`) |
| `npm run check:estructura` | Verifica las reglas de dependencia entre `front/`, `apis/` y `back/` |
| `npm run build` | Corre `check:estructura`, revisión de tipos (`tsc --noEmit`) y compilación en `dist/` |
| `npm run preview` | Sirve la compilación local de `dist/` |

## Roles del taller

| Rol | Valor | Alcance |
| --- | --- | --- |
| Administración | `admin` | Acceso completo: punto de venta, ventas, pedidos, cotizaciones, producción, catálogo editable, compras, proveedores, gastos, reportes y preferencias. |
| Mostrador | `counter` | Inicio, punto de venta, ventas de mostrador, pedidos, cotizaciones, clientes, cuentas por cobrar y consulta/movimientos de prendas terminadas. |
| Producción | `production` | Inicio, tablero de producción, fichas técnicas y consulta de productos/materiales (sin importes ni clientes). |

## Publicación y revisión automática

- **Vercel (`vercel.json`):** publica `dist/` desde `main` en https://xokbil-studio.vercel.app con encabezados de seguridad (`Permissions-Policy` habilita `camera=(self)` para el escáner de códigos en Nueva venta) y rutas `HashRouter`. Cada pull request genera una vista previa.
- **Netlify (`netlify.toml`):** publicación anterior en https://xokbil-studio.netlify.app; se conserva con la misma configuración, pero su plan gratuito pausa los despliegues al agotar los créditos del mes.
- **GitHub Actions (`.github/workflows/revision.yml`):** ejecuta `npm test` y `npm run build` (incluyendo `npm run check:estructura`) en cada pull request y cada cambio en `main`.

Para el detalle completo de casos de uso, diseño, contrato de funciones SQL, base de datos y decisiones de arquitectura, consulta [`docs/README.md`](docs/README.md).
