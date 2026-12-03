import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { roleLabels, type WorkshopRole } from '../auth/WorkshopAccess'
import { BottomSheet } from '../ui/BottomSheet'
import { ThemeToggle } from '../ui/ThemeToggle'
import { Greca, Icon, type IconName } from '../ui/visuals'
import { XokbilEmblem } from '../ui/XokbilEmblem'

export type NavLinkItem = {
  to: string
  label: string
  icon?: IconName
  roles: readonly WorkshopRole[]
}

export type NavGroup = {
  id: string
  label: string
  shortLabel: string
  icon: IconName
  roles: readonly WorkshopRole[]
  /** Si el grupo navega directo a una sola pantalla sin submenú. */
  to?: string
  items?: readonly NavLinkItem[]
}

const routeAccess: Record<string, readonly WorkshopRole[]> = {
  '/': ['admin', 'counter', 'production'],
  '/venta': ['admin', 'counter'],
  '/ventas': ['admin', 'counter'],
  '/pedidos': ['admin', 'counter'],
  '/produccion': ['admin', 'production'],
  '/inventario': ['admin', 'counter', 'production'],
  '/clientes': ['admin', 'counter'],
  '/compras': ['admin'],
  '/proveedores': ['admin'],
  '/gastos': ['admin'],
  '/reportes': ['admin'],
  '/preferencias': ['admin'],
  '/cuenta': ['admin', 'counter', 'production'],
}

export const navGroups: readonly NavGroup[] = [
  {
    id: 'inicio',
    label: 'Inicio',
    shortLabel: 'Inicio',
    icon: 'home',
    to: '/',
    roles: ['admin', 'counter', 'production'],
  },
  {
    id: 'pedidos',
    label: 'Pedidos',
    shortLabel: 'Pedidos',
    icon: 'orders',
    roles: ['admin', 'counter'],
    items: [
      { to: '/pedidos/configurador', label: 'Nuevo pedido', icon: 'plus', roles: ['admin', 'counter'] },
      { to: '/pedidos', label: 'Pedidos', icon: 'orders', roles: ['admin', 'counter'] },
      { to: '/pedidos?vista=cotizaciones', label: 'Cotizaciones', icon: 'calendar', roles: ['admin', 'counter'] },
    ],
  },
  {
    id: 'produccion',
    label: 'Producción',
    shortLabel: 'Produc.',
    icon: 'board',
    roles: ['admin', 'production'],
    items: [
      { to: '/produccion', label: 'Tablero', icon: 'board', roles: ['admin', 'production'] },
      { to: '/produccion?vista=fichas', label: 'Fichas técnicas', icon: 'print', roles: ['admin', 'production'] },
    ],
  },
  {
    id: 'productos',
    label: 'Productos',
    shortLabel: 'Prod.',
    icon: 'box',
    roles: ['admin', 'counter', 'production'],
    items: [
      { to: '/inventario?tab=prendas', label: 'Prendas terminadas', icon: 'sew', roles: ['admin', 'counter', 'production'] },
      { to: '/inventario?tab=telas', label: 'Materiales', icon: 'layers', roles: ['admin', 'counter', 'production'] },
      { to: '/inventario?tab=bordados', label: 'Bordados', icon: 'stitch', roles: ['admin', 'counter', 'production'] },
      { to: '/inventario?tab=ajustes', label: 'Ajustes de stock', icon: 'list', roles: ['admin', 'counter', 'production'] },
      { to: '/inventario?tab=etiquetas', label: 'Etiquetas', icon: 'barcode', roles: ['admin', 'counter', 'production'] },
    ],
  },
  {
    id: 'ventas',
    label: 'Ventas',
    shortLabel: 'Ventas',
    icon: 'receipt',
    to: '/ventas',
    roles: ['admin', 'counter'],
  },
  {
    id: 'clientes',
    label: 'Clientes',
    shortLabel: 'Clientes',
    icon: 'people',
    roles: ['admin', 'counter'],
    items: [
      { to: '/clientes', label: 'Clientes', icon: 'people', roles: ['admin', 'counter'] },
      { to: '/clientes?vista=por-cobrar', label: 'Cuentas por cobrar', icon: 'wallet', roles: ['admin', 'counter'] },
    ],
  },
  {
    id: 'compras',
    label: 'Compras y gastos',
    shortLabel: 'Compras',
    icon: 'truck',
    roles: ['admin'],
    items: [
      { to: '/compras', label: 'Compras', icon: 'cart', roles: ['admin'] },
      { to: '/proveedores', label: 'Proveedores', icon: 'truck', roles: ['admin'] },
      { to: '/gastos', label: 'Gastos', icon: 'wallet-out', roles: ['admin'] },
    ],
  },
  {
    id: 'reportes',
    label: 'Reportes',
    shortLabel: 'Reportes',
    icon: 'chart',
    to: '/reportes',
    roles: ['admin'],
  },
  {
    id: 'preferencias',
    label: 'Preferencias',
    shortLabel: 'Ajustes',
    icon: 'settings',
    roles: ['admin', 'counter', 'production'],
    items: [
      { to: '/preferencias?tab=taller', label: 'Taller', icon: 'pin', roles: ['admin'] },
      { to: '/preferencias?tab=precios', label: 'Precios', icon: 'tag', roles: ['admin'] },
      { to: '/preferencias?tab=equipo', label: 'Equipo', icon: 'team', roles: ['admin'] },
      { to: '/cuenta', label: 'Mi cuenta', icon: 'people', roles: ['admin', 'counter', 'production'] },
    ],
  },
]

