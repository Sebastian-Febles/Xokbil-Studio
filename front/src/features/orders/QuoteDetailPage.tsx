import { useCallback } from 'react'
import { Link, useParams } from 'react-router-dom'
import { businessError, useWorkshopData, type DataProps } from '../../../../apis/errors'
import { loadInventory } from '../../../../apis/inventory'
import { cancelWorkshopQuote, loadQuotes } from '../../../../apis/quotes'
import { loadWorkshopSettings } from '../../../../apis/settings'
import { loadDst } from '../../ui/DstPreview'
import { LoadingData } from '../../ui/LoadingData'
import { QuoteDetail } from './QuoteDetail'

export function QuoteDetailPage({ client, workshop, workshopName }: DataProps & { workshopName?: string }) {
  const { folio = '' } = useParams()
  const loader = useCallback(async (api: DataProps['client'], workshopId: string, signal: AbortSignal) => {
    const [quotes, catalog, settings] = await Promise.all([
      loadQuotes(api, workshopId, signal, folio),
      loadInventory(api, workshopId, signal),
      loadWorkshopSettings(api, workshopId, signal),
    ])
    return {
      quote: quotes[0],
      settings,
      catalog: {
        fabrics: catalog.fabrics,
        threads: catalog.threads,
        embroideries: catalog.embroideries.map((item) => ({
          ...item,
          blocks: item.dstInfo?.blocks,
          stitches: item.dstInfo?.stitches,
          widthMm: item.dstInfo?.widthMm,
          heightMm: item.dstInfo?.heightMm,
        })),
      },
    }
  }, [folio])

  const { data, setData, failed, retry } = useWorkshopData(client, workshop, loader)
  const loadDesign = useCallback((path: string) => loadDst(client, path), [client])

  if (!data) return <LoadingData title="Cotización" failed={failed} retry={retry} />
  if (!data.quote) return <section className="card empty">
    <h1 tabIndex={-1}>Cotización</h1>
    <p>El folio solicitado no está disponible en este taller.</p>
    <Link className="button" to="/pedidos?vista=cotizaciones">Volver a cotizaciones</Link>
  </section>

  const activeQuote = data.quote

  async function handleCancel() {
    try {
      await cancelWorkshopQuote(client, workshop, activeQuote.folio)
      setData((current) => current && current.quote ? {
        ...current, quote: { ...current.quote, status: 'cancelled' },
      } : current)
    } catch (failure) {
      throw new Error(businessError(failure) ?? 'No pudimos cancelar la cotización.')
    }
  }

  return <QuoteDetail quote={activeQuote} catalog={data.catalog} loadDst={loadDesign}
    onCancel={handleCancel} workshopName={workshopName} settings={data.settings} />
}
