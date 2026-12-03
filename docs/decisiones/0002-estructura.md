# ADR 0002 · Estructura del repositorio (`front`, `apis`, `back`, `docs`)

- **Estado:** Aceptada
- **Fecha:** 2026-12-02

## Contexto

Durante las primeras fases del proyecto, todo el código de interfaz, las reglas de negocio puras y los módulos de acceso a Supabase convivían dentro de `src/features/` y `src/lib/`, mientras que las pruebas de TypeScript y las pruebas SQL compartían `tests/`, y las migraciones vivían en `supabase/`.

Con el crecimiento hacia 4 fases (punto de venta, compras, proveedores, gastos, reportes, cotizaciones y prendas terminadas), esa organización mezclaba componentes visuales con consultas directas a `client.from(...)` y `client.rpc(...)`, dificultando:

- Identificar de un vistazo qué parte de la aplicación habla con Supabase.
- Mantener el contrato entre interfaz y base de datos sin filtraciones de consultas dentro de las pantallas.
- Incorporar nuevas personas o agentes con límites claros entre interfaz, capa de datos, base de datos y documentación.

## Decisión

Reorganizar el repositorio en **cuatro carpetas de primer nivel** conservando el historial de Git mediante `git mv` y sin alterar comportamiento, diseño visual ni consultas SQL:

| Carpeta | Responsabilidad |
| --- | --- |
| `front/` | Todo lo que ve y toca el usuario: aplicación (`src/app/`), acceso (`src/auth/`), pantallas `.tsx` (`src/features/`), componentes reutilizables (`src/ui/`), reglas puras sin red (`src/domain/`), utilidades locales (`src/lib/`) y pruebas unitarias (`tests/`). |
| `apis/` | Capa de datos: la **única** carpeta que importa el cliente de Supabase y ejecuta consultas, RPCs, Storage y Auth. |
| `back/` | Base de datos y verificación: migraciones inmutables (`supabase/migrations/`), semillas (`supabase/seeds/`), pruebas SQL en `rollback` (`tests/sql/`) y script de validación estructural (`scripts/check-structure.mjs`). |
| `docs/` | Documentación viva del producto: índice, requisitos (`CU-01`…), sistema visual, contrato de API, base de datos, estado del proyecto y decisiones de arquitectura (`decisiones/`). |

### Reglas de dependencia

1. **`front/` importa `apis/`; nunca importa `back/`.**
2. **Solo `apis/` crea consultas a Supabase.** Ningún archivo de `front/` puede contener `client.from(`, `client.rpc(`, `client.storage` ni `client.auth`.
3. **`apis/` puede importar SOLO tipos (`import type`) desde `front/src/domain/`;** nunca valores en tiempo de ejecución, componentes ni páginas.
4. **`back/` no importa código de `front/` ni de `apis/`.**

### Cumplimiento automatizado

- El script sin dependencias [`back/scripts/check-structure.mjs`](../../back/scripts/check-structure.mjs) inspecciona los archivos fuente de `front/`, `apis/` y `back/` y termina con código `1` (indicando `archivo:línea`) si detecta cualquier violación a las cuatro reglas.
- Se ejecuta con `npm run check:estructura` y forma parte del primer paso de `npm run build` (`npm run check:estructura && tsc --noEmit && vite build`), de modo que también corre automáticamente en GitHub Actions en cada pull request.
- [`front/tests/structure.test.ts`](../../front/tests/structure.test.ts) prueba el verificador contra el repositorio real y contra escenarios controlados que violan cada regla.

## Consecuencias

### Positivas
- Frontera verificable mecánicamente: ninguna pantalla vuelve a acoplarse directamente al esquema de tablas o RPCs de Supabase.
- `front/src/features/` contiene exclusivamente componentes `.tsx`, y toda la superficie de red del proyecto queda concentrada en 13 archivos dentro de `apis/`.
- Los cambios en las pruebas o migraciones de base de datos quedan agrupados en `back/` sin interferir con el árbol de interfaz.

### Compromisos asumidos
- `apis/` no puede reutilizar constantes o helpers de tiempo de ejecución de `front/src/domain/` (solo `import type`); cuando un módulo de datos necesita normalizar respuestas o listas cerradas, mantiene su propio mapeo local mínimo o recibe los datos ya validados desde `front/`.
- La configuración raíz (`index.html`, `tsconfig.json`, `package.json`, `.gitignore`) apunta a las nuevas rutas `front/` y `back/` manteniendo la salida de Vite en `dist/` para que Netlify y GitHub Actions sigan operando sin cambios.
