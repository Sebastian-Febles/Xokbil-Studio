import { useCallback, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { businessError, useWorkshopData, type DataProps } from '../../../../apis/errors'
import { cancelWorkshopSale, loadCounterSales, paymentMethods, type CounterSaleRecord, type PaymentMethod } from '../../../../apis/sales'
import { loadWorkshopSettings } from '../../../../apis/settings'
import type { WorkshopRole } from '../../auth/WorkshopAccess'
import { downloadCsv } from '../../lib/csvDownload'
import { matchesSearch, money } from '../../lib/format'
import { DataTable, type DataTableColumn } from '../../ui/DataTable'
import { DataToolbar } from '../../ui/DataToolbar'
import { Drawer } from '../../ui/Drawer'
import { EmptyState } from '../../ui/EmptyState'
import { LoadingData } from '../../ui/LoadingData'
import { PageHeader } from '../../ui/PageHeader'
import { Icon } from '../../ui/visuals'
import { ReceiptTicket } from './ReceiptTicket'

const dateTimeFmt = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' })
const sortOptions = [
  { value: 'date-desc', label: 'Más recientes' },
  { value: 'date-asc', label: 'Más antiguas' },
  { value: 'total-desc', label: 'Mayor total' },
] as const

export function CounterSalesPage({ client, workshop, workshopName, role }: DataProps & {
  workshopName: string
  role: WorkshopRole
}) {
  const loader = useCallback(async (api: DataProps['client'], workshopId: string, signal: AbortSignal) => {
    const [sales, settings] = await Promise.all([
      loadCounterSales(api, workshopId, signal),
      loadWorkshopSettings(api, workshopId, signal),
    ])
    return { sales, settings }
  }, [])

  const { data, setData, failed, retry } = useWorkshopData(client, workshop, loader)
  const [query, setQuery] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [methodFilter, setMethodFilter] = useState<'' | PaymentMethod>('')
  const [statusFilter, setStatusFilter] = useState<'' | 'completed' | 'cancelled'>('')
  const [sortBy, setSortBy] = useState<string>('date-desc')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [cancelError, setCancelError] = useState('')

  const sales = data?.sales ?? []
  const selectedSale = selectedId ? sales.find((sale) => sale.id === selectedId) : undefined

  const visible = useMemo(() => {
    const filtered = sales.filter((sale) => {
      const itemsText = sale.lines.map((line) => `${line.itemCode} ${line.garment}`).join(' ')
      if (!matchesSearch(`${sale.folio} ${sale.customerName ?? ''} ${itemsText}`, query)) return false
      if (statusFilter && sale.status !== statusFilter) return false
      if (methodFilter && !sale.payments.some((pay) => pay.method === methodFilter)) return false
      const day = sale.createdAt.slice(0, 10)
      if (fromDate && day < fromDate) return false
      if (toDate && day > toDate) return false
      return true
    })
    return filtered.slice().sort((a, b) => {
      if (sortBy === 'total-desc') return b.totalCents - a.totalCents
      if (sortBy === 'date-asc') return a.createdAt.localeCompare(b.createdAt)
      return b.createdAt.localeCompare(a.createdAt)
    })
  }, [sales, query, statusFilter, methodFilter, fromDate, toDate, sortBy])

  async function submitCancel(event: FormEvent) {
    event.preventDefault()
    if (!selectedSale || cancelling) return
    if (!cancelReason.trim()) {
      setCancelError('Escribe el motivo de cancelación.')
      return
    }
    setCancelling(true)
    setCancelError('')
    try {
      await cancelWorkshopSale(client, workshop, selectedSale.folio, cancelReason)
      setData((current) => current && {
        ...current,
        sales: current.sales.map((item) => item.id === selectedSale.id
          ? { ...item, status: 'cancelled', cancelReason: cancelReason.trim(), cancelledAt: new Date().toISOString() }
          : item),
      })
      setCancelReason('')
    } catch (failure) {
      setCancelError(businessError(failure) ?? 'No pudimos cancelar la venta.')
    } finally {
      setCancelling(false)
    }
  }

  function exportSalesCsv() {
    downloadCsv('ventas-mostrador.csv', visible, [
      { header: 'Folio', value: (sale) => sale.folio },
      { header: 'Fecha', value: (sale) => sale.createdAt.slice(0, 10) },
      { header: 'Cliente', value: (sale) => sale.customerName ?? 'Público general' },
      { header: 'Prendas', value: (sale) => sale.lines.reduce((s, l) => s + l.quantity, 0) },
      { header: 'Métodos', value: (sale) => sale.payments.map((p) => p.method).join(' + ') || 'Sin cobro' },
      { header: 'Subtotal MXN', value: (sale) => (sale.subtotalCents / 100).toFixed(2) },
      { header: 'Descuento MXN', value: (sale) => (sale.discountCents / 100).toFixed(2) },
      { header: 'Total MXN', value: (sale) => (sale.totalCents / 100).toFixed(2) },
      { header: 'Estado', value: (sale) => sale.status === 'cancelled' ? 'Cancelada' : 'Completada' },
    ])
  }

  if (!data) return <LoadingData title="Ventas de mostrador" failed={failed} retry={retry} />

  const filterCount = [fromDate, toDate, methodFilter, statusFilter].filter(Boolean).length

  const columns: DataTableColumn<CounterSaleRecord>[] = [
    {
      key: 'folio',
      header: 'Folio',
      width: '135px',
      mobileRole: 'primary',
      render: (sale) => <div className="table-cell-stack">
        <strong>{sale.folio}</strong>
        <span className="meta">{sale.customerName ?? 'Público general'}</span>
      </div>,
    },
    {
      key: 'date',
      header: 'Fecha',
      width: '160px',
      mobileRole: 'meta',
      render: (sale) => dateTimeFmt.format(new Date(sale.createdAt)),
    },
    {
      key: 'items',
      header: 'Prendas',
      hideOnTablet: true,
      mobileRole: 'meta',
      render: (sale) => {
        const count = sale.lines.reduce((sum, l) => sum + l.quantity, 0)
        return `${count} ${count === 1 ? 'pieza' : 'piezas'}`
      },
    },
    {
      key: 'methods',
      header: 'Pago',
      width: '145px',
      hideOnTablet: true,
      mobileRole: 'meta',
      render: (sale) => sale.payments.map((pay) => pay.method).join(' + ') || 'Sin cobro',
    },
    {
      key: 'status',
      header: 'Estado',
      width: '125px',
      mobileRole: 'status',
      render: (sale) => <span className="tag" data-sale-status={sale.status}>
        {sale.status === 'cancelled' ? 'Cancelada' : 'Completada'}
      </span>,
    },
    {
      key: 'total',
      header: 'Total',
      align: 'end',
      width: '125px',
      mobileRole: 'value',
      render: (sale) => money.format(sale.totalCents / 100),
    },
    {
      key: 'actions',
      header: 'Ticket',
      align: 'end',
      width: '130px',
      mobileRole: 'action',
      render: (sale) => <button type="button" className="button button-secondary"
        onClick={() => { setCancelReason(''); setCancelError(''); setSelectedId(sale.id) }}>
        Ver ticket
      </button>,
    },
  ]

  return <>
    <PageHeader
      title="Ventas de mostrador"
      subtitle="Historial de ventas en tienda, tickets impresos y cancelaciones."
      primaryAction={<Link className="button" to="/venta"><Icon name="cart" />Nueva venta</Link>}
      secondaryActions={[{ label: 'Exportar CSV', icon: 'export', onClick: exportSalesCsv, disabled: visible.length === 0 }]}
    />

    <section className="data-surface" aria-label="Historial de ventas de mostrador">
      <DataToolbar
        search={{
          id: 'counter-sales-search',
          label: 'Buscar por folio, cliente o prenda',
          value: query,
          onChange: setQuery,
        }}
        filters={{
          activeCount: filterCount,
          content: <>
            <div className="field">
              <label htmlFor="sales-from">Desde</label>
              <input id="sales-from" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="sales-to">Hasta</label>
              <input id="sales-to" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="sales-method">Método de pago</label>
              <select id="sales-method" value={methodFilter} onChange={(event) => setMethodFilter(event.target.value as '' | PaymentMethod)}>
                <option value="">Todos</option>
                {paymentMethods.map((method) => <option key={method} value={method}>{method}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="sales-status">Estado</label>
              <select id="sales-status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}>
                <option value="">Todos</option>
                <option value="completed">Completadas</option>
                <option value="cancelled">Canceladas</option>
              </select>
            </div>
          </>,
          onClear: () => { setFromDate(''); setToDate(''); setMethodFilter(''); setStatusFilter('') },
        }}
        sort={{ options: sortOptions, value: sortBy, onChange: setSortBy }}
        countText={`${visible.length} ${visible.length === 1 ? 'venta' : 'ventas'}`}
      />
      <DataTable
        rows={visible}
        getRowKey={(sale) => sale.id}
        columns={columns}
        caption="Ventas de mostrador del taller"
        empty={sales.length
          ? <EmptyState
            message="No hay ventas que coincidan con esos filtros."
            action={{
              label: 'Limpiar filtros',
              variant: 'secondary',
              onClick: () => { setQuery(''); setFromDate(''); setToDate(''); setMethodFilter(''); setStatusFilter('') },
            }}
          />
          : <EmptyState
            message="Aún no hay ventas de mostrador registradas."
            action={{ label: 'Nueva venta', icon: 'cart', to: '/venta' }}
          />}
      />
    </section>

    <Drawer
      open={Boolean(selectedSale)}
      title={selectedSale ? `Ticket ${selectedSale.folio}` : 'Ticket'}
      subtitle={selectedSale ? dateTimeFmt.format(new Date(selectedSale.createdAt)) : undefined}
      onClose={() => { if (!cancelling) setSelectedId(null) }}
      footer={selectedSale && <button type="button" className="button no-print" onClick={() => window.print()}>
        <Icon name="print" />Imprimir ticket
      </button>}
    >
      {selectedSale && <>
        <ReceiptTicket sale={selectedSale} workshopName={workshopName} settings={data.settings} />

        {role === 'admin' && selectedSale.status === 'completed' && <form className="workflow-card inset no-print" onSubmit={(event) => void submitCancel(event)}>
          <h3>Cancelar venta</h3>
          <p className="meta">Al cancelar se devuelven las piezas al inventario de prendas terminadas.</p>
          <div className="field">
            <label htmlFor="cancel-sale-reason">Motivo de cancelación</label>
            <input id="cancel-sale-reason" value={cancelReason} maxLength={200} required disabled={cancelling}
              onChange={(event) => { setCancelReason(event.target.value); setCancelError('') }} />
          </div>
          {cancelError && <p className="field-error" role="alert">{cancelError}</p>}
          <button type="submit" className="button button-danger" disabled={cancelling}>
            {cancelling ? 'Cancelando…' : 'Confirmar cancelación'}
          </button>
        </form>}
      </>}
    </Drawer>
  </>
}
