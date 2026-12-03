# Reglas del equipo · Xokbil Studio

Este archivo reúne las normas obligatorias de trabajo para quienes desarrollan o revisan código en este repositorio.

## Antes de implementar

- Lee [`docs/requisitos.md`](docs/requisitos.md) y [`docs/contrato-api.md`](docs/contrato-api.md) antes de agregar o modificar funcionalidad.
- Consulta [`docs/diseno.md`](docs/diseno.md) para respetar tokens, contraste, componentes reutilizables y navegación por dispositivo.
- Revisa [`docs/decisiones/0001-arquitectura.md`](docs/decisiones/0001-arquitectura.md) y [`docs/decisiones/0002-estructura.md`](docs/decisiones/0002-estructura.md) para mantener la arquitectura vigente.

## Reglas de dependencia (verificadas por `npm run check:estructura`)

- `front/` importa `apis/`; nunca importa `back/`.
- Solo `apis/` crea consultas a Supabase. Ningún archivo de `front/` usa `client.from`, `client.rpc`, `client.storage` ni `client.auth`.
- `apis/` puede importar **solo tipos** (`import type`) de `front/src/domain/`; nunca componentes, páginas ni valores en tiempo de ejecución.
- `back/` no importa código de `front/` ni de `apis/`.

## Flujo de Git y revisión

- Trabaja en **una rama por cambio** a partir de `main` y abre un **pull request revisado** antes de fusionar.
- Escribe todos los **commits en español**, claros y concretos.
- Nunca hagas cambios directos en `main` ni fusiones sin que pase la revisión automática de GitHub Actions.

## Pruebas obligatorias

Antes de confirmar o abrir un PR deben pasar sin errores:

1. `npm test` (reglas puras de dominio, ilustración y pruebas del validador de estructura).
2. `npm run build` (ejecuta `npm run check:estructura`, `tsc --noEmit` y `vite build`).

Para cambios en base de datos, sigue el flujo documentado en [`back/README.md`](back/README.md) (ensayo en `begin…rollback`, aplicación, renombrado a la versión aplicada y revisión de alertas de seguridad).

## Seguridad y secretos

- **Sin secretos en el repositorio.** Nunca guardes claves `service_role`, contraseñas ni archivos `.env.local` en Git.
- En el cliente únicamente se utiliza la clave publicable de Supabase (`VITE_SUPABASE_PUBLISHABLE_KEY`, con prefijo `sb_publishable_`).
- Los permisos por rol se aplican siempre en Supabase (RLS y funciones `security definer` detrás de wrappers en `public`), nunca solo en la interfaz.

## Accesibilidad y respuesta por dispositivo

- **Objetivos táctiles:** mínimo `44 × 44 px` en botones, enlaces, pestañas y casillas.
- **Contraste:** cumplir **WCAG 2.2 AA** (4.5:1 en texto, 3:1 en controles, foco y gráficas) tanto en tema claro como en tema oscuro.
- **Entradas en táctil:** mantener `font-size: 16px` en `input`, `select` y `textarea` en dispositivos táctiles (`@media (pointer: coarse), (max-width: 1023px)`) para evitar zoom automático en iOS/Safari.
- **Movimiento reducido e impresión:** respetar `prefers-reduced-motion` e imprimir siempre en claro.
- **Validación visual obligatoria en tres anchos:** `375 px` (celular), `768 px` (tableta) y `1280 px` (escritorio), sin desbordamiento horizontal ni palabras partidas letra por letra.
