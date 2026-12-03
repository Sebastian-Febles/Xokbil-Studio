// Reglas del dibujo de la prenda, separadas de React para probarlas con `node --test`.
// El componente `Garment` solo traduce estos valores a SVG.
import { embroideryZoneLabels, embroideryZones, groupWidth, type EmbroideryZone } from '../domain/orders.ts'

export { embroideryZoneLabels, embroideryZones, type EmbroideryZone }
export type Point = readonly [number, number]
export type Tone = { fill: string; line: string; linen: boolean }
export type ThreadTone = { fill: string; line: string }
export type Placement = 'left' | 'right' | 'back'
export type MotifKind = 'greca' | 'colibri' | 'flor'
type ZoneView = { garment: string; collar: string; sleeve: string; pockets: string }
export type EmbroideryArea = {
  x: number; y: number; width: number; height: number; horizontal: boolean; mirrorOf?: EmbroideryZone
}

const hexColorPattern = /^#[0-9A-Fa-f]{6}$/

function darkenHex(hex: string, factor = 0.66) {
  const value = Number.parseInt(hex.slice(1), 16)
  const channel = (shift: number) => Math.max(0, Math.min(255, Math.round(((value >> shift) & 255) * factor)))
    .toString(16).padStart(2, '0')
  return `#${channel(16)}${channel(8)}${channel(0)}`
}

/** Extremo exterior e interior de la manga izquierda; la derecha se dibuja en espejo. */
const sleeveEnds: Record<string, readonly [Point, Point]> = {
  Larga: [[38, 226], [64, 232]],
  'Tres cuartos': [[46, 178], [73, 186]],
  Corta: [[57, 112], [83, 126]],
}

export function sleeveShape(sleeve: string) {
  const [outer, inner] = sleeveEnds[sleeve] ?? sleeveEnds.Larga
  const offset = sleeve === 'Corta' ? 7 : sleeve === 'Tres cuartos' ? 10 : 14
  const outerCuff = outer[0] + (60 - outer[0]) * offset / (outer[1] - 70)
  const innerCuff = inner[0] + (92 - inner[0]) * offset / (inner[1] - 118)
  const cuff = `M${outerCuff} ${outer[1] - offset}L${innerCuff} ${inner[1] - offset}`
  return {
    outer, inner,
    path: `M88 54C76 57 66 62 60 70L${outer[0]} ${outer[1]}L${inner[0]} ${inner[1]}L92 118Z`,
    cuff,
    cuffBand: `${cuff}L${inner.join(' ')}L${outer.join(' ')}Z`,
    cuffButton: [inner[0] - 5, inner[1] - offset / 2] as Point,
  }
}

/** Silueta según la prenda: la guayamisa lleva faldón curvo, las demás bajo recto. */
export function garmentShape(garment: string, back: boolean) {
  const shirtTail = garment === 'Guayamisa'
  const hemSide = shirtTail ? 256 : 268
  const hem = shirtTail ? 'L90 256C110 280 190 280 210 256' : 'L90 268H210'
  return {
    hemSide,
    hemCenter: shirtTail ? 274 : 268,
    body: `M128 40L88 54Q88 81 92 118Q94 169 92 211${hem}L208 211Q206 169 208 118Q212 81 212 54L172 40Q150 ${back ? 45 : 59} 128 40Z`,
    slits: garment === 'Guayabera tradicional',
    buttons: !back && garment !== 'Filipina',
  }
}

export function pocketLayout(pockets: string) {
  return { chest: pockets === 'Dos bolsas' || pockets === 'Cuatro bolsas', lower: pockets === 'Cuatro bolsas' }
}

export function pocketAreas(pockets: string) {
  const layout = pocketLayout(pockets)
  return [
    ...(layout.chest ? [{ x: 100, y: 102, width: 27, height: 33 }, { x: 173, y: 102, width: 27, height: 33 }] : []),
    ...(layout.lower ? [{ x: 98, y: 184, width: 29, height: 38 }, { x: 173, y: 184, width: 29, height: 38 }] : []),
  ]
}

