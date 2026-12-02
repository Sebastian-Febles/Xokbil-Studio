import { useEffect, useMemo, useState, type FormEvent } from 'react'
import type { WorkshopRole } from '../../auth/WorkshopAccess'
import {
  parseFinishedMovement, parseNewFinishedGarment,
  type FinishedGarment, type FinishedMovement, type FinishedMovementKind,
  type ParsedFinishedGarment, type ParsedFinishedMovement,
} from '../../domain/finishedGarments'
import type { InventoryCatalog } from '../../domain/inventory'
import { collars, garments, sizes, sleeves, type Customer } from '../../domain/orders'
import { matchesSearch, money } from '../../lib/format'
import { DataTable, type DataTableColumn } from '../../ui/DataTable'
import { DataToolbar } from '../../ui/DataToolbar'
import { Drawer } from '../../ui/Drawer'
import { EmptyState } from '../../ui/EmptyState'
import { Garment } from '../../ui/Garment'
import { fabricTone } from '../../ui/garmentShape'
import { DEFAULT_STOCK_THRESHOLDS, StockBadge } from '../../ui/StockBadge'

const dateTime = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' })

function MovementHistory({ itemId, stock, load }: {
  itemId: string; stock: number; load: (itemId: string) => Promise<FinishedMovement[]>
}) {
  const [entries, setEntries] = useState<FinishedMovement[]>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let active = true
    setFailed(false)
    load(itemId).then((rows) => { if (active) setEntries(rows) }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [itemId, stock, load])

  return <div className="adjustment-history">
    <h4>Historial de movimientos</h4>
    {failed ? <p className="hint">No pudimos cargar el historial de movimientos.</p>
      : !entries ? <p className="hint">Cargando movimientos…</p>
      : !entries.length ? <p className="hint">Aún no hay movimientos registrados para esta prenda.</p>
      : <ol className="adjustment-list">
        {entries.map((entry) => <li key={entry.id}>
          <span className="adjustment-change">
            {entry.kind}: {entry.stockBefore} → {entry.stockAfter} ({entry.quantityDelta > 0 ? `+${entry.quantityDelta}` : entry.quantityDelta})
          </span>
          {(entry.unitPriceCents !== undefined || entry.customerName || entry.note) && <span className="adjustment-reason">
            {[
              entry.unitPriceCents !== undefined ? money.format(entry.unitPriceCents / 100) : '',
              entry.customerName ?? '',
              entry.note ?? '',
            ].filter(Boolean).join(' · ')}
          </span>}
          <span className="meta">{dateTime.format(new Date(entry.createdAt))}</span>
        </li>)}
      </ol>}
  </div>
}

export type MoveResult = { stock: number } | { message: string; conflict?: boolean }

const sortOptions = [
  { value: 'code-asc', label: 'Código A–Z' },
  { value: 'stock-asc', label: 'Menor existencia' },
  { value: 'stock-desc', label: 'Mayor existencia' },
  { value: 'price-desc', label: 'Mayor precio' },
] as const

