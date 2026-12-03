// Reglas puras de cuenta, acceso, OTP e invitaciones. Supabase Auth y PostgreSQL vuelven a validar del lado del servidor.

export type PasswordFields = { current: string; next: string; confirm: string }
export type PasswordIssue = { field: keyof PasswordFields; message: string }

/** bcrypt, que usa Supabase Auth, solo considera los primeros 72 bytes. */
export const passwordLimits = { min: 8, max: 72 } as const

export type PasswordChecks = {
  minLength: boolean
  maxLength: boolean
  hasLetter: boolean
  hasNumber: boolean
  noEdgeSpaces: boolean
  valid: boolean
}

export function checkPasswordRules(password: string): PasswordChecks {
  const minLength = password.length >= passwordLimits.min
  const maxLength = new TextEncoder().encode(password).length <= passwordLimits.max
  const hasLetter = /\p{L}/u.test(password)
  const hasNumber = /\p{N}/u.test(password)
  const noEdgeSpaces = password.length > 0 && password.trim() === password
  return {
    minLength,
    maxLength,
    hasLetter,
    hasNumber,
    noEdgeSpaces,
    valid: minLength && maxLength && hasLetter && hasNumber && noEdgeSpaces,
  }
}

export function validateNewPassword(
  next: string,
  confirm: string,
): { field: 'next' | 'confirm'; message: string } | undefined {
  const checks = checkPasswordRules(next)
  if (!checks.minLength) {
    return { field: 'next', message: `La contraseña debe tener al menos ${passwordLimits.min} caracteres.` }
  }
  if (!checks.maxLength) {
    return { field: 'next', message: `La contraseña debe tener como máximo ${passwordLimits.max} caracteres.` }
  }
  if (!checks.hasLetter || !checks.hasNumber) {
    return { field: 'next', message: 'La contraseña debe combinar letras y números.' }
  }
  if (!checks.noEdgeSpaces) {
    return { field: 'next', message: 'La contraseña no debe empezar ni terminar con espacios.' }
  }
  if (confirm !== next) {
    return { field: 'confirm', message: 'La confirmación no coincide con la contraseña.' }
  }
  return undefined
}

export function validatePasswordChange({ current, next, confirm }: PasswordFields): PasswordIssue | undefined {
  if (!current) return { field: 'current', message: 'Escribe tu contraseña actual.' }
  if (next.length < passwordLimits.min) {
    return { field: 'next', message: `La contraseña nueva debe tener al menos ${passwordLimits.min} caracteres.` }
  }
  if (new TextEncoder().encode(next).length > passwordLimits.max) {
    return { field: 'next', message: `La contraseña nueva debe tener como máximo ${passwordLimits.max} caracteres.` }
  }
  if (!/\p{L}/u.test(next) || !/\p{N}/u.test(next)) {
    return { field: 'next', message: 'La contraseña nueva debe combinar letras y números.' }
  }
  if (next.trim() !== next) return { field: 'next', message: 'La contraseña nueva no debe empezar ni terminar con espacios.' }
  if (next === current) return { field: 'next', message: 'La contraseña nueva debe ser distinta de la actual.' }
  if (confirm !== next) return { field: 'confirm', message: 'La confirmación no coincide con la contraseña nueva.' }
  return undefined
}

/** Traduce los códigos de error de Supabase Auth a mensajes para el taller. */
export function passwordErrorMessage(code: string | undefined, step: 'verify' | 'update'): PasswordIssue {
  if (step === 'verify') {
    return code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit'
      ? { field: 'current', message: 'Hubo demasiados intentos. Espera unos minutos y vuelve a intentarlo.' }
      : { field: 'current', message: 'La contraseña actual no es correcta.' }
  }
  if (code === 'same_password') return { field: 'next', message: 'La contraseña nueva debe ser distinta de la actual.' }
  if (code === 'weak_password') {
    return { field: 'next', message: 'Supabase rechazó la contraseña por débil o filtrada. Elige otra más larga y difícil de adivinar.' }
  }
  if (code === 'reauthentication_needed') {
    return { field: 'current', message: 'Por seguridad, cierra sesión, vuelve a entrar y cambia la contraseña de nuevo.' }
  }
  return { field: 'next', message: 'No pudimos cambiar la contraseña. Revisa la conexión e intenta de nuevo.' }
}

/** Limpia una entrada OTP dejando solo hasta 6 dígitos numéricos. */
export const OTP_LENGTH = 6

export function cleanOtpCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, OTP_LENGTH)
}

export function isCompleteOtpCode(code: string): boolean {
  return /^[0-9]{6}$/.test(code)
}

