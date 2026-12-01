import { useCallback } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { quoteStatus } from '../../domain/quotes'
import { LoadingData, useWorkshopData, type DataProps } from '../../lib/workshopData'
import { loadProduction, loadSales } from '../orders/orderData'
import { Dashboard } from './Dashboard'

/** Ventas consulta pedidos con saldo y cotizaciones abiertas. Todos consultan prendas terminadas en existencia. */
export function DashboardPage({ client, workshop, canSell, canProduce }: DataProps & { canSell: boolean; canProduce: boolean }) {
  const load = useCallback(async (api: SupabaseClient, workshopId: string, signal: AbortSignal) => {
    const [orders, openQuotes, finishedStock] = await Promise.all([
      (canSell ? loadSales : loadProduction)(api, workshopId, signal),
      canSell
        ? (async () => {
          try {
            const { data, error } = await api.from('quotes').select('status,valid_until')
              .eq('workshop_id', workshopId).eq('status', 'open').abortSignal(signal)
            return error || !data
              ? 0
              : data.filter((row) => quoteStatus('open', String(row.valid_until)) === 'open').length
          } catch { return 0 }
        })()
        : Promise.resolve(0),
      (async () => {
        try {
          const { data, error } = await api.from('finished_garments').select('stock')
            .eq('workshop_id', workshopId).abortSignal(signal)
          return error || !data ? 0 : data.reduce((sum, row) => sum + Number(row.stock ?? 0), 0)
        } catch { return 0 }
      })(),
    ])
    return { orders, openQuotes, finishedStock }
  }, [canSell])
  const { data, failed, retry } = useWorkshopData(client, workshop, load)
  return data
    ? <Dashboard orders={data.orders} canSell={canSell} canProduce={canProduce}
      openQuotes={data.openQuotes} finishedStock={data.finishedStock} />
    : <LoadingData title="Panel principal" failed={failed} retry={retry} />
}
