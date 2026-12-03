import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { insertProspectCustomer, loadCustomers } from '../../../../apis/customers'
import { signEmbroideryImages } from '../../../../apis/embroideryStorage'
import { businessError, useWorkshopData, type DataProps } from '../../../../apis/errors'
import { loadInventory, loadSheetEmbroideryCatalogMeta } from '../../../../apis/inventory'
import {
  confirmWorkshopOrder, garmentPayload, loadGarmentTemplates, loadProduction, loadSales,
  orderConfirmation, saveOrderPayment, toDraft,
} from '../../../../apis/orders'
import {
  acceptWorkshopQuote, loadPriceList, loadQuoteFabricCosts, loadQuotes, saveWorkshopQuote,
} from '../../../../apis/quotes'
import { loadWorkshopSettings } from '../../../../apis/settings'
import { parseCents, type Customer, type Draft } from '../../domain/orders'
import type { PriceList, QuoteRecord } from '../../domain/quotes'
import { downloadDst, loadDst } from '../../ui/DstPreview'
import { LoadingData } from '../../ui/LoadingData'
import { Configurator, type SaveQuoteInput } from './Configurator'
import { SaleDetail, Sales, TechnicalSheet, type SheetEmbroidery } from './Sales'

async function loadConfiguratorData(
  client: DataProps['client'], workshop: string, signal: AbortSignal, quoteFolio?: string,
) {
  const [customers, catalog, templates, priceList, fabricCosts, loadedQuotes, settings] = await Promise.all([
    loadCustomers(client, workshop, signal),
    loadInventory(client, workshop, signal),
    loadGarmentTemplates(client, workshop, signal),
    loadPriceList(client, workshop, signal).catch((): PriceList | null => null),
    loadQuoteFabricCosts(client, workshop).catch((): Record<string, number> => ({})),
    quoteFolio ? loadQuotes(client, workshop, signal, quoteFolio).catch((): QuoteRecord[] => []) : Promise.resolve<QuoteRecord[]>([]),
    loadWorkshopSettings(client, workshop, signal),
  ])
  // Sin imagen firmada el configurador funciona igual; solo no muestra la referencia.
  const images = await signEmbroideryImages(client, catalog.embroideries.flatMap(({ referencePath }) =>
    referencePath ? [referencePath] : [])).catch((): Record<string, string> => ({}))
  const fabrics = catalog.fabrics.map((item) => ({
    ...item,
    costPerMeterCents: fabricCosts[item.id] ?? 0,
  }))
  const embroideries = catalog.embroideries.map((item) => ({
    ...item,
    imageUrl: item.referencePath && images[item.referencePath],
    blocks: item.dstInfo?.blocks,
    stitches: item.dstInfo?.stitches,
    widthMm: item.dstInfo?.widthMm,
    heightMm: item.dstInfo?.heightMm,
  }))
  const presets = templates.map((item) => [item.name, toDraft({
    ...item.configuration, fabricId: item.fabric_id ?? catalog.fabrics[0]?.id,
    designId: item.embroidery_design_id, threadId: item.thread_id ?? catalog.threads[0]?.id,
  })] as const)
  return { customers, catalog: { ...catalog, fabrics, embroideries }, presets, priceList, fromQuote: loadedQuotes[0], settings }
}

