// src/domain/sales.ts
export type CartLine = { itemId: string; quantity: number; unitCents: number; expectedStock: number }
export type CartTotals = { subtotal: number; discount: number; total: number }

const intMax = 2_147_483_647
const safe = (value: number, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(value) && value >= 0 && value <= max

function lineIsValid(line: CartLine) {
  return Boolean(line.itemId.trim()) && safe(line.quantity, intMax) && line.quantity > 0
    && safe(line.unitCents, intMax) && safe(line.expectedStock, intMax)
}

export function cartTotals(lines: readonly CartLine[], discount: number): CartTotals {
  if (lines.length > 50 || lines.some(line => !lineIsValid(line))) {
    throw new RangeError('Revisa las cantidades y los precios.')
  }
  if (new Set(lines.map(line => line.itemId)).size !== lines.length) {
    throw new RangeError('Agrupa cada prenda en una única línea.')
  }
  const subtotal = lines.reduce((sum, line) => sum + BigInt(line.quantity) * BigInt(line.unitCents), 0n)
  if (subtotal > BigInt(Number.MAX_SAFE_INTEGER) || !safe(discount) || BigInt(discount) > subtotal) {
    throw new RangeError('Revisa el subtotal y el descuento.')
  }
  return { subtotal: Number(subtotal), discount, total: Number(subtotal) - discount }
}

export function changeDue(total: number, cashReceived: number) {
  if (!safe(total) || !safe(cashReceived) || cashReceived < total) {
    throw new RangeError('El efectivo recibido debe cubrir el importe.')
  }
  return cashReceived - total
}

// Stock es el mapa de existencias vigentes del catálogo, por id de prenda.
export function validateCart(lines: readonly CartLine[], stock: ReadonlyMap<string, number>): string | undefined {
  if (!lines.length || lines.length > 50) return 'Agrega entre 1 y 50 prendas distintas.'
  const items = new Set<string>()
  for (const line of lines) {
    if (!lineIsValid(line) || items.has(line.itemId)) return 'Revisa las cantidades, precios y prendas repetidas.'
    items.add(line.itemId)
    const quantity = stock.get(line.itemId)
    if (quantity === undefined || !safe(quantity, intMax)) return 'Actualiza las prendas del catálogo.'
    if (quantity !== line.expectedStock) return 'La existencia cambió. Actualiza el carrito.'
    if (line.quantity > quantity) return 'La venta supera la existencia disponible.'
  }
  return undefined
}

export function stockLevel(quantity: number, threshold: number): 'ok' | 'low' | 'out' {
  if (!Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(threshold) || threshold < 0) {
    throw new RangeError('Revisa los valores de existencia.')
  }
  return quantity === 0 ? 'out' : quantity <= threshold ? 'low' : 'ok'
}
