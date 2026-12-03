import { useMemo, useState } from 'react'
import { code128Svg } from '../../domain/barcode'
import type { FinishedGarment } from '../../domain/finishedGarments'
import { matchesSearch, money } from '../../lib/format'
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
    setCopies((current) => ({ ...current, [id]: clamped }))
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

  return <div className="workflow-card">
    <section className="card workflow-card no-print" aria-label="Configuración de etiquetas">
      <div className="section-heading">
        <h2>Seleccionar etiquetas (50 × 30 mm)</h2>
        <div className="preview-actions">
          <button type="button" className="button button-secondary" onClick={selectInStock}>Usar existencia actual</button>
          <button type="button" className="button button-secondary" onClick={clearAll}>Limpiar</button>
          <button type="button" className="button" disabled={labelsToPrint.length === 0} onClick={() => window.print()}>
            <Icon name="print" />Imprimir etiquetas ({labelsToPrint.length})
          </button>
        </div>
      </div>

      <div className="toolbar-search">
        <label className="sr-only" htmlFor="labels-search">Buscar prenda por código o nombre</label>
        <span className="toolbar-search-icon" aria-hidden="true"><Icon name="search" /></span>
        <input id="labels-search" type="search" value={query} placeholder="Buscar por código, prenda o talla…"
          onChange={(event) => setQuery(event.target.value)} />
      </div>

      <div className="table-region">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Prenda</th>
              <th scope="col" style={{ width: '90px' }}>Talla</th>
              <th scope="col" className="numeric-cell" style={{ width: '110px' }}>Existencia</th>
              <th scope="col" className="numeric-cell" style={{ width: '120px' }}>Precio</th>
              <th scope="col" className="numeric-cell" style={{ width: '120px' }}>Copias</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((item) => <tr key={item.id}>
              <td>
                <div className="table-cell-stack">
                  <strong>{item.code}</strong>
                  <span className="meta">{item.garment}</span>
                </div>
              </td>
              <td>{item.size}</td>
              <td className="numeric-cell">{item.stock}</td>
              <td className="numeric-cell">{money.format(item.unitPriceCents / 100)}</td>
              <td className="numeric-cell">
                <input
                  type="number"
                  min={0}
                  max={50}
                  aria-label={`Copias de etiqueta para ${item.code}`}
                  value={copies[item.id] ?? 0}
                  style={{ width: 84, textAlign: 'right' }}
                  onChange={(event) => setItemCopies(item.id, Number(event.target.value))}
                />
              </td>
            </tr>)}
          </tbody>
        </table>
      </div>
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
