import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { greetingFor } from '../../domain/greeting'
import { stageCounts, type Order } from '../../domain/orders'
import { money } from '../../lib/format'
import { DataTable, type DataTableColumn } from '../../ui/DataTable'
import { EmptyState } from '../../ui/EmptyState'
import { KpiCard } from '../../ui/KpiCard'
import { PageHeader } from '../../ui/PageHeader'
import { Icon, StageTag } from '../../ui/visuals'
import { XokbilEmblem } from '../../ui/XokbilEmblem'

export type PendingTask = {
  id: string
  label: string
  count: number
  countText?: string
  to: string
  tone?: 'warning' | 'error' | 'info'
}

const dateFmt = new Intl.DateTimeFormat('es-MX', { dateStyle: 'long' })

export function Dashboard({
  orders, canSell, canProduce, finishedStock = 0, tasks = [],
}: {
  orders: Order[]
  canSell: boolean
  canProduce: boolean
  finishedStock?: number
  tasks?: PendingTask[]
}) {
  const totals = stageCounts(orders)
  const pendingCents = orders.reduce((sum, order) => sum + Math.round(order.balance * 100), 0)
  const embroideryCount = orders.filter((order) => order.stage === 'En bordado').length

  const recent = (canProduce ? orders : orders.filter(({ sale }) => sale)).slice()
    .sort((first, second) => {
      const firstDate = first.updatedAt ?? first.sale?.approvedAt ?? ''
      const secondDate = second.updatedAt ?? second.sale?.approvedAt ?? ''
      return secondDate.localeCompare(firstDate)
    })
    .slice(0, 6)

  const recentPath = canSell ? '/pedidos' : '/produccion'

  const columns: DataTableColumn<Order>[] = [
    {
      key: 'folio',
      header: 'Folio',
      width: '120px',
      mobileRole: 'primary',
      render: (order) => <Link className="table-link" to={canSell ? `/pedidos/${order.id}` : `/produccion#${order.id}`}>
        {order.id}
      </Link>,
    },
    ...(canSell ? [{
      key: 'customer',
      header: 'Cliente',
      mobileRole: 'meta' as const,
      render: (order: Order) => order.customer || '—',
    }] : []),
    {
      key: 'garment',
      header: 'Prenda',
      mobileRole: 'meta',
      render: (order) => order.garment,
    },
    {
      key: 'stage',
      header: 'Etapa',
      width: '170px',
      mobileRole: 'status',
      render: (order) => <StageTag stage={order.stage} />,
    },
    ...(canSell ? [{
      key: 'balance',
      header: 'Saldo',
      align: 'end' as const,
      width: '130px',
      mobileRole: 'value' as const,
      render: (order: Order) => order.balance > 0 ? money.format(order.balance) : 'Pagado',
    }] : []),
  ]

  const now = new Date()

  return <>
    <PageHeader
      variant="hero"
      kicker={greetingFor(now.getHours())}
      title="Inicio"
      subtitle={dateFmt.format(now)}
      art={<XokbilEmblem stitch />}
      primaryAction={canSell
        ? <Link className="button" to="/venta"><Icon name="cart" />Nueva venta</Link>
        : <Link className="button" to="/produccion"><Icon name="board" />Abrir producción</Link>}
      secondaryActions={canSell ? [{ label: 'Nuevo pedido', icon: 'plus', to: '/pedidos/configurador' }] : []}
    />

    <section className="card tasks-card" aria-labelledby="tasks-title">
      <div className="tasks-header">
        <h2 id="tasks-title">Tareas pendientes</h2>
        <span className="meta">{tasks.length === 0 ? 'Al día' : `${tasks.length} ${tasks.length === 1 ? 'pendiente' : 'pendientes'}`}</span>
      </div>
      {tasks.length > 0
        ? <ul className="tasks-list">
          {tasks.map((task, index) => <li key={task.id} style={{ '--i': index } as CSSProperties}>
            <Link className="task-row" to={task.to}>
              <span className="task-row-label">{task.label}</span>
              <span className="task-row-right">
                <span className="task-count" data-tone={task.tone}>{task.countText ?? task.count}</span>
                <Icon name="chevron" />
              </span>
            </Link>
          </li>)}
        </ul>
        : <p className="tasks-done">No hay tareas pendientes en este momento.</p>}
    </section>

    <div className="kpi-grid" aria-label="Indicadores del taller">
      <KpiCard
        label="Pedidos activos"
        icon="board"
        index={0}
        value={totals.active}
        to={canProduce ? '/produccion?etapa=activas' : '/pedidos'}
      />
      <KpiCard
        label="Listos para entrega"
        icon="check"
        index={1}
        value={totals.ready}
        to={canProduce ? '/produccion?etapa=Listo+para+entrega' : '/pedidos'}
      />
      {canSell
        ? <KpiCard
          label="Por cobrar"
          icon="wallet"
          index={2}
          value={money.format(pendingCents / 100)}
          to="/clientes?vista=por-cobrar"
        />
        : <KpiCard
          label="En bordado"
          icon="stitch"
          index={2}
          value={embroideryCount}
          to="/produccion?etapa=En+bordado"
        />}
      <KpiCard
        label="Prendas en existencia"
        icon="tag"
        index={3}
        value={finishedStock}
        to="/inventario?tab=prendas"
      />
    </div>

    <section className="data-surface" aria-labelledby="recent-title">
      <div className="section-heading section-heading-padded">
        <h2 id="recent-title">{canSell ? 'Pedidos recientes' : 'Producción reciente'}</h2>
        <Link className="button button-secondary" to={recentPath}>{canSell ? 'Ver todos' : 'Ver tablero'}</Link>
      </div>
      <DataTable
        rows={recent}
        getRowKey={(order) => order.id}
        columns={columns}
        caption="Pedidos recientes del taller"
        pageSize={10}
        empty={<EmptyState
          message="Aún no hay pedidos registrados."
          action={canSell ? { label: 'Nuevo pedido', icon: 'plus', to: '/pedidos/configurador' } : undefined}
        />}
      />
    </section>
  </>
}
