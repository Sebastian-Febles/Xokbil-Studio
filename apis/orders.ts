import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  Draft, DraftEmbroidery, EmbroideryZone, Order, Payment, Sheet, SheetEmbroideryItem, Stage,
} from '../front/src/domain/orders.ts'

const stageNames: Record<string, Stage> = {
  pending: 'Pendiente', cutting: 'En corte', embroidery: 'En bordado',
  assembly: 'En armado', ready: 'Listo para entrega', delivered: 'Entregado',
}
const pockets = ['Sin bolsas', 'Dos bolsas', 'Cuatro bolsas'] as const
const placements = ['Pecho izquierdo', 'Pecho derecho', 'Espalda'] as const
const embroideryZones: readonly EmbroideryZone[] = [
  'front-left-strip', 'front-right-strip', 'chest-left', 'chest-right',
  'collar', 'cuffs', 'pockets', 'back-yoke', 'back-center',
]
const pocketCounts = [0, 2, 4]
const placementCodes = ['front-left', 'front-right', 'back']
const defaultDraft = {
  garment: 'Guayabera tradicional',
  size: '40',
  quantity: '1',
  collar: 'Camisero',
  sleeve: 'Larga',
  pockets: 'Cuatro bolsas',
  pleatWidth: '0.3',
  pleatGap: '0.3',
  placement: 'Pecho izquierdo',
} as const

type Config = Record<string, unknown>
type SnapshotBlock = { block?: unknown; threadId?: unknown; threadName?: unknown; threadCode?: unknown; name?: unknown; code?: unknown }

function parseAmountCents(value: string) {
  const match = /^\s*(\d+)(?:\.(\d{1,2}))?\s*$/.exec(value)
  if (!match) return undefined
  const whole = Number(match[1])
  const cents = whole * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  return Number.isSafeInteger(cents) ? cents : undefined
}

function extraBlockThreads(draft: Pick<Draft, 'blockThreadIds'>) {
  return draft.blockThreadIds ? draft.blockThreadIds.split(',') : []
}

function snapshotBlocks(config: Config): SnapshotBlock[] {
  return Array.isArray(config.threadBlocks) ? config.threadBlocks.filter((item) => item && typeof item === 'object') : []
}

function isEmbroideryZone(value: unknown): value is EmbroideryZone {
  return typeof value === 'string' && (embroideryZones as readonly string[]).includes(value)
}

function snapshotEmbroideries(config: Config): SheetEmbroideryItem[] | undefined {
  if (!Array.isArray(config.embroideries) || !config.embroideries.length) return undefined
  const items: SheetEmbroideryItem[] = []
  for (const raw of config.embroideries) {
    if (!raw || typeof raw !== 'object') continue
    const item = raw as Record<string, unknown>
    if (!isEmbroideryZone(item.zone) || typeof item.design !== 'string') continue
    const rawThreads = Array.isArray(item.threads) ? item.threads : []
    const threads = rawThreads.flatMap((entry, index) => {
      if (!entry || typeof entry !== 'object') return []
      const block = entry as SnapshotBlock
      const name = String(block.name ?? block.threadName ?? '')
      const code = block.code ?? block.threadCode
      return [{ block: Number(block.block ?? index + 1), name, code: code ? String(code) : undefined }]
    })
    items.push({
      zone: item.zone,
      design: item.design,
      designStitches: typeof item.designStitches === 'number' ? item.designStitches : undefined,
      repeat: Number(item.repeat ?? 1) || 1,
      mirror: item.mirror === true,
      threads,
    })
  }
  return items.length ? items : undefined
}

