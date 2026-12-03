import assert from 'node:assert/strict'
import test from 'node:test'
import {
  blankDraft, blockThreads, draftEmbroideries, groupWidth, setBlockThread, parseCents, quoteOrder, stageCounts, validateStep,
  type Draft, type Order, type OrderCatalog,
} from '../src/domain/orders.ts'
import { orderConfirmation, threadLabel, toDraft } from '../../apis/orders.ts'

const catalog: OrderCatalog = {
  fabrics: [{ id: 'fabric-1', name: 'Lino flamé', meters: 12 }],
  embroideries: [{ id: 'design-1', name: 'Colibrí' }],
  threads: [{ id: 'thread-1', name: 'Azul' }],
}

const classic: Draft = {
  ...blankDraft, quantity: '2', fabricId: 'fabric-1', frontPleats: '10', backPleats: '10',
  designId: 'design-1', threadId: 'thread-1',
}

function order(stage: Order['stage']): Order {
  return { id: stage, customer: 'Cliente', garment: 'Guayabera', specs: '', stage, balance: 0 }
}

test('una guayabera completa pasa la validación de cada paso', () => {
  for (const step of [0, 1, 2]) assert.equal(validateStep(classic, step, catalog), undefined)
})

test('la prenda en blanco exige elegir una tela del catálogo', () => {
  assert.equal(validateStep(blankDraft, 0, catalog)?.field, 'fabricId')
  assert.equal(validateStep({ ...classic, fabricId: 'otra' }, 0, catalog)?.field, 'fabricId')
})

test('la cantidad debe ser entera, positiva y estar presente', () => {
  for (const quantity of ['', '0', '-3', '1.5']) {
    assert.equal(validateStep({ ...classic, quantity }, 0, catalog)?.field, 'quantity')
  }
})

test('cero alforzas es válido y el ancho máximo se evalúa por grupo', () => {
  assert.equal(validateStep(blankDraft, 1, catalog), undefined)
  assert.equal(validateStep({ ...classic, frontPleats: '1.2' }, 1, catalog)?.field, 'frontPleats')
  assert.equal(groupWidth(10, 1, 1), 19)
  assert.equal(validateStep({ ...classic, pleatWidth: '1', pleatGap: '1' }, 1, catalog)?.field, 'frontPleats')
  assert.equal(validateStep({ ...classic, frontPleats: '16', backPleats: '16', pleatWidth: '1', pleatGap: '0' }, 1, catalog), undefined)
})

test('el bordado debe usar un diseño y un hilo del catálogo', () => {
  assert.equal(validateStep({ ...classic, designId: 'otro' }, 2, catalog)?.field, 'designId')
  assert.equal(validateStep({ ...classic, threadId: 'otro' }, 2, catalog)?.field, 'threadId')
  assert.equal(validateStep({ ...classic, designId: '', threadId: '' }, 2, catalog), undefined)
})

test('la cotización redondea por centavos y rechaza importes que no corresponden', () => {
  assert.equal(parseCents('0,29'), 29)
  for (const invalid of ['', '1.005', '-15', '1e2', '2,000', '90071992547410']) {
    assert.equal(parseCents(invalid), undefined)
  }
  assert.deepEqual(quoteOrder('2', '900.10', '500.05'), {
    totalCents: 180020, depositCents: 50005, balanceCents: 130015,
  })
  assert.equal((quoteOrder('2', '900', '1800.01') as { field: string }).field, 'deposit')
})

test('el conteo del panel separa órdenes activas y listas para entrega', () => {
  const orders = [order('Pendiente'), order('En corte'), order('Listo para entrega'), order('Entregado')]
  assert.deepEqual(stageCounts(orders), { active: 2, ready: 1 })
})

