import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { WorkshopRole } from '../../auth/WorkshopAccess'
import type { DstDesign } from '../../domain/dst'
import { imageAccept, type EmbroideryFileKind } from '../../domain/embroideryFiles'
import type { FinishedGarment, FinishedMovement, ParsedFinishedGarment, ParsedFinishedMovement } from '../../domain/finishedGarments'
import {
  adjustmentNoteLimit, adjustmentReasons, inventoryLimits, inventoryStock, matchesInventoryStock, parseAdjustment,
  parseInventoryFields, type AdjustmentReason, type InventoryAdjustment, type InventoryCatalog, type InventoryFields, type InventoryIssue, type InventoryItem, type InventoryKind, type InventoryStockFilter,
} from '../../domain/inventory'
import type { Customer } from '../../domain/orders'
import type { PriceList } from '../../domain/quotes'
import { matchesSearch } from '../../lib/format'
import { DataTable, type DataTableColumn } from '../../ui/DataTable'
import { DataToolbar } from '../../ui/DataToolbar'
import { Drawer } from '../../ui/Drawer'
import { DstPreview, dstFacts } from '../../ui/DstPreview'
import { EmptyState } from '../../ui/EmptyState'
import { fabricTone, threadTone } from '../../ui/garmentShape'
import { PageHeader, type PageSecondaryAction } from '../../ui/PageHeader'
import { DEFAULT_STOCK_THRESHOLDS, StockBadge } from '../../ui/StockBadge'
import { Icon, type IconName } from '../../ui/visuals'
import type { WorkshopAdjustmentEntry } from '../../../../apis/inventory'
import { FinishedGarmentsPanel, type MoveResult } from './FinishedGarmentsPanel'
import { PriceListPanel } from './PriceListPanel'
import { StockAdjustmentsPanel } from './StockAdjustmentsPanel'

const meters = new Intl.NumberFormat('es-MX', { style: 'unit', unit: 'meter', maximumFractionDigits: 3 })
const stitchesFmt = new Intl.NumberFormat('es-MX')
const stockLabels: Partial<Record<InventoryKind, string>> = {
  fabrics: 'Existencia contada en metros', threads: 'Carretes contados',
}
const newLabels: Record<InventoryKind, string> = {
  fabrics: 'Nueva tela', threads: 'Nuevo hilo', embroideries: 'Nuevo bordado',
}

export type InventoryResult = { item: InventoryItem } | { message: string; current?: InventoryItem }
export type InventoryUpdate = Omit<InventoryFields, 'code'> & { reason?: AdjustmentReason; note?: string }
export type InventoryEditor = {
  add: (kind: InventoryKind, fields: InventoryFields) => InventoryResult | Promise<InventoryResult>
  update: (kind: InventoryKind, expected: InventoryItem, fields: InventoryUpdate) => InventoryResult | Promise<InventoryResult>
  history?: (item: InventoryItem) => Promise<InventoryAdjustment[]>
  setColor?: (kind: 'fabrics' | 'threads', item: InventoryItem, colorHex: string | null) => InventoryResult | Promise<InventoryResult>
}
export type EmbroideryFiles = {
  images: Record<string, string>
  download: (item: InventoryItem) => Promise<void>
  loadDst: (path: string) => Promise<DstDesign>
  upload?: (item: InventoryItem, kind: EmbroideryFileKind, file: File) => Promise<{ item: InventoryItem } | { message: string }>
}

const dateTime = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' })
const fileLabels: Record<EmbroideryFileKind, string> = { reference: 'la imagen de referencia', dst: 'el archivo DST' }

function stockText(kind: InventoryKind, value: number) {
  return kind === 'fabrics' ? meters.format(value) : `${value} ${value === 1 ? 'carrete' : 'carretes'}`
}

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
  }, [load, item.id, stock])

  return <section className="adjustment-history" aria-labelledby={`history-${item.id}`}>
    <h4 id={`history-${item.id}`}>Últimas correcciones</h4>
    {failed ? <p className="hint">No pudimos cargar el registro de correcciones.</p>
      : !entries ? <p className="hint">Cargando registro…</p>
      : !entries.length ? <p className="hint">Aún no hay correcciones registradas.</p>
      : <ol className="adjustment-list">
        {entries.map((entry) => <li key={entry.id}>
          <span className="adjustment-change">{entry.previous === undefined
            ? `Alta con ${stockText(kind, entry.next)}`
            : `${stockText(kind, entry.previous)} → ${stockText(kind, entry.next)}`}</span>
          <span className="adjustment-reason">{entry.reason}{entry.note && ` · ${entry.note}`}</span>
          <span className="meta">{dateTime.format(new Date(entry.at))}{entry.author && ` · ${entry.author}`}</span>
        </li>)}
      </ol>}
  </section>
}

