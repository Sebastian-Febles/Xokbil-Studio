import { useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { sizes, type Customer, type Order } from '../../domain/orders'
import { matchesSearch, money } from '../../lib/format'
import { DataTable, type DataTableColumn } from '../../ui/DataTable'
import { DataToolbar } from '../../ui/DataToolbar'
import { Drawer } from '../../ui/Drawer'
import { EmptyState } from '../../ui/EmptyState'
import { KpiCard } from '../../ui/KpiCard'
import { PageHeader, type PageSecondaryAction } from '../../ui/PageHeader'
import { Icon, StageTag } from '../../ui/visuals'

const dayFmt = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium' })

type CustomerRow = {
  customer: Customer
  orders: Order[]
  owedCents: number
}

type ReceivableRow = {
  order: Order
  daysOld: number
}

const sortOptions = [
  { value: 'name-asc', label: 'Nombre A–Z' },
  { value: 'owed-desc', label: 'Mayor saldo' },
  { value: 'orders-desc', label: 'Más pedidos' },
] as const

const receivableSortOptions = [
  { value: 'days-desc', label: 'Mayor antigüedad' },
  { value: 'balance-desc', label: 'Mayor saldo' },
  { value: 'customer-asc', label: 'Cliente A–Z' },
] as const

function ageInDays(isoDate?: string): number {
  if (!isoDate) return 0
  const ms = Date.now() - new Date(isoDate).getTime()
  return Math.max(0, Math.floor(ms / 86_400_000))
}

export function Customers({ customers, orders, add, extraActions = [] }: {
  customers: Customer[]
  orders: Order[]
  add: (customer: Omit<Customer, 'id'>) => Customer | undefined | Promise<Customer | undefined>
  extraActions?: readonly PageSecondaryAction[]
}) {
  const [params, setParams] = useSearchParams()
  const vista = params.get('vista') === 'por-cobrar' ? 'receivables' : 'directory'
  const [query, setQuery] = useState('')
  const [onlyOwed, setOnlyOwed] = useState(false)
  const [sortBy, setSortBy] = useState<string>('name-asc')
  const [receivableQuery, setReceivableQuery] = useState('')
  const [agingFilter, setAgingFilter] = useState<'' | '0-15' | '16-30' | '31+'>('')
  const [receivableSort, setReceivableSort] = useState<string>('days-desc')
  const [detailId, setDetailId] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const customerRows = useMemo<CustomerRow[]>(() => {
    const byCustomer = new Map<string, Order[]>()
    for (const order of orders) {
      if (!order.customerId) continue
      const list = byCustomer.get(order.customerId) ?? []
      list.push(order)
      byCustomer.set(order.customerId, list)
    }
    return customers.map((customer) => {
      const list = byCustomer.get(customer.id) ?? []
      const owedCents = list.reduce((sum, order) => sum + Math.round(order.balance * 100), 0)
      return { customer, orders: list, owedCents }
    })
  }, [customers, orders])

  const visibleCustomers = useMemo(() => {
    const digits = query.replace(/\D/g, '')
    const phoneSearch = Boolean(digits && /^[\d\s()-]+$/.test(query))
    const filtered = customerRows.filter(({ customer, owedCents }) =>
      (matchesSearch(customer.name, query) || (phoneSearch && customer.phone.includes(digits)))
      && (!onlyOwed || owedCents > 0))
    return filtered.slice().sort((a, b) => {
      if (sortBy === 'owed-desc') return b.owedCents - a.owedCents
      if (sortBy === 'orders-desc') return b.orders.length - a.orders.length
      return a.customer.name.localeCompare(b.customer.name, 'es-MX')
    })
  }, [customerRows, query, onlyOwed, sortBy])

  const receivables = useMemo<ReceivableRow[]>(() => {
    return orders
      .filter((order) => order.balance > 0)
      .map((order) => ({ order, daysOld: ageInDays(order.sale?.approvedAt ?? order.updatedAt) }))
  }, [orders])

  const visibleReceivables = useMemo(() => {
    const filtered = receivables.filter(({ order, daysOld }) => {
      if (!matchesSearch(`${order.id} ${order.customer} ${order.garment}`, receivableQuery)) return false
      if (agingFilter === '0-15') return daysOld <= 15
      if (agingFilter === '16-30') return daysOld >= 16 && daysOld <= 30
      if (agingFilter === '31+') return daysOld >= 31
      return true
    })
    return filtered.slice().sort((a, b) => {
      if (receivableSort === 'balance-desc') return b.order.balance - a.order.balance
      if (receivableSort === 'customer-asc') return a.order.customer.localeCompare(b.order.customer, 'es-MX')
      return b.daysOld - a.daysOld
    })
  }, [receivables, receivableQuery, agingFilter, receivableSort])

  const totalReceivableCents = receivables.reduce((sum, { order }) => sum + Math.round(order.balance * 100), 0)
  const overdue31Cents = receivables.filter(({ daysOld }) => daysOld >= 31)
    .reduce((sum, { order }) => sum + Math.round(order.balance * 100), 0)
  const debtorsCount = new Set(receivables.map(({ order }) => order.customerId || order.customer)).size

  const currentRow = detailId ? customerRows.find(({ customer }) => customer.id === detailId) : undefined

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    const data = new FormData(event.currentTarget)
    const name = String(data.get('name') ?? '').trim()
    const inputPhone = String(data.get('phone') ?? '').trim()
    const phone = inputPhone.replace(/\D/g, '')
    const usualSize = String(data.get('size') ?? '')
    if (!name || (inputPhone && (!/^[\d\s()-]+$/.test(inputPhone) || phone.length !== 10))) {
      setError('Escribe un nombre y, si agregas teléfono, usa 10 dígitos.')
      return
    }
    setSubmitting(true)
    setError('')
    try {
      const customer = await add({ name, phone, usualSize })
      if (!customer) {
        setError('Ya existe un cliente con ese teléfono.')
        return
      }
      setCreateOpen(false)
      setDetailId(customer.id)
      setQuery('')
    } catch {
      setError('No pudimos guardar el cliente. Intenta de nuevo.')
    } finally {
      setSubmitting(false)
    }
  }

  const directoryColumns: DataTableColumn<CustomerRow>[] = [
    {
      key: 'name',
      header: 'Cliente',
      mobileRole: 'primary',
      render: ({ customer }) => <div className="table-cell-stack">
        <strong>{customer.name}</strong>
        <span className="meta">{customer.phone || 'Sin teléfono'}</span>
      </div>,
    },
    {
      key: 'size',
      header: 'Talla habitual',
      width: '120px',
      hideOnTablet: true,
      mobileRole: 'meta',
      render: ({ customer }) => customer.usualSize || '—',
    },
    {
      key: 'orders',
      header: 'Pedidos',
      align: 'end',
      width: '100px',
      mobileRole: 'meta',
      render: ({ orders: list }) => list.length,
    },
    {
      key: 'owed',
      header: 'Saldo pendiente',
      align: 'end',
      width: '140px',
      mobileRole: 'value',
      render: ({ owedCents }) => owedCents > 0 ? money.format(owedCents / 100) : 'Al corriente',
    },
    {
      key: 'actions',
      header: 'Acciones',
      align: 'end',
      width: '160px',
      mobileRole: 'action',
      render: ({ customer }) => <div className="table-cell-actions">
        <button type="button" className="button button-secondary" onClick={() => setDetailId(customer.id)}>
          Ver ficha
        </button>
      </div>,
    },
  ]

  const receivableColumns: DataTableColumn<ReceivableRow>[] = [
    {
      key: 'customer',
      header: 'Cliente y pedido',
      mobileRole: 'primary',
      render: ({ order }) => <div className="table-cell-stack">
        <strong>{order.customer}</strong>
        <span className="meta">{order.id} · {order.garment}</span>
      </div>,
    },
    {
      key: 'date',
      header: 'Aprobado',
      width: '125px',
      hideOnTablet: true,
      mobileRole: 'meta',
      render: ({ order }) => order.sale ? dayFmt.format(new Date(order.sale.approvedAt)) : '—',
    },
    {
      key: 'aging',
      header: 'Antigüedad',
      width: '120px',
      mobileRole: 'status',
      render: ({ daysOld }) => <span className="stock-badge" data-level={daysOld >= 31 ? 'out' : daysOld >= 16 ? 'low' : 'ok'}>
        {daysOld} {daysOld === 1 ? 'día' : 'días'}
      </span>,
    },
    {
      key: 'stage',
      header: 'Etapa',
      width: '160px',
      hideOnTablet: true,
      render: ({ order }) => <StageTag stage={order.stage} />,
    },
    {
      key: 'balance',
      header: 'Saldo',
      align: 'end',
      width: '130px',
      mobileRole: 'value',
      render: ({ order }) => money.format(order.balance),
    },
    {
      key: 'action',
      header: 'Acción',
      align: 'end',
      width: '160px',
      mobileRole: 'action',
      render: ({ order }) => <Link className="button button-secondary" to={`/pedidos/${order.id}`}>
        Registrar abono
      </Link>,
    },
  ]

  return <>
    <PageHeader
      title={vista === 'receivables' ? 'Cuentas por cobrar' : 'Clientes'}
      subtitle={vista === 'receivables'
        ? 'Pedidos con saldo pendiente ordenados por antigüedad.'
        : 'Directorio de clientes, historial de pedidos y saldos.'}
      primaryAction={<button type="button" className="button" onClick={() => { setError(''); setCreateOpen(true) }}>
        <Icon name="plus" />Nuevo cliente
      </button>}
      secondaryActions={extraActions}
    />

    <div className="tab-bar" role="tablist" aria-label="Vistas de clientes">
      <button type="button" role="tab" className="tab-btn" aria-selected={vista === 'directory'}
        onClick={() => setParams({}, { replace: true })}>
        Directorio ({customers.length})
      </button>
      <button type="button" role="tab" className="tab-btn" aria-selected={vista === 'receivables'}
        onClick={() => setParams({ vista: 'por-cobrar' }, { replace: true })}>
        Cuentas por cobrar ({receivables.length})
      </button>
    </div>

    {vista === 'receivables' && <div className="kpi-grid" aria-label="Resumen de cuentas por cobrar">
      <KpiCard label="Saldo total por cobrar" value={money.format(totalReceivableCents / 100)} />
      <KpiCard label="Pedidos con saldo" value={receivables.length} />
      <KpiCard label="Clientes con saldo" value={debtorsCount} />
      <KpiCard label="Más de 30 días" value={money.format(overdue31Cents / 100)} />
    </div>}

    <section className="data-surface" aria-label={vista === 'receivables' ? 'Saldos pendientes' : 'Directorio de clientes'}>
      {vista === 'directory' ? <>
        <DataToolbar
          search={{
            id: 'customer-search',
            label: 'Buscar por nombre o teléfono',
            value: query,
            onChange: setQuery,
          }}
          filters={{
            activeCount: onlyOwed ? 1 : 0,
            content: <label className="check-field">
              <input type="checkbox" checked={onlyOwed} onChange={(event) => setOnlyOwed(event.target.checked)} />
              Solo clientes con saldo pendiente
            </label>,
            onClear: () => setOnlyOwed(false),
          }}
          sort={{
            options: sortOptions,
            value: sortBy,
            onChange: setSortBy,
          }}
          countText={`${visibleCustomers.length} ${visibleCustomers.length === 1 ? 'cliente' : 'clientes'}`}
        />
        <DataTable
          rows={visibleCustomers}
          getRowKey={({ customer }) => customer.id}
          columns={directoryColumns}
          caption="Directorio de clientes del taller"
          empty={customers.length
            ? <EmptyState
              message="No se encontraron clientes con esos filtros."
              action={{ label: 'Limpiar filtros', variant: 'secondary', onClick: () => { setQuery(''); setOnlyOwed(false) } }}
            />
            : <EmptyState
              message="Aún no hay clientes registrados."
              action={{ label: 'Nuevo cliente', icon: 'plus', onClick: () => { setError(''); setCreateOpen(true) } }}
            />}
        />
      </> : <>
        <DataToolbar
          search={{
            id: 'receivable-search',
            label: 'Buscar por cliente, folio o prenda',
            value: receivableQuery,
            onChange: setReceivableQuery,
          }}
          filters={{
            activeCount: agingFilter ? 1 : 0,
            content: <div className="field">
              <label htmlFor="aging-filter">Antigüedad</label>
              <select id="aging-filter" value={agingFilter} onChange={(event) => setAgingFilter(event.target.value as typeof agingFilter)}>
                <option value="">Cualquier antigüedad</option>
                <option value="0-15">0 a 15 días</option>
                <option value="16-30">16 a 30 días</option>
                <option value="31+">31 días o más</option>
              </select>
            </div>,
            onClear: () => setAgingFilter(''),
          }}
          sort={{
            options: receivableSortOptions,
            value: receivableSort,
            onChange: setReceivableSort,
          }}
          countText={`${visibleReceivables.length} ${visibleReceivables.length === 1 ? 'cuenta' : 'cuentas'}`}
        />
        <DataTable
          rows={visibleReceivables}
          getRowKey={({ order }) => order.id}
          columns={receivableColumns}
          caption="Cuentas por cobrar del taller"
          empty={receivables.length
            ? <EmptyState
              message="No hay cuentas que coincidan con esos filtros."
              action={{ label: 'Limpiar filtros', variant: 'secondary', onClick: () => { setReceivableQuery(''); setAgingFilter('') } }}
            />
            : <EmptyState message="No hay pedidos con saldo pendiente." />}
        />
      </>}
    </section>

    <Drawer
      open={createOpen}
      title="Nuevo cliente"
      onClose={() => { if (!submitting) setCreateOpen(false) }}
      footer={<>
        <button type="button" className="button button-secondary" disabled={submitting} onClick={() => setCreateOpen(false)}>Cancelar</button>
        <button type="submit" form="new-customer-form" className="button" disabled={submitting}>{submitting ? 'Guardando…' : 'Guardar cliente'}</button>
      </>}
    >
      <form id="new-customer-form" className="workflow-card" onSubmit={save}>
        <div className="field"><label htmlFor="new-name">Nombre</label><input id="new-name" name="name" maxLength={100} required /></div>
        <div className="field"><label htmlFor="new-phone">Teléfono (opcional, 10 dígitos)</label><input id="new-phone" name="phone" type="tel" maxLength={20} /></div>
        <div className="field"><label htmlFor="new-size">Talla habitual (opcional)</label>
          <select id="new-size" name="size"><option value="">Sin talla</option>{sizes.map((size) => <option key={size}>{size}</option>)}</select>
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
      </form>
    </Drawer>

    <Drawer
      open={Boolean(currentRow)}
      title={currentRow?.customer.name ?? 'Cliente'}
      subtitle={currentRow?.customer.phone || 'Sin teléfono'}
      onClose={() => setDetailId(null)}
      footer={currentRow && <Link className="button" to={`/pedidos/configurador?cliente=${encodeURIComponent(currentRow.customer.id)}`}>
        <Icon name="plus" />Configurar pedido
      </Link>}
    >
      {currentRow && <>
        <dl className="client-facts">
          <div><dt>Teléfono</dt><dd>{currentRow.customer.phone || 'Sin registrar'}</dd></div>
          <div><dt>Talla habitual</dt><dd>{currentRow.customer.usualSize || 'Sin registrar'}</dd></div>
          <div><dt>Pedidos</dt><dd>{currentRow.orders.length}</dd></div>
          {currentRow.owedCents > 0 && <div data-pending><dt>Saldo pendiente</dt><dd>{money.format(currentRow.owedCents / 100)}</dd></div>}
        </dl>
        <h3>Historial de pedidos</h3>
        {currentRow.orders.length > 0
          ? <ul className="record-list">
            {currentRow.orders.map((order) => <li key={order.id} className="payment-entry">
              <div className="table-cell-stack">
                <Link className="table-link" to={`/pedidos/${order.id}`}>{order.id}</Link>
                <span className="meta">{order.garment}</span>
              </div>
              <div className="table-cell-actions">
                <StageTag stage={order.stage} />
                <span className="meta">{order.balance > 0 ? `Saldo ${money.format(order.balance)}` : 'Pagado'}</span>
              </div>
            </li>)}
          </ul>
          : <p className="hint">Este cliente aún no tiene pedidos.</p>}
      </>}
    </Drawer>
  </>
}
