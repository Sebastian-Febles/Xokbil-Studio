import { useCallback, useEffect } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useWorkshopData, type DataProps } from '../../../../apis/errors'
import { loadDashboardSnapshot } from '../../../../apis/reports'
import type { WorkshopRole } from '../../auth/WorkshopAccess'
import type { Order } from '../../domain/orders'
import { quoteStatus } from '../../domain/quotes'
import { todayMerida } from '../../lib/csvDownload'
import { money } from '../../lib/format'
import { LoadingData } from '../../ui/LoadingData'
import { Dashboard, type PendingTask } from './Dashboard'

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

  const snapshot = await loadDashboardSnapshot(api, workshopId, role, today, monthStart, signal)
  const { orders, settings, openQuoteRows, finishedRows, fabricsRows, threadsRows, hasPriceList, completedSalesTodayRows, monthExpensesCount } = snapshot

  const openQuoteList = openQuoteRows.filter((row) => quoteStatus('open', String(row.valid_until)) === 'open')
  const expiringQuotes = openQuoteList.filter((row) => {
    const days = daysUntilIsoDate(String(row.valid_until))
    return days >= 0 && days <= 3
  }).length

  const todaySalesFiltered = completedSalesTodayRows.filter((row) => todayMerida(new Date(String(row.created_at))) === today)
  const todaySales = {
    count: todaySalesFiltered.length,
    totalCents: todaySalesFiltered.reduce((sum, row) => sum + Number(row.total_cents ?? 0), 0),
  }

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
  if (isAdmin && monthExpensesCount === 0) {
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

export function DashboardPage({
  client, workshop, role, canSell, canProduce, onPendingCount,
}: DataProps & {
  role: WorkshopRole
  canSell: boolean
  canProduce: boolean
  onPendingCount?: (count: number) => void
}) {
  const load = useCallback(
    (api: SupabaseClient, workshopId: string, signal: AbortSignal) =>
      loadPendingSummary(api, workshopId, role, signal),
    [role],
  )
  const { data, failed, retry } = useWorkshopData(client, workshop, load)

  useEffect(() => {
    if (data && onPendingCount) onPendingCount(data.totalPending)
  }, [data, onPendingCount])

  return data
    ? <Dashboard
      orders={data.orders}
      canSell={canSell}
      canProduce={canProduce}
      finishedStock={data.finishedStock}
      tasks={data.tasks}
    />
    : <LoadingData title="Inicio" failed={failed} retry={retry} />
}
