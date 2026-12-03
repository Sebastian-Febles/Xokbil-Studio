import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  AdjustmentReason, InventoryAdjustment, InventoryCatalog, InventoryFields, InventoryItem, InventoryKind,
} from '../front/src/domain/inventory'

export const inventoryTables = { fabrics: 'fabrics', threads: 'threads', embroideries: 'embroidery_designs' } as const
export const stockColumns = { fabrics: 'stock_meters', threads: 'stock_spools' } as const
export type InventoryRow = {
  id: string; code: string; name: string; stock_meters?: number | string; stock_spools?: number
  color_hex?: string | null
  reference_path?: string | null; dst_path?: string | null
  stitch_count?: number | null; color_blocks?: number | null; width_mm?: number | string | null; height_mm?: number | string | null
}

function sortByName<T extends { name: string }>(items: readonly T[]) {
  return items.slice().sort((a, b) => a.name.localeCompare(b.name, 'es-MX'))
}

export function inventoryColumns(kind: InventoryKind) {
  return kind === 'embroideries'
    ? 'id,code,name,reference_path,dst_path,stitch_count,color_blocks,width_mm,height_mm'
    : `id,code,name,${stockColumns[kind]},color_hex`
}

export function toInventoryItem(kind: InventoryKind, row: InventoryRow): InventoryItem {
  const item = { id: row.id, code: row.code, name: row.name }
  if (kind === 'fabrics') return { ...item, meters: Number(row.stock_meters), colorHex: row.color_hex ?? undefined }
  if (kind === 'threads') return { ...item, spools: Number(row.stock_spools), colorHex: row.color_hex ?? undefined }
  const dstInfo = row.color_blocks && row.stitch_count ? {
    stitches: row.stitch_count, blocks: row.color_blocks, widthMm: Number(row.width_mm ?? 0), heightMm: Number(row.height_mm ?? 0),
  } : undefined
  return { ...item, referencePath: row.reference_path ?? undefined, dstPath: row.dst_path ?? undefined, dstInfo }
}

async function loadInventoryKind(client: SupabaseClient, workshop: string, kind: InventoryKind, signal: AbortSignal) {
  const { data, error } = await client.from(inventoryTables[kind]).select(inventoryColumns(kind))
    .eq('workshop_id', workshop).order('name').abortSignal(signal)
  if (error) throw error
  return sortByName((data as unknown as InventoryRow[]).map((row) => toInventoryItem(kind, row)))
}

export async function loadInventory(client: SupabaseClient, workshop: string, signal: AbortSignal): Promise<InventoryCatalog> {
  const [fabrics, threads, embroideries] = await Promise.all((['fabrics', 'threads', 'embroideries'] as const)
    .map((kind) => loadInventoryKind(client, workshop, kind, signal)))
  return { fabrics, threads, embroideries }
}

export type StockKind = Exclude<InventoryKind, 'embroideries'>
export type StockCorrection = { name: string; stock: number; reason?: AdjustmentReason; note?: string }

/** Da de alta una tela, un hilo o un bordado con id estable para reintentos seguros. */
export async function insertInventoryItem(
  client: SupabaseClient, workshop: string, kind: InventoryKind, id: string, fields: InventoryFields,
): Promise<{ item: InventoryItem } | { status: 'forbidden' | 'duplicate-code' }> {
  const row: Record<string, unknown> = { workshop_id: workshop, id, code: fields.code, name: fields.name }
  if (kind !== 'embroideries') row[stockColumns[kind]] = fields.stock ?? 0
  const { data: saved, error } = await client.from(inventoryTables[kind]).insert(row).select(inventoryColumns(kind)).single()
  if (error?.code === '42501') return { status: 'forbidden' }
  if (error?.code === '23505') {
    const existing = await findInventoryItem(client, workshop, kind, id)
    if (!existing) return { status: 'duplicate-code' }
    return { item: existing }
  }
  if (error) throw error
  return { item: toInventoryItem(kind, saved as unknown as InventoryRow) }
}

/** Actualiza el nombre de un bordado validando el nombre esperado para evitar sobrescrituras. */
export async function updateEmbroideryName(
  client: SupabaseClient, workshop: string, expected: InventoryItem, nextName: string,
): Promise<{ item: InventoryItem } | { status: 'forbidden' | 'not-found' | 'conflict'; current?: InventoryItem }> {
  const { data: rows, error } = await client.from(inventoryTables.embroideries).update({ name: nextName })
    .eq('workshop_id', workshop).eq('id', expected.id).eq('name', expected.name).select(inventoryColumns('embroideries'))
  if (error?.code === '42501') return { status: 'forbidden' }
  if (error) throw error
  if (rows.length) return { item: toInventoryItem('embroideries', rows[0] as unknown as InventoryRow) }
  const current = await findInventoryItem(client, workshop, 'embroideries', expected.id)
  if (!current) return { status: 'not-found' }
  return { status: 'conflict', current }
}

