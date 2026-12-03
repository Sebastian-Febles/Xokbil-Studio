import { lazy, Suspense, type ReactNode } from 'react'
import { ThemeToggle } from '../ui/ThemeToggle'
import { Greca, Icon, type IconName } from '../ui/visuals'
import { WorkshopLogo } from '../ui/WorkshopLogo'

const LiveOrderSheet = lazy(() => import('./LiveOrderSheet').then((m) => ({ default: m.LiveOrderSheet })))

const brandBullets: readonly { icon: IconName; label: string }[] = [
  { icon: 'board', label: 'Pedidos por etapas' },
  { icon: 'stitch', label: 'Bordado DST' },
  { icon: 'cart', label: 'Punto de venta' },
]

export function AuthSplitLayout({
  title,
  onBackLanding,
  wide = false,
  children,
}: {
  title: string
  onBackLanding?: () => void
  wide?: boolean
  children: ReactNode
}) {
  return <div className="auth-split-shell">
    <aside className="auth-split-brand" aria-label="Presentación de Xokbil Studio">
      <Greca className="auth-split-greca" />
      <svg className="stitch-line auth-split-stitch" viewBox="0 0 420 20" fill="none" aria-hidden="true">
        <path
          d="M4 10 C 90 2, 160 18, 250 10 S 360 4, 416 10"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeDasharray="6 6"
          pathLength={100}
        />
      </svg>

      <div className="auth-split-brand-inner">
        <div className="auth-split-brand-logo">
          <WorkshopLogo />
        </div>

        <div className="auth-split-brand-copy">
          <h2 className="auth-split-brand-title">
            Tu taller, <em>en orden</em>, del primer trazo a la entrega
          </h2>
          <p className="auth-split-brand-lead">
            Un solo folio conecta mostrador, bordado y confección en Tekit, Yucatán.
          </p>
        </div>

        <Suspense fallback={<div className="live-sheet live-sheet-compact" aria-hidden="true" />}>
          <LiveOrderSheet compact />
        </Suspense>

        <ul className="auth-split-bullets">
          {brandBullets.map(({ icon, label }) => (
            <li key={label}>
              <span className="auth-split-bullet-icon" aria-hidden="true"><Icon name={icon} /></span>
              <span>{label}</span>
            </li>
          ))}
        </ul>
      </div>
    </aside>

    <main className="auth-split-main">
      <div className="auth-split-mobile-bar">
        <Greca className="auth-split-mobile-greca" />
        <div className="auth-split-mobile-bar-inner">
          <div className="auth-split-mobile-logo">
            <WorkshopLogo />
          </div>
          <ThemeToggle />
        </div>
      </div>

      <div className="auth-split-panel-wrap">
        <div className="auth-split-top-actions">
          {onBackLanding
            ? <button type="button" className="auth-back-landing" onClick={onBackLanding}>
              <Icon name="back" />
              <span>Conocer Xokbil</span>
            </button>
            : <span />}
          <div className="auth-split-desktop-theme">
            <ThemeToggle />
          </div>
        </div>

        <section
          className={`card workflow-card auth-split-card${wide ? ' auth-split-card-wide' : ''}`}
          aria-labelledby="auth-split-title"
        >
          <h1 id="auth-split-title" className="auth-split-title">{title}</h1>
          {children}
        </section>

        <footer className="auth-split-legal" aria-label="Información legal">
          <a href="/privacidad/" target="_blank" rel="noopener noreferrer">Aviso de privacidad</a>
          <span aria-hidden="true">·</span>
          <a href="/terminos/" target="_blank" rel="noopener noreferrer">Términos de uso</a>
        </footer>
      </div>
    </main>
  </div>
}
