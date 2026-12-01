import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { WorkshopRole } from '../../auth/WorkshopAccess'
import type { DstDesign } from '../../domain/dst'
import { imageAccept, type EmbroideryFileKind } from '../../domain/embroideryFiles'
import type { FinishedGarment, FinishedMovement, ParsedFinishedGarment, ParsedFinishedMovement } from '../../domain/finishedGarments'
import type { Customer } from '../../domain/orders'
import type { PriceList } from '../../domain/quotes'
import { DstPreview, dstFacts } from '../../ui/DstPreview'
import {
  adjustmentNoteLimit, adjustmentReasons, inventoryLimits, inventoryStock, matchesInventoryStock, parseAdjustment,
  parseInventoryFields, type AdjustmentReason, type InventoryAdjustment, type InventoryCatalog, type InventoryFields, type InventoryIssue, type InventoryItem, type InventoryKind, type InventoryStockFilter,
} from '../../domain/inventory'
import { matchesSearch } from '../../lib/format'
import { fabricTone, threadTone } from '../../ui/garmentShape'
import { Icon, type IconName } from '../../ui/visuals'
import { FinishedGarmentsPanel, type MoveResult } from './FinishedGarmentsPanel'
import { PriceListPanel } from './PriceListPanel'

const categories = [
  { key: 'fabrics', label: 'Telas', newLabel: 'Nueva tela', icon: 'layers' },
  { key: 'threads', label: 'Hilos', newLabel: 'Nuevo hilo', icon: 'sew' },
  { key: 'embroideries', label: 'Bordados', newLabel: 'Nuevo bordado', icon: 'stitch' },
] as const satisfies ReadonlyArray<{ key: InventoryKind; label: string; newLabel: string; icon: IconName }>

const meters = new Intl.NumberFormat('es-MX', { style: 'unit', unit: 'meter', maximumFractionDigits: 3 })
const stockLabels: Partial<Record<InventoryKind, string>> = {
  fabrics: 'Existencia contada en metros', threads: 'Carretes contados',
}

/** Resultado de guardar: el registro guardado o un mensaje. `current` trae el dato vigente si otra cuenta lo cambió. */
export type InventoryResult = { item: InventoryItem } | { message: string; current?: InventoryItem }
/** Corrección: nombre, existencia y, si la existencia cambia, motivo y detalle para el registro. */
export type InventoryUpdate = Omit<InventoryFields, 'code'> & { reason?: AdjustmentReason; note?: string }
export type InventoryEditor = {
  add: (kind: InventoryKind, fields: InventoryFields) => InventoryResult | Promise<InventoryResult>
  update: (kind: InventoryKind, expected: InventoryItem, fields: InventoryUpdate) =>
    InventoryResult | Promise<InventoryResult>
  /** Últimas correcciones de existencia de una tela o un hilo. */
  history?: (item: InventoryItem) => Promise<InventoryAdjustment[]>
  /** Cambia el color hexadecimal de una tela o un hilo. */
  setColor?: (kind: 'fabrics' | 'threads', item: InventoryItem, colorHex: string | null) =>
    InventoryResult | Promise<InventoryResult>
}

const dateTime = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' })

function stockText(kind: InventoryKind, value: number) {
  return kind === 'fabrics' ? meters.format(value) : `${value} ${value === 1 ? 'carrete' : 'carretes'}`
}

