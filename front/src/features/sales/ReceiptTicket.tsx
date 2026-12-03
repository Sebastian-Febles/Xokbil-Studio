import { changeDue } from '../../domain/sales'
import { money } from '../../lib/format'
import { Greca } from '../../ui/visuals'
import { WorkshopLogo } from '../../ui/WorkshopLogo'
import type { CounterSaleRecord } from '../../../../apis/sales'
import type { WorkshopSettings } from '../../../../apis/settings'

const dateTimeFmt = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' })

export function ReceiptTicket({
  sale, workshopName, settings,
}: {
  sale: CounterSaleRecord
  workshopName: string
  settings: WorkshopSettings
}) {
  const cashPayment = sale.payments.find((pay) => pay.method === 'Efectivo')
  const changeCents = cashPayment && cashPayment.cashReceivedCents !== undefined
    ? changeDue(cashPayment.amountCents, cashPayment.cashReceivedCents)
    : 0

  return <article className="receipt-print" aria-label={`Ticket de venta ${sale.folio}`}>
    <header className="receipt-header">
      <Greca />
      <WorkshopLogo />
      <strong>{workshopName}</strong>
      {settings.address && <span className="meta">{settings.address}</span>}
      {(settings.phone || settings.email) && <span className="meta">
        {[settings.phone, settings.email].filter(Boolean).join(' · ')}
      </span>}
      {settings.rfc && <span className="meta">RFC: {settings.rfc}</span>}
      <div style={{ marginTop: 4 }}>
        <strong>{sale.folio}</strong>
        <p className="meta">{dateTimeFmt.format(new Date(sale.createdAt))}</p>
        {sale.customerName && <p className="meta">Cliente: {sale.customerName}</p>}
        {sale.status === 'cancelled' && <span className="tag" data-sale-status="cancelled">CANCELADA</span>}
      </div>
    </header>

    <table className="receipt-table">
      <thead>
        <tr>
          <th scope="col">Cant.</th>
          <th scope="col">Prenda</th>
          <th scope="col" className="numeric-cell">Importe</th>
        </tr>
      </thead>
      <tbody>
        {sale.lines.map((line) => <tr key={line.position}>
          <td className="numeric-cell" style={{ textAlign: 'left' }}>{line.quantity}</td>
          <td>
            {line.garment} (T. {line.size})
            <div className="meta">{line.itemCode} · {money.format(line.unitPriceCents / 100)}</div>
          </td>
          <td className="numeric-cell">{money.format(line.lineTotalCents / 100)}</td>
        </tr>)}
      </tbody>
    </table>

    <div className="pos-totals">
      <div className="pos-totals-row">
        <span>Subtotal</span>
        <span className="money">{money.format(sale.subtotalCents / 100)}</span>
      </div>
      {sale.discountCents > 0 && <div className="pos-totals-row">
        <span>Descuento</span>
        <span className="money">-{money.format(sale.discountCents / 100)}</span>
      </div>}
      <div className="pos-totals-row receipt-total-line">
        <span>Total</span>
        <span className="money">{money.format(sale.totalCents / 100)}</span>
      </div>
      {sale.payments.length > 0 && <div style={{ marginTop: 6, paddingTop: 6, borderTop: '1px dashed var(--border-control)' }}>
        {sale.payments.map((pay) => <div key={pay.position} className="pos-totals-row">
          <span>{pay.method}</span>
          <span className="money">{money.format(pay.amountCents / 100)}</span>
        </div>)}
        {cashPayment && cashPayment.cashReceivedCents !== undefined && <>
          <div className="pos-totals-row">
            <span>Efectivo recibido</span>
            <span className="money">{money.format(cashPayment.cashReceivedCents / 100)}</span>
          </div>
          <div className="pos-totals-row">
            <strong>Cambio</strong>
            <strong className="money">{money.format(changeCents / 100)}</strong>
          </div>
        </>}
      </div>}
    </div>

    {sale.cancelReason && <p className="field-error" style={{ marginTop: 8 }}>Motivo de cancelación: {sale.cancelReason}</p>}
    {settings.ticketFooter && <p className="meta" style={{ textAlign: 'center', marginTop: 12 }}>{settings.ticketFooter}</p>}
  </article>
}
