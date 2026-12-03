// Reglas puras del inventario de prendas terminadas y sus movimientos de existencia.
import { collars, garments, parseCents, sizes, sleeves } from './orders.ts'

export const finishedMovementKinds = ['Producción terminada', 'Venta', 'Ajuste', 'Devolución'] as const
export type FinishedMovementKind = (typeof finishedMovementKinds)[number]

export type FinishedGarment = {
  id: string
  code: string
  garment: string
  size: string
  fabricId: string
  fabricName: string
  fabricColorHex?: string
  collar: string
  sleeve: string
  designId?: string
  designName?: string
  embroideryNote: string
  unitPriceCents: number
  stock: number
  photoPath?: string
  createdAt: string
}

export type FinishedMovement = {
  id: string
  itemId: string
  kind: FinishedMovementKind
  quantityDelta: number
  stockBefore: number
  stockAfter: number
  unitPriceCents?: number
  customerId?: string
  customerName?: string
  note?: string
  createdAt: string
}

export type FinishedStockBadge = 'Agotada' | 'Pocas' | undefined

/** Devuelve la etiqueta de alerta cuando quedan 2 piezas o menos. */
export function finishedStockBadge(stock: number): FinishedStockBadge {
  if (stock <= 0) return 'Agotada'
  if (stock <= 2) return 'Pocas'
  return undefined
}

export type NewFinishedGarmentInput = {
  code: string
  garment: string
  size: string
  fabricId: string
  collar: string
  sleeve: string
  designId: string
  embroideryNote: string
  unitPrice: string
}

export type ParsedFinishedGarment = {
  code: string
  garment: string
  size: string
  fabricId: string
  collar: string
  sleeve: string
  designId: string | null
  embroideryNote: string
  unitPriceCents: number
}

export function parseNewFinishedGarment(
  input: NewFinishedGarmentInput,
  validFabricIds: readonly string[],
  validDesignIds: readonly string[],
): ParsedFinishedGarment | { field: keyof NewFinishedGarmentInput; message: string } {
  const code = input.code.trim()
  if (!code || code.length > 40) {
    return { field: 'code', message: 'Escribe un código de hasta 40 caracteres.' }
  }
  if (!(garments as readonly string[]).includes(input.garment)) {
    return { field: 'garment', message: 'Elige un tipo de prenda válido.' }
  }
  if (!(sizes as readonly string[]).includes(input.size)) {
    return { field: 'size', message: 'Elige una talla válida.' }
  }
  if (!validFabricIds.includes(input.fabricId)) {
    return { field: 'fabricId', message: 'Selecciona una tela del catálogo.' }
  }
  if (!(collars as readonly string[]).includes(input.collar)) {
    return { field: 'collar', message: 'Elige un tipo de cuello válido.' }
  }
  if (!(sleeves as readonly string[]).includes(input.sleeve)) {
    return { field: 'sleeve', message: 'Elige un tipo de manga válido.' }
  }
  const designId = input.designId.trim() || null
  if (designId && !validDesignIds.includes(designId)) {
    return { field: 'designId', message: 'Selecciona un bordado del catálogo.' }
  }
  const unitPriceCents = parseCents(input.unitPrice)
  if (unitPriceCents === undefined || unitPriceCents > 2_147_483_647) {
    return { field: 'unitPrice', message: 'Ingresa un precio en MXN mayor o igual a cero.' }
  }
  return {
    code,
    garment: input.garment,
    size: input.size,
    fabricId: input.fabricId,
    collar: input.collar,
    sleeve: input.sleeve,
    designId,
    embroideryNote: input.embroideryNote.trim(),
    unitPriceCents,
  }
}

export type FinishedMovementInput = {
  quantity: string
  unitPrice?: string
  customerId?: string
  note?: string
}

export type ParsedFinishedMovement = {
  kind: FinishedMovementKind
  quantity: number
  unitPriceCents: number | null
  customerId: string | null
  note: string | null
}

/** Valida un movimiento de existencia de prenda terminada antes de enviarlo a Supabase. */
export function parseFinishedMovement(
  kind: FinishedMovementKind,
  input: FinishedMovementInput,
  currentStock: number,
): ParsedFinishedMovement | { field: 'quantity' | 'unitPrice' | 'note'; message: string } {
  const qtyText = input.quantity.trim()
  const note = input.note?.trim() || null
  if (kind === 'Ajuste') {
    if (!/^-?\d+$/.test(qtyText) || Number(qtyText) === 0 || !Number.isSafeInteger(Number(qtyText))) {
      return { field: 'quantity', message: 'Ingresa un ajuste entero distinto de cero (por ejemplo +2 o -1).' }
    }
    const delta = Number(qtyText)
    if (currentStock + delta < 0) {
      return { field: 'quantity', message: `El ajuste no puede dejar existencia negativa (actual: ${currentStock}).` }
    }
    if (!note) {
      return { field: 'note', message: 'Escribe el motivo del ajuste.' }
    }
    return { kind, quantity: delta, unitPriceCents: null, customerId: null, note }
  }

  if (!/^\d+$/.test(qtyText) || Number(qtyText) <= 0 || !Number.isSafeInteger(Number(qtyText))) {
    return { field: 'quantity', message: 'Ingresa una cantidad entera mayor que cero.' }
  }
  const quantity = Number(qtyText)
  if (kind === 'Venta') {
    if (quantity > currentStock) {
      return { field: 'quantity', message: currentStock === 0 ? 'Esta prenda está agotada.' : `Solo hay ${currentStock} en existencia.` }
    }
    const unitPriceCents = parseCents(input.unitPrice ?? '')
    if (unitPriceCents === undefined || unitPriceCents > 2_147_483_647) {
      return { field: 'unitPrice', message: 'Ingresa el precio unitario de la venta en MXN.' }
    }
    return { kind, quantity, unitPriceCents, customerId: input.customerId?.trim() || null, note }
  }

  return { kind, quantity, unitPriceCents: null, customerId: input.customerId?.trim() || null, note }
}