export function ConfiguratorPage({ client, workshop }: DataProps) {
  const [params] = useSearchParams()
  const quoteFolio = params.get('cotizacion') ?? undefined
  const loader = useCallback((api: DataProps['client'], workshopId: string, signal: AbortSignal) =>
    loadConfiguratorData(api, workshopId, signal, quoteFolio), [quoteFolio])
  const { data, setData, failed, retry } = useWorkshopData(client, workshop, loader)
  const navigate = useNavigate()
  const request = useRef<{ id: string; fingerprint: string } | null>(null)
  const quoteRequest = useRef<{ id: string; fingerprint: string } | null>(null)
  const [pendingOrderFolio, setPendingOrderFolio] = useState<string>()
  const mounted = useRef(false)
  const loadDesign = useCallback((path: string) => loadDst(client, path), [client])
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  async function confirm(customer: string, draft: Draft, price: string, deposit: string) {
    const input = orderConfirmation(workshop, customer, draft, price, deposit)
    const fingerprint = JSON.stringify(input)
    if (request.current?.fingerprint !== fingerprint) request.current = { id: crypto.randomUUID(), fingerprint }
    let folio = pendingOrderFolio
    if (!folio) {
      folio = await confirmWorkshopOrder(client, { ...input, p_request: request.current.id })
    }

    if (data?.fromQuote) {
      try {
        await acceptWorkshopQuote(client, workshop, data.fromQuote.folio, folio)
      } catch (failure) {
        setPendingOrderFolio(folio)
        throw new Error(businessError(failure) ?? `El pedido ${folio} se confirmó, pero no se pudo asociar la cotización.`)
      }
    }

    if (mounted.current) navigate(`/pedidos/${encodeURIComponent(folio)}`, { replace: true })
    return true
  }

  async function retryAcceptQuote() {
    if (!pendingOrderFolio || !data?.fromQuote) return
    await acceptWorkshopQuote(client, workshop, data.fromQuote.folio, pendingOrderFolio)
    if (mounted.current) navigate(`/pedidos/${encodeURIComponent(pendingOrderFolio)}`, { replace: true })
  }

  async function handleSaveQuote(input: SaveQuoteInput) {
    const garment = garmentPayload(input.draft)
    const quantity = Number(input.draft.quantity)
    const fingerprint = JSON.stringify({ ...input, garment, quantity })
    if (quoteRequest.current?.fingerprint !== fingerprint) {
      quoteRequest.current = { id: crypto.randomUUID(), fingerprint }
    }
    try {
      const folio = await saveWorkshopQuote(client, {
        workshop,
        request: quoteRequest.current.id,
        customerId: input.customerId,
        prospect: input.prospect,
        garment,
        quantity,
        unitPriceCents: input.unitPriceCents,
        breakdown: input.breakdown,
        validDays: input.validDays,
      })
      if (mounted.current) navigate(`/cotizaciones/${encodeURIComponent(folio)}`, { replace: true })
    } catch (failure) {
      throw new Error(businessError(failure) ?? 'No pudimos guardar la cotización. Intenta de nuevo.')
    }
  }

  async function registerProspect(prospect: { name: string; phone: string; usualSize: string }): Promise<Customer> {
    const id = crypto.randomUUID()
    try {
      const result = await insertProspectCustomer(client, workshop, id, prospect)
      if ('duplicatePhone' in result) {
        const existing = data?.customers.find(({ phone }) => phone === prospect.phone)
        if (existing) return existing
        throw new Error('Ya existe un cliente con ese teléfono. Selecciónalo de la lista.')
      }
      const { customer } = result
      setData((current) => current ? {
        ...current,
        customers: [...current.customers, customer].sort((a, b) => a.name.localeCompare(b.name, 'es-MX')),
      } : current)
      return customer
    } catch (failure) {
      if (failure instanceof Error && failure.message.startsWith('Ya existe')) throw failure
      throw new Error(businessError(failure) ?? 'No pudimos registrar el cliente.')
    }
  }

  if (!data) return <LoadingData title="Configurador de prenda" failed={failed} retry={retry} />
  if (!data.catalog.fabrics.length) return <section className="card empty">
    <h1 tabIndex={-1}>Configurador de prenda</h1>
    <p>Agrega una tela al catálogo para registrar pedidos o cotizaciones.</p>
    <Link className="button" to="/pedidos">Volver a pedidos</Link>
  </section>

  const fromQuote = data.fromQuote
  const selectedCustomer = fromQuote?.customerId
    ?? data.customers.find(({ id }) => id === params.get('cliente'))?.id
    ?? ''
  const initialPrice = fromQuote ? (fromQuote.unitPriceCents / 100).toFixed(2) : undefined

  return <Configurator
    key={`${selectedCustomer}:${fromQuote?.folio ?? ''}`}
    customers={data.customers}
    initialCustomer={selectedCustomer}
    initialDraft={fromQuote?.draft}
    initialPrice={initialPrice}
    fromQuote={fromQuote}
    priceList={data.priceList}
    defaultQuoteDays={data.settings.defaultQuoteDays}
    catalog={data.catalog}
    presets={data.presets}
    onConfirm={confirm}
    onSaveQuote={handleSaveQuote}
    onRegisterProspect={registerProspect}
    pendingOrderFolio={pendingOrderFolio}
    onRetryAcceptQuote={retryAcceptQuote}
    loadDst={loadDesign}
  />
}

