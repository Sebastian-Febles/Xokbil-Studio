import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { businessError, type DataProps } from '../../../../apis/errors'
import { loadWorkshopReport, type WorkshopReport } from '../../../../apis/reports'
import { downloadCsv, shiftIsoDate, todayMerida } from '../../lib/csvDownload'
import { money } from '../../lib/format'
import { EmptyState } from '../../ui/EmptyState'
import { KpiCard } from '../../ui/KpiCard'
import { useInView } from '../../ui/useInView'
import { LoadingData } from '../../ui/LoadingData'
import { PageHeader } from '../../ui/PageHeader'
import { Greca, Icon } from '../../ui/visuals'
import { XokbilLockup } from '../../ui/XokbilEmblem'
const wholeMoney = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 })

type PeriodPreset = 'today' | '7d' | 'month' | 'custom'

const stageLabels: Record<string, string> = {
  pending: 'Pendiente',
  cutting: 'Corte',
  embroidery: 'Bordado',
  assembly: 'Armado',
  ready: 'Listo',
  delivered: 'Entregado',
}

const formatMoney = (value: number) => money.format(value)

function shortDate(iso: string) {
  return iso.slice(5).replace('-', '/')
}

function VerticalBarChart({
  title, items, colorVar, formatValue,
}: {
  title: string
  items: readonly { label: string; value: number; colorVar?: string }[]
  colorVar: string
  formatValue: (value: number) => string
}) {
  const max = Math.max(1, ...items.map((item) => item.value))
  const width = Math.max(360, items.length * 52 + 40)
  const height = 220
  const plotTop = 26
  const plotBottom = 178
  const plotHeight = plotBottom - plotTop
  const barSlot = (width - 40) / Math.max(1, items.length)
  const barWidth = Math.min(34, Math.max(12, barSlot * 0.62))
  const { ref, visible } = useInView<HTMLDivElement>()

  return <div ref={ref} className="chart-svg-wrap" data-visible={visible ? 'true' : undefined}>
    <svg className="chart-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title}>
      <title>{title}</title>
      <line x1="20" y1={plotBottom} x2={width - 20} y2={plotBottom} stroke="var(--border)" strokeWidth="1" />
      <line x1="20" y1={plotTop + plotHeight / 2} x2={width - 20} y2={plotTop + plotHeight / 2} stroke="var(--border)" strokeDasharray="3 3" strokeWidth="1" />
      <line x1="20" y1={plotTop} x2={width - 20} y2={plotTop} stroke="var(--border)" strokeDasharray="3 3" strokeWidth="1" />
      {items.map((item, index) => {
        const barH = item.value > 0 ? Math.max(3, (item.value / max) * plotHeight) : 0
        const x = 20 + index * barSlot + (barSlot - barWidth) / 2
        const y = plotBottom - barH
        const fill = item.colorVar ? `var(${item.colorVar})` : `var(${colorVar})`
        return <g key={`${item.label}-${index}`} style={{ '--i': index } as CSSProperties}>
          <rect className="chart-bar" x={x} y={y} width={barWidth} height={barH} rx="3" fill={fill} />
          {item.value > 0 && <text className="chart-value" x={x + barWidth / 2} y={Math.max(14, y - 5)} textAnchor="middle" fill="var(--text)" fontSize="11" fontWeight="600">
            {formatValue(item.value)}
          </text>}
          <text x={x + barWidth / 2} y={plotBottom + 18} textAnchor="middle" fill="var(--muted)" fontSize="11">
            {item.label}
          </text>
        </g>
      })}
    </svg>
  </div>
}

