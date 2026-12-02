import type { SupabaseClient } from '@supabase/supabase-js'

export type DailyIncomePoint = {
  date: string
  totalCents: number
  orderPaymentsCents: number
  cashCents: number
  cardCents: number
  transferCents: number
}

export type WorkshopReport = {
  from: string
  to: string
  incomeCents: number
  counterSalesCents: number
  purchasesCents: number
  expensesCents: number
  profitApproxCents: number
  counterSaleCount: number
  averageTicketCents: number
  dailyIncome: DailyIncomePoint[]
  piecesByGarment: { garment: string; pieces: number }[]
  confirmedOrders: { count: number; amountCents: number }
  ordersByStage: { stage: string; count: number }[]
  topDesigns: { id: string; name: string; orders: number }[]
  purchasesByCategory: { category: string; amountCents: number }[]
  expensesByCategory: { category: string; amountCents: number }[]
  receivables: {
    days0to15: number
    days16to30: number
    daysOver30: number
    totalCents: number
  }
}

export async function loadWorkshopReport(
  client: SupabaseClient, workshop: string, from: string, to: string,
): Promise<WorkshopReport> {
  const { data, error } = await client.rpc('workshop_report', {
    p_workshop: workshop,
    p_from: from,
    p_to: to,
  })
  if (error) throw error
  const raw = data as WorkshopReport
  return {
    ...raw,
    incomeCents: Number(raw.incomeCents ?? 0),
    counterSalesCents: Number(raw.counterSalesCents ?? 0),
    purchasesCents: Number(raw.purchasesCents ?? 0),
    expensesCents: Number(raw.expensesCents ?? 0),
    profitApproxCents: Number(raw.profitApproxCents ?? 0),
    counterSaleCount: Number(raw.counterSaleCount ?? 0),
    averageTicketCents: Number(raw.averageTicketCents ?? 0),
    dailyIncome: (raw.dailyIncome ?? []).map((item) => ({
      date: item.date,
      totalCents: Number(item.totalCents ?? 0),
      orderPaymentsCents: Number(item.orderPaymentsCents ?? 0),
      cashCents: Number(item.cashCents ?? 0),
      cardCents: Number(item.cardCents ?? 0),
      transferCents: Number(item.transferCents ?? 0),
    })),
    piecesByGarment: (raw.piecesByGarment ?? []).map((item) => ({
      garment: item.garment,
      pieces: Number(item.pieces ?? 0),
    })),
    ordersByStage: (raw.ordersByStage ?? []).map((item) => ({
      stage: item.stage,
      count: Number(item.count ?? 0),
    })),
    topDesigns: (raw.topDesigns ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      orders: Number(item.orders ?? 0),
    })),
    purchasesByCategory: (raw.purchasesByCategory ?? []).map((item) => ({
      category: item.category,
      amountCents: Number(item.amountCents ?? 0),
    })),
    expensesByCategory: (raw.expensesByCategory ?? []).map((item) => ({
      category: item.category,
      amountCents: Number(item.amountCents ?? 0),
    })),
    receivables: {
      days0to15: Number(raw.receivables?.days0to15 ?? 0),
      days16to30: Number(raw.receivables?.days16to30 ?? 0),
      daysOver30: Number(raw.receivables?.daysOver30 ?? 0),
      totalCents: Number(raw.receivables?.totalCents ?? 0),
    },
  }
}