async function loadSalesAndQuotes(client: DataProps['client'], workshop: string, signal: AbortSignal) {
  const [orders, quotes] = await Promise.all([
    loadSales(client, workshop, signal),
    loadQuotes(client, workshop, signal).catch((): QuoteRecord[] => []),
  ])
  return { orders, quotes }
}

export function SalesPage({ client, workshop }: DataProps) {
  const { data, failed, retry } = useWorkshopData(client, workshop, loadSalesAndQuotes)
  return data ? <Sales orders={data.orders} quotes={data.quotes} />
    : <LoadingData title="Pedidos y ventas" failed={failed} retry={retry} />
}

function SavedOrder({ client, workshop, folio, sheet, canSell }: DataProps & {
  folio: string; sheet: boolean; canSell: boolean
}) {
  const loader = useCallback((api: DataProps['client'], workshopId: string, signal: AbortSignal) =>
    (sheet ? loadProduction : loadSales)(api, workshopId, signal, folio), [folio, sheet])
  const { data, setData, failed, retry } = useWorkshopData(client, workshop, loader)
  const request = useRef<{ id: string; cents: number } | null>(null)
  const designId = sheet ? data?.[0]?.sheet?.draft.designId : undefined
  const threadId = sheet ? data?.[0]?.sheet?.draft.threadId : undefined
  const [embroidery, setEmbroidery] = useState<SheetEmbroidery>()

  // La ficha muestra la imagen, el .DST y la clave del hilo vigentes en el catálogo. Si no se pueden consultar, la ficha se ve igual.
  useEffect(() => {
    if (!designId) return
    let active = true
    ;(async () => {
      const { design, threadCode } = await loadSheetEmbroideryCatalogMeta(client, workshop, designId, threadId)
      const images = design?.referencePath
        ? await signEmbroideryImages(client, [design.referencePath]).catch((): Record<string, string> => ({}))
        : {}
      if (!active) return
      const dstPath = design?.dstPath
      setEmbroidery({
        imageUrl: design?.referencePath ? images[design.referencePath] : undefined,
        download: design && dstPath ? () => downloadDst(client, { code: design.code, dstPath }) : undefined,
        threadCode, dstPath, loadDst: dstPath ? (path: string) => loadDst(client, path) : undefined,
      })
    })().catch(() => undefined)
    return () => { active = false }
  }, [client, workshop, designId, threadId])

  async function pay(amount: string) {
    const cents = parseCents(amount)
    if (!cents || cents > 2147483647) return false
    if (request.current?.cents !== cents) request.current = { id: crypto.randomUUID(), cents }
    try {
      await saveOrderPayment(client, workshop, folio, request.current.id, cents)
    } catch (failure) {
      const reason = businessError(failure)
      if (reason) retry()
      throw new Error(reason ?? 'No pudimos verificar el abono. Reintenta con el mismo importe.')
    }
    try {
      setData(await loadSales(client, workshop, AbortSignal.timeout(10000), folio))
    } catch {
      throw new Error('El abono se guardó. Reintenta con el mismo importe para actualizar el saldo.')
    }
    request.current = null
    return true
  }
  const title = sheet ? 'Ficha técnica de producción' : 'Detalle del pedido'
  const backTo = sheet && !canSell ? '/produccion' : sheet ? `/pedidos/${encodeURIComponent(folio)}` : '/pedidos'
  if (!data) return <LoadingData title={title} failed={failed} retry={retry} />
  const order = data[0]
  if (!order) return <section className="card empty">
    <h1 tabIndex={-1}>{title}</h1><p>El folio solicitado no está disponible en este taller.</p>
    <Link className="button" to={canSell ? '/pedidos' : '/produccion'}>Volver a la lista</Link>
  </section>
  return sheet ? <TechnicalSheet order={order} backTo={backTo} embroidery={embroidery} /> : <SaleDetail order={order} pay={pay} />
}

export function OrderPage({ sheet = false, canSell, ...props }: DataProps & { sheet?: boolean; canSell: boolean }) {
  const { id = '' } = useParams()
  return <SavedOrder key={`${id}:${sheet}`} {...props} folio={id} sheet={sheet} canSell={canSell} />
}
