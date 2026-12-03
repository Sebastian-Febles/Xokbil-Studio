import { useCallback, useMemo, useRef, useState, type FormEvent } from 'react'
import { businessError, useWorkshopData, type DataProps } from '../../../../apis/errors'
import { loadSuppliers, saveWorkshopSupplier, type SupplierRecord } from '../../../../apis/purchases'
import { matchesSearch } from '../../lib/format'
import { DataTable, type DataTableColumn } from '../../ui/DataTable'
import { DataToolbar } from '../../ui/DataToolbar'
import { Drawer } from '../../ui/Drawer'
import { EmptyState } from '../../ui/EmptyState'
import { LoadingData } from '../../ui/LoadingData'
import { PageHeader } from '../../ui/PageHeader'
import { Icon } from '../../ui/visuals'

type EditingSupplier = { mode: 'new' } | { mode: 'edit'; supplier: SupplierRecord }

const sortOptions = [
  { value: 'name-asc', label: 'Nombre A–Z' },
  { value: 'recent-desc', label: 'Más recientes' },
] as const

export function SuppliersPage({ client, workshop }: DataProps) {
  const loader = useCallback((api: DataProps['client'], workshopId: string, signal: AbortSignal) =>
    loadSuppliers(api, workshopId, signal), [])
  const { data, setData, failed, retry } = useWorkshopData(client, workshop, loader)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [sortBy, setSortBy] = useState<string>('name-asc')
  const [editing, setEditing] = useState<EditingSupplier | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const pending = useRef<{ id: string; fingerprint: string } | null>(null)

  const suppliers = data ?? []
  const visible = useMemo(() => {
    const filtered = suppliers.filter((supplier) =>
      matchesSearch(`${supplier.name} ${supplier.phone} ${supplier.email} ${supplier.notes}`, query)
      && (statusFilter === 'active' ? supplier.active : statusFilter === 'inactive' ? !supplier.active : true))
    return filtered.slice().sort((a, b) =>
      sortBy === 'recent-desc'
        ? b.createdAt.localeCompare(a.createdAt)
        : a.name.localeCompare(b.name, 'es-MX'))
  }, [suppliers, query, statusFilter, sortBy])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editing || saving) return
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') ?? '').trim()
    const phone = String(form.get('phone') ?? '').trim()
    const digits = phone.replace(/\D/g, '')
    const email = String(form.get('email') ?? '').trim()
    const notes = String(form.get('notes') ?? '').trim()
    const active = form.get('active') === 'on'
    if (!name) {
      setError('Escribe el nombre del proveedor.')
      return
    }
    if (phone && (!/^[\d\s()-]+$/.test(phone) || digits.length !== 10)) {
      setError('Si agregas teléfono, usa 10 dígitos.')
      return
    }
    const supplierId = editing.mode === 'edit' ? editing.supplier.id : null
    const fingerprint = JSON.stringify({ supplierId, name, digits, email, notes, active })
    if (pending.current?.fingerprint !== fingerprint) {
      pending.current = { id: crypto.randomUUID(), fingerprint }
    }
    setSaving(true)
    setError('')
    try {
      await saveWorkshopSupplier(client, {
        workshop,
        requestId: pending.current.id,
        supplierId,
        name,
        phone: digits,
        email,
        notes,
        active,
      })
      pending.current = null
      const refreshed = await loadSuppliers(client, workshop, AbortSignal.timeout(10000))
      setData(refreshed)
      setEditing(null)
      setNotice(`Proveedor «${name}» guardado.`)
    } catch (failure) {
      setError(businessError(failure) ?? 'No pudimos guardar el proveedor. Intenta de nuevo.')
    } finally {
      setSaving(false)
    }
  }

  if (!data) return <LoadingData title="Proveedores" failed={failed} retry={retry} />

  const columns: DataTableColumn<SupplierRecord>[] = [
    {
      key: 'name',
      header: 'Proveedor',
      mobileRole: 'primary',
      render: (supplier) => <div className="table-cell-stack">
        <strong>{supplier.name}</strong>
        {supplier.notes && <span className="meta">{supplier.notes}</span>}
      </div>,
    },
    {
      key: 'phone',
      header: 'Teléfono',
      width: '135px',
      mobileRole: 'meta',
      render: (supplier) => supplier.phone || '—',
    },
    {
      key: 'email',
      header: 'Correo',
      hideOnTablet: true,
      mobileRole: 'meta',
      render: (supplier) => supplier.email || '—',
    },
    {
      key: 'status',
      header: 'Estado',
      width: '115px',
      mobileRole: 'status',
      render: (supplier) => <span className="stock-badge" data-level={supplier.active ? 'ok' : 'out'}>
        {supplier.active ? 'Activo' : 'Inactivo'}
      </span>,
    },
    {
      key: 'actions',
      header: 'Acciones',
      align: 'end',
      width: '120px',
      mobileRole: 'action',
      render: (supplier) => <button type="button" className="button button-secondary"
        onClick={() => { setError(''); setEditing({ mode: 'edit', supplier }) }}>
        Editar
      </button>,
    },
  ]

  const currentSupplier = editing?.mode === 'edit' ? editing.supplier : undefined

  return <>
    <PageHeader
      title="Proveedores"
      subtitle="Directorio de proveedores de telas, hilos e insumos."
      primaryAction={<button type="button" className="button" onClick={() => { setError(''); setEditing({ mode: 'new' }) }}>
        <Icon name="plus" />Nuevo proveedor
      </button>}
    />

    {notice && <p className="meta" role="status" style={{ marginBottom: 12 }}>{notice}</p>}

    <section className="data-surface" aria-label="Listado de proveedores">
      <DataToolbar
        search={{
          id: 'supplier-search',
          label: 'Buscar por nombre, teléfono o correo',
          value: query,
          onChange: setQuery,
        }}
        filters={{
          activeCount: statusFilter !== 'all' ? 1 : 0,
          content: <div className="field">
            <label htmlFor="supplier-status-filter">Estado</label>
            <select id="supplier-status-filter" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}>
              <option value="all">Todos</option>
              <option value="active">Activos</option>
              <option value="inactive">Inactivos</option>
            </select>
          </div>,
          onClear: () => setStatusFilter('all'),
        }}
        sort={{ options: sortOptions, value: sortBy, onChange: setSortBy }}
        countText={`${visible.length} ${visible.length === 1 ? 'proveedor' : 'proveedores'}`}
      />
      <DataTable
        rows={visible}
        getRowKey={(supplier) => supplier.id}
        columns={columns}
        caption="Proveedores del taller"
        empty={suppliers.length
          ? <EmptyState
            message="No hay proveedores que coincidan con esos filtros."
            action={{ label: 'Limpiar filtros', variant: 'secondary', onClick: () => { setQuery(''); setStatusFilter('all') } }}
          />
          : <EmptyState
            message="Aún no hay proveedores registrados."
            action={{ label: 'Nuevo proveedor', icon: 'plus', onClick: () => { setError(''); setEditing({ mode: 'new' }) } }}
          />}
      />
    </section>

    <Drawer
      open={Boolean(editing)}
      title={currentSupplier ? `Editar ${currentSupplier.name}` : 'Nuevo proveedor'}
      onClose={() => { if (!saving) setEditing(null) }}
      footer={<>
        <button type="button" className="button button-secondary" disabled={saving} onClick={() => setEditing(null)}>Cancelar</button>
        <button type="submit" form="supplier-form" className="button" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button>
      </>}
    >
      {editing && <form id="supplier-form" className="workflow-card" onSubmit={(event) => void submit(event)} noValidate
        key={currentSupplier?.id ?? 'new'}>
        <div className="field">
          <label htmlFor="sup-name">Nombre</label>
          <input id="sup-name" name="name" maxLength={100} required defaultValue={currentSupplier?.name ?? ''} />
        </div>
        <div className="field">
          <label htmlFor="sup-phone">Teléfono (opcional, 10 dígitos)</label>
          <input id="sup-phone" name="phone" type="tel" maxLength={20} defaultValue={currentSupplier?.phone ?? ''} />
        </div>
        <div className="field">
          <label htmlFor="sup-email">Correo (opcional)</label>
          <input id="sup-email" name="email" type="email" maxLength={120} defaultValue={currentSupplier?.email ?? ''} />
        </div>
        <div className="field">
          <label htmlFor="sup-notes">Notas (opcional)</label>
          <textarea id="sup-notes" name="notes" rows={3} maxLength={300} defaultValue={currentSupplier?.notes ?? ''} />
        </div>
        <label className="check-field">
          <input type="checkbox" name="active" defaultChecked={currentSupplier ? currentSupplier.active : true} />
          Proveedor activo (disponible para nuevas compras)
        </label>
        {error && <p className="field-error" role="alert">{error}</p>}
      </form>}
    </Drawer>
  </>
}
