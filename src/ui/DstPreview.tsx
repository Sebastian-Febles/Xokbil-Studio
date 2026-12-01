import { useEffect, useMemo, useState } from 'react'
import { dstSvg, formatDstSize, type DstDesign } from '../domain/dst'

/** Colores de muestra para distinguir bloques cuando aún no se eligen los hilos. */
export const blockPalette = ['#2f5f8f', '#b13b33', '#3c7a4f', '#c49b3d', '#6e4f90', '#cf7a93', '#30494d', '#a86a2c']

export function blockColor(index: number, colors?: readonly (string | undefined)[]) {
  return colors?.[index] ?? blockPalette[index % blockPalette.length]
}

const count = new Intl.NumberFormat('es-MX')

/** Dibujo del DST con un color por bloque. `colors` viene de los hilos elegidos; si falta, usa la paleta de muestra. */
export function DstDrawing({ design, colors, label }: { design: DstDesign; colors?: readonly (string | undefined)[]; label: string }) {
  const svg = useMemo(() => dstSvg(design), [design])
  const strokeWidth = Math.max(1.4, Math.min(6, Number(svg.viewBox.split(' ')[2]) / 160))
  return <figure className="dst-drawing">
    <svg role="img" aria-label={label} viewBox={svg.viewBox} preserveAspectRatio="xMidYMin meet">
      {/* Contorno oscuro debajo de cada bloque para que los hilos claros, como el marfil, se distingan del fondo. */}
      <g fill="none" strokeLinejoin="round" strokeLinecap="round">
        {svg.paths.map((d, index) => <path key={`outline-${index}`} d={d} stroke="rgb(29 48 42 / .35)" strokeWidth={strokeWidth * 1.9} />)}
        {svg.paths.map((d, index) => <path key={index} d={d} stroke={blockColor(index, colors)} strokeWidth={strokeWidth} />)}
      </g>
    </svg>
    {svg.cropped && <figcaption className="hint">Vista de los primeros 6 cm de la tira.</figcaption>}
  </figure>
}

/** Resumen del DST: tamaño, puntadas y número de colores (bloques). */
export function dstFacts(info: { widthMm: number; heightMm: number; stitches: number; blocks: number }) {
  return `${formatDstSize(info)} · ${count.format(info.stitches)} puntadas · ${info.blocks} ${info.blocks === 1 ? 'color' : 'colores'}`
}

/** Descarga y decodifica el DST de `path`. Devuelve `undefined` mientras carga, si falla o si no hay ruta. */
export function useDstDesign(path: string | undefined, load: ((path: string) => Promise<DstDesign>) | undefined) {
  const [loaded, setLoaded] = useState<{ path: string; design: DstDesign }>()
  useEffect(() => {
    if (!path || !load) return
    let active = true
    load(path).then((design) => { if (active) setLoaded({ path, design }) }).catch(() => undefined)
    return () => { active = false }
  }, [path, load])
  return loaded && loaded.path === path ? loaded.design : undefined
}

/** Descarga y decodifica varios archivos DST y los guarda por ruta en memoria mientras dura la vista. */
export function useDstDesigns(paths: readonly string[], load: ((path: string) => Promise<DstDesign>) | undefined) {
  const [loaded, setLoaded] = useState<Record<string, DstDesign>>({})
  const key = [...new Set(paths.filter(Boolean))].sort().join('|')
  useEffect(() => {
    if (!key || !load) return
    let active = true
    const missing = key.split('|').filter((path) => !(path in loaded))
    if (!missing.length) return
    for (const path of missing) {
      load(path).then((design) => {
        if (active) setLoaded((current) => current[path] ? current : { ...current, [path]: design })
      }).catch(() => undefined)
    }
    return () => { active = false }
  }, [key, load, loaded])
  return loaded
}

/** Descarga y dibuja el DST de `path`. Mientras carga o si falla, muestra un mensaje breve en lugar del dibujo. */
export function DstPreview({ path, load, colors, label }: {
  path: string; load: (path: string) => Promise<DstDesign>; colors?: readonly (string | undefined)[]; label: string
}) {
  const [state, setState] = useState<{ path?: string; design?: DstDesign; failed?: boolean }>({})
  useEffect(() => {
    let active = true
    load(path).then((design) => { if (active) setState({ path, design }) })
      .catch(() => { if (active) setState({ path, failed: true }) })
    return () => { active = false }
  }, [path, load])
  if (state.path !== path) return <p className="hint" role="status">Dibujando el archivo DST…</p>
  if (state.failed) return <p className="hint">No pudimos dibujar el archivo DST.</p>
  if (!state.design) return <p className="hint" role="status">Dibujando el archivo DST…</p>
  return <DstDrawing design={state.design} colors={colors} label={label} />
}
