import type { CSSProperties } from 'react'
import { EMBLEM_CELLS, EMBLEM_RADIUS } from '../domain/emblem'

const SIZE = EMBLEM_RADIUS * 2 + 1
const VIEW_BOX = `${-EMBLEM_RADIUS - 0.5} ${-EMBLEM_RADIUS - 0.5} ${SIZE} ${SIZE}`

/**
 * Emblema de Xokbil en punto de cruz. Con stitch=true cada puntada aparece en orden
 * (primero el centro, luego la flor y al final el rombo), controlado por CSS.
 */
export function XokbilEmblem({
  className = '',
  label,
  stitch = false,
}: {
  className?: string
  label?: string
  stitch?: boolean
}) {
  return <svg
    className={`xok-emblem ${className}`.trim()}
    viewBox={VIEW_BOX}
    role={label ? 'img' : undefined}
    aria-label={label}
    aria-hidden={label ? undefined : true}
    data-stitch={stitch ? 'true' : undefined}
    focusable="false"
  >
    {EMBLEM_CELLS.map(({ x, y, kind, order }) => <rect
      key={`${x},${y}`}
      className={`xok-emblem-cell is-${kind}`}
      x={x - 0.52}
      y={y - 0.52}
      width={1.04}
      height={1.04}
      style={{ '--o': order } as CSSProperties}
    />)}
  </svg>
}

/** Emblema y nombre en vector: nítido a cualquier tamaño y legible en tema claro u oscuro. */
export function XokbilLockup({ className = '' }: { className?: string }) {
  return <span className={`xok-lockup ${className}`.trim()}>
    <XokbilEmblem />
    <span className="xok-lockup-name">Xokbil Studio</span>
  </span>
}
