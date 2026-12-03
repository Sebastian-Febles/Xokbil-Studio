import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useFloatingAlign } from './useFloatingAlign'
import { Icon } from './visuals'

export type SortOption = {
  value: string
  label: string
}

export function DataToolbar({
  search, filters, sort, countText, extra,
}: {
  search?: {
    id: string
    label: string
    value: string
    placeholder?: string
    onChange: (value: string) => void
    onEnter?: () => void
  }
  filters?: {
    label?: string
    activeCount?: number
    content: ReactNode
    onApply?: () => void
    onClear: () => void
  }
  sort?: {
    options: readonly SortOption[]
    value: string
    onChange: (value: string) => void
  }
  countText?: string
  extra?: ReactNode
}) {
  const [filterOpen, setFilterOpen] = useState(false)
  const [sortOpen, setSortOpen] = useState(false)
  const filterId = useId()
  const sortId = useId()
  const toolbarRef = useRef<HTMLDivElement>(null)
  const filterBtnRef = useRef<HTMLButtonElement>(null)
  const sortBtnRef = useRef<HTMLButtonElement>(null)
  const filterPanelRef = useRef<HTMLDivElement>(null)
  const sortMenuRef = useRef<HTMLDivElement>(null)
  const filterAlign = useFloatingAlign(filterPanelRef, filterOpen)
  const sortAlign = useFloatingAlign(sortMenuRef, sortOpen)

  useEffect(() => {
    if (!filterOpen && !sortOpen) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (filterOpen) {
          setFilterOpen(false)
          filterBtnRef.current?.focus()
        } else if (sortOpen) {
          setSortOpen(false)
          sortBtnRef.current?.focus()
        }
      }
    }
    function onPointerDown(event: MouseEvent) {
      if (toolbarRef.current && !toolbarRef.current.contains(event.target as Node)) {
        setFilterOpen(false)
        setSortOpen(false)
      }
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onPointerDown)
    }
  }, [filterOpen, sortOpen])

  const activeSort = sort?.options.find((option) => option.value === sort.value)

  return <div className="data-toolbar" ref={toolbarRef}>
    {search && <div className="toolbar-search">
      <label className="sr-only" htmlFor={search.id}>{search.label}</label>
      <span className="toolbar-search-icon" aria-hidden="true"><Icon name="search" /></span>
      <input
        id={search.id}
        type="search"
        value={search.value}
        placeholder={search.placeholder ?? search.label}
        onChange={(event) => search.onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && search.onEnter) {
            event.preventDefault()
            search.onEnter()
          }
        }}
      />
    </div>}

    <div className="toolbar-controls">
      {extra}

      {filters && <div className="toolbar-popover-wrap">
        <button
          ref={filterBtnRef}
          type="button"
          className="button button-secondary"
          aria-expanded={filterOpen}
          aria-controls={filterId}
          onClick={() => { setSortOpen(false); setFilterOpen((open) => !open) }}
        >
          <Icon name="filter" />
          <span>{filters.label ?? 'Filtrar'}</span>
          {(filters.activeCount ?? 0) > 0 && <span className="count-pill">{filters.activeCount}</span>}
        </button>
        {filterOpen && <div ref={filterPanelRef} id={filterId} className="floating-panel filter-panel" data-align={filterAlign} role="region" aria-label="Opciones de filtro">
          <div className="filter-panel-body">{filters.content}</div>
          <div className="filter-panel-actions">
            <button type="button" className="button button-secondary" onClick={() => {
              filters.onClear()
              setFilterOpen(false)
              filterBtnRef.current?.focus()
            }}>Limpiar</button>
            <button type="button" className="button" onClick={() => {
              filters.onApply?.()
              setFilterOpen(false)
              filterBtnRef.current?.focus()
            }}>Aplicar</button>
          </div>
        </div>}
      </div>}

      {sort && <div className="toolbar-popover-wrap">
        <button
          ref={sortBtnRef}
          type="button"
          className="button button-secondary"
          aria-expanded={sortOpen}
          aria-haspopup="menu"
          aria-controls={sortId}
          onClick={() => { setFilterOpen(false); setSortOpen((open) => !open) }}
        >
          <Icon name="sort" />
          <span>{activeSort ? `Ordenar: ${activeSort.label}` : 'Ordenar'}</span>
        </button>
        {sortOpen && <div ref={sortMenuRef} id={sortId} className="floating-menu" data-align={sortAlign} role="menu">
          {sort.options.map((option) => <button
            key={option.value}
            type="button"
            role="menuitemradio"
            aria-checked={sort.value === option.value}
            className="floating-menu-item"
            onClick={() => {
              sort.onChange(option.value)
              setSortOpen(false)
              sortBtnRef.current?.focus()
            }}
          >
            <span>{option.label}</span>
            {sort.value === option.value && <Icon name="check" />}
          </button>)}
        </div>}
      </div>}
    </div>

    {countText && <p className="meta toolbar-count" role="status">{countText}</p>}
  </div>
}
