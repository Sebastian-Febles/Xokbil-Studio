import { useCallback, useEffect } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { WorkshopRole } from '../../auth/WorkshopAccess'
import { LoadingData, useWorkshopData, type DataProps } from '../../lib/workshopData'
import { Dashboard } from './Dashboard'
import { loadPendingSummary } from './pendingTasks'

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
