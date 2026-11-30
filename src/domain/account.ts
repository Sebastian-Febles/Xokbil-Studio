// Reglas para cambiar la contraseña de la cuenta. Supabase Auth vuelve a validar la contraseña nueva.

export type PasswordFields = { current: string; next: string; confirm: string }
export type PasswordIssue = { field: keyof PasswordFields; message: string }

/** bcrypt, que usa Supabase Auth, solo considera los primeros 72 bytes. */
export const passwordLimits = { min: 8, max: 72 } as const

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
