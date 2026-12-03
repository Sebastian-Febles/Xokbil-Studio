import { useState } from 'react'
import { Drawer } from '../ui/Drawer'
import { ThemeToggle } from '../ui/ThemeToggle'
import { Greca, Icon, type IconName } from '../ui/visuals'
import { WorkshopLogo } from '../ui/WorkshopLogo'

const benefits: readonly { icon: IconName; title: string; detail: string }[] = [
  {
    icon: 'orders',
    title: 'Pedidos y producción',
    detail: 'Folios consecutivos, anticipos, abonos y seguimiento por etapas desde corte hasta entrega.',
  },
  {
    icon: 'stitch',
    title: 'Bordado DST por zonas',
    detail: 'Decodifica diseños Tajima, asigna hilos por bloque de color y genera fichas técnicas listas para imprimir.',
  },
  {
    icon: 'cart',
    title: 'Punto de venta e inventario',
    detail: 'Cobro ágil con lector de barras o cámara, prendas terminadas, telas, hilos y etiquetas Code 128.',
  },
  {
    icon: 'chart',
    title: 'Reportes',
    detail: 'Ingresos diarios, compras, gastos, cuentas por cobrar y cortes listos para exportar o imprimir.',
  },
]

export function PrivacyNoticeDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <Drawer
    open={open}
    title="Aviso de privacidad"
    subtitle="Xokbil Studio · Tekit, Yucatán"
    onClose={onClose}
  >
    <div className="privacy-content">
      <p>
        En <strong>Xokbil Studio</strong> protegemos los datos que registras para operar tu taller
        (nombre, correo electrónico, clientes, pedidos, ventas e inventario).
      </p>
      <h3>Para qué usamos tus datos</h3>
      <ul>
        <li>Autenticar tu cuenta, verificar tu correo y administrar tu acceso por rol dentro de cada taller.</li>
        <li>Guardar los pedidos, cotizaciones, fichas técnicas, movimientos de inventario y reportes propios de tu taller.</li>
      </ul>
      <h3>Aislamiento y resguardo</h3>
      <ul>
        <li>La información de cada taller está aislada en la base de datos mediante políticas de seguridad por fila (RLS).</li>
        <li>No vendemos ni compartimos tu información ni la de tus clientes con terceros.</li>
        <li>Puedes cambiar tu contraseña en cualquier momento desde <strong>Mi cuenta</strong> y revocar invitaciones abiertas desde <strong>Preferencias → Equipo</strong>.</li>
      </ul>
    </div>
  </Drawer>
}

export function PublicLanding({
  onSignIn,
  onSignUp,
}: {
  onSignIn: () => void
  onSignUp: () => void
}) {
  const [privacyOpen, setPrivacyOpen] = useState(false)

  return <div className="landing-page">
    <a className="skip-link" href="#inicio-contenido">Saltar al contenido</a>

    <header className="landing-header">
      <Greca className="landing-greca" />
      <div className="landing-container landing-header-inner">
        <div className="landing-brand">
          <WorkshopLogo />
        </div>
        <div className="landing-header-actions">
          <ThemeToggle />
          <button type="button" className="button button-secondary" onClick={onSignIn}>
            Iniciar sesión
          </button>
        </div>
      </div>
    </header>

    <main id="inicio-contenido" className="landing-main">
      <section className="landing-hero" aria-labelledby="landing-hero-title">
        <div className="landing-container landing-hero-inner">
          <h1 id="landing-hero-title" className="landing-title">
            Organiza tu taller de guayaberas, del pedido a la entrega
          </h1>
          <p className="landing-subtitle">
            Pedidos a medida, bordado DST, punto de venta e inventario en un solo lugar para tu equipo.
          </p>
          <div className="landing-cta-row">
            <button type="button" className="button" onClick={onSignUp}>
              Crear cuenta
            </button>
            <button type="button" className="button button-secondary" onClick={onSignIn}>
              Iniciar sesión
            </button>
          </div>
        </div>
      </section>

      <section className="landing-benefits" aria-label="Herramientas del taller">
        <div className="landing-container">
          <ul className="landing-benefits-grid">
            {benefits.map(({ icon, title, detail }) => (
              <li key={title} className="landing-benefit-item">
                <span className="landing-benefit-icon" aria-hidden="true">
                  <Icon name={icon} />
                </span>
                <div className="landing-benefit-copy">
                  <h2>{title}</h2>
                  <p>{detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="landing-invite-section" aria-label="Acceso por invitación">
        <div className="landing-container">
          <div className="landing-invite-band">
            <div className="landing-invite-text">
              <span className="landing-invite-icon" aria-hidden="true"><Icon name="key" /></span>
              <p>¿Te invitó tu taller? Crea tu cuenta y usa el código de invitación</p>
            </div>
            <button type="button" className="button button-secondary" onClick={onSignUp}>
              Crear cuenta
            </button>
          </div>
        </div>
      </section>
    </main>

    <footer className="landing-footer">
      <div className="landing-container landing-footer-inner">
        <p>© Xokbil Studio · Tekit, Yucatán</p>
        <button type="button" className="landing-text-button" onClick={() => setPrivacyOpen(true)}>
          Aviso de privacidad
        </button>
      </div>
    </footer>

    <PrivacyNoticeDrawer open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
  </div>
}
