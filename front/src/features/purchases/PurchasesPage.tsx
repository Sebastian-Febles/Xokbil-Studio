import { useCallback, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { businessError, useWorkshopData, type DataProps } from '../../../../apis/errors'
import { loadInventory } from '../../../../apis/inventory'
import {
  loadPurchases, loadSuppliers, registerWorkshopPurchase,
  type PurchaseLineInput, type PurchaseRecord,
} from '../../../../apis/purchases'
import { parseCents } from '../../domain/orders'
import { downloadCsv } from '../../lib/csvDownload'
import { matchesSearch, money } from '../../lib/format'
import { DataTable, type DataTableColumn } from '../../ui/DataTable'
import { DataToolbar } from '../../ui/DataToolbar'
import { Drawer } from '../../ui/Drawer'
import { EmptyState } from '../../ui/EmptyState'
import { LoadingData } from '../../ui/LoadingData'
import { PageHeader } from '../../ui/PageHeader'
import { Icon } from '../../ui/visuals'

const dateTimeFmt = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' })
const metersFmt = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 3 })

type DraftLine = {
  id: string
  kind: 'fabrics' | 'threads'
  itemId: string
  quantity: string
  unitCost: string
}

const sortOptions = [
  { value: 'date-desc', label: 'Más recientes' },
  { value: 'date-asc', label: 'Más antiguas' },
  { value: 'total-desc', label: 'Mayor importe' },
] as const

