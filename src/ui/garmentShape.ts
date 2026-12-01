// Reglas del dibujo de la prenda, separadas de React para probarlas con `node --test`.
// El componente `Garment` solo traduce estos valores a SVG.
import { groupWidth } from '../domain/orders.ts'

export type Point = readonly [number, number]
export type Tone = { fill: string; line: string; linen: boolean }
export type ThreadTone = { fill: string; line: string }
export type Placement = 'left' | 'right' | 'back'
export type MotifKind = 'greca' | 'colibri' | 'flor'

/** Extremo exterior e interior de la manga izquierda; la derecha se dibuja en espejo. */
const sleeveEnds: Record<string, readonly [Point, Point]> = {
  Larga: [[38, 226], [64, 232]],
  'Tres cuartos': [[46, 178], [73, 186]],
  Corta: [[57, 112], [83, 126]],
}

export function sleeveShape(sleeve: string) {
  const [outer, inner] = sleeveEnds[sleeve] ?? sleeveEnds.Larga
  const offset = sleeve === 'Corta' ? 7 : sleeve === 'Tres cuartos' ? 10 : 14
  return {
    outer, inner,
    path: `M88 54C76 57 66 62 60 70L${outer[0]} ${outer[1]}L${inner[0]} ${inner[1]}L92 118Z`,
    cuff: `M${outer[0] + 2} ${outer[1] - offset}L${inner[0] + 2} ${inner[1] - offset}`,
  }
}

/** Silueta según la prenda: la guayamisa lleva faldón curvo, las demás bajo recto. */
export function garmentShape(garment: string, back: boolean) {
  const shirtTail = garment === 'Guayamisa'
  const hemSide = shirtTail ? 256 : 268
  const hem = shirtTail ? 'L90 256C110 279 190 279 210 256' : 'L90 268Q150 274 210 268'
  return {
    hemSide,
    hemCenter: shirtTail ? 274 : 271,
    body: `M128 40L88 54L92 118${hem}L208 118L212 54L172 40Q150 ${back ? 45 : 55} 128 40Z`,
    slits: garment === 'Guayabera tradicional',
    buttons: !back && garment !== 'Filipina',
  }
}

export function pocketLayout(pockets: string) {
  return { chest: pockets === 'Dos bolsas' || pockets === 'Cuatro bolsas', lower: pockets === 'Cuatro bolsas' }
}

export function fabricTone(name = ''): Tone {
  const n = name.toLowerCase()
  const linen = /lino|linen/.test(n)
  if (/negr/.test(n)) return { fill: '#3e403f', line: '#1d1f1e', linen }
  if (/azul|marino/.test(n)) return { fill: '#cddbe8', line: '#6e88a1', linen }
  if (/verde/.test(n)) return { fill: '#d5e3d3', line: '#6f8f73', linen }
  if (/rosa/.test(n)) return { fill: '#f2dcdc', line: '#b08585', linen }
  if (/gris/.test(n)) return { fill: '#dcdcd8', line: '#8f8f89', linen }
  if (/blanc/.test(n)) return { fill: '#fcfbf7', line: '#b1a790', linen }
  if (/natural|crudo/.test(n)) return { fill: '#e7d9bf', line: '#a28a64', linen }
  return { fill: '#f4e9d4', line: '#a98a61', linen }
}

export function threadTone(name = ''): ThreadTone {
  const n = name.toLowerCase()
  if (/azul/.test(n)) return { fill: '#2f5f8f', line: '#1d3f61' }
  if (/verde/.test(n)) return { fill: '#3c7a4f', line: '#255234' }
  if (/marfil|blanc|crema/.test(n)) return { fill: '#f3ead2', line: '#9a835a' }
  if (/roj/.test(n)) return { fill: '#b13b33', line: '#7a221c' }
  if (/negr/.test(n)) return { fill: '#2b2b2b', line: '#111' }
  if (/oro|dorad/.test(n)) return { fill: '#c49b3d', line: '#86671f' }
  if (/rosa/.test(n)) return { fill: '#cf7a93', line: '#8f4a5e' }
  if (/morad|lila/.test(n)) return { fill: '#6e4f90', line: '#47305f' }
  return { fill: '#4c6f75', line: '#30494d' }
}

