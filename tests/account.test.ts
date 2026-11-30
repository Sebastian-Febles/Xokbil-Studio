import assert from 'node:assert/strict'
import test from 'node:test'
import { passwordErrorMessage, validatePasswordChange } from '../src/domain/account.ts'

const valid = { current: 'anterior1', next: 'Taller2026', confirm: 'Taller2026' }

test('una contraseña nueva con letras, números y confirmación correcta pasa', () => {
  assert.equal(validatePasswordChange(valid), undefined)
  assert.equal(validatePasswordChange({ ...valid, next: 'bordado ñandú 7', confirm: 'bordado ñandú 7' }), undefined)
})

test('se exige la contraseña actual', () => {
  assert.equal(validatePasswordChange({ ...valid, current: '' })?.field, 'current')
})

test('la contraseña nueva tiene largo, letras y números', () => {
  for (const next of ['corta1', 'sololetras', '1234567890', ' Taller2026', 'Taller2026 ']) {
    assert.equal(validatePasswordChange({ ...valid, next, confirm: next })?.field, 'next', next)
  }
  const long = `a1${'x'.repeat(70)}`
  assert.equal(validatePasswordChange({ ...valid, next: long, confirm: long }), undefined, '72 caracteres caben')
  const tooLong = `${long}x`
  assert.equal(validatePasswordChange({ ...valid, next: tooLong, confirm: tooLong })?.field, 'next')
  const accents = `a1${'ñ'.repeat(36)}`
  assert.equal(validatePasswordChange({ ...valid, next: accents, confirm: accents })?.field, 'next', 'se cuentan bytes, no letras')
})

test('la contraseña nueva es distinta y la confirmación coincide', () => {
  assert.equal(validatePasswordChange({ ...valid, current: 'Taller2026' })?.field, 'next')
  assert.equal(validatePasswordChange({ ...valid, confirm: 'Taller2027' })?.field, 'confirm')
})

test('los errores de Supabase se explican en el campo que corresponde', () => {
  assert.deepEqual(passwordErrorMessage('invalid_credentials', 'verify').field, 'current')
  assert.match(passwordErrorMessage('over_request_rate_limit', 'verify').message, /demasiados intentos/)
  assert.equal(passwordErrorMessage('same_password', 'update').field, 'next')
  assert.match(passwordErrorMessage('weak_password', 'update').message, /débil/)
  assert.equal(passwordErrorMessage('reauthentication_needed', 'update').field, 'current')
  assert.match(passwordErrorMessage(undefined, 'update').message, /conexión/)
})
