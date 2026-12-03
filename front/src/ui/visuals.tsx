import { useId } from 'react'
import type { Stage } from '../domain/orders'

const paths = {
  home: 'M3.5 10.8 12 3.8l8.5 7v8.6a1.2 1.2 0 0 1-1.2 1.2H4.7a1.2 1.2 0 0 1-1.2-1.2z M9.4 20.6v-5.8a1.2 1.2 0 0 1 1.2-1.2h2.8a1.2 1.2 0 0 1 1.2 1.2v5.8',
  orders: 'M5 5.2a1.7 1.7 0 0 1 1.7-1.7h8.8l3.5 3.6v11.7a1.7 1.7 0 0 1-1.7 1.7H6.7A1.7 1.7 0 0 1 5 18.8z M15 3.7v4h3.8 M8.2 11.6h7.6 M8.2 15.5h5.3',
  board: 'M4.5 4.2h15a1.5 1.5 0 0 1 1.5 1.5v12.6a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.3V5.7a1.5 1.5 0 0 1 1.5-1.5z M9 4.3v15.4 M15 4.3v15.4 M5.4 9h1.2 M11.4 8h1.2m-1.2 4h1.2 M17.4 11h1.2',
  box: 'M4 8.1 12 4l8 4.1v8.7L12 21l-8-4.2z M4.3 8.2l7.7 4 7.7-4 M12 12.2v8.5 M8.3 6.1l7.7 4',
  people: 'M8.8 11.4a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z M3.5 19v-1.3a4.3 4.3 0 0 1 4.3-4.3h2a4.3 4.3 0 0 1 4.3 4.3V19z M15.8 5.6a2.9 2.9 0 0 1 0 5.7 M16.2 13.7a4.3 4.3 0 0 1 4.3 4.3v1',
  arrow: 'M4.4 12h14.9 M13.7 6.5l5.6 5.5-5.6 5.5',
  back: 'M19.6 12H4.7 M10.3 6.5 4.7 12l5.6 5.5',
  download: 'M12 3.8v10.8m-4.1-4.2 4.1 4.2 4.1-4.2 M4.4 15.9v2.6a1.7 1.7 0 0 0 1.7 1.7h11.8a1.7 1.7 0 0 0 1.7-1.7v-2.6',
  zoom: 'M10.7 16.9a6.2 6.2 0 1 0 0-12.4 6.2 6.2 0 0 0 0 12.4z M15.2 15.2l4.5 4.5 M10.7 8v5.4 M8 10.7h5.4',
  print: 'M7.2 8.6V4.1h9.6v4.5 M7.2 16.8H5.4a1.7 1.7 0 0 1-1.7-1.7v-4.7a1.7 1.7 0 0 1 1.7-1.7h13.2a1.7 1.7 0 0 1 1.7 1.7v4.7a1.7 1.7 0 0 1-1.7 1.7h-1.8 M7.2 14.2h9.6v6H7.2z M16.8 11.5h.9',
  check: 'm5 12.7 4.1 4.1 9.9-9.6',
  sew: 'm4.7 19.4 3.7-6.9 7.4-7.4a2 2 0 0 1 2.9 2.9l-7.4 7.4z M16.2 7.5l1.1-1.1 M8.6 14.9c-2.7-2.3-6-1.1-4.5 1.8',
  list: 'M8.5 6h11.1 M8.5 12h11.1 M8.5 18h11.1 M4.1 6h.9 M4.1 12h.9 M4.1 18h.9',
  plus: 'M12 5.4v13.2 M5.4 12h13.2',
  chevron: 'm9.4 6.5 5.5 5.5-5.5 5.5',
  calendar: 'M5.4 5.3h13.2a1.4 1.4 0 0 1 1.4 1.4v12a1.4 1.4 0 0 1-1.4 1.4H5.4A1.4 1.4 0 0 1 4 18.7v-12a1.4 1.4 0 0 1 1.4-1.4z M7.7 3.6v3.3m8.6-3.3v3.3 M4.3 9.5h15.4 M8 13.2h2m4 0h2m-8 3h2',
  pin: 'M18.5 9.7c0 4.6-6.5 10.1-6.5 10.1S5.5 14.3 5.5 9.7a6.5 6.5 0 0 1 13 0z M12 12a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z',
  wallet: 'M20.3 10V7.9a1.7 1.7 0 0 0-1.7-1.7H6.2a2.5 2.5 0 0 0 0 5h12.4M3.7 8.8v8.4a2 2 0 0 0 2 2h12.9a1.7 1.7 0 0 0 1.7-1.7v-2.3 M20.6 11.2h-5.1a2 2 0 0 0 0 4h5.1z M15.7 13.2h.6',
  info: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z M12 11.3v5.3 M12 7.7h.1',
  layers: 'm3.5 8.3 8.5-4.5 8.5 4.5-8.5 4.5z M3.5 12l8.5 4.5 8.5-4.5 M3.5 15.8l8.5 4.5 8.5-4.5',
  stitch: 'M12 3.5v5.1m0 6.8v5.1M3.5 12h5.1m6.8 0h5.1M6 6l3.3 3.3m5.4 5.4L18 18m0-12-3.3 3.3m-5.4 5.4L6 18',
  sun: 'M12 16.2a4.2 4.2 0 1 0 0-8.4 4.2 4.2 0 0 0 0 8.4z M12 3.5v1.5m0 14v1.5M3.5 12H5m14 0h1.5M6 6l1 1m10 10 1 1m0-12-1 1M7 17l-1 1',
  moon: 'M19.9 14.2A8.5 8.5 0 0 1 9.8 4.1a8.2 8.2 0 1 0 10.1 10.1z',
  monitor: 'M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5z M12 16.5v3.3 M8 20h8',
  cart: 'M3 4h2l2.4 12h11.4l2.2-9H6 M9 20a1.3 1.3 0 1 0 0-2.6 1.3 1.3 0 0 0 0 2.6z M18 20a1.3 1.3 0 1 0 0-2.6 1.3 1.3 0 0 0 0 2.6z',
  cash: 'M4 6h16a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 4 6z M12 14.7a2.7 2.7 0 1 0 0-5.4 2.7 2.7 0 0 0 0 5.4z M5.5 10h1m10 4h1',
  card: 'M4.8 5h14.4A1.8 1.8 0 0 1 21 6.8v10.4a1.8 1.8 0 0 1-1.8 1.8H4.8A1.8 1.8 0 0 1 3 17.2V6.8A1.8 1.8 0 0 1 4.8 5z M3.3 9.5h17.4 M6.5 15h4 M15.5 15h2',
  transfer: 'M3.5 8.2h16.8 M16 4l4.3 4.2L16 12.4 M20.5 15.8H3.7 M8 11.6l-4.3 4.2L8 20',
  receipt: 'M6 3.5 9 5l3-1.5L15 5l3-1.5v17L15 19l-3 1.5L9 19l-3 1.5z M9 9h6 M9 12.6h6 M12 16.3h3',
  barcode: 'M3 5.5h2M3 5.5v3 M21 5.5h-2m2 0v3 M3 18.5h2m-2 0v-3 M21 18.5h-2m2 0v-3 M6.5 7v10 M10 7v10 M13.3 7v10 M15.5 7v10 M18 7v10',
  tag: 'M3.5 4.2h8.8l8.2 8.2a1.3 1.3 0 0 1 0 1.8l-6.3 6.3a1.3 1.3 0 0 1-1.8 0l-8.9-8.9z M8 9a1.4 1.4 0 1 0 0-2.8A1.4 1.4 0 0 0 8 9z',
  truck: 'M3.3 5.5h11v11H3.3z M14.3 9.5h4l2.5 3.7v3.3h-6.5 M6.7 20a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z M17.8 20a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z',
  'wallet-out': 'M20 10V6.5H5.6A2.1 2.1 0 0 0 3.5 8.6v8.8A2.1 2.1 0 0 0 5.6 19.5H12 M3.5 9.5H20 M15 15h6 M18 12l3 3-3 3',
  chart: 'M4.2 4.2v15.6h15.6 M8 16v-4 M12 16V8.5 M16 16v-6.2 M19.8 7l-3-3-3 3',
  settings: 'M9.3 4 10 6.1l2 1 2-1 .7-2.1 2.8 1.6-.5 2.2 1.2 1.9 2.3.2v3.2l-2.3.2-1.2 1.9.5 2.2-2.8 1.6-1-1.9-2-.3-2 .9-.4 2.1-2.8-1.6.5-2.2-1.2-1.9-2.3-.2v-3.2l2.3-.2 1.2-1.9-.5-2.2z M12 14.9a2.9 2.9 0 1 0 0-5.8 2.9 2.9 0 0 0 0 5.8z',
  team: 'M12 10.3a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M6.7 19v-1.4a4.2 4.2 0 0 1 4.2-4.2h2.2a4.2 4.2 0 0 1 4.2 4.2V19 M5.8 6.2a2.5 2.5 0 0 0 0 4.8 M3.2 17.5v-1.1c0-1.6 1-2.9 2.6-3.3 M18.2 6.2a2.5 2.5 0 0 1 0 4.8 M20.8 17.5v-1.1c0-1.6 1-2.9 2.6-3.3',
  more: 'M5.5 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z M18.5 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  filter: 'M3.6 5h16.8L14 13v5l-4 1.5V13z',
  sort: 'M7 4v15m-3.2-3.2L7 19l3.2-3.2 M14 5h6 M14 10h4 M14 15h2',
  search: 'M10.7 16.8a6.1 6.1 0 1 0 0-12.2 6.1 6.1 0 0 0 0 12.2z M15 15l5.1 5.1',
  export: 'M12 14V3.8 M8.2 7.6 12 3.8l3.8 3.8 M5 10v9h14v-9 M8.2 16h7.6',
  alert: 'M11 4.4a1.15 1.15 0 0 1 2 0l7.2 13.3a1.15 1.15 0 0 1-1 1.7H4.8a1.15 1.15 0 0 1-1-1.7z M12 9v4.6 M12 16.6h.1',
  eye: 'M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z M12 14.8a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6z',
  'eye-off': 'M3 3l18 18 M10.6 10.7a2.8 2.8 0 0 0 3.7 3.7 M9.4 5.8A9.8 9.8 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17.2 17.2 0 0 1-3.1 4 M6.4 6.9C4 8.7 2.5 12 2.5 12s3.5 6.5 9.5 6.5a9.4 9.4 0 0 0 3.3-.6',
  copy: 'M9 9h10a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 21H9a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 9 9z M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5',
  share: 'M17.5 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z M6.5 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z M17.5 21.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z M8.7 13.2l6.6 3.9 M15.3 6.3l-6.6 3.9',
  key: 'M14.5 9.5a4.5 4.5 0 1 1-2.7 4.1L4 21.4V18h3v-3h3l1.3-1.3a4.5 4.5 0 0 1 3.2-4.2z M15.8 8.2h.1',
  menu: 'M4 7h16 M4 12h16 M4 17h16',
  close: 'M6 6l12 12 M18 6 6 18',
} as const

