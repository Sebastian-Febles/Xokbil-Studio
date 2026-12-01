import { useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { DstDesign } from '../../domain/dst'
import { embroideryZoneLabels, zonePieces, type Order, type SheetEmbroideryItem } from '../../domain/orders'
import { quoteStatus, quoteStatusLabels, type DisplayQuoteStatus, type QuoteRecord } from '../../domain/quotes'
import { DstPreview } from '../../ui/DstPreview'
import { threadTone } from '../../ui/garmentShape'
import { matchesSearch, money } from '../../lib/format'
import { Icon, StageTag } from '../../ui/visuals'
import { threadLabel } from './orderData'

const date = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' })
const day = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium' })
const stitches = new Intl.NumberFormat('es-MX')

export function EmbroideryZonesTable({ embroideries, pockets }: {
  embroideries: readonly SheetEmbroideryItem[]
  /** Bolsas de la prenda, para contar cuántas se bordan en la zona Bolsas. */
  pockets?: string
}) {
  return <div className="table-wrap">
    <table className="embroidery-table">
      <thead>
        <tr>
          <th scope="col">Zona</th>
          <th scope="col">Diseño</th>
          <th scope="col">Hilos por bloque</th>
          <th scope="col">Rep.</th>
          <th scope="col">Reflejado</th>
          <th scope="col">Puntadas totales</th>
        </tr>
      </thead>
      <tbody>
        {embroideries.map((item) => <tr key={item.zone}>
          <th scope="row">{embroideryZoneLabels[item.zone]}</th>
          <td data-label="Diseño">{item.design}</td>
          <td data-label="Hilos por bloque">
            <ol className="thread-blocks">
              {item.threads.map((block) => <li key={block.block}>
                <span className="thread-swatch" style={{ background: threadTone(block.name).fill }} aria-hidden="true" />
                B{block.block}: {threadLabel(block.name, block.code)}
              </li>)}
            </ol>
          </td>
          <td className="numeric-cell" data-label="Repeticiones">{item.repeat}</td>
          <td data-label="Reflejado">{item.mirror ? 'Sí' : 'No'}</td>
          <td className="numeric-cell" data-label="Puntadas totales">{item.designStitches !== undefined
            ? stitches.format(item.designStitches * item.repeat * zonePieces(item.zone, pockets)) : '—'}</td>
        </tr>)}
      </tbody>
    </table>
  </div>
}

const balanceFilters = [
  { value: '', label: 'Todos' },
  { value: 'pendiente', label: 'Con saldo' },
  { value: 'pagado', label: 'Pagados' },
] as const

const quoteStatusFilters: readonly { value: '' | DisplayQuoteStatus; label: string }[] = [
  { value: '', label: 'Todas' },
  { value: 'open', label: 'Abiertas' },
  { value: 'expired', label: 'Vencidas' },
  { value: 'accepted', label: 'Aceptadas' },
  { value: 'cancelled', label: 'Canceladas' },
]

function formatValidDate(isoDate: string) {
  const parsed = new Date(`${isoDate}T12:00:00`)
  return Number.isNaN(parsed.getTime()) ? isoDate : day.format(parsed)
}

export function Sales({ orders, quotes = [] }: { orders: Order[]; quotes?: QuoteRecord[] }) {
  const [query, setQuery] = useState('')
  const [quoteQuery, setQuoteQuery] = useState('')
  const [quoteFilter, setQuoteFilter] = useState<'' | DisplayQuoteStatus>('')
  const [params, setParams] = useSearchParams()
  const tab = params.get('vista') === 'cotizaciones' ? 'quotes' : 'orders'
  const balance = balanceFilters.find(({ value }) => value === params.get('saldo'))?.value ?? ''
  const visible = orders.filter((order) => matchesSearch(`${order.id} ${order.customer}`, query) &&
    (balance === 'pendiente' ? order.balance > 0 : balance === 'pagado' ? order.balance === 0 : true))
  const pending = orders.reduce((total, order) => total + Math.round(order.balance * 100), 0)

  const quotesWithStatus = quotes.map((quote) => ({ quote, status: quoteStatus(quote.status, quote.validUntil) }))
  const visibleQuotes = quotesWithStatus.filter(({ quote, status }) => {
    const contact = quote.customerName ?? quote.prospectName ?? ''
    return matchesSearch(`${quote.folio} ${contact}`, quoteQuery) && (!quoteFilter || status === quoteFilter)
  })

  function selectTab(next: 'orders' | 'quotes') {
    setParams(next === 'quotes' ? { vista: 'cotizaciones' } : {}, { replace: true })
  }

  return <>
    <header className="page-heading"><h1 tabIndex={-1}>Pedidos y ventas</h1><p>Consulta anticipos, saldos, cotizaciones y el estado de cada pedido.</p></header>
    <section className="card workflow-card" aria-labelledby="sales-title">
      <div className="section-heading">
        <h2 id="sales-title">{tab === 'orders' ? 'Pedidos registrados' : 'Cotizaciones'}</h2>
        <Link className="button" to="/pedidos/configurador"><Icon name="plus" />{tab === 'orders' ? 'Nuevo pedido' : 'Nueva cotización'}</Link>
      </div>
      <div className="preview-actions" role="group" aria-label="Sección de ventas">
        <button type="button" className="button button-secondary" aria-pressed={tab === 'orders'}
          onClick={() => selectTab('orders')}>Pedidos ({orders.length})</button>
        <button type="button" className="button button-secondary" aria-pressed={tab === 'quotes'}
          onClick={() => selectTab('quotes')}>Cotizaciones ({quotes.length})</button>
      </div>
      {tab === 'orders' ? <>
        <div className="list-toolbar">
          <div className="field"><label htmlFor="sale-search">Buscar por folio o cliente</label>
            <input id="sale-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
          </div>
          <div className="preview-actions" role="group" aria-label="Filtrar por saldo">
            {balanceFilters.map((filter) => <button key={filter.value} type="button" className="button button-secondary"
              aria-pressed={balance === filter.value} onClick={() => setParams(filter.value ? { saldo: filter.value } : {}, { replace: true })}>
              {filter.label}
            </button>)}
          </div>
        </div>
        <p className="hint list-summary" role="status">
          {visible.length} {visible.length === 1 ? 'pedido' : 'pedidos'}{pending > 0 && ` · ${money.format(pending / 100)} por cobrar en total`}
        </p>
        {visible.length ? <ul className="record-list">{visible.map((order) => <li key={order.id}>
          <Link className="order-row" to={`/pedidos/${order.id}`}>
            <span className="order-row-main"><strong>{order.id}</strong><span>{order.customer}</span></span>
            <span className="order-row-detail">{order.garment}{order.sale && ` · ${day.format(new Date(order.sale.approvedAt))}`}</span>
            <span className="order-row-tags"><StageTag stage={order.stage} />
              <span className={order.balance ? 'tag tag-empty' : 'tag'}>{order.balance ? `Saldo ${money.format(order.balance)}` : 'Pagado'}</span></span>
            <Icon name="chevron" />
          </Link>
        </li>)}</ul> : <p className="hint">No se encontraron pedidos con esos filtros.</p>}
      </> : <>
        <div className="list-toolbar">
          <div className="field"><label htmlFor="quote-search">Buscar por folio, cliente o prospecto</label>
            <input id="quote-search" type="search" value={quoteQuery} onChange={(event) => setQuoteQuery(event.target.value)} />
          </div>
          <div className="preview-actions" role="group" aria-label="Filtrar cotizaciones por estado">
            {quoteStatusFilters.map((filter) => <button key={filter.value} type="button" className="button button-secondary"
              aria-pressed={quoteFilter === filter.value} onClick={() => setQuoteFilter(filter.value)}>
              {filter.label}
            </button>)}
          </div>
        </div>
        <p className="hint list-summary" role="status">
          {visibleQuotes.length} {visibleQuotes.length === 1 ? 'cotización' : 'cotizaciones'}
        </p>
        {visibleQuotes.length ? <ul className="record-list">{visibleQuotes.map(({ quote, status }) => {
          const contact = quote.customerName ?? quote.prospectName ?? 'Prospecto'
          const total = money.format((quote.unitPriceCents * quote.quantity) / 100)
          return <li key={quote.folio}>
            <Link className="order-row" to={`/cotizaciones/${encodeURIComponent(quote.folio)}`}>
              <span className="order-row-main">
                <strong>{quote.folio}</strong>
                <span>{contact}{!quote.customerId ? ' (Prospecto)' : ''}</span>
              </span>
              <span className="order-row-detail">
                {quote.draft.garment} · {quote.quantity} pieza(s) · Vigente hasta {formatValidDate(quote.validUntil)}
              </span>
              <span className="order-row-tags">
                <span className="tag">{total}</span>
                <span className={status === 'open' || status === 'accepted' ? 'tag' : 'tag tag-empty'} data-quote-status={status}>
                  {quoteStatusLabels[status]}
                </span>
              </span>
              <Icon name="chevron" />
            </Link>
          </li>
        })}</ul> : <p className="hint">No se encontraron cotizaciones con esos filtros.</p>}
      </>}
    </section>
  </>
}

export function SaleDetail({ order, pay }: { order: Order; pay?: (amount: string) => boolean | Promise<boolean> }) {
  const [amount, setAmount] = useState('')
  const [message, setMessage] = useState<{ error: boolean; text: string }>()
  const submitted = useRef(false)
  const [saving, setSaving] = useState(false)
  const { sale } = order
  const canPay = Boolean(pay && sale && order.balance > 0 && order.stage !== 'Entregado')
  const paid = sale?.payments.reduce((total, payment) => total + payment.cents, 0)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitted.current || !pay) return
    const input = event.currentTarget.querySelector('input')
    submitted.current = true
    setSaving(true)
    setMessage(undefined)
    try {
      if (!await pay(amount)) {
        throw new Error('Ingresa un abono mayor que cero dentro del saldo y usa hasta dos decimales.')
      }
      setAmount('')
      setMessage({ error: false, text: 'Pago registrado.' })
    } catch (failure) {
      setMessage({ error: true, text: failure instanceof Error ? failure.message : 'No pudimos guardar el abono.' })
      requestAnimationFrame(() => input?.focus())
    } finally {
      submitted.current = false
      setSaving(false)
    }
  }

  return <>
    <Link className="back-link no-print" to="/pedidos"><Icon name="back" />Pedidos</Link>
    <header className="page-heading heading-with-tag">
      <div><h1 tabIndex={-1}>Pedido {order.id}</h1><p>{order.customer}</p></div>
      <StageTag stage={order.stage} />
    </header>
    <div className="detail-grid">
      <section className="card workflow-card" aria-labelledby="account-title">
        <h2 id="account-title">Cuenta del pedido</h2>
        <dl className="account-summary">
          {sale && <><div><dt>Total aprobado</dt><dd>{money.format(sale.totalCents / 100)}</dd></div>
            <div><dt>Pagado</dt><dd>{money.format((paid ?? 0) / 100)}</dd></div></>}
          <div data-pending={order.balance > 0 || undefined}><dt>Saldo pendiente</dt><dd>{money.format(order.balance)}</dd></div>
        </dl>
        {sale && sale.totalCents > 0 && <div className="paid-progress">
          <div className="paid-track" aria-hidden="true">
            <span style={{ width: `${Math.min(100, Math.round(((paid ?? 0) / sale.totalCents) * 100))}%` }} />
          </div>
          <p className="hint">{order.balance > 0
            ? `${Math.round(((paid ?? 0) / sale.totalCents) * 100)} % pagado`
            : order.stage === 'Entregado' ? 'Pedido liquidado y entregado.' : 'Pedido liquidado. Ya se puede entregar al llegar a Listo para entrega.'}</p>
        </div>}
        {canPay && <form className="workflow-card inset" noValidate onSubmit={submit}>
          <div className="field"><label htmlFor="payment-amount">Importe del abono en MXN</label><input id="payment-amount" inputMode="decimal" value={amount} disabled={saving}
            aria-invalid={message?.error || undefined} aria-describedby={message?.error ? 'payment-error' : undefined}
            onChange={(event) => { setAmount(event.target.value); setMessage(undefined) }} /></div>
          <div className="preview-actions">
            <button className="button button-secondary" type="button" disabled={saving} onClick={() => { setAmount(order.balance.toFixed(2)); setMessage(undefined) }}>Usar saldo completo</button>
            <button className="button" type="submit" disabled={saving}>{saving ? 'Guardando abono…' : 'Registrar abono'}</button>
          </div>
        </form>}
        {message?.error && <p id="payment-error" className="field-error" role="alert">{message.text}</p>}
        <p role="status">{message && !message.error ? message.text : ''}</p>
        {sale && <><h3>Historial de pagos</h3>
          {sale.payments.length ? <ul className="record-list">{sale.payments.map((payment, index) =>
            <li className="payment-entry" key={index}><span>{payment.kind} · {date.format(new Date(payment.at))}</span><strong>{money.format(payment.cents / 100)}</strong></li>
          )}</ul> : <p>Aún no hay pagos registrados.</p>}
        </>}
      </section>
      <section className="card workflow-card" aria-labelledby="sale-config">
        <h2 id="sale-config">Prenda aprobada</h2><strong>{order.garment}</strong><p>{order.specs}</p>
        {order.sheet?.embroideries?.length ? <EmbroideryZonesTable embroideries={order.sheet.embroideries} pockets={order.sheet.draft.pockets} /> : null}
        {(order.sheet || (sale && pay)) && <Link className="button" to={`/fichas/${order.id}`}><Icon name="orders" />Abrir ficha técnica</Link>}
      </section>
    </div>
  </>
}

