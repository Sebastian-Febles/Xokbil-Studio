import { useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { DstDesign } from '../../domain/dst'
import {
  blankDraft, collars, draftEmbroideries, embroideryZoneLabels, embroideryZones, garments, maxGarmentEmbroideries,
  parseCents, pleatGroupLimitCm, pockets, quoteOrder, sizes, sleeves, validateStep, zonePieces,
  type Customer, type Draft, type DraftEmbroidery, type EmbroideryZone, type OrderCatalog,
} from '../../domain/orders'
import {
  adjustSuggestedPrice, parseProspect, suggestPrice,
  type PriceLine, type PriceList, type QuoteRecord,
} from '../../domain/quotes'
import { money } from '../../lib/format'
import { Garment, type GarmentZoomZone } from '../../ui/Garment'
import { drawingNumber as measure, garmentUnitsPerCm, stripRepeats, threadTone, zoneArea } from '../../ui/garmentShape'
import { DstPreview, useDstDesigns } from '../../ui/DstPreview'
import { PageHeader } from '../../ui/PageHeader'
import { Icon } from '../../ui/visuals'

const steps = ['Prenda y tela', 'Piezas y alforzas', 'Bordado', 'Resumen']
const decimal = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 })
const integer = new Intl.NumberFormat('es-MX')

function isBackZone(zone: EmbroideryZone) {
  return zone === 'back-yoke' || zone === 'back-center'
}

function autoRepeat(
  zone: EmbroideryZone,
  view: Pick<Draft, 'garment' | 'collar' | 'sleeve' | 'pockets'>,
  design?: OrderCatalog['embroideries'][number],
) {
  const area = zoneArea(zone, view, isBackZone(zone))?.[0]
  if (!area || !design?.heightMm || design.heightMm <= 0) return '1'
  const zoneLength = area.horizontal ? area.width : area.height
  const designLength = (design.heightMm / 10) * garmentUnitsPerCm
  return String(stripRepeats(zoneLength, designLength))
}

function fitThreadIds(blocks: number, existing: readonly string[], defaultThreadId: string) {
  const count = Math.max(1, blocks)
  return Array.from({ length: count }, (_, index) => existing[index] || defaultThreadId)
}

export type SaveQuoteInput = {
  draft: Draft
  customerId: string | null
  prospect: { name: string; phone: string } | null
  unitPriceCents: number
  breakdown: PriceLine[]
  validDays: number
}

