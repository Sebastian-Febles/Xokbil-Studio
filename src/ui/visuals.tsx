import type { Stage } from '../domain/orders'

const paths = {
  home: 'M3 10 12 3l9 7v10H3z M9 20v-7h6v7',
  orders: 'M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6',
  board: 'M3 5h18v14H3z M9 5v14 M15 5v14 M5 9h2 M11 12h2 M17 9h2',
  box: 'M4 7 12 3l8 4v10l-8 4-8-4z M4 7l8 4 8-4 M12 11v10',
  people: 'M15 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M5 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2z',
  arrow: 'M4 12h15 M13 6l6 6-6 6',
  back: 'M20 12H5 M11 6l-6 6 6 6',
  download: 'M12 4v11 M7 10l5 5 5-5 M5 20h14',
  zoom: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M20 20l-4-4 M11 8v6 M8 11h6',
  print: 'M7 9V3h10v6 M7 18H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2 M7 14h10v7H7z',
  check: 'm5 12 4 4L19 6',
  sew: 'M5 19 18 6 M16 4l4 4 M11 13l-3-3 M7 17l-3-3',
  list: 'M7 6h13 M7 12h13 M7 18h13 M3 6h.01 M3 12h.01 M3 18h.01',
  plus: 'M12 5v14M5 12h14',
  chevron: 'm9 6 6 6-6 6',
  calendar: 'M4 6h16v14H4z M8 3v6m8-6v6M4 10h16',
  pin: 'M19 10c0 5-7 10-7 10s-7-5-7-10a7 7 0 1 1 14 0z M12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  wallet: 'M20 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0 0 4h14v12H6a2 2 0 0 1-2-2V6 M20 12h-5a2 2 0 1 0 0 4h5',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 11v5 M12 7h.01',
  layers: 'm3 8 9-5 9 5-9 5z M3 12l9 5 9-5 M3 16l9 5 9-5',
  stitch: 'M12 3v4m0 10v4M3 12h4m10 0h4M5.6 5.6 8.5 8.5m7 7 2.9 2.9m0-12.8-2.9 2.9m-7 7-2.9 2.9',
} as const

export type IconName = keyof typeof paths

export function Icon({ name }: { name: IconName }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
}

export function StageTag({ stage }: { stage: Stage }) {
  return <span className="tag stage-tag" data-stage={stage}>{stage}</span>
}
