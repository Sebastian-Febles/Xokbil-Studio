# `front/` · Interfaz de usuario y dominio

Contiene todo lo que ve y toca el usuario en el navegador, junto con las reglas puras de negocio y sus pruebas unitarias.

## Qué contiene

| Ruta | Responsabilidad |
| --- | --- |
| `front/src/main.tsx` | Punto de entrada React (`HashRouter`) y estilos globales (`styles.css`). |
| `front/src/app/` | Enrutamiento con carga diferida (`App.tsx`) y navegación responsiva por rol (`WorkshopShell.tsx`). |
| `front/src/auth/` | Pantalla de acceso y gestión de sesión en interfaz (`WorkshopAccess.tsx`), sin llamadas directas a Supabase. |
| `front/src/features/` | Componentes `.tsx` por módulo: `account`, `customers`, `dashboard`, `inventory`, `orders`, `preferences`, `production`, `purchases`, `reports` y `sales`. |
| `front/src/ui/` | Componentes reutilizables (`DataTable`, `DataToolbar`, `Drawer`, `BottomSheet`, `PageHeader`, `KpiCard`, `StockBadge`, `EmptyState`, `LoadingData`, `ThemeToggle`, `WorkshopLogo`, `Garment`, `DstPreview`, `visuals`). |
| `front/src/domain/` | Reglas puras sin red ni dependencias de React: pedidos, cotizaciones, ventas, inventario, prendas terminadas, reportes, código de barras Code 128-B, CSV, cuenta y decodificación de `.DST`. |
| `front/src/lib/` | Utilidades del navegador: formato de moneda/búsqueda (`format.ts`) y descarga CSV / fechas de Mérida (`csvDownload.ts`). |
| `front/src/assets/` | Recursos gráficos optimizados (logo WebP). |
| `front/tests/` | Pruebas unitarias `*.test.ts` ejecutadas con `node --experimental-strip-types --test`. |

## Qué puede importar

- **Permitido:** módulos internos de `front/`, librerías de `package.json` y funciones o tipos de `apis/`.
- **Prohibido:** importar cualquier archivo de `back/`.
- **Prohibido:** llamar directamente a Supabase (`client.from`, `client.rpc`, `client.storage`, `client.auth`). Toda comunicación con Supabase pasa por `apis/`.

## Cómo se prueba

```bash
# Pruebas unitarias de dominio, ilustración y reglas de estructura
npm test

# Validación de estructura + tipos TypeScript + compilación de producción
npm run build

# Revisión manual en navegador a 375, 768 y 1280 px (claro y oscuro)
npm run dev
```