export function motifKind(design = ''): MotifKind {
  const n = design.toLowerCase()
  return n.includes('greca') ? 'greca' : n.includes('colibr') ? 'colibri' : 'flor'
}

/** Posición del bordado en la cara visible, o `undefined` si queda en la otra cara. */
export function motifSpot(placement: Placement | undefined, back: boolean) {
  if (!placement || (placement === 'back') !== back) return undefined
  return { left: { x: 185, y: 88, scale: 1 }, right: { x: 115, y: 88, scale: 1 }, back: { x: 150, y: 132, scale: 2 } }[placement]
}

/**
 * Escala de la ilustración: del hombro (y = 54) al bajo (y = 268) hay unos 75 cm de una guayabera talla 40,
 * así que 1 cm equivale a 2.85 unidades del dibujo.
 */
export const garmentUnitsPerCm = 2.85

export type DstPlacement = {
  /** Esquina superior izquierda del diseño en el dibujo. */
  x: number; y: number
  /** Escala de las coordenadas del DST (décimas de mm) a unidades del dibujo. */
  scale: number
  width: number; height: number
  /** Tira larga que corre a lo largo del frente o la espalda, como las de la pechera de una guayabera. */
  strip: boolean
  /** Zona a la que acerca el zoom: cuadrado con esquina en (x, y) y lado `size`. */
  focus: { x: number; y: number; size: number }
}

/**
 * Dónde va el DST real sobre la ilustración, a su tamaño. Las tiras largas bajan desde el canesú junto a la botonadura
 * (o al centro de la espalda); los diseños chicos se centran en el pecho o la espalda. `undefined` si va en la otra cara.
 */
export function dstPlacement(size: { widthMm: number; heightMm: number }, placement: Placement | undefined, back: boolean):
  DstPlacement | undefined {
  const spot = motifSpot(placement, back)
  if (!spot || !placement) return undefined
  const width = size.widthMm / 10 * garmentUnitsPerCm
  const height = size.heightMm / 10 * garmentUnitsPerCm
  const scale = garmentUnitsPerCm / 100
  const strip = size.heightMm > size.widthMm * 5 && size.heightMm > 150
  if (strip) {
    const x = placement === 'left' ? 160 : placement === 'right' ? 140 - width : 150 - width / 2
    const y = back ? 92 : 77
    const focusSize = Math.max(60, width * 4)
    return { x, y, scale, width, height, strip, focus: { x: x + width / 2 - focusSize / 2, y: y - 8, size: focusSize } }
  }
  const focusSize = Math.max(40, Math.max(width, height) * 2.5)
  return {
    x: spot.x - width / 2, y: spot.y - height / 2, scale, width, height, strip,
    focus: { x: spot.x - focusSize / 2, y: spot.y - focusSize / 2, size: focusSize },
  }
}

/** Coordenadas x de cada alforza de un grupo centrado en `center`. Se dibujan hasta 16. */
export function pleatPositions(center: number, count: number, width: number, gap: number) {
  const lines = Math.min(Math.floor(count), 16)
  if (lines < 1) return []
  if (lines === 1) return [center]
  // El ancho sigue las medidas capturadas, con una separación mínima para que cada alforza se distinga.
  const span = Math.min(30, Math.max((lines - 1) * 2.4, groupWidth(count, width, gap) * 1.7))
  return Array.from({ length: lines }, (_, index) => center - span / 2 + index * span / (lines - 1))
}

/** Número para el dibujo; un valor vacío o inválido se dibuja como cero. */
export function drawingNumber(value: string) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : 0
}
