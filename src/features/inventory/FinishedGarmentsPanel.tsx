import { useEffect, useState, type FormEvent } from 'react'
import type { WorkshopRole } from '../../auth/WorkshopAccess'
import {
  finishedStockBadge, parseFinishedMovement, parseNewFinishedGarment,
  type FinishedGarment, type FinishedMovement, type FinishedMovementKind,
  type ParsedFinishedGarment, type ParsedFinishedMovement,
} from '../../domain/finishedGarments'
import type { InventoryCatalog } from '../../domain/inventory'
import { collars, garments, sizes, sleeves, type Customer } from '../../domain/orders'
import { matchesSearch, money } from '../../lib/format'
import { Garment } from '../../ui/Garment'
import { fabricTone } from '../../ui/garmentShape'
import { Icon } from '../../ui/visuals'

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
          <span className="hint">{dateTime.format(new Date(entry.createdAt))}</span>
        </li>)}
      </ol>}
  </div>
}

export type MoveResult = { stock: number } | { message: string; conflict?: boolean }

export function FinishedGarmentsPanel({
  items, catalog, customers, role, onCreate, onMove, loadMovements,
}: {
  items: FinishedGarment[]
  catalog: InventoryCatalog
  customers: Customer[]
  role: WorkshopRole
  onCreate?: (input: ParsedFinishedGarment) => Promise<{ id: string } | { message: string }>
  onMove: (item: FinishedGarment, movement: ParsedFinishedMovement) => Promise<MoveResult>
  loadMovements: (itemId: string) => Promise<FinishedMovement[]>
}) {
  const [codeQuery, setCodeQuery] = useState('')
  const [garmentFilter, setGarmentFilter] = useState('')
  const [sizeFilter, setSizeFilter] = useState('')
  const [fabricFilter, setFabricFilter] = useState('')
  const [designFilter, setDesignFilter] = useState('')
  const [creating, setCreating] = useState(false)
  const [activeAction, setActiveAction] = useState<{ itemId: string; kind: FinishedMovementKind }>()
  const [historyOpen, setHistoryOpen] = useState<Record<string, boolean>>({})
  const [notice, setNotice] = useState('')
  const [problem, setProblem] = useState('')
  const [saving, setSaving] = useState(false)

  const visible = items.filter((item) =>
    matchesSearch(`${item.code} ${item.embroideryNote}`, codeQuery)
    && (!garmentFilter || item.garment === garmentFilter)
    && (!sizeFilter || item.size === sizeFilter)
    && (!fabricFilter || item.fabricId === fabricFilter)
    && (!designFilter || (designFilter === 'none' ? !item.designId : item.designId === designFilter)))

  const roleActions: readonly { kind: FinishedMovementKind; label: string }[] = role === 'admin'
    ? [
      { kind: 'Venta', label: 'Vender' },
      { kind: 'Devolución', label: 'Devolución' },
      { kind: 'Producción terminada', label: 'Registrar producción' },
      { kind: 'Ajuste', label: 'Ajuste' },
    ]
    : role === 'counter'
      ? [{ kind: 'Venta', label: 'Vender' }, { kind: 'Devolución', label: 'Devolución' }]
      : [{ kind: 'Producción terminada', label: 'Registrar producción terminada' }]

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
      setCreating(false)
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
      setActiveAction(undefined)
      setNotice(`${kind} registrada en ${item.code}. Existencia actual: ${result.stock}.`)
    } catch {
      setProblem('No pudimos registrar el movimiento. Intenta de nuevo.')
    } finally {
      setSaving(false)
    }
  }

  return <div className="workflow-card">
    <div className="section-heading">
      <h3>Prendas terminadas ({visible.length})</h3>
      {role === 'admin' && onCreate && <button type="button" className="button button-secondary"
        aria-expanded={creating} disabled={saving}
        onClick={() => { setCreating((open) => !open); setActiveAction(undefined); setProblem('') }}>
        <Icon name="plus" />{creating ? 'Cerrar alta' : 'Nueva prenda'}
      </button>}
    </div>

    {creating && role === 'admin' && <form className="workflow-card inset" onSubmit={submitNew} noValidate>
      <h4>Nueva prenda terminada</h4>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="fg-new-code">Código</label>
          <input id="fg-new-code" name="code" maxLength={40} required autoComplete="off" />
        </div>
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
        <div className="field">
          <label htmlFor="fg-new-fabric">Tela</label>
          <select id="fg-new-fabric" name="fabricId" defaultValue={catalog.fabrics[0]?.id ?? ''}>
            {catalog.fabrics.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select>
        </div>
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
      </div>
      {problem && <p className="field-error" role="alert">{problem}</p>}
      <div className="form-actions">
        <button type="button" className="button button-secondary" disabled={saving} onClick={() => setCreating(false)}>Cancelar</button>
        <button type="submit" className="button" disabled={saving}>{saving ? 'Guardando…' : 'Guardar prenda'}</button>
      </div>
    </form>}

    <div className="finished-filters">
      <div className="field">
        <label htmlFor="fg-search">Buscar por código</label>
        <input id="fg-search" type="search" value={codeQuery} onChange={(event) => setCodeQuery(event.target.value)} />
      </div>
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
    </div>

    <p className="hint" role="status">{notice}</p>
    {!creating && !activeAction && problem && <p className="field-error" role="alert">{problem}</p>}

    {visible.length
      ? <div className="finished-grid">
        {visible.map((item) => {
          const badge = finishedStockBadge(item.stock)
          const swatch = fabricTone(item.fabricName, item.fabricColorHex).fill
          const isActionOpen = activeAction?.itemId === item.id
          return <article key={item.id} className="card workflow-card finished-card">
            <div className="finished-card-top">
              <div>
                <h4>{item.code}</h4>
                <p className="hint">{item.garment} · Talla {item.size}</p>
              </div>
              <div className="finished-card-tags">
                <span className={item.stock === 0 ? 'tag tag-empty' : 'tag'}>
                  {item.stock} {item.stock === 1 ? 'pieza' : 'piezas'}
                </span>
                {badge && <span className="tag tag-empty">{badge}</span>}
              </div>
            </div>

            <div className="finished-card-preview">
              <Garment back={false} garment={item.garment} collar={item.collar} sleeve={item.sleeve}
                pockets={item.garment === 'Guayabera tradicional' ? 'Cuatro bolsas' : 'Dos bolsas'}
                frontPleats={item.garment === 'Guayabera tradicional' ? 6 : 0} backPleats={0}
                pleatWidth={0.3} pleatGap={0.3}
                fabric={item.fabricName} fabricColor={item.fabricColorHex}
                design={item.designName} placement={item.designName ? 'left' : undefined}
                animated={false} />
            </div>

            <dl className="finished-meta">
              <div>
                <dt>Tela</dt>
                <dd><span className="material-swatch" style={{ background: swatch }} aria-hidden="true" /> {item.fabricName}</dd>
              </div>
              <div>
                <dt>Detalles</dt>
                <dd>{item.collar} · Manga {item.sleeve.toLowerCase()}</dd>
              </div>
              <div>
                <dt>Bordado</dt>
                <dd>{item.designName ? `${item.designName}${item.embroideryNote ? ` · ${item.embroideryNote}` : ''}` : (item.embroideryNote || 'Sin bordado')}</dd>
              </div>
              <div>
                <dt>Precio</dt>
                <dd className="numeric-cell">{money.format(item.unitPriceCents / 100)}</dd>
              </div>
            </dl>

            <div className="preview-actions">
              {roleActions.map(({ kind, label }) => <button key={kind} type="button"
                className="button button-secondary"
                disabled={saving || (kind === 'Venta' && item.stock === 0)}
                aria-expanded={isActionOpen && activeAction.kind === kind}
                onClick={() => {
                  setCreating(false)
                  setProblem('')
                  setNotice('')
                  setActiveAction(isActionOpen && activeAction.kind === kind ? undefined : { itemId: item.id, kind })
                }}>
                {label}
              </button>)}
            </div>

            {isActionOpen && <form className="workflow-card inset" onSubmit={(event) => void submitMove(item, activeAction.kind, event)} noValidate>
              <h4>{activeAction.kind} · {item.code}</h4>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor={`fg-qty-${item.id}`}>{activeAction.kind === 'Ajuste' ? 'Cambio neto (+ o -)' : 'Cantidad'}</label>
                  <input id={`fg-qty-${item.id}`} name="quantity" type="number"
                    min={activeAction.kind === 'Ajuste' ? undefined : 1}
                    max={activeAction.kind === 'Venta' ? item.stock : undefined}
                    defaultValue={activeAction.kind === 'Ajuste' ? '1' : '1'} required />
                </div>
                {activeAction.kind === 'Venta' && <div className="field">
                  <label htmlFor={`fg-price-${item.id}`}>Precio unitario (MXN)</label>
                  <input id={`fg-price-${item.id}`} name="unitPrice" inputMode="decimal"
                    defaultValue={(item.unitPriceCents / 100).toFixed(2)} required />
                </div>}
                {(activeAction.kind === 'Venta' || activeAction.kind === 'Devolución') && customers.length > 0 && <div className="field">
                  <label htmlFor={`fg-customer-${item.id}`}>Cliente (opcional)</label>
                  <select id={`fg-customer-${item.id}`} name="customerId" defaultValue="">
                    <option value="">Sin cliente registrado</option>
                    {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
                  </select>
                </div>}
                <div className="field">
                  <label htmlFor={`fg-note-${item.id}`}>
                    {activeAction.kind === 'Ajuste' ? 'Motivo del ajuste' : 'Nota (opcional)'}
                  </label>
                  <input id={`fg-note-${item.id}`} name="note" maxLength={200} required={activeAction.kind === 'Ajuste'} />
                </div>
              </div>
              {problem && <p className="field-error" role="alert">{problem}</p>}
              <div className="form-actions">
                <button type="button" className="button button-secondary" disabled={saving}
                  onClick={() => { setActiveAction(undefined); setProblem('') }}>Cancelar</button>
                <button type="submit" className="button" disabled={saving}>
                  {saving ? 'Guardando…' : 'Confirmar'}
                </button>
              </div>
            </form>}

            <details className="finished-history-toggle"
              onToggle={(event) => {
                const open = event.currentTarget.open
                setHistoryOpen((current) => ({ ...current, [item.id]: open }))
              }}>
              <summary>Historial de movimientos</summary>
              {historyOpen[item.id] && <MovementHistory itemId={item.id} stock={item.stock} load={loadMovements} />}
            </details>
          </article>
        })}
      </div>
      : <p className="hint">{items.length ? 'No hay prendas que coincidan con los filtros.' : 'Aún no hay prendas terminadas registradas.'}</p>}
  </div>
}
