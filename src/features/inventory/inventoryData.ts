import type { SupabaseClient } from '@supabase/supabase-js'
import { sortInventory, type InventoryCatalog, type InventoryItem, type InventoryKind } from '../../domain/inventory'

export const inventoryTables = { fabrics: 'fabrics', threads: 'threads', embroideries: 'embroidery_designs' } as const
export const stockColumns = { fabrics: 'stock_meters', threads: 'stock_spools' } as const
export type InventoryRow = {
  id: string; code: string; name: string; stock_meters?: number | string; stock_spools?: number
  reference_path?: string | null; dst_path?: string | null
}

export function inventoryColumns(kind: InventoryKind) {
  return kind === 'embroideries' ? 'id,code,name,reference_path,dst_path' : `id,code,name,${stockColumns[kind]}`
}

export function toInventoryItem(kind: InventoryKind, row: InventoryRow): InventoryItem {
  const item = { id: row.id, code: row.code, name: row.name }
  if (kind === 'fabrics') return { ...item, meters: Number(row.stock_meters) }
  if (kind === 'threads') return { ...item, spools: Number(row.stock_spools) }
  return { ...item, referencePath: row.reference_path ?? undefined, dstPath: row.dst_path ?? undefined }
}

async function loadInventoryKind(client: SupabaseClient, workshop: string, kind: InventoryKind, signal: AbortSignal) {
  const { data, error } = await client.from(inventoryTables[kind]).select(inventoryColumns(kind))
    .eq('workshop_id', workshop).order('name').abortSignal(signal)
  if (error) throw error
  return sortInventory((data as unknown as InventoryRow[]).map((row) => toInventoryItem(kind, row)))
}

export async function loadInventory(client: SupabaseClient, workshop: string, signal: AbortSignal): Promise<InventoryCatalog> {
  const [fabrics, threads, embroideries] = await Promise.all((['fabrics', 'threads', 'embroideries'] as const)
    .map((kind) => loadInventoryKind(client, workshop, kind, signal)))
  return { fabrics, threads, embroideries }
}

export async function findInventoryItem(client: SupabaseClient, workshop: string, kind: InventoryKind, id: string) {
  const { data, error } = await client.from(inventoryTables[kind]).select(inventoryColumns(kind))
    .eq('workshop_id', workshop).eq('id', id).maybeSingle()
  if (error) throw error
  return data ? toInventoryItem(kind, data as unknown as InventoryRow) : undefined
}
