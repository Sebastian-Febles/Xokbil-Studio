import type { SupabaseClient } from '@supabase/supabase-js'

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

export async function signOutLocal(client: SupabaseClient) {
  const { error } = await client.auth.signOut({ scope: 'local' })
  if (error) throw error
}

export function subscribeAuthState(client: SupabaseClient, onUserChange: (userId: string | null) => void) {
  const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
    onUserChange(session?.user.id ?? null)
  })
  return () => subscription.unsubscribe()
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