function configDraftEmbroideries(config: Config): DraftEmbroidery[] | undefined {
  if (!Array.isArray(config.embroideries)) return undefined
  const items: DraftEmbroidery[] = []
  for (const raw of config.embroideries) {
    if (!raw || typeof raw !== 'object') continue
    const item = raw as Record<string, unknown>
    if (!isEmbroideryZone(item.zone) || typeof item.designId !== 'string') continue
    const threadIds = Array.isArray(item.threadIds) ? item.threadIds.map((id) => String(id ?? '')) : []
    items.push({
      zone: item.zone,
      designId: item.designId,
      threadIds,
      repeat: String(item.repeat ?? 1),
      mirror: item.mirror === true,
    })
  }
  return items
}

type SheetRow = { revision: number; snapshot: Config; issued_at: string }
type ProductionRow = SheetRow & {
  folio: string
  stage: string
  updated_at: string
  delivery_ready: boolean | null
}
type SaleRow = {
  folio: string
  customer_id: string
  confirmed_at: string
  customer: { name: string } | null
  garments: { quantity: number; unit_price_cents: number; garment: string; size: string }[]
  payments: { kind: 'deposit' | 'payment'; amount_cents: number; paid_at: string }[]
  production: { stage: string; updated_at: string } | null
  sheets: SheetRow[]
}

export type GarmentTemplateRow = {
  name: string
  configuration: Config
  fabric_id: string | null
  embroidery_design_id: string | null
  thread_id: string | null
}

export function toDraft(config: Config): Draft {
  const embroideries = configDraftEmbroideries(config)
  return {
    garment: String(config.garment ?? defaultDraft.garment),
    size: String(config.size ?? defaultDraft.size),
    quantity: String(config.quantity ?? defaultDraft.quantity),
    fabricId: String(config.fabricId ?? ''),
    collar: String(config.collar ?? defaultDraft.collar),
    sleeve: String(config.sleeve ?? defaultDraft.sleeve),
    pockets: pockets[pocketCounts.indexOf(Number(config.pockets))] ?? defaultDraft.pockets,
    frontPleats: String(config.frontPleats ?? 0),
    backPleats: String(config.backPleats ?? 0),
    pleatWidth: String(config.pleatWidthCm ?? defaultDraft.pleatWidth),
    pleatGap: String(config.pleatGapCm ?? defaultDraft.pleatGap),
    designId: String(config.designId ?? ''),
    placement: placements[placementCodes.indexOf(String(config.placement ?? config.embroideryPlacement))] ?? defaultDraft.placement,
    threadId: String(config.threadId ?? ''),
    blockThreadIds: snapshotBlocks(config).slice(1).map(({ threadId }) => String(threadId ?? '')).join(','),
    ...(embroideries !== undefined ? { embroideries } : {}),
  }
}

/** Serializa una prenda del configurador al formato JSON que validan `confirm_order` y `save_workshop_quote`. */
export function garmentPayload(draft: Draft) {
  const base = {
    garment: draft.garment,
    size: draft.size,
    quantity: Number(draft.quantity),
    fabricId: draft.fabricId,
    collar: draft.collar,
    sleeve: draft.sleeve,
    pockets: pocketCounts[pockets.indexOf(draft.pockets as (typeof pockets)[number])],
    frontPleats: Number(draft.frontPleats),
    backPleats: Number(draft.backPleats),
    pleatWidthCm: Number(draft.pleatWidth),
    pleatGapCm: Number(draft.pleatGap),
  }
  if (draft.embroideries !== undefined) {
    return {
      ...base,
      embroideries: draft.embroideries.map((item) => ({
        zone: item.zone,
        designId: item.designId,
        threadIds: [...item.threadIds],
        repeat: Number(item.repeat),
        mirror: item.mirror,
      })),
    }
  }
  const extra = extraBlockThreads(draft)
  return {
    ...base,
    designId: draft.designId || null,
    threadId: draft.designId ? draft.threadId : null,
    placement: draft.designId ? placementCodes[placements.indexOf(draft.placement as (typeof placements)[number])] : null,
    ...(draft.designId && extra.length ? { threadIds: [draft.threadId, ...extra] } : {}),
  }
}

