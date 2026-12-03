import { useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { isActiveOrder, stages, type Order, type Stage } from '../../domain/orders'
import { DataTable, type DataTableColumn } from '../../ui/DataTable'
import { EmptyState } from '../../ui/EmptyState'
import { PageHeader } from '../../ui/PageHeader'
import { Icon, StageTag } from '../../ui/visuals'

const time = new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short' })
const nextAction: Record<Stage, string> = {
  Pendiente: 'Marcar pendiente',
  'En corte': 'Avanzar a corte',
  'En bordado': 'Avanzar a bordado',
  'En armado': 'Avanzar a armado',
  'Listo para entrega': 'Marcar lista para entrega',
  Entregado: 'Marcar como entregada',
}

type View = 'list' | 'board'
const viewKey = 'xokbil-vista-produccion'

function savedView(): View {
  try { return localStorage.getItem(viewKey) === 'board' ? 'board' : 'list' } catch { return 'list' }
}

export function Production({ orders, advance, canSell, refresh, refreshing }: {
  orders: Order[]
  advance?: (order: Order) => boolean | Promise<boolean>
  canSell: boolean
  refresh?: () => void
  refreshing?: boolean
}) {
  const [params, setParams] = useSearchParams()
  const { hash } = useLocation()
  const [view, setView] = useState<View>(savedView)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [moving, setMoving] = useState<string>()
  const pending = useRef(false)

  const isSheetsView = params.get('vista') === 'fichas'
  const requestedStage = params.get('etapa')
  const filter = requestedStage === 'activas' ? requestedStage : stages.find((stage) => stage === requestedStage) ?? ''
  const visible = filter === 'activas' ? orders.filter(isActiveOrder) : filter ? orders.filter(({ stage }) => stage === filter) : orders
  const visibleStages = filter === 'activas' ? stages.slice(0, -2) : filter ? [filter] : stages

  function chooseView(next: View) {
    setView(next)
    try { localStorage.setItem(viewKey, next) } catch { /* La vista se conserva solo mientras la página esté abierta. */ }
  }

  async function move(order: Order) {
    const next = stages[stages.indexOf(order.stage) + 1]
    if (!next || !advance || pending.current || refreshing) return
    pending.current = true
    setMoving(order.id)
    setError('')
    try {
      if (!await advance(order)) return
      setNotice(`${order.id} cambió a ${next.toLowerCase()}.`)
      if (filter) document.getElementById('filter-stage')?.focus()
      else requestAnimationFrame(() => document.getElementById(order.id)?.focus())
    } catch (failure) {
      setError(`${order.id}. ${failure instanceof Error ? failure.message : 'No pudimos cambiar la etapa.'}`)
    } finally {
      pending.current = false
      setMoving(undefined)
    }
  }

  function orderCard(order: Order) {
    const next = stages[stages.indexOf(order.stage) + 1]
    const blocked = advance && next === 'Entregado' && !(order.deliveryReady ?? order.balance === 0)
    return <article key={order.id} className="card order-card" id={order.id} tabIndex={-1} aria-label={`${order.id} · ${order.stage}`}
      data-selected={hash === `#${order.id}` || undefined}>
      <div className="order-top"><h3>{order.id}</h3><StageTag stage={order.stage} /></div>
      <strong>{order.garment}</strong>
      <p>{order.specs}</p>
      <details>
        <summary>Detalles de la orden</summary>
        {order.customer && <p>{order.customer}</p>}
        <p>{order.updatedAt ? `Último cambio: ${time.format(new Date(order.updatedAt))}` : 'Sin fecha de cambio registrada.'}</p>
      </details>
      {(order.sheet || order.sale) && <Link className="text-link" to={`/fichas/${order.id}`} aria-label={`${order.id}: Abrir ficha técnica`}>
        Abrir ficha técnica
      </Link>}
      {blocked && <p className="field-error">Liquida el saldo antes de entregar.</p>}
      {blocked && canSell && (order.sale || order.sheet) && <Link className="text-link" to={`/pedidos/${order.id}`}>
        Consultar cuenta del pedido
      </Link>}
      {advance && next && !blocked && <button className="button button-secondary" type="button" onClick={() => void move(order)}
        disabled={Boolean(moving) || refreshing} aria-label={`${order.id}: ${nextAction[next]}`}>
        {moving === order.id ? 'Guardando…' : nextAction[next]} <Icon name="arrow" />
      </button>}
    </article>
  }

  const sheetOrders = visible.filter((order) => Boolean(order.sheet || order.sale))
  const sheetColumns: DataTableColumn<Order>[] = [
    {
      key: 'folio',
      header: 'Folio',
      width: '125px',
      mobileRole: 'primary',
      render: (order) => <Link className="table-link" to={`/fichas/${order.id}`}>{order.id}</Link>,
    },
    {
      key: 'garment',
      header: 'Prenda y especificaciones',
      mobileRole: 'meta',
      render: (order) => <div className="table-cell-stack">
        <strong>{order.garment}</strong>
        <span className="meta">{order.specs}</span>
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
      key: 'action',
      header: 'Ficha',
      align: 'end',
      width: '160px',
      mobileRole: 'action',
      render: (order) => <Link className="button button-secondary" to={`/fichas/${order.id}`}>
        Abrir ficha
      </Link>,
    },
  ]

  return <>
    <PageHeader
      title={isSheetsView ? 'Fichas técnicas' : 'Producción'}
      subtitle={isSheetsView
        ? 'Especificaciones aprobadas listas para corte, bordado e impresión.'
        : advance ? 'Órdenes aprobadas y avance por etapa.' : 'Órdenes aprobadas y fichas técnicas.'}
      primaryAction={refresh && <button className="button button-secondary" type="button" disabled={Boolean(moving) || refreshing}
        onClick={() => { setError(''); refresh() }}>{refreshing ? 'Actualizando…' : 'Actualizar'}</button>}
    />

    <div className="tab-bar" role="tablist" aria-label="Secciones de producción">
      <button type="button" role="tab" className="tab-btn" aria-selected={!isSheetsView}
        onClick={() => setParams(filter ? { etapa: filter } : {}, { replace: true })}>
        Órdenes ({orders.length})
      </button>
      <button type="button" role="tab" className="tab-btn" aria-selected={isSheetsView}
        onClick={() => setParams(filter ? { vista: 'fichas', etapa: filter } : { vista: 'fichas' }, { replace: true })}>
        Fichas técnicas ({orders.filter((o) => o.sheet || o.sale).length})
      </button>
    </div>

    <div className="card board-toolbar">
      <label htmlFor="filter-stage">Etapa
        <select id="filter-stage" value={filter} onChange={(event) => {
          const nextParams: Record<string, string> = {}
          if (isSheetsView) nextParams.vista = 'fichas'
          if (event.target.value) nextParams.etapa = event.target.value
          setParams(nextParams)
          setNotice('')
        }}>
          <option value="">Todas las etapas</option>
          <option value="activas">Órdenes activas</option>
          {stages.map((stage) => <option key={stage}>{stage}</option>)}
        </select>
      </label>
      {!isSheetsView && <div className="preview-actions" role="group" aria-label="Vista de producción">
        <button type="button" className="button button-secondary" aria-pressed={view === 'list'} onClick={() => chooseView('list')}>
          <Icon name="list" />Lista
        </button>
        <button type="button" className="button button-secondary" aria-pressed={view === 'board'} onClick={() => chooseView('board')}>
          <Icon name="board" />Tablero
        </button>
      </div>}
    </div>

    {error && <p className="field-error" role="alert" style={{ marginBottom: 12 }}>{error}</p>}
    <p className="sr-only" role="status">{notice || `${visible.length} órdenes visibles.`}</p>

    {isSheetsView ? <section className="data-surface" aria-label="Fichas técnicas de producción">
      <DataTable
        rows={sheetOrders}
        getRowKey={(order) => order.id}
        columns={sheetColumns}
        caption="Fichas técnicas de órdenes aprobadas"
        empty={<EmptyState message="No hay fichas técnicas en esta etapa." />}
      />
    </section> : view === 'list' ? <section className="order-list" aria-label="Órdenes filtradas">
      <h2 className="sr-only">Órdenes filtradas</h2>
      {visible.length
        ? visible.map(orderCard)
        : <section className="card"><EmptyState message="No hay órdenes en esta etapa." /></section>}
    </section> : <div className="board-region">
      <div className="board">
        {visibleStages.map((stage) => {
          const stageOrders = visible.filter((order) => order.stage === stage)
          return <section key={stage} className="board-column">
            <div className="board-column-header">
              <h2>{stage}</h2>
              <span className="count-pill">{stageOrders.length}</span>
            </div>
            {stageOrders.length ? stageOrders.map(orderCard) : <p>Sin órdenes.</p>}
          </section>
        })}
      </div>
    </div>}
  </>
}
