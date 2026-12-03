import { useMemo, useRef, useState, type FormEvent } from 'react'
import type { FinishedGarment } from '../../domain/finishedGarments'
import { parseCents, type Customer } from '../../domain/orders'
import { cartTotals, changeDue, validateCart, type CartLine } from '../../domain/sales'
import { matchesSearch, money } from '../../lib/format'
import { BottomSheet } from '../../ui/BottomSheet'
import { EmptyState } from '../../ui/EmptyState'
import { Garment } from '../../ui/Garment'
import { PageHeader } from '../../ui/PageHeader'
import { StockBadge } from '../../ui/StockBadge'
import { Icon } from '../../ui/visuals'
import { paymentMethods, type CounterSaleRecord, type PaymentMethod, type SalePaymentInput } from '../../../../apis/sales'
import type { WorkshopSettings } from '../../../../apis/settings'
import { CameraScanner } from './CameraScanner'
import { ReceiptTicket } from './ReceiptTicket'

type CartEntry = {
  item: FinishedGarment
  quantity: number
}

export function Pos({
  garments, customers, workshopName, settings, initialGarmentId, onRegisterSale,
}: {
  garments: FinishedGarment[]
  customers: Customer[]
  workshopName: string
  settings: WorkshopSettings
  initialGarmentId?: string
  onRegisterSale: (input: {
    customerId: string | null
    lines: CartLine[]
    discountCents: number
    payments: SalePaymentInput[]
  }) => Promise<CounterSaleRecord>
}) {
  const [search, setSearch] = useState('')
  const [scanNotice, setScanNotice] = useState('')
  const [cart, setCart] = useState<CartEntry[]>(() => {
    if (!initialGarmentId) return []
    const found = garments.find((item) => item.id === initialGarmentId && item.stock > 0)
    return found ? [{ item: found, quantity: 1 }] : []
  })
  const [customerId, setCustomerId] = useState('')
  const [discountMode, setDiscountMode] = useState<'mxn' | 'pct'>('mxn')
  const [discountInput, setDiscountInput] = useState('')
  const [splitPayment, setSplitPayment] = useState(false)
  const [method1, setMethod1] = useState<PaymentMethod>('Efectivo')
  const [amount1Input, setAmount1Input] = useState('')
  const [cash1Input, setCash1Input] = useState('')
  const [method2, setMethod2] = useState<PaymentMethod>('Tarjeta')
  const [cash2Input, setCash2Input] = useState('')
  const [mobileCartOpen, setMobileCartOpen] = useState(false)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [error, setError] = useState('')
  const [charging, setCharging] = useState(false)
  const [completedSale, setCompletedSale] = useState<CounterSaleRecord | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  const stockMap = useMemo(() => new Map(garments.map((item) => [item.id, item.stock])), [garments])

  // Sincroniza existencias vigentes de cada prenda del carrito con el catálogo actual.
  const syncedCart = useMemo(() => cart.map((entry) => {
    const latest = garments.find((item) => item.id === entry.item.id)
    return latest ? { ...entry, item: latest } : entry
  }), [cart, garments])

  const visibleGarments = useMemo(() => {
    return garments.filter((item) =>
      matchesSearch(`${item.code} ${item.garment} ${item.size} ${item.fabricName} ${item.designName ?? ''}`, search))
  }, [garments, search])

  const cartLines: CartLine[] = useMemo(() => syncedCart.map((entry) => ({
    itemId: entry.item.id,
    quantity: entry.quantity,
    unitCents: entry.item.unitPriceCents,
    expectedStock: entry.item.stock,
  })), [syncedCart])

  const rawSubtotalCents = useMemo(
    () => cartLines.reduce((sum, line) => sum + line.quantity * line.unitCents, 0),
    [cartLines],
  )

  const discountCents = useMemo(() => {
    const trimmed = discountInput.trim()
    if (!trimmed) return 0
    if (discountMode === 'mxn') {
      const parsed = parseCents(trimmed)
      return parsed !== undefined && parsed >= 0 ? parsed : -1
    }
    const pct = Number(trimmed)
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) return -1
    return Math.round((rawSubtotalCents * pct) / 100)
  }, [discountInput, discountMode, rawSubtotalCents])

  const totals = useMemo(() => {
    if (!cartLines.length || discountCents < 0 || discountCents > rawSubtotalCents) {
      return { subtotal: rawSubtotalCents, discount: Math.max(0, discountCents), total: Math.max(0, rawSubtotalCents - Math.max(0, discountCents)) }
    }
    try {
      return cartTotals(cartLines, discountCents)
    } catch {
      return { subtotal: rawSubtotalCents, discount: 0, total: rawSubtotalCents }
    }
  }, [cartLines, discountCents, rawSubtotalCents])

  function addToCart(item: FinishedGarment) {
    setError('')
    if (item.stock <= 0) {
      setScanNotice(`${item.code} está agotada.`)
      return
    }
    setCart((current) => {
      const existing = current.find((entry) => entry.item.id === item.id)
      if (existing) {
        if (existing.quantity >= item.stock) {
          setScanNotice(`No hay más piezas disponibles de ${item.code} (${item.stock} en existencia).`)
          return current
        }
        setScanNotice(`Se agregó otra pieza de ${item.code}.`)
        return current.map((entry) => entry.item.id === item.id ? { ...entry, quantity: entry.quantity + 1 } : entry)
      }
      setScanNotice(`Se agregó ${item.code} · ${item.garment} al carrito.`)
      return [...current, { item, quantity: 1 }]
    })
  }

  function updateQuantity(itemId: string, delta: number) {
    setError('')
    setCart((current) => current.flatMap((entry) => {
      if (entry.item.id !== itemId) return [entry]
      const next = entry.quantity + delta
      if (next <= 0) return []
      const maxStock = stockMap.get(itemId) ?? entry.item.stock
      if (next > maxStock) return [entry]
      return [{ ...entry, quantity: next }]
    }))
  }

  function processScannedCode(rawCode: string, allowSingleFilteredMatch = false) {
    const trimmed = rawCode.trim()
    if (!trimmed) return
    const exact = garments.find((item) => item.code.toLowerCase() === trimmed.toLowerCase())
    if (exact) {
      addToCart(exact)
      setSearch('')
      searchRef.current?.focus()
    } else if (allowSingleFilteredMatch && visibleGarments.length === 1) {
      addToCart(visibleGarments[0])
      setSearch('')
      searchRef.current?.focus()
    } else {
      setScanNotice(`No se encontró una prenda con el código «${trimmed}».`)
    }
  }

  function handleBarcodeSubmit(event: FormEvent) {
    event.preventDefault()
    processScannedCode(search, true)
  }

  function buildPayments(): SalePaymentInput[] | string {
    if (totals.total === 0) return []
    if (!splitPayment) {
      if (method1 === 'Efectivo') {
        const received = cash1Input.trim() ? parseCents(cash1Input) : totals.total
        if (received === undefined || received < totals.total) {
          return 'El efectivo recibido debe cubrir el total de la venta.'
        }
        return [{ method: 'Efectivo', amountCents: totals.total, cashReceivedCents: received }]
      }
      return [{ method: method1, amountCents: totals.total }]
    }
    const part1 = parseCents(amount1Input)
    if (!part1 || part1 <= 0 || part1 >= totals.total) {
      return 'En pago dividido, captura un primer importe mayor que $0 y menor que el total.'
    }
    const part2 = totals.total - part1
    const list: SalePaymentInput[] = []
    if (method1 === 'Efectivo') {
      const rec1 = cash1Input.trim() ? parseCents(cash1Input) : part1
      if (rec1 === undefined || rec1 < part1) return 'El efectivo recibido del pago 1 debe cubrir su importe.'
      list.push({ method: 'Efectivo', amountCents: part1, cashReceivedCents: rec1 })
    } else {
      list.push({ method: method1, amountCents: part1 })
    }
    if (method2 === 'Efectivo') {
      const rec2 = cash2Input.trim() ? parseCents(cash2Input) : part2
      if (rec2 === undefined || rec2 < part2) return 'El efectivo recibido del pago 2 debe cubrir su importe.'
      list.push({ method: 'Efectivo', amountCents: part2, cashReceivedCents: rec2 })
    } else {
      list.push({ method: method2, amountCents: part2 })
    }
    return list
  }

  async function handleCharge(event: FormEvent) {
    event.preventDefault()
    if (charging) return
    setError('')
    const cartProblem = validateCart(cartLines, stockMap)
    if (cartProblem) {
      setError(cartProblem)
      return
    }
    if (discountCents < 0 || discountCents > rawSubtotalCents) {
      setError('Revisa el descuento: debe ser positivo y no superar el subtotal.')
      return
    }
    const payments = buildPayments()
    if (typeof payments === 'string') {
      setError(payments)
      return
    }
    setCharging(true)
    try {
      const sale = await onRegisterSale({
        customerId: customerId || null,
        lines: cartLines,
        discountCents,
        payments,
      })
      setCompletedSale(sale)
      setMobileCartOpen(false)
      setCart([])
      setDiscountInput('')
      setCustomerId('')
      setSplitPayment(false)
      setAmount1Input('')
      setCash1Input('')
      setCash2Input('')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No pudimos registrar la venta. Intenta de nuevo.')
    } finally {
      setCharging(false)
    }
  }

  function startNewSale() {
    setCompletedSale(null)
    setError('')
    setScanNotice('')
    requestAnimationFrame(() => searchRef.current?.focus())
  }

  if (completedSale) {
    return <>
      <PageHeader
        title={`Venta ${completedSale.folio} registrada`}
        subtitle="El ticket está listo para imprimir o iniciar una nueva venta."
        primaryAction={<button type="button" className="button no-print" onClick={() => window.print()}>
          <Icon name="print" />Imprimir ticket
        </button>}
        secondaryActions={[{ label: 'Nueva venta', icon: 'cart', onClick: startNewSale }]}
      />
      <ReceiptTicket sale={completedSale} workshopName={workshopName} settings={settings} />
    </>
  }

  const part1Cents = splitPayment ? (parseCents(amount1Input) ?? 0) : totals.total
  const part2Cents = splitPayment ? Math.max(0, totals.total - part1Cents) : 0
  const cashTarget1 = splitPayment ? part1Cents : totals.total
  const cashRec1 = cash1Input.trim() ? parseCents(cash1Input) : undefined
  const previewChange1 = method1 === 'Efectivo' && cashRec1 !== undefined && cashRec1 >= cashTarget1 && cashTarget1 > 0
    ? changeDue(cashTarget1, cashRec1) : 0
  const cashRec2 = cash2Input.trim() ? parseCents(cash2Input) : undefined
  const previewChange2 = splitPayment && method2 === 'Efectivo' && cashRec2 !== undefined && cashRec2 >= part2Cents && part2Cents > 0
    ? changeDue(part2Cents, cashRec2) : 0
  const totalPieces = syncedCart.reduce((sum, entry) => sum + entry.quantity, 0)

  const cartPanelContent = <form className="workflow-card" onSubmit={(event) => void handleCharge(event)} noValidate>
    <div className="section-heading">
      <h2>Carrito ({totalPieces})</h2>
      {syncedCart.length > 0 && <button type="button" className="button button-secondary" disabled={charging}
        onClick={() => { setCart([]); setError('') }}>Vaciar</button>}
    </div>

    {syncedCart.length === 0
      ? <p className="hint">Escanea un código o toca una prenda para agregarla a la venta.</p>
      : <ul className="pos-cart-lines">
        {syncedCart.map((entry) => <li key={entry.item.id} className="pos-cart-line">
          <div className="pos-cart-line-top">
            <div className="table-cell-stack">
              <strong>{entry.item.garment} · T. {entry.item.size}</strong>
              <span className="meta">{entry.item.code} · {money.format(entry.item.unitPriceCents / 100)} c/u</span>
            </div>
            <strong className="money">{money.format((entry.item.unitPriceCents * entry.quantity) / 100)}</strong>
          </div>
          <div className="pos-cart-line-controls">
            <div className="pos-qty-group">
              <button type="button" className="button button-icon" aria-label={`Quitar una pieza de ${entry.item.code}`}
                disabled={charging} onClick={() => updateQuantity(entry.item.id, -1)}>−</button>
              <span>{entry.quantity}</span>
              <button type="button" className="button button-icon" aria-label={`Agregar una pieza de ${entry.item.code}`}
                disabled={charging || entry.quantity >= entry.item.stock} onClick={() => updateQuantity(entry.item.id, 1)}>+</button>
            </div>
            <button type="button" className="button button-secondary" disabled={charging}
              onClick={() => updateQuantity(entry.item.id, -entry.quantity)}>Quitar</button>
          </div>
        </li>)}
      </ul>}

    {syncedCart.length > 0 && <>
      <div className="field">
        <label htmlFor="pos-customer">Cliente (opcional)</label>
        <select id="pos-customer" value={customerId} disabled={charging} onChange={(event) => setCustomerId(event.target.value)}>
          <option value="">Venta al público general</option>
          {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
        </select>
      </div>

      <div className="field">
        <label htmlFor="pos-discount">Descuento</label>
        <div className="preview-actions">
          <input id="pos-discount" inputMode="decimal" style={{ flex: 1 }} placeholder={discountMode === 'mxn' ? '0.00' : '0'}
            value={discountInput} disabled={charging} onChange={(event) => { setDiscountInput(event.target.value); setError('') }} />
          <button type="button" className="button button-secondary" aria-pressed={discountMode === 'mxn'}
            disabled={charging} onClick={() => { setDiscountMode('mxn'); setDiscountInput('') }}>$</button>
          <button type="button" className="button button-secondary" aria-pressed={discountMode === 'pct'}
            disabled={charging} onClick={() => { setDiscountMode('pct'); setDiscountInput('') }}>%</button>
        </div>
      </div>

      <div className="pos-totals">
        <div className="pos-totals-row">
          <span>Subtotal</span>
          <span className="money">{money.format(totals.subtotal / 100)}</span>
        </div>
        {totals.discount > 0 && <div className="pos-totals-row">
          <span>Descuento</span>
          <span className="money">-{money.format(totals.discount / 100)}</span>
        </div>}
        <div className="pos-totals-row pos-total-main">
          <span>Total</span>
          <span className="money">{money.format(totals.total / 100)}</span>
        </div>
      </div>

      {totals.total > 0 && <>
        <label className="check-field">
          <input type="checkbox" checked={splitPayment} disabled={charging}
            onChange={(event) => { setSplitPayment(event.target.checked); setError('') }} />
          Dividir en dos métodos de pago
        </label>

        <div className="field">
          <label htmlFor="pos-method-1">{splitPayment ? 'Método de pago 1' : 'Método de pago'}</label>
          <select id="pos-method-1" value={method1} disabled={charging} onChange={(event) => { setMethod1(event.target.value as PaymentMethod); setError('') }}>
            {paymentMethods.map((method) => <option key={method} value={method}>{method}</option>)}
          </select>
        </div>

        {splitPayment && <div className="field">
          <label htmlFor="pos-amount-1">Importe pago 1 (MXN)</label>
          <input id="pos-amount-1" inputMode="decimal" value={amount1Input} disabled={charging}
            onChange={(event) => { setAmount1Input(event.target.value); setError('') }} />
          <span className="meta">Restante en pago 2: {money.format(part2Cents / 100)}</span>
        </div>}

        {method1 === 'Efectivo' && <div className="field">
          <label htmlFor="pos-cash-1">Efectivo recibido {splitPayment ? '(pago 1)' : '(MXN)'}</label>
          <div className="preview-actions">
            <input id="pos-cash-1" inputMode="decimal" style={{ flex: 1 }} placeholder={(cashTarget1 / 100).toFixed(2)}
              value={cash1Input} disabled={charging} onChange={(event) => { setCash1Input(event.target.value); setError('') }} />
            <button type="button" className="button button-secondary" disabled={charging}
              onClick={() => setCash1Input((cashTarget1 / 100).toFixed(2))}>Exacto</button>
          </div>
          {previewChange1 > 0 && <span className="meta">Cambio: <strong>{money.format(previewChange1 / 100)}</strong></span>}
        </div>}

        {splitPayment && <>
          <div className="field">
            <label htmlFor="pos-method-2">Método de pago 2 ({money.format(part2Cents / 100)})</label>
            <select id="pos-method-2" value={method2} disabled={charging} onChange={(event) => { setMethod2(event.target.value as PaymentMethod); setError('') }}>
              {paymentMethods.map((method) => <option key={method} value={method}>{method}</option>)}
            </select>
          </div>
          {method2 === 'Efectivo' && <div className="field">
            <label htmlFor="pos-cash-2">Efectivo recibido (pago 2)</label>
            <input id="pos-cash-2" inputMode="decimal" placeholder={(part2Cents / 100).toFixed(2)}
              value={cash2Input} disabled={charging} onChange={(event) => { setCash2Input(event.target.value); setError('') }} />
            {previewChange2 > 0 && <span className="meta">Cambio pago 2: <strong>{money.format(previewChange2 / 100)}</strong></span>}
          </div>}
        </>}
      </>}

      {error && <p className="field-error" role="alert">{error}</p>}

      <button type="submit" className="button pos-charge-btn" disabled={charging}>
        {charging ? 'Registrando venta…' : `Cobrar ${money.format(totals.total / 100)}`}
      </button>
    </>}
  </form>

  return <>
    <PageHeader
      title="Nueva venta"
      subtitle="Escanea un código de barras con Enter o selecciona prendas del catálogo."
    />

    <div className="pos-layout">
      <section className="pos-catalog" aria-label="Catálogo de venta">
        <form className="pos-search-bar" onSubmit={handleBarcodeSubmit}>
          <div className="toolbar-search">
            <label className="sr-only" htmlFor="pos-search">Buscar o escanear código de prenda</label>
            <span className="toolbar-search-icon" aria-hidden="true"><Icon name="barcode" /></span>
            <input
              ref={searchRef}
              id="pos-search"
              type="search"
              value={search}
              placeholder="Escanea código o busca prenda, talla, tela…"
              autoComplete="off"
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div className="pos-search-actions">
            <button type="submit" className="button button-secondary">
              <Icon name="search" />Buscar
            </button>
            <button type="button" className="button button-secondary" onClick={() => setScannerOpen(true)}>
              <Icon name="barcode" />Escanear con cámara
            </button>
          </div>
        </form>

        {scanNotice && <p className="meta" role="status">{scanNotice}</p>}

        {visibleGarments.length > 0
          ? <div className="pos-grid">
            {visibleGarments.map((item) => {
              const inCart = syncedCart.find((entry) => entry.item.id === item.id)?.quantity ?? 0
              const unavailable = item.stock <= 0 || inCart >= item.stock
              return <button
                key={item.id}
                type="button"
                className="pos-product-card"
                disabled={unavailable}
                onClick={() => addToCart(item)}
              >
                <span className="pos-product-thumb" aria-hidden="true">
                  <Garment back={false} garment={item.garment} collar={item.collar} sleeve={item.sleeve}
                    pockets={item.garment === 'Guayabera tradicional' ? 'Cuatro bolsas' : 'Dos bolsas'}
                    frontPleats={item.garment === 'Guayabera tradicional' ? 6 : 0} backPleats={0}
                    pleatWidth={0.3} pleatGap={0.3}
                    fabric={item.fabricName} fabricColor={item.fabricColorHex}
                    design={item.designName} placement={item.designName ? 'left' : undefined}
                    animated={false} />
                </span>
                <span className="pos-product-name">{item.garment}</span>
                <span className="pos-product-meta">{item.code} · Talla {item.size}</span>
                <StockBadge quantity={item.stock} threshold={settings.lowStockGarments} unit={item.stock === 1 ? 'pza' : 'pzas'} />
                <span className="pos-product-price">{money.format(item.unitPriceCents / 100)}</span>
                {inCart > 0 && <span className="meta">En carrito: {inCart}</span>}
              </button>
            })}
          </div>
          : <section className="card">
            <EmptyState
              message={garments.length ? 'No se encontraron prendas con esa búsqueda.' : 'Aún no hay prendas terminadas disponibles.'}
              action={search ? { label: 'Limpiar búsqueda', variant: 'secondary', onClick: () => setSearch('') } : undefined}
            />
          </section>}
      </section>

      <aside className="card pos-cart pos-cart-desktop" aria-label="Carrito de compra">
        {cartPanelContent}
      </aside>
    </div>

    {/* Barra fija de carrito en móvil (<768 px) */}
    <div className="pos-mobile-bar no-print">
      <div className="table-cell-stack">
        <strong>{totalPieces} {totalPieces === 1 ? 'pieza' : 'piezas'}</strong>
        <span className="meta">{money.format(totals.total / 100)}</span>
      </div>
      <button type="button" className="button" onClick={() => setMobileCartOpen(true)}>
        <Icon name="cart" />Ver carrito · {money.format(totals.total / 100)}
      </button>
    </div>

    <BottomSheet open={mobileCartOpen} title="Carrito de venta" onClose={() => setMobileCartOpen(false)}>
      {cartPanelContent}
    </BottomSheet>

    <CameraScanner
      open={scannerOpen}
      onClose={() => setScannerOpen(false)}
      onDetect={(code) => processScannedCode(code, false)}
    />
  </>
}
