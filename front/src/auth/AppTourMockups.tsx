import { useState } from 'react'

type TourTab = 'pedido' | 'produccion' | 'venta' | 'reportes'

const tabs: readonly { id: TourTab; label: string; summary: string }[] = [
  {
    id: 'pedido',
    label: 'Pedido',
    summary: 'Listado de pedidos confirmados con su folio, etapa actual, total y saldo pendiente.',
  },
  {
    id: 'produccion',
    label: 'Producción',
    summary: 'Tablero del taller por etapas con clave de hilo y avance controlado.',
  },
  {
    id: 'venta',
    label: 'Venta',
    summary: 'Comprobante de mostrador de 80 mm con prendas, pago dividido y cambio.',
  },
  {
    id: 'reportes',
    label: 'Reportes',
    summary: 'Resumen del periodo con ingresos diarios por método de pago y cuentas por cobrar.',
  },
]

export function AppTourMockups() {
  const [active, setActive] = useState<TourTab>('pedido')
  const currentTab = tabs.find((item) => item.id === active) ?? tabs[0]

  return <div className="tour-shell">
    <div className="tour-header">
      <div className="tour-tabs" role="tablist" aria-label="Recorrido de pantallas">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`tour-tab-${tab.id}`}
            aria-selected={active === tab.id}
            aria-controls={`tour-panel-${tab.id}`}
            className="tour-tab"
            onClick={() => setActive(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <span className="tour-badge">Vista ilustrativa</span>
    </div>

    <div
      id={`tour-panel-${currentTab.id}`}
      role="tabpanel"
      aria-labelledby={`tour-tab-${currentTab.id}`}
      className="tour-panel"
    >
      <p className="sr-only">{currentTab.summary}</p>

      {active === 'pedido' && <div className="mockup-frame" aria-hidden="true">
        <div className="mockup-bar">
          <strong>Pedidos confirmados</strong>
          <span className="mockup-pill">3 activos · $2,950 por cobrar</span>
        </div>
        <div className="mockup-table">
          <div className="mockup-row mockup-row-head">
            <span>Folio</span><span>Prenda</span><span>Etapa</span><span className="numeric-cell">Saldo</span>
          </div>
          <div className="mockup-row">
            <strong>TK-2026-041</strong>
            <span>Guayabera lino · T40</span>
            <span className="tag" style={{ background: 'var(--embroidery-bg)', color: 'var(--embroidery-text)' }}>En bordado</span>
            <span className="numeric-cell">$1,150.00</span>
          </div>
          <div className="mockup-row">
            <strong>TK-2026-042</strong>
            <span>Filipina manta · T38</span>
            <span className="tag" style={{ background: 'var(--ready-bg)', color: 'var(--ready-text)' }}>Listo</span>
            <span className="numeric-cell">$0.00</span>
          </div>
          <div className="mockup-row">
            <strong>TK-2026-043</strong>
            <span>Guayamisa blanca · T42</span>
            <span className="tag" style={{ background: 'var(--cutting-bg)', color: 'var(--cutting-text)' }}>En corte</span>
            <span className="numeric-cell">$1,800.00</span>
          </div>
        </div>
      </div>}

      {active === 'produccion' && <div className="mockup-frame" aria-hidden="true">
        <div className="mockup-bar">
          <strong>Tablero del taller</strong>
          <span className="mockup-pill">Sin datos de ventas para Producción</span>
        </div>
        <div className="mockup-board">
          <div className="mockup-col">
            <span className="mockup-col-head">En corte</span>
            <div className="mockup-card">
              <strong>TK-2026-043</strong>
              <span>Guayamisa · Lino blanco</span>
              <span className="mockup-sub">Alforzas: 8 al frente</span>
            </div>
          </div>
          <div className="mockup-col">
            <span className="mockup-col-head">En bordado</span>
            <div className="mockup-card mockup-card-focus">
              <strong>TK-2026-041</strong>
              <span>Pecheras · Tira Meridana</span>
              <span className="mockup-sub">Hilos: #2B6350 · #C6A468</span>
            </div>
          </div>
          <div className="mockup-col">
            <span className="mockup-col-head">Listo</span>
            <div className="mockup-card">
              <strong>TK-2026-042</strong>
              <span>Filipina · Cuello Mao</span>
              <span className="mockup-sub mockup-ok">Liquidado · Entrega habilitada</span>
            </div>
          </div>
        </div>
      </div>}

      {active === 'venta' && <div className="mockup-frame mockup-frame-ticket" aria-hidden="true">
        <div className="mockup-ticket">
          <div className="mockup-ticket-head">
            <strong>XOKBIL STUDIO</strong>
            <span>Ticket de mostrador · V-2026-018</span>
          </div>
          <div className="mockup-ticket-lines">
            <div><span>1 × Guayabera clásica T40</span><span className="numeric-cell">$1,650.00</span></div>
            <div><span>1 × Filipina lino T38</span><span className="numeric-cell">$1,450.00</span></div>
          </div>
          <div className="mockup-ticket-total">
            <span>Total</span><strong className="numeric-cell">$3,100.00</strong>
          </div>
          <div className="mockup-ticket-pay">
            <div><span>Efectivo recibido</span><span className="numeric-cell">$1,500.00</span></div>
            <div><span>Tarjeta</span><span className="numeric-cell">$1,600.00</span></div>
            <div><span>Cambio</span><span className="numeric-cell">$0.00</span></div>
          </div>
        </div>
      </div>}

      {active === 'reportes' && <div className="mockup-frame" aria-hidden="true">
        <div className="mockup-kpis">
          <div className="mockup-kpi"><span>Ingresos del mes</span><strong>$48,600</strong></div>
          <div className="mockup-kpi"><span>Compras y gastos</span><strong>$16,250</strong></div>
          <div className="mockup-kpi"><span>Por cobrar</span><strong>$6,400</strong></div>
        </div>
        <div className="mockup-bars">
          {[
            { day: 'Lun', pct: 48 },
            { day: 'Mar', pct: 64 },
            { day: 'Mié', pct: 52 },
            { day: 'Jue', pct: 80 },
            { day: 'Vie', pct: 92 },
            { day: 'Sáb', pct: 100 },
          ].map((item) => (
            <div key={item.day} className="mockup-bar-col">
              <div className="mockup-bar-track">
                <span className="mockup-bar-fill" style={{ height: `${item.pct}%` }} />
              </div>
              <span className="mockup-bar-day">{item.day}</span>
            </div>
          ))}
        </div>
      </div>}
    </div>
  </div>
}
