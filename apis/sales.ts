import type { SupabaseClient } from '@supabase/supabase-js'
import type { CartLine } from '../front/src/domain/sales'

export const paymentMethods = ['Efectivo', 'Tarjeta', 'Transferencia'] as const
export type PaymentMethod = typeof paymentMethods[number]

export type SalePaymentInput = {
  method: PaymentMethod
  amountCents: number
  cashReceivedCents?: number
}

export type CounterSaleLine = {
  position: number
  itemId: string
  itemCode: string
  garment: string
  size: string
  quantity: number
  unitPriceCents: number
  lineTotalCents: number
}

export type CounterSalePayment = {
  position: number
  method: PaymentMethod
  amountCents: number
  cashReceivedCents?: number
}

export type CounterSaleRecord = {
  id: string
  folio: string
  customerId?: string
  customerName?: string
  subtotalCents: number
  discountCents: number
  totalCents: number
  status: 'completed' | 'cancelled'
  cancelReason?: string
  cancelledAt?: string
  createdAt: string
  lines: CounterSaleLine[]
  payments: CounterSalePayment[]
}

type SaleRow = {
  id: string
  folio: string
  customer_id: string | null
  subtotal_cents: number
  discount_cents: number
  total_cents: number
  status: 'completed' | 'cancelled'
  cancel_reason: string | null
  cancelled_at: string | null
  created_at: string
  customer: { name: string } | null
  lines: {
    position: number
    item_id: string
    item_code: string
    garment: string
    size: string
    quantity: number
    unit_price_cents: number
    line_total_cents: number
  }[]
  payments: {
    position: number
    method: PaymentMethod
    amount_cents: number
    cash_received_cents: number | null
  }[]
}

export async function loadCounterSales(
  client: SupabaseClient, workshop: string, signal: AbortSignal,
): Promise<CounterSaleRecord[]> {
  const { data, error } = await client.from('counter_sales')
    .select(
      'id,folio,customer_id,subtotal_cents,discount_cents,total_cents,status,cancel_reason,cancelled_at,created_at,'
      + 'customer:customers(name),'
      + 'lines:counter_sale_lines(position,item_id,item_code,garment,size,quantity,unit_price_cents,line_total_cents),'
      + 'payments:counter_sale_payments(position,method,amount_cents,cash_received_cents)',
    )
    .eq('workshop_id', workshop)
    .order('created_at', { ascending: false })
    .abortSignal(signal)
  if (error) throw error
  return (data as unknown as SaleRow[]).map((row) => ({
    id: row.id,
    folio: row.folio,
    customerId: row.customer_id ?? undefined,
    customerName: row.customer?.name ?? undefined,
    subtotalCents: Number(row.subtotal_cents),
    discountCents: Number(row.discount_cents),
    totalCents: Number(row.total_cents),
    status: row.status,
    cancelReason: row.cancel_reason ?? undefined,
    cancelledAt: row.cancelled_at ?? undefined,
    createdAt: row.created_at,
    lines: (row.lines ?? []).slice().sort((a, b) => a.position - b.position).map((line) => ({
      position: line.position,
      itemId: line.item_id,
      itemCode: line.item_code,
      garment: line.garment,
      size: line.size,
      quantity: line.quantity,
      unitPriceCents: Number(line.unit_price_cents),
      lineTotalCents: Number(line.line_total_cents),
    })),
    payments: (row.payments ?? []).slice().sort((a, b) => a.position - b.position).map((pay) => ({
      position: pay.position,
      method: pay.method,
      amountCents: Number(pay.amount_cents),
      cashReceivedCents: pay.cash_received_cents === null ? undefined : Number(pay.cash_received_cents),
    })),
  }))
}

export async function registerWorkshopSale(
  client: SupabaseClient,
  input: {
    workshop: string
    requestId: string
    customerId: string | null
    lines: readonly CartLine[]
    discountCents: number
    payments: readonly SalePaymentInput[]
  },
): Promise<string> {
  const payloadLines = input.lines.map((line) => ({
    itemId: line.itemId,
    quantity: line.quantity,
    unitCents: line.unitCents,
    expectedStock: line.expectedStock,
  }))
  const payloadPayments = input.payments.map((pay) =>
    pay.method === 'Efectivo'
      ? { method: pay.method, amountCents: pay.amountCents, cashReceivedCents: pay.cashReceivedCents ?? pay.amountCents }
      : { method: pay.method, amountCents: pay.amountCents },
  )
  const { data, error } = await client.rpc('register_workshop_sale', {
    p_workshop: input.workshop,
    p_request: input.requestId,
    p_customer: input.customerId,
    p_lines: payloadLines,
    p_discount_cents: input.discountCents,
    p_payments: payloadPayments,
  })
  if (error) throw error
  if (typeof data !== 'string' || !data) throw new Error('Supabase no devolvió el folio de la venta.')
  return data
}

export async function cancelWorkshopSale(
  client: SupabaseClient, workshop: string, folio: string, reason: string,
) {
  const { error } = await client.rpc('cancel_workshop_sale', {
    p_workshop: workshop,
    p_folio: folio,
    p_reason: reason.trim(),
  })
  if (error) throw error
}