test('la confirmación envía a Supabase los códigos que valida la base de datos', () => {
  const input = orderConfirmation('taller', 'cliente', { ...classic, pockets: 'Dos bolsas', placement: 'Espalda' }, '900', '500')
  assert.equal(input.p_unit_cents, 90000)
  assert.equal(input.p_deposit_cents, 50000)
  assert.equal(input.p_garment.pockets, 2)
  assert.equal(input.p_garment.placement, 'back')
  assert.equal(input.p_garment.quantity, 2)
  const plain = orderConfirmation('taller', 'cliente', { ...classic, designId: '' }, '900', '0')
  assert.equal(plain.p_garment.threadId, null)
  assert.equal(plain.p_garment.placement, null)
  assert.throws(() => orderConfirmation('taller', 'cliente', classic, '0', '0'))
})

test('la ficha guardada se convierte de nuevo en la prenda aprobada', () => {
  const draft = toDraft({
    garment: 'Filipina', size: '42', quantity: 3, fabricId: 'fabric-1', pockets: 4,
    frontPleats: 8, backPleats: 0, pleatWidthCm: 0.4, pleatGapCm: 0.2, embroideryPlacement: 'front-right',
  })
  assert.equal(draft.garment, 'Filipina')
  assert.equal(draft.quantity, '3')
  assert.equal(draft.pockets, 'Cuatro bolsas')
  assert.equal(draft.placement, 'Pecho derecho')
  assert.equal(draft.pleatWidth, '0.4')
})

test('la ficha muestra el hilo con su clave del catálogo cuando se conoce', () => {
  assert.equal(threadLabel('Azul', '1042'), 'Azul · clave 1042')
  assert.equal(threadLabel('Azul', undefined), 'Azul')
  assert.equal(threadLabel('Azul', '  '), 'Azul')
  assert.equal(threadLabel(undefined, '1042'), 'Clave 1042')
  assert.equal(threadLabel(undefined, undefined), '')
})

test('un bordado con varios bloques de color pide un hilo para cada bloque', () => {
  const blocks: OrderCatalog = {
    ...catalog, embroideries: [{ id: 'meridana', name: 'Meridana', blocks: 3 }],
    threads: [{ id: 'azul', name: 'Azul' }, { id: 'rojo', name: 'Rojo' }],
  }
  const draft: Draft = { ...classic, designId: 'meridana', threadId: 'azul', blockThreadIds: '' }
  assert.deepEqual(validateStep(draft, 2, blocks), { field: 'blockThreadIds', message: 'Elige el hilo del bloque 2.' })
  const second = { ...draft, blockThreadIds: setBlockThread(draft, 2, 'rojo') }
  assert.equal(second.blockThreadIds, 'rojo')
  assert.equal(validateStep(second, 2, blocks)?.message, 'Elige el hilo del bloque 3.')
  const all = { ...second, blockThreadIds: setBlockThread(second, 3, 'azul') }
  assert.deepEqual(blockThreads(all), ['rojo', 'azul'])
  assert.equal(validateStep(all, 2, blocks), undefined)
  assert.equal(validateStep({ ...all, blockThreadIds: 'rojo,otro' }, 2, blocks)?.message, 'Elige el hilo del bloque 3.')
  assert.equal(setBlockThread({ blockThreadIds: '' }, 3, 'azul'), ',azul', 'se puede elegir el bloque 3 antes que el 2')
})

test('la confirmación manda los hilos por bloque y la ficha los recupera', () => {
  const draft: Draft = { ...classic, threadId: 'thread-1', blockThreadIds: 'thread-2,thread-1' }
  assert.deepEqual(orderConfirmation('taller', 'cliente', draft, '900', '0').p_garment.threadIds, ['thread-1', 'thread-2', 'thread-1'])
  assert.equal('threadIds' in orderConfirmation('taller', 'cliente', classic, '900', '0').p_garment, false, 'un solo bloque no manda la lista')
  assert.equal('threadIds' in orderConfirmation('taller', 'cliente', { ...draft, designId: '' }, '900', '0').p_garment, false)
  const restored = toDraft({ garment: 'Guayabera tradicional', threadId: 'a', threadBlocks: [
    { block: 1, threadId: 'a', threadName: 'Azul' }, { block: 2, threadId: 'r', threadName: 'Rojo' }, { block: 3, threadId: 'a' },
  ] })
  assert.equal(restored.blockThreadIds, 'r,a')
})

