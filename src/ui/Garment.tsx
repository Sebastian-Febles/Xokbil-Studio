import { useId, useMemo } from 'react'
import { dstSvg, type DstDesign } from '../domain/dst'
import { blockColor } from './DstPreview'
import {
  collarPieces, dstPlacement, fabricTone, garmentShape, garmentUnitsPerCm, motifKind, motifSpot, pleatPositions,
  pocketAreas, sleeveShape, threadTone, zoneArea, type EmbroideryArea, type EmbroideryZone, type Placement,
  type ThreadTone, type Tone,
} from './garmentShape'

// Ilustración paramétrica de la prenda del configurador. Las reglas están en `garmentShape.ts`.
// Las piezas que cambian se vuelven a montar con `key` para animarse (ver `.garment-*` en styles.css).

export type GarmentZoomZone = 'chest' | 'collar' | EmbroideryZone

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
  fabricColor?: string
  thread?: string
  design?: string
  placement?: Placement
  /** DST real del bordado: si está, se dibuja a su tamaño en lugar de la figura genérica. */
  dst?: DstDesign
  /** Color de cada bloque del DST, según los hilos elegidos. */
  dstColors?: readonly (string | undefined)[]
  /** Acerca la vista a la zona del bordado. */
  zoom?: boolean
  /** Zona específica a la que se acerca la vista (pechera, cuello o cualquier zona). */
  zoomZone?: GarmentZoomZone
  /** Desactiva animaciones de entrada (por ejemplo en tarjetas de inventario o impresión). */
  animated?: boolean
  embroideries?: {
    zone: EmbroideryZone
    dst?: DstDesign
    colors: (string | undefined)[]
    repeat: number
    mirror: boolean
    fallbackDesign?: string
    fallbackThread?: string
  }[]
}

type ZoneEmbroidery = NonNullable<GarmentView['embroideries']>[number]
const mirrorSleeve = 'translate(300 0) scale(-1 1)'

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

function Button({ x, y, radius = 2.1, paint }: { x: number; y: number; radius?: number; paint: string }) {
  return <g>
    <circle cx={x + .45} cy={y + .65} r={radius + .25} fill="#24170f" opacity=".18" />
    <circle cx={x} cy={y} r={radius} fill={paint} stroke="#65543f" strokeOpacity=".75" strokeWidth=".55" />
    <path d={`M${x - .45} ${y}h.9`} stroke="#665740" strokeWidth=".55" />
  </g>
}

function Pocket({ x, y, width: w, height: h, tone, paint, button }: ReturnType<typeof pocketAreas>[number] & {
  tone: Tone; paint: string; button: string
}) {
  const shape = `M${x} ${y}H${x + w}V${y + h - 4}l-4 4H${x + 4}l-4-4Z`
  return <g>
    <path d={shape} transform="translate(1 1.2)" fill="#2d2117" opacity=".15" />
    <path className="garment-fabric" d={shape} style={{ fill: paint, stroke: tone.line }} strokeWidth=".9" />
    <path d={`M${x + 2} ${y + 8}v${h - 13}l3 3h${w - 10}l3-3V${y + 8}`}
      stroke={tone.line} strokeWidth=".65" strokeDasharray="1.5 1.25" />
    <path d={`M${x + w / 2 - 1} ${y + 9}v${h - 13}m2-1V${y + 9}`}
      stroke={tone.line} strokeOpacity=".58" strokeWidth=".7" />
    <path d={`M${x} ${y + 6}Q${x + w / 2} ${y + 10} ${x + w} ${y + 6}`} stroke={tone.line} strokeWidth=".8" />
    <Button x={x + w / 2} y={y + 4.5} radius={1.65} paint={button} />
  </g>
}

function Stitches({ paths, colors, zoom }: { paths: string[]; colors?: readonly (string | undefined)[]; zoom?: boolean }) {
  return <>
    {paths.map((d, index) => <path key={`outline-${index}`} d={d} stroke="#182119" strokeOpacity=".27"
      strokeWidth={zoom ? 2.2 : 1} vectorEffect="non-scaling-stroke" />)}
    {paths.map((d, index) => <path key={index} d={d} stroke={blockColor(index, colors)}
      strokeWidth={zoom ? 1.25 : .66} vectorEffect="non-scaling-stroke" />)}
  </>
}

