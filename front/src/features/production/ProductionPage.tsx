import { businessError, useWorkshopData, type DataProps } from '../../../../apis/errors'
import { loadProduction, moveProductionOrder } from '../../../../apis/orders'
import type { Order } from '../../domain/orders'
import { LoadingData } from '../../ui/LoadingData'
import { Production } from './Production'

export function ProductionPage({ client, workshop, canSell }: DataProps & { canSell: boolean }) {
  const { data, setData, failed, retry, loading } = useWorkshopData(client, workshop, loadProduction)

  async function advance(order: Order) {
    try {
      const change = await moveProductionOrder(client, workshop, order)
      setData((current) => current?.map((item) => item.id === order.id ? { ...item, ...change } : item))
      return true
    } catch (failure) {
      retry()
      throw new Error(businessError(failure) ?? 'No pudimos confirmar el cambio de etapa. Revisa el tablero e inténtalo de nuevo.')
    }
  }

  return data ? <>
    {failed && <p className="field-error" role="alert">No pudimos actualizar el tablero. Intenta de nuevo.</p>}
    <Production orders={data} canSell={canSell} advance={advance} refresh={retry} refreshing={loading} />
  </>
    : <LoadingData title="Órdenes de producción" failed={failed} retry={retry} />
}
