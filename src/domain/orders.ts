// Reglas de captura de pedidos compartidas por el configurador y las pruebas.
// Supabase vuelve a validar todo al confirmar el pedido, registrar abonos y avanzar etapas.

export const garments = ['Guayabera tradicional', 'Guayamisa', 'Filipina'] as const
export const sizes = ['36', '38', '40', '42', '44', '46', '48'] as const
export const collars = ['Camisero', 'Mao', 'Francés'] as const
export const sleeves = ['Larga', 'Corta', 'Tres cuartos'] as const
export const pockets = ['Sin bolsas', 'Dos bolsas', 'Cuatro bolsas'] as const
export const placements = ['Pecho izquierdo', 'Pecho derecho', 'Espalda'] as const

type CatalogEntry = { id: string; name: string }
export type OrderCatalog = {
  fabrics: readonly (CatalogEntry & { meters?: number })[]
  /**
   * `imageUrl` es la URL firmada de la imagen de referencia. `blocks` es el número de bloques de color del DST
   * y `dstPath` la ruta del archivo para dibujarlo; faltan si el bordado aún no tiene DST.
   */
  embroideries: readonly (CatalogEntry & { imageUrl?: string; blocks?: number; dstPath?: string })[]
  threads: readonly CatalogEntry[]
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
  /** Hilo del bloque 1 del bordado. */
  threadId: string
  /** Hilos de los bloques 2 en adelante, separados por comas, en el orden en que la máquina se detiene. */
  blockThreadIds: string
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

type Issue = { field: keyof Draft; message: string }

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
  if (step === 2 && draft.designId) {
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
export type Sheet = {
  draft: Draft; approvedAt: string; revision: number; fabric: string; design?: string; thread?: string
  threadBlocks?: ThreadBlock[]; designStitches?: number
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

export function stageCounts(orders: Order[]) {
  return {
    active: orders.filter(isActiveOrder).length,
    ready: orders.filter(({ stage }) => stage === 'Listo para entrega').length,
  }
}
