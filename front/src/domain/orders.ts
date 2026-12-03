// Reglas de captura de pedidos compartidas por el configurador y las pruebas.
// Supabase vuelve a validar todo al confirmar el pedido, registrar abonos y avanzar etapas.

export const garments = ['Guayabera tradicional', 'Guayamisa', 'Filipina'] as const
export const sizes = ['36', '38', '40', '42', '44', '46', '48'] as const
export const collars = ['Camisero', 'Mao', 'Francés'] as const
export const sleeves = ['Larga', 'Corta', 'Tres cuartos'] as const
export const pockets = ['Sin bolsas', 'Dos bolsas', 'Cuatro bolsas'] as const
export const placements = ['Pecho izquierdo', 'Pecho derecho', 'Espalda'] as const

export const embroideryZones = [
  'front-left-strip', 'front-right-strip', 'chest-left', 'chest-right',
  'collar', 'cuffs', 'pockets', 'back-yoke', 'back-center',
] as const
export type EmbroideryZone = (typeof embroideryZones)[number]

export const embroideryZoneLabels: Record<EmbroideryZone, string> = {
  'front-left-strip': 'Pechera izquierda',
  'front-right-strip': 'Pechera derecha',
  'chest-left': 'Pecho izquierdo',
  'chest-right': 'Pecho derecho',
  collar: 'Cuello',
  cuffs: 'Puños',
  pockets: 'Bolsas',
  'back-yoke': 'Canesú de espalda',
  'back-center': 'Centro de espalda',
}

export const maxGarmentEmbroideries = 6

/** Piezas que borda la máquina en una zona: los dos puños y cada bolsa llevan su propio bordado. */
export function zonePieces(zone: string | undefined, pocketsLabel: string | undefined) {
  if (zone === 'cuffs') return 2
  if (zone === 'pockets') return pocketsLabel === 'Cuatro bolsas' ? 4 : pocketsLabel === 'Dos bolsas' ? 2 : 0
  return 1
}

export type DraftEmbroidery = {
  zone: EmbroideryZone
  designId: string
  threadIds: string[]
  repeat: string
  mirror: boolean
}

type CatalogEntry = { id: string; name: string }
export type OrderCatalog = {
  fabrics: readonly (CatalogEntry & { meters?: number; colorHex?: string; costPerMeterCents?: number })[]
  /**
   * `imageUrl` es la URL firmada de la imagen de referencia. `blocks` es el número de bloques de color del DST
   * y `dstPath` la ruta del archivo para dibujarlo; faltan si el bordado aún no tiene DST.
   */
  embroideries: readonly (CatalogEntry & {
    imageUrl?: string; blocks?: number; dstPath?: string; stitches?: number; widthMm?: number; heightMm?: number
  })[]
  threads: readonly (CatalogEntry & { code?: string; colorHex?: string })[]
}

export type Draft = {
  garment: string
  size: string
  quantity: string
  fabricId: string
  collar: string
  sleeve: string
  pockets: string
  frontPleats: string
  backPleats: string
  pleatWidth: string
  pleatGap: string
  designId: string
  placement: string
  /** Hilo del bloque 1 del bordado (formato anterior de una zona). */
  threadId: string
  /** Hilos de los bloques 2 en adelante, separados por comas, en el orden en que la máquina se detiene. */
  blockThreadIds: string
  /** Bordados por zona (hasta 6). Cuando está presente, reemplaza designId/threadId/placement. */
  embroideries?: DraftEmbroidery[]
}

/** Prenda en blanco. La tela y el hilo se eligen del catálogo del taller. */
export const blankDraft: Draft = {
  garment: 'Guayabera tradicional', size: '40', quantity: '1', fabricId: '',
  collar: 'Camisero', sleeve: 'Larga', pockets: 'Cuatro bolsas', frontPleats: '0',
  backPleats: '0', pleatWidth: '0.3', pleatGap: '0.3', designId: '', blockThreadIds: '',
  placement: 'Pecho izquierdo', threadId: '',
}

/** Ancho máximo de cada grupo de alforzas. Coincide con la validación de `confirm_order` en Supabase. */
export const pleatGroupLimitCm = 16

export function groupWidth(count: number, width: number, gap: number) {
  return count * width + Math.max(0, count - 1) * gap
}

/** Hilos de los bloques 2 en adelante. Las posiciones sin elegir quedan como cadena vacía. */
export function blockThreads(draft: Pick<Draft, 'blockThreadIds'>) {
  return draft.blockThreadIds ? draft.blockThreadIds.split(',') : []
}