type Editing = { mode: 'new' } | { mode: 'edit'; item: InventoryItem }
type Problem = InventoryIssue | { field: 'form'; message: string }
type ProductTab = 'prendas' | 'telas' | 'hilos' | 'bordados' | 'ajustes' | 'etiquetas' | 'precios'

const materialSortOptions = [
  { value: 'name-asc', label: 'Nombre A–Z' },
  { value: 'code-asc', label: 'Clave A–Z' },
  { value: 'stock-asc', label: 'Menor existencia' },
] as const

export function Inventory({
  catalog, editor, files, role = editor ? 'admin' : 'production',
  finishedGarments = [], customers = [], onCreateFinished, onMoveFinished, loadFinishedMovements,
  materialAdjustments = [], finishedMovements = [],
  priceList = null, onSavePriceList,
  thresholds = DEFAULT_STOCK_THRESHOLDS,
  labelsTabContent, extraSecondaryActions = [], onSellGarment,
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
  materialAdjustments?: readonly WorkshopAdjustmentEntry[]
  finishedMovements?: readonly FinishedMovement[]
  priceList?: PriceList | null
  onSavePriceList?: (list: PriceList) => Promise<void>
  thresholds?: { fabricMeters: number; threadSpools: number; garments: number }
  labelsTabContent?: ReactNode
  extraSecondaryActions?: readonly PageSecondaryAction[]
  onSellGarment?: (item: FinishedGarment) => void
}) {
  const [params, setParams] = useSearchParams()
  const rawTab = params.get('tab')
  const tab: ProductTab = rawTab === 'telas' || rawTab === 'hilos' || rawTab === 'bordados'
    || rawTab === 'ajustes' || rawTab === 'etiquetas' || (rawTab === 'precios' && Boolean(onSavePriceList))
    ? rawTab
    : 'prendas'

  const kind: InventoryKind = tab === 'telas' ? 'fabrics' : tab === 'hilos' ? 'threads' : 'embroideries'
  const [query, setQuery] = useState('')
  const [stockFilter, setStockFilter] = useState<InventoryStockFilter>('all')
  const [sortBy, setSortBy] = useState<string>('name-asc')
  const [editing, setEditing] = useState<Editing>()
  const [createFinishedOpen, setCreateFinishedOpen] = useState(false)
  const [problem, setProblem] = useState<Problem>()
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const [filesItemId, setFilesItemId] = useState<string | null>(null)
  const [fileProblem, setFileProblem] = useState('')

  const items = catalog[kind]
  const editingItem = editing?.mode === 'edit' ? items.find(({ id }) => id === editing.item.id) ?? editing.item : undefined
  const filesItem = filesItemId ? catalog.embroideries.find(({ id }) => id === filesItemId) : undefined

  const visible = useMemo(() => {
    const filtered = items.filter((item) =>
      matchesInventoryStock(kind, item, stockFilter)
      && (matchesSearch(item.name, query) || matchesSearch(item.code, query)))
    return filtered.slice().sort((a, b) => {
      if (sortBy === 'code-asc') return a.code.localeCompare(b.code, 'es-MX')
      if (sortBy === 'stock-asc' && kind !== 'embroideries') {
        return (inventoryStock(kind, a) ?? 0) - (inventoryStock(kind, b) ?? 0)
      }
      return a.name.localeCompare(b.name, 'es-MX')
    })
  }, [items, kind, stockFilter, query, sortBy])

  function chooseTab(next: ProductTab) {
    setQuery('')
    setStockFilter('all')
    setEditing(undefined)
    setFilesItemId(null)
    setProblem(undefined)
    setNotice('')
    setFileProblem('')
    setParams({ tab: next }, { replace: true })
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
      return
    }
    const current = editingItem ?? (editing.mode === 'edit' ? editing.item : undefined)
    const adjustment = current && kind !== 'embroideries'
      ? parseAdjustment({ reason: String(data.get('reason') ?? ''), note: String(data.get('note') ?? '') },
        fields.stock !== inventoryStock(kind, current))
      : {}
    if ('field' in adjustment) {
      setProblem(adjustment)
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
      setEditing(undefined)
    } catch {
      setProblem({ field: 'form', message: 'No pudimos guardar el registro. Revisa la conexión e intenta de nuevo.' })
    } finally {
      setSaving(false)
    }
  }

  async function chooseFile(item: InventoryItem, fileKind: EmbroideryFileKind, event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file || !files?.upload || saving) return
    setSaving(true)
    setFileProblem('')
    setNotice('')
    try {
      const result = await files.upload(item, fileKind, file)
      if ('message' in result) setFileProblem(result.message)
      else setNotice(`Se cargó ${fileLabels[fileKind]} de ${result.item.name}.`)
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

  const titles: Record<ProductTab, { title: string; subtitle: string }> = {
    prendas: { title: 'Prendas terminadas', subtitle: 'Catálogo disponible para venta en mostrador y control de existencias.' },
    telas: { title: 'Materiales', subtitle: 'Telas e hilos con color real y existencias del taller.' },
    hilos: { title: 'Materiales', subtitle: 'Telas e hilos con color real y existencias del taller.' },
    bordados: { title: 'Bordados', subtitle: 'Diseños del taller, archivos DST y referencias visuales.' },
    ajustes: { title: 'Ajustes de stock', subtitle: 'Historial unificado de movimientos de prendas y materiales.' },
    etiquetas: { title: 'Etiquetas', subtitle: 'Códigos de barras 50 × 30 mm listos para imprimir.' },
    precios: { title: 'Lista de precios', subtitle: 'Tarifas base para cotizaciones del taller.' },
  }

  const primaryAction = tab === 'prendas' && role === 'admin' && onCreateFinished
    ? <button type="button" className="button" onClick={() => setCreateFinishedOpen(true)}><Icon name="plus" />Nueva prenda</button>
    : (tab === 'telas' || tab === 'hilos' || tab === 'bordados') && editor
      ? <button type="button" className="button" onClick={() => { setProblem(undefined); setEditing({ mode: 'new' }) }}>
        <Icon name="plus" />{newLabels[kind]}
      </button>
      : undefined

  const secondaryActions: PageSecondaryAction[] = [
    ...(tab !== 'etiquetas' ? [{ label: 'Etiquetas', icon: 'barcode' as IconName, to: '/inventario?tab=etiquetas' }] : []),
    ...extraSecondaryActions,
  ]

  const materialColumns: DataTableColumn<InventoryItem>[] = [
    {
      key: 'name',
      header: kind === 'fabrics' ? 'Tela' : 'Hilo',
      mobileRole: 'primary',
      render: (item) => <div className="table-cell-stack">
        <strong>{item.name}</strong>
        <span className="meta">Clave {item.code}</span>
      </div>,
    },
    {
      key: 'color',
      header: 'Color',
      width: '170px',
      hideOnTablet: true,
      mobileRole: 'meta',
      render: (item) => <div className="preview-actions">
        <span className="material-swatch" style={{ background: colorOf(item) }} aria-hidden="true" />
        <span className="meta">{item.colorHex ?? 'Automático'}</span>
        {editor?.setColor && <label className="color-picker-field">
          <span className="sr-only">Color de {item.name}</span>
          <input type="color" value={colorOf(item) ?? '#ffffff'} disabled={saving}
            aria-label={`Color de ${item.name}`}
            onChange={(event) => void pickColor(item, event.target.value)} />
        </label>}
      </div>,
    },
    {
      key: 'stock',
      header: 'Existencia',
      width: '175px',
      mobileRole: 'status',
      render: (item) => {
        const qty = inventoryStock(kind, item) ?? 0
        return <StockBadge
          quantity={qty}
          threshold={kind === 'fabrics' ? thresholds.fabricMeters : thresholds.threadSpools}
          unit={kind === 'fabrics' ? 'm' : qty === 1 ? 'carrete' : 'carretes'}
        />
      },
    },
    ...(editor ? [{
      key: 'actions',
      header: 'Acciones',
      align: 'end' as const,
      width: '120px',
      mobileRole: 'action' as const,
      render: (item: InventoryItem) => <button type="button" className="button button-secondary" disabled={saving}
        onClick={() => { setProblem(undefined); setEditing({ mode: 'edit', item }) }}>
        Corregir
      </button>,
    }] : []),
  ]

  const embroideryColumns: DataTableColumn<InventoryItem>[] = [
    {
      key: 'thumb',
      header: 'Vista',
      width: '56px',
      mobileRole: 'thumb',
      render: (item) => {
        const img = imageOf(item)
        return img
          ? <img className="design-thumb" src={img} alt="" loading="lazy" decoding="async" />
          : <span className="table-thumb" aria-hidden="true"><Icon name="stitch" /></span>
      },
    },
    {
      key: 'name',
      header: 'Bordado',
      mobileRole: 'primary',
      render: (item) => <div className="table-cell-stack">
        <strong>{item.name}</strong>
        <span className="meta">Clave {item.code}</span>
      </div>,
    },
    {
      key: 'dst',
      header: 'Archivo DST',
      width: '165px',
      mobileRole: 'status',
      render: (item) => <span className={item.dstPath ? 'stock-badge' : 'stock-badge'} data-level={item.dstPath ? 'ok' : 'low'}>
        {!item.dstPath ? 'Sin DST' : item.dstInfo ? `${item.dstInfo.blocks} ${item.dstInfo.blocks === 1 ? 'color' : 'colores'}` : 'Cargado'}
      </span>,
    },
    {
      key: 'stitches',
      header: 'Puntadas',
      align: 'end',
      width: '120px',
      hideOnTablet: true,
      mobileRole: 'value',
      render: (item) => item.dstInfo ? stitchesFmt.format(item.dstInfo.stitches) : '—',
    },
    {
      key: 'actions',
      header: 'Acciones',
      align: 'end',
      width: '200px',
      mobileRole: 'action',
      render: (item) => <div className="table-cell-actions">
        {files?.upload
          ? <button type="button" className="button button-secondary" onClick={() => { setFileProblem(''); setFilesItemId(item.id) }}>Archivos</button>
          : files && item.dstPath && <button type="button" className="button button-secondary" onClick={() => void download(item)}>
            <Icon name="download" />DST
          </button>}
        {editor && <button type="button" className="button button-secondary" onClick={() => { setProblem(undefined); setEditing({ mode: 'edit', item }) }}>
          Corregir
        </button>}
      </div>,
    },
  ]

  const isMaterials = tab === 'telas' || tab === 'hilos'

  return <>
    <PageHeader
      title={titles[tab].title}
      subtitle={titles[tab].subtitle}
      primaryAction={primaryAction}
      secondaryActions={secondaryActions}
    />

    <div className="tab-bar" role="tablist" aria-label="Secciones de productos">
      <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'prendas'} onClick={() => chooseTab('prendas')}>Prendas terminadas</button>
      <button type="button" role="tab" className="tab-btn" aria-selected={isMaterials} onClick={() => chooseTab('telas')}>Materiales</button>
      <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'bordados'} onClick={() => chooseTab('bordados')}>Bordados</button>
      <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'ajustes'} onClick={() => chooseTab('ajustes')}>Ajustes de stock</button>
      <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'etiquetas'} onClick={() => chooseTab('etiquetas')}>Etiquetas</button>
      {onSavePriceList && <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'precios'} onClick={() => chooseTab('precios')}>Precios</button>}
    </div>

    {isMaterials && <div className="preview-actions" role="group" aria-label="Tipo de material" style={{ marginBottom: 12 }}>
      <button type="button" className="button button-secondary" aria-pressed={tab === 'telas'} onClick={() => chooseTab('telas')}>
        Telas ({catalog.fabrics.length})
      </button>
      <button type="button" className="button button-secondary" aria-pressed={tab === 'hilos'} onClick={() => chooseTab('hilos')}>
        Hilos ({catalog.threads.length})
      </button>
    </div>}

    {notice && tab !== 'prendas' && <p className="meta" role="status" style={{ marginBottom: 12 }}>{notice}</p>}
    {!editing && problem?.field === 'form' && <p className="field-error" role="alert" style={{ marginBottom: 12 }}>{problem.message}</p>}
    {!files?.upload && tab === 'bordados' && fileProblem && <p className="field-error" role="alert" style={{ marginBottom: 12 }}>{fileProblem}</p>}

    {tab === 'prendas' && onMoveFinished && loadFinishedMovements ? <FinishedGarmentsPanel
      items={finishedGarments}
      catalog={catalog}
      customers={customers}
      role={role}
      onCreate={onCreateFinished}
      onMove={onMoveFinished}
      loadMovements={loadFinishedMovements}
      createOpen={createFinishedOpen}
      onCreateOpenChange={setCreateFinishedOpen}
      lowStockThreshold={thresholds.garments}
      onSellGarment={onSellGarment}
    /> : tab === 'ajustes' ? <StockAdjustmentsPanel
      materialAdjustments={materialAdjustments}
      finishedMovements={finishedMovements}
      catalog={catalog}
      finishedGarments={finishedGarments}
      isAdmin={role === 'admin'}
    /> : tab === 'etiquetas' ? (labelsTabContent ?? <section className="card">
      <EmptyState message="Generación e impresión de etiquetas disponible en el paso 4." />
    </section>)
      : tab === 'precios' && onSavePriceList ? <PriceListPanel priceList={priceList} onSave={onSavePriceList} />
      : <section className="data-surface" aria-label={titles[tab].title}>
        <DataToolbar
          search={{
            id: 'catalog-search',
            label: 'Buscar por nombre o clave',
            value: query,
            onChange: setQuery,
          }}
          filters={stockLabels[kind] ? {
            activeCount: stockFilter !== 'all' ? 1 : 0,
            content: <div className="field">
              <label htmlFor="inventory-stock-filter">Existencias</label>
              <select id="inventory-stock-filter" value={stockFilter}
                onChange={(event) => setStockFilter(event.target.value as InventoryStockFilter)}>
                <option value="all">Todas</option>
                <option value="available">Con existencia</option>
                <option value="empty">Sin existencia</option>
              </select>
            </div>,
            onClear: () => setStockFilter('all'),
          } : undefined}
          sort={{ options: materialSortOptions, value: sortBy, onChange: setSortBy }}
          countText={`${visible.length} ${visible.length === 1 ? 'registro' : 'registros'}`}
        />
        <DataTable
          rows={visible}
          getRowKey={(item) => item.id}
          columns={tab === 'bordados' ? embroideryColumns : materialColumns}
          caption={titles[tab].title}
          empty={items.length
            ? <EmptyState
              message="No hay registros que coincidan con los filtros."
              action={{ label: 'Limpiar filtros', variant: 'secondary', onClick: () => { setQuery(''); setStockFilter('all') } }}
            />
            : <EmptyState
              message="Todavía no hay registros en esta categoría."
              action={editor ? { label: newLabels[kind], icon: 'plus', onClick: () => { setProblem(undefined); setEditing({ mode: 'new' }) } } : undefined}
            />}
        />
      </section>}

    <Drawer
      open={Boolean(editor && editing)}
      title={editingItem ? `Corregir ${editingItem.name}` : newLabels[kind]}
      subtitle={editingItem ? `Clave ${editingItem.code}` : undefined}
      onClose={() => { if (!saving) { setEditing(undefined); setProblem(undefined) } }}
      footer={<>
        <button type="button" className="button button-secondary" disabled={saving} onClick={() => { setEditing(undefined); setProblem(undefined) }}>Cancelar</button>
        <button type="submit" form="inventory-drawer-form" className="button" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button>
      </>}
    >
      {editor && editing && <>
        <form id="inventory-drawer-form" className="workflow-card" onSubmit={submit} noValidate
          key={editingItem ? `${editingItem.id}:${editingItem.name}:${inventoryStock(kind, editingItem)}` : 'new'}>
          {!editingItem && <div className="field">
            <label htmlFor="inventory-code">Clave</label>
            <input id="inventory-code" name="code" maxLength={inventoryLimits.code} required autoComplete="off"
              aria-invalid={problem?.field === 'code' || undefined} aria-describedby="inventory-code-hint" />
            <span className="meta" id="inventory-code-hint">Código del proveedor o del taller. No se puede cambiar después.</span>
          </div>}
          <div className="field">
            <label htmlFor="inventory-name">Nombre</label>
            <input id="inventory-name" name="name" maxLength={inventoryLimits.name} required defaultValue={editingItem?.name}
              aria-invalid={problem?.field === 'name' || undefined} />
          </div>
          {stockLabels[kind] && <div className="field">
            <label htmlFor="inventory-stock">{stockLabels[kind]}</label>
            <input id="inventory-stock" name="stock" inputMode={kind === 'fabrics' ? 'decimal' : 'numeric'} required
              defaultValue={editingItem ? String(inventoryStock(kind, editingItem) ?? 0) : '0'}
              aria-invalid={problem?.field === 'stock' || undefined} />
          </div>}
          {editingItem && stockLabels[kind] && <>
            <div className="field">
              <label htmlFor="inventory-reason">Motivo si cambia la existencia</label>
              <select id="inventory-reason" name="reason" defaultValue="" aria-invalid={problem?.field === 'reason' || undefined}>
                <option value="">Elige un motivo</option>
                {adjustmentReasons.map((reason) => <option key={reason} value={reason}>{reason}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="inventory-note">Detalle (opcional)</label>
              <input id="inventory-note" name="note" maxLength={adjustmentNoteLimit} autoComplete="off"
                aria-invalid={problem?.field === 'note' || undefined} aria-describedby="inventory-note-hint" />
              <span className="meta" id="inventory-note-hint">Obligatorio si el motivo es «Otro».</span>
            </div>
          </>}
          {problem && <p className="field-error" role="alert">{problem.message}</p>}
        </form>
        {editingItem && stockLabels[kind] && editor.history && <AdjustmentHistory kind={kind} item={editingItem} load={editor.history} />}
      </>}
    </Drawer>

    <Drawer
      open={Boolean(filesItem && files)}
      title={filesItem ? `Archivos de ${filesItem.name}` : 'Archivos'}
      subtitle={filesItem ? `Clave ${filesItem.code}` : undefined}
      onClose={() => { if (!saving) { setFilesItemId(null); setFileProblem('') } }}
    >
      {filesItem && files && <>
        <div className="design-files-grid">
          <figure className="design-preview">
            {imageOf(filesItem)
              ? <img src={imageOf(filesItem)} alt={`Referencia del bordado ${filesItem.name}`} loading="lazy" decoding="async" />
              : <span>Sin imagen</span>}
          </figure>
          <div className="design-files-fields">
            <div className="field">
              <label htmlFor={`design-reference-${filesItem.id}`}>Imagen de referencia</label>
              <input id={`design-reference-${filesItem.id}`} type="file" accept={imageAccept} disabled={saving}
                onChange={(event) => void chooseFile(filesItem, 'reference', event)} />
              <span className="meta">PNG, JPG o WebP hasta 5 MB.</span>
            </div>
            <div className="field">
              <label htmlFor={`design-dst-${filesItem.id}`}>Archivo de bordado (.DST)</label>
              <input id={`design-dst-${filesItem.id}`} type="file" accept=".dst,.DST" disabled={saving}
                onChange={(event) => void chooseFile(filesItem, 'dst', event)} />
              <span className="meta">Formato Tajima hasta 5 MB.</span>
            </div>
            {filesItem.dstPath && <button type="button" className="button button-secondary" disabled={saving}
              onClick={() => void download(filesItem)}><Icon name="download" />Descargar DST</button>}
          </div>
        </div>
        {filesItem.dstPath && <section className="dst-panel" aria-labelledby={`dst-title-${filesItem.id}`}>
          <h4 id={`dst-title-${filesItem.id}`}>Dibujo del archivo DST</h4>
          {filesItem.dstInfo && <p className="meta">{dstFacts(filesItem.dstInfo)}</p>}
          <DstPreview path={filesItem.dstPath} load={files.loadDst} label={`Dibujo del bordado ${filesItem.name}`} />
        </section>}
        {saving && <p className="meta">Cargando archivo…</p>}
        {fileProblem && <p className="field-error" role="alert">{fileProblem}</p>}
      </>}
    </Drawer>
  </>
}
