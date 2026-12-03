import { Drawer } from '../ui/Drawer'

export function PrivacyNoticeDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <Drawer
    open={open}
    title="Aviso de privacidad"
    subtitle="Xokbil Studio · Hecho para Tekit, Yucatán"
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
      <div className="privacy-drawer-links">
        <a className="button button-secondary" href="/privacidad/" target="_blank" rel="noopener noreferrer">
          Ver aviso completo
        </a>
        <a className="auth-link-btn" href="/terminos/" target="_blank" rel="noopener noreferrer">
          Términos de uso
        </a>
      </div>
    </div>
  </Drawer>
}
