import { useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { DstDesign } from '../../domain/dst'
import { embroideryZoneLabels, stages, zonePieces, type Order, type SheetEmbroideryItem, type Stage } from '../../domain/orders'
import { quoteStatus, quoteStatusLabels, type DisplayQuoteStatus, type QuoteRecord } from '../../domain/quotes'
import { matchesSearch, money } from '../../lib/format'
import { DataTable, type DataTableColumn } from '../../ui/DataTable'
import { DataToolbar } from '../../ui/DataToolbar'
import { DstPreview } from '../../ui/DstPreview'
import { EmptyState } from '../../ui/EmptyState'
import { threadTone } from '../../ui/garmentShape'
import { PageHeader } from '../../ui/PageHeader'
import { Icon, StageTag } from '../../ui/visuals'
import { threadLabel } from '../../../../apis/orders'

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

const orderSortOptions = [
  { value: 'date-desc', label: 'Más recientes' },
  { value: 'date-asc', label: 'Más antiguos' },
  { value: 'balance-desc', label: 'Mayor saldo' },
  { value: 'folio-asc', label: 'Folio A–Z' },
] as const

const quoteSortOptions = [
  { value: 'valid-asc', label: 'Vigencia próxima' },
  { value: 'date-desc', label: 'Más recientes' },
  { value: 'total-desc', label: 'Mayor importe' },
] as const

function formatValidDate(isoDate: string) {
  const parsed = new Date(`${isoDate}T12:00:00`)
  return Number.isNaN(parsed.getTime()) ? isoDate : day.format(parsed)
}

export function Sales({ orders, quotes = [] }: { orders: Order[]; quotes?: QuoteRecord[] }) {
  const [query, setQuery] = useState('')
  const [stageFilter, setStageFilter] = useState<'' | Stage>('')
  const [orderSort, setOrderSort] = useState<string>('date-desc')
  const [quoteQuery, setQuoteQuery] = useState('')
  const [quoteFilter, setQuoteFilter] = useState<'' | DisplayQuoteStatus>('')
  const [quoteSort, setQuoteSort] = useState<string>('date-desc')
  const [params, setParams] = useSearchParams()

  const tab = params.get('vista') === 'cotizaciones' ? 'quotes' : 'orders'
  const balance = balanceFilters.find(({ value }) => value === params.get('saldo'))?.value ?? ''

  const visibleOrders = useMemo(() => {
    const filtered = orders.filter((order) =>
      matchesSearch(`${order.id} ${order.customer} ${order.garment}`, query)
      && (balance === 'pendiente' ? order.balance > 0 : balance === 'pagado' ? order.balance === 0 : true)
      && (!stageFilter || order.stage === stageFilter))
    return filtered.slice().sort((a, b) => {
      if (orderSort === 'balance-desc') return b.balance - a.balance
      if (orderSort === 'folio-asc') return a.id.localeCompare(b.id, 'es-MX')
      const da = a.sale?.approvedAt ?? a.updatedAt ?? ''
      const db = b.sale?.approvedAt ?? b.updatedAt ?? ''
      return orderSort === 'date-asc' ? da.localeCompare(db) : db.localeCompare(da)
    })
  }, [orders, query, balance, stageFilter, orderSort])

  const pendingCents = orders.reduce((total, order) => total + Math.round(order.balance * 100), 0)

  const visibleQuotes = useMemo(() => {
    const mapped = quotes.map((quote) => ({ quote, status: quoteStatus(quote.status, quote.validUntil) }))
    const filtered = mapped.filter(({ quote, status }) => {
      const contact = quote.customerName ?? quote.prospectName ?? ''
      return matchesSearch(`${quote.folio} ${contact} ${quote.draft.garment}`, quoteQuery)
        && (!quoteFilter || status === quoteFilter)
    })
    return filtered.slice().sort((a, b) => {
      if (quoteSort === 'valid-asc') return a.quote.validUntil.localeCompare(b.quote.validUntil)
      if (quoteSort === 'total-desc') {
        return (b.quote.unitPriceCents * b.quote.quantity) - (a.quote.unitPriceCents * a.quote.quantity)
      }
      return b.quote.createdAt.localeCompare(a.quote.createdAt)
    })
  }, [quotes, quoteQuery, quoteFilter, quoteSort])

  function selectTab(next: 'orders' | 'quotes') {
    setParams(next === 'quotes' ? { vista: 'cotizaciones' } : {}, { replace: true })
  }

  const orderFilterCount = (balance ? 1 : 0) + (stageFilter ? 1 : 0)
  const quoteFilterCount = quoteFilter ? 1 : 0

  const orderColumns: DataTableColumn<Order>[] = [
    {
      key: 'folio',
      header: 'Folio',
      width: '125px',
      mobileRole: 'primary',
      render: (order) => <div className="table-cell-stack">
        <Link className="table-link" to={`/pedidos/${order.id}`}>{order.id}</Link>
        <span className="meta">{order.customer}</span>
      </div>,
    },
    {
      key: 'date',
      header: 'Fecha',
      width: '125px',
      hideOnTablet: true,
      mobileRole: 'meta',
      render: (order) => order.sale ? day.format(new Date(order.sale.approvedAt)) : '—',
    },
    {
      key: 'garment',
      header: 'Prenda',
      hideOnTablet: true,
      mobileRole: 'meta',
      render: (order) => <div className="table-cell-stack">
        <span>{order.garment}</span>
        {order.sale && <span className="meta">{order.sale.draft.quantity} pza(s) · Talla {order.sale.draft.size}</span>}
      </div>,
    },
    {
      key: 'stage',
      header: 'Etapa',
      width: '170px',
      mobileRole: 'status',
      render: (order) => <StageTag stage={order.stage} />,
    },
    {
      key: 'total',
      header: 'Total',
      align: 'end',
      width: '120px',
      hideOnTablet: true,
      render: (order) => order.sale ? money.format(order.sale.totalCents / 100) : '—',
    },
    {
      key: 'balance',
      header: 'Saldo',
      align: 'end',
      width: '125px',
      mobileRole: 'value',
      render: (order) => order.balance > 0 ? money.format(order.balance) : 'Pagado',
    },
  ]

  const quoteColumns: DataTableColumn<{ quote: QuoteRecord; status: DisplayQuoteStatus }>[] = [
    {
      key: 'folio',
      header: 'Folio',
      width: '140px',
      mobileRole: 'primary',
      render: ({ quote }) => {
        const contact = quote.customerName ?? quote.prospectName ?? 'Prospecto'
        return <div className="table-cell-stack">
          <Link className="table-link" to={`/cotizaciones/${encodeURIComponent(quote.folio)}`}>{quote.folio}</Link>
          <span className="meta">{contact}{!quote.customerId ? ' (Prospecto)' : ''}</span>
        </div>
      },
    },
    {
      key: 'garment',
      header: 'Prenda',
      hideOnTablet: true,
      mobileRole: 'meta',
      render: ({ quote }) => `${quote.draft.garment} · ${quote.quantity} pza(s)`,
    },
    {
      key: 'validUntil',
      header: 'Vigencia',
      width: '140px',
      mobileRole: 'meta',
      render: ({ quote }) => formatValidDate(quote.validUntil),
    },
    {
      key: 'status',
      header: 'Estado',
      width: '130px',
      mobileRole: 'status',
      render: ({ status }) => <span className="tag" data-quote-status={status}>{quoteStatusLabels[status]}</span>,
    },
    {
      key: 'total',
      header: 'Total',
      align: 'end',
      width: '130px',
      mobileRole: 'value',
      render: ({ quote }) => money.format((quote.unitPriceCents * quote.quantity) / 100),
    },
  ]

  return <>
    <PageHeader
      title="Pedidos y cotizaciones"
      subtitle="Anticipos, saldos, cotizaciones y avance de cada pedido."
      primaryAction={<Link className="button" to="/pedidos/configurador">
        <Icon name="plus" />{tab === 'orders' ? 'Nuevo pedido' : 'Nueva cotización'}
      </Link>}
    />

    <div className="tab-bar" role="tablist" aria-label="Sección de pedidos">
      <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'orders'} onClick={() => selectTab('orders')}>
        Pedidos ({orders.length})
      </button>
      <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'quotes'} onClick={() => selectTab('quotes')}>
        Cotizaciones ({quotes.length})
      </button>
    </div>

    <section className="data-surface" aria-label={tab === 'orders' ? 'Listado de pedidos' : 'Listado de cotizaciones'}>
      {tab === 'orders' ? <>
        <DataToolbar
          search={{
            id: 'sale-search',
            label: 'Buscar por folio, cliente o prenda',
            value: query,
            onChange: setQuery,
          }}
          filters={{
            activeCount: orderFilterCount,
            content: <>
              <div className="field">
                <label htmlFor="orders-balance-filter">Saldo</label>
                <select id="orders-balance-filter" value={balance} onChange={(event) => {
                  setParams(event.target.value ? { saldo: event.target.value } : {}, { replace: true })
                }}>
                  {balanceFilters.map((filter) => <option key={filter.value} value={filter.value}>{filter.label}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="orders-stage-filter">Etapa</label>
                <select id="orders-stage-filter" value={stageFilter} onChange={(event) => setStageFilter(event.target.value as '' | Stage)}>
                  <option value="">Todas las etapas</option>
                  {stages.map((stage) => <option key={stage} value={stage}>{stage}</option>)}
                </select>
              </div>
            </>,
            onClear: () => {
              setStageFilter('')
              setParams({}, { replace: true })
            },
          }}
          sort={{
            options: orderSortOptions,
            value: orderSort,
            onChange: setOrderSort,
          }}
          countText={`${visibleOrders.length} ${visibleOrders.length === 1 ? 'pedido' : 'pedidos'}${pendingCents > 0 ? ` · ${money.format(pendingCents / 100)} por cobrar` : ''}`}
        />
        <DataTable
          rows={visibleOrders}
          getRowKey={(order) => order.id}
          columns={orderColumns}
          caption="Pedidos del taller"
          empty={orders.length
            ? <EmptyState
              message="No hay pedidos que coincidan con los filtros."
              action={{
                label: 'Limpiar filtros',
                variant: 'secondary',
                onClick: () => { setQuery(''); setStageFilter(''); setParams({}, { replace: true }) },
              }}
            />
            : <EmptyState
              message="Aún no hay pedidos registrados."
              action={{ label: 'Nuevo pedido', icon: 'plus', to: '/pedidos/configurador' }}
            />}
        />
      </> : <>
        <DataToolbar
          search={{
            id: 'quote-search',
            label: 'Buscar por folio, cliente o prospecto',
            value: quoteQuery,
            onChange: setQuoteQuery,
          }}
          filters={{
            activeCount: quoteFilterCount,
            content: <div className="field">
              <label htmlFor="quotes-status-filter">Estado</label>
              <select id="quotes-status-filter" value={quoteFilter} onChange={(event) => setQuoteFilter(event.target.value as '' | DisplayQuoteStatus)}>
                {quoteStatusFilters.map((filter) => <option key={filter.value} value={filter.value}>{filter.label}</option>)}
              </select>
            </div>,
            onClear: () => setQuoteFilter(''),
          }}
          sort={{
            options: quoteSortOptions,
            value: quoteSort,
            onChange: setQuoteSort,
          }}
          countText={`${visibleQuotes.length} ${visibleQuotes.length === 1 ? 'cotización' : 'cotizaciones'}`}
        />
        <DataTable
          rows={visibleQuotes}
          getRowKey={({ quote }) => quote.folio}
          columns={quoteColumns}
          caption="Cotizaciones del taller"
          empty={quotes.length
            ? <EmptyState
              message="No hay cotizaciones que coincidan con los filtros."
              action={{
                label: 'Limpiar filtros',
                variant: 'secondary',
                onClick: () => { setQuoteQuery(''); setQuoteFilter('') },
              }}
            />
            : <EmptyState
              message="Aún no hay cotizaciones registradas."
              action={{ label: 'Nueva cotización', icon: 'plus', to: '/pedidos/configurador' }}
            />}
        />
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
    <PageHeader
      title={`Pedido ${order.id}`}
      subtitle={order.customer}
      tag={<StageTag stage={order.stage} />}
      primaryAction={(order.sheet || (sale && pay))
        ? <Link className="button button-secondary" to={`/fichas/${order.id}`}><Icon name="orders" />Abrir ficha técnica</Link>
        : undefined}
    />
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
          )}</ul> : <p className="hint">Aún no hay pagos registrados.</p>}
        </>}
      </section>
      <section className="card workflow-card" aria-labelledby="sale-config">
        <h2 id="sale-config">Prenda aprobada</h2><strong>{order.garment}</strong><p>{order.specs}</p>
        {order.sheet?.embroideries?.length ? <EmbroideryZonesTable embroideries={order.sheet.embroideries} pockets={order.sheet.draft.pockets} /> : null}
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
    <PageHeader
      title="Ficha técnica de producción"
      subtitle="Especificación aprobada para corte y bordado."
      primaryAction={<button className="button no-print" type="button" onClick={() => window.print()}><Icon name="print" />Imprimir o guardar PDF</button>}
    />
    <div className="sheet-banner"><div><strong>{order.id} · {order.garment}</strong>
      <p className="meta">{order.customer && `${order.customer} · `}{date.format(new Date(approvedAt))}</p></div>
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
        {!embroidery?.download && <p className="hint">Archivo DST pendiente de cargar en Productos.</p>}</> : <p>Prenda sin bordado.</p>}
      </section>
    </div>
  </article>
}