/** Datos vigentes del catálogo para la ficha: imagen y .DST del bordado y clave del hilo. */
export type SheetEmbroidery = {
  imageUrl?: string; download?: () => Promise<void>; threadCode?: string
  /** DST vigente del bordado, para dibujarlo con los hilos aprobados por bloque. */
  dstPath?: string; loadDst?: (path: string) => Promise<DstDesign>
}

export function TechnicalSheet({ order, backTo, embroidery }: { order: Order; backTo: string; embroidery?: SheetEmbroidery }) {
  const [downloadFailed, setDownloadFailed] = useState(false)
  const specification = order.sheet ?? order.sale
  if (!specification) return null
  const { draft, approvedAt } = specification
  const fabric = order.sheet?.fabric
  const design = order.sheet?.design
  const thread = order.sheet?.thread
  const threadBlocks = order.sheet?.threadBlocks
  return <article className="technical-sheet">
    <Link className="back-link no-print" to={backTo}><Icon name="back" />{backTo.startsWith('/pedidos/') ? `Pedido ${order.id}` : 'Producción'}</Link>
    <header className="page-heading"><h1 tabIndex={-1}>Ficha técnica de producción</h1><p>Especificación aprobada para corte y bordado.</p></header>
    <div className="sheet-banner"><div><strong>{order.id} · {order.garment}</strong>
      <p>{order.customer && `${order.customer} · `}{date.format(new Date(approvedAt))}</p></div>
      <span className="tag">Aprobada · v{order.sheet?.revision ?? 1}</span>
    </div>
    <div className="detail-grid">
      <section className="card workflow-card" aria-labelledby="cut-sheet"><h2 id="cut-sheet">Orden de corte</h2>
        <dl className="specs">
          <dt>Tela</dt><dd>{fabric}</dd>
          <dt>Talla y cantidad</dt><dd>{draft.size} · {draft.quantity} pieza(s)</dd>
          <dt>Piezas</dt><dd>{draft.collar} · Manga {draft.sleeve.toLowerCase()} · {draft.pockets}</dd>
          <dt>Alforzas por lado</dt><dd>Delantero {draft.frontPleats} · Espalda {draft.backPleats}</dd>
          {(Number(draft.frontPleats) > 0 || Number(draft.backPleats) > 0) &&
            <><dt>Ancho y separación</dt><dd>{draft.pleatWidth} cm · {draft.pleatGap} cm</dd></>}
        </dl>
        <p className="hint">Metraje pendiente de validar con patronaje.</p>
      </section>
      <section className="card workflow-card" aria-labelledby="embroidery-sheet"><h2 id="embroidery-sheet">Orden de bordado</h2>
        {order.sheet?.embroideries?.length
          ? <EmbroideryZonesTable embroideries={order.sheet.embroideries} pockets={order.sheet.draft.pockets} />
          : design ? <><dl className="specs">
          <dt>Diseño</dt><dd>{design}</dd>
          <dt>Ubicación</dt><dd>{draft.placement}</dd>
          {threadBlocks?.length
            ? <><dt>Hilos por bloque</dt><dd><ol className="thread-blocks">
              {threadBlocks.map((item) => <li key={item.block}>
                <span className="thread-swatch" style={{ background: threadTone(item.name).fill }} aria-hidden="true" />
                Bloque {item.block}: {threadLabel(item.name, item.code)}
              </li>)}
            </ol></dd></>
            : <><dt>Hilo</dt><dd>{threadLabel(thread, embroidery?.threadCode)}</dd></>}
          {order.sheet?.designStitches !== undefined && <><dt>Puntadas</dt><dd>{stitches.format(order.sheet.designStitches)}</dd></>}
        </dl>
        {embroidery?.dstPath && embroidery.loadDst && <DstPreview path={embroidery.dstPath} load={embroidery.loadDst}
          colors={(threadBlocks ?? [{ block: 1, name: thread ?? '' }]).map((item) => item.name ? threadTone(item.name).fill : undefined)}
          label={`Bordado ${design} con los hilos aprobados`} />}
        {(embroidery?.imageUrl || embroidery?.download) && <div className="sheet-design">
          {embroidery.imageUrl && <img src={embroidery.imageUrl} alt={`Referencia del bordado ${design}`} loading="lazy" decoding="async" />}
          {embroidery.download && <button type="button" className="button button-secondary no-print" onClick={() => {
            setDownloadFailed(false)
            embroidery.download?.().catch(() => setDownloadFailed(true))
          }}><Icon name="download" />Descargar archivo DST</button>}
        </div>}
        {downloadFailed && <p className="field-error" role="alert">No pudimos descargar el archivo DST. Intenta de nuevo.</p>}
        {!embroidery?.download && <p className="hint">Archivo DST pendiente de cargar en Inventario.</p>}</> : <p>Prenda sin bordado.</p>}
      </section>
    </div>
    <div className="form-actions no-print">
      <button className="button" type="button" onClick={() => window.print()}><Icon name="print" />Imprimir o guardar PDF</button>
    </div>
  </article>
}