/** Hilo como aparece en la ficha: nombre y, si se conoce, la clave del catálogo para pedirlo en el taller. */
export function threadLabel(name: string | undefined, code?: string) {
  const label = name?.trim() ?? ''
  const key = code?.trim()
  return key && label ? `${label} · clave ${key}` : label || (key ? `Clave ${key}` : '')
}

export function orderConfirmation(workshop: string, customer: string, draft: Draft, price: string, deposit: string) {
  const unitCents = parseAmountCents(price)
  const depositCents = parseAmountCents(deposit)
  if (!unitCents || depositCents === undefined || unitCents > 2147483647 || depositCents > 2147483647) {
    throw new Error('Revisa que el precio y el anticipo estén dentro del rango permitido.')
  }
  return {
    p_workshop: workshop,
    p_customer: customer,
    p_unit_cents: unitCents,
    p_deposit_cents: depositCents,
    p_garment: garmentPayload(draft),
  }
}

function toSheet({ revision, snapshot, issued_at }: SheetRow): Sheet {
  return {
    draft: toDraft(snapshot), approvedAt: issued_at, revision,
    fabric: String(snapshot.fabricName ?? ''), design: snapshot.designName ? String(snapshot.designName) : undefined,
    thread: snapshot.threadName ? String(snapshot.threadName) : undefined,
    threadBlocks: snapshotBlocks(snapshot).length ? snapshotBlocks(snapshot).map((item, index) => ({
      block: Number(item.block ?? index + 1), name: String(item.threadName ?? ''),
      code: item.threadCode ? String(item.threadCode) : undefined,
    })) : undefined,
    designStitches: typeof snapshot.designStitches === 'number' ? snapshot.designStitches : undefined,
    embroideries: snapshotEmbroideries(snapshot),
  }
}

function sheetSummary(sheet: Sheet) {
  const embroideryNote = sheet.embroideries?.length
    ? [...new Set(sheet.embroideries.map(({ design }) => design))].join(' · ')
    : sheet.design
  return {
    garment: `${sheet.draft.garment} · ${sheet.draft.quantity} pieza(s)`,
    specs: [`Talla ${sheet.draft.size}`, sheet.fabric, embroideryNote].filter(Boolean).join(' · '),
  }
}

function toSale(row: SaleRow): Order {
  const latest = row.sheets.reduce<SheetRow | undefined>((last, item) => !last || item.revision > last.revision ? item : last, undefined)
  const sheet = latest ? toSheet(latest) : undefined
  const first = row.garments[0]
  const totalCents = row.garments.reduce((total, { quantity, unit_price_cents }) => total + quantity * unit_price_cents, 0)
  const payments: Payment[] = row.payments.map(({ amount_cents, paid_at, kind }) => ({
    cents: amount_cents, at: paid_at, kind: kind === 'deposit' ? 'Anticipo' : 'Abono',
  }))
  payments.sort((a, b) => a.at.localeCompare(b.at))
  const salesSummary = sheet ? sheetSummary(sheet) : {
    garment: first ? `${first.garment} · ${first.quantity} pieza(s)` : 'Pedido',
    specs: first ? `Talla ${first.size}` : '',
  }
  return {
    id: row.folio, customerId: row.customer_id, customer: row.customer?.name ?? 'Cliente del taller',
    ...salesSummary, stage: stageNames[row.production?.stage ?? ''] ?? 'Pendiente',
    updatedAt: row.production?.updated_at ?? row.confirmed_at,
    balance: (totalCents - payments.reduce((total, payment) => total + payment.cents, 0)) / 100,
    sheet, sale: { draft: sheet?.draft ?? toDraft(first ?? {}), approvedAt: row.confirmed_at, totalCents, payments },
  }
}

const salesColumns = 'folio,customer_id,confirmed_at,customer:customers(name),garments:order_garments(garment,size,quantity,unit_price_cents),payments(kind,amount_cents,paid_at),production:production_orders(stage,updated_at),sheets:technical_sheets(revision,snapshot,issued_at)'