export function PurchasesPage({ client, workshop }: DataProps) {
  const loader = useCallback(async (api: DataProps['client'], workshopId: string, signal: AbortSignal) => {
    const [purchases, suppliers, catalog] = await Promise.all([
      loadPurchases(api, workshopId, signal),
      loadSuppliers(api, workshopId, signal),
      loadInventory(api, workshopId, signal),
    ])
    return { purchases, suppliers, catalog }
  }, [])

  const { data, setData, failed, retry } = useWorkshopData(client, workshop, loader)
  const [query, setQuery] = useState('')
  const [supplierFilter, setSupplierFilter] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [sortBy, setSortBy] = useState<string>('date-desc')
  const [detailId, setDetailId] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [supplierId, setSupplierId] = useState('')
  const [note, setNote] = useState('')
  const [lines, setLines] = useState<DraftLine[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const pending = useRef<{ id: string; fingerprint: string } | null>(null)

  const purchases = data?.purchases ?? []
  const suppliers = data?.suppliers ?? []
  const activeSuppliers = suppliers.filter((s) => s.active)
  const catalog = data?.catalog

  const visible = useMemo(() => {
    const filtered = purchases.filter((purchase) => {
      const items = purchase.lines.map((l) => `${l.itemCode} ${l.itemName}`).join(' ')
      if (!matchesSearch(`${purchase.folio} ${purchase.supplierName} ${items} ${purchase.note ?? ''}`, query)) return false
      if (supplierFilter && purchase.supplierId !== supplierFilter) return false
      const day = purchase.createdAt.slice(0, 10)
      if (fromDate && day < fromDate) return false
      if (toDate && day > toDate) return false
      return true
    })
    return filtered.slice().sort((a, b) => {
      if (sortBy === 'total-desc') return b.totalCents - a.totalCents
      if (sortBy === 'date-asc') return a.createdAt.localeCompare(b.createdAt)
      return b.createdAt.localeCompare(a.createdAt)
    })
  }, [purchases, query, supplierFilter, fromDate, toDate, sortBy])

  const detailPurchase = detailId ? purchases.find((p) => p.id === detailId) : undefined

  function openNewPurchase() {
    setError('')
    setSupplierId(activeSuppliers[0]?.id ?? '')
    setNote('')
    const firstKind: 'fabrics' | 'threads' = catalog?.fabrics.length ? 'fabrics' : 'threads'
    const firstItemId = firstKind === 'fabrics' ? catalog?.fabrics[0]?.id ?? '' : catalog?.threads[0]?.id ?? ''
    setLines([{ id: crypto.randomUUID(), kind: firstKind, itemId: firstItemId, quantity: '1', unitCost: '' }])
    setCreateOpen(true)
  }

  function addDraftLine() {
    if (!catalog) return
    const kind: 'fabrics' | 'threads' = catalog.fabrics.length ? 'fabrics' : 'threads'
    const itemId = kind === 'fabrics' ? catalog.fabrics[0]?.id ?? '' : catalog.threads[0]?.id ?? ''
    setLines((current) => [...current, { id: crypto.randomUUID(), kind, itemId, quantity: '1', unitCost: '' }])
  }

  function updateDraftLine(id: string, patch: Partial<DraftLine>) {
    setError('')
    setLines((current) => current.map((line) => {
      if (line.id !== id) return line
      const next = { ...line, ...patch }
      if (patch.kind && catalog) {
        const list = patch.kind === 'fabrics' ? catalog.fabrics : catalog.threads
        next.itemId = list[0]?.id ?? ''
      }
      return next
    }))
  }

  function removeDraftLine(id: string) {
    setLines((current) => current.filter((line) => line.id !== id))
  }

  const estimatedTotalCents = useMemo(() => {
    let total = 0
    for (const line of lines) {
      const qty = Number(line.quantity)
      const cents = parseCents(line.unitCost) ?? 0
      if (Number.isFinite(qty) && qty > 0 && cents > 0) total += Math.round(qty * cents)
    }
    return total
  }, [lines])

  async function submitPurchase(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    setError('')
    if (!supplierId) {
      setError('Selecciona un proveedor activo.')
      return
    }
    if (!lines.length || lines.length > 50) {
      setError('Agrega entre 1 y 50 materiales a la compra.')
      return
    }
    const parsedLines: PurchaseLineInput[] = []
    const seen = new Set<string>()
    for (const line of lines) {
      if (!line.itemId) {
        setError('Selecciona el material en cada línea.')
        return
      }
      const key = `${line.kind}:${line.itemId}`
      if (seen.has(key)) {
        setError('Agrupa cada tela o hilo en una sola línea.')
        return
      }
      seen.add(key)
      const qty = Number(line.quantity.trim())
      if (!Number.isFinite(qty) || qty <= 0) {
        setError('Ingresa una cantidad positiva en cada línea.')
        return
      }
      if (line.kind === 'threads' && !Number.isInteger(qty)) {
        setError('Los hilos se compran en carretes enteros.')
        return
      }
      const unitCents = parseCents(line.unitCost)
      if (unitCents === undefined || unitCents < 0) {
        setError('Ingresa un costo unitario válido en MXN (hasta dos decimales).')
        return
      }
      parsedLines.push({
        kind: line.kind,
        itemId: line.itemId,
        quantity: line.kind === 'fabrics' ? Math.round(qty * 1000) / 1000 : qty,
        unitCents,
      })
    }

    const fingerprint = JSON.stringify({ supplierId, lines: parsedLines, note: note.trim() })
    if (pending.current?.fingerprint !== fingerprint) {
      pending.current = { id: crypto.randomUUID(), fingerprint }
    }
    setSaving(true)
    try {
      const folio = await registerWorkshopPurchase(client, {
        workshop,
        requestId: pending.current.id,
        supplierId,
        lines: parsedLines,
        note,
      })
      pending.current = null
      const refreshed = await loadPurchases(client, workshop, AbortSignal.timeout(10000))
      setData((current) => current && { ...current, purchases: refreshed })
      setCreateOpen(false)
      setNotice(`Compra ${folio} registrada. Existencias y costos actualizados.`)
    } catch (failure) {
      setError(businessError(failure) ?? 'No pudimos registrar la compra. Intenta de nuevo.')
    } finally {
      setSaving(false)
    }
  }

  function exportCsv() {
    downloadCsv('compras-taller.csv', visible, [
      { header: 'Folio', value: (p) => p.folio },
      { header: 'Fecha', value: (p) => p.createdAt.slice(0, 10) },
      { header: 'Proveedor', value: (p) => p.supplierName },
      { header: 'Materiales', value: (p) => p.lines.map((l) => `${l.itemName} (${l.quantity})`).join('; ') },
      { header: 'Total MXN', value: (p) => (p.totalCents / 100).toFixed(2) },
      { header: 'Nota', value: (p) => p.note ?? '' },
    ])
  }

  if (!data) return <LoadingData title="Compras" failed={failed} retry={retry} />

  const filterCount = [supplierFilter, fromDate, toDate].filter(Boolean).length

  const columns: DataTableColumn<PurchaseRecord>[] = [
    {
      key: 'folio',
      header: 'Folio',
      width: '130px',
      mobileRole: 'primary',
      render: (p) => <div className="table-cell-stack">
        <strong>{p.folio}</strong>
        <span className="meta">{p.supplierName}</span>
      </div>,
    },
    {
      key: 'date',
      header: 'Fecha',
      width: '160px',
      mobileRole: 'meta',
      render: (p) => dateTimeFmt.format(new Date(p.createdAt)),
    },
    {
      key: 'lines',
      header: 'Materiales',
      hideOnTablet: true,
      mobileRole: 'meta',
      render: (p) => `${p.lines.length} ${p.lines.length === 1 ? 'material' : 'materiales'}`,
    },
    {
      key: 'total',
      header: 'Total',
      align: 'end',
      width: '130px',
      mobileRole: 'value',
      render: (p) => money.format(p.totalCents / 100),
    },
    {
      key: 'actions',
      header: 'Detalle',
      align: 'end',
      width: '125px',
      mobileRole: 'action',
      render: (p) => <button type="button" className="button button-secondary" onClick={() => setDetailId(p.id)}>
        Ver compra
      </button>,
    },
  ]

  return <>
    <PageHeader
      title="Compras"
      subtitle="Entradas de telas e hilos por proveedor. Actualiza existencias y costo por metro."
      primaryAction={<button type="button" className="button" onClick={openNewPurchase}><Icon name="plus" />Nueva compra</button>}
      secondaryActions={[
        { label: 'Proveedores', icon: 'truck', to: '/proveedores' },
        { label: 'Exportar CSV', icon: 'export', onClick: exportCsv, disabled: visible.length === 0 },
      ]}
    />

    {notice && <p className="meta" role="status" style={{ marginBottom: 12 }}>{notice}</p>}

    <section className="data-surface" aria-label="Registro de compras">
      <DataToolbar
        search={{
          id: 'purchases-search',
          label: 'Buscar por folio, proveedor o material',
          value: query,
          onChange: setQuery,
        }}
        filters={{
          activeCount: filterCount,
          content: <>
            <div className="field">
              <label htmlFor="pur-supplier">Proveedor</label>
              <select id="pur-supplier" value={supplierFilter} onChange={(event) => setSupplierFilter(event.target.value)}>
                <option value="">Todos</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="pur-from">Desde</label>
              <input id="pur-from" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="pur-to">Hasta</label>
              <input id="pur-to" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} />
            </div>
          </>,
          onClear: () => { setSupplierFilter(''); setFromDate(''); setToDate('') },
        }}
        sort={{ options: sortOptions, value: sortBy, onChange: setSortBy }}
        countText={`${visible.length} ${visible.length === 1 ? 'compra' : 'compras'}`}
      />
      <DataTable
        rows={visible}
        getRowKey={(p) => p.id}
        columns={columns}
        caption="Compras de materiales del taller"
        empty={purchases.length
          ? <EmptyState
            message="No hay compras que coincidan con esos filtros."
            action={{ label: 'Limpiar filtros', variant: 'secondary', onClick: () => { setQuery(''); setSupplierFilter(''); setFromDate(''); setToDate('') } }}
          />
          : <EmptyState
            message="Aún no hay compras registradas."
            action={{ label: 'Nueva compra', icon: 'plus', onClick: openNewPurchase }}
          />}
      />
    </section>

    <Drawer
      open={createOpen}
      title="Nueva compra de materiales"
      subtitle="Suma existencias al inventario y registra el movimiento automáticamente."
      onClose={() => { if (!saving) setCreateOpen(false) }}
      footer={activeSuppliers.length > 0 && <>
        <button type="button" className="button button-secondary" disabled={saving} onClick={() => setCreateOpen(false)}>Cancelar</button>
        <button type="submit" form="purchase-form" className="button" disabled={saving}>
          {saving ? 'Guardando…' : `Registrar compra (${money.format(estimatedTotalCents / 100)})`}
        </button>
      </>}
    >
      {activeSuppliers.length === 0 ? <EmptyState
        message="Necesitas al menos un proveedor activo para registrar una compra."
        action={{ label: 'Ir a Proveedores', icon: 'truck', to: '/proveedores' }}
      /> : <form id="purchase-form" className="workflow-card" onSubmit={(event) => void submitPurchase(event)} noValidate>
        <div className="field">
          <label htmlFor="new-pur-supplier">Proveedor</label>
          <select id="new-pur-supplier" value={supplierId} disabled={saving} onChange={(event) => setSupplierId(event.target.value)}>
            {activeSuppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>

        <div className="section-heading">
          <h3>Materiales</h3>
          <button type="button" className="button button-secondary" disabled={saving || lines.length >= 50} onClick={addDraftLine}>
            <Icon name="plus" />Agregar línea
          </button>
        </div>

        {lines.map((line, index) => {
          const materialList = line.kind === 'fabrics' ? (catalog?.fabrics ?? []) : (catalog?.threads ?? [])
          return <div key={line.id} className="workflow-card inset">
            <div className="section-heading">
              <strong>Línea {index + 1}</strong>
              {lines.length > 1 && <button type="button" className="button button-secondary" disabled={saving}
                onClick={() => removeDraftLine(line.id)}>Quitar</button>}
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor={`pl-kind-${line.id}`}>Tipo</label>
                <select id={`pl-kind-${line.id}`} value={line.kind} disabled={saving}
                  onChange={(event) => updateDraftLine(line.id, { kind: event.target.value as 'fabrics' | 'threads' })}>
                  <option value="fabrics">Tela (metros)</option>
                  <option value="threads">Hilo (carretes)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor={`pl-item-${line.id}`}>Material</label>
                <select id={`pl-item-${line.id}`} value={line.itemId} disabled={saving}
                  onChange={(event) => updateDraftLine(line.id, { itemId: event.target.value })}>
                  {materialList.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.code})</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor={`pl-qty-${line.id}`}>{line.kind === 'fabrics' ? 'Metros' : 'Carretes'}</label>
                <input id={`pl-qty-${line.id}`} inputMode={line.kind === 'fabrics' ? 'decimal' : 'numeric'}
                  value={line.quantity} disabled={saving}
                  onChange={(event) => updateDraftLine(line.id, { quantity: event.target.value })} />
              </div>
              <div className="field">
                <label htmlFor={`pl-cost-${line.id}`}>Costo unitario (MXN)</label>
                <input id={`pl-cost-${line.id}`} inputMode="decimal" placeholder="0.00"
                  value={line.unitCost} disabled={saving}
                  onChange={(event) => updateDraftLine(line.id, { unitCost: event.target.value })} />
              </div>
            </div>
          </div>
        })}

        <div className="field">
          <label htmlFor="new-pur-note">Nota o factura (opcional)</label>
          <input id="new-pur-note" value={note} maxLength={200} disabled={saving} onChange={(event) => setNote(event.target.value)} />
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
      </form>}
    </Drawer>

    <Drawer
      open={Boolean(detailPurchase)}
      title={detailPurchase ? `Compra ${detailPurchase.folio}` : 'Compra'}
      subtitle={detailPurchase ? `${detailPurchase.supplierName} · ${dateTimeFmt.format(new Date(detailPurchase.createdAt))}` : undefined}
      onClose={() => setDetailId(null)}
    >
      {detailPurchase && <>
        <dl className="client-facts">
          <div><dt>Proveedor</dt><dd>{detailPurchase.supplierName}</dd></div>
          <div><dt>Total</dt><dd className="money">{money.format(detailPurchase.totalCents / 100)}</dd></div>
        </dl>
        {detailPurchase.note && <p className="hint">Nota: {detailPurchase.note}</p>}
        <h3>Detalle de materiales</h3>
        <div className="table-wrap">
          <table className="embroidery-table">
            <thead>
              <tr>
                <th scope="col">Material</th>
                <th scope="col" className="numeric-cell">Cantidad</th>
                <th scope="col" className="numeric-cell">Unitario</th>
                <th scope="col" className="numeric-cell">Importe</th>
              </tr>
            </thead>
            <tbody>
              {detailPurchase.lines.map((line) => <tr key={line.position}>
                <td>
                  <strong>{line.itemName}</strong>
                  <div className="meta">{line.kind === 'fabrics' ? 'Tela' : 'Hilo'} · {line.itemCode}</div>
                </td>
                <td className="numeric-cell">{metersFmt.format(line.quantity)} {line.kind === 'fabrics' ? 'm' : 'pzas'}</td>
                <td className="numeric-cell">{money.format(line.unitCostCents / 100)}</td>
                <td className="numeric-cell">{money.format(line.lineTotalCents / 100)}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
        <Link className="text-link" to="/inventario?tab=ajustes">Ver movimientos en Ajustes de stock</Link>
      </>}
    </Drawer>
  </>
}
