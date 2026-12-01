// Reglas puras de cotizaciones, lista de precios y vigencia (zona horaria America/Merida).
import { garments, parseCents, pockets, sleeves, zonePieces, type Draft } from './orders.ts'

export type PriceList = {
  base_guayabera_cents: number
  base_guayamisa_cents: number
  base_filipina_cents: number
  long_sleeve_cents: number
  per_pleat_cents: number
  per_pocket_cents: number
  per_thousand_stitches_cents: number
  margin_percent: number
}

export type PriceDraft = Pick<Draft, 'garment' | 'size' | 'sleeve' | 'pockets' | 'frontPleats' | 'backPleats' | 'fabricId' | 'designId'> & {
  embroideries?: readonly { designId: string; repeat: string | number; zone?: string }[]
}

export type PriceFabric = { id: string; cost_per_meter_cents: number }
export type PriceDesign = { id: string; stitch_count: number | null }
export type PriceLine = { concepto: string; centavos: number }
export type PriceSuggestion = { unitPriceCents: number; breakdown: PriceLine[] }

export type StoredQuoteStatus = 'open' | 'accepted' | 'cancelled'
export type DisplayQuoteStatus = StoredQuoteStatus | 'expired'

export const quoteStatusLabels: Record<DisplayQuoteStatus, string> = {
  open: 'Abierta',
  expired: 'Vencida',
  accepted: 'Aceptada',
  cancelled: 'Cancelada',
}

export type QuoteRecord = {
  id: string
  folio: string
  customerId?: string
  customerName?: string
  customerPhone?: string
  prospectName?: string
  prospectPhone?: string
  garment: Record<string, unknown>
  draft: Draft
  quantity: number
  unitPriceCents: number
  breakdown: PriceLine[]
  validUntil: string
  status: StoredQuoteStatus
  orderFolio?: string
  createdAt: string
}

const baseByGarment = {
  'Guayabera tradicional': 'base_guayabera_cents',
  Guayamisa: 'base_guayamisa_cents',
  Filipina: 'base_filipina_cents',
} as const

const pocketCounts = { 'Sin bolsas': 0, 'Dos bolsas': 2, 'Cuatro bolsas': 4 } as const
// Décimas de metro por talla para calcular en centavos enteros.
const fabricTenths = { '36': 22, '38': 22, '40': 22, '42': 25, '44': 25, '46': 28, '48': 28 } as const
const maxUnitCents = 2_147_483_647

function validInteger(value: number, min: number, max: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError('Revisa ' + label + '.')
  }
  return value
}

function count(value: string | number, min: number, max: number, label: string): number {
  if (typeof value === 'string' && !/^\d+$/.test(value)) throw new RangeError('Revisa ' + label + '.')
  return validInteger(Number(value), min, max, label)
}

// Los montos de entrada son no negativos. El cociente se redondea al entero más cercano.
function rounded(numerator: bigint, denominator: bigint) {
  return (2n * numerator + denominator) / (2n * denominator)
}

export function suggestPrice(
  draft: PriceDraft, priceList: PriceList, fabric: PriceFabric, designs: readonly PriceDesign[],
): PriceSuggestion {
  const garment = garments.find((option) => option === draft.garment)
  const pocket = pockets.find((option) => option === draft.pockets)
  if (!garment || !pocket || !sleeves.some((option) => option === draft.sleeve)) {
    throw new RangeError('Revisa el tipo de prenda, la manga y las bolsas.')
  }
  const size = Object.keys(fabricTenths).find((option) => option === draft.size) as keyof typeof fabricTenths | undefined
  if (!size) throw new RangeError('Selecciona una talla con metraje estimado.')
  if (fabric.id !== draft.fabricId) throw new RangeError('Selecciona el costo de la tela de la prenda.')

  const rate = (amount: number, label: string) => BigInt(validInteger(amount, 0, maxUnitCents, label))
  const frontPleats = count(draft.frontPleats, 0, 32767, 'las alforzas del frente')
  const backPleats = count(draft.backPleats, 0, 32767, 'las alforzas de la espalda')
  const embroidery = draft.embroideries ?? (draft.designId ? [{ designId: draft.designId, repeat: 1 }] : [])
  let stitches = 0n
  for (const item of embroidery) {
    const design = designs.find(({ id }) => id === item.designId)
    if (!design) throw new RangeError('Selecciona un diseño del catálogo.')
    const repeat = count(item.repeat, 1, 20, 'las repeticiones del bordado')
    const designStitches = validInteger(design.stitch_count ?? 0, 0, 500000, 'las puntadas del diseño')
    stitches += BigInt(designStitches) * BigInt(repeat) * BigInt(zonePieces(item.zone, pocket))
  }

  const amounts = [
    { concepto: 'Base de la prenda', value: rate(priceList[baseByGarment[garment]], 'la tarifa base') },
    { concepto: 'Manga larga', value: draft.sleeve === 'Larga' ? rate(priceList.long_sleeve_cents, 'la tarifa de manga larga') : 0n },
    { concepto: 'Alforzas', value: BigInt(2 * (frontPleats + backPleats)) * rate(priceList.per_pleat_cents, 'la tarifa por alforza') },
    { concepto: 'Bolsas', value: BigInt(pocketCounts[pocket]) * rate(priceList.per_pocket_cents, 'la tarifa por bolsa') },
    { concepto: 'Bordado', value: rounded(stitches * rate(priceList.per_thousand_stitches_cents, 'la tarifa de bordado'), 1000n) },
    { concepto: 'Tela', value: rounded(BigInt(fabricTenths[size]) * rate(fabric.cost_per_meter_cents, 'el costo de la tela'), 10n) },
  ]
  const subtotal = amounts.reduce((total, { value }) => total + value, 0n)
  const margin = rounded(subtotal * BigInt(validInteger(priceList.margin_percent, 0, 300, 'el margen')), 100n)
  const withMargin = subtotal + margin
  const roundedPrice = rounded(withMargin, 1000n) * 1000n
  if (roundedPrice > BigInt(maxUnitCents)) throw new RangeError('El precio supera el importe permitido.')
  const lines = [...amounts, { concepto: 'Margen', value: margin }, { concepto: 'Redondeo', value: roundedPrice - withMargin }]
  return {
    unitPriceCents: Number(roundedPrice),
    breakdown: lines.filter(({ value }, index) => index === 0 || value !== 0n).map(({ concepto, value }) =>
      ({ concepto, centavos: Number(value) })),
  }
}

