# Sistema de diseño — Xokbil Studio

La interfaz de Xokbil Studio está diseñada para trabajo diario en mostrador, corte y bordado: sobria, legible a distancia de brazo, plana (sin degradados decorativos ni sombras en tarjetas fijas) y utilizable tanto con ratón/teclado como en pantallas táctiles. Todos los tokens viven en [`front/src/styles.css`](../front/src/styles.css).

## 1. Paletas de color (claro y oscuro)

El tema sigue por defecto la preferencia del sistema operativo y puede alternarse manualmente en ciclo **Sistema → Claro → Oscuro** mediante [`ThemeToggle.tsx`](../front/src/ui/ThemeToggle.tsx) (guardado en `localStorage` bajo `xokbil-tema` y aplicado con `data-theme="light" | "dark"` en `<html>`).

### Tema claro (lino cálido + bosque)

| Token | Valor | Uso |
| --- | --- | --- |
| `--bg` | `#F6F4EF` | Fondo general de la aplicación |
| `--surface` / `--surface-raised` | `#FFFFFF` | Tarjetas, tablas, paneles y campos |
| `--surface-muted` | `#F0F2EE` | Fondos secundarios, cabeceras de tabla y píldoras |
| `--border` / `--border-control` | `#CFD8D0` / `#728379` | Divisiones de 1 px y bordes de controles interactivos |
| `--text` / `--muted` | `#1D302A` / `#52645B` | Texto principal y texto auxiliar |
| `--action` / `--on-action` | `#2B6350` / `#FFFFFF` | Acción primaria (hover `#225240`, active `#1A4334`) |
| `--nav-bg` / `--nav-active` | `#142B25` / `#315846` | Barra lateral escritorio y carril tableta |
| `--brand-sand` | `#F4E7CE` | Greca artesanal de identidad en cabecera |

### Tema oscuro (grafito neutro + jade)

| Token | Valor | Uso |
| --- | --- | --- |
| `--bg` | `#0C0E0F` | Fondo general |
| `--surface` / `--surface-raised` | `#131618` / `#1A1E21` | Tarjetas base y superficies elevadas |
| `--surface-muted` | `#171A1D` | Fondos secundarios y cabeceras de tabla |
| `--border` / `--border-control` | `#262B30` / `#5E6872` | Divisiones de 1 px y bordes de controles |
| `--text` / `--muted` | `#F2F4F3` / `#A1AAB1` | Texto principal y auxiliar |
| `--action` / `--on-action` | `#3DDC97` / `#05291B` | Acción primaria (hover `#5FE6AA`, active `#2BC584`) |
| `--nav-bg` / `--nav-active` | `#090B0C` / `#10302A` | Barra lateral y estado activo (`--nav-active-text: #6EEBB0`) |
| `--brand-sand` | `#F4E7CE` | Greca de marca |

### Semántica y etapas de producción

| Estado | Claro (texto / fondo) | Oscuro (texto / fondo) |
| --- | --- | --- |
| Información / Corte | `#2F4E7A` / `#E8EFF8` | `#7CB4FF` (`#8EC1FF`) / `#13243A` |
| Éxito / Listo | `#24573C` / `#E1F1E7` | `#6EE7A8` / `#0F2A1F` |
| Aviso / Pendiente | `#704800` / `#FFF1C9` | `#F5C451` / `#2E2410` |
| Error | `#96372E` / `#FBE8E4` | `#FF8A80` / `#351716` |
| Bordado | `#633475` / `#F0E8F6` | `#D7AEFB` / `#2A1838` |
| Confección | `#783E23` / `#F9E8DC` | `#FFB38A` / `#35190F` |
| Entregado | `#3B5144` / `#E7ECE8` | `#C2CAD0` / `#1E2328` |

## 2. Tipografía, ritmo y superficies

- **Familia:** `"Segoe UI", Arial, sans-serif` (`--font-ui`), sin carga de fuentes web externas que retrasen el primer pintado.
- **Escala fija:**
  - `--type-caption`: `12px` (metadatos y notas auxiliares; nunca texto menor a 12 px).
  - `--type-label`: `14px` (etiquetas y controles compactos).
  - `--type-body`: `16px` (`line-height: 1.45`; también tamaño mínimo en inputs para evitar zoom automático en iOS/iPadOS).
  - `--type-title`: `20px` (`h2`, peso `600`, `line-height: 1.25`).
  - `--type-page`: `24px` (`h1`, peso `700`, `line-height: 1.25`).
- **Cifras alineadas:** Todas las celdas numéricas e importes (`.numeric-cell`, `.money`) usan `font-variant-numeric: tabular-nums` y alineación al final (`text-align: end`).
- **Geometría plana:**
  - Radios sobrios: `6px` en controles y etiquetas (`--radius-sm`), `8px` en tarjetas y paneles (`--radius-md`).
  - Las tarjetas fijas y tablas se delimitan con borde de `1px solid var(--border)` y **sin sombra**.
  - La única elevación (`--shadow-1`) se reserva para capas flotantes: paneles desplegables, cajones laterales (`Drawer`), hojas inferiores (`BottomSheet`) y el panel emergente del carril en tableta.

## 3. Componentes reutilizables (`front/src/ui/`)

