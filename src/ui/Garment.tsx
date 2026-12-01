import { useId, useMemo } from 'react'
import { dstSvg, type DstDesign } from '../domain/dst'
import { blockColor } from './DstPreview'
import {
  dstPlacement, fabricTone, garmentShape, motifKind, motifSpot, pleatPositions, pocketLayout, sleeveShape, threadTone,
  type Placement, type ThreadTone, type Tone,
} from './garmentShape'

// Ilustración paramétrica de la prenda del configurador. Las reglas están en `garmentShape.ts`.
// Las piezas que cambian se vuelven a montar con `key` para animarse (ver `.garment-*` en styles.css).

export type GarmentView = {
  back: boolean
  garment: string
  collar: string
  sleeve: string
  pockets: string
  frontPleats: number
  backPleats: number
  pleatWidth: number
  pleatGap: number
  fabric?: string
  thread?: string
  design?: string
  placement?: Placement
  /** DST real del bordado: si está, se dibuja a su tamaño en lugar de la figura genérica. */
  dst?: DstDesign
  /** Color de cada bloque del DST, según los hilos elegidos. */
  dstColors?: readonly (string | undefined)[]
  /** Acerca la vista a la zona del bordado. */
  zoom?: boolean
}

function Motif({ design, tone }: { design?: string; tone: ThreadTone }) {
  const kind = motifKind(design)
  if (kind === 'greca') {
    return <g fill="none" stroke={tone.fill} strokeWidth="2.2" strokeLinecap="square">
      <path d="M-14 7H-2V-5H-10V3H-6V-1M2 7H14V-5H6V3H10V-1" />
    </g>
  }
  if (kind === 'colibri') {
    return <g fill={tone.fill} stroke={tone.line} strokeWidth=".6" strokeLinejoin="round">
      <path d="M-9 2C-4-4 4-5 8-2L15-3 8 1C4 5-3 6-9 2Z" />
      <path d="M-1-2C-4-10-10-12-13-11-9-6-6-3-1-1Z" />
      <path d="M-9 2-15 7-12 1-16-1Z" />
      <circle cx="17" cy="-7" r="2.4" />
      <path d="M17-4.5V3" fill="none" />
    </g>
  }
  return <g fill={tone.fill} stroke={tone.line} strokeWidth=".6">
    {[0, 72, 144, 216, 288].map((angle) => <ellipse key={angle} cx="0" cy="-5.2" rx="2.9" ry="5" transform={`rotate(${angle})`} />)}
    <circle r="2.3" fill="#e2b04a" />
    <path d="M2 9C7 8 10 11 11 14 7 14 4 12 2 9ZM-2 9C-7 8-10 11-11 14-7 14-4 12-2 9Z" />
  </g>
}

function Pleats({ positions, top, bottom, tone }: { positions: number[]; top: number; bottom: number; tone: Tone }) {
  return <g>
    {positions.map((x, index) => <g key={index}>
      <line className="garment-pleat" x1={x} y1={top} x2={x} y2={bottom} pathLength={1}
        stroke={tone.line} strokeWidth=".9" style={{ animationDelay: `${index * 25}ms` }} />
      <line className="garment-pleat" x1={x + .9} y1={top} x2={x + .9} y2={bottom} pathLength={1}
        stroke="#fff" strokeOpacity=".7" strokeWidth=".6" style={{ animationDelay: `${index * 25}ms` }} />
    </g>)}
  </g>
}

function Pocket({ x, y, w, h, tone }: { x: number; y: number; w: number; h: number; tone: Tone }) {
  return <g>
    <rect className="garment-fabric" x={x} y={y} width={w} height={h} rx="2" style={{ fill: tone.fill, stroke: tone.line }} strokeWidth="1.2" />
    <path d={`M${x + 2.5} ${y + h - 2.5}H${x + w - 2.5}`} stroke={tone.line} strokeWidth=".6" strokeDasharray="1.6 1.4" />
  </g>
}