export function collarPieces(garment: string, collar: string, back: boolean) {
  const mao = garment === 'Filipina' || collar === 'Mao'
  const french = collar === 'Francés' && !mao
  const band = back
    ? `M124 40Q150 24 176 40L${french ? 172 : 174} ${mao ? 53 : 49}Q150 ${mao ? 42 : 36} ${french ? 128 : 126} ${mao ? 53 : 49}Z`
    : mao
      ? 'M124 40Q150 25 176 40L173 53Q164 47 153 49V58H147V49Q136 47 127 53Z'
      : 'M124 40Q150 26 176 40L172 48Q150 37 128 48Z'
  if (back || mao) return [band]
  const tip = french ? [120, 61] : [138, 69]
  return [
    band,
    `M125 40Q133 43 149 51L${tip.join(' ')}Q123 50 125 40Z`,
    `M175 40Q167 43 151 51L${300 - tip[0]} ${tip[1]}Q177 50 175 40Z`,
  ]
}

/** Izquierda y derecha se entienden desde quien lleva puesta la prenda. */
export function zoneArea(zone: EmbroideryZone, view: ZoneView, back: boolean): EmbroideryArea[] | undefined {
  const { hemSide, hemCenter } = garmentShape(view.garment, back)
  switch (zone) {
    case 'front-left-strip':
      return back ? undefined : [{ x: 157, y: 75, width: 14, height: hemSide - 80, horizontal: false }]
    case 'front-right-strip':
      return back ? undefined : [{ x: 129, y: 75, width: 14, height: hemSide - 80, horizontal: false, mirrorOf: 'front-left-strip' }]
    case 'chest-left':
      return back ? undefined : [{ x: 173, y: 78, width: 26, height: 23, horizontal: false }]
    case 'chest-right':
      return back ? undefined : [{ x: 101, y: 78, width: 26, height: 23, horizontal: false, mirrorOf: 'chest-left' }]
    case 'collar': {
      const mao = view.garment === 'Filipina' || view.collar === 'Mao'
      return [{ x: 128, y: back ? 34 : 36, width: 44, height: mao ? 15 : 12, horizontal: true }]
    }
    case 'cuffs': {
      const { outer, inner } = sleeveShape(view.sleeve)
      const height = inner[1] - outer[1] + 4
      const width = inner[0] - outer[0] - 6
      const x = outer[0] + 3
      return [
        { x, y: outer[1] - 6, width, height, horizontal: true },
        { x: 300 - x - width, y: outer[1] - 6, width, height, horizontal: true },
      ]
    }
    case 'pockets':
      return back ? undefined : pocketAreas(view.pockets).map(({ x, y, width, height }) =>
        ({ x: x + 3, y: y + 9, width: width - 6, height: height - 12, horizontal: false }))
    case 'back-yoke':
      return back ? [{ x: 104, y: 71, width: 92, height: 13, horizontal: true }] : undefined
    case 'back-center':
      return back ? [{ x: 132, y: 94, width: 36, height: hemCenter - 101, horizontal: false }] : undefined
  }
}

export function stripRepeats(zoneLengthUnits: number, designLengthUnits: number): number {
  if (!Number.isFinite(zoneLengthUnits) || !Number.isFinite(designLengthUnits) || designLengthUnits <= 0) return 1
  return Math.max(1, Math.min(20, Math.floor(zoneLengthUnits / designLengthUnits)))
}

export function fabricTone(name = '', colorHex?: string): Tone {
  const n = name.toLowerCase()
  const linen = /lino|linen/.test(n)
  if (colorHex && hexColorPattern.test(colorHex)) {
    return { fill: colorHex, line: darkenHex(colorHex, 0.72), linen }
  }
  if (/negr/.test(n)) return { fill: '#3e403f', line: '#1d1f1e', linen }
  if (/azul|marino/.test(n)) return { fill: '#cddbe8', line: '#6e88a1', linen }
  if (/verde/.test(n)) return { fill: '#d5e3d3', line: '#6f8f73', linen }
  if (/rosa/.test(n)) return { fill: '#f2dcdc', line: '#b08585', linen }
  if (/gris/.test(n)) return { fill: '#dcdcd8', line: '#8f8f89', linen }
  if (/blanc/.test(n)) return { fill: '#fcfbf7', line: '#b1a790', linen }
  if (/natural|crudo/.test(n)) return { fill: '#e7d9bf', line: '#a28a64', linen }
  return { fill: '#f4e9d4', line: '#a98a61', linen }
}

export function threadTone(name = '', colorHex?: string): ThreadTone {
  if (colorHex && hexColorPattern.test(colorHex)) {
    return { fill: colorHex, line: darkenHex(colorHex, 0.65) }
  }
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
