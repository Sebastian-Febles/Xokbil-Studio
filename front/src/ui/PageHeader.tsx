import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useFloatingAlign } from './useFloatingAlign'
import { Icon, type IconName } from './visuals'

export type PageSecondaryAction = {
  label: string
  icon?: IconName
  to?: string
  href?: string
  onClick?: () => void
  disabled?: boolean
}

export function PageHeader({
  title, subtitle, tag, meta, primaryAction, secondaryActions = [], kicker, art, variant,
}: {
  title: string
  subtitle?: ReactNode
  /** Texto breve sobre el título, como el saludo de Inicio. */
  kicker?: ReactNode
  /** Ilustración decorativa detrás del contenido (solo en la variante hero). */
  art?: ReactNode
  variant?: 'hero'
  tag?: ReactNode
  meta?: ReactNode
  primaryAction?: ReactNode
  secondaryActions?: readonly PageSecondaryAction[]
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuId = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuAlign = useFloatingAlign(menuRef, menuOpen)

  useEffect(() => {
    if (!menuOpen) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        triggerRef.current?.focus()
      }
    }
    function onPointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onPointerDown)
    }
  }, [menuOpen])

  const hasActions = Boolean(primaryAction || secondaryActions.length || meta)

  return <header className={variant === 'hero' ? 'page-header page-header-hero' : 'page-header'}>
    {art && <div className="page-header-art" aria-hidden="true">{art}</div>}
    <div className="page-header-main">
      {kicker && <p className="page-header-kicker">{kicker}</p>}
      <div className="page-header-title">
        <h1 tabIndex={-1}>{title}</h1>
        {tag}
      </div>
      {subtitle && <p className="page-header-subtitle">{subtitle}</p>}
    </div>
    {hasActions && <div className="page-actions" ref={containerRef}>
      {meta}
      {secondaryActions.length > 0 && <>
        <div className="page-actions-desktop">
          {secondaryActions.map((action) => action.to
            ? <Link key={action.label} className="button button-secondary" to={action.to}>
              {action.icon && <Icon name={action.icon} />}{action.label}
            </Link>
            : action.href
              ? <a key={action.label} className="button button-secondary" href={action.href} target="_blank" rel="noopener noreferrer">
                {action.icon && <Icon name={action.icon} />}{action.label}
              </a>
              : <button key={action.label} type="button" className="button button-secondary" disabled={action.disabled} onClick={action.onClick}>
                {action.icon && <Icon name={action.icon} />}{action.label}
              </button>)}
        </div>
        <div className="page-actions-mobile">
          <button ref={triggerRef} type="button" className="button button-icon" aria-label="Más acciones"
            aria-expanded={menuOpen} aria-haspopup="menu" aria-controls={menuId}
            onClick={() => setMenuOpen((open) => !open)}>
            <Icon name="more" />
          </button>
          {menuOpen && <div ref={menuRef} id={menuId} className="floating-menu" data-align={menuAlign} role="menu">
            {secondaryActions.map((action) => action.to
              ? <Link key={action.label} role="menuitem" className="floating-menu-item" to={action.to} onClick={() => setMenuOpen(false)}>
                {action.icon && <Icon name={action.icon} />}<span>{action.label}</span>
              </Link>
              : action.href
                ? <a key={action.label} role="menuitem" className="floating-menu-item" href={action.href} target="_blank" rel="noopener noreferrer" onClick={() => setMenuOpen(false)}>
                  {action.icon && <Icon name={action.icon} />}<span>{action.label}</span>
                </a>
                : <button key={action.label} type="button" role="menuitem" className="floating-menu-item" disabled={action.disabled}
                  onClick={() => { setMenuOpen(false); action.onClick?.() }}>
                  {action.icon && <Icon name={action.icon} />}<span>{action.label}</span>
                </button>)}
          </div>}
        </div>
      </>}
      {primaryAction}
    </div>}
  </header>
}
