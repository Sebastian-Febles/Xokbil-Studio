import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { DstDesign } from '../../domain/dst'
import { draftEmbroideries, type OrderCatalog, type SheetEmbroideryItem } from '../../domain/orders'
import { quoteStatus, quoteStatusLabels, whatsappQuoteUrl, type QuoteRecord } from '../../domain/quotes'
import { money } from '../../lib/format'
import { useDstDesigns } from '../../ui/DstPreview'
import { Garment } from '../../ui/Garment'
import { drawingNumber as measure, threadTone } from '../../ui/garmentShape'
import { PageHeader } from '../../ui/PageHeader'
import { Greca, Icon } from '../../ui/visuals'
import { WorkshopLogo } from '../../ui/WorkshopLogo'
import type { WorkshopSettings } from '../preferences/settingsData'
import { EmbroideryZonesTable } from './Sales'

const dateFormatter = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium' })

function formatIsoDate(isoDate: string) {
  const parsed = new Date(`${isoDate}T12:00:00`)
  return Number.isNaN(parsed.getTime()) ? isoDate : dateFormatter.format(parsed)
}

export function QuoteDetail({ quote, catalog, loadDst, onCancel, workshopName, settings }: {
  quote: QuoteRecord
  catalog: OrderCatalog
  loadDst?: (path: string) => Promise<DstDesign>
  onCancel: () => Promise<void>
  workshopName?: string
  settings?: WorkshopSettings
}) {
  const [cancelling, setCancelling] = useState(false)
  const [error, setError] = useState('')
  const status = quoteStatus(quote.status, quote.validUntil)
  const totalCents = quote.unitPriceCents * quote.quantity
  const totalText = money.format(totalCents / 100)
  const validUntilText = formatIsoDate(quote.validUntil)
  const contactName = quote.customerName ?? quote.prospectName ?? 'Cliente'
  const contactPhone = quote.customerPhone ?? quote.prospectPhone
  const waUrl = whatsappQuoteUrl(contactPhone, quote.folio, totalText, validUntilText)

  const draft = quote.draft
  const fabricEntry = catalog.fabrics.find(({ id }) => id === draft.fabricId)
  const embroideries = draftEmbroideries(draft)
  const dstPaths = embroideries.flatMap(({ designId }) => {
    const path = catalog.embroideries.find(({ id }) => id === designId)?.dstPath
    return path ? [path] : []
  })
  const dstByPath = useDstDesigns(dstPaths, loadDst)

  const garmentEmbroideries = embroideries.map((item) => {
    const design = catalog.embroideries.find(({ id }) => id === item.designId)
    const firstThread = catalog.threads.find(({ id }) => id === item.threadIds[0])
    return {
      zone: item.zone,
      dst: design?.dstPath ? dstByPath[design.dstPath] : undefined,
      colors: item.threadIds.map((id) => {
        const entry = catalog.threads.find((thread) => thread.id === id)
        return entry ? threadTone(entry.name, entry.colorHex).fill : undefined
      }),
      repeat: Math.max(1, Math.min(20, Math.floor(Number(item.repeat) || 1))),
      mirror: item.mirror,
      fallbackDesign: design?.name,
      fallbackThread: firstThread?.name,
    }
  })

  const tableEmbroideries: SheetEmbroideryItem[] = embroideries.map((item) => {
    const design = catalog.embroideries.find(({ id }) => id === item.designId)
    return {
      zone: item.zone,
      design: design?.name ?? 'Diseño del catálogo',
      designStitches: design?.stitches,
      repeat: Math.max(1, Math.min(20, Math.floor(Number(item.repeat) || 1))),
      mirror: item.mirror,
      threads: item.threadIds.map((id, index) => {
        const entry = catalog.threads.find((thread) => thread.id === id)
        return { block: index + 1, name: entry?.name ?? 'Hilo', code: entry?.code }
      }),
    }
  })

  async function cancel() {
    if (cancelling) return
    setCancelling(true)
    setError('')
    try {
      await onCancel()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No pudimos cancelar la cotización.')
    } finally {
      setCancelling(false)
    }
  }

  return <article className="technical-sheet quote-sheet">
    <Link className="back-link no-print" to="/pedidos?vista=cotizaciones"><Icon name="back" />Cotizaciones</Link>
    <PageHeader
      title={`Cotización ${quote.folio}`}
      subtitle={`${contactName}${contactPhone ? ` · ${contactPhone}` : ''}${!quote.customerId ? ' (Prospecto)' : ''}`}
      tag={<span className="tag" data-quote-status={status}>{quoteStatusLabels[status]}</span>}
      primaryAction={<button className="button no-print" type="button" onClick={() => window.print()}><Icon name="print" />Imprimir o guardar PDF</button>}
    />

    <div className="sheet-banner quote-banner">
      <Greca className="sheet-banner-greca" />
      <div className="quote-banner-brand">
        <WorkshopLogo />
        <div>
          <strong>{quote.folio} · {draft.garment}</strong>
          <p className="meta">{contactName} · Vigente hasta el {validUntilText}</p>
          {settings && (workshopName || settings.address || settings.phone || settings.email || settings.rfc) && <p className="meta">
            {[workshopName, settings.address, settings.phone, settings.email, settings.rfc ? `RFC ${settings.rfc}` : '']
              .filter(Boolean).join(' · ')}
          </p>}
        </div>
      </div>
      <span className="money" style={{ fontSize: 20, fontWeight: 700 }}>{totalText}</span>
    </div>

    <div className="detail-grid">
      <section className="card workflow-card" aria-labelledby="quote-garment-title">
        <h2 id="quote-garment-title">Prenda cotizada</h2>
        <div className="quote-garment-preview">
          <Garment back={false} garment={draft.garment} collar={draft.collar} sleeve={draft.sleeve} pockets={draft.pockets}
            frontPleats={measure(draft.frontPleats)} backPleats={measure(draft.backPleats)}
            pleatWidth={measure(draft.pleatWidth)} pleatGap={measure(draft.pleatGap)}
            fabric={fabricEntry?.name} fabricColor={fabricEntry?.colorHex}
            embroideries={garmentEmbroideries} animated={false} />
        </div>
        <dl className="specs">
          <dt>Prenda, talla y cantidad</dt><dd>{draft.garment} · Talla {draft.size} · {quote.quantity} pieza(s)</dd>
          <dt>Tela</dt><dd>{fabricEntry?.name ?? 'Tela del taller'}</dd>
          <dt>Piezas</dt><dd>{draft.collar} · Manga {draft.sleeve.toLowerCase()} · {draft.pockets}</dd>
          <dt>Alforzas por lado</dt><dd>Delantero {draft.frontPleats} · Espalda {draft.backPleats}</dd>
        </dl>
        {tableEmbroideries.length > 0 && <>
          <h3>Bordados</h3>
          <EmbroideryZonesTable embroideries={tableEmbroideries} pockets={draft.pockets} />
        </>}
      </section>

      <section className="card workflow-card" aria-labelledby="quote-breakdown-title">
        <h2 id="quote-breakdown-title">Desglose y vigencia</h2>
        <div className="table-wrap">
          <table className="embroidery-table">
            <thead>
              <tr>
                <th scope="col">Concepto</th>
                <th scope="col" className="numeric-cell">Importe unitario</th>
              </tr>
            </thead>
            <tbody>
              {quote.breakdown.map((line, index) => <tr key={`${line.concepto}-${index}`}>
                <td>{line.concepto}</td>
                <td className="numeric-cell">{money.format(line.centavos / 100)}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
        <dl className="account-summary">
          <div><dt>Unitario</dt><dd>{money.format(quote.unitPriceCents / 100)}</dd></div>
          <div><dt>Cantidad</dt><dd>{quote.quantity}</dd></div>
          <div><dt>Total</dt><dd>{totalText}</dd></div>
        </dl>
        <p className="hint">Vigente hasta el {validUntilText}. Los precios se respetan durante la vigencia de esta cotización.</p>
        {quote.orderFolio && <p>
          Convertida en pedido: <Link className="text-link" to={`/pedidos/${encodeURIComponent(quote.orderFolio)}`}>{quote.orderFolio}</Link>
        </p>}
        {error && <p className="field-error" role="alert">{error}</p>}
      </section>
    </div>

    <div className="form-actions no-print">
      <button className="button" type="button" onClick={() => window.print()}><Icon name="print" />Imprimir o guardar PDF</button>
      {waUrl && <a className="button button-secondary" href={waUrl} target="_blank" rel="noopener noreferrer">
        <Icon name="arrow" />Enviar por WhatsApp
      </a>}
      {status === 'open' && <Link className="button" to={`/pedidos/configurador?cotizacion=${encodeURIComponent(quote.folio)}`}>
        <Icon name="check" />Convertir en pedido
      </Link>}
      {quote.status === 'open' && <button className="button button-secondary" type="button" disabled={cancelling} onClick={() => void cancel()}>
        {cancelling ? 'Cancelando…' : 'Cancelar'}
      </button>}
    </div>
  </article>
}