/** Código legible de invitación: 8 caracteres sin 0/O ni 1/I. */
export const INVITE_CODE_LENGTH = 8
export const INVITE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const INVITE_CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/

export function cleanInviteCode(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]+/g, '').slice(0, INVITE_CODE_LENGTH)
}

export function isValidInviteCode(raw: string): boolean {
  return INVITE_CODE_RE.test(cleanInviteCode(raw))
}

export function formatInviteCode(raw: string): string {
  const clean = cleanInviteCode(raw)
  return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean
}

export type InviteStatus = 'Vigente' | 'Usada' | 'Vencida' | 'Revocada'

export function inviteStatus(
  invite: { usedAt: string | null; revokedAt: string | null; expiresAt: string },
  now = new Date(),
): InviteStatus {
  if (invite.usedAt) return 'Usada'
  if (invite.revokedAt) return 'Revocada'
  const expiresMs = Date.parse(invite.expiresAt)
  if (!Number.isFinite(expiresMs) || expiresMs <= now.getTime()) return 'Vencida'
  return 'Vigente'
}

/** Enlace wa.me sin número de destinatario, solo con el mensaje de invitación. */
export function inviteWhatsAppUrl(
  workshopName: string,
  roleLabel: string,
  code: string,
  appUrl: string,
): string {
  const formatted = formatInviteCode(code)
  const text = `Te invito a unirte al taller ${workshopName} en Xokbil Studio con rol ${roleLabel}. Crea tu cuenta en ${appUrl} y usa el código: ${formatted}`
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

export function validateWorkshopName(raw: string): string | undefined {
  const clean = raw.trim()
  if (clean.length < 2) return 'Escribe un nombre de taller de al menos 2 caracteres.'
  if (clean.length > 100) return 'El nombre del taller admite hasta 100 caracteres.'
  return undefined
}

export function isValidEmail(raw: string): boolean {
  const clean = raw.trim()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) && clean.length <= 254
}

export const NEUTRAL_RECOVERY_MESSAGE = 'Si el correo está registrado, te enviamos un código.'

export function signInErrorInfo(code?: string): { message: string; unconfirmed: boolean } {
  if (code === 'invalid_credentials') {
    return { message: 'El correo o la contraseña son incorrectos.', unconfirmed: false }
  }
  if (code === 'email_not_confirmed') {
    return {
      message: 'Tu correo todavía no está verificado. Confírmalo con el código o reenvía uno nuevo.',
      unconfirmed: true,
    }
  }
  if (code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit') {
    return { message: 'Hubo demasiados intentos. Espera unos minutos antes de volver a intentarlo.', unconfirmed: false }
  }
  return { message: 'No pudimos iniciar sesión. Intenta de nuevo en un momento.', unconfirmed: false }
}

export function otpErrorMessage(code?: string): string {
  if (code === 'otp_expired') {
    return 'El código venció. Pulsa «Reenviar código» para recibir uno nuevo.'
  }
  if (code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit') {
    return 'Hubo demasiados intentos. Espera unos minutos antes de volver a intentarlo.'
  }
  return 'El código es incorrecto o ya venció. Revísalo o pide uno nuevo.'
}

export type AuthCallbackKind = 'none' | 'signup' | 'recovery' | 'error'

export type AuthCallbackResult = {
  kind: AuthCallbackKind
  errorMessage?: string
}

export type ParsedAuthUrl = {
  hasCallback: boolean
  code: string | null
  accessToken: string | null
  refreshToken: string | null
  type: string | null
  errorCode: string | null
}

/** Detecta retornos de Supabase Auth (?code=... o #access_token=... / #error=...) sin confundirlos con rutas #/... */
export function parseAuthCallbackUrl(search: string, hash: string): ParsedAuthUrl {
  const query = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  const rawHash = hash.startsWith('#') ? hash.slice(1) : hash
  const isRouteHash = rawHash === '' || rawHash.startsWith('/')
  const hashParams = isRouteHash ? new URLSearchParams() : new URLSearchParams(rawHash)

  const code = query.get('code')
  const accessToken = hashParams.get('access_token')
  const refreshToken = hashParams.get('refresh_token')
  const type = hashParams.get('type') ?? query.get('type')
  const errorCode = hashParams.get('error_code') ?? hashParams.get('error') ?? query.get('error_code') ?? query.get('error')
  const hasCallback = Boolean(code || accessToken || errorCode || (!isRouteHash && (type === 'signup' || type === 'recovery')))

  return { hasCallback, code, accessToken, refreshToken, type, errorCode }
}
