// Emblema de Xokbil dibujado como punto de cruz: un rombo escalonado con una flor de ocho pétalos.
// Cada celda es una puntada; "order" (0 a 1) indica cuándo se borda dentro de su grupo en la animación.

export type EmblemCellKind = 'band' | 'petal' | 'core'

export type EmblemCell = {
  readonly x: number
  readonly y: number
  readonly kind: EmblemCellKind
  readonly order: number
}

/** Radio de la cuadrícula: las celdas van de -EMBLEM_RADIUS a EMBLEM_RADIUS en cada eje. */
export const EMBLEM_RADIUS = 17

/**
 * Medio pétalo junto al eje vertical, inclinado unos 22°. Al reflejarlo y girarlo 90° salen
 * ocho pétalos en pares en V, como la flor del logotipo.
 */
const HALF_PETAL: readonly (readonly [number, number])[] = [
  [1, -2],
  [1, -3], [2, -3],
  [1, -4], [2, -4],
  [1, -5], [2, -5], [3, -5],
  [2, -6], [3, -6],
  [2, -7], [3, -7], [4, -7],
  [2, -8], [4, -8],
]

const CORE: readonly (readonly [number, number])[] = [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]

function rotations([x, y]: readonly [number, number]): [number, number][] {
  // Giros de 90° en sentido horario: (x, y) → (-y, x).
  return [[x, y], [-y, x], [-x, -y], [y, -x]]
}

/** Ángulo de 0 a 1 medido desde arriba en sentido horario. */
function clockwiseTurn(x: number, y: number): number {
  const angle = Math.atan2(x, -y)
  return (angle < 0 ? angle + Math.PI * 2 : angle) / (Math.PI * 2)
}

function isBand(x: number, y: number): boolean {
  const distance = Math.abs(x) + Math.abs(y)
  if (distance >= 14 && distance <= 16) return true
  // Escalones exteriores alternados, como el borde del logotipo.
  return distance === 17 && Math.min(Math.abs(x), Math.abs(y)) % 2 === 1
}

function buildEmblemCells(): EmblemCell[] {
  const cells = new Map<string, Omit<EmblemCell, 'order'> & { rank: number }>()
  const add = (x: number, y: number, kind: EmblemCellKind, rank: number) => {
    const key = `${x},${y}`
    if (!cells.has(key)) cells.set(key, { x: x === 0 ? 0 : x, y: y === 0 ? 0 : y, kind, rank })
  }

  for (const [x, y] of CORE) add(x, y, 'core', Math.hypot(x, y))
  for (const [px, py] of HALF_PETAL) {
    for (const [x, y] of [...rotations([px, py]), ...rotations([-px, py])]) add(x, y, 'petal', Math.hypot(x, y))
  }
  for (let y = -EMBLEM_RADIUS; y <= EMBLEM_RADIUS; y += 1) {
    for (let x = -EMBLEM_RADIUS; x <= EMBLEM_RADIUS; x += 1) {
      if (isBand(x, y)) add(x, y, 'band', clockwiseTurn(x, y))
    }
  }

  const list = [...cells.values()]
  const ranges = new Map<EmblemCellKind, { min: number; max: number }>()
  for (const cell of list) {
    const range = ranges.get(cell.kind) ?? { min: Infinity, max: -Infinity }
    ranges.set(cell.kind, { min: Math.min(range.min, cell.rank), max: Math.max(range.max, cell.rank) })
  }

  return list.map(({ rank, ...cell }) => {
    const range = ranges.get(cell.kind)!
    const span = range.max - range.min
    const order = span > 0 ? (rank - range.min) / span : 0
    return { ...cell, order: Math.round(order * 1000) / 1000 }
  })
}

export const EMBLEM_CELLS: readonly EmblemCell[] = buildEmblemCells()

export const INTRO_SESSION_KEY = 'xokbil-intro-visto'

/** El intro se muestra una vez por sesión y nunca con movimiento reducido. */
export function shouldPlayIntro(alreadySeen: boolean, reducedMotion: boolean): boolean {
  return !alreadySeen && !reducedMotion
}

/** Avance de 0 a 1 de una sección fija mientras se recorre con el scroll. */
export function scrollSectionProgress(top: number, height: number, viewportHeight: number): number {
  const travel = height - viewportHeight
  if (!Number.isFinite(top) || !Number.isFinite(travel) || travel <= 0) return top <= 0 ? 1 : 0
  return Math.min(1, Math.max(0, -top / travel))
}

/** Momentos del bordado por scroll: centro, pétalos y rombo. */
export const SHOWCASE_STEP_LIMITS = [0.26, 0.56] as const

export function showcaseStep(progress: number): 0 | 1 | 2 {
  if (!(progress >= SHOWCASE_STEP_LIMITS[0])) return 0
  return progress >= SHOWCASE_STEP_LIMITS[1] ? 2 : 1
}
