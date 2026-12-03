import type { SupabaseClient } from '@supabase/supabase-js'
import type { AuthCallbackResult } from '../front/src/domain/account'
import { loadSupabaseClient } from './supabaseClient'

export const roleLabels = {
  admin: 'Administración',
  counter: 'Mostrador',
  production: 'Producción',
} as const

export type WorkshopRole = keyof typeof roleLabels
export type Membership = { id: string; name: string; role: WorkshopRole }

export async function signInWithEmail(client: SupabaseClient, email: string, password: string) {
  const { error } = await client.auth.signInWithPassword({ email, password })
  return { errorCode: error?.code, failed: Boolean(error) }
}

export async function signInWithGoogle(client: SupabaseClient) {
  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin },
  })
  return { ok: !error, errorCode: error?.code }
}

export async function signUpWithEmail(
  client: SupabaseClient,
  { fullName, email, password, redirectTo }: {
    fullName: string
    email: string
    password: string
    redirectTo: string
  },
) {
  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName.trim() },
      emailRedirectTo: redirectTo,
    },
  })
  return {
    hasSession: Boolean(data.session),
    errorCode: error?.code,
    /** Estado HTTP del error: 500 o más indica un fallo del servidor, como el envío del correo por SMTP. */
    errorStatus: error?.status,
    failed: Boolean(error),
  }
}

export async function verifyEmailOtp(
  client: SupabaseClient,
  email: string,
  token: string,
  type: 'signup' | 'recovery',
) {
  const { error } = await client.auth.verifyOtp({ email, token, type })
  return { ok: !error, errorCode: error?.code }
}

export async function resendSignupCode(
  client: SupabaseClient,
  email: string,
  redirectTo: string,
) {
  const { error } = await client.auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: redirectTo },
  })
  return { ok: !error, errorCode: error?.code }
}

export async function requestPasswordReset(
  client: SupabaseClient,
  email: string,
  redirectTo: string,
) {
  const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo })
  return { ok: !error, errorCode: error?.code }
}

export async function completePasswordRecovery(client: SupabaseClient, nextPassword: string) {
  const { error } = await client.auth.updateUser({ password: nextPassword })
  return { ok: !error, errorCode: error?.code }
}

export async function signOutLocal(client: SupabaseClient) {
  const { error } = await client.auth.signOut({ scope: 'local' })
  if (error) throw error
}

export function subscribeAuthState(
  client: SupabaseClient,
  onUserChange: (userId: string | null) => void,
  onRecovery?: () => void,
) {
  const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') onRecovery?.()
    onUserChange(session?.user.id ?? null)
  })
  return () => subscription.unsubscribe()
}

/**
 * Se ejecuta antes de montar HashRouter para absorber retornos de correo de Supabase
 * (#access_token=...&type=signup|recovery o ?code=...) y limpiar la URL hacia #/.
 */
export async function completeAuthCallbackFromUrl(): Promise<AuthCallbackResult> {
  if (typeof window === 'undefined') return { kind: 'none' }

  const query = new URLSearchParams(window.location.search)
  const rawHash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash
  const isRouteHash = rawHash === '' || rawHash.startsWith('/')
  const hashParams = isRouteHash ? new URLSearchParams() : new URLSearchParams(rawHash)

  const code = query.get('code')
  const accessToken = hashParams.get('access_token')
  const refreshToken = hashParams.get('refresh_token')
  const urlType = hashParams.get('type') ?? query.get('type')
  const errorCode = hashParams.get('error_code') ?? hashParams.get('error')
    ?? query.get('error_code') ?? query.get('error')
  const hasCallback = Boolean(
    code || accessToken || errorCode || (!isRouteHash && (urlType === 'signup' || urlType === 'recovery')),
  )

  if (!hasCallback) return { kind: 'none' }

  const cleanUrl = `${window.location.pathname || '/'}#/`
  if (errorCode) {
    window.history.replaceState(null, '', cleanUrl)
    const message = errorCode === 'otp_expired'
      ? 'El enlace venció o ya se utilizó. Solicita un nuevo código.'
      : errorCode === 'access_denied'
        ? 'Se canceló el acceso o el enlace ya no está disponible. Intenta de nuevo.'
        : 'No pudimos completar el acceso. Intenta de nuevo en un momento.'
    return { kind: 'error', errorMessage: message }
  }

  try {
    const client = await loadSupabaseClient()
    let resolvedType = urlType

    if (code) {
      const { data, error } = await client.auth.exchangeCodeForSession(code)
      window.history.replaceState(null, '', cleanUrl)
      if (error) {
        return {
          kind: 'error',
          errorMessage: 'El enlace venció o ya se utilizó. Solicita un nuevo código.',
        }
      }
      const pkceData = data as { redirectType?: string | null } | null
      if (pkceData?.redirectType) resolvedType = pkceData.redirectType
    } else if (accessToken && refreshToken) {
      const { error } = await client.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      })
      if (!error) await client.auth.getSession()
      window.history.replaceState(null, '', cleanUrl)
      if (error) {
        return {
          kind: 'error',
          errorMessage: 'El enlace venció o ya no es válido. Solicita un nuevo código.',
        }
      }
    } else {
      await client.auth.getSession()
      window.history.replaceState(null, '', cleanUrl)
    }

    return { kind: resolvedType === 'recovery' ? 'recovery' : 'signup' }
  } catch {
    window.history.replaceState(null, '', cleanUrl)
    return {
      kind: 'error',
      errorMessage: 'No pudimos verificar el enlace en este momento. Intenta de nuevo.',
    }
  }
}

export async function loadUserMemberships(
  client: SupabaseClient, userId: string, signal: AbortSignal,
): Promise<Membership[]> {
  const { data, error } = await client.from('workshop_members')
    .select('role, workshop:workshops!inner(id,name)').eq('user_id', userId).abortSignal(signal)
  if (error || !data) throw error ?? new Error('No se pudieron cargar las membresías.')
  const rows = data as unknown as { role: string; workshop: { id: string; name: string } }[]
  return rows.flatMap(({ role, workshop }) =>
    Object.hasOwn(roleLabels, role) && workshop ? [{ ...workshop, role: role as WorkshopRole }] : [])
}

export async function loadCurrentUserEmail(client: SupabaseClient): Promise<string> {
  const { data } = await client.auth.getUser()
  return data.user?.email ?? 'Sin correo'
}

export type PasswordUpdateOutcome =
  | { ok: true; othersClosed: boolean }
  | { ok: false; step: 'session' | 'verify' | 'update'; code?: string }

export async function updateCurrentUserPassword(
  client: SupabaseClient, current: string, next: string,
): Promise<PasswordUpdateOutcome> {
  const { data } = await client.auth.getUser()
  const address = data.user?.email
  if (!address) return { ok: false, step: 'session' }
  const verify = await client.auth.signInWithPassword({ email: address, password: current })
  if (verify.error) return { ok: false, step: 'verify', code: verify.error.code }
  const update = await client.auth.updateUser({ password: next })
  if (update.error) return { ok: false, step: 'update', code: update.error.code }
  // Las sesiones abiertas en otros equipos dejan de funcionar; esta sigue activa.
  const others = await client.auth.signOut({ scope: 'others' })
  return { ok: true, othersClosed: !others.error }
}