function ZoneStitches({ area, index, id, garmentId, item }: {
  area: EmbroideryArea; index: number; id: string; garmentId: string; item: ZoneEmbroidery
}) {
  const { x, y, width, height, horizontal } = area
  const repeat = Number.isFinite(item.repeat) ? Math.max(1, Math.min(20, Math.floor(item.repeat))) : 1
  const dx = item.dst ? (item.dst.bounds.maxX - item.dst.bounds.minX) : 38
  const dy = item.dst ? (item.dst.bounds.maxY - item.dst.bounds.minY) : 32
  const slotWidth = horizontal ? width / repeat : width
  const slotHeight = horizontal ? height : height / repeat
  const scale = Math.min((slotWidth * .96) / Math.max(1, horizontal ? dy : dx),
    (slotHeight * .96) / Math.max(1, horizontal ? dx : dy), item.dst ? garmentUnitsPerCm / 100 : 1.2)
  const areaId = `${id}-area-${index}`
  const outline = item.zone === 'collar' ? 'collar' : item.zone === 'cuffs' ? 'cuffs' : 'body'
  return <g className="garment-dst" data-embroidery-zone={item.zone} clipPath={`url(#${garmentId}-${outline})`}>
    <clipPath id={areaId}><rect x={x} y={y} width={width} height={height} /></clipPath>
    <g clipPath={`url(#${areaId})`}>
      {Array.from({ length: repeat }, (_, position) => {
        const cx = x + slotWidth * (horizontal ? position + .5 : .5)
        const cy = y + slotHeight * (horizontal ? .5 : position + .5)
        const transform = `translate(${cx} ${cy}) scale(${item.mirror ? -1 : 1} 1) rotate(${horizontal ? 90 : 0}) scale(${scale})`
        return <g key={position} transform={transform}>
          <use href={`#${id}-design`} transform={item.dst ? `translate(${-dx / 2} ${-dy / 2})` : undefined} />
        </g>
      })}
    </g>
  </g>
}

function ZonalEmbroidery({ item, areas, id, garmentId, zoom }: {
  item: ZoneEmbroidery; areas: EmbroideryArea[]; id: string; garmentId: string; zoom?: boolean
}) {
  const paths = useMemo(() => item.dst ? dstSvg(item.dst, 0).paths : [], [item.dst])
  const fallbackTone = threadTone(item.fallbackThread)
  return <g>
    <defs><g id={`${id}-design`}>
      {item.dst ? <Stitches paths={paths} colors={item.colors} zoom={zoom} />
        : <Motif design={item.fallbackDesign} tone={{ ...fallbackTone, fill: item.colors[0] ?? fallbackTone.fill }} />}
    </g></defs>
    {areas.map((area, index) => <ZoneStitches key={index} id={id} garmentId={garmentId} item={item} area={area} index={index} />)}
  </g>
}

function Surface({ path, paint, tone, id }: { path: string; paint: string; tone: Tone; id: string }) {
  return <>
    <path className="garment-fabric" d={path} style={{ fill: paint, stroke: tone.line }} strokeWidth="1.35" />
    {tone.linen && <path d={path} fill={`url(#${id}-slub)`} />}
  </>
}

function namedZoomFocus(zoomZone: GarmentZoomZone | undefined, view: GarmentView, back: boolean) {
  if (!zoomZone) return undefined
  if (zoomZone === 'chest') return { x: 96, y: 62, size: 108 }
  if (zoomZone === 'collar') return { x: 108, y: 18, size: 84 }
  const first = zoneArea(zoomZone, view, back)?.[0]
  if (!first) return undefined
  const size = Math.max(62, first.height + 16, first.width + 16)
  return { x: first.x + (first.width - size) / 2, y: first.y + (first.height - size) / 2, size }
}

