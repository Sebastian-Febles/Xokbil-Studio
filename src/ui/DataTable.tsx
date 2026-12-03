import { useEffect, useState, type ReactNode } from 'react'
import { Icon } from './visuals'

export type DataTableColumn<T> = {
  key: string
  header: string
  align?: 'start' | 'end'
  width?: string
  sortable?: boolean
  hideOnTablet?: boolean
  mobileRole?: 'thumb' | 'primary' | 'meta' | 'value' | 'status' | 'action'
  render: (row: T) => ReactNode
}

export function DataTable<T>({
  rows, getRowKey, columns, caption, sort, onSort, selectable,
  pageSize = 25, loading = false, empty, mobileRender,
}: {
  rows: readonly T[]
  getRowKey: (row: T) => string
  columns: readonly DataTableColumn<T>[]
  caption?: string
  sort?: { key: string; direction: 'asc' | 'desc' }
  onSort?: (key: string) => void
  selectable?: {
    selectedKeys: ReadonlySet<string>
    onChange: (next: Set<string>) => void
    getRowLabel: (row: T) => string
  }
  pageSize?: number
  loading?: boolean
  empty?: ReactNode
  mobileRender?: (row: T) => ReactNode
}) {
  const [page, setPage] = useState(1)
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize))
  const safePage = Math.min(page, totalPages)

  useEffect(() => {
    if (page > totalPages) setPage(totalPages)
  }, [page, totalPages])

  const start = (safePage - 1) * pageSize
  const visibleRows = rows.slice(start, start + pageSize)

  const allVisibleSelected = Boolean(
    selectable && visibleRows.length > 0 && visibleRows.every((row) => selectable.selectedKeys.has(getRowKey(row))),
  )

  function toggleAll() {
    if (!selectable) return
    const next = new Set(selectable.selectedKeys)
    if (allVisibleSelected) {
      visibleRows.forEach((row) => next.delete(getRowKey(row)))
    } else {
      visibleRows.forEach((row) => next.add(getRowKey(row)))
    }
    selectable.onChange(next)
  }

  function toggleRow(key: string) {
    if (!selectable) return
    const next = new Set(selectable.selectedKeys)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    selectable.onChange(next)
  }

  if (loading) {
    return <div className="data-table-skeleton" role="status" aria-busy="true">
      <p className="sr-only">Cargando…</p>
      {Array.from({ length: 5 }, (_, index) => <div key={index} className="skeleton skeleton-row" aria-hidden="true" />)}
    </div>
  }

  if (!rows.length) {
    return <div className="data-table-empty">{empty ?? <p className="meta">Sin registros.</p>}</div>
  }

  function defaultMobileRow(row: T) {
    const thumb = columns.find((col) => col.mobileRole === 'thumb')
    const primary = columns.find((col) => col.mobileRole === 'primary') ?? columns[0]
    const value = columns.find((col) => col.mobileRole === 'value')
    const status = columns.find((col) => col.mobileRole === 'status')
    const metas = columns.filter((col) => col.mobileRole === 'meta')
    const actions = columns.filter((col) => col.mobileRole === 'action')
    const fallbackExtras = !columns.some((col) => col.mobileRole)
      ? columns.slice(1)
      : []

    return <div className="mobile-row-grid">
      <div className="mobile-row-top">
        {thumb && <div className="mobile-row-thumb">{thumb.render(row)}</div>}
        <div className="mobile-row-primary">{primary.render(row)}</div>
        {(value || status) && <div className="mobile-row-right">
          {value && <div className="mobile-row-value">{value.render(row)}</div>}
          {status && <div className="mobile-row-status">{status.render(row)}</div>}
        </div>}
      </div>
      {(metas.length > 0 || fallbackExtras.length > 0) && <dl className="mobile-row-meta">
        {[...metas, ...fallbackExtras].map((col) => <div key={col.key}>
          <dt>{col.header}</dt>
          <dd className={col.align === 'end' ? 'numeric-cell' : undefined}>{col.render(row)}</dd>
        </div>)}
      </dl>}
      {actions.length > 0 && <div className="mobile-row-actions">
        {actions.map((col) => <div key={col.key}>{col.render(row)}</div>)}
      </div>}
    </div>
  }

  return <div className="data-table-wrapper">
    <div className="table-region data-table-desktop">
      <table className="data-table">
        {caption && <caption className="sr-only">{caption}</caption>}
        <colgroup>
          {selectable && <col style={{ width: '48px' }} />}
          {columns.map((col) => <col key={col.key} style={col.width ? { width: col.width } : undefined}
            className={col.hideOnTablet ? 'col-hide-tablet' : undefined} />)}
        </colgroup>
        <thead>
          <tr>
            {selectable && <th scope="col" className="table-check-cell">
              <label className="table-check">
                <input type="checkbox" checked={allVisibleSelected} onChange={toggleAll} aria-label="Seleccionar filas visibles" />
              </label>
            </th>}
            {columns.map((col) => {
              const sorted = sort?.key === col.key
              const ariaSort = col.sortable && onSort
                ? sorted ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'
                : undefined
              return <th key={col.key} scope="col" aria-sort={ariaSort}
                className={[
                  col.align === 'end' ? 'numeric-cell' : '',
                  col.hideOnTablet ? 'col-hide-tablet' : '',
                ].filter(Boolean).join(' ') || undefined}>
                {col.sortable && onSort
                  ? <button type="button" className="table-sort-btn" onClick={() => onSort(col.key)}>
                    <span>{col.header}</span>
                    <span className="sort-indicator" aria-hidden="true">
                      {sorted ? (sort.direction === 'asc' ? '↑' : '↓') : '↕'}
                    </span>
                  </button>
                  : col.header}
              </th>
            })}
          </tr>
        </thead>
        <tbody>
          {visibleRows.map((row) => {
            const key = getRowKey(row)
            const selected = selectable?.selectedKeys.has(key) ?? false
            return <tr key={key} aria-selected={selectable ? selected : undefined}>
              {selectable && <td className="table-check-cell">
                <label className="table-check">
                  <input type="checkbox" checked={selected} onChange={() => toggleRow(key)}
                    aria-label={`Seleccionar ${selectable.getRowLabel(row)}`} />
                </label>
              </td>}
              {columns.map((col) => <td key={col.key}
                className={[
                  col.align === 'end' ? 'numeric-cell' : '',
                  col.hideOnTablet ? 'col-hide-tablet' : '',
                ].filter(Boolean).join(' ') || undefined}>
                {col.render(row)}
              </td>)}
            </tr>
          })}
        </tbody>
      </table>
    </div>

    <ul className="mobile-data-list" aria-label={caption}>
      {visibleRows.map((row) => {
        const key = getRowKey(row)
        const selected = selectable?.selectedKeys.has(key) ?? false
        return <li key={key} className="mobile-data-item" data-selected={selected || undefined}>
          {selectable && <label className="table-check mobile-row-check">
            <input type="checkbox" checked={selected} onChange={() => toggleRow(key)}
              aria-label={`Seleccionar ${selectable.getRowLabel(row)}`} />
          </label>}
          <div className="mobile-data-body">
            {mobileRender ? mobileRender(row) : defaultMobileRow(row)}
          </div>
        </li>
      })}
    </ul>

    {totalPages > 1 && <nav className="table-pagination" aria-label="Paginación de la tabla">
      <span className="meta">
        Mostrando {start + 1}–{Math.min(start + pageSize, rows.length)} de {rows.length}
      </span>
      <div className="table-pagination-actions">
        <button type="button" className="button button-secondary" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>
          <Icon name="back" />Anterior
        </button>
        <span className="meta">Página {safePage} de {totalPages}</span>
        <button type="button" className="button button-secondary" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)}>
          Siguiente<Icon name="arrow" />
        </button>
      </div>
    </nav>}
  </div>
}