export async function loadGarmentTemplates(
  client: SupabaseClient, workshop: string, signal: AbortSignal,
): Promise<GarmentTemplateRow[]> {
  const { data, error } = await client.from('garment_templates')
    .select('name,configuration,fabric_id,embroidery_design_id,thread_id')
    .eq('workshop_id', workshop).order('name').abortSignal(signal)
  if (error) throw error
  return data as unknown as GarmentTemplateRow[]
}

export async function confirmWorkshopOrder(
  client: SupabaseClient,
  payload: ReturnType<typeof orderConfirmation> & { p_request: string },
): Promise<string> {
  const { data, error } = await client.rpc('confirm_workshop_order', payload)
  if (error) {
    if (error.code === '22023' || error.code === '42501') throw new Error(error.message)
    throw new Error('No pudimos verificar el guardado. Intenta confirmar de nuevo.')
  }
  if (typeof data !== 'string' || !data) throw new Error('Supabase no devolvió el folio. Intenta confirmar de nuevo.')
  return data
}

export async function loadSales(client: SupabaseClient, workshop: string, signal: AbortSignal, folio?: string) {
  const pageSize = 200
  const orders: Order[] = []
  for (let offset = 0; ; offset += pageSize) {
    let query = client.from('orders').select(salesColumns).eq('workshop_id', workshop).eq('status', 'confirmed')
    if (folio) query = query.eq('folio', folio)
    const { data, error } = await query.order('confirmed_at', { ascending: false }).order('id')
      .range(offset, offset + pageSize - 1).abortSignal(signal)
    if (error) throw error
    orders.push(...(data as unknown as SaleRow[]).map(toSale))
    if (data.length < pageSize) return orders
  }
}

export async function loadProduction(client: SupabaseClient, workshop: string, signal: AbortSignal, folio?: string) {
  const pageSize = 200
  const orders: Order[] = []
  for (let offset = 0; ; offset += pageSize) {
    let query = client.rpc('workshop_production_board', { p_workshop: workshop })
    if (folio) query = query.eq('folio', folio)
    const { data, error } = await query.order('updated_at', { ascending: false }).order('folio')
      .range(offset, offset + pageSize - 1).abortSignal(signal)
    if (error) throw error
    orders.push(...(data as ProductionRow[]).map((row) => {
      const sheet = toSheet(row)
      return {
        id: row.folio, customer: '', ...sheetSummary(sheet), sheet,
        balance: 0, stage: stageNames[row.stage] ?? 'Pendiente', updatedAt: row.updated_at,
        deliveryReady: row.stage === 'ready' ? row.delivery_ready === true : undefined,
      }
    }))
    if (data.length < pageSize) return orders
  }
}

export async function saveOrderPayment(
  client: SupabaseClient, workshop: string, folio: string, request: string, cents: number,
) {
  const { data, error } = await client.rpc('record_workshop_payment', {
    p_workshop: workshop, p_folio: folio, p_request: request, p_amount_cents: cents,
  })
  if (error) throw error
  if (typeof data !== 'string' || !data) throw new Error('Supabase no devolvió la referencia del abono.')
  return data
}

export async function moveProductionOrder(client: SupabaseClient, workshop: string, order: Order) {
  const current = Object.entries(stageNames).find(([, label]) => label === order.stage)?.[0]
  if (!current) throw new Error('No se reconoció la etapa del pedido.')
  const { data, error } = await client.rpc('advance_workshop_production', {
    p_workshop: workshop, p_folio: order.id, p_expected_stage: current,
  })
  if (error) throw error
  const stage = stageNames[data?.stage]
  if (!stage || typeof data.updated_at !== 'string') throw new Error('Supabase no devolvió la etapa del pedido.')
  return {
    stage,
    updatedAt: data.updated_at as string,
    deliveryReady: stage === 'Listo para entrega' ? data.delivery_ready === true : undefined,
  }
}