export function canOpen(role: WorkshopRole, path: string) {
  const allowed = routeAccess[path]
  return Boolean(allowed && allowed.includes(role))
}

/** Determina si un enlace del menú está activo considerando pathname y query pertinentes. */
export function isNavLinkActive(to: string, pathname: string, search: string): boolean {
  const [targetPath, targetQuery = ''] = to.split('?')
  const params = new URLSearchParams(search)
  const targetParams = new URLSearchParams(targetQuery)

  if (targetPath === '/') return pathname === '/'
  if (targetPath === '/pedidos/configurador') return pathname === '/pedidos/configurador'
  if (targetPath === '/pedidos') {
    const targetVista = targetParams.get('vista')
    if (targetVista === 'cotizaciones') {
      return (pathname === '/pedidos' && params.get('vista') === 'cotizaciones')
        || pathname.startsWith('/cotizaciones/')
    }
    return (pathname === '/pedidos' && params.get('vista') !== 'cotizaciones')
      || (pathname.startsWith('/pedidos/') && pathname !== '/pedidos/configurador')
  }
  if (targetPath === '/produccion') {
    const targetVista = targetParams.get('vista')
    if (targetVista === 'fichas') {
      return (pathname === '/produccion' && params.get('vista') === 'fichas')
        || pathname.startsWith('/fichas/')
    }
    return pathname === '/produccion' && params.get('vista') !== 'fichas'
  }
  if (targetPath === '/clientes') {
    const targetVista = targetParams.get('vista')
    if (targetVista === 'por-cobrar') {
      return pathname === '/clientes' && params.get('vista') === 'por-cobrar'
    }
    return pathname === '/clientes' && params.get('vista') !== 'por-cobrar'
  }
  if (targetPath === '/inventario') {
    if (pathname !== '/inventario') return false
    const currentTab = params.get('tab') || 'prendas'
    const targetTab = targetParams.get('tab') || 'prendas'
    if (targetTab === 'telas') return currentTab === 'telas' || currentTab === 'hilos'
    return currentTab === targetTab
  }
  if (targetPath === '/preferencias') {
    if (pathname !== '/preferencias') return false
    const currentTab = params.get('tab') || 'taller'
    const targetTab = targetParams.get('tab') || 'taller'
    return currentTab === targetTab
  }
  return pathname === targetPath
}

function isGroupActive(group: NavGroup, pathname: string, search: string, role: WorkshopRole): boolean {
  if (group.to) return isNavLinkActive(group.to, pathname, search)
  return (group.items ?? []).some((item) => item.roles.includes(role) && isNavLinkActive(item.to, pathname, search))
}

const GROUPS_STORAGE_KEY = 'xokbil-menu-grupos'

function defaultExpandedForRole(role: WorkshopRole): Record<string, boolean> {
  if (role === 'production') return { produccion: true, productos: true }
  if (role === 'counter') return { pedidos: true, productos: true, clientes: true }
  return { pedidos: true, productos: true }
}

function readExpandedGroups(role: WorkshopRole): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(GROUPS_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, Record<string, boolean>>
      if (parsed && typeof parsed[role] === 'object' && parsed[role] !== null) {
        return parsed[role]
      }
    }
  } catch { /* Sin almacenamiento persistente, usa el estado inicial del rol. */ }
  return defaultExpandedForRole(role)
}