export function Garment(view: GarmentView) {
  const { back, garment, collar, sleeve, pockets, animated = true } = view
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const tone = fabricTone(view.fabric, view.fabricColor)
  const shape = garmentShape(garment, back)
  const sleeveLine = sleeveShape(sleeve)
  const collarPaths = collarPieces(garment, collar, back)
  const shownPockets = back ? [] : pocketAreas(pockets)
  const areas = view.embroideries?.flatMap((item) => {
    const visibleAreas = zoneArea(item.zone, view, back)
    return visibleAreas?.length ? [{ item, areas: visibleAreas }] : []
  }) ?? []
  const legacy = view.embroideries === undefined && view.design
  const spot = legacy ? motifSpot(view.placement, back) : undefined
  const dstSpot = legacy && view.dst ? dstPlacement(view.dst, view.placement, back) : undefined
  const dstPaths = useMemo(() => view.dst ? dstSvg(view.dst, 0).paths : [], [view.dst])
  const firstArea = areas[0]?.areas[0]
  const focusSize = firstArea && Math.max(62, firstArea.height + 16, firstArea.width + 16)
  const zoneFocus = firstArea && focusSize && {
    x: firstArea.x + (firstArea.width - focusSize) / 2, y: firstArea.y + (firstArea.height - focusSize) / 2, size: focusSize,
  }
  const explicitFocus = namedZoomFocus(view.zoomZone, view, back)
  const focus = explicitFocus ?? (view.zoom ? (dstSpot?.focus || zoneFocus) : undefined)
  const zoomed = Boolean(focus)
  const viewBox = focus ? `${focus.x} ${focus.y} ${focus.size} ${focus.size}` : '0 0 300 300'
  const embroidery = dstSpot && <g clipPath={`url(#${id}-body)`}>
    <g transform={`translate(${dstSpot.x} ${dstSpot.y}) scale(${dstSpot.scale})`} className="garment-dst">
      <Stitches paths={dstPaths} colors={view.dstColors} zoom={zoomed} />
    </g>
  </g>
  const zoneLayers = (underPockets: boolean) => areas.map(({ item, areas }, index) =>
    (item.zone.endsWith('-strip') || item.zone.startsWith('back-')) === underPockets
      ? <ZonalEmbroidery key={item.zone} id={`${id}-zone-${index}`} garmentId={id} item={item} areas={areas} zoom={zoomed} />
      : null)
  const pleatCount = back ? view.backPleats : view.frontPleats
  const paint = (name: string) => `url(#${id}-${name})`
  const buttonPaint = paint('button')
  const yoke = back ? 'M91 80Q150 101 209 80' : 'M89 75Q115 69 143 76M157 76Q185 69 211 75'
  const seam = { stroke: tone.line, strokeWidth: .65, strokeDasharray: '1.55 1.25', strokeOpacity: .72 }

  return <svg className={animated ? 'garment' : 'garment garment-static'} aria-hidden="true" viewBox={viewBox} fill="none"
    strokeLinejoin="round" strokeLinecap="round" data-zoom={zoomed ? '' : undefined}>
    <defs>
      <clipPath id={`${id}-body`}><path d={shape.body} /></clipPath>
      <clipPath id={`${id}-collar`}>{collarPaths.map((path) => <path key={path} d={path} />)}</clipPath>
      <clipPath id={`${id}-cuffs`}>
        <path d={sleeveLine.cuffBand} /><path d={sleeveLine.cuffBand} transform={mirrorSleeve} />
      </clipPath>
      <linearGradient id={`${id}-torso`}>
        <stop offset="0" stopColor={tone.line} /><stop offset=".14" stopColor={tone.fill} />
        <stop offset=".48" stopColor={tone.fill} /><stop offset=".55" stopColor={tone.fill} />
        <stop offset=".88" stopColor={tone.fill} /><stop offset="1" stopColor={tone.line} />
      </linearGradient>
      <linearGradient id={`${id}-sleeve`} x2="100%" y2="55%">
        <stop offset="0" stopColor={tone.line} /><stop offset=".34" stopColor={tone.fill} />
        <stop offset=".68" stopColor={tone.fill} /><stop offset="1" stopColor={tone.line} />
      </linearGradient>
      <linearGradient id={`${id}-raised`} x2="0" y2="100%">
        <stop offset="0" stopColor={tone.fill} /><stop offset=".72" stopColor={tone.fill} />
        <stop offset="1" stopColor={tone.line} />
      </linearGradient>
      <radialGradient id={`${id}-shadow`}>
        <stop offset="0" stopColor="#251c16" stopOpacity=".29" />
        <stop offset="1" stopColor="#251c16" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${id}-button`} cx="34%" cy="27%" r="75%">
        <stop offset="0" stopColor="#fffefa" /><stop offset=".56" stopColor="#f8f0df" />
        <stop offset="1" stopColor="#ab987e" />
      </radialGradient>
      <pattern id={`${id}-slub`} width="16" height="11" patternUnits="userSpaceOnUse">
        <path d="M1 2h7M10 5h5M3 9h3M12 1h2M4 1v5M10 6v4M14 7v3" stroke={tone.line} strokeOpacity=".2" strokeWidth=".48" />
        <path d="M1 3h3M5 7h7M15 1v4" stroke="#fffefa" strokeOpacity=".25" strokeWidth=".48" />
      </pattern>
    </defs>
    <path d="M0 250h300M0 200h300M0 150h300M0 100h300M0 50h300M50 0v300M100 0v300M150 0v300M200 0v300M250 0v300" stroke="currentColor" opacity=".12" />
    <ellipse cx="150" cy="286" rx="74" ry="6" fill="#1d302a" opacity=".08" />
    <path d="M150 36V24C150 16 158 12 163 17" stroke="#8a6a45" strokeWidth="2.6" />

    <g key={back ? 'back' : 'front'} className="garment-face">
      <g key={sleeve} className="garment-sleeves">
        {[false, true].map((mirrored) => <g key={String(mirrored)} transform={mirrored ? 'translate(300 0) scale(-1 1)' : undefined}>
          <Surface path={sleeveLine.path} paint={paint('sleeve')} tone={tone} id={id} />
          <Surface path={sleeveLine.cuffBand} paint={paint('raised')} tone={tone} id={id} />
          <path d="M61 70Q72 88 89 112" {...seam} />
          <path d={sleeveLine.cuff} transform="translate(0 2)" {...seam} />
          <Button x={sleeveLine.cuffButton[0]} y={sleeveLine.cuffButton[1]} radius={1.65} paint={buttonPaint} />
        </g>)}
      </g>

      <Surface path={shape.body} paint={paint('torso')} tone={tone} id={id} />
      <g clipPath={`url(#${id}-body)`}>
        <ellipse cx="150" cy="51" rx="43" ry="17" fill={paint('shadow')} />
        <ellipse cx="103" cy="154" rx="15" ry="82" fill={paint('shadow')} opacity=".42" />
        <ellipse cx="196" cy="177" rx="17" ry="67" fill={paint('shadow')} opacity=".38" />
        <path d="M98 162q18 13 26 9m77 24q-12 12-23 12m-80 33q17-8 29-3" stroke={tone.line} opacity=".28" />
        <path d={yoke} stroke={tone.line} strokeWidth="1" />
        <path d={yoke} transform="translate(0 2.7)" {...seam} />
        {shape.buttons && <path d={`M144 53H156V${shape.hemCenter}H144Z`} fill={paint('raised')}
          stroke={tone.line} strokeWidth=".75" />}
        {shape.buttons && <path d={`M146 59V${shape.hemCenter - 4}`} {...seam} />}
        <path d={garment === 'Guayamisa' ? 'M90 251C110 275 190 275 210 251' : `M91 ${shape.hemSide - 4}H209`} {...seam} />
      </g>
      {shape.buttons && [65, 95, 125, 155, 185, 215, 245].map((y) =>
        <Button key={y} x={150} y={y} paint={buttonPaint} />)}

      {shape.slits && <g stroke={tone.line} strokeWidth="1">
        <path d={`M92 ${shape.hemSide}q5-8 5-19M208 ${shape.hemSide}q-5-8-5-19`} strokeWidth="1.25" />
        <Button x={98} y={250} radius={1.55} paint={buttonPaint} />
        <Button x={202} y={250} radius={1.55} paint={buttonPaint} />
      </g>}

      {/* Las tiras van cosidas al delantero y las bolsas quedan encima. */}
      {dstSpot?.strip && embroidery}

      <g key={`${back}-${pleatCount}-${view.pleatWidth}-${view.pleatGap}`}>
        {[back ? 114 : 121, back ? 186 : 179].map((center) =>
          <Pleats key={center} positions={pleatPositions(center, pleatCount, view.pleatWidth, view.pleatGap)}
            top={back ? 93 : 79} bottom={(garment === 'Guayamisa' ? shape.hemCenter : shape.hemSide) - 7} tone={tone} />)}
      </g>

      {zoneLayers(true)}
      <g key={`pockets-${pockets}`} className="garment-pop">
        {shownPockets.map((pocket) => <Pocket key={`${pocket.x}-${pocket.y}`} {...pocket} tone={tone}
          paint={paint('raised')} button={buttonPaint} />)}
      </g>

      <g key={`collar-${collar}-${garment}`} className="garment-pop">
        {collarPaths.map((path) => <Surface key={path} path={path} paint={paint('raised')} id={id} tone={tone} />)}
        <path d="M128 41Q150 28 172 41" {...seam} />
      </g>

      {dstSpot && !dstSpot.strip && embroidery}
      {spot && !dstSpot && <g transform={`translate(${spot.x} ${spot.y}) scale(${spot.scale})`}>
        <g key={`${view.design}-${view.placement}-${view.thread}`} className="garment-pop">
          <Motif design={view.design} tone={threadTone(view.thread)} />
        </g>
      </g>}
      {zoneLayers(false)}
    </g>
  </svg>
}
