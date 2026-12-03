// Decodificador de archivos de bordado Tajima .DST.
// Un DST no es una imagen: es la lista de movimientos de la máquina. Tras un encabezado de 512 bytes,
// cada registro de 3 bytes mueve la aguja en décimas de milímetro y dice si cose, salta o se detiene
// para cambiar el hilo. El archivo no guarda colores: solo separa el diseño en bloques entre cambios de hilo.

export type DstBlock = {
  /** Tramos cosidos sin saltos. Cada tramo es [x0, y0, x1, y1, …] en décimas de mm, con y hacia arriba. */
  segments: number[][]
  stitches: number
}

export type DstDesign = {
  label: string
  stitches: number
  jumps: number
  colorChanges: number
  blocks: DstBlock[]
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
  widthMm: number
  heightMm: number
}

export const dstHeaderBytes = 512
/** Límite de registros para no colgar el navegador con un archivo dañado (≈ 1.5 MB). */
export const dstMaxRecords = 500_000

function bit(value: number, n: number) {
  return (value >> n) & 1
}

/** Desplazamiento y tipo de un registro de 3 bytes. */
export function decodeDstRecord(b0: number, b1: number, b2: number) {
  const dx = bit(b0, 0) - bit(b0, 1) + 9 * (bit(b0, 2) - bit(b0, 3)) + 3 * (bit(b1, 0) - bit(b1, 1))
    + 27 * (bit(b1, 2) - bit(b1, 3)) + 81 * (bit(b2, 2) - bit(b2, 3))
  const dy = bit(b0, 7) - bit(b0, 6) + 9 * (bit(b0, 5) - bit(b0, 4)) + 3 * (bit(b1, 7) - bit(b1, 6))
    + 27 * (bit(b1, 5) - bit(b1, 4)) + 81 * (bit(b2, 5) - bit(b2, 4))
  const kind = b2 === 0xf3 ? 'end' : (b2 & 0xc3) === 0xc3 ? 'color' : (b2 & 0x83) === 0x83 ? 'jump' : 'stitch'
  return { dx, dy, kind } as const
}

function headerField(header: string, key: string) {
  const start = header.indexOf(`${key}:`)
  if (start < 0) return ''
  return header.slice(start + 3, start + 3 + 16).replace(/\r[\s\S]*$/, '').trim()
}

/** Lee un DST. Devuelve el diseño o un mensaje si el archivo no es un bordado Tajima válido. */
export function parseDst(bytes: Uint8Array): DstDesign | { message: string } {
  if (bytes.length < dstHeaderBytes + 3) return { message: 'El archivo es demasiado corto para ser un bordado .DST.' }
  const header = String.fromCharCode(...bytes.subarray(0, 125))
  if (!header.startsWith('LA:')) return { message: 'El archivo no parece un bordado Tajima .DST.' }
  const records = Math.floor((bytes.length - dstHeaderBytes) / 3)
  if (records > dstMaxRecords) return { message: 'El archivo tiene demasiadas puntadas para mostrarlo.' }

  let x = 0
  let y = 0
  let stitches = 0
  let jumps = 0
  let colorChanges = 0
  let segment: number[] = []
  const blocks: DstBlock[] = [{ segments: [], stitches: 0 }]
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const closeSegment = () => {
    if (segment.length >= 4) blocks[blocks.length - 1].segments.push(segment)
    segment = []
  }

  for (let offset = dstHeaderBytes; offset + 2 < bytes.length; offset += 3) {
    const { dx, dy, kind } = decodeDstRecord(bytes[offset], bytes[offset + 1], bytes[offset + 2])
    if (kind === 'end') break
    const fromX = x
    const fromY = y
    x += dx
    y += dy
    if (kind === 'stitch') {
      if (!segment.length) segment.push(fromX, fromY)
      segment.push(x, y)
      stitches += 1
      blocks[blocks.length - 1].stitches += 1
      minX = Math.min(minX, fromX, x)
      maxX = Math.max(maxX, fromX, x)
      minY = Math.min(minY, fromY, y)
      maxY = Math.max(maxY, fromY, y)
      continue
    }
    closeSegment()
    if (kind === 'jump') jumps += 1
    else {
      colorChanges += 1
      blocks.push({ segments: [], stitches: 0 })
    }
  }
  closeSegment()

  // Un cambio de hilo al final o seguido de otro no deja un bloque cosido.
  const sewn = blocks.filter((block) => block.stitches > 0)
  if (!stitches || !sewn.length) return { message: 'El archivo .DST no tiene puntadas.' }
  return {
    label: headerField(header, 'LA'), stitches, jumps, colorChanges, blocks: sewn,
    bounds: { minX, minY, maxX, maxY },
    widthMm: (maxX - minX) / 10, heightMm: (maxY - minY) / 10,
  }
}

/** Tiras largas, como las de la pechera de una guayabera: se muestra solo el inicio para que se aprecie el patrón. */
export const dstPreviewCropMm = 60

/**
 * Trazos SVG por bloque de color. El eje y se invierte porque en SVG crece hacia abajo.
 * Si el diseño es mucho más alto que ancho, la vista se limita a los primeros `dstPreviewCropMm` milímetros.
 */
export function dstSvg(design: DstDesign, padding = 20) {
  const { minX, minY, maxX, maxY } = design.bounds
  const width = maxX - minX
  const height = maxY - minY
  const cropped = height > width * 5 && height > dstPreviewCropMm * 10
  const visibleHeight = cropped ? dstPreviewCropMm * 10 : height
  const paths = design.blocks.map((block) => block.segments.map((segment) => {
    let d = ''
    for (let i = 0; i < segment.length; i += 2) {
      d += `${i ? 'L' : 'M'}${segment[i] - minX + padding} ${maxY - segment[i + 1] + padding}`
    }
    return d
  }).join(''))
  return {
    viewBox: `0 0 ${width + padding * 2} ${visibleHeight + padding * 2}`,
    paths,
    cropped,
  }
}

export function formatDstSize(design: Pick<DstDesign, 'widthMm' | 'heightMm'>) {
  const cm = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 })
  return `${cm.format(design.widthMm / 10)} × ${cm.format(design.heightMm / 10)} cm`
}
