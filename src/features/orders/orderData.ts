import type { SupabaseClient } from '@supabase/supabase-js'
import { blankDraft, blockThreads, parseCents, placements, pockets, type Draft, type Order, type Payment, type Sheet, type Stage } from '../../domain/orders.ts'

const stageNames: Record<string, Stage> = {
  pending: 'Pendiente', cutting: 'En corte', embroidery: 'En bordado',
  assembly: 'En armado', ready: 'Listo para entrega', delivered: 'Entregado',
}
const pocketCounts = [0, 2, 4]
const placementCodes = ['front-left', 'front-right', 'back']
type Config = Record<string, unknown>
type SnapshotBlock = { block?: unknown; threadId?: unknown; threadName?: unknown; threadCode?: unknown }

function snapshotBlocks(config: Config): SnapshotBlock[] {
  return Array.isArray(config.threadBlocks) ? config.threadBlocks.filter((item) => item && typeof item === 'object') : []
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

export function toDraft(config: Config): Draft {
  return {
    garment: String(config.garment ?? blankDraft.garment),
    size: String(config.size ?? blankDraft.size),
    quantity: String(config.quantity ?? blankDraft.quantity),
    fabricId: String(config.fabricId ?? ''),
    collar: String(config.collar ?? blankDraft.collar),
    sleeve: String(config.sleeve ?? blankDraft.sleeve),
    pockets: pockets[pocketCounts.indexOf(Number(config.pockets))] ?? blankDraft.pockets,
    frontPleats: String(config.frontPleats ?? 0),
    backPleats: String(config.backPleats ?? 0),
    pleatWidth: String(config.pleatWidthCm ?? blankDraft.pleatWidth),
    pleatGap: String(config.pleatGapCm ?? blankDraft.pleatGap),
    designId: String(config.designId ?? ''),
    placement: placements[placementCodes.indexOf(String(config.placement ?? config.embroideryPlacement))] ?? blankDraft.placement,
    threadId: String(config.threadId ?? ''),
    blockThreadIds: snapshotBlocks(config).slice(1).map(({ threadId }) => String(threadId ?? '')).join(','),
  }
}

/** Hilo como aparece en la ficha: nombre y, si se conoce, la clave del catálogo para pedirlo en el taller. */
export function threadLabel(name: string | undefined, code?: string) {
  const label = name?.trim() ?? ''
  const key = code?.trim()
  return key && label ? `${label} · clave ${key}` : label || (key ? `Clave ${key}` : '')
}

export function orderConfirmation(workshop: string, customer: string, draft: Draft, price: string, deposit: string) {
  const unitCents = parseCents(price)
  const depositCents = parseCents(deposit)
  if (!unitCents || depositCents === undefined || unitCents > 2147483647 || depositCents > 2147483647) {
    throw new Error('Revisa que el precio y el anticipo estén dentro del rango permitido.')
  }
  return {
    p_workshop: workshop,
    p_customer: customer,
    p_unit_cents: unitCents,
    p_deposit_cents: depositCents,
    p_garment: {
      garment: draft.garment, size: draft.size, quantity: Number(draft.quantity), fabricId: draft.fabricId,
      collar: draft.collar, sleeve: draft.sleeve, pockets: pocketCounts[pockets.indexOf(draft.pockets as (typeof pockets)[number])],
      frontPleats: Number(draft.frontPleats), backPleats: Number(draft.backPleats),
      pleatWidthCm: Number(draft.pleatWidth), pleatGapCm: Number(draft.pleatGap),
      designId: draft.designId || null, threadId: draft.designId ? draft.threadId : null,
      placement: draft.designId ? placementCodes[placements.indexOf(draft.placement as (typeof placements)[number])] : null,
      // Un hilo por bloque de color, solo si el diseño tiene más de un bloque. El primero es el hilo del pedido.
      ...(draft.designId && blockThreads(draft).length ? { threadIds: [draft.threadId, ...blockThreads(draft)] } : {}),
    },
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
  }
}

function sheetSummary(sheet: Sheet) {
  return {
    garment: `${sheet.draft.garment} · ${sheet.draft.quantity} pieza(s)`,
    specs: [`Talla ${sheet.draft.size}`, sheet.fabric, sheet.design].filter(Boolean).join(' · '),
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
