import { useMemo, useState } from 'react'
import type { FinishedGarment, FinishedMovement } from '../../domain/finishedGarments'
import type { InventoryCatalog } from '../../domain/inventory'
import { matchesSearch } from '../../lib/format'
import { DataTable, type DataTableColumn } from '../../ui/DataTable'
import { DataToolbar } from '../../ui/DataToolbar'
import { EmptyState } from '../../ui/EmptyState'
import type { WorkshopAdjustmentEntry } from '../../../../apis/inventory'

const dateTime = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' })
const meters = new Intl.NumberFormat('es-MX', { style: 'unit', unit: 'meter', maximumFractionDigits: 3 })

export type UnifiedStockLog = {
  id: string
  at: string
  category: 'material' | 'garment'
  categoryLabel: string
  itemLabel: string
  itemCode: string
  reason: string
  change: string
  detail: string
}

const sortOptions = [
  { value: 'date-desc', label: 'Más recientes' },
  { value: 'date-asc', label: 'Más antiguos' },
] as const

export function StockAdjustmentsPanel({
  materialAdjustments, finishedMovements, catalog, finishedGarments, isAdmin,
}: {
  materialAdjustments: readonly WorkshopAdjustmentEntry[]
  finishedMovements: readonly FinishedMovement[]
  catalog: InventoryCatalog
  finishedGarments: readonly FinishedGarment[]
  isAdmin: boolean
}) {
  const [query, setQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<'' | 'material' | 'garment'>('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [sortBy, setSortBy] = useState<string>('date-desc')

  const entries = useMemo<UnifiedStockLog[]>(() => {
    const fabricMap = new Map(catalog.fabrics.map((item) => [item.id, item]))
    const threadMap = new Map(catalog.threads.map((item) => [item.id, item]))
    const garmentMap = new Map(finishedGarments.map((item) => [item.id, item]))

    const matRows: UnifiedStockLog[] = materialAdjustments.map((entry) => {
      const item = entry.kind === 'fabrics' ? fabricMap.get(entry.itemId) : threadMap.get(entry.itemId)
      const fmt = (value: number) => entry.kind === 'fabrics'
        ? meters.format(value)
        : `${value} ${value === 1 ? 'carrete' : 'carretes'}`
      return {
        id: `mat-${entry.id}`,
        at: entry.at,
        category: 'material',
        categoryLabel: entry.kind === 'fabrics' ? 'Tela' : 'Hilo',
        itemLabel: item?.name ?? (entry.kind === 'fabrics' ? 'Tela' : 'Hilo'),
        itemCode: item?.code ?? '',
        reason: entry.reason,
        change: entry.previous === undefined ? `Alta ${fmt(entry.next)}` : `${fmt(entry.previous)} → ${fmt(entry.next)}`,
        detail: [entry.note, entry.author].filter(Boolean).join(' · ') || '—',
      }
    })

    const garmentRows: UnifiedStockLog[] = finishedMovements.map((entry) => {
      const item = garmentMap.get(entry.itemId)
      const delta = entry.quantityDelta > 0 ? `+${entry.quantityDelta}` : `${entry.quantityDelta}`
      return {
        id: `fg-${entry.id}`,
        at: entry.createdAt,
        category: 'garment',
        categoryLabel: 'Prenda terminada',
        itemLabel: item ? `${item.garment} · Talla ${item.size}` : 'Prenda terminada',
        itemCode: item?.code ?? '',
        reason: entry.kind,
        change: `${entry.stockBefore} → ${entry.stockAfter} (${delta})`,
        detail: [entry.customerName, entry.note].filter(Boolean).join(' · ') || '—',
      }
    })

    return [...matRows, ...garmentRows]
  }, [materialAdjustments, finishedMovements, catalog.fabrics, catalog.threads, finishedGarments])

  const visible = useMemo(() => {
    const filtered = entries.filter((entry) => {
      if (categoryFilter && entry.category !== categoryFilter) return false
      if (!matchesSearch(`${entry.itemCode} ${entry.itemLabel} ${entry.reason} ${entry.detail}`, query)) return false
      const day = entry.at.slice(0, 10)
      if (fromDate && day < fromDate) return false
      if (toDate && day > toDate) return false
      return true
    })
    return filtered.slice().sort((a, b) => sortBy === 'date-asc' ? a.at.localeCompare(b.at) : b.at.localeCompare(a.at))
  }, [entries, categoryFilter, query, fromDate, toDate, sortBy])

  const filterCount = (categoryFilter ? 1 : 0) + (fromDate ? 1 : 0) + (toDate ? 1 : 0)

  const columns: DataTableColumn<UnifiedStockLog>[] = [
    {
      key: 'date',
      header: 'Fecha',
      width: '160px',
      mobileRole: 'meta',
      render: (entry) => dateTime.format(new Date(entry.at)),
    },
    {
      key: 'item',
      header: 'Elemento',
      mobileRole: 'primary',
      render: (entry) => <div className="table-cell-stack">
        <strong>{entry.itemLabel}</strong>
        <span className="meta">{[entry.categoryLabel, entry.itemCode].filter(Boolean).join(' · ')}</span>
      </div>,
    },
    {
      key: 'reason',
      header: 'Tipo / motivo',
      width: '170px',
      mobileRole: 'status',
      render: (entry) => <span className="tag">{entry.reason}</span>,
    },
    {
      key: 'change',
      header: 'Movimiento',
      align: 'end',
      width: '165px',
      mobileRole: 'value',
      render: (entry) => entry.change,
    },
    {
      key: 'detail',
      header: 'Detalle',
      hideOnTablet: true,
      mobileRole: 'meta',
      render: (entry) => entry.detail,
    },
  ]

  return <section className="data-surface" aria-label="Registro de ajustes de stock">
    <DataToolbar
      search={{
        id: 'adjustments-search',
        label: 'Buscar por código, elemento, motivo o detalle',
        value: query,
        onChange: setQuery,
      }}
      filters={{
        activeCount: filterCount,
        content: <>
          {isAdmin && <div className="field">
            <label htmlFor="adj-cat">Tipo</label>
            <select id="adj-cat" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value as typeof categoryFilter)}>
              <option value="">Todos</option>
              <option value="garment">Prendas terminadas</option>
              <option value="material">Materiales (telas e hilos)</option>
            </select>
          </div>}
          <div className="field">
            <label htmlFor="adj-from">Desde</label>
            <input id="adj-from" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="adj-to">Hasta</label>
            <input id="adj-to" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} />
          </div>
        </>,
        onClear: () => { setCategoryFilter(''); setFromDate(''); setToDate('') },
      }}
      sort={{ options: sortOptions, value: sortBy, onChange: setSortBy }}
      countText={`${visible.length} ${visible.length === 1 ? 'movimiento' : 'movimientos'}`}
    />
    {!isAdmin && <p className="meta" style={{ padding: '8px 16px 0' }}>
      Mostrando movimientos de prendas terminadas. Las correcciones de materiales son visibles solo para Administración.
    </p>}
    <DataTable
      rows={visible}
      getRowKey={(entry) => entry.id}
      columns={columns}
      caption="Ajustes de stock del taller"
      empty={entries.length
        ? <EmptyState
          message="No hay movimientos con esos filtros."
          action={{ label: 'Limpiar filtros', variant: 'secondary', onClick: () => { setQuery(''); setCategoryFilter(''); setFromDate(''); setToDate('') } }}
        />
        : <EmptyState message="Aún no hay movimientos de stock registrados." />}
    />
  </section>
}