export function Configurator({
  customers, initialCustomer, initialDraft, initialPrice, fromQuote, priceList, defaultQuoteDays = 15,
  onConfirm, onSaveQuote, onRegisterProspect, pendingOrderFolio, onRetryAcceptQuote,
  catalog, presets, loadDst,
}: {
  customers: Customer[]
  initialCustomer: string
  initialDraft?: Draft
  initialPrice?: string
  fromQuote?: QuoteRecord
  priceList?: PriceList | null
  defaultQuoteDays?: number
  onConfirm: (customerId: string, draft: Draft, price: string, deposit: string) => boolean | Promise<boolean>
  onSaveQuote?: (input: SaveQuoteInput) => Promise<void>
  onRegisterProspect?: (prospect: { name: string; phone: string; usualSize: string }) => Promise<Customer>
  pendingOrderFolio?: string
  onRetryAcceptQuote?: () => Promise<void>
  catalog: OrderCatalog
  presets: readonly (readonly [string, Draft])[]
  /** Descarga y decodifica el DST de un bordado para dibujarlo con los hilos elegidos. */
  loadDst?: (path: string) => Promise<DstDesign>
}) {
  const defaultThreadId = catalog.threads.find(({ id }) => id === blankDraft.threadId)?.id ?? catalog.threads[0]?.id ?? ''
  const defaultDesign = catalog.embroideries[0]
  // Para las pecheras conviene una tira con DST (mucho más alta que ancha); si no hay, cualquier diseño con DST.
  const stripDesign = catalog.embroideries.find(({ widthMm, heightMm }) => widthMm && heightMm && heightMm > widthMm * 3)
    ?? catalog.embroideries.find(({ dstPath }) => dstPath) ?? defaultDesign

  const normalizeEmbroideries = (source: Draft): DraftEmbroidery[] =>
    draftEmbroideries(source).map((item) => {
      const design = catalog.embroideries.find(({ id }) => id === item.designId)
      const blocks = design?.blocks ?? 1
      return {
        ...item,
        threadIds: fitThreadIds(blocks, item.threadIds, defaultThreadId),
        repeat: item.repeat || autoRepeat(item.zone, source, design),
      }
    })

  const [draft, setDraft] = useState<Draft>(() => {
    const base: Draft = initialDraft ? { ...blankDraft, ...initialDraft } : {
      ...blankDraft,
      size: customers.find(({ id }) => id === initialCustomer)?.usualSize || blankDraft.size,
      fabricId: catalog.fabrics.find(({ id }) => id === blankDraft.fabricId)?.id ?? catalog.fabrics[0]?.id ?? '',
      threadId: defaultThreadId,
    }
    return { ...base, embroideries: normalizeEmbroideries(base) }
  })
  const [customerId, setCustomerId] = useState(initialCustomer)
  const [price, setPrice] = useState(initialPrice ?? '')
  const [deposit, setDeposit] = useState('0')
  const [approved, setApproved] = useState(false)
  const [saleIssue, setSaleIssue] = useState<{ field: string; message: string }>()
  const [step, setStep] = useState(fromQuote ? 3 : 0)
  const [issue, setIssue] = useState<ReturnType<typeof validateStep>>()
  const [back, setBack] = useState(false)
  const [zoomZone, setZoomZone] = useState<GarmentZoomZone>()
  const [notice, setNotice] = useState('')
  const [quoteMode, setQuoteMode] = useState(false)
  const [recipientKind, setRecipientKind] = useState<'customer' | 'prospect'>(initialCustomer ? 'customer' : 'prospect')
  const [prospectName, setProspectName] = useState('')
  const [prospectPhone, setProspectPhone] = useState('')
  const [validDays, setValidDays] = useState(String(defaultQuoteDays))
  const [quoteIssue, setQuoteIssue] = useState('')
  const [savingQuote, setSavingQuote] = useState(false)
  const [registeringProspect, setRegisteringProspect] = useState(false)
  const stepTitle = useRef<HTMLHeadingElement>(null)
  const confirmed = useRef(false)
  const submitting = useRef(false)
  const [saving, setSaving] = useState(false)

  const embroideries = draft.embroideries ?? []
  const fabricEntry = catalog.fabrics.find(({ id }) => id === draft.fabricId)
  const fabric = fabricEntry?.name

  const suggestion = useMemo(() => {
    if (!priceList || !fabricEntry) return undefined
    try {
      return suggestPrice(
        draft,
        priceList,
        { id: fabricEntry.id, cost_per_meter_cents: fabricEntry.costPerMeterCents ?? 0 },
        catalog.embroideries.map((item) => ({ id: item.id, stitch_count: item.stitches ?? null })),
      )
    } catch {
      return undefined
    }
  }, [draft, priceList, fabricEntry, catalog.embroideries])

  const parsedPriceCents = parseCents(price)
  const effectiveBreakdown = useMemo<PriceLine[]>(() => {
    if (suggestion && parsedPriceCents && parsedPriceCents > 0) {
      try {
        return adjustSuggestedPrice(suggestion, parsedPriceCents).breakdown
      } catch {
        return suggestion.breakdown
      }
    }
    if (suggestion) return suggestion.breakdown
    if (parsedPriceCents && parsedPriceCents > 0) {
      return [{ concepto: draft.garment, centavos: parsedPriceCents }]
    }
    return []
  }, [suggestion, parsedPriceCents, draft.garment])

  function selectStep(next: number) {
    setIssue(undefined)
    setSaleIssue(undefined)
    setQuoteIssue('')
    setApproved(false)
    if (next === 3 && !price.trim() && suggestion && suggestion.unitPriceCents > 0) {
      setPrice((suggestion.unitPriceCents / 100).toFixed(2))
    }
    setStep(next)
    requestAnimationFrame(() => stepTitle.current?.focus())
  }

  function update(field: keyof Draft, value: string) {
    setDraft((current) => ({ ...current, [field]: value }))
    // La vista de referencia muestra la cara de la prenda que se está editando.
    if (field === 'frontPleats') setBack(false)
    if (field === 'backPleats') setBack(true)
    setIssue(undefined)
    setNotice('')
  }

  function setEmbroideries(updater: (list: DraftEmbroidery[]) => DraftEmbroidery[]) {
    setDraft((current) => ({ ...current, embroideries: updater(current.embroideries ?? []) }))
    setIssue(undefined)
    setNotice('')
  }

  function addEmbroidery() {
    if (embroideries.length >= maxGarmentEmbroideries || !defaultDesign) return
    const used = new Set(embroideries.map(({ zone }) => zone))
    const available = embroideryZones.find((zone) => !used.has(zone) && (zone !== 'pockets' || draft.pockets !== 'Sin bolsas'))
      ?? embroideryZones.find((zone) => !used.has(zone))
    if (!available) return
    const nextItem: DraftEmbroidery = {
      zone: available,
      designId: defaultDesign.id,
      threadIds: fitThreadIds(defaultDesign.blocks ?? 1, [], defaultThreadId),
      repeat: autoRepeat(available, draft, defaultDesign),
      mirror: available === 'front-right-strip' || available === 'chest-right',
    }
    setEmbroideries((list) => [...list, nextItem])
    setBack(isBackZone(available))
    setNotice(`Bordado agregado en ${embroideryZoneLabels[available]}.`)
  }

  function applyBothStrips() {
    if (!defaultDesign) return
    const source = embroideries.find(({ zone }) => zone === 'front-left-strip' || zone === 'front-right-strip') ?? embroideries[0]
    const designId = source?.designId || stripDesign.id
    const design = catalog.embroideries.find(({ id }) => id === designId) ?? stripDesign
    const threadIds = fitThreadIds(design.blocks ?? 1, source?.threadIds ?? [], defaultThreadId)
    const repeat = autoRepeat('front-left-strip', draft, design)
    const others = embroideries.filter(({ zone }) => zone !== 'front-left-strip' && zone !== 'front-right-strip')
    if (others.length + 2 > maxGarmentEmbroideries) {
      setIssue({ field: 'embroideries', message: 'Quita un bordado antes de agregar ambas pecheras (máximo 6).' })
      return
    }
    const left: DraftEmbroidery = { zone: 'front-left-strip', designId: design.id, threadIds: [...threadIds], repeat, mirror: false }
    const right: DraftEmbroidery = { zone: 'front-right-strip', designId: design.id, threadIds: [...threadIds], repeat, mirror: true }
    setEmbroideries(() => [left, right, ...others])
    setBack(false)
    setNotice('Se configuraron ambas pecheras en espejo.')
  }

  function updateEmbroidery(index: number, patch: Partial<DraftEmbroidery>) {
    setEmbroideries((list) => list.map((item, position) => {
      if (position !== index) return item
      const next = { ...item, ...patch }
      if (patch.designId !== undefined) {
        const design = catalog.embroideries.find(({ id }) => id === patch.designId)
        next.threadIds = fitThreadIds(design?.blocks ?? 1, item.threadIds, defaultThreadId)
        next.repeat = autoRepeat(next.zone, draft, design)
      } else if (patch.zone !== undefined) {
        const design = catalog.embroideries.find(({ id }) => id === next.designId)
        next.repeat = autoRepeat(patch.zone, draft, design)
        setBack(isBackZone(patch.zone))
      }
      return next
    }))
  }

  function updateEmbroideryThread(index: number, blockIndex: number, threadId: string) {
    setEmbroideries((list) => list.map((item, position) => {
      if (position !== index) return item
      const threadIds = [...item.threadIds]
      threadIds[blockIndex] = threadId
      return { ...item, threadIds }
    }))
  }

  function removeEmbroidery(index: number) {
    setEmbroideries((list) => list.filter((_, position) => position !== index))
    setNotice('Bordado quitado.')
  }

  async function handleRegisterProspect() {
    if (!fromQuote?.prospectName || !fromQuote.prospectPhone || !onRegisterProspect || registeringProspect) return
    setRegisteringProspect(true)
    setSaleIssue(undefined)
    try {
      const created = await onRegisterProspect({
        name: fromQuote.prospectName,
        phone: fromQuote.prospectPhone,
        usualSize: draft.size,
      })
      setCustomerId(created.id)
      setNotice(`Cliente ${created.name} registrado y seleccionado.`)
    } catch (failure) {
      setSaleIssue({
        field: 'customer',
        message: failure instanceof Error ? failure.message : 'No pudimos registrar al cliente.',
      })
    } finally {
      setRegisteringProspect(false)
    }
  }

  async function handleSaveQuote() {
    if (!onSaveQuote || savingQuote || saving) return
    for (const checkStep of [0, 1, 2]) {
      const problem = validateStep(draft, checkStep, catalog)
      if (problem) {
        setQuoteIssue(problem.message)
        return
      }
    }
    const unitCents = parseCents(price)
    if (!unitCents || unitCents <= 0 || unitCents > 2_147_483_647) {
      setQuoteIssue('Ingresa un precio unitario mayor que cero antes de guardar la cotización.')
      return
    }
    const days = Number(validDays.trim())
    if (!/^\d+$/.test(validDays.trim()) || days < 1 || days > 365) {
      setQuoteIssue('Ingresa una vigencia entre 1 y 365 días.')
      return
    }
    let chosenCustomer: string | null = null
    let chosenProspect: { name: string; phone: string } | null = null
    if (recipientKind === 'customer') {
      if (!customerId) {
        setQuoteIssue('Selecciona un cliente del taller o cambia a prospecto.')
        return
      }
      chosenCustomer = customerId
    } else {
      const parsed = parseProspect(prospectName, prospectPhone)
      if ('field' in parsed) {
        setQuoteIssue(parsed.message)
        return
      }
      chosenProspect = parsed
    }

    const breakdown: PriceLine[] = effectiveBreakdown.length
      ? effectiveBreakdown
      : [{ concepto: draft.garment, centavos: unitCents }]

    setSavingQuote(true)
    setQuoteIssue('')
    try {
      await onSaveQuote({
        draft,
        customerId: chosenCustomer,
        prospect: chosenProspect,
        unitPriceCents: unitCents,
        breakdown,
        validDays: days,
      })
    } catch (failure) {
      setQuoteIssue(failure instanceof Error ? failure.message : 'No pudimos guardar la cotización.')
    } finally {
      setSavingQuote(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current || confirmed.current) return
    const validation = validateStep(draft, step, catalog)
    if (validation) {
      setIssue(validation)
      const targetId = validation.field === 'embroideries' && validation.index !== undefined
        ? `emb-zone-${validation.index}`
        : `draft-${validation.field}`
      event.currentTarget.querySelector<HTMLElement>(`#${targetId}`)?.focus()
      return
    }
    if (step < steps.length - 1) {
      selectStep(step + 1)
      return
    }
    const error = !customerId ? { field: 'customer', message: 'Selecciona el cliente del pedido.' }
      : 'field' in quote ? quote
      : !approved ? { field: 'approval', message: 'Confirma que el cliente revisó la configuración.' } : undefined
    if (error) {
      setSaleIssue(error)
      event.currentTarget.querySelector<HTMLElement>(`#sale-${error.field}`)?.focus()
      return
    }
    submitting.current = true
    setSaving(true)
    setSaleIssue(undefined)
    try {
      confirmed.current = await onConfirm(customerId, draft, price, deposit)
      if (!confirmed.current) {
        setSaleIssue({ field: 'confirm', message: 'Revisa el cliente y la configuración antes de confirmar.' })
      }
    } catch (failure) {
      setSaleIssue({ field: 'confirm', message: failure instanceof Error ? failure.message : 'No pudimos confirmar el pedido.' })
    } finally {
      submitting.current = false
      setSaving(false)
    }
  }

  function field(label: string, name: keyof Draft, input: ReactNode) {
    return <div className="field"><label htmlFor={`draft-${name}`}>{label}</label>{input}
      {issue?.field === name && <span id={`error-${name}`} className="field-error" role="alert">{issue.message}</span>}
    </div>
  }

  function select(label: string, name: keyof Draft, options: readonly string[] | readonly { id: string; name: string }[]) {
    return field(label, name, <select id={`draft-${name}`} value={String(draft[name] ?? '')} onChange={(event) => update(name, event.target.value)}>
      {options.map((item) => typeof item === 'string' ? <option key={item}>{item}</option> : <option key={item.id} value={item.id}>{item.name}</option>)}
    </select>)
  }

  function number(label: string, name: keyof Draft, increment = '1') {
    return field(label, name, <input id={`draft-${name}`} type="number" min={name === 'quantity' ? 1 : 0} step={increment}
      value={String(draft[name] ?? '')} aria-invalid={issue?.field === name || undefined}
      aria-describedby={issue?.field === name ? `error-${name}` : undefined}
      onChange={(event) => update(name, event.target.value)} />)
  }

  const threadEntry = (id: string | undefined) => catalog.threads.find((item) => item.id === id)
  const threadHex = (id: string | undefined) => {
    const entry = threadEntry(id)
    if (!entry) return undefined
    return threadTone(entry.name, entry.colorHex).fill
  }

  const dstPaths = embroideries.flatMap(({ designId }) => {
    const path = catalog.embroideries.find(({ id }) => id === designId)?.dstPath
    return path ? [path] : []
  })
  const dstByPath = useDstDesigns(dstPaths, loadDst)
  const garmentEmbroideries = embroideries.map((item) => {
    const design = catalog.embroideries.find(({ id }) => id === item.designId)
    const firstThread = threadEntry(item.threadIds[0])
    return {
      zone: item.zone,
      dst: design?.dstPath ? dstByPath[design.dstPath] : undefined,
      colors: item.threadIds.map(threadHex),
      repeat: Math.max(1, Math.min(20, Math.floor(Number(item.repeat) || 1))),
      mirror: item.mirror,
      fallbackDesign: design?.name,
      fallbackThread: firstThread?.name,
    }
  })

  const quote = quoteOrder(draft.quantity, price, deposit)
  const disabledAll = saving || savingQuote || registeringProspect

  return <>
    <PageHeader
      title={fromQuote ? `Convertir cotización ${fromQuote.folio}` : 'Configurador de prenda'}
      subtitle={fromQuote
        ? 'Revisa la configuración de la cotización, captura el anticipo y confirma el pedido.'
        : 'Captura la prenda y revisa el pedido o la cotización con el cliente.'}
    />
    <ol className="stepper" aria-label="Pasos de configuración">
      {steps.map((label, index) => <li key={label} aria-current={step === index ? 'step' : undefined} data-done={index < step || undefined}>
        {index < step && !disabledAll
          // Los pasos anteriores se pueden revisar; para avanzar se valida con Continuar.
          ? <button type="button" className="step-link" onClick={() => selectStep(index)}>
            <span className="step-number"><Icon name="check" /></span><span>{label}</span>
          </button>
          : <><span className="step-number">{index + 1}</span><span>{label}</span></>}
      </li>)}
    </ol>
    <div className="config-grid">
      <form className="card editor" noValidate onSubmit={submit}>
        <h2 ref={stepTitle} tabIndex={-1}>{steps[step]}</h2>
        <fieldset disabled={disabledAll}>
        {step === 0 && <>
          {presets.length > 0 && <div className="templates" aria-label="Plantillas del taller">
            <span>Aplicar plantilla</span>
            {presets.map(([label, data]) => <button className="button button-secondary" type="button" key={label} onClick={() => {
              // La plantilla define la prenda; la talla sigue siendo la del cliente.
              const applied: Draft = { ...data, size: draft.size }
              setDraft({ ...applied, embroideries: normalizeEmbroideries(applied) })
              setIssue(undefined)
              setNotice(`Plantilla ${label} aplicada. Se conservó la talla ${draft.size}.`)
            }}>{label}</button>)}
          </div>}
          <div className="form-grid">
            {select('Tipo de prenda', 'garment', garments)}
            {select('Talla', 'size', sizes)}
            {number('Cantidad', 'quantity')}
            {select('Tela', 'fabricId', catalog.fabrics.map(({ id, name, meters }) => ({
              id, name: meters === undefined ? name : `${name} · ${decimal.format(meters)} m`,
            })))}
          </div>
        </>}
        {step === 1 && <>
          <div className="form-grid">
            {select('Cuello', 'collar', collars)}
            {select('Manga', 'sleeve', sleeves)}
            {select('Bolsas', 'pockets', pockets)}
            {number('Alforzas por lado en delantero', 'frontPleats')}
            {number('Alforzas por lado en espalda', 'backPleats')}
            {number('Ancho visible de cada alforza en cm', 'pleatWidth', 'any')}
            {number('Separación entre alforzas en cm', 'pleatGap', 'any')}
          </div>
          <p className="hint">Cada grupo de alforzas mide como máximo {pleatGroupLimitCm} cm. Usa 0 si el lado no lleva alforzas.</p>
        </>}
        {step === 2 && <div className="workflow-card">
          <div className="preview-actions" role="group" aria-label="Acciones de bordado">
            <button type="button" className="button button-secondary"
              disabled={!catalog.embroideries.length || embroideries.length >= maxGarmentEmbroideries}
              onClick={addEmbroidery}><Icon name="plus" />Agregar bordado</button>
            <button type="button" className="button button-secondary"
              disabled={!catalog.embroideries.length}
              onClick={applyBothStrips}><Icon name="stitch" />Ambas pecheras</button>
          </div>
          {issue?.field === 'embroideries' && <p className="field-error" role="alert">{issue.message}</p>}
          {!embroideries.length
            ? <p className="hint">Prenda sin bordado. Agrega hasta {maxGarmentEmbroideries} zonas o usa el atajo «Ambas pecheras».</p>
            : <div className="embroidery-zone-list">
              {embroideries.map((item, index) => {
                const design = catalog.embroideries.find(({ id }) => id === item.designId)
                const blocks = design?.blocks ?? 1
                const takenByOther = new Set(embroideries.filter((_, pos) => pos !== index).map(({ zone }) => zone))
                const itemColors = item.threadIds.map(threadHex)
                return <section key={`${item.zone}-${index}`} className="workflow-card inset embroidery-zone-card"
                  aria-labelledby={`emb-heading-${index}`}>
                  <div className="section-heading">
                    <h3 id={`emb-heading-${index}`}>{embroideryZoneLabels[item.zone]}</h3>
                    <button type="button" className="button button-secondary" onClick={() => removeEmbroidery(index)}
                      aria-label={`Quitar bordado de ${embroideryZoneLabels[item.zone]}`}>Quitar</button>
                  </div>
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor={`emb-zone-${index}`}>Zona</label>
                      <select id={`emb-zone-${index}`} value={item.zone}
                        onChange={(event) => updateEmbroidery(index, { zone: event.target.value as EmbroideryZone })}>
                        {embroideryZones.map((zone) => <option key={zone} value={zone} disabled={takenByOther.has(zone)}>
                          {embroideryZoneLabels[zone]}
                        </option>)}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor={`emb-design-${index}`}>Diseño</label>
                      <select id={`emb-design-${index}`} value={item.designId}
                        onChange={(event) => updateEmbroidery(index, { designId: event.target.value })}>
                        {catalog.embroideries.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                      </select>
                    </div>
                    {Array.from({ length: blocks }, (_, blockIndex) => {
                      const block = blockIndex + 1
                      const fieldId = `emb-${index}-thread-${block}`
                      return <div className="field" key={block}>
                        <label htmlFor={fieldId}>{blocks > 1 ? `Hilo del bloque ${block}` : 'Hilo'}</label>
                        <select id={fieldId} value={item.threadIds[blockIndex] ?? ''}
                          onChange={(event) => updateEmbroideryThread(index, blockIndex, event.target.value)}>
                          <option value="">Elige un hilo</option>
                          {catalog.threads.map((entry) => <option key={entry.id} value={entry.id}>
                            {entry.code ? `${entry.name} (${entry.code})` : entry.name}
                          </option>)}
                        </select>
                      </div>
                    })}
                    <div className="field">
                      <label htmlFor={`emb-repeat-${index}`}>Repeticiones</label>
                      <input id={`emb-repeat-${index}`} type="number" min={1} max={20} step={1}
                        value={item.repeat} onChange={(event) => updateEmbroidery(index, { repeat: event.target.value })} />
                    </div>
                    <label className="check-field">
                      <input type="checkbox" checked={item.mirror}
                        onChange={(event) => updateEmbroidery(index, { mirror: event.target.checked })} />
                      Reflejar
                    </label>
                  </div>
                  {design?.stitches !== undefined && <p className="hint">
                    {integer.format(design.stitches)} puntadas × {Math.max(1, Number(item.repeat) || 1)}
                    {zonePieces(item.zone, draft.pockets) !== 1 && <> × {zonePieces(item.zone, draft.pockets)} piezas</>} = {integer.format(design.stitches * Math.max(1, Number(item.repeat) || 1) * zonePieces(item.zone, draft.pockets))} puntadas totales.
                  </p>}
                  {design?.dstPath && loadDst && <details>
                    <summary>Ver dibujo DST de {design.name}</summary>
                    <DstPreview path={design.dstPath} load={loadDst} colors={itemColors}
                      label={`Bordado ${design.name} en ${embroideryZoneLabels[item.zone]}`} />
                  </details>}
                  {design?.imageUrl && <figure className="design-reference">
                    <img src={design.imageUrl} alt={`Referencia del bordado ${design.name}`} loading="lazy" decoding="async" />
                    <figcaption>Referencia de {design.name}.</figcaption>
                  </figure>}
                </section>
              })}
            </div>}
        </div>}
        {step === 3 && <>
          <dl className="specs">
            <dt>Tipo, talla y cantidad</dt><dd>{draft.garment} · Talla {draft.size} · {draft.quantity} pieza(s)</dd>
            <dt>Tela</dt><dd>{fabric}</dd>
            <dt>Cuello, manga y bolsas</dt><dd>{draft.collar} · {draft.sleeve} · {draft.pockets}</dd>
            <dt>Alforzas por lado</dt><dd>Delantero {draft.frontPleats} · Espalda {draft.backPleats}</dd>
            {(Number(draft.frontPleats) > 0 || Number(draft.backPleats) > 0) &&
              <><dt>Medidas de alforza</dt><dd>Ancho {draft.pleatWidth} cm · Separación {draft.pleatGap} cm</dd></>}
            <dt>Bordado</dt>
            <dd>{embroideries.length
              ? <ul className="thread-blocks">
                {embroideries.map((item) => {
                  const design = catalog.embroideries.find(({ id }) => id === item.designId)
                  const names = item.threadIds.map((id) => threadEntry(id)?.name ?? 'sin hilo').join(' / ')
                  return <li key={item.zone}>
                    {embroideryZoneLabels[item.zone]}: {design?.name ?? 'Diseño'} · {names} · ×{item.repeat}{item.mirror ? ' · Reflejado' : ''}
                  </li>
                })}
              </ul>
              : 'Sin bordado'}</dd>
          </dl>

          {suggestion && <section className="workflow-card inset" aria-labelledby="suggested-price-heading">
            <div className="section-heading">
              <h3 id="suggested-price-heading">Precio sugerido: {money.format(suggestion.unitPriceCents / 100)}</h3>
              {suggestion.unitPriceCents > 0 && <button type="button" className="button button-secondary"
                onClick={() => { setPrice((suggestion.unitPriceCents / 100).toFixed(2)); setSaleIssue(undefined) }}>
                Usar sugerido
              </button>}
            </div>
            <div className="table-wrap">
              <table className="embroidery-table">
                <thead>
                  <tr>
                    <th scope="col">Concepto</th>
                    <th scope="col" className="numeric-cell">Unitario</th>
                  </tr>
                </thead>
                <tbody>
                  {effectiveBreakdown.map((line, index) => <tr key={`${line.concepto}-${index}`}>
                    <td>{line.concepto}</td>
                    <td className="numeric-cell">{money.format(line.centavos / 100)}</td>
                  </tr>)}
                </tbody>
              </table>
            </div>
          </section>}

          {fromQuote && !fromQuote.customerId && fromQuote.prospectName && !customerId && onRegisterProspect &&
            <section className="workflow-card inset" aria-labelledby="prospect-convert-heading">
              <h3 id="prospect-convert-heading">Cotización de prospecto</h3>
              <p className="hint">Registra primero a <strong>{fromQuote.prospectName}</strong> ({fromQuote.prospectPhone}) como cliente para confirmar el pedido, o elige un cliente ya registrado.</p>
              <button type="button" className="button button-secondary" disabled={registeringProspect}
                onClick={() => void handleRegisterProspect()}>
                <Icon name="plus" />{registeringProspect ? 'Registrando cliente…' : 'Registrar cliente con los datos del prospecto'}
              </button>
            </section>}

          {pendingOrderFolio && onRetryAcceptQuote && <section className="workflow-card inset" role="alert">
            <p className="field-error">El pedido {pendingOrderFolio} ya se confirmó, pero no se pudo asociar la cotización.</p>
            <button type="button" className="button" onClick={() => void onRetryAcceptQuote()}>
              Reintentar asociar cotización
            </button>
          </section>}

          <section className="workflow-card inset" aria-labelledby="quote-heading">
            <h3 id="quote-heading">Cuenta del pedido</h3>
            <div className="field"><label htmlFor="sale-customer">Cliente</label>
              <select id="sale-customer" value={customerId} onChange={(event) => { setCustomerId(event.target.value); setApproved(false); setSaleIssue(undefined) }}
                aria-invalid={saleIssue?.field === 'customer' || undefined} aria-describedby={saleIssue?.field === 'customer' ? 'sale-error' : undefined}>
                <option value="">Selecciona un cliente</option>
                {customers.map((customer) => <option key={customer.id} value={customer.id}>
                  {customer.name}{customer.phone ? ` · ${customer.phone}` : ''}
                </option>)}
              </select>
            </div>
            <div className="form-grid">
              <div className="field"><label htmlFor="sale-price">Precio por prenda (MXN)</label>
                <input id="sale-price" inputMode="decimal" value={price} onChange={(event) => { setPrice(event.target.value); setApproved(false); setSaleIssue(undefined) }}
                  aria-invalid={saleIssue?.field === 'price' || undefined} aria-describedby={saleIssue?.field === 'price' ? 'sale-error' : undefined} />
              </div>
              <div className="field"><label htmlFor="sale-deposit">Anticipo (MXN)</label>
                <input id="sale-deposit" inputMode="decimal" value={deposit} onChange={(event) => { setDeposit(event.target.value); setApproved(false); setSaleIssue(undefined) }}
                  aria-invalid={saleIssue?.field === 'deposit' || undefined} aria-describedby={saleIssue?.field === 'deposit' ? 'sale-error' : undefined} />
              </div>
            </div>
            <p className="hint">Captura el precio acordado con el cliente.</p>
            {'totalCents' in quote && <p className="quote-totals"><strong>Total {money.format(quote.totalCents / 100)}</strong><span>Saldo {money.format(quote.balanceCents / 100)}</span></p>}
            <label className="check-field"><input id="sale-approval" type="checkbox" checked={approved}
              aria-describedby={saleIssue?.field === 'approval' ? 'sale-error' : undefined}
              onChange={(event) => { setApproved(event.target.checked); setSaleIssue(undefined) }} /> El cliente aprobó la configuración y el importe.</label>
            {saleIssue && <p id="sale-error" className="field-error" role="alert">{saleIssue.message}</p>}
          </section>

          {quoteMode && onSaveQuote && !fromQuote && <section className="workflow-card inset" aria-labelledby="save-quote-heading">
            <h3 id="save-quote-heading">Guardar cotización</h3>
            <div className="preview-actions" role="group" aria-label="Destinatario de la cotización">
              <button type="button" className="button button-secondary" aria-pressed={recipientKind === 'customer'}
                onClick={() => { setRecipientKind('customer'); setQuoteIssue('') }}>Cliente existente</button>
              <button type="button" className="button button-secondary" aria-pressed={recipientKind === 'prospect'}
                onClick={() => { setRecipientKind('prospect'); setQuoteIssue('') }}>Prospecto</button>
            </div>
            {recipientKind === 'customer'
              ? <p className="hint">{customerId
                ? `Se guardará para ${customers.find(({ id }) => id === customerId)?.name ?? 'el cliente seleccionado'}.`
                : 'Elige un cliente en la lista superior o cambia a «Prospecto».'}</p>
              : <div className="form-grid">
                <div className="field">
                  <label htmlFor="quote-prospect-name">Nombre del prospecto</label>
                  <input id="quote-prospect-name" value={prospectName} maxLength={100}
                    onChange={(event) => { setProspectName(event.target.value); setQuoteIssue('') }} />
                </div>
                <div className="field">
                  <label htmlFor="quote-prospect-phone">Teléfono (10 dígitos)</label>
                  <input id="quote-prospect-phone" type="tel" value={prospectPhone} maxLength={20}
                    onChange={(event) => { setProspectPhone(event.target.value); setQuoteIssue('') }} />
                </div>
              </div>}
            <div className="form-grid">
              <div className="field">
                <label htmlFor="quote-valid-days">Vigencia (días)</label>
                <input id="quote-valid-days" type="number" min={1} max={365} value={validDays}
                  onChange={(event) => { setValidDays(event.target.value); setQuoteIssue('') }} />
              </div>
            </div>
            {quoteIssue && <p className="field-error" role="alert">{quoteIssue}</p>}
            <div className="preview-actions">
              <button type="button" className="button" disabled={savingQuote} onClick={() => void handleSaveQuote()}>
                {savingQuote ? 'Guardando cotización…' : 'Confirmar cotización'}
              </button>
              <button type="button" className="button button-secondary" disabled={savingQuote}
                onClick={() => { setQuoteMode(false); setQuoteIssue('') }}>Cancelar</button>
            </div>
          </section>}
        </>}
        <div className="form-actions">
          {step > 0 && <button className="button button-secondary" type="button" onClick={() => selectStep(step - 1)}>Volver</button>}
          {step < steps.length - 1
            ? <button className="button" type="submit">Continuar <Icon name="arrow" /></button>
            : <>
              {onSaveQuote && !fromQuote && <button className="button button-secondary" type="button"
                aria-expanded={quoteMode}
                onClick={() => { setQuoteMode((open) => !open); setQuoteIssue('') }}>
                <Icon name="orders" />Guardar cotización
              </button>}
              <button className="button" type="submit">{saving ? 'Guardando pedido…' : 'Confirmar pedido'} <Icon name="check" /></button>
            </>}
        </div>
        </fieldset>
      </form>
      <aside className="card preview" aria-labelledby="preview-title">
        <h2 id="preview-title">Vista de referencia</h2>
        <div className="preview-actions" role="group" aria-label="Cara de la prenda">
          <button type="button" className="button button-secondary" aria-pressed={!back} onClick={() => setBack(false)}>Frente</button>
          <button type="button" className="button button-secondary" aria-pressed={back} onClick={() => setBack(true)}>Espalda</button>
        </div>
        <div className="preview-actions preview-zoom-actions" role="group" aria-label="Acercamiento de la prenda">
          <button type="button" className="button button-secondary" aria-pressed={zoomZone === 'chest'}
            onClick={() => { setBack(false); setZoomZone('chest') }}><Icon name="zoom" />Ver pechera</button>
          <button type="button" className="button button-secondary" aria-pressed={zoomZone === 'collar'}
            onClick={() => setZoomZone('collar')}><Icon name="zoom" />Ver cuello</button>
          <button type="button" className="button button-secondary" aria-pressed={!zoomZone}
            onClick={() => setZoomZone(undefined)}>Prenda completa</button>
        </div>
        <Garment back={back} garment={draft.garment} collar={draft.collar} sleeve={draft.sleeve} pockets={draft.pockets}
          frontPleats={measure(draft.frontPleats)} backPleats={measure(draft.backPleats)}
          pleatWidth={measure(draft.pleatWidth)} pleatGap={measure(draft.pleatGap)}
          fabric={fabric} fabricColor={fabricEntry?.colorHex}
          embroideries={garmentEmbroideries} zoomZone={zoomZone} />
        <p>{embroideries.length
          ? `${embroideries.length} ${embroideries.length === 1 ? 'zona de bordado' : 'zonas de bordado'} con los hilos elegidos. La prenda es ilustrativa.`
          : 'Ilustración de referencia. Las especificaciones exactas aparecen en el resumen.'}</p>
        <div className="preview-tags">
          <span className="tag">Talla {draft.size}</span>
          {fabric && <span className="tag">{fabric}</span>}
        </div>
      </aside>
    </div>
    <p className="sr-only" role="status">{notice}</p>
  </>
}
