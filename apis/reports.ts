import type { SupabaseClient } from '@supabase/supabase-js'
import type { Order } from '../front/src/domain/orders'
import type { WorkshopRole } from './auth'
import { loadProduction, loadSales } from './orders'
import { loadWorkshopSettings, type WorkshopSettings } from './settings'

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

export type DashboardSnapshot = {
  orders: Order[]
  settings: WorkshopSettings
  openQuoteRows: { status: string; valid_until: string }[]
  finishedRows: { stock: number }[]
  fabricsRows: { stock_meters: number | string; color_hex: string | null }[]
  threadsRows: { stock_spools: number; color_hex: string | null }[]
  hasPriceList: boolean
  completedSalesTodayRows: { total_cents: number; created_at: string }[]
  monthExpensesCount: number
}

/** Carga en paralelo el resumen operativo de Inicio respetando las políticas de cada rol. */
export async function loadDashboardSnapshot(
  client: SupabaseClient,
  workshopId: string,
  role: WorkshopRole,
  todayIso: string,
  monthStartIso: string,
  signal: AbortSignal,
): Promise<DashboardSnapshot> {
  const canSell = role === 'admin' || role === 'counter'
  const isAdmin = role === 'admin'

  const [orders, settings, openQuoteRows, finishedRows, fabricsRows, threadsRows, hasPriceList, completedSalesTodayRows, monthExpensesCount] = await Promise.all([
    (canSell ? loadSales : loadProduction)(client, workshopId, signal),
    loadWorkshopSettings(client, workshopId, signal),
    canSell
      ? (async () => {
        try {
          const { data, error } = await client.from('quotes').select('status,valid_until')
            .eq('workshop_id', workshopId).eq('status', 'open').abortSignal(signal)
          return error || !data ? [] : (data as { status: string; valid_until: string }[])
        } catch { return [] }
      })()
      : Promise.resolve([]),
    (async () => {
      try {
        const { data, error } = await client.from('finished_garments').select('stock')
          .eq('workshop_id', workshopId).abortSignal(signal)
        return error || !data ? [] : (data as { stock: number }[])
      } catch { return [] }
    })(),
    (async () => {
      try {
        const { data, error } = await client.from('fabrics').select('stock_meters,color_hex')
          .eq('workshop_id', workshopId).abortSignal(signal)
        return error || !data ? [] : (data as { stock_meters: number | string; color_hex: string | null }[])
      } catch { return [] }
    })(),
    (async () => {
      try {
        const { data, error } = await client.from('threads').select('stock_spools,color_hex')
          .eq('workshop_id', workshopId).abortSignal(signal)
        return error || !data ? [] : (data as { stock_spools: number; color_hex: string | null }[])
      } catch { return [] }
    })(),
    isAdmin
      ? (async () => {
        try {
          const { data, error } = await client.from('price_lists').select('workshop_id')
            .eq('workshop_id', workshopId).abortSignal(signal).maybeSingle()
          return !error && Boolean(data)
        } catch { return true }
      })()
      : Promise.resolve(true),
    canSell
      ? (async () => {
        try {
          const { data, error } = await client.from('counter_sales').select('total_cents,created_at,status')
            .eq('workshop_id', workshopId).eq('status', 'completed')
            .gte('created_at', `${todayIso}T00:00:00-06:00`).abortSignal(signal)
          return error || !data ? [] : (data as { total_cents: number; created_at: string }[])
        } catch { return [] }
      })()
      : Promise.resolve([]),
    isAdmin
      ? (async () => {
        try {
          const { data, error } = await client.from('expenses').select('id')
            .eq('workshop_id', workshopId).gte('spent_on', monthStartIso).limit(1).abortSignal(signal)
          return error || !data ? -1 : data.length
        } catch { return -1 }
      })()
      : Promise.resolve(-1),
  ])

  return {
    orders,
    settings,
    openQuoteRows,
    finishedRows,
    fabricsRows,
    threadsRows,
    hasPriceList,
    completedSalesTodayRows,
    monthExpensesCount,
  }
}