test('un borrador viejo con designId se convierte en bordado por zona', () => {
  const converted = draftEmbroideries({ ...classic, placement: 'Espalda', blockThreadIds: 'thread-2' })
  assert.deepEqual(converted, [{
    zone: 'back-center', designId: 'design-1', threadIds: ['thread-1', 'thread-2'], repeat: '1', mirror: false,
  }])
  assert.deepEqual(draftEmbroideries(blankDraft), [])
})

test('el paso de bordado valida zonas únicas, repeticiones y bloques por zona', () => {
  const multiCatalog: OrderCatalog = {
    fabrics: [{ id: 'fabric-1', name: 'Lino blanco', colorHex: '#F7F5EE' }],
    embroideries: [
      { id: 'meridana', name: 'Tira Meridana', blocks: 3, stitches: 8626 },
      { id: 'tira-301', name: 'Tira 301', blocks: 1 },
    ],
    threads: [{ id: 'azul', name: 'Azul' }, { id: 'rojo', name: 'Rojo' }],
  }
  const valid: Draft = {
    ...blankDraft,
    fabricId: 'fabric-1',
    embroideries: [
      { zone: 'front-left-strip', designId: 'meridana', threadIds: ['azul', 'rojo', 'azul'], repeat: '1', mirror: false },
      { zone: 'front-right-strip', designId: 'meridana', threadIds: ['azul', 'rojo', 'azul'], repeat: '1', mirror: true },
      { zone: 'collar', designId: 'tira-301', threadIds: ['azul'], repeat: '3', mirror: false },
    ],
  }
  assert.equal(validateStep(valid, 2, multiCatalog), undefined)
  assert.equal(validateStep({ ...valid, embroideries: [valid.embroideries![0], valid.embroideries![0]] }, 2, multiCatalog)?.field, 'embroideries')
  assert.equal(validateStep({
    ...valid, embroideries: [{ zone: 'collar', designId: 'meridana', threadIds: ['azul', 'rojo'], repeat: '1', mirror: false }],
  }, 2, multiCatalog)?.field, 'embroideries')
  assert.equal(validateStep({
    ...valid, embroideries: [{ zone: 'collar', designId: 'tira-301', threadIds: ['azul'], repeat: '21', mirror: false }],
  }, 2, multiCatalog)?.field, 'embroideries')
  assert.equal(validateStep({
    ...valid, pockets: 'Sin bolsas', embroideries: [{ zone: 'pockets', designId: 'tira-301', threadIds: ['azul'], repeat: '1', mirror: false }],
  }, 2, multiCatalog)?.field, 'embroideries')
  const payload = orderConfirmation('taller', 'cliente', valid, '1200', '400').p_garment
  assert.equal('designId' in payload, false, 'no mezcla claves antiguas con embroideries')
  assert.equal('placement' in payload, false)
  assert.equal(Array.isArray((payload as { embroideries?: unknown[] }).embroideries), true)
  assert.equal((payload as { embroideries: unknown[] }).embroideries.length, 3)
})

test('activeStageBreakdown reparte los pedidos activos por etapa', async () => {
  const { activeStageBreakdown } = await import('../src/domain/orders.ts')
  const make = (stage: string) => ({ stage }) as never
  const result = activeStageBreakdown([make('Pendiente'), make('Pendiente'), make('En bordado'), make('Entregado')])
  assert.deepEqual(result.map((item) => item.stage), ['Pendiente', 'En corte', 'En bordado', 'En armado', 'Listo para entrega'])
  assert.equal(result[0].count, 2)
  assert.equal(result[0].share, 2 / 3)
  assert.equal(result[2].share, 1 / 3)
  assert.equal(result.reduce((sum, item) => sum + item.share, 0), 1)
  assert.ok(activeStageBreakdown([]).every((item) => item.share === 0))
})