| Componente | Archivo | Propósito |
| --- | --- | --- |
| `PageHeader` | [`PageHeader.tsx`](../front/src/ui/PageHeader.tsx) | Encabezado de página con título `h1`, subtítulo y acciones principales. |
| `KpiCard` | [`KpiCard.tsx`](../front/src/ui/KpiCard.tsx) | Indicador numérico compacto para panel de inicio y reportes. |
| `DataToolbar` | [`DataToolbar.tsx`](../front/src/ui/DataToolbar.tsx) | Barra de búsqueda, filtros y acciones sobre listados. |
| `DataTable` | [`DataTable.tsx`](../front/src/ui/DataTable.tsx) | Tabla adaptable (filas de 56 px en escritorio, tarjetas legibles en móvil). |
| `Drawer` | [`Drawer.tsx`](../front/src/ui/Drawer.tsx) | Cajón lateral de 440 px para detalles, formularios de alta/ajuste y resúmenes. |
| `BottomSheet` | [`BottomSheet.tsx`](../front/src/ui/BottomSheet.tsx) | Hoja inferior táctil usada en móvil (menú **Más** y acciones rápidas). |
| `StockBadge` | [`StockBadge.tsx`](../front/src/ui/StockBadge.tsx) | Insignia de estado de existencias (agotado, bajo mínimo, disponible). |
| `EmptyState` | [`EmptyState.tsx`](../front/src/ui/EmptyState.tsx) | Estado vacío claro con mensaje orientador y acción sugerida. |
| `LoadingData` | [`LoadingData.tsx`](../front/src/ui/LoadingData.tsx) | Estado de carga y error con botón **Reintentar** para páginas con datos remotos. |
| `Garment` + `garmentShape` | [`Garment.tsx`](../front/src/ui/Garment.tsx) | Ilustración SVG paramétrica de guayabera, guayamisa y filipina con tela, cuello, manga, bolsas, alforzas y bordado a escala real. |
| `DstPreview` | [`DstPreview.tsx`](../front/src/ui/DstPreview.tsx) | Decodificación en memoria, caché, renderizado SVG y descarga segura de archivos Tajima `.DST`. |
| `ThemeToggle` | [`ThemeToggle.tsx`](../front/src/ui/ThemeToggle.tsx) | Selector cíclico Sistema / Claro / Oscuro. |
| `WorkshopLogo` y `visuals` | [`WorkshopLogo.tsx`](../front/src/ui/WorkshopLogo.tsx), [`visuals.tsx`](../front/src/ui/visuals.tsx) | Logotipo oficial, greca decorativa e íconos SVG vectoriales unificados (20 × 20 px). |
| `useFloatingAlign` | [`useFloatingAlign.ts`](../front/src/ui/useFloatingAlign.ts) | Posicionamiento de paneles flotantes evitando desbordes fuera de la ventana. |

## 4. Menú y navegación por dispositivo

La carcasa [`WorkshopShell.tsx`](../front/src/app/WorkshopShell.tsx) adapta la navegación a tres rangos de ancho y filtra los grupos según el rol activo:

| Dispositivo | Punto de corte | Patrón de navegación | Detalles clave |
| --- | --- | --- | --- |
| **Escritorio** | `≥ 1024 px` | Barra lateral fija izquierda de `248 px` (`--sidebar-width`) + cabecera superior de `72 px`. | Botón CTA superior (**Nueva venta** para `admin`/`counter`, **Producción** para `production`) y grupos plegables cuyo estado se guarda por rol en `localStorage` (`xokbil-menu-grupos`). |
| **Tableta** | `768 px – 1023 px` | Carril compacto izquierdo de `72 px` (`--tablet-rail`) + cabecera de `56 px`. | Íconos con etiqueta corta; los grupos con subsecciones abren un panel flotante a la derecha (se cierra con `Escape`, clic exterior o al elegir destino). |
| **Móvil** | `< 768 px` | Barra inferior fija de `64 px` (`--mobile-nav-height`) con **5 destinos** + cabecera de `56 px`. | Destinos: **Inicio**, **Pedidos** (o **Fichas**), botón central destacado (**Vender** o **Producción**), **Productos** y **Más**. Al tocar **Más** se abre un `BottomSheet` con mosaico de accesos rápidos y secciones por grupo, más el cambio de tema y el botón de salida. Cuando existe el indicador flotante de vista previa de Netlify (`#nl-badge-frame`), la barra inferior y el botón flotante del POS se elevan automáticamente para evitar traslapes. |

## 5. Accesibilidad e impresión

- **Objetivos táctiles:** mínimo `44 × 44 px` (`--touch: 44px`) en botones, enlaces de navegación, selectores e íconos accionables.
- **Contraste y foco:** contraste WCAG 2.2 AA en ambos temas; anillo de foco visible de `3 px` (`--focus` sobre contenido y `--focus-on-nav` sobre navegación oscura) y enlace **Saltar al contenido** (`.skip-link`).
- **Movimiento reducido:** `@media (prefers-reduced-motion: reduce)` desactiva animaciones de paneles, botones, esqueletos y transiciones de la ilustración de prenda.
- **Impresión (`@media print`):** fuerza el esquema claro sobre fondo blanco, oculta cabeceras, menús y botones de pantalla, y soporta tres formatos dedicados:
  - **Ticket térmico de 80 mm** para ventas de mostrador.
  - **Hoja A4** para cotizaciones, fichas técnicas de producción y cortes del día.
  - **Etiquetas de 50 × 30 mm** con código de barras **Code 128-B** para prendas terminadas.
