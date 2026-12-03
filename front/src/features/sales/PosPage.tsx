import { useCallback, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { loadCustomers } from '../../../../apis/customers'
import { businessError, useWorkshopData, type DataProps } from '../../../../apis/errors'
import { loadFinishedGarments } from '../../../../apis/finishedGarments'
import { registerWorkshopSale, type CounterSaleRecord, type SalePaymentInput } from '../../../../apis/sales'
import { loadWorkshopSettings, type WorkshopSettings } from '../../../../apis/settings'
import type { FinishedGarment } from '../../domain/finishedGarments'
import type { Customer } from '../../domain/orders'
import type { CartLine } from '../../domain/sales'
import { LoadingData } from '../../ui/LoadingData'
import { Pos } from './Pos'

export function PosPage({ client, workshop, workshopName }: DataProps & { workshopName: string }) {
  const [params] = useSearchParams()
  const initialGarmentId = params.get('prenda') ?? undefined
  const pendingRequest = useRef<{ id: string; fingerprint: string } | null>(null)

  const loader = useCallback(async (api: DataProps['client'], workshopId: string, signal: AbortSignal) => {
    const [garments, customers, settings] = await Promise.all([
      loadFinishedGarments(api, workshopId, signal),
      loadCustomers(api, workshopId, signal).catch((): Customer[] => []),
      loadWorkshopSettings(api, workshopId, signal),
    ])
    return { garments, customers, settings }
  }, [])

  const { data, setData, failed, retry } = useWorkshopData(client, workshop, loader)

  async function handleRegisterSale(input: {
    customerId: string | null
    lines: CartLine[]
    discountCents: number
    payments: SalePaymentInput[]
  }): Promise<CounterSaleRecord> {
    const fingerprint = JSON.stringify(input)
    if (pendingRequest.current?.fingerprint !== fingerprint) {
      pendingRequest.current = { id: crypto.randomUUID(), fingerprint }
    }
    const requestId = pendingRequest.current.id
    try {
      const folio = await registerWorkshopSale(client, {
        workshop,
        requestId,
        customerId: input.customerId,
        lines: input.lines,
        discountCents: input.discountCents,
        payments: input.payments,
      })
      pendingRequest.current = null
      const garmentsMap = new Map((data?.garments ?? []).map((item) => [item.id, item]))
      const customerName = input.customerId
        ? data?.customers.find((c) => c.id === input.customerId)?.name
        : undefined
      const subtotalCents = input.lines.reduce((sum, line) => sum + line.quantity * line.unitCents, 0)
      const record: CounterSaleRecord = {
        id: requestId,
        folio,
        customerId: input.customerId ?? undefined,
        customerName,
        subtotalCents,
        discountCents: input.discountCents,
        totalCents: subtotalCents - input.discountCents,
        status: 'completed',
        createdAt: new Date().toISOString(),
        lines: input.lines.map((line, index) => {
          const item = garmentsMap.get(line.itemId)
          return {
            position: index + 1,
            itemId: line.itemId,
            itemCode: item?.code ?? '',
            garment: item?.garment ?? 'Prenda',
            size: item?.size ?? '',
            quantity: line.quantity,
            unitPriceCents: line.unitCents,
            lineTotalCents: line.quantity * line.unitCents,
          }
        }),
        payments: input.payments.map((pay, index) => ({
          position: index + 1,
          method: pay.method,
          amountCents: pay.amountCents,
          cashReceivedCents: pay.cashReceivedCents,
        })),
      }
      void loadFinishedGarments(client, workshop, AbortSignal.timeout(10000))
        .then((latest: FinishedGarment[]) => setData((current) => current && { ...current, garments: latest }))
        .catch(() => undefined)
      return record
    } catch (failure) {
      const reason = businessError(failure)
      if (reason && reason.includes('existencia cambió')) {
        void loadFinishedGarments(client, workshop, AbortSignal.timeout(10000))
          .then((latest) => setData((current) => current && { ...current, garments: latest }))
          .catch(() => undefined)
      }
      throw new Error(reason ?? 'No pudimos registrar la venta. Revisa la conexión e intenta de nuevo.')
    }
  }

  return data
    ? <Pos
      garments={data.garments}
      customers={data.customers}
      workshopName={workshopName}
      settings={data.settings as WorkshopSettings}
      initialGarmentId={initialGarmentId}
      onRegisterSale={handleRegisterSale}
    />
    : <LoadingData title="Nueva venta" failed={failed} retry={retry} />
}