export function FinishedGarmentsPanel({
  items, catalog, customers, role, onCreate, onMove, loadMovements,
  createOpen = false, onCreateOpenChange, lowStockThreshold = DEFAULT_STOCK_THRESHOLDS.garments,
  onSellGarment,
}: {
  items: FinishedGarment[]
  catalog: InventoryCatalog
  customers: Customer[]
  role: WorkshopRole
  onCreate?: (input: ParsedFinishedGarment) => Promise<{ id: string } | { message: string }>
  onMove: (item: FinishedGarment, movement: ParsedFinishedMovement) => Promise<MoveResult>
  loadMovements: (itemId: string) => Promise<FinishedMovement[]>
  createOpen?: boolean
  onCreateOpenChange?: (open: boolean) => void
  lowStockThreshold?: number
  /** En fase 4 (paso 4) redirige Vender al punto de venta con la prenda preseleccionada. */
  onSellGarment?: (item: FinishedGarment) => void
}) {
  const [codeQuery, setCodeQuery] = useState('')
  const [garmentFilter, setGarmentFilter] = useState('')
  const [sizeFilter, setSizeFilter] = useState('')
  const [fabricFilter, setFabricFilter] = useState('')
  const [designFilter, setDesignFilter] = useState('')
  const [sortBy, setSortBy] = useState<string>('code-asc')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [detailItemId, setDetailItemId] = useState<string | null>(null)
  const [activeKind, setActiveKind] = useState<FinishedMovementKind | null>(null)
  const [notice, setNotice] = useState('')
  const [problem, setProblem] = useState('')
  const [saving, setSaving] = useState(false)

  const detailItem = detailItemId ? items.find((item) => item.id === detailItemId) : undefined

  const visible = useMemo(() => {
    const filtered = items.filter((item) =>
      matchesSearch(`${item.code} ${item.garment} ${item.fabricName} ${item.embroideryNote}`, codeQuery)
      && (!garmentFilter || item.garment === garmentFilter)
      && (!sizeFilter || item.size === sizeFilter)
      && (!fabricFilter || item.fabricId === fabricFilter)
      && (!designFilter || (designFilter === 'none' ? !item.designId : item.designId === designFilter)))
    return filtered.slice().sort((a, b) => {
      if (sortBy === 'stock-asc') return a.stock - b.stock
      if (sortBy === 'stock-desc') return b.stock - a.stock
      if (sortBy === 'price-desc') return b.unitPriceCents - a.unitPriceCents
      return a.code.localeCompare(b.code, 'es-MX')
    })
  }, [items, codeQuery, garmentFilter, sizeFilter, fabricFilter, designFilter, sortBy])

  const filterCount = [garmentFilter, sizeFilter, fabricFilter, designFilter].filter(Boolean).length

  const roleActions: readonly { kind: FinishedMovementKind; label: string }[] = role === 'admin'
    ? [
      { kind: 'Venta', label: 'Vender' },
      { kind: 'Devolución', label: 'Devolución' },
      { kind: 'Producción terminada', label: 'Producción' },
      { kind: 'Ajuste', label: 'Ajuste' },
    ]
    : role === 'counter'
      ? [{ kind: 'Venta', label: 'Vender' }, { kind: 'Devolución', label: 'Devolución' }]
      : [{ kind: 'Producción terminada', label: 'Producción terminada' }]

  async function submitNew(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!onCreate || saving) return
    const form = new FormData(event.currentTarget)
    const parsed = parseNewFinishedGarment({
      code: String(form.get('code') ?? ''),
      garment: String(form.get('garment') ?? ''),
      size: String(form.get('size') ?? ''),
      fabricId: String(form.get('fabricId') ?? ''),
      collar: String(form.get('collar') ?? ''),
      sleeve: String(form.get('sleeve') ?? ''),
      designId: String(form.get('designId') ?? ''),
      embroideryNote: String(form.get('embroideryNote') ?? ''),
      unitPrice: String(form.get('unitPrice') ?? ''),
    }, catalog.fabrics.map(({ id }) => id), catalog.embroideries.map(({ id }) => id))
    if ('field' in parsed) {
      setProblem(parsed.message)
      return
    }
    setSaving(true)
    setProblem('')
    setNotice('')
    try {
      const result = await onCreate(parsed)
      if ('message' in result) {
        setProblem(result.message)
        return
      }
      onCreateOpenChange?.(false)
      setNotice(`Prenda ${parsed.code} dada de alta con existencia 0.`)
    } catch {
      setProblem('No pudimos dar de alta la prenda terminada.')
    } finally {
      setSaving(false)
    }
  }

  async function submitMove(item: FinishedGarment, kind: FinishedMovementKind, event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const form = new FormData(event.currentTarget)
    const parsed = parseFinishedMovement(kind, {
      quantity: String(form.get('quantity') ?? ''),
      unitPrice: kind === 'Venta' ? String(form.get('unitPrice') ?? '') : undefined,
      customerId: String(form.get('customerId') ?? ''),
      note: String(form.get('note') ?? ''),
    }, item.stock)
    if ('field' in parsed) {
      setProblem(parsed.message)
      return
    }
    setSaving(true)
    setProblem('')
    setNotice('')
    try {
      const result = await onMove(item, parsed)
      if ('message' in result) {
        setProblem(result.message)
        return
      }
      setActiveKind(null)
      setNotice(`${kind} registrada en ${item.code}. Existencia actual: ${result.stock}.`)
    } catch {
      setProblem('No pudimos registrar el movimiento. Intenta de nuevo.')
    } finally {
      setSaving(false)
    }
  }

  function openDetail(item: FinishedGarment, initialKind: FinishedMovementKind | null = null) {
    if (initialKind === 'Venta' && onSellGarment) {
      onSellGarment(item)
      return
    }
    setProblem('')
    setDetailItemId(item.id)
    setActiveKind(initialKind)
  }

  const columns: DataTableColumn<FinishedGarment>[] = [
    {
      key: 'thumb',
      header: 'Vista',
      width: '56px',
      mobileRole: 'thumb',
      render: (item) => <span className="table-thumb" aria-hidden="true">
        <Garment back={false} garment={item.garment} collar={item.collar} sleeve={item.sleeve}
          pockets={item.garment === 'Guayabera tradicional' ? 'Cuatro bolsas' : 'Dos bolsas'}
          frontPleats={item.garment === 'Guayabera tradicional' ? 6 : 0} backPleats={0}
          pleatWidth={0.3} pleatGap={0.3}
          fabric={item.fabricName} fabricColor={item.fabricColorHex}
          design={item.designName} placement={item.designName ? 'left' : undefined}
          animated={false} />
      </span>,
    },
    {
      key: 'code',
      header: 'Código y prenda',
      mobileRole: 'primary',
      render: (item) => <div className="table-cell-stack">
        <strong>{item.code}</strong>
        <span className="meta">{item.garment}{item.designName ? ` · ${item.designName}` : ''}</span>
      </div>,
    },
    {
      key: 'size',
      header: 'Talla',
      width: '80px',
      hideOnTablet: true,
      mobileRole: 'meta',
      render: (item) => item.size,
    },
    {
      key: 'fabric',
      header: 'Tela',
      hideOnTablet: true,
      mobileRole: 'meta',
      render: (item) => {
        const swatch = fabricTone(item.fabricName, item.fabricColorHex).fill
        return <span>
          <span className="material-swatch" style={{ background: swatch }} aria-hidden="true" /> {item.fabricName}
        </span>
      },
    },
    {
      key: 'stock',
      header: 'Existencia',
      width: '155px',
      mobileRole: 'status',
      render: (item) => <StockBadge quantity={item.stock} threshold={lowStockThreshold} unit={item.stock === 1 ? 'pza' : 'pzas'} />,
    },
    {
      key: 'price',
      header: 'Precio',
      align: 'end',
      width: '120px',
      mobileRole: 'value',
      render: (item) => money.format(item.unitPriceCents / 100),
    },
    {
      key: 'actions',
      header: 'Acciones',
      align: 'end',
      width: '185px',
      mobileRole: 'action',
      render: (item) => <div className="table-cell-actions">
        {(role === 'admin' || role === 'counter') && <button type="button" className="button button-secondary"
          disabled={item.stock === 0}
          onClick={() => openDetail(item, 'Venta')}>
          Vender
        </button>}
        <button type="button" className="button button-secondary" onClick={() => openDetail(item, null)}>
          Detalle
        </button>
      </div>,
    },
  ]

  return <>
    {notice && <p className="meta" role="status" style={{ marginBottom: 12 }}>{notice}</p>}
    <section className="data-surface" aria-label="Catálogo de prendas terminadas">
      <DataToolbar
        search={{
          id: 'fg-search',
          label: 'Buscar por código, prenda, tela o bordado',
          value: codeQuery,
          onChange: setCodeQuery,
        }}
        filters={{
          activeCount: filterCount,
          content: <>
            <div className="field">
              <label htmlFor="fg-garment">Prenda</label>
              <select id="fg-garment" value={garmentFilter} onChange={(event) => setGarmentFilter(event.target.value)}>
                <option value="">Todas</option>
                {garments.map((option) => <option key={option}>{option}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="fg-size">Talla</label>
              <select id="fg-size" value={sizeFilter} onChange={(event) => setSizeFilter(event.target.value)}>
                <option value="">Todas</option>
                {sizes.map((option) => <option key={option}>{option}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="fg-fabric">Tela</label>
              <select id="fg-fabric" value={fabricFilter} onChange={(event) => setFabricFilter(event.target.value)}>
                <option value="">Todas</option>
                {catalog.fabrics.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="fg-design">Bordado</label>
              <select id="fg-design" value={designFilter} onChange={(event) => setDesignFilter(event.target.value)}>
                <option value="">Todos</option>
                <option value="none">Sin bordado</option>
                {catalog.embroideries.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
              </select>
            </div>
          </>,
          onClear: () => {
            setGarmentFilter('')
            setSizeFilter('')
            setFabricFilter('')
            setDesignFilter('')
          },
        }}
        sort={{ options: sortOptions, value: sortBy, onChange: setSortBy }}
        countText={`${visible.length} ${visible.length === 1 ? 'prenda' : 'prendas'}${selectedIds.size ? ` · ${selectedIds.size} sel.` : ''}`}
      />
      <DataTable
        rows={visible}
        getRowKey={(item) => item.id}
        columns={columns}
        caption="Prendas terminadas en existencia"
        selectable={{
          selectedKeys: selectedIds,
          onChange: setSelectedIds,
          getRowLabel: (item) => `${item.code} ${item.garment}`,
        }}
        empty={items.length
          ? <EmptyState
            message="No hay prendas que coincidan con los filtros."
            action={{
              label: 'Limpiar filtros',
              variant: 'secondary',
              onClick: () => { setCodeQuery(''); setGarmentFilter(''); setSizeFilter(''); setFabricFilter(''); setDesignFilter('') },
            }}
          />
          : <EmptyState
            message="Aún no hay prendas registradas."
            action={role === 'admin' && onCreate
              ? { label: 'Nueva prenda', icon: 'plus', onClick: () => { setProblem(''); onCreateOpenChange?.(true) } }
              : undefined}
          />}
      />
    </section>

    <Drawer
      open={Boolean(createOpen && role === 'admin' && onCreate)}
      title="Nueva prenda terminada"
      subtitle="Se crea con existencia inicial de 0 piezas."
      onClose={() => { if (!saving) { setProblem(''); onCreateOpenChange?.(false) } }}
      footer={<>
        <button type="button" className="button button-secondary" disabled={saving} onClick={() => onCreateOpenChange?.(false)}>Cancelar</button>
        <button type="submit" form="fg-new-form" className="button" disabled={saving}>{saving ? 'Guardando…' : 'Guardar prenda'}</button>
      </>}
    >
      <form id="fg-new-form" className="workflow-card" onSubmit={submitNew} noValidate>
        <div className="field">
          <label htmlFor="fg-new-code">Código</label>
          <input id="fg-new-code" name="code" maxLength={40} required autoComplete="off" />
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="fg-new-garment">Prenda</label>
            <select id="fg-new-garment" name="garment" defaultValue={garments[0]}>
              {garments.map((option) => <option key={option}>{option}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="fg-new-size">Talla</label>
            <select id="fg-new-size" name="size" defaultValue="40">
              {sizes.map((option) => <option key={option}>{option}</option>)}
            </select>
          </div>
        </div>
        <div className="field">
          <label htmlFor="fg-new-fabric">Tela</label>
          <select id="fg-new-fabric" name="fabricId" defaultValue={catalog.fabrics[0]?.id ?? ''}>
            {catalog.fabrics.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select>
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="fg-new-collar">Cuello</label>
            <select id="fg-new-collar" name="collar" defaultValue={collars[0]}>
              {collars.map((option) => <option key={option}>{option}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="fg-new-sleeve">Manga</label>
            <select id="fg-new-sleeve" name="sleeve" defaultValue={sleeves[0]}>
              {sleeves.map((option) => <option key={option}>{option}</option>)}
            </select>
          </div>
        </div>
        <div className="field">
          <label htmlFor="fg-new-design">Bordado (opcional)</label>
          <select id="fg-new-design" name="designId" defaultValue="">
            <option value="">Sin bordado</option>
            {catalog.embroideries.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="fg-new-price">Precio de venta (MXN)</label>
          <input id="fg-new-price" name="unitPrice" inputMode="decimal" required />
        </div>
        <div className="field">
          <label htmlFor="fg-new-note">Nota de bordado (opcional)</label>
          <input id="fg-new-note" name="embroideryNote" maxLength={120} />
        </div>
        {problem && <p className="field-error" role="alert">{problem}</p>}
      </form>
    </Drawer>

    <Drawer
      open={Boolean(detailItem)}
      title={detailItem ? `${detailItem.code} · ${detailItem.garment}` : 'Prenda'}
      subtitle={detailItem ? `Talla ${detailItem.size} · ${money.format(detailItem.unitPriceCents / 100)}` : undefined}
      onClose={() => { if (!saving) { setDetailItemId(null); setActiveKind(null); setProblem('') } }}
      footer={activeKind && detailItem ? <>
        <button type="button" className="button button-secondary" disabled={saving} onClick={() => { setActiveKind(null); setProblem('') }}>Volver</button>
        <button type="submit" form="fg-move-form" className="button" disabled={saving}>{saving ? 'Guardando…' : 'Confirmar movimiento'}</button>
      </> : undefined}
    >
      {detailItem && <>
        <div className="quote-garment-preview">
          <Garment back={false} garment={detailItem.garment} collar={detailItem.collar} sleeve={detailItem.sleeve}
            pockets={detailItem.garment === 'Guayabera tradicional' ? 'Cuatro bolsas' : 'Dos bolsas'}
            frontPleats={detailItem.garment === 'Guayabera tradicional' ? 6 : 0} backPleats={0}
            pleatWidth={0.3} pleatGap={0.3}
            fabric={detailItem.fabricName} fabricColor={detailItem.fabricColorHex}
            design={detailItem.designName} placement={detailItem.designName ? 'left' : undefined}
            animated={false} />
        </div>
        <dl className="client-facts">
          <div><dt>Existencia</dt><dd><StockBadge quantity={detailItem.stock} threshold={lowStockThreshold} unit={detailItem.stock === 1 ? 'pza' : 'pzas'} /></dd></div>
          <div><dt>Tela</dt><dd><span className="material-swatch" style={{ background: fabricTone(detailItem.fabricName, detailItem.fabricColorHex).fill }} aria-hidden="true" /> {detailItem.fabricName}</dd></div>
          <div><dt>Detalles</dt><dd>{detailItem.collar} · Manga {detailItem.sleeve.toLowerCase()}</dd></div>
          <div><dt>Bordado</dt><dd>{detailItem.designName ? `${detailItem.designName}${detailItem.embroideryNote ? ` · ${detailItem.embroideryNote}` : ''}` : (detailItem.embroideryNote || 'Sin bordado')}</dd></div>
        </dl>

        <div className="preview-actions" role="group" aria-label="Registrar movimiento">
          {roleActions.map(({ kind, label }) => <button key={kind} type="button"
            className="button button-secondary"
            disabled={saving || (kind === 'Venta' && detailItem.stock === 0)}
            aria-pressed={activeKind === kind}
            onClick={() => {
              if (kind === 'Venta' && onSellGarment) {
                setDetailItemId(null)
                onSellGarment(detailItem)
                return
              }
              setProblem('')
              setActiveKind(activeKind === kind ? null : kind)
            }}>
            {label}
          </button>)}
        </div>

        {activeKind && <form id="fg-move-form" className="workflow-card inset" onSubmit={(event) => void submitMove(detailItem, activeKind, event)} noValidate>
          <h3>{activeKind}</h3>
          <div className="field">
            <label htmlFor={`fg-qty-${detailItem.id}`}>{activeKind === 'Ajuste' ? 'Cambio neto (+ o -)' : 'Cantidad'}</label>
            <input id={`fg-qty-${detailItem.id}`} name="quantity" type="number"
              min={activeKind === 'Ajuste' ? undefined : 1}
              max={activeKind === 'Venta' ? detailItem.stock : undefined}
              defaultValue="1" required />
          </div>
          {activeKind === 'Venta' && <div className="field">
            <label htmlFor={`fg-price-${detailItem.id}`}>Precio unitario (MXN)</label>
            <input id={`fg-price-${detailItem.id}`} name="unitPrice" inputMode="decimal"
              defaultValue={(detailItem.unitPriceCents / 100).toFixed(2)} required />
          </div>}
          {(activeKind === 'Venta' || activeKind === 'Devolución') && customers.length > 0 && <div className="field">
            <label htmlFor={`fg-customer-${detailItem.id}`}>Cliente (opcional)</label>
            <select id={`fg-customer-${detailItem.id}`} name="customerId" defaultValue="">
              <option value="">Sin cliente registrado</option>
              {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
            </select>
          </div>}
          <div className="field">
            <label htmlFor={`fg-note-${detailItem.id}`}>{activeKind === 'Ajuste' ? 'Motivo del ajuste' : 'Nota (opcional)'}</label>
            <input id={`fg-note-${detailItem.id}`} name="note" maxLength={200} required={activeKind === 'Ajuste'} />
          </div>
          {problem && <p className="field-error" role="alert">{problem}</p>}
        </form>}

        <MovementHistory itemId={detailItem.id} stock={detailItem.stock} load={loadMovements} />
      </>}
    </Drawer>
  </>
}
