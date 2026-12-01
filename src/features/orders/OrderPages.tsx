import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { businessError, LoadingData, useWorkshopData, type DataProps } from '../../lib/workshopData'
import { parseCents, type Draft } from '../../domain/orders'
import { loadCustomers } from '../customers/customerData'
import { downloadDst, loadDst, signEmbroideryImages } from '../inventory/embroideryStorage'
import { loadInventory } from '../inventory/inventoryData'
import { Configurator } from './Configurator'
import { loadProduction, loadSales, orderConfirmation, saveOrderPayment, toDraft } from './orderData'
import { SaleDetail, Sales, TechnicalSheet, type SheetEmbroidery } from './Sales'

async function loadConfigurator(client: DataProps['client'], workshop: string, signal: AbortSignal) {
  const [customers, catalog, templates] = await Promise.all([
    loadCustomers(client, workshop, signal),
    loadInventory(client, workshop, signal),
    client.from('garment_templates').select('name,configuration,fabric_id,embroidery_design_id,thread_id')
      .eq('workshop_id', workshop).order('name').abortSignal(signal),
  ])
  if (templates.error) throw templates.error
  // Sin imagen firmada el configurador funciona igual; solo no muestra la referencia.
  const images = await signEmbroideryImages(client, catalog.embroideries.flatMap(({ referencePath }) =>
    referencePath ? [referencePath] : [])).catch((): Record<string, string> => ({}))
  const embroideries = catalog.embroideries.map((item) => ({
    ...item,
    imageUrl: item.referencePath && images[item.referencePath],
    blocks: item.dstInfo?.blocks,
    stitches: item.dstInfo?.stitches,
    widthMm: item.dstInfo?.widthMm,
    heightMm: item.dstInfo?.heightMm,
  }))
  const presets = templates.data.map((item) => [item.name, toDraft({
    ...item.configuration, fabricId: item.fabric_id ?? catalog.fabrics[0]?.id,
    designId: item.embroidery_design_id, threadId: item.thread_id ?? catalog.threads[0]?.id,
  })] as const)
  return { customers, catalog: { ...catalog, embroideries }, presets }
}

export function ConfiguratorPage({ client, workshop }: DataProps) {
  const { data, failed, retry } = useWorkshopData(client, workshop, loadConfigurator)
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const request = useRef<{ id: string; fingerprint: string } | null>(null)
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
    const { data, error } = await client.rpc('confirm_workshop_order', { ...input, p_request: request.current.id })
    if (error) {
      if (error.code === '22023' || error.code === '42501') throw new Error(error.message)
      throw new Error('No pudimos verificar el guardado. Intenta confirmar de nuevo.')
    }
    if (typeof data !== 'string' || !data) throw new Error('Supabase no devolvió el folio. Intenta confirmar de nuevo.')
    if (mounted.current) navigate(`/pedidos/${encodeURIComponent(data)}`, { replace: true })
    return true
  }

  if (!data) return <LoadingData title="Configurador de prenda" failed={failed} retry={retry} />
  if (!data.customers.length || !data.catalog.fabrics.length) return <section className="card empty">
    <h1 tabIndex={-1}>Configurador de prenda</h1>
    <p>{data.customers.length ? 'Agrega una tela al catálogo para registrar el pedido.' : 'Registra un cliente antes de confirmar su pedido.'}</p>
    <Link className="button" to={data.customers.length ? '/pedidos' : '/clientes'}>{data.customers.length ? 'Volver a pedidos' : 'Ir a clientes'}</Link>
  </section>

  const selectedCustomer = data.customers.find(({ id }) => id === params.get('cliente'))?.id ?? ''
  return <Configurator key={selectedCustomer} customers={data.customers} initialCustomer={selectedCustomer}
    catalog={data.catalog} presets={data.presets} onConfirm={confirm} loadDst={loadDesign} />
}

export function SalesPage({ client, workshop }: DataProps) {
  const { data, failed, retry } = useWorkshopData(client, workshop, loadSales)
  return data ? <Sales orders={data} />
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
      const [designResult, threadResult] = await Promise.all([
        client.from('embroidery_designs').select('code,reference_path,dst_path')
          .eq('workshop_id', workshop).eq('id', designId).maybeSingle(),
        threadId
          ? client.from('threads').select('code').eq('workshop_id', workshop).eq('id', threadId).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ])
      const design = designResult.error ? null : designResult.data
      const threadCode = threadResult.error ? undefined : threadResult.data?.code
      const images = design?.reference_path
        ? await signEmbroideryImages(client, [design.reference_path]).catch((): Record<string, string> => ({}))
        : {}
      if (!active) return
      const dstPath = design?.dst_path ?? undefined
      setEmbroidery({
        imageUrl: design?.reference_path ? images[design.reference_path] : undefined,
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