export type IconName = keyof typeof paths

export function Icon({ name }: { name: IconName }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
}

export function StageTag({ stage }: { stage: Stage }) {
  return <span className="tag stage-tag" data-stage={stage}>{stage}</span>
}

/** Greca decorativa de Xokbil. Reservada para barra de marca, acceso y cabeceras impresas. */
/** Franja de greca: un escalón de 24 × 14 px que se repite a lo ancho sin escalarse ni cortarse. */
export function Greca({ className = '' }: { className?: string }) {
  const id = useId()
  return <svg aria-hidden="true" className={`greca-motif ${className}`.trim()}>
    <defs>
      <pattern id={id} width="24" height="14" patternUnits="userSpaceOnUse">
        <path d="M0 12h1V2h16v8h-8V6H5v6h19" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill={`url(#${id})`} />
  </svg>
}

/**
 * Línea de puntada que se "cose" de izquierda a derecha: la máscara sólida avanza con
 * stroke-dashoffset y deja ver la línea punteada debajo (CSS en .stitch-line .stitch-mask).
 */
export function StitchLine({
  className = '',
  viewBox,
  d,
  strokeWidth = 1.5,
  dash = '6 6',
  preserveAspectRatio,
}: {
  className?: string
  viewBox: string
  d: string
  strokeWidth?: number
  dash?: string
  preserveAspectRatio?: string
}) {
  const id = useId()
  const [x, y, width, height] = viewBox.split(/\s+/).map(Number)
  return <svg
    className={`stitch-line ${className}`.trim()}
    viewBox={viewBox}
    fill="none"
    aria-hidden="true"
    preserveAspectRatio={preserveAspectRatio}
  >
    <defs>
      <mask id={id} maskUnits="userSpaceOnUse" x={x} y={y} width={width} height={height}>
        <path className="stitch-mask" d={d} stroke="#fff" strokeWidth={strokeWidth * 4} pathLength={100} strokeDasharray="100 102" />
      </mask>
    </defs>
    <path d={d} stroke="currentColor" strokeWidth={strokeWidth} strokeDasharray={dash} pathLength={100} mask={`url(#${id})`} />
  </svg>
}
