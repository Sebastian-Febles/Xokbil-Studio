import assert from 'node:assert/strict'
import test from 'node:test'
import { blankDraft, zonePieces } from '../src/domain/orders.ts'
import {
  adjustSuggestedPrice, parsePriceListForm, parseProspect, quoteStatus, suggestPrice, whatsappQuoteUrl,
  type PriceList,
} from '../src/domain/quotes.ts'

const list: PriceList = {
  base_guayabera_cents: 40000,
  base_guayamisa_cents: 35000,
  base_filipina_cents: 37000,
  long_sleeve_cents: 5000,
  per_pleat_cents: 500,
  per_pocket_cents: 1000,
  per_thousand_stitches_cents: 1000,
  margin_percent: 20,
}

test('suggestPrice calcula el ejemplo completo y redondea a múltiplos de $10', () => {
  const suggestion = suggestPrice(
    {
      ...blankDraft,
      garment: 'Guayabera tradicional',
      size: '40',
      sleeve: 'Larga',
      pockets: 'Dos bolsas',
      frontPleats: '2',
      backPleats: '0',
      fabricId: 'lino-1',
      embroideries: [{ designId: 'tira-1', repeat: '2' }],
    },
    list,
    { id: 'lino-1', cost_per_meter_cents: 10000 },
    [{ id: 'tira-1', stitch_count: 1500 }],
  )
  // Subtotal: 400 + 50 + 20 (4 alforzas) + 20 (2 bolsas) + 30 (3000 puntadas) + 220 (2.2 m) = 740.00
  // Margen 20 % = 148.00 -> 888.00 -> redondeado a 890.00 (+2.00)
  assert.equal(suggestion.unitPriceCents, 89000)
  assert.deepEqual(suggestion.breakdown, [
    { concepto: 'Base de la prenda', centavos: 40000 },
    { concepto: 'Manga larga', centavos: 5000 },
    { concepto: 'Alforzas', centavos: 2000 },
    { concepto: 'Bolsas', centavos: 2000 },
    { concepto: 'Bordado', centavos: 3000 },
    { concepto: 'Tela', centavos: 22000 },
    { concepto: 'Margen', centavos: 14800 },
    { concepto: 'Redondeo', centavos: 200 },
  ])
  assert.equal(suggestion.breakdown.reduce((sum, line) => sum + line.centavos, 0), suggestion.unitPriceCents)
})

test('el redondeo a $10 resuelve empates hacia arriba', () => {
  const exactTie = suggestPrice(
    { ...blankDraft, garment: 'Guayamisa', size: '36', sleeve: 'Corta', pockets: 'Sin bolsas', fabricId: 'f1', embroideries: [] },
    { ...list, base_guayamisa_cents: 88500, margin_percent: 0 },
    { id: 'f1', cost_per_meter_cents: 0 },
    [],
  )
  assert.equal(exactTie.unitPriceCents, 89000)
  assert.equal(exactTie.breakdown.find(({ concepto }) => concepto === 'Redondeo')?.centavos, 500)
})

test('adjustSuggestedPrice agrega o quita la línea Ajuste según el precio final manual', () => {
  const suggestion = suggestPrice(
    {
      ...blankDraft, size: '40', sleeve: 'Larga', pockets: 'Dos bolsas', frontPleats: '2', backPleats: '0',
      fabricId: 'lino-1', embroideries: [{ designId: 'tira-1', repeat: 2 }],
    },
    list,
    { id: 'lino-1', cost_per_meter_cents: 10000 },
    [{ id: 'tira-1', stitch_count: 1500 }],
  )
  const lowered = adjustSuggestedPrice(suggestion, 86000)
  assert.equal(lowered.unitPriceCents, 86000)
  assert.deepEqual(lowered.breakdown.at(-1), { concepto: 'Ajuste', centavos: -3000 })
  assert.equal(lowered.breakdown.reduce((sum, line) => sum + line.centavos, 0), 86000)

  const restored = adjustSuggestedPrice(lowered, 89000)
  assert.equal(restored.breakdown.some(({ concepto }) => concepto === 'Ajuste'), false)
  assert.throws(() => adjustSuggestedPrice(suggestion, 0))
})

test('quoteStatus calcula la vigencia en zona horaria America/Merida', () => {
  const dec1NoonMerida = new Date('2026-12-01T18:00:00Z')
  assert.equal(quoteStatus('open', '2026-12-01', dec1NoonMerida), 'open', 'incluye el último día')
  assert.equal(quoteStatus('open', '2026-11-30', dec1NoonMerida), 'expired')
  assert.equal(quoteStatus('accepted', '2026-11-01', dec1NoonMerida), 'accepted')
  assert.equal(quoteStatus('cancelled', '2026-11-01', dec1NoonMerida), 'cancelled')
})

test('prospectos, lista de precios y enlace de WhatsApp validan entradas', () => {
  assert.deepEqual(parseProspect('Ana Pech', '999-123-4567'), { name: 'Ana Pech', phone: '9991234567' })
  assert.equal('field' in parseProspect('', '9991234567'), true)
  assert.equal('field' in parseProspect('Ana', '999123'), true)

  const url = whatsappQuoteUrl('9991234567', 'COT-2026-001', '$1,200.00', '16/12/2026')
  assert.ok(url?.startsWith('https://wa.me/529991234567?text='))
  assert.ok(url?.includes('COT-2026-001'))
  assert.equal(whatsappQuoteUrl('123', 'COT-2026-001', '$1,200.00', '16/12/2026'), undefined)

  const parsedList = parsePriceListForm({
    baseGuayabera: '400', baseGuayamisa: '350', baseFilipina: '370',
    longSleeve: '50', perPleat: '5', perPocket: '10', perThousandStitches: '10', marginPercent: '20',
  })
  assert.deepEqual(parsedList, list)
  assert.equal('field' in parsePriceListForm({
    baseGuayabera: '400', baseGuayamisa: '350', baseFilipina: '370',
    longSleeve: '50', perPleat: '5', perPocket: '10', perThousandStitches: '10', marginPercent: '350',
  }), true)
})

test('el bordado de puños y bolsas cuenta cada pieza bordada', () => {
  const draft = {
    ...blankDraft, size: '40', sleeve: 'Corta', pockets: 'Cuatro bolsas', frontPleats: '0', backPleats: '0', fabricId: 'lino-1',
  }
  const price = (zone: string) => suggestPrice(
    { ...draft, embroideries: [{ designId: 'motivo', repeat: '1', zone }] },
    { ...list, margin_percent: 0 },
    { id: 'lino-1', cost_per_meter_cents: 0 },
    [{ id: 'motivo', stitch_count: 10000 }],
  ).breakdown.find(({ concepto }) => concepto === 'Bordado')?.centavos
  assert.equal(price('collar'), 10000)
  assert.equal(price('cuffs'), 20000)
  assert.equal(price('pockets'), 40000)
})

test('zonePieces cuenta dos puños y las bolsas de la prenda', () => {
  assert.equal(zonePieces('cuffs', 'Sin bolsas'), 2)
  assert.equal(zonePieces('pockets', 'Dos bolsas'), 2)
  assert.equal(zonePieces('pockets', 'Cuatro bolsas'), 4)
  assert.equal(zonePieces('pockets', 'Sin bolsas'), 0)
  assert.equal(zonePieces('front-left-strip', 'Cuatro bolsas'), 1)
})