/** Cambia el hilo de un bloque (2 en adelante) y devuelve el nuevo valor de `blockThreadIds`. */
export function setBlockThread(draft: Pick<Draft, 'blockThreadIds'>, block: number, threadId: string) {
  const threads = blockThreads(draft)
  while (threads.length < block - 1) threads.push('')
  threads[block - 2] = threadId
  return threads.join(',')
}

/** Convierte un borrador con el formato anterior (`designId`) a una lista de bordados por zona. */
export function draftEmbroideries(draft: Pick<Draft, 'embroideries' | 'designId' | 'threadId' | 'blockThreadIds' | 'placement'>):
  DraftEmbroidery[] {
  if (draft.embroideries !== undefined) return draft.embroideries
  if (!draft.designId) return []
  const zone: EmbroideryZone = draft.placement === 'Espalda'
    ? 'back-center'
    : draft.placement === 'Pecho derecho' ? 'chest-right' : 'chest-left'
  const extra = blockThreads(draft)
  return [{
    zone,
    designId: draft.designId,
    threadIds: [draft.threadId, ...extra].filter((_, index) => index === 0 || extra[index - 1] !== undefined),
    repeat: '1',
    mirror: false,
  }]
}

type Issue = { field: keyof Draft; message: string; index?: number }

export function validateStep(draft: Draft, step: number, catalog: OrderCatalog): Issue | undefined {
  if (step === 0) {
    if (!draft.quantity.trim() || !Number.isInteger(Number(draft.quantity)) || Number(draft.quantity) < 1) {
      return { field: 'quantity', message: 'Ingresa una cantidad entera mayor que cero.' }
    }
    if (!catalog.fabrics.some((fabric) => fabric.id === draft.fabricId)) {
      return { field: 'fabricId', message: 'Selecciona una tela disponible.' }
    }
  }
  if (step === 1) {
    const counts = ['frontPleats', 'backPleats'] as const
    for (const field of counts) {
      if (!draft[field].trim() || !Number.isInteger(Number(draft[field])) || Number(draft[field]) < 0) {
        return { field, message: 'Ingresa un número entero de alforzas igual o mayor que cero.' }
      }
    }
    if (counts.some((field) => Number(draft[field]) > 0)) {
      const width = Number(draft.pleatWidth)
      const gap = Number(draft.pleatGap)
      if (!draft.pleatWidth.trim() || !Number.isFinite(width) || width <= 0) {
        return { field: 'pleatWidth', message: 'Ingresa un ancho mayor que cero.' }
      }
      if (!draft.pleatGap.trim() || !Number.isFinite(gap) || gap < 0) {
        return { field: 'pleatGap', message: 'Ingresa una separación igual o mayor que cero.' }
      }
      for (const field of counts) {
        if (groupWidth(Number(draft[field]), width, gap) > pleatGroupLimitCm + 1e-9) {
          return { field, message: `El grupo supera los ${pleatGroupLimitCm} cm. Reduce cantidad, ancho o separación.` }
        }
      }
    }
  }
  if (step === 2) {
    if (draft.embroideries !== undefined) {
      if (draft.embroideries.length > maxGarmentEmbroideries) {
        return { field: 'embroideries', message: `La prenda admite hasta ${maxGarmentEmbroideries} bordados.` }
      }
      const usedZones = new Set<string>()
      for (let index = 0; index < draft.embroideries.length; index += 1) {
        const item = draft.embroideries[index]
        if (!embroideryZones.includes(item.zone)) {
          return { field: 'embroideries', index, message: 'Selecciona una zona de bordado válida.' }
        }
        if (usedZones.has(item.zone)) {
          return { field: 'embroideries', index, message: `La zona ${embroideryZoneLabels[item.zone]} está repetida.` }
        }
        usedZones.add(item.zone)
        if (item.zone === 'pockets' && draft.pockets === 'Sin bolsas') {
          return { field: 'embroideries', index, message: 'Para bordar bolsas, elige una prenda con bolsas en el paso anterior.' }
        }
        const design = catalog.embroideries.find(({ id }) => id === item.designId)
        if (!design) {
          return { field: 'embroideries', index, message: `Selecciona un diseño del catálogo en ${embroideryZoneLabels[item.zone]}.` }
        }
        const repeatText = item.repeat.trim()
        const repeat = Number(repeatText)
        if (!/^\d+$/.test(repeatText) || repeat < 1 || repeat > 20) {
          return { field: 'embroideries', index, message: `Ingresa entre 1 y 20 repeticiones en ${embroideryZoneLabels[item.zone]}.` }
        }
        const blocks = design.blocks ?? 1
        if (item.threadIds.length !== blocks) {
          return {
            field: 'embroideries', index,
            message: `Elige ${blocks === 1 ? 'un hilo' : `los ${blocks} hilos`} para ${embroideryZoneLabels[item.zone]}.`,
          }
        }
        for (let block = 0; block < blocks; block += 1) {
          if (!catalog.threads.some(({ id }) => id === item.threadIds[block])) {
            return {
              field: 'embroideries', index,
              message: `Elige el hilo del bloque ${block + 1} en ${embroideryZoneLabels[item.zone]}.`,
            }
          }
        }
      }
      return undefined
    }
    if (draft.designId) {
      if (!catalog.embroideries.some(({ id }) => id === draft.designId)) {
        return { field: 'designId', message: 'Selecciona un diseño del catálogo.' }
      }
      if (!catalog.threads.some(({ id }) => id === draft.threadId)) {
        return { field: 'threadId', message: 'Selecciona un hilo del catálogo.' }
      }
      const blocks = catalog.embroideries.find(({ id }) => id === draft.designId)?.blocks ?? 1
      const extra = blockThreads(draft)
      for (let block = 2; block <= blocks; block += 1) {
        if (!catalog.threads.some(({ id }) => id === extra[block - 2])) {
          return { field: 'blockThreadIds', message: `Elige el hilo del bloque ${block}.` }
        }
      }
    }
  }
}

