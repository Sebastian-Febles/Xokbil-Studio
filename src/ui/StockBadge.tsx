import { stockLevel as domainStockLevel } from '../domain/sales'

export const DEFAULT_STOCK_THRESHOLDS = {
  fabricMeters: 5,
  threadSpools: 2,
  garments: 2,
} as const

export type StockLevel = 'out' | 'low' | 'ok'

export function stockLevel(quantity: number, threshold: number): StockLevel {
  return domainStockLevel(Math.max(0, quantity), Math.max(0, threshold))
}

const levelLabel: Record<StockLevel, string> = {
  out: 'Agotada',
  low: 'Baja',
  ok: 'Disponible',
}

const numberFmt = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 3 })

export function StockBadge({
  quantity, threshold, unit, showQuantity = true,
}: {
  quantity: number
  threshold: number
  unit?: string
  showQuantity?: boolean
}) {
  const level = stockLevel(quantity, threshold)
  const qtyText = showQuantity
    ? `${numberFmt.format(quantity)}${unit ? ` ${unit}` : ''}`
    : ''
  return <span className="stock-badge" data-level={level}>
    {levelLabel[level]}{qtyText ? ` · ${qtyText}` : ''}
  </span>
}