function HorizontalBarChart({
  title, items, colorVar,
}: {
  title: string
  items: readonly { label: string; value: number }[]
  colorVar: string
}) {
  const max = Math.max(1, ...items.map((item) => item.value))
  const rowH = 36
  const height = Math.max(140, items.length * rowH + 24)
  const width = 420
  const labelW = 155
  const barArea = 195
  const { ref, visible } = useInView<HTMLDivElement>()

  return <div ref={ref} className="chart-svg-wrap" data-visible={visible ? 'true' : undefined}>
    <svg className="chart-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title}>
      <title>{title}</title>
      {items.map((item, index) => {
        const y = 12 + index * rowH
        const barW = item.value > 0 ? Math.max(4, (item.value / max) * barArea) : 0
        return <g key={item.label} style={{ '--i': index } as CSSProperties}>
          <text x={labelW - 8} y={y + 18} textAnchor="end" fill="var(--text)" fontSize="12">
            {item.label.length > 22 ? `${item.label.slice(0, 21)}…` : item.label}
          </text>
          <rect className="chart-bar-h" x={labelW} y={y + 6} width={barW} height="18" rx="3" fill={`var(${colorVar})`} />
          <text className="chart-value" x={labelW + barW + 8} y={y + 19} fill="var(--text)" fontSize="12" fontWeight="600">
            {item.value}
          </text>
        </g>
      })}
    </svg>
  </div>
}

