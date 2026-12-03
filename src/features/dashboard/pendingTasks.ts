import type { SupabaseClient } from '@supabase/supabase-js'
import type { WorkshopRole } from '../../auth/WorkshopAccess'
import type { Order } from '../../domain/orders'
import { quoteStatus } from '../../domain/quotes'
import { todayMerida } from '../../lib/csvDownload'
import { money } from '../../lib/format'
import { loadProduction, loadSales } from '../orders/orderData'
import { loadWorkshopSettings } from '../preferences/settingsData'

export type PendingTask = {
  id: string
  label: string
  count: number
  countText?: string
  to: string
  tone?: 'warning' | 'error' | 'info'
}

export type PendingSummary = {
  orders: Order[]
  openQuotes: number
  finishedStock: number
  tasks: PendingTask[]
  totalPending: number
}

function daysUntilIsoDate(isoDate: string): number {
  const today = todayMerida()
  const todayUtc = Date.parse(`${today}T00:00:00Z`)
  const targetUtc = Date.parse(`${isoDate}T00:00:00Z`)
  if (!Number.isFinite(todayUtc) || !Number.isFinite(targetUtc)) return 999
  return Math.round((targetUtc - todayUtc) / 86_400_000)
}

export async function loadPendingSummary(
  api: SupabaseClient,
  workshopId: string,
  role: WorkshopRole,
  signal: AbortSignal,
): Promise<PendingSummary> {
  const canSell = role === 'admin' || role === 'counter'
  const canProduce = role === 'admin' || role === 'production'
  const isAdmin = role === 'admin'
  const today = todayMerida()
  const monthStart = `${today.slice(0, 7)}-01`

  const [orders, settings, quotesRows, finishedRows, fabricsRows, threadsRows, hasPriceList, todaySales, monthExpenses] = await Promise.all([
    (canSell ? loadSales : loadProduction)(api, workshopId, signal),
    loadWorkshopSettings(api, workshopId, signal),
    canSell
      ? (async () => {
        try {
          const { data, error } = await api.from('quotes').select('status,valid_until')
            .eq('workshop_id', workshopId).eq('status', 'open').abortSignal(signal)
          return error || !data ? [] : data
        } catch { return [] }
      })()
      : Promise.resolve([]),
    (async () => {
      try {
        const { data, error } = await api.from('finished_garments').select('stock')
          .eq('workshop_id', workshopId).abortSignal(signal)
        return error || !data ? [] : data
      } catch { return [] }
    })(),
    (async () => {
      try {
        const { data, error } = await api.from('fabrics').select('stock_meters,color_hex')
          .eq('workshop_id', workshopId).abortSignal(signal)
        return error || !data ? [] : data
      } catch { return [] }
    })(),
    (async () => {
      try {
        const { data, error } = await api.from('threads').select('stock_spools,color_hex')
          .eq('workshop_id', workshopId).abortSignal(signal)
        return error || !data ? [] : data
      } catch { return [] }
    })(),
    isAdmin
      ? (async () => {
        try {
          const { data, error } = await api.from('price_lists').select('workshop_id')
            .eq('workshop_id', workshopId).abortSignal(signal).maybeSingle()
          return !error && Boolean(data)
        } catch { return true }
      })()
      : Promise.resolve(true),
    canSell
      ? (async () => {
        try {
          const { data, error } = await api.from('counter_sales').select('total_cents,created_at,status')
            .eq('workshop_id', workshopId).eq('status', 'completed')
            .gte('created_at', `${today}T00:00:00-06:00`).abortSignal(signal)
          if (error || !data) return { count: 0, totalCents: 0 }
          const filtered = data.filter((row) => todayMerida(new Date(String(row.created_at))) === today)
          return {
            count: filtered.length,
            totalCents: filtered.reduce((sum, row) => sum + Number(row.total_cents ?? 0), 0),
          }
        } catch { return { count: 0, totalCents: 0 } }
      })()
      : Promise.resolve({ count: 0, totalCents: 0 }),
    isAdmin
      ? (async () => {
        try {
          const { data, error } = await api.from('expenses').select('id')
            .eq('workshop_id', workshopId).gte('spent_on', monthStart).limit(1).abortSignal(signal)
          return error || !data ? -1 : data.length
        } catch { return -1 }
      })()
      : Promise.resolve(-1),
  ])

  const openQuoteList = quotesRows.filter((row) => quoteStatus('open', String(row.valid_until)) === 'open')
  const expiringQuotes = openQuoteList.filter((row) => {
    const days = daysUntilIsoDate(String(row.valid_until))
    return days >= 0 && days <= 3
  }).length

  const finishedStock = finishedRows.reduce((sum, row) => sum + Number(row.stock ?? 0), 0)
  const lowGarments = finishedRows.filter((row) => Number(row.stock ?? 0) <= settings.lowStockGarments).length
  const lowFabrics = fabricsRows.filter((row) => Number(row.stock_meters ?? 0) <= settings.lowStockFabricM).length
  const lowThreads = threadsRows.filter((row) => Number(row.stock_spools ?? 0) <= settings.lowStockThreadSpools).length
  const lowMaterials = lowFabrics + lowThreads
  const missingColors = isAdmin
    ? fabricsRows.filter((row) => !row.color_hex).length + threadsRows.filter((row) => !row.color_hex).length
    : 0

  const readyUndelivered = orders.filter((order) => order.stage === 'Listo para entrega').length
  const withBalance = canSell ? orders.filter((order) => order.balance > 0).length : 0

  const tasks: PendingTask[] = []

  if (canSell && todaySales.count > 0) {
    tasks.push({
      id: 'today-sales',
      label: 'Ventas de mostrador hoy',
      count: todaySales.count,
      countText: `${todaySales.count} · ${money.format(todaySales.totalCents / 100)}`,
      to: '/ventas',
      tone: 'info',
    })
  }
  if (readyUndelivered > 0) {
    tasks.push({
      id: 'ready',
      label: 'Pedidos listos sin entregar',
      count: readyUndelivered,
      to: canProduce ? '/produccion?etapa=Listo+para+entrega' : '/pedidos',
      tone: 'info',
    })
  }
  if (canSell && withBalance > 0) {
    tasks.push({
      id: 'balance',
      label: 'Pedidos con saldo pendiente',
      count: withBalance,
      to: '/clientes?vista=por-cobrar',
      tone: 'warning',
    })
  }
  if (canSell && expiringQuotes > 0) {
    tasks.push({
      id: 'expiring-quotes',
      label: 'Cotizaciones que vencen en 3 días o menos',
      count: expiringQuotes,
      to: '/pedidos?vista=cotizaciones',
      tone: 'warning',
    })
  }
  if (lowGarments > 0) {
    tasks.push({
      id: 'low-garments',
      label: 'Prendas terminadas con existencia baja o agotada',
      count: lowGarments,
      to: '/inventario?tab=prendas',
      tone: 'error',
    })
  }
  if (lowMaterials > 0) {
    tasks.push({
      id: 'low-materials',
      label: 'Materiales con existencia baja o agotada',
      count: lowMaterials,
      to: lowFabrics > 0 ? '/inventario?tab=telas' : '/inventario?tab=hilos',
      tone: 'warning',
    })
  }
  if (isAdmin && monthExpenses === 0) {
    tasks.push({
      id: 'month-expenses',
      label: 'Gastos sin registrar este mes',
      count: 1,
      countText: 'Sin registros',
      to: '/gastos',
      tone: 'warning',
    })
  }
  if (isAdmin && !hasPriceList) {
    tasks.push({
      id: 'price-list',
      label: 'Configurar lista de precios para cotizaciones',
      count: 1,
      countText: 'Pendiente',
      to: '/preferencias?tab=precios',
      tone: 'info',
    })
  }
  if (isAdmin && missingColors > 0) {
    tasks.push({
      id: 'missing-colors',
      label: 'Materiales sin color real asignado',
      count: missingColors,
      to: '/inventario?tab=telas',
      tone: 'info',
    })
  }

  return {
    orders,
    openQuotes: openQuoteList.length,
    finishedStock,
    tasks,
    totalPending: tasks.filter((t) => t.id !== 'today-sales').length,
  }
}
