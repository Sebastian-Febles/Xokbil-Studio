import assert from 'node:assert/strict'
import test from 'node:test'
import { greetingFor } from '../src/domain/greeting.ts'

test('el saludo de Inicio cambia con la hora del día', () => {
  assert.equal(greetingFor(5), 'Buenos días')
  assert.equal(greetingFor(11), 'Buenos días')
  assert.equal(greetingFor(12), 'Buenas tardes')
  assert.equal(greetingFor(18), 'Buenas tardes')
  assert.equal(greetingFor(19), 'Buenas noches')
  assert.equal(greetingFor(0), 'Buenas noches')
  assert.equal(greetingFor(4), 'Buenas noches')
})
