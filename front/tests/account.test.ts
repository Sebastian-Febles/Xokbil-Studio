import assert from 'node:assert/strict'
import test from 'node:test'
import {
  checkPasswordRules,
  cleanInviteCode,
  cleanOtpCode,
  formatInviteCode,
  inviteStatus,
  inviteWhatsAppUrl,
  isCompleteOtpCode,
  isValidEmail,
  isValidInviteCode,
  NEUTRAL_RECOVERY_MESSAGE,
  otpErrorMessage,
  parseAuthCallbackUrl,
  passwordErrorMessage,
  signInErrorInfo,
  validateNewPassword,
  validatePasswordChange,
  validateWorkshopName,
} from '../src/domain/account.ts'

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

test('checkPasswordRules y validateNewPassword validan alta y recuperación de contraseña', () => {
  const weak = checkPasswordRules('hola')
  assert.equal(weak.minLength, false)
  assert.equal(weak.hasLetter, true)
  assert.equal(weak.hasNumber, false)
  assert.equal(weak.valid, false)

  const ok = checkPasswordRules('Xokbil2026')
  assert.equal(ok.valid, true)
  assert.equal(validateNewPassword('Xokbil2026', 'Xokbil2026'), undefined)
  assert.equal(validateNewPassword('Xokbil2026', 'otra2026')?.field, 'confirm')
  assert.equal(validateNewPassword('sololetras', 'sololetras')?.field, 'next')
  assert.equal(validateNewPassword('12345678', '12345678')?.field, 'next')
})

test('cleanOtpCode deja solo 6 dígitos numéricos y valida completitud', () => {
  assert.equal(cleanOtpCode(' 12-34 56 '), '123456')
  assert.equal(cleanOtpCode('ab98cd76ef54321'), '987654')
  assert.equal(cleanOtpCode('123'), '123')
  assert.equal(isCompleteOtpCode(cleanOtpCode('123456')), true)
  assert.equal(isCompleteOtpCode(cleanOtpCode('12345')), false)
  assert.equal(isCompleteOtpCode('12a456'), false)
})

test('código de invitación limpia espacios/guiones, formatea y rechaza 0/O y 1/I', () => {
  assert.equal(cleanInviteCode(' abcd-ef23 '), 'ABCDEF23')
  assert.equal(formatInviteCode('abcdef23'), 'ABCD-EF23')
  assert.equal(isValidInviteCode('ABCD-EF23'), true)
  assert.equal(isValidInviteCode('k7m9p2q4'), true)
  assert.equal(isValidInviteCode('ABCD0EF2'), false, 'rechaza 0')
  assert.equal(isValidInviteCode('ABCDOEF2'), false, 'rechaza O')
  assert.equal(isValidInviteCode('ABCD1EF2'), false, 'rechaza 1')
  assert.equal(isValidInviteCode('ABCDIEF2'), false, 'rechaza I')
  assert.equal(isValidInviteCode('ABC234'), false, 'rechaza menos de 8')
})

test('estado de invitación y enlace de WhatsApp sin número', () => {
  const now = new Date('2026-12-03T12:00:00Z')
  assert.equal(inviteStatus({ usedAt: null, revokedAt: null, expiresAt: '2026-12-10T12:00:00Z' }, now), 'Vigente')
  assert.equal(inviteStatus({ usedAt: '2026-12-03T10:00:00Z', revokedAt: null, expiresAt: '2026-12-10T12:00:00Z' }, now), 'Usada')
  assert.equal(inviteStatus({ usedAt: null, revokedAt: '2026-12-03T10:00:00Z', expiresAt: '2026-12-10T12:00:00Z' }, now), 'Revocada')
  assert.equal(inviteStatus({ usedAt: null, revokedAt: null, expiresAt: '2026-12-02T12:00:00Z' }, now), 'Vencida')

  const wa = inviteWhatsAppUrl('Xokbil Studio', 'Mostrador', 'K7M9P2Q4', 'https://xokbil-studio.netlify.app')
  assert.ok(wa.startsWith('https://wa.me/?text='), 'no incluye número de destinatario')
  assert.match(decodeURIComponent(wa), /K7M9-P2Q4/)
  assert.match(decodeURIComponent(wa), /Mostrador/)
})

test('parseAuthCallbackUrl distingue retornos de Supabase de rutas normales de HashRouter', () => {
  assert.equal(parseAuthCallbackUrl('', '').hasCallback, false)
  assert.equal(parseAuthCallbackUrl('', '#/pedidos').hasCallback, false)
  assert.equal(parseAuthCallbackUrl('', '#/inventario?tab=telas').hasCallback, false)

  const signupHash = parseAuthCallbackUrl('', '#access_token=tok1&refresh_token=ref1&type=signup')
  assert.equal(signupHash.hasCallback, true)
  assert.equal(signupHash.accessToken, 'tok1')
  assert.equal(signupHash.refreshToken, 'ref1')
  assert.equal(signupHash.type, 'signup')

  const recoveryHash = parseAuthCallbackUrl('', '#access_token=tok2&refresh_token=ref2&type=recovery')
  assert.equal(recoveryHash.hasCallback, true)
  assert.equal(recoveryHash.type, 'recovery')

  const pkce = parseAuthCallbackUrl('?code=abc-123', '#/')
  assert.equal(pkce.hasCallback, true)
  assert.equal(pkce.code, 'abc-123')

  const expired = parseAuthCallbackUrl('', '#error=access_denied&error_code=otp_expired')
  assert.equal(expired.hasCallback, true)
  assert.equal(expired.errorCode, 'otp_expired')
})

test('mensajes de acceso, correo y nombre de taller respetan reglas del producto', () => {
  assert.equal(signInErrorInfo('invalid_credentials').unconfirmed, false)
  assert.equal(signInErrorInfo('email_not_confirmed').unconfirmed, true)
  assert.match(signInErrorInfo('over_request_rate_limit').message, /demasiados intentos/)
  assert.match(otpErrorMessage('otp_expired'), /venció/)
  assert.equal(NEUTRAL_RECOVERY_MESSAGE, 'Si el correo está registrado, te enviamos un código.')
  assert.equal(isValidEmail('taller@tekit.mx'), true)
  assert.equal(isValidEmail('no-es-correo'), false)
  assert.equal(validateWorkshopName('A')?.includes('2'), true)
  assert.equal(validateWorkshopName('Guayaberas Tekit'), undefined)
})
