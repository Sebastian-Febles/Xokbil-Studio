import { useEffect, useRef, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { roleLabels, type WorkshopRole } from '../auth/WorkshopAccess'
import { ThemeToggle } from '../ui/ThemeToggle'
import { Icon, type IconName } from '../ui/visuals'
import { WorkshopLogo } from '../ui/WorkshopLogo'

type Section = { path: string; label: string; shortLabel: string; icon: IconName; roles: readonly WorkshopRole[] }

/** Secciones del menú y roles que pueden abrirlas. Supabase aplica los mismos permisos en cada consulta. */
export const sections: readonly Section[] = [
  { path: '/', label: 'Panel principal', shortLabel: 'Inicio', icon: 'home', roles: ['admin', 'counter', 'production'] },
  { path: '/pedidos', label: 'Pedidos y ventas', shortLabel: 'Pedidos', icon: 'orders', roles: ['admin', 'counter'] },
  { path: '/produccion', label: 'Producción', shortLabel: 'Producción', icon: 'board', roles: ['admin', 'production'] },
  { path: '/inventario', label: 'Inventario y catálogos', shortLabel: 'Inventario', icon: 'box', roles: ['admin', 'production'] },
  { path: '/clientes', label: 'Clientes', shortLabel: 'Clientes', icon: 'people', roles: ['admin', 'counter'] },
]

export function canOpen(role: WorkshopRole, path: string) {
  return sections.some((section) => section.path === path && section.roles.includes(role))
}

/** Página informativa para rutas bloqueadas o inexistentes. */
export function Notice({ title, detail, children }: { title: string; detail: string; children: ReactNode }) {
  return <section className="card empty" aria-labelledby="notice-title">
    <span className="icon-tile"><Icon name="info" /></span>
    <h1 id="notice-title" tabIndex={-1}>{title}</h1>
    <p>{detail}</p>
    {children}
  </section>
}

export function WorkshopShell({ role, workshopName, controls, children }: {
  role: WorkshopRole; workshopName: string; controls: ReactNode; children: ReactNode
}) {
  const location = useLocation()
  const previousLocation = useRef({ pathname: location.pathname, hash: '' })
  const main = useRef<HTMLElement>(null)
  useEffect(() => {
    const heading = main.current?.querySelector('h1')
    document.title = heading ? `${heading.textContent} | Xokbil Studio` : 'Xokbil Studio'
    const pathChanged = previousLocation.current.pathname !== location.pathname
    const hashChanged = previousLocation.current.hash !== location.hash
    previousLocation.current = { pathname: location.pathname, hash: location.hash }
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
  }, [location.pathname, location.hash, role])

  const label = roleLabels[role]
  return <div className="shell">
    <a className="skip-link" href="#contenido" onClick={(event) => { event.preventDefault(); main.current?.focus() }}>Saltar al contenido</a>
    <header className="app-header">
      <Link to="/" className="brand" aria-label="Xokbil Studio, inicio"><WorkshopLogo decorative />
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
    <nav className="sidebar" aria-label="Navegación principal">
      {sections.filter((section) => section.roles.includes(role)).map(({ path, label, shortLabel, icon }) =>
        <NavLink end={path === '/'} key={path} to={path}>
          <Icon name={icon} /><span className="nav-label">{label}</span><span className="nav-label-short">{shortLabel}</span>
        </NavLink>)}
    </nav>
    <div className="workspace">
      <main id="contenido" tabIndex={-1} ref={main}>
        {children}
      </main>
    </div>
  </div>
}