/** Historial de correcciones de un registro, del más reciente al más antiguo. */
function AdjustmentHistory({ kind, item, load }: {
  kind: InventoryKind; item: InventoryItem; load: (item: InventoryItem) => Promise<InventoryAdjustment[]>
}) {
  const [entries, setEntries] = useState<InventoryAdjustment[]>()
  const [failed, setFailed] = useState(false)
  const stock = inventoryStock(kind, item)

  useEffect(() => {
    let active = true
    setFailed(false)
    load(item).then((rows) => { if (active) setEntries(rows) }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [load, item.id, stock]) // Se vuelve a consultar cuando cambia la existencia guardada.

  return <section className="adjustment-history" aria-labelledby={`history-${item.id}`}>
    <h4 id={`history-${item.id}`}>Últimas correcciones</h4>
    {failed ? <p className="hint">No pudimos cargar el registro de correcciones.</p>
      : !entries ? <p className="hint">Cargando registro…</p>
      : !entries.length ? <p className="hint">Aún no hay correcciones registradas. El registro empezó el 30 de noviembre de 2026.</p>
      : <ol className="adjustment-list">
        {entries.map((entry) => <li key={entry.id}>
          <span className="adjustment-change">{entry.previous === undefined
            ? `Alta con ${stockText(kind, entry.next)}`
            : `${stockText(kind, entry.previous)} → ${stockText(kind, entry.next)}`}</span>
          <span className="adjustment-reason">{entry.reason}{entry.note && ` · ${entry.note}`}</span>
          <span className="hint">{dateTime.format(new Date(entry.at))}{entry.author && ` · ${entry.author}`}</span>
        </li>)}
      </ol>}
  </section>
}
/** Archivos de bordado: URL firmadas de las imágenes por ruta, descarga del .DST y, para Administración, carga. */
export type EmbroideryFiles = {
  images: Record<string, string>
  download: (item: InventoryItem) => Promise<void>
  /** Descarga y decodifica el DST guardado en una ruta. */
  loadDst: (path: string) => Promise<DstDesign>
  upload?: (item: InventoryItem, kind: EmbroideryFileKind, file: File) => Promise<{ item: InventoryItem } | { message: string }>
}
type Editing = { mode: 'new' } | { mode: 'edit'; item: InventoryItem }
type Problem = InventoryIssue | { field: 'form'; message: string }

function stockTag(kind: InventoryKind, item: InventoryItem) {
  const stock = inventoryStock(kind, item)
  if (stock === undefined) return null
  const text = kind === 'fabrics' ? meters.format(stock) : `${stock} ${stock === 1 ? 'carrete' : 'carretes'}`
  return <span className={stock === 0 ? 'tag tag-empty' : 'tag'}>{stock === 0 ? `Sin existencia · ${text}` : text}</span>
}

function focusLater(id: string) {
  requestAnimationFrame(() => document.getElementById(id)?.focus())
}

const fileLabels: Record<EmbroideryFileKind, string> = { reference: 'la imagen de referencia', dst: 'el archivo DST' }

type InventoryTab = InventoryKind | 'finished' | 'prices'

export function Inventory({
  catalog, editor, files, role = editor ? 'admin' : 'production',
  finishedGarments = [], customers = [], onCreateFinished, onMoveFinished, loadFinishedMovements,
  priceList = null, onSavePriceList,
}: {
  catalog: InventoryCatalog
  editor?: InventoryEditor
  files?: EmbroideryFiles
  role?: WorkshopRole
  finishedGarments?: FinishedGarment[]
  customers?: Customer[]
  onCreateFinished?: (input: ParsedFinishedGarment) => Promise<{ id: string } | { message: string }>
  onMoveFinished?: (item: FinishedGarment, movement: ParsedFinishedMovement) => Promise<MoveResult>
  loadFinishedMovements?: (itemId: string) => Promise<FinishedMovement[]>
  priceList?: PriceList | null
  onSavePriceList?: (list: PriceList) => Promise<void>
}) {
  const [params, setParams] = useSearchParams()
  const initialTab = (): InventoryTab => {
    const requested = params.get('tab')
    if (requested === 'prendas') return 'finished'
    if (requested === 'precios' && onSavePriceList) return 'prices'
    if (role === 'counter') return 'finished'
    return 'fabrics'
  }
  const [tab, setTab] = useState<InventoryTab>(initialTab)
  const category = categories.find(({ key }) => key === tab) ?? categories[0]
  const [query, setQuery] = useState('')
  const [stockFilter, setStockFilter] = useState<InventoryStockFilter>('all')
  const [editing, setEditing] = useState<Editing>()
  const [problem, setProblem] = useState<Problem>()
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const [filesOpen, setFilesOpen] = useState<string>()
  const [fileProblem, setFileProblem] = useState('')
  const kind = category.key
  const items = catalog[kind]
  const visible = items.filter((item) =>
    matchesInventoryStock(kind, item, stockFilter) && (matchesSearch(item.name, query) || matchesSearch(item.code, query)))
  // Si otra cuenta cambió el registro, el formulario se vuelve a abrir con los datos vigentes.
  const editingItem = editing?.mode === 'edit' ? items.find(({ id }) => id === editing.item.id) ?? editing.item : undefined

  useEffect(() => {
    const requested = params.get('tab')
    if (requested === 'prendas') setTab('finished')
    else if (requested === 'precios' && onSavePriceList) setTab('prices')
  }, [params, onSavePriceList])

  function chooseTab(next: InventoryTab) {
    setTab(next)
    setQuery('')
    setStockFilter('all')
    setEditing(undefined)
    setProblem(undefined)
    setNotice('')
    setFilesOpen(undefined)
    setFileProblem('')
    if (next === 'finished') setParams({ tab: 'prendas' }, { replace: true })
    else if (next === 'prices') setParams({ tab: 'precios' }, { replace: true })
    else setParams({}, { replace: true })
  }

  function close(focusId: string) {
    setEditing(undefined)
    setProblem(undefined)
    focusLater(focusId)
  }

  function open(next: Editing) {
    setFilesOpen(undefined)
    setEditing(next)
    setProblem(undefined)
    setNotice('')
    focusLater(next.mode === 'new' ? 'inventory-code' : 'inventory-name')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor || !editing || saving) return
    const data = new FormData(event.currentTarget)
    const fields = parseInventoryFields(kind, {
      code: editing.mode === 'new' ? String(data.get('code') ?? '') : undefined,
      name: String(data.get('name') ?? ''), stock: String(data.get('stock') ?? ''),
    })
    if ('field' in fields) {
      setProblem(fields)
      focusLater(`inventory-${fields.field}`)
      return
    }
    const current = editingItem ?? (editing.mode === 'edit' ? editing.item : undefined)
    const adjustment = current && kind !== 'embroideries'
      ? parseAdjustment({ reason: String(data.get('reason') ?? ''), note: String(data.get('note') ?? '') },
        fields.stock !== inventoryStock(kind, current))
      : {}
    if ('field' in adjustment) {
      setProblem(adjustment)
      focusLater(`inventory-${adjustment.field}`)
      return
    }
    setSaving(true)
    setProblem(undefined)
    try {
      const result = editing.mode === 'new'
        ? await editor.add(kind, fields)
        : await editor.update(kind, editingItem ?? editing.item, { name: fields.name, stock: fields.stock, ...adjustment })
      if ('message' in result) {
        setProblem({ field: 'form', message: result.message })
        if (result.current) setEditing({ mode: 'edit', item: result.current })
        return
      }
      setNotice(`Se guardó ${result.item.name}.`)
      if (!matchesSearch(result.item.name, query) && !matchesSearch(result.item.code, query)) setQuery('')
      if (!matchesInventoryStock(kind, result.item, stockFilter)) setStockFilter('all')
      close(`inventory-edit-${result.item.id}`)
    } catch {
      setProblem({ field: 'form', message: 'No pudimos guardar el registro. Revisa la conexión e intenta de nuevo.' })
    } finally {
      setSaving(false)
    }
  }

  function toggleFiles(item: InventoryItem) {
    setFileProblem('')
    setNotice('')
    if (filesOpen === item.id) {
      setFilesOpen(undefined)
      focusLater(`inventory-files-${item.id}`)
      return
    }
    setEditing(undefined)
    setFilesOpen(item.id)
    focusLater(`design-reference-${item.id}`)
  }

  async function chooseFile(item: InventoryItem, kind: EmbroideryFileKind, event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file || !files?.upload || saving) return
    setSaving(true)
    setFileProblem('')
    setNotice('')
    try {
      const result = await files.upload(item, kind, file)
      if ('message' in result) setFileProblem(result.message)
      else setNotice(`Se cargó ${fileLabels[kind]} de ${result.item.name}.`)
    } catch {
      setFileProblem('No pudimos cargar el archivo. Revisa la conexión e intenta de nuevo.')
    } finally {
      input.value = ''
      setSaving(false)
    }
  }

  async function download(item: InventoryItem) {
    if (!files) return
    setFileProblem('')
    try {
      await files.download(item)
    } catch {
      setNotice('')
      setFileProblem('No pudimos descargar el archivo DST. Intenta de nuevo.')
    }
  }

  const imageOf = (item: InventoryItem) => item.referencePath ? files?.images[item.referencePath] : undefined
  const colorOf = (item: InventoryItem) =>
    kind === 'fabrics' ? fabricTone(item.name, item.colorHex).fill
      : kind === 'threads' ? threadTone(item.name, item.colorHex).fill : undefined

  async function pickColor(item: InventoryItem, colorHex: string) {
    if (!editor?.setColor || kind === 'embroideries' || saving) return
    setSaving(true)
    setProblem(undefined)
    setNotice('')
    try {
      const result = await editor.setColor(kind, item, colorHex)
      if ('message' in result) setProblem({ field: 'form', message: result.message })
      else setNotice(`Color de ${result.item.name} guardado (${result.item.colorHex}).`)
    } catch {
      setProblem({ field: 'form', message: 'No pudimos guardar el color. Revisa tu conexión e intenta de nuevo.' })
    } finally {
      setSaving(false)
    }
  }

  const filesPanel = (item: InventoryItem) => {
    const image = imageOf(item)
    return <div className="workflow-card inset design-files" role="group" aria-labelledby={`design-files-title-${item.id}`}>
      <h3 id={`design-files-title-${item.id}`}>Archivos de {item.name}</h3>
      <div className="design-files-grid">
        <figure className="design-preview">
          {image ? <img src={image} alt={`Referencia del bordado ${item.name}`} loading="lazy" decoding="async" /> : <span>Sin imagen de referencia</span>}
        </figure>
        <div className="design-files-fields">
          <div className="field"><label htmlFor={`design-reference-${item.id}`}>Imagen de referencia</label>
            <input id={`design-reference-${item.id}`} type="file" accept={imageAccept} disabled={saving}
              onChange={(event) => chooseFile(item, 'reference', event)} />
            <span className="hint">PNG, JPG o WebP de hasta 5 MB.{item.referencePath && ' Elige otra para reemplazarla.'}</span>
          </div>
          <div className="field"><label htmlFor={`design-dst-${item.id}`}>Archivo de bordado (.DST)</label>
            <input id={`design-dst-${item.id}`} type="file" accept=".dst,.DST" disabled={saving}
              onChange={(event) => chooseFile(item, 'dst', event)} />
            <span className="hint">{item.dstPath ? 'Ya hay un archivo cargado. Elige otro para reemplazarlo.' : 'Formato Tajima, hasta 5 MB.'}</span>
          </div>
          {item.dstPath && <button type="button" className="button button-secondary design-download" disabled={saving}
            onClick={() => download(item)}><Icon name="download" />Descargar DST</button>}
        </div>
      </div>
      {item.dstPath && files && <section className="dst-panel" aria-labelledby={`dst-title-${item.id}`}>
        <h4 id={`dst-title-${item.id}`}>Dibujo del archivo DST</h4>
        {item.dstInfo && <p className="hint">{dstFacts(item.dstInfo)}. Cada color es un bloque: el hilo de cada uno se elige al hacer el pedido.</p>}
        <DstPreview path={item.dstPath} load={files.loadDst} label={`Dibujo del bordado ${item.name}`} />
      </section>}
      {saving && <p className="hint">Cargando archivo…</p>}
      {fileProblem && <p className="field-error" role="alert">{fileProblem}</p>}
      <div className="form-actions">
        <button type="button" className="button button-secondary" disabled={saving} onClick={() => toggleFiles(item)}>Cerrar</button>
      </div>
    </div>
  }

  const form = editor && editing && <form className="workflow-card inset" onSubmit={submit} noValidate
    aria-labelledby="inventory-form-title" key={editingItem ? `${editingItem.id}:${editingItem.name}:${inventoryStock(kind, editingItem)}` : 'new'}>
    <h3 id="inventory-form-title">{editingItem ? `Corregir ${editingItem.name}` : category.newLabel}</h3>
    <div className="form-grid">
      {editingItem
        ? <div className="field"><span className="field-label">Clave</span><span>{editingItem.code}</span></div>
        : <div className="field"><label htmlFor="inventory-code">Clave</label>
          <input id="inventory-code" name="code" maxLength={inventoryLimits.code} required autoComplete="off"
            aria-invalid={problem?.field === 'code' || undefined} aria-describedby="inventory-code-hint" />
          <span className="hint" id="inventory-code-hint">Código del proveedor o del taller. No se puede cambiar después.</span>
        </div>}
      <div className="field"><label htmlFor="inventory-name">Nombre</label>
        <input id="inventory-name" name="name" maxLength={inventoryLimits.name} required defaultValue={editingItem?.name}
          aria-invalid={problem?.field === 'name' || undefined} />
      </div>
      {stockLabels[kind] && <div className="field"><label htmlFor="inventory-stock">{stockLabels[kind]}</label>
        <input id="inventory-stock" name="stock" inputMode={kind === 'fabrics' ? 'decimal' : 'numeric'} required
          defaultValue={editingItem ? String(inventoryStock(kind, editingItem) ?? 0) : '0'}
          aria-invalid={problem?.field === 'stock' || undefined} />
      </div>}
      {editingItem && stockLabels[kind] && <>
        <div className="field"><label htmlFor="inventory-reason">Motivo si cambia la existencia</label>
          <select id="inventory-reason" name="reason" defaultValue="" aria-invalid={problem?.field === 'reason' || undefined}>
            <option value="">Elige un motivo</option>
            {adjustmentReasons.map((reason) => <option key={reason} value={reason}>{reason}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="inventory-note">Detalle (opcional)</label>
          <input id="inventory-note" name="note" maxLength={adjustmentNoteLimit} autoComplete="off"
            aria-invalid={problem?.field === 'note' || undefined} aria-describedby="inventory-note-hint" />
          <span className="hint" id="inventory-note-hint">Obligatorio si el motivo es «Otro».</span>
        </div>
      </>}
    </div>
    {problem && <p className="field-error" role="alert">{problem.message}</p>}
    <div className="form-actions">
      <button className="button button-secondary" type="button" disabled={saving}
        onClick={() => close(editingItem ? `inventory-edit-${editingItem.id}` : 'inventory-new')}>Cancelar</button>
      <button className="button" type="submit" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button>
    </div>
    {editingItem && stockLabels[kind] && editor.history && <AdjustmentHistory kind={kind} item={editingItem} load={editor.history} />}
  </form>

  return <>
    <header className="page-heading"><h1 tabIndex={-1}>Inventario y catálogos</h1><p>{editor
      ? 'Da de alta materiales y diseños, y corrige existencias con el conteo del taller.'
      : 'Consulta los materiales y diseños del taller.'}</p></header>
    <section className="card workflow-card inventory" aria-labelledby="catalog-title">
      <div className="section-heading"><h2 id="catalog-title">Catálogo de materiales y diseños</h2>
        {editor && tab !== 'finished' && tab !== 'prices' && <button id="inventory-new" type="button" className="button button-secondary" disabled={saving}
          aria-expanded={editing?.mode === 'new'} onClick={() => editing?.mode === 'new' ? close('inventory-new') : open({ mode: 'new' })}>
          <Icon name="plus" />{category.newLabel}
        </button>}
      </div>
      <div className="preview-actions" role="group" aria-label="Categoría del catálogo">
        {categories.map((item) => <button key={item.key} type="button" className="button button-secondary" disabled={saving}
          aria-pressed={tab === item.key} onClick={() => chooseTab(item.key)}>
          <Icon name={item.icon} />{item.label}
        </button>)}
        {onMoveFinished && loadFinishedMovements && <button type="button" className="button button-secondary" disabled={saving}
          aria-pressed={tab === 'finished'} onClick={() => chooseTab('finished')}>
          <Icon name="box" />Prendas terminadas
        </button>}
        {onSavePriceList && <button type="button" className="button button-secondary" disabled={saving}
          aria-pressed={tab === 'prices'} onClick={() => chooseTab('prices')}>
          <Icon name="wallet" />Precios
        </button>}
      </div>
      {tab === 'finished' && onMoveFinished && loadFinishedMovements ? <FinishedGarmentsPanel
        items={finishedGarments}
        catalog={catalog}
        customers={customers}
        role={role}
        onCreate={onCreateFinished}
        onMove={onMoveFinished}
        loadMovements={loadFinishedMovements}
      /> : tab === 'prices' && onSavePriceList ? <PriceListPanel priceList={priceList} onSave={onSavePriceList} /> : <>
      {editing?.mode === 'new' && form}
      <div className="list-toolbar">
        <div className="field inventory-search"><label htmlFor="catalog-search">Buscar por nombre o clave</label>
          <input id="catalog-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        {stockLabels[kind] && <div className="field inventory-search">
          <label htmlFor="inventory-stock-filter">Existencias</label>
          <select id="inventory-stock-filter" value={stockFilter} disabled={saving}
            onChange={(event) => setStockFilter(event.target.value as InventoryStockFilter)}>
            <option value="all">Todas</option>
            <option value="available">Con existencia</option>
            <option value="empty">Sin existencia</option>
          </select>
        </div>}
      </div>
      <p role="status" className="hint">{notice}</p>
      {!editing && problem?.field === 'form' && <p className="field-error" role="alert">{problem.message}</p>}
      {visible.length
        ? <ul className="record-list">
          {visible.map((item) => <li key={item.id}>
            <div className="inventory-row">
              {imageOf(item)
                ? <img className="design-thumb" src={imageOf(item)} alt="" loading="lazy" decoding="async" />
                : <span className="icon-tile"><Icon name={category.icon} /></span>}
              <span className="inventory-name">
                <strong>{item.name}</strong>
                <span className="inventory-code">
                  Clave {item.code}
                  {kind !== 'embroideries' && <> · <span className="material-swatch" style={{ background: colorOf(item) }} aria-hidden="true" /> {item.colorHex ?? 'Color automático'}</>}
                </span>
              </span>
              {kind !== 'embroideries' && editor?.setColor && <label className="color-picker-field">
                <span className="sr-only">Color de {item.name}</span>
                <input type="color" value={colorOf(item) ?? '#ffffff'} disabled={saving}
                  aria-label={`Color de ${item.name}`}
                  onChange={(event) => void pickColor(item, event.target.value)} />
              </label>}
              {stockTag(kind, item)}
              {kind === 'embroideries' && files && <span className={item.dstPath ? 'tag' : 'tag tag-empty'}>
                {!item.dstPath ? 'Sin DST'
                  : item.dstInfo ? `DST · ${item.dstInfo.blocks} ${item.dstInfo.blocks === 1 ? 'color' : 'colores'}` : 'DST cargado'}</span>}
              {kind === 'embroideries' && files?.upload && <button id={`inventory-files-${item.id}`} type="button"
                className="button button-secondary inventory-edit" disabled={saving} aria-expanded={filesOpen === item.id}
                aria-label={`Archivos de ${item.name}`} onClick={() => toggleFiles(item)}>Archivos</button>}
              {kind === 'embroideries' && files && !files.upload && item.dstPath && <button type="button"
                className="button button-secondary inventory-edit" aria-label={`Descargar DST de ${item.name}`}
                onClick={() => download(item)}><Icon name="download" />DST</button>}
              {editor && <button id={`inventory-edit-${item.id}`} type="button" className="button button-secondary inventory-edit"
                disabled={saving} aria-expanded={editingItem?.id === item.id} aria-label={`Corregir ${item.name}`}
                onClick={() => editingItem?.id === item.id ? close(`inventory-edit-${item.id}`) : open({ mode: 'edit', item })}>
                Corregir
              </button>}
            </div>
            {editingItem?.id === item.id && form}
            {kind === 'embroideries' && filesOpen === item.id && filesPanel(item)}
          </li>)}
        </ul>
        : <p className="hint">{items.length ? 'No hay registros que coincidan con la búsqueda y los filtros.' : 'Todavía no hay registros en esta categoría.'}</p>}
      {!editor && <p className="hint">Solo Administración puede dar de alta materiales o corregir existencias.</p>}
      {!files?.upload && kind === 'embroideries' && fileProblem && <p className="field-error" role="alert">{fileProblem}</p>}
      </>}
    </section>
  </>
}