function writeExpandedGroups(role: WorkshopRole, groups: Record<string, boolean>) {
  try {
    const raw = localStorage.getItem(GROUPS_STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as Record<string, Record<string, boolean>>) : {}
    const next = typeof parsed === 'object' && parsed !== null ? { ...parsed, [role]: groups } : { [role]: groups }
    localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(next))
  } catch { /* Conserva expansiones solo durante la sesión. */ }
}

/** Página informativa para rutas bloqueadas, pendientes o inexistentes. */
export function Notice({ title, detail, children }: { title: string; detail: string; children?: ReactNode }) {
  return <section className="card empty" aria-labelledby="notice-title">
    <h1 id="notice-title" tabIndex={-1}>{title}</h1>
    <p>{detail}</p>
    {children}
  </section>
}

export function WorkshopShell({
  role, workshopName, controls, pendingCount = 0, children,
}: {
  role: WorkshopRole
  workshopName: string
  controls: ReactNode
  pendingCount?: number
  children: ReactNode
}) {
  const location = useLocation()
  const previousLocation = useRef({ pathname: location.pathname, search: location.search, hash: '' })
  const main = useRef<HTMLElement>(null)
  const railRef = useRef<HTMLElement>(null)
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => readExpandedGroups(role))
  const [tabletGroupId, setTabletGroupId] = useState<string | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const tabletPanelId = useId()

  useEffect(() => {
    setExpanded(readExpandedGroups(role))
    setTabletGroupId(null)
    setMoreOpen(false)
  }, [role])

  useEffect(() => {
    const heading = main.current?.querySelector('h1')
    document.title = heading ? `${heading.textContent} | Xokbil Studio` : 'Xokbil Studio'
    const pathChanged = previousLocation.current.pathname !== location.pathname
    const searchChanged = previousLocation.current.search !== location.search
    const hashChanged = previousLocation.current.hash !== location.hash
    previousLocation.current = { pathname: location.pathname, search: location.search, hash: location.hash }
    if (pathChanged || searchChanged) {
      setTabletGroupId(null)
      setMoreOpen(false)
    }
    if (location.hash && (pathChanged || hashChanged)) {
      const target = document.getElementById(location.hash.slice(1))
      if (target && main.current?.contains(target)) {
        target.focus({ preventScroll: true })
        target.scrollIntoView({ block: 'nearest' })
        return
      }
    }
    if (pathChanged) {
      heading?.focus({ preventScroll: true })
      window.scrollTo(0, 0)
    }
  }, [location.pathname, location.search, location.hash, role])

  useEffect(() => {
    if (!tabletGroupId) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        const trigger = railRef.current?.querySelector<HTMLButtonElement>(`[data-rail-group="${tabletGroupId}"]`)
        setTabletGroupId(null)
        trigger?.focus()
      }
    }
    function onPointerDown(event: MouseEvent) {
      if (railRef.current && !railRef.current.contains(event.target as Node)) {
        setTabletGroupId(null)
      }
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onPointerDown)
    }
  }, [tabletGroupId])

  const visibleGroups = navGroups
    .filter((group) => group.roles.includes(role))
    .map((group) => ({
      ...group,
      items: group.items?.filter((item) => item.roles.includes(role)),
    }))
    .filter((group) => group.to || (group.items && group.items.length > 0))

  function toggleGroup(id: string) {
    setExpanded((current) => {
      const next = { ...current, [id]: !current[id] }
      writeExpandedGroups(role, next)
      return next
    })
  }

  const canSell = canOpen(role, '/venta')
  const label = roleLabels[role]
  const activeTabletGroup = visibleGroups.find((group) => group.id === tabletGroupId)
  const pendingBadge = pendingCount > 0
    ? <span className="nav-badge" aria-label={`${pendingCount} tareas pendientes`}>{pendingCount > 99 ? '99+' : pendingCount}</span>
    : null

  return <div className="shell">
    <a className="skip-link" href="#contenido" onClick={(event) => { event.preventDefault(); main.current?.focus() }}>
      Saltar al contenido
    </a>

    <header className="app-header">
      <Link to="/" className="brand" aria-label="Xokbil Studio, inicio">
        <Greca className="brand-greca" />
        <XokbilEmblem className="brand-emblem" stitch />
        <span className="brand-wordmark" aria-hidden="true">Xokbil Studio</span>
        <span className="brand-name">Xokbil Studio<span className="brand-status">{label}</span></span>
      </Link>
      <div className="topbar">
        <span className="workshop-location"><Icon name="pin" />{workshopName}</span>
        <div className="session-controls">
          <span className="session-status"><span className="status-dot" />{label}</span>
          <ThemeToggle />
          <NavLink to="/cuenta" className="button button-secondary account-link" aria-label="Mi cuenta">
            <Icon name="people" /><span className="account-link-label">Mi cuenta</span>
          </NavLink>
          {controls}
        </div>
      </div>
    </header>

    {/* Escritorio (≥1024 px): barra lateral fija de 248 px con grupos plegables */}
    <nav className="sidebar" aria-label="Navegación principal">
      <div className="sidebar-cta">
        {canSell
          ? <Link className="button sidebar-cta-button" to="/venta" aria-current={location.pathname === '/venta' ? 'page' : undefined}>
            <Icon name="cart" />Nueva venta
          </Link>
          : <Link className="button sidebar-cta-button" to="/produccion" aria-current={isNavLinkActive('/produccion', location.pathname, location.search) ? 'page' : undefined}>
            <Icon name="board" />Producción
          </Link>}
      </div>

      <ul className="nav-group-list">
        {visibleGroups.map((group) => {
          const singleTo = group.to ?? (group.items?.length === 1 ? group.items[0].to : undefined)
          if (singleTo) {
            const active = isNavLinkActive(singleTo, location.pathname, location.search)
            return <li key={group.id}>
              <Link to={singleTo} className="nav-direct-link" aria-current={active ? 'page' : undefined}>
                <Icon name={group.icon} />
                <span className="nav-label">{group.items?.length === 1 ? group.items[0].label : group.label}</span>
                {group.id === 'inicio' && pendingBadge}
              </Link>
            </li>
          }
          const groupActive = isGroupActive(group, location.pathname, location.search, role)
          const isOpen = expanded[group.id] ?? groupActive
          return <li key={group.id} className="nav-group">
            <button
              type="button"
              className="nav-group-trigger"
              aria-expanded={isOpen}
              data-active={groupActive || undefined}
              onClick={() => toggleGroup(group.id)}
            >
              <Icon name={group.icon} />
              <span className="nav-label">{group.label}</span>
              <span className="nav-group-chevron" aria-hidden="true"><Icon name="chevron" /></span>
            </button>
            {isOpen && group.items && <ul className="nav-sublist">
              {group.items.map((item) => {
                const active = isNavLinkActive(item.to, location.pathname, location.search)
                return <li key={item.to}>
                  <Link to={item.to} className="nav-sublink" aria-current={active ? 'page' : undefined}>
                    {item.label}
                  </Link>
                </li>
              })}
            </ul>}
          </li>
        })}
      </ul>
    </nav>

    {/* Tableta (768–1023 px): carril de 72 px con panel flotante de grupo */}
    <nav className="tablet-rail" aria-label="Navegación principal en tableta" ref={railRef}>
      <div className="tablet-rail-items">
        {canSell && <Link
          to="/venta"
          className="rail-cell rail-cta"
          aria-current={location.pathname === '/venta' ? 'page' : undefined}
        >
          <Icon name="cart" />
          <span>Vender</span>
        </Link>}
        {visibleGroups.map((group) => {
          const singleTo = group.to ?? (group.items?.length === 1 ? group.items[0].to : undefined)
          const active = isGroupActive(group, location.pathname, location.search, role)
          if (singleTo) {
            return <Link
              key={group.id}
              to={singleTo}
              className="rail-cell"
              aria-current={active ? 'page' : undefined}
            >
              <Icon name={group.icon} />
              <span>{group.shortLabel}</span>
              {group.id === 'inicio' && pendingCount > 0 && <span className="rail-dot" aria-hidden="true" />}
            </Link>
          }
          const isOpen = tabletGroupId === group.id
          return <button
            key={group.id}
            type="button"
            className="rail-cell"
            data-rail-group={group.id}
            data-active={active || undefined}
            aria-expanded={isOpen}
            aria-controls={isOpen ? tabletPanelId : undefined}
            onClick={() => setTabletGroupId(isOpen ? null : group.id)}
          >
            <Icon name={group.icon} />
            <span>{group.shortLabel}</span>
          </button>
        })}
      </div>

      {activeTabletGroup?.items && <div
        id={tabletPanelId}
        className="tablet-group-panel"
        role="region"
        aria-label={activeTabletGroup.label}
      >
        <p className="tablet-panel-title">{activeTabletGroup.label}</p>
        <ul className="tablet-panel-list">
          {activeTabletGroup.items.map((item) => {
            const active = isNavLinkActive(item.to, location.pathname, location.search)
            return <li key={item.to}>
              <Link to={item.to} aria-current={active ? 'page' : undefined} onClick={() => setTabletGroupId(null)}>
                {item.label}
              </Link>
            </li>
          })}
        </ul>
      </div>}
    </nav>

    {/* Móvil (<768 px): barra inferior de 5 destinos con botón central destacado */}
    <nav className="mobile-nav" aria-label="Navegación principal móvil">
      <Link to="/" className="mobile-nav-item" aria-current={location.pathname === '/' ? 'page' : undefined}>
        <Icon name="home" />
        <span>Inicio</span>
        {pendingCount > 0 && <span className="mobile-nav-dot" aria-hidden="true" />}
      </Link>

      {canSell
        ? <Link to="/pedidos" className="mobile-nav-item" aria-current={isNavLinkActive('/pedidos', location.pathname, location.search) ? 'page' : undefined}>
          <Icon name="orders" />
          <span>Pedidos</span>
        </Link>
        : <Link to="/produccion?vista=fichas" className="mobile-nav-item" aria-current={isNavLinkActive('/produccion?vista=fichas', location.pathname, location.search) ? 'page' : undefined}>
          <Icon name="orders" />
          <span>Fichas</span>
        </Link>}

      {canSell
        ? <Link to="/venta" className="mobile-nav-item mobile-nav-featured" aria-current={location.pathname === '/venta' ? 'page' : undefined}>
          <Icon name="cart" />
          <span>Vender</span>
        </Link>
        : <Link to="/produccion" className="mobile-nav-item mobile-nav-featured" aria-current={isNavLinkActive('/produccion', location.pathname, location.search) ? 'page' : undefined}>
          <Icon name="board" />
          <span>Producción</span>
        </Link>}

      <Link to="/inventario?tab=prendas" className="mobile-nav-item" aria-current={location.pathname === '/inventario' ? 'page' : undefined}>
        <Icon name="box" />
        <span>Productos</span>
      </Link>

      <button
        type="button"
        className="mobile-nav-item"
        aria-expanded={moreOpen}
        onClick={() => setMoreOpen(true)}
      >
        <Icon name="more" />
        <span>Más</span>
      </button>
    </nav>

    <BottomSheet open={moreOpen} title="Menú del taller" onClose={() => setMoreOpen(false)}>
      <div className="more-sheet-content">
        <div className="more-sheet-meta">
          <span className="meta">{workshopName} · {label}</span>
          <ThemeToggle />
        </div>
        {(() => {
          // Las secciones de una sola pantalla van juntas arriba como accesos rápidos.
          const single = visibleGroups.flatMap((group) => {
            const to = group.to ?? (group.items?.length === 1 ? group.items[0].to : undefined)
            if (!to) return []
            const item = group.items?.length === 1 ? group.items[0] : undefined
            return [{ id: group.id, to, label: item?.label ?? group.label, icon: item?.icon ?? group.icon }]
          })
          const tile = (key: string, to: string, text: string, icon: IconName, badge?: number) => {
            const active = isNavLinkActive(to, location.pathname, location.search)
            return <li key={key}>
              <Link to={to} className="more-sheet-tile" aria-current={active ? 'page' : undefined} onClick={() => setMoreOpen(false)}>
                <span className="more-sheet-icon" aria-hidden="true"><Icon name={icon} /></span>
                <span className="more-sheet-label">{text}</span>
                {badge ? <span className="count-pill more-sheet-badge">{badge}</span> : null}
              </Link>
            </li>
          }
          return <>
            {single.length > 0 && <section className="more-sheet-group" aria-labelledby="more-accesos">
              <h3 id="more-accesos" className="more-sheet-heading">Accesos rápidos</h3>
              <ul className="more-sheet-grid">
                {single.map((entry) => tile(entry.id, entry.to, entry.label, entry.icon, entry.id === 'inicio' ? pendingCount : undefined))}
              </ul>
            </section>}
            {visibleGroups.filter((group) => !single.some((entry) => entry.id === group.id)).map((group) =>
              <section key={group.id} className="more-sheet-group" aria-labelledby={`more-${group.id}`}>
                <h3 id={`more-${group.id}`} className="more-sheet-heading"><Icon name={group.icon} />{group.label}</h3>
                <ul className="more-sheet-grid">
                  {group.items?.map((item) => tile(item.to, item.to, item.label, item.icon ?? group.icon))}
                </ul>
              </section>)}
          </>
        })()}
        <div className="more-sheet-controls">{controls}</div>
      </div>
    </BottomSheet>

    <div className="workspace">
      <main id="contenido" tabIndex={-1} ref={main}>
        {children}
      </main>
    </div>
  </div>
}
