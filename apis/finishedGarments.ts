import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  FinishedGarment, FinishedMovement, FinishedMovementKind, ParsedFinishedGarment, ParsedFinishedMovement,
} from '../front/src/domain/finishedGarments'

type FinishedRow = {
  id: string
  code: string
  garment: string
  size: string
  fabric_id: string
  collar: string
  sleeve: string
  design_id: string | null
  embroidery_note: string
  unit_price_cents: number
  stock: number
  photo_path: string | null
  created_at: string
  fabric: { name: string; color_hex: string | null } | null
  design: { name: string } | null
}

type MovementRow = {
  id: string
  item_id: string
  kind: FinishedMovementKind
  quantity_delta: number
  stock_before: number
  stock_after: number
  unit_price_cents: number | null
  customer_id: string | null
  note: string | null
  created_at: string
  customer: { name: string } | null
}

function toFinishedGarment(row: FinishedRow): FinishedGarment {
  return {
    id: row.id,
    code: row.code,
    garment: row.garment,
    size: row.size,
    fabricId: row.fabric_id,
    fabricName: row.fabric?.name ?? 'Tela del taller',
    fabricColorHex: row.fabric?.color_hex ?? undefined,
    collar: row.collar,
    sleeve: row.sleeve,
    designId: row.design_id ?? undefined,
    designName: row.design?.name ?? undefined,
    embroideryNote: row.embroidery_note,
    unitPriceCents: row.unit_price_cents,
    stock: row.stock,
    photoPath: row.photo_path ?? undefined,
    createdAt: row.created_at,
  }
}

const garmentColumns = 'id,code,garment,size,fabric_id,collar,sleeve,design_id,embroidery_note,unit_price_cents,stock,photo_path,created_at,fabric:fabrics(name,color_hex),design:embroidery_designs(name)'

export async function loadFinishedGarments(
  client: SupabaseClient, workshop: string, signal: AbortSignal,
): Promise<FinishedGarment[]> {
  const { data, error } = await client.from('finished_garments').select(garmentColumns)
    .eq('workshop_id', workshop).order('code').abortSignal(signal)
  if (error) throw error
  return (data as unknown as FinishedRow[]).map(toFinishedGarment)
}

export async function loadFinishedMovements(
  client: SupabaseClient, workshop: string, itemId: string, limit = 15,
): Promise<FinishedMovement[]> {
  const { data, error } = await client.from('finished_garment_movements')
    .select('id,item_id,kind,quantity_delta,stock_before,stock_after,unit_price_cents,customer_id,note,created_at,customer:customers(name)')
    .eq('workshop_id', workshop).eq('item_id', itemId).order('created_at', { ascending: false }).limit(limit)
  if (error) throw error
  return (data as unknown as MovementRow[]).map((row) => ({
    id: row.id,
    itemId: row.item_id,
    kind: row.kind,
    quantityDelta: row.quantity_delta,
    stockBefore: row.stock_before,
    stockAfter: row.stock_after,
    unitPriceCents: row.unit_price_cents ?? undefined,
    customerId: row.customer_id ?? undefined,
    customerName: row.customer?.name ?? undefined,
    note: row.note ?? undefined,
    createdAt: row.created_at,
  }))
}

export async function loadAllFinishedMovements(
  client: SupabaseClient, workshop: string, signal: AbortSignal, limit = 100,
): Promise<FinishedMovement[]> {
  const { data, error } = await client.from('finished_garment_movements')
    .select('id,item_id,kind,quantity_delta,stock_before,stock_after,unit_price_cents,customer_id,note,created_at,customer:customers(name)')
    .eq('workshop_id', workshop).order('created_at', { ascending: false }).limit(limit).abortSignal(signal)
  if (error) throw error
  return (data as unknown as MovementRow[]).map((row) => ({
    id: row.id,
    itemId: row.item_id,
    kind: row.kind,
    quantityDelta: row.quantity_delta,
    stockBefore: row.stock_before,
    stockAfter: row.stock_after,
    unitPriceCents: row.unit_price_cents ?? undefined,
    customerId: row.customer_id ?? undefined,
    customerName: row.customer?.name ?? undefined,
    note: row.note ?? undefined,
    createdAt: row.created_at,
  }))
}

export async function createFinishedGarment(
  client: SupabaseClient, workshop: string, input: ParsedFinishedGarment,
) {
  const { data, error } = await client.rpc('create_workshop_finished_garment', {
    p_workshop: workshop,
    p_code: input.code,
    p_garment: input.garment,
    p_size: input.size,
    p_fabric: input.fabricId,
    p_collar: input.collar,
    p_sleeve: input.sleeve,
    p_design: input.designId,
    p_embroidery_note: input.embroideryNote,
    p_unit_cents: input.unitPriceCents,
    p_photo_path: null,
  })
  if (error) throw error
  if (typeof data !== 'string' || !data) throw new Error('Supabase no devolvió el identificador de la prenda.')
  return data
}

export async function moveFinishedStock(
  client: SupabaseClient, workshop: string, itemId: string, expectedStock: number, movement: ParsedFinishedMovement,
) {
  const { data, error } = await client.rpc('move_workshop_finished_stock', {
    p_workshop: workshop,
    p_item: itemId,
    p_expected_stock: expectedStock,
    p_kind: movement.kind,
    p_quantity: movement.quantity,
    p_unit_cents: movement.unitPriceCents,
    p_customer: movement.customerId,
    p_note: movement.note,
  })
  if (error) throw error
  if (typeof data !== 'number') throw new Error('Supabase no devolvió la existencia actualizada.')
  return data
}
