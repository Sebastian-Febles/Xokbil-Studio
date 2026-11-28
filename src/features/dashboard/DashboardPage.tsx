import { useCallback } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { LoadingData, useWorkshopData, type DataProps } from '../../lib/workshopData'
import { loadProduction, loadSales } from '../orders/orderData'
import { Dashboard } from './Dashboard'

/** Ventas consulta pedidos con saldo. Producción solo recibe órdenes y fichas, sin importes. */
export function DashboardPage({ client, workshop, canSell, canProduce }: DataProps & { canSell: boolean; canProduce: boolean }) {
  const load = useCallback((api: SupabaseClient, workshopId: string, signal: AbortSignal) =>
    (canSell ? loadSales : loadProduction)(api, workshopId, signal), [canSell])
  const { data, failed, retry } = useWorkshopData(client, workshop, load)
  return data ? <Dashboard orders={data} canSell={canSell} canProduce={canProduce} />
    : <LoadingData title="Panel principal" failed={failed} retry={retry} />
}