export function ReportsPage({ client, workshop, workshopName }: DataProps & { workshopName: string }) {
  const today = todayMerida()
  const [preset, setPreset] = useState<PeriodPreset>('month')
  const [from, setFrom] = useState(() => `${today.slice(0, 7)}-01`)
  const [to, setTo] = useState(today)
  const [report, setReport] = useState<WorkshopReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showCutoff, setShowCutoff] = useState(false)

  const fetchReport = useCallback(async (start: string, end: string) => {
    setLoading(true)
    setError('')
    try {
      const result = await loadWorkshopReport(client, workshop, start, end)
      setReport(result)
    } catch (failure) {
      setError(businessError(failure) ?? 'No pudimos cargar el reporte. Verifica el periodo e intenta de nuevo.')
    } finally {
      setLoading(false)
    }
  }, [client, workshop])

  useEffect(() => {
    void fetchReport(from, to)
  }, [fetchReport, from, to])

  function choosePreset(next: PeriodPreset) {
    setPreset(next)
    const now = todayMerida()
    if (next === 'today') {
      setFrom(now)
      setTo(now)
    } else if (next === '7d') {
      setFrom(shiftIsoDate(now, -6))
      setTo(now)
    } else if (next === 'month') {
      setFrom(`${now.slice(0, 7)}-01`)
      setTo(now)
    }
  }

  function exportReportCsv() {
    if (!report) return
    downloadCsv(`reporte-${report.from}-a-${report.to}.csv`, report.dailyIncome, [
      { header: 'Fecha', value: (d) => d.date },
      { header: 'Total ingresos MXN', value: (d) => (d.totalCents / 100).toFixed(2) },
      { header: 'Efectivo mostrador MXN', value: (d) => (d.cashCents / 100).toFixed(2) },
      { header: 'Tarjeta mostrador MXN', value: (d) => (d.cardCents / 100).toFixed(2) },
      { header: 'Transferencia mostrador MXN', value: (d) => (d.transferCents / 100).toFixed(2) },
      { header: 'Abonos y anticipos pedidos MXN', value: (d) => (d.orderPaymentsCents / 100).toFixed(2) },
    ])
  }

  const cashTotal = report?.dailyIncome.reduce((s, d) => s + d.cashCents, 0) ?? 0
  const cardTotal = report?.dailyIncome.reduce((s, d) => s + d.cardCents, 0) ?? 0
  const transferTotal = report?.dailyIncome.reduce((s, d) => s + d.transferCents, 0) ?? 0
  const orderPayTotal = report?.dailyIncome.reduce((s, d) => s + d.orderPaymentsCents, 0) ?? 0

  if (loading && !report) return <LoadingData title="Reportes" />

  return <>
    <PageHeader
      title="Reportes"
      subtitle="Ingresos reales por fecha de Mérida (excluye ventas canceladas), pedidos y saldos."
      primaryAction={<button type="button" className="button no-print" onClick={() => setShowCutoff((open) => !open)}>
        <Icon name="receipt" />{showCutoff ? 'Ocultar corte' : 'Corte del día'}
      </button>}
      secondaryActions={[{ label: 'Exportar CSV', icon: 'export', onClick: exportReportCsv, disabled: !report }]}
    />

    <section className="card board-toolbar no-print" aria-label="Selector de periodo">
      <div className="preview-actions" role="group" aria-label="Periodos rápidos">
        <button type="button" className="button button-secondary" aria-pressed={preset === 'today'} onClick={() => choosePreset('today')}>Hoy</button>
        <button type="button" className="button button-secondary" aria-pressed={preset === '7d'} onClick={() => choosePreset('7d')}>7 días</button>
        <button type="button" className="button button-secondary" aria-pressed={preset === 'month'} onClick={() => choosePreset('month')}>Este mes</button>
        <button type="button" className="button button-secondary" aria-pressed={preset === 'custom'} onClick={() => setPreset('custom')}>Rango</button>
      </div>
      <div className="preview-actions">
        <label className="field" style={{ gap: 2 }}>
          <span className="meta">Desde</span>
          <input type="date" value={from} onChange={(event) => { setPreset('custom'); setFrom(event.target.value) }} />
        </label>
        <label className="field" style={{ gap: 2 }}>
          <span className="meta">Hasta</span>
          <input type="date" value={to} onChange={(event) => { setPreset('custom'); setTo(event.target.value) }} />
        </label>
      </div>
    </section>

    {error && <p className="field-error" role="alert" style={{ marginBottom: 12 }}>{error}</p>}

    {report && <>
      {showCutoff && <section className="card workflow-card technical-sheet" aria-labelledby="cutoff-title" style={{ marginBottom: 16 }}>
        <div className="sheet-banner">
          <Greca className="sheet-banner-greca" />
          <div className="quote-banner-brand">
            <XokbilLockup />
            <div>
              <h2 id="cutoff-title">Corte de caja · {workshopName}</h2>
              <p className="meta">Periodo del {report.from} al {report.to}</p>
            </div>
          </div>
          <button type="button" className="button no-print" onClick={() => window.print()}>
            <Icon name="print" />Imprimir corte
          </button>
        </div>
        <div className="table-wrap">
          <table className="embroidery-table">
            <thead>
              <tr>
                <th scope="col">Concepto</th>
                <th scope="col" className="numeric-cell">Importe</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>Mostrador · Efectivo</td><td className="numeric-cell">{money.format(cashTotal / 100)}</td></tr>
              <tr><td>Mostrador · Tarjeta</td><td className="numeric-cell">{money.format(cardTotal / 100)}</td></tr>
              <tr><td>Mostrador · Transferencia</td><td className="numeric-cell">{money.format(transferTotal / 100)}</td></tr>
              <tr><td>Pedidos · Abonos y anticipos</td><td className="numeric-cell">{money.format(orderPayTotal / 100)}</td></tr>
              <tr><th>Total ingresos del periodo</th><th className="numeric-cell">{money.format(report.incomeCents / 100)}</th></tr>
              <tr><td>Compras de materiales</td><td className="numeric-cell">-{money.format(report.purchasesCents / 100)}</td></tr>
              <tr><td>Gastos operativos</td><td className="numeric-cell">-{money.format(report.expensesCents / 100)}</td></tr>
              <tr><th>Utilidad aproximada</th><th className="numeric-cell">{money.format(report.profitApproxCents / 100)}</th></tr>
            </tbody>
          </table>
        </div>
      </section>}

      <div className="kpi-grid-5" aria-label="Indicadores del periodo">
        <KpiCard label="Ingresos" icon="cash" index={0} value={report.incomeCents / 100} format={formatMoney} detail={`${report.from} a ${report.to}`} />
        <KpiCard label="Ventas de mostrador" icon="cart" index={1} value={report.counterSalesCents / 100} format={formatMoney} detail={`${report.counterSaleCount} venta(s)`} />
        <KpiCard label="Ticket promedio" icon="receipt" index={2} value={report.averageTicketCents / 100} format={formatMoney} />
        <KpiCard label="Compras y gastos" icon="truck" index={3} value={(report.purchasesCents + report.expensesCents) / 100} format={formatMoney}
          detail={`Compras ${money.format(report.purchasesCents / 100)} · Gastos ${money.format(report.expensesCents / 100)}`} />
        <KpiCard label="Utilidad aproximada" icon="chart" index={4} value={report.profitApproxCents / 100} format={formatMoney} />
      </div>

      <div className="report-charts-grid">
        {/* 1. Ingresos por día */}
        <section className="card chart-card" aria-labelledby="chart-income-title">
          <div className="section-heading">
            <h2 id="chart-income-title">Ingresos por día</h2>
            <span className="meta">{money.format(report.incomeCents / 100)}</span>
          </div>
          {report.dailyIncome.length > 0
            ? <>
              <VerticalBarChart
                title="Ingresos por día en MXN"
                colorVar="--chart-green"
                items={report.dailyIncome.slice(-14).map((d) => ({ label: shortDate(d.date), value: d.totalCents }))}
                formatValue={(cents) => wholeMoney.format(Math.round(cents / 100))}
              />
              <details>
                <summary className="text-link">Ver tabla de ingresos por día</summary>
                <div className="table-wrap" style={{ marginTop: 8 }}>
                  <table className="embroidery-table">
                    <thead><tr><th scope="col">Fecha</th><th scope="col" className="numeric-cell">Total</th><th scope="col" className="numeric-cell">Mostrador</th><th scope="col" className="numeric-cell">Pedidos</th></tr></thead>
                    <tbody>
                      {report.dailyIncome.map((d) => <tr key={d.date}>
                        <td>{d.date}</td>
                        <td className="numeric-cell">{money.format(d.totalCents / 100)}</td>
                        <td className="numeric-cell">{money.format((d.cashCents + d.cardCents + d.transferCents) / 100)}</td>
                        <td className="numeric-cell">{money.format(d.orderPaymentsCents / 100)}</td>
                      </tr>)}
                    </tbody>
                  </table>
                </div>
              </details>
            </>
            : <EmptyState message="Sin ingresos en este periodo." />}
        </section>

        {/* 2. Piezas vendidas por prenda */}
        <section className="card chart-card" aria-labelledby="chart-garments-title">
          <div className="section-heading">
            <h2 id="chart-garments-title">Piezas vendidas por prenda</h2>
            <span className="meta">{report.piecesByGarment.reduce((s, g) => s + g.pieces, 0)} pzas</span>
          </div>
          {report.piecesByGarment.length > 0
            ? <>
              <HorizontalBarChart
                title="Piezas vendidas en mostrador por tipo de prenda"
                colorVar="--chart-blue"
                items={report.piecesByGarment.map((g) => ({ label: g.garment, value: g.pieces }))}
              />
              <details>
                <summary className="text-link">Ver tabla de piezas por prenda</summary>
                <div className="table-wrap" style={{ marginTop: 8 }}>
                  <table className="embroidery-table">
                    <thead><tr><th scope="col">Prenda</th><th scope="col" className="numeric-cell">Piezas</th></tr></thead>
                    <tbody>
                      {report.piecesByGarment.map((g) => <tr key={g.garment}>
                        <td>{g.garment}</td>
                        <td className="numeric-cell">{g.pieces}</td>
                      </tr>)}
                    </tbody>
                  </table>
                </div>
              </details>
            </>
            : <EmptyState message="No hubo ventas de mostrador en este periodo." />}
        </section>

        {/* 3. Pedidos por etapa */}
        <section className="card chart-card" aria-labelledby="chart-stages-title">
          <div className="section-heading">
            <h2 id="chart-stages-title">Pedidos por etapa</h2>
            <span className="meta">{report.ordersByStage.reduce((s, x) => s + x.count, 0)} totales</span>
          </div>
          <VerticalBarChart
            title="Distribución actual de pedidos confirmados por etapa"
            colorVar="--chart-blue"
            items={report.ordersByStage.map((s) => ({ label: stageLabels[s.stage] ?? s.stage, value: s.count }))}
            formatValue={(value) => String(value)}
          />
          <details>
            <summary className="text-link">Ver tabla de pedidos por etapa</summary>
            <div className="table-wrap" style={{ marginTop: 8 }}>
              <table className="embroidery-table">
                <thead><tr><th scope="col">Etapa</th><th scope="col" className="numeric-cell">Pedidos</th></tr></thead>
                <tbody>
                  {report.ordersByStage.map((s) => <tr key={s.stage}>
                    <td>{stageLabels[s.stage] ?? s.stage}</td>
                    <td className="numeric-cell">{s.count}</td>
                  </tr>)}
                </tbody>
              </table>
            </div>
          </details>
        </section>

        {/* 4. Saldo por antigüedad */}
        <section className="card chart-card" aria-labelledby="chart-aging-title">
          <div className="section-heading">
            <h2 id="chart-aging-title">Saldo por antigüedad</h2>
            <span className="meta">{money.format(report.receivables.totalCents / 100)}</span>
          </div>
          <VerticalBarChart
            title="Saldo pendiente al corte por antigüedad"
            colorVar="--chart-green"
            items={[
              { label: '0–15 días', value: report.receivables.days0to15, colorVar: '--chart-green' },
              { label: '16–30 días', value: report.receivables.days16to30, colorVar: '--chart-amber' },
              { label: '31+ días', value: report.receivables.daysOver30, colorVar: '--chart-red' },
            ]}
            formatValue={(cents) => money.format(cents / 100)}
          />
          <div className="chart-legend">
            <span className="chart-legend-item"><span className="chart-legend-swatch" style={{ background: 'var(--chart-green)' }} />0–15 días: {money.format(report.receivables.days0to15 / 100)}</span>
            <span className="chart-legend-item"><span className="chart-legend-swatch" style={{ background: 'var(--chart-amber)' }} />16–30 días: {money.format(report.receivables.days16to30 / 100)}</span>
            <span className="chart-legend-item"><span className="chart-legend-swatch" style={{ background: 'var(--chart-red)' }} />31+ días: {money.format(report.receivables.daysOver30 / 100)}</span>
          </div>
        </section>
      </div>

      {(report.topDesigns.length > 0 || report.expensesByCategory.length > 0) && <div className="detail-grid">
        {report.topDesigns.length > 0 && <section className="card workflow-card" aria-labelledby="top-designs-title">
          <h2 id="top-designs-title">Bordados más solicitados</h2>
          <div className="table-wrap">
            <table className="embroidery-table">
              <thead><tr><th scope="col">Diseño</th><th scope="col" className="numeric-cell">Pedidos</th></tr></thead>
              <tbody>
                {report.topDesigns.map((d) => <tr key={d.id}>
                  <td>{d.name}</td>
                  <td className="numeric-cell">{d.orders}</td>
                </tr>)}
              </tbody>
            </table>
          </div>
        </section>}

        {report.expensesByCategory.length > 0 && <section className="card workflow-card" aria-labelledby="exp-cat-title">
          <h2 id="exp-cat-title">Gastos por categoría</h2>
          <div className="table-wrap">
            <table className="embroidery-table">
              <thead><tr><th scope="col">Categoría</th><th scope="col" className="numeric-cell">Importe</th></tr></thead>
              <tbody>
                {report.expensesByCategory.map((e) => <tr key={e.category}>
                  <td>{e.category}</td>
                  <td className="numeric-cell">{money.format(e.amountCents / 100)}</td>
                </tr>)}
              </tbody>
            </table>
          </div>
        </section>}
      </div>}
    </>}
  </>
}