function Flap({ x, y, w, tone }: { x: number; y: number; w: number; tone: Tone }) {
  return <g>
    <path className="garment-fabric" d={`M${x} ${y}H${x + w}V${y + 9}L${x + w / 2} ${y + 15}L${x} ${y + 9}Z`}
      style={{ fill: tone.fill, stroke: tone.line }} strokeWidth="1.2" />
    <circle cx={x + w / 2} cy={y + 10} r="1.9" fill="#fffdf6" stroke={tone.line} strokeWidth=".8" />
  </g>
}

const chestPockets = [{ x: 100, y: 100, w: 30, h: 30 }, { x: 170, y: 100, w: 30, h: 30 }]
const lowerPockets = [{ x: 98, y: 184, w: 34, h: 38 }, { x: 168, y: 184, w: 34, h: 38 }]

export function Garment(view: GarmentView) {
  const { back, garment, collar, sleeve, pockets } = view
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const tone = fabricTone(view.fabric)
  const shape = garmentShape(garment, back)
  const sleeveLine = sleeveShape(sleeve)
  const layout = pocketLayout(pockets)
  const shownPockets = back ? [] : [...(layout.chest ? chestPockets : []), ...(layout.lower ? lowerPockets : [])]
  const spot = view.design ? motifSpot(view.placement, back) : undefined
  const dstSpot = view.design && view.dst ? dstPlacement(view.dst, view.placement, back) : undefined
  const dstPaths = useMemo(() => view.dst ? dstSvg(view.dst, 0).paths : [], [view.dst])
  const viewBox = view.zoom && dstSpot
    ? `${dstSpot.focus.x} ${dstSpot.focus.y} ${dstSpot.focus.size} ${dstSpot.focus.size}`
    : '0 0 300 300'
  // El bordado real: contorno oscuro y encima el color de cada bloque. El grosor no cambia con la escala.
  const embroidery = dstSpot && <g clipPath={`url(#${id}-body)`}>
    <g transform={`translate(${dstSpot.x} ${dstSpot.y}) scale(${dstSpot.scale})`} className="garment-dst">
      {dstPaths.map((d, index) => <path key={`outline-${index}`} d={d} stroke="rgb(29 48 42 / .35)"
        strokeWidth={view.zoom ? 2.4 : 1.2} vectorEffect="non-scaling-stroke" />)}
      {dstPaths.map((d, index) => <path key={index} d={d} stroke={blockColor(index, view.dstColors)}
        strokeWidth={view.zoom ? 1.3 : .7} vectorEffect="non-scaling-stroke" />)}
    </g>
  </g>
  const pleatCount = back ? view.backPleats : view.frontPleats
  const fabricStyle = { fill: tone.fill, stroke: tone.line }
  const mao = collar === 'Mao'

  return <svg className="garment" aria-hidden="true" viewBox={viewBox} fill="none" strokeLinejoin="round" strokeLinecap="round"
    data-zoom={view.zoom && dstSpot ? '' : undefined}>
    <defs>
      <clipPath id={`${id}-body`}><path d={shape.body} /></clipPath>
      <pattern id={`${id}-slub`} width="18" height="9" patternUnits="userSpaceOnUse">
        <path d="M1 2h6M10 5h5M3 8h3M12 1h2" stroke={tone.line} strokeOpacity=".18" strokeWidth=".7" />
      </pattern>
    </defs>
    <path d="M0 250h300M0 200h300M0 150h300M0 100h300M0 50h300M50 0v300M100 0v300M150 0v300M200 0v300M250 0v300" stroke="currentColor" opacity=".12" />
    <ellipse cx="150" cy="286" rx="74" ry="6" fill="#1d302a" opacity=".08" />
    <path d="M150 36V24C150 16 158 12 163 17" stroke="#8a6a45" strokeWidth="2.6" />

    <g key={back ? 'back' : 'front'} className="garment-face">
      <g key={sleeve} className="garment-sleeves">
        {[false, true].map((mirrored) => <g key={String(mirrored)} transform={mirrored ? 'translate(300 0) scale(-1 1)' : undefined}>
          <path className="garment-fabric" d={sleeveLine.path} style={fabricStyle} strokeWidth="1.6" />
          {tone.linen && <path d={sleeveLine.path} fill={`url(#${id}-slub)`} />}
          <path d={sleeveLine.cuff} stroke={tone.line} strokeWidth="1.2" />
          <path d="M60 70Q74 92 92 118" stroke={tone.line} strokeOpacity=".35" strokeWidth=".8" />
        </g>)}
      </g>

      <path className="garment-fabric" d={shape.body} style={fabricStyle} strokeWidth="1.6" />
      {tone.linen && <path d={shape.body} fill={`url(#${id}-slub)`} />}

      {back
        ? <path d="M90 80Q150 101 210 80" stroke={tone.line} strokeWidth="1.2" />
        : <>
          <path d="M89 74Q115 70 141 74M159 74Q185 70 211 74" stroke={tone.line} strokeWidth="1.2" />
          <path d={`M143 51V${shape.hemCenter - 2}M157 51V${shape.hemCenter - 2}`} stroke={tone.line} strokeWidth="1" />
        </>}
      {shape.buttons && [64, 94, 124, 154, 184, 214, 244].map((y) =>
        <circle key={y} cx="150" cy={y} r="2.2" fill="#fffdf6" stroke={tone.line} strokeWidth=".8" />)}

      {shape.slits && <g stroke={tone.line} strokeWidth="1">
        <path d={`M97 ${shape.hemSide}V252M203 ${shape.hemSide}V252`} />
        <circle cx="97" cy="250" r="1.7" fill="#fffdf6" /><circle cx="203" cy="250" r="1.7" fill="#fffdf6" />
      </g>}

      {/* Las tiras van cosidas al delantero y las bolsas quedan encima. */}
      {dstSpot?.strip && embroidery}

      <g key={pockets} className="garment-pop">
        {shownPockets.map((pocket) => <Pocket key={`${pocket.x}-${pocket.y}`} {...pocket} tone={tone} />)}
      </g>

      <g key={`${back}-${pleatCount}-${view.pleatWidth}-${view.pleatGap}`}>
        {[back ? 114 : 121, back ? 186 : 179].map((center) =>
          <Pleats key={center} positions={pleatPositions(center, pleatCount, view.pleatWidth, view.pleatGap)}
            top={back ? 92 : 77} bottom={shape.hemSide - 6} tone={tone} />)}
      </g>

      <g key={`flaps-${pockets}`} className="garment-pop">
        {shownPockets.map((pocket) => <Flap key={`${pocket.x}-${pocket.y}`} x={pocket.x} y={pocket.y} w={pocket.w} tone={tone} />)}
      </g>

      <g key={`collar-${collar}`} className="garment-pop">
        {back || mao
          ? <path className="garment-fabric" d={`M126 40Q150 30 174 40L172 ${mao ? 50 : 47}Q150 ${mao ? 42 : 40} 128 ${mao ? 50 : 47}Z`}
            style={fabricStyle} strokeWidth="1.4" />
          : <>
            <path className="garment-fabric" d="M126 40Q150 30 174 40L171 44Q150 36 129 44Z" style={fabricStyle} strokeWidth="1.4" />
            <path className="garment-fabric" d={collar === 'Francés' ? 'M127 39L122 61L150 52Z' : 'M127 39L139 67L150 52Z'} style={fabricStyle} strokeWidth="1.4" />
            <path className="garment-fabric" d={collar === 'Francés' ? 'M173 39L178 61L150 52Z' : 'M173 39L161 67L150 52Z'} style={fabricStyle} strokeWidth="1.4" />
          </>}
      </g>

      {dstSpot && !dstSpot.strip && embroidery}
      {spot && !dstSpot && <g transform={`translate(${spot.x} ${spot.y}) scale(${spot.scale})`}>
        <g key={`${view.design}-${view.placement}-${view.thread}`} className="garment-pop">
          <Motif design={view.design} tone={threadTone(view.thread)} />
        </g>
      </g>}
    </g>
  </svg>
}
