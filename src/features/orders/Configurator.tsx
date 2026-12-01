import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { DstDesign } from '../../domain/dst'
import {
  blankDraft, blockThreads, setBlockThread, collars, garments, placements, pleatGroupLimitCm, pockets, quoteOrder, sizes, sleeves, validateStep,
  type Customer, type Draft, type OrderCatalog,
} from '../../domain/orders'
import { money } from '../../lib/format'
import { Garment } from '../../ui/Garment'
import { drawingNumber as measure, threadTone } from '../../ui/garmentShape'
import { DstPreview, useDstDesign } from '../../ui/DstPreview'
import { formatDstSize } from '../../domain/dst'
import { Icon } from '../../ui/visuals'

const steps = ['Prenda y tela', 'Piezas y alforzas', 'Bordado', 'Resumen']
const decimal = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 })

export function Configurator({ customers, initialCustomer, onConfirm, catalog, presets, loadDst }: {
  customers: Customer[]
  initialCustomer: string
  onConfirm: (customerId: string, draft: Draft, price: string, deposit: string) => boolean | Promise<boolean>
  catalog: OrderCatalog
  presets: readonly (readonly [string, Draft])[]
  /** Descarga y decodifica el DST de un bordado para dibujarlo con los hilos elegidos. */
  loadDst?: (path: string) => Promise<DstDesign>
}) {
  const [draft, setDraft] = useState<Draft>(() => ({
    ...blankDraft,
    size: customers.find(({ id }) => id === initialCustomer)?.usualSize || blankDraft.size,
    fabricId: catalog.fabrics.find(({ id }) => id === blankDraft.fabricId)?.id ?? catalog.fabrics[0]?.id ?? '',
    threadId: catalog.threads.find(({ id }) => id === blankDraft.threadId)?.id ?? catalog.threads[0]?.id ?? '',
  }))
  const [customerId, setCustomerId] = useState(initialCustomer)
  const [price, setPrice] = useState('')
  const [deposit, setDeposit] = useState('0')
  const [approved, setApproved] = useState(false)
  const [saleIssue, setSaleIssue] = useState<{ field: string; message: string }>()
  const [step, setStep] = useState(0)
  const [issue, setIssue] = useState<ReturnType<typeof validateStep>>()
  const [back, setBack] = useState(false)
  const [zoom, setZoom] = useState(false)
  const [notice, setNotice] = useState('')
  const stepTitle = useRef<HTMLHeadingElement>(null)
  const confirmed = useRef(false)
  const submitting = useRef(false)
  const [saving, setSaving] = useState(false)

  function selectStep(next: number) {
    setIssue(undefined)
    setSaleIssue(undefined)
    setApproved(false)
    setStep(next)
    requestAnimationFrame(() => stepTitle.current?.focus())
  }

  function update(field: keyof Draft, value: string) {
    // Otro diseño tiene otros bloques: los hilos de los bloques 2 en adelante se vuelven a elegir.
    setDraft((current) => ({ ...current, [field]: value, ...(field === 'designId' ? { blockThreadIds: '' } : {}) }))
    // La vista de referencia muestra la cara de la prenda que se está editando.
    if (field === 'frontPleats') setBack(false)
    if (field === 'backPleats') setBack(true)
    if (field === 'placement') setBack(value === 'Espalda')
    setIssue(undefined)
    setNotice('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current || confirmed.current) return
    const validation = validateStep(draft, step, catalog)
    if (validation) {
      setIssue(validation)
      event.currentTarget.querySelector<HTMLElement>(`#draft-${validation.field}`)?.focus()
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
    return field(label, name, <select id={`draft-${name}`} value={draft[name]} onChange={(event) => update(name, event.target.value)}>
      {options.map((item) => typeof item === 'string' ? <option key={item}>{item}</option> : <option key={item.id} value={item.id}>{item.name}</option>)}
    </select>)
  }

  function number(label: string, name: keyof Draft, increment = '1') {
    return field(label, name, <input id={`draft-${name}`} type="number" min={name === 'quantity' ? 1 : 0} step={increment}
      value={draft[name]} aria-invalid={issue?.field === name || undefined}
      aria-describedby={issue?.field === name ? `error-${name}` : undefined}
      onChange={(event) => update(name, event.target.value)} />)
  }

  const fabric = catalog.fabrics.find(({ id }) => id === draft.fabricId)?.name
  const designEntry = catalog.embroideries.find(({ id }) => id === draft.designId)
  const design = designEntry?.name
  const designImage = designEntry?.imageUrl
  const thread = catalog.threads.find(({ id }) => id === draft.threadId)?.name
  const blocks = designEntry?.blocks ?? 1
  const extraThreads = blockThreads(draft)
  const threadName = (id: string | undefined) => catalog.threads.find((item) => item.id === id)?.name
  const blockNames = [thread, ...Array.from({ length: blocks - 1 }, (_, index) => threadName(extraThreads[index]))]
  const blockColors = blockNames.map((name) => name ? threadTone(name).fill : undefined)
  const dstDesign = useDstDesign(designEntry?.dstPath, loadDst)
  const quote = quoteOrder(draft.quantity, price, deposit)
  const embroidery = !design ? undefined : draft.placement === 'Espalda' ? 'back' : draft.placement === 'Pecho derecho' ? 'right' : 'left'

  return <>
    <header className="page-heading"><h1 tabIndex={-1}>Configurador de prenda</h1><p>Captura la prenda y revisa el pedido con el cliente.</p></header>
    <ol className="stepper" aria-label="Pasos de configuración">
      {steps.map((label, index) => <li key={label} aria-current={step === index ? 'step' : undefined} data-done={index < step || undefined}>
        {index < step && !saving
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
        <fieldset disabled={saving}>
        {step === 0 && <>
          {presets.length > 0 && <div className="templates" aria-label="Plantillas del taller">
            <span>Aplicar plantilla</span>
            {presets.map(([label, data]) => <button className="button button-secondary" type="button" key={label} onClick={() => {
              // La plantilla define la prenda; la talla sigue siendo la del cliente.
              setDraft({ ...data, size: draft.size }); setIssue(undefined); setNotice(`Plantilla ${label} aplicada. Se conservó la talla ${draft.size}.`)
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
        {step === 2 && <div className="form-grid">
          {select('Diseño', 'designId', [{ id: '', name: 'Sin bordado' }, ...catalog.embroideries])}
          {draft.designId && <>
            {select('Ubicación', 'placement', placements)}
            {select(blocks > 1 ? 'Hilo del bloque 1' : 'Hilo', 'threadId', catalog.threads)}
            {Array.from({ length: blocks - 1 }, (_, index) => {
              const block = index + 2
              const id = index === 0 ? 'draft-blockThreadIds' : `draft-block-${block}`
              const invalid = issue?.field === 'blockThreadIds' && issue.message.endsWith(`bloque ${block}.`)
              return <div className="field" key={block}><label htmlFor={id}>Hilo del bloque {block}</label>
                <select id={id} value={extraThreads[index] ?? ''} aria-invalid={invalid || undefined}
                  onChange={(event) => update('blockThreadIds', setBlockThread(draft, block, event.target.value))}>
                  <option value="">Elige un hilo</option>
                  {catalog.threads.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
                {invalid && <span className="field-error" role="alert">{issue.message}</span>}
              </div>
            })}
            {designEntry?.dstPath && loadDst && <section className="design-blocks" aria-labelledby="design-blocks-title">
              <h3 id="design-blocks-title">Vista del bordado con los hilos elegidos</h3>
              {blocks > 1 && <p className="hint">El archivo DST tiene {blocks} bloques de color: la máquina se detiene entre uno y otro para cambiar el hilo.</p>}
              <DstPreview path={designEntry.dstPath} load={loadDst} colors={blockColors} label={`Bordado ${design} con los hilos elegidos`} />
            </section>}
            {designImage && <figure className="design-reference">
              <img src={designImage} alt={`Referencia del bordado ${design}`} loading="lazy" decoding="async" />
              <figcaption>Referencia del diseño {design}. Muéstrala al cliente antes de aprobar.</figcaption>
            </figure>}
          </>}
        </div>}
        {step === 3 && <>
          <dl className="specs">
            <dt>Tipo, talla y cantidad</dt><dd>{draft.garment} · Talla {draft.size} · {draft.quantity} pieza(s)</dd>
            <dt>Tela</dt><dd>{fabric}</dd>
            <dt>Cuello, manga y bolsas</dt><dd>{draft.collar} · {draft.sleeve} · {draft.pockets}</dd>
            <dt>Alforzas por lado</dt><dd>Delantero {draft.frontPleats} · Espalda {draft.backPleats}</dd>
            {(Number(draft.frontPleats) > 0 || Number(draft.backPleats) > 0) &&
              <><dt>Medidas de alforza</dt><dd>Ancho {draft.pleatWidth} cm · Separación {draft.pleatGap} cm</dd></>}
            <dt>Bordado</dt><dd>{design ? `${design} · ${draft.placement} · ${blockNames.map((name) => name ?? 'sin hilo').join(' / ')}` : 'Sin bordado'}</dd>
          </dl>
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
        </>}
        <div className="form-actions">
          {step > 0 && <button className="button button-secondary" type="button" onClick={() => selectStep(step - 1)}>Volver</button>}
          {step < steps.length - 1
            ? <button className="button" type="submit">Continuar <Icon name="arrow" /></button>
            : <button className="button" type="submit">{saving ? 'Guardando pedido…' : 'Confirmar pedido'} <Icon name="check" /></button>}
        </div>
        </fieldset>
      </form>
      <aside className="card preview" aria-labelledby="preview-title">
        <h2 id="preview-title">Vista de referencia</h2>
        <div className="preview-actions" role="group" aria-label="Cara de la prenda">
          <button type="button" className="button button-secondary" aria-pressed={!back} onClick={() => setBack(false)}>Frente</button>
          <button type="button" className="button button-secondary" aria-pressed={back} onClick={() => setBack(true)}>Espalda</button>
          {dstDesign && design && <button type="button" className="button button-secondary" aria-pressed={zoom} onClick={() => {
            // Al acercar se muestra la cara donde va el bordado.
            if (!zoom) setBack(embroidery === 'back')
            setZoom(!zoom)
          }}><Icon name="zoom" />{zoom ? 'Prenda completa' : 'Acercar al bordado'}</button>}
        </div>
        <Garment back={back} garment={draft.garment} collar={draft.collar} sleeve={draft.sleeve} pockets={draft.pockets}
          frontPleats={measure(draft.frontPleats)} backPleats={measure(draft.backPleats)}
          pleatWidth={measure(draft.pleatWidth)} pleatGap={measure(draft.pleatGap)}
          fabric={fabric} thread={thread} design={design} placement={embroidery}
          dst={dstDesign} dstColors={blockColors} zoom={zoom} />
        <p>{dstDesign && design
          ? `Bordado ${design} a tamaño real (${formatDstSize(dstDesign)}) con los hilos elegidos. La prenda es ilustrativa.`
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
