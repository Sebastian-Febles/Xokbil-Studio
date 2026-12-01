import assert from 'node:assert/strict'
import test from 'node:test'
import {
  finishedStockBadge, parseFinishedMovement, parseNewFinishedGarment,
} from '../src/domain/finishedGarments.ts'

test('las alertas de prendas terminadas marcan Agotada y Pocas cuando quedan 2 o menos', () => {
  assert.equal(finishedStockBadge(0), 'Agotada')
  assert.equal(finishedStockBadge(1), 'Pocas')
  assert.equal(finishedStockBadge(2), 'Pocas')
  assert.equal(finishedStockBadge(3), undefined)
})

test('la alta de prenda terminada valida código, catálogo y precio', () => {
  const valid = parseNewFinishedGarment({
    code: 'GUA-40-BLA', garment: 'Guayabera tradicional', size: '40',
    fabricId: 'fab-1', collar: 'Camisero', sleeve: 'Larga',
    designId: 'des-1', embroideryNote: 'Pechera en azul rey', unitPrice: '1250',
  }, ['fab-1'], ['des-1'])
  assert.equal('field' in valid, false)
  if (!('field' in valid)) {
    assert.equal(valid.unitPriceCents, 125000)
    assert.equal(valid.designId, 'des-1')
  }
  const missingCode = parseNewFinishedGarment({
    code: ' ', garment: 'Guayabera tradicional', size: '40',
    fabricId: 'fab-1', collar: 'Camisero', sleeve: 'Larga',
    designId: '', embroideryNote: '', unitPrice: '900',
  }, ['fab-1'], [])
  assert.equal('field' in missingCode && missingCode.field, 'code')
})

test('la validación de venta impide vender sin existencia o sin precio', () => {
  const ok = parseFinishedMovement('Venta', { quantity: '2', unitPrice: '950.00', customerId: 'c1' }, 3)
  assert.equal('field' in ok, false)
  if (!('field' in ok)) {
    assert.equal(ok.quantity, 2)
    assert.equal(ok.unitPriceCents, 95000)
    assert.equal(ok.customerId, 'c1')
  }

  const noStock = parseFinishedMovement('Venta', { quantity: '4', unitPrice: '950' }, 3)
  assert.equal('field' in noStock && noStock.field, 'quantity')

  const soldOut = parseFinishedMovement('Venta', { quantity: '1', unitPrice: '950' }, 0)
  assert.equal('field' in soldOut && soldOut.field, 'quantity')

  const noPrice = parseFinishedMovement('Venta', { quantity: '1', unitPrice: '' }, 2)
  assert.equal('field' in noPrice && noPrice.field, 'unitPrice')
})

test('los ajustes exigen nota y no permiten existencia negativa', () => {
  const missingNote = parseFinishedMovement('Ajuste', { quantity: '-1', note: '   ' }, 2)
  assert.equal('field' in missingNote && missingNote.field, 'note')

  const negativeResult = parseFinishedMovement('Ajuste', { quantity: '-3', note: 'Conteo físico' }, 2)
  assert.equal('field' in negativeResult && negativeResult.field, 'quantity')

  const validAdjustment = parseFinishedMovement('Ajuste', { quantity: '-1', note: 'Prenda de muestra' }, 2)
  assert.equal('field' in validAdjustment, false)

  const production = parseFinishedMovement('Producción terminada', { quantity: '3' }, 0)
  assert.equal('field' in production, false)

  const returned = parseFinishedMovement('Devolución', { quantity: '1', note: 'Cambio de talla' }, 1)
  assert.equal('field' in returned, false)
})
