import { useMemo, useState } from 'react'
import { code128Svg } from '../../domain/barcode'
import type { FinishedGarment } from '../../domain/finishedGarments'
import { matchesSearch, money } from '../../lib/format'
import { DataTable, type DataTableColumn } from '../../ui/DataTable'
import { DataToolbar } from '../../ui/DataToolbar'
import { EmptyState } from '../../ui/EmptyState'
import { Icon } from '../../ui/visuals'

function safeBarcodeSvg(code: string): { svg: string } | { error: string } {
  try {
    return { svg: code128Svg(code) }
  } catch (failure) {
    return { error: failure instanceof Error ? failure.message : 'Código no compatible con Code 128-B.' }
  }
}

export function LabelsPanel({ items }: { items: readonly FinishedGarment[] }) {
  const [query, setQuery] = useState('')
  const [copies, setCopies] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {}
    items.slice(0, 6).forEach((item) => { initial[item.id] = 1 })
    return initial
  })

  const filtered = useMemo(
    () => items.filter((item) => matchesSearch(`${item.code} ${item.garment} ${item.size}`, query)),
    [items, query],
  )

  const selectedKeys = useMemo(() => {
    const selected = new Set<string>()
    for (const item of items) {
      if ((copies[item.id] ?? 0) > 0) selected.add(item.id)
    }
    return selected
  }, [items, copies])

  const labelsToPrint = useMemo(() => {
    const output: { key: string; item: FinishedGarment; barcode: { svg: string } | { error: string } }[] = []
    for (const item of items) {
      const count = Math.max(0, Math.min(50, Math.floor(copies[item.id] ?? 0)))
      if (!count) continue
      const barcode = safeBarcodeSvg(item.code)
      for (let i = 0; i < count; i++) {
        output.push({ key: `${item.id}-${i}`, item, barcode })
      }
    }
    return output
  }, [items, copies])

  function setItemCopies(id: string, value: number) {
    const clamped = Math.max(0, Math.min(50, Number.isFinite(value) ? Math.floor(value) : 0))
    setCopies((current) => {
      if (clamped === 0) {
        const next = { ...current }
        delete next[id]
        return next
      }
      return { ...current, [id]: clamped }
    })
  }

  function handleSelectionChange(nextSelected: Set<string>) {
    setCopies((current) => {
      const next: Record<string, number> = {}
      for (const id of nextSelected) {
        next[id] = current[id] && current[id] > 0 ? current[id] : 1
      }
      return next
    })
  }

  function selectInStock() {
    const next: Record<string, number> = {}
    for (const item of items) {
      if (item.stock > 0) next[item.id] = Math.min(50, item.stock)
    }
    setCopies(next)
  }

  function clearAll() {
    setCopies({})
  }

  if (!items.length) {
    return <section className="card">
      <EmptyState message="Aún no hay prendas terminadas para generar etiquetas." />
    </section>
  }

  const columns: DataTableColumn<FinishedGarment>[] = [
    {
      key: 'code',
      header: 'Código',
      width: '120px',
      mobileRole: 'primary',
      render: (item) => <strong>{item.code}</strong>,
    },
    {
      key: 'garment',
      header: 'Prenda',
      mobileRole: 'meta',
      render: (item) => item.garment,
    },
    {
      key: 'size',
      header: 'Talla',
      width: '76px',
      hideOnTablet: true,
      mobileRole: 'meta',
      render: (item) => item.size,
    },
    {
      key: 'stock',
      header: 'Existencia',
      align: 'end',
      width: '100px',
      hideOnTablet: true,
      mobileRole: 'meta',
      render: (item) => item.stock,
    },
    {
      key: 'price',
      header: 'Precio',
      align: 'end',
      width: '115px',
      mobileRole: 'value',
      render: (item) => money.format(item.unitPriceCents / 100),
    },
    {
      key: 'copies',
      header: 'Etiquetas',
      align: 'end',
      width: '115px',
      mobileRole: 'action',
      render: (item) => <input
        type="number"
        min={0}
        max={50}
        className="label-copies-input"
        aria-label={`Cantidad de etiquetas para ${item.code}`}
        value={copies[item.id] ?? 0}
        onChange={(event) => setItemCopies(item.id, Number(event.target.value))}
      />,
    },
  ]

  return <div className="workflow-card">
    <section className="data-surface no-print" aria-label="Configuración de etiquetas">
      <div className="section-heading section-heading-padded">
        <h2>Seleccionar etiquetas (50 × 30 mm)</h2>
        <div className="preview-actions">
          <button type="button" className="button button-secondary" onClick={selectInStock}>Usar existencia actual</button>
          <button type="button" className="button button-secondary" onClick={clearAll} disabled={labelsToPrint.length === 0}>Limpiar</button>
          <button type="button" className="button" disabled={labelsToPrint.length === 0} onClick={() => window.print()}>
            <Icon name="print" />Imprimir etiquetas ({labelsToPrint.length})
          </button>
        </div>
      </div>

      <DataToolbar
        search={{
          id: 'labels-search',
          label: 'Buscar prenda por código, nombre o talla',
          placeholder: 'Buscar por código, prenda o talla…',
          value: query,
          onChange: setQuery,
        }}
        countText={`${filtered.length} ${filtered.length === 1 ? 'prenda' : 'prendas'} · ${labelsToPrint.length} ${labelsToPrint.length === 1 ? 'etiqueta' : 'etiquetas'}`}
      />

      <DataTable
        rows={filtered}
        getRowKey={(item) => item.id}
        columns={columns}
        caption="Prendas para generar etiquetas de código de barras"
        selectable={{
          selectedKeys,
          onChange: handleSelectionChange,
          getRowLabel: (item) => `${item.code} ${item.garment}`,
        }}
        mobileRender={(item) => <div className="mobile-row-grid">
          <div className="mobile-row-top">
            <div className="mobile-row-primary table-cell-stack">
              <strong>{item.code}</strong>
              <span className="label-mobile-garment">{item.garment}</span>
            </div>
            <div className="mobile-row-right">
              <strong className="mobile-row-value">{money.format(item.unitPriceCents / 100)}</strong>
            </div>
          </div>
          <dl className="mobile-row-meta">
            <div><dt>Talla</dt><dd>{item.size}</dd></div>
            <div><dt>Existencia</dt><dd className="numeric-cell">{item.stock}</dd></div>
          </dl>
          <div className="label-mobile-copies">
            <label htmlFor={`label-qty-mobile-${item.id}`}>Cantidad de etiquetas</label>
            <input
              id={`label-qty-mobile-${item.id}`}
              type="number"
              min={0}
              max={50}
              className="label-copies-input"
              value={copies[item.id] ?? 0}
              onChange={(event) => setItemCopies(item.id, Number(event.target.value))}
            />
          </div>
        </div>}
        empty={<EmptyState
          message="No hay prendas que coincidan con la búsqueda."
          action={query ? { label: 'Limpiar búsqueda', variant: 'secondary', onClick: () => setQuery('') } : undefined}
        />}
      />
    </section>

    <section className="labels-sheet" aria-label="Vista previa de etiquetas imprimibles">
      {labelsToPrint.length > 0
        ? <div className="labels-grid">
          {labelsToPrint.map(({ key, item, barcode }) => <article key={key} className="label-card">
            {'svg' in barcode
              ? <div className="label-barcode" dangerouslySetInnerHTML={{ __html: barcode.svg }} />
              : <p className="field-error" style={{ fontSize: 11 }}>{barcode.error}</p>}
            <span className="label-code">{item.code}</span>
            <span className="label-meta">{item.garment} · T. {item.size}</span>
            <span className="label-price">{money.format(item.unitPriceCents / 100)}</span>
          </article>)}
        </div>
        : <section className="card no-print">
          <EmptyState message="Elige al menos una copia para previsualizar e imprimir etiquetas." />
        </section>}
    </section>
  </div>
}
