// Reglas del inventario de telas, hilos y bordados.
// Supabase limita las altas y correcciones a Administración (migración workshop_inventory_admin).

export type InventoryKind = 'fabrics' | 'threads' | 'embroideries'
export type InventoryItem = {
  id: string; code: string; name: string; meters?: number; spools?: number
  /** Color real hexadecimal (#RRGGBB) de la tela o del hilo, usado en el dibujo de la prenda. */
  colorHex?: string
  /** Rutas en Supabase Storage de la imagen de referencia y del archivo .DST de un bordado. */
  referencePath?: string; dstPath?: string
  /** Datos leídos del .DST al cargarlo: puntadas, bloques de color y tamaño en mm. */
  dstInfo?: DstInfo
}
export type DstInfo = { stitches: number; blocks: number; widthMm: number; heightMm: number }
export type InventoryCatalog = Record<InventoryKind, InventoryItem[]>
export type InventoryFields = { code: string; name: string; stock?: number }
export type InventoryIssue = { field: 'code' | 'name' | 'stock' | 'reason' | 'note'; message: string }

export const inventoryLimits = { code: 40, name: 100, meters: 999_999_999.999, spools: 999_999 } as const

/** Valida una alta (con clave) o una corrección (sin clave) antes de guardarla. */
export function parseInventoryFields(kind: InventoryKind, input: { code?: string; name: string; stock: string }):
  InventoryFields | InventoryIssue {
  const code = input.code?.trim() ?? ''
  const name = input.name.trim()
  if (input.code !== undefined && (!code || code.length > inventoryLimits.code)) {
    return { field: 'code', message: `Escribe una clave de hasta ${inventoryLimits.code} caracteres.` }
  }
  if (!name || name.length > inventoryLimits.name) {
    return { field: 'name', message: `Escribe un nombre de hasta ${inventoryLimits.name} caracteres.` }
  }
  if (kind === 'embroideries') return { code, name }
  const stock = input.stock.trim()
  if (kind === 'fabrics') {
    const meters = Number(stock.replace(',', '.'))
    if (!/^\d+(?:[.,]\d{1,3})?$/.test(stock) || meters > inventoryLimits.meters) {
      return { field: 'stock', message: 'Ingresa los metros contados, igual o mayor que cero y con hasta tres decimales.' }
    }
    return { code, name, stock: meters }
  }
  const spools = Number(stock)
  if (!/^\d+$/.test(stock) || spools > inventoryLimits.spools) {
    return { field: 'stock', message: 'Ingresa un número entero de carretes igual o mayor que cero.' }
  }
  return { code, name, stock: spools }
}

export function inventoryStock(kind: InventoryKind, item: InventoryItem) {
  return kind === 'fabrics' ? item.meters : kind === 'threads' ? item.spools : undefined
}

export type InventoryStockFilter = 'all' | 'available' | 'empty'

export function matchesInventoryStock(kind: InventoryKind, item: InventoryItem, filter: InventoryStockFilter) {
  if (filter === 'all') return true
  const stock = inventoryStock(kind, item)
  return stock !== undefined && (filter === 'available' ? stock > 0 : stock === 0)
}

export function sortInventory(items: InventoryItem[]) {
  return [...items].sort((a, b) => a.name.localeCompare(b.name, 'es-MX'))
}

/** Reemplaza o agrega un registro y conserva el orden alfabético. */
export function putInventoryItem(items: InventoryItem[], item: InventoryItem) {
  return sortInventory([...items.filter(({ id }) => id !== item.id), item])
}

export function hasSameStock(kind: InventoryKind, item: InventoryItem, fields: Omit<InventoryFields, 'code'>) {
  return item.name === fields.name &&
    inventoryStock(kind, item) === (kind === 'embroideries' ? undefined : fields.stock ?? 0)
}

/** Motivos de corrección de existencia. Coinciden con los que acepta `correct_workshop_stock` en Supabase. */
export const adjustmentReasons = ['Conteo físico', 'Compra recibida', 'Uso en producción', 'Merma o daño', 'Otro'] as const
export type AdjustmentReason = (typeof adjustmentReasons)[number]
export const adjustmentNoteLimit = 200

/** Corrección anotada en el registro de inventario. `previous` falta en el alta del registro. */
export type InventoryAdjustment = {
  id: string; previous?: number; next: number; reason: string; note?: string; author?: string; at: string
}

/** El motivo solo se exige si cambia la existencia; "Otro" pide detalle. */
export function parseAdjustment(input: { reason: string; note: string }, stockChanged: boolean):
  { reason?: AdjustmentReason; note?: string } | InventoryIssue {
  const note = input.note.trim()
  if (note.length > adjustmentNoteLimit) {
    return { field: 'note', message: `El detalle admite hasta ${adjustmentNoteLimit} caracteres.` }
  }
  if (!stockChanged) return {}
  const reason = adjustmentReasons.find((option) => option === input.reason)
  if (!reason) return { field: 'reason', message: 'Elige el motivo de la corrección.' }
  if (reason === 'Otro' && !note) return { field: 'note', message: 'Explica el motivo en el detalle.' }
  return { reason, note: note || undefined }
}