/** Corrige nombre y existencia con `correct_workshop_stock`, que anota el cambio en el registro con motivo y autor. */
export async function correctStock(client: SupabaseClient, workshop: string, kind: StockKind, expected: InventoryItem,
  fields: StockCorrection): Promise<InventoryItem> {
  const { data, error } = await client.rpc('correct_workshop_stock', {
    p_workshop: workshop, p_kind: kind, p_item: expected.id, p_expected_name: expected.name,
    p_expected_stock: (kind === 'fabrics' ? expected.meters : expected.spools) ?? 0,
    p_name: fields.name, p_stock: fields.stock, p_reason: fields.reason ?? null, p_note: fields.note ?? null,
  })
  if (error) throw error
  const row = data as { id: string; code: string; name: string; stock: number | string }
  return {
    ...toInventoryItem(kind, { id: row.id, code: row.code, name: row.name, [stockColumns[kind]]: row.stock } as InventoryRow),
    colorHex: expected.colorHex,
  }
}

/** Asigna o borra el color real hexadecimal (#RRGGBB) de una tela o un hilo. Solo Administración. */
export async function setMaterialColor(
  client: SupabaseClient, workshop: string, kind: StockKind, itemId: string, colorHex: string | null,
) {
  const { error } = await client.rpc('set_workshop_material_color', {
    p_workshop: workshop, p_kind: kind, p_item: itemId, p_color: colorHex,
  })
  if (error) throw error
}

type AdjustmentRow = {
  id: string; previous_stock: number | string | null; new_stock: number | string; reason: string
  note: string | null; adjusted_by_email: string | null; adjusted_at: string
}

/** Últimas correcciones de un registro. Solo Administración puede consultarlas. */
export async function loadAdjustments(client: SupabaseClient, workshop: string, itemId: string, limit = 10):
  Promise<InventoryAdjustment[]> {
  const { data, error } = await client.from('inventory_adjustments')
    .select('id,previous_stock,new_stock,reason,note,adjusted_by_email,adjusted_at')
    .eq('workshop_id', workshop).eq('item_id', itemId).order('adjusted_at', { ascending: false }).limit(limit)
  if (error) throw error
  return (data as AdjustmentRow[]).map((row) => ({
    id: row.id, previous: row.previous_stock === null ? undefined : Number(row.previous_stock), next: Number(row.new_stock),
    reason: row.reason, note: row.note ?? undefined, author: row.adjusted_by_email ?? undefined, at: row.adjusted_at,
  }))
}

export type WorkshopAdjustmentEntry = {
  id: string
  kind: 'fabrics' | 'threads'
  itemId: string
  previous?: number
  next: number
  reason: string
  note?: string
  author?: string
  at: string
}

type WorkshopAdjustmentRow = AdjustmentRow & {
  item_kind: 'fabrics' | 'threads'
  item_id: string
}

/** Últimas correcciones del taller completo. Solo Administración puede consultarlas. */
export async function loadWorkshopAdjustments(
  client: SupabaseClient, workshop: string, signal: AbortSignal, limit = 100,
): Promise<WorkshopAdjustmentEntry[]> {
  const { data, error } = await client.from('inventory_adjustments')
    .select('id,item_kind,item_id,previous_stock,new_stock,reason,note,adjusted_by_email,adjusted_at')
    .eq('workshop_id', workshop).order('adjusted_at', { ascending: false }).limit(limit).abortSignal(signal)
  if (error) throw error
  return (data as WorkshopAdjustmentRow[]).map((row) => ({
    id: row.id,
    kind: row.item_kind,
    itemId: row.item_id,
    previous: row.previous_stock === null ? undefined : Number(row.previous_stock),
    next: Number(row.new_stock),
    reason: row.reason,
    note: row.note ?? undefined,
    author: row.adjusted_by_email ?? undefined,
    at: row.adjusted_at,
  }))
}

export async function findInventoryItem(client: SupabaseClient, workshop: string, kind: InventoryKind, id: string) {
  const { data, error } = await client.from(inventoryTables[kind]).select(inventoryColumns(kind))
    .eq('workshop_id', workshop).eq('id', id).maybeSingle()
  if (error) throw error
  return data ? toInventoryItem(kind, data as unknown as InventoryRow) : undefined
}

/** Consulta los metadatos vigentes del diseño y del hilo para mostrar la ficha técnica. */
export async function loadSheetEmbroideryCatalogMeta(
  client: SupabaseClient, workshop: string, designId: string, threadId?: string,
): Promise<{
  design: { code: string; referencePath?: string; dstPath?: string } | null
  threadCode?: string
}> {
  const [designResult, threadResult] = await Promise.all([
    client.from('embroidery_designs').select('code,reference_path,dst_path')
      .eq('workshop_id', workshop).eq('id', designId).maybeSingle(),
    threadId
      ? client.from('threads').select('code').eq('workshop_id', workshop).eq('id', threadId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])
  const designRow = designResult.error ? null : designResult.data
  const threadCode = threadResult.error ? undefined : threadResult.data?.code
  return {
    design: designRow ? {
      code: designRow.code,
      referencePath: designRow.reference_path ?? undefined,
      dstPath: designRow.dst_path ?? undefined,
    } : null,
    threadCode,
  }
}