export const stages = ['Pendiente', 'En corte', 'En bordado', 'En armado', 'Listo para entrega', 'Entregado'] as const
export type Stage = (typeof stages)[number]

export type Order = {
  id: string
  customer: string
  customerId?: string
  garment: string
  specs: string
  stage: Stage
  balance: number
  deliveryReady?: boolean
  updatedAt?: string
  sale?: Sale
  sheet?: Sheet
}

export type Customer = { id: string; name: string; phone: string; usualSize: string }
export type Payment = { cents: number; at: string; kind: 'Anticipo' | 'Abono' }
export type Sale = { draft: Draft; totalCents: number; payments: Payment[]; approvedAt: string }
/** Hilo aprobado para un bloque de color del DST, con la clave del catálogo al momento de aprobar. */
export type ThreadBlock = { block: number; name: string; code?: string }
/** Bordado aprobado en una zona específica de la prenda. */
export type SheetEmbroideryItem = {
  zone: EmbroideryZone
  design: string
  designStitches?: number
  repeat: number
  mirror: boolean
  threads: ThreadBlock[]
}
export type Sheet = {
  draft: Draft; approvedAt: string; revision: number; fabric: string; design?: string; thread?: string
  threadBlocks?: ThreadBlock[]; designStitches?: number; embroideries?: SheetEmbroideryItem[]
}

export function parseCents(input: string) {
  const value = input.trim()
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(value)) return undefined
  const [whole, fraction = ''] = value.split(/[.,]/)
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return Number.isSafeInteger(cents) ? cents : undefined
}

type Quote = { totalCents: number; depositCents: number; balanceCents: number }
type QuoteIssue = { field: 'price' | 'deposit'; message: string }

export function quoteOrder(quantity: string, unitPrice: string, deposit: string): Quote | QuoteIssue {
  const unitCents = parseCents(unitPrice)
  const pieces = Number(quantity)
  if (!Number.isSafeInteger(pieces) || pieces < 1 || !unitCents || !Number.isSafeInteger(unitCents * pieces)) {
    return { field: 'price', message: 'Ingresa un precio por prenda mayor que cero con hasta dos decimales.' }
  }
  const totalCents = unitCents * pieces
  const depositCents = parseCents(deposit)
  if (depositCents === undefined || depositCents > totalCents) {
    return { field: 'deposit', message: 'Ingresa un anticipo entre cero y el total del pedido, con hasta dos decimales.' }
  }
  return { totalCents, depositCents, balanceCents: totalCents - depositCents }
}

export function isActiveOrder({ stage }: Order) {
  return stage !== 'Entregado' && stage !== 'Listo para entrega'
}

/** Pedidos activos por etapa, de Pendiente a Listo para entrega, con su proporción del total activo. */
export function activeStageBreakdown(orders: Order[]): { stage: Stage; count: number; share: number }[] {
  const active = stages.filter((stage) => stage !== 'Entregado')
  const counts = active.map((stage) => orders.filter((order) => order.stage === stage).length)
  const total = counts.reduce((sum, count) => sum + count, 0)
  return active.map((stage, index) => ({ stage, count: counts[index], share: total > 0 ? counts[index] / total : 0 }))
}

export function stageCounts(orders: Order[]) {
  return {
    active: orders.filter(isActiveOrder).length,
    ready: orders.filter(({ stage }) => stage === 'Listo para entrega').length,
  }
}