export function adjustSuggestedPrice(suggestion: PriceSuggestion, finalUnitCents: number): PriceSuggestion {
  validInteger(finalUnitCents, 1, maxUnitCents, 'el precio unitario final en centavos')
  const base = suggestion.breakdown.filter(({ concepto }) => concepto !== 'Ajuste')
  const adjustment = finalUnitCents - base.reduce((sum, { centavos }) => sum + centavos, 0)
  return {
    unitPriceCents: finalUnitCents,
    breakdown: adjustment === 0 ? base : [...base, { concepto: 'Ajuste', centavos: adjustment }],
  }
}

const meridaDate = new Intl.DateTimeFormat('es-MX', {
  timeZone: 'America/Merida', year: 'numeric', month: '2-digit', day: '2-digit',
})

export function quoteStatus(
  status: StoredQuoteStatus, validUntil: string, now: Date = new Date(),
): DisplayQuoteStatus {
  const parts = meridaDate.formatToParts(now)
  const get = (type: 'year' | 'month' | 'day') => parts.find((part) => part.type === type)?.value
  const today = get('year') + '-' + get('month') + '-' + get('day')
  return status === 'open' && validUntil < today ? 'expired' : status
}

export function parseProspect(nameInput: string, phoneInput: string):
  { name: string; phone: string } | { field: 'prospectName' | 'prospectPhone'; message: string } {
  const name = nameInput.trim()
  if (!name || name.length > 100) {
    return { field: 'prospectName', message: 'Escribe el nombre del prospecto.' }
  }
  const trimmedPhone = phoneInput.trim()
  const digits = trimmedPhone.replace(/\D/g, '')
  if (!/^[\d\s()-]+$/.test(trimmedPhone) || digits.length !== 10) {
    return { field: 'prospectPhone', message: 'Escribe un teléfono de 10 dígitos.' }
  }
  return { name, phone: digits }
}

/** Construye un enlace de WhatsApp con el folio, el total y la vigencia de la cotización. */
export function whatsappQuoteUrl(phone: string | undefined, folio: string, totalText: string, validUntilText: string) {
  const digits = (phone ?? '').replace(/\D/g, '')
  if (digits.length !== 10) return undefined
  const text = `Hola, te compartimos tu cotización ${folio} de Xokbil Studio por un total de ${totalText}, vigente hasta el ${validUntilText}.`
  return `https://wa.me/52${digits}?text=${encodeURIComponent(text)}`
}

export type PriceListForm = {
  baseGuayabera: string
  baseGuayamisa: string
  baseFilipina: string
  longSleeve: string
  perPleat: string
  perPocket: string
  perThousandStitches: string
  marginPercent: string
}

export function parsePriceListForm(form: PriceListForm): PriceList | { field: keyof PriceListForm; message: string } {
  const moneyFields: readonly (readonly [keyof PriceListForm, keyof Omit<PriceList, 'margin_percent'>])[] = [
    ['baseGuayabera', 'base_guayabera_cents'],
    ['baseGuayamisa', 'base_guayamisa_cents'],
    ['baseFilipina', 'base_filipina_cents'],
    ['longSleeve', 'long_sleeve_cents'],
    ['perPleat', 'per_pleat_cents'],
    ['perPocket', 'per_pocket_cents'],
    ['perThousandStitches', 'per_thousand_stitches_cents'],
  ]
  const parsed: Partial<PriceList> = {}
  for (const [formField, column] of moneyFields) {
    const cents = parseCents(form[formField])
    if (cents === undefined || cents > maxUnitCents) {
      return { field: formField, message: 'Ingresa un importe en MXN mayor o igual a cero, con hasta dos decimales.' }
    }
    parsed[column] = cents
  }
  const marginText = form.marginPercent.trim()
  const margin = Number(marginText)
  if (!/^\d+$/.test(marginText) || margin < 0 || margin > 300) {
    return { field: 'marginPercent', message: 'Ingresa un margen entero entre 0 y 300 %.' }
  }
  return { ...(parsed as Omit<PriceList, 'margin_percent'>), margin_percent: margin }
}
