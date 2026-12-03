import assert from 'node:assert/strict'
import test from 'node:test'
import { hasSameStock, matchesInventoryStock, parseAdjustment, parseInventoryFields, putInventoryItem, type InventoryItem } from '../src/domain/inventory.ts'

test('el alta de inventario valida clave, nombre y existencia según la categoría', () => {
  assert.deepEqual(parseInventoryFields('fabrics', { code: ' lino-01 ', name: ' Lino ', stock: '12,5' }),
    { code: 'lino-01', name: 'Lino', stock: 12.5 })
  assert.deepEqual(parseInventoryFields('threads', { code: '1042', name: 'Azul', stock: '0' }), { code: '1042', name: 'Azul', stock: 0 })
  assert.deepEqual(parseInventoryFields('embroideries', { code: 'greca', name: 'Greca', stock: '' }), { code: 'greca', name: 'Greca' })
  assert.equal(parseInventoryFields('fabrics', { code: '', name: 'Lino', stock: '1' }).field, 'code')
  assert.equal(parseInventoryFields('fabrics', { code: 'x'.repeat(41), name: 'Lino', stock: '1' }).field, 'code')
  assert.equal(parseInventoryFields('fabrics', { code: 'lino', name: '  ', stock: '1' }).field, 'name')
  for (const stock of ['-1', '1.2345', 'abc', '', '1000000000']) {
    assert.equal(parseInventoryFields('fabrics', { code: 'lino', name: 'Lino', stock }).field, 'stock', stock)
  }
  for (const stock of ['1.5', '-2', '1000000']) {
    assert.equal(parseInventoryFields('threads', { code: 'h', name: 'Hilo', stock }).field, 'stock', stock)
  }
})

test('la corrección no recibe clave porque no se puede cambiar', () => {
  assert.deepEqual(parseInventoryFields('threads', { name: 'Azul', stock: '3' }), { code: '', name: 'Azul', stock: 3 })
})

test('el filtro distingue existencias positivas, cero y materiales sin conteo', () => {
  const fabric: InventoryItem = { id: 'f', code: 'f', name: 'Lino', meters: 0.25 }
  const thread: InventoryItem = { id: 'h', code: 'h', name: 'Azul', spools: 0 }
  const embroidery: InventoryItem = { id: 'e', code: 'e', name: 'Greca' }
  assert.equal(matchesInventoryStock('fabrics', fabric, 'available'), true)
  assert.equal(matchesInventoryStock('fabrics', fabric, 'empty'), false)
  assert.equal(matchesInventoryStock('threads', thread, 'available'), false)
  assert.equal(matchesInventoryStock('threads', thread, 'empty'), true)
  assert.equal(matchesInventoryStock('embroideries', embroidery, 'empty'), false)
  assert.equal(matchesInventoryStock('embroideries', embroidery, 'all'), true)
})

test('guardar un registro lo reemplaza y conserva el orden alfabético', () => {
  const items: InventoryItem[] = [
    { id: 'a', code: 'a', name: 'Algodón', meters: 1 },
    { id: 'l', code: 'l', name: 'Lino', meters: 2 },
  ]
  assert.deepEqual(putInventoryItem(items, { id: 'b', code: 'b', name: 'Batista', meters: 0 }).map(({ id }) => id), ['a', 'b', 'l'])
  const renamed = putInventoryItem(items, { id: 'a', code: 'a', name: 'Manta', meters: 1 })
  assert.deepEqual(renamed.map(({ name }) => name), ['Lino', 'Manta'])
  assert.equal(items[0].name, 'Algodón')
})

test('una respuesta perdida se reconoce si el registro ya tiene los valores enviados', () => {
  const fabric: InventoryItem = { id: 'f', code: 'f', name: 'Lino', meters: 2.5 }
  assert.equal(hasSameStock('fabrics', fabric, { name: 'Lino', stock: 2.5 }), true)
  assert.equal(hasSameStock('fabrics', fabric, { name: 'Lino', stock: 3 }), false)
  assert.equal(hasSameStock('embroideries', { id: 'e', code: 'e', name: 'Colibrí' }, { name: 'Colibrí' }), true)
})

test('la corrección de existencia exige motivo y "Otro" pide detalle', () => {
  assert.deepEqual(parseAdjustment({ reason: '', note: '' }, false), {}, 'cambiar solo el nombre no pide motivo')
  assert.equal((parseAdjustment({ reason: '', note: '' }, true) as { field: string }).field, 'reason')
  assert.equal((parseAdjustment({ reason: 'Inventado', note: '' }, true) as { field: string }).field, 'reason')
  assert.deepEqual(parseAdjustment({ reason: 'Conteo físico', note: '  ' }, true), { reason: 'Conteo físico', note: undefined })
  assert.equal((parseAdjustment({ reason: 'Otro', note: ' ' }, true) as { field: string }).field, 'note')
  assert.deepEqual(parseAdjustment({ reason: 'Otro', note: ' Préstamo a otro taller ' }, true),
    { reason: 'Otro', note: 'Préstamo a otro taller' })
  assert.equal((parseAdjustment({ reason: 'Merma o daño', note: 'x'.repeat(201) }, true) as { field: string }).field, 'note')
})
