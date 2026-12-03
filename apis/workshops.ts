import type { SupabaseClient } from '@supabase/supabase-js'

export type InviteRole = 'counter' | 'production'

export type WorkshopInvite = {
  id: string
  workshopId: string
  code: string
  role: InviteRole
  createdAt: string
  expiresAt: string
  usedAt: string | null
  revokedAt: string | null
}

type InviteRow = {
  id: string
  workshop_id: string
  code: string
  role: string
  created_at: string
  expires_at: string
  used_at: string | null
  revoked_at: string | null
}

export async function createWorkshop(client: SupabaseClient, name: string): Promise<string> {
  const { data, error } = await client.rpc('create_workshop', { p_name: name.trim() })
  if (error || typeof data !== 'string') throw error ?? new Error('No se pudo registrar el taller.')
  return data
}

export async function acceptWorkshopInvite(client: SupabaseClient, code: string): Promise<string> {
  const cleanCode = code.toUpperCase().replace(/[\s-]+/g, '')
  const { data, error } = await client.rpc('accept_workshop_invite', { p_code: cleanCode })
  if (error || typeof data !== 'string') throw error ?? new Error('No se pudo aceptar la invitación.')
  return data
}

export async function loadWorkshopInvites(
  client: SupabaseClient,
  workshop: string,
  signal?: AbortSignal,
): Promise<WorkshopInvite[]> {
  let query = client
    .from('workshop_invites')
    .select('id,workshop_id,code,role,created_at,expires_at,used_at,revoked_at')
    .eq('workshop_id', workshop)
    .order('created_at', { ascending: false })
  if (signal) query = query.abortSignal(signal)
  const { data, error } = await query
  if (error) throw error
  const rows = (data ?? []) as unknown as InviteRow[]
  return rows.flatMap((row) =>
    row.role === 'counter' || row.role === 'production'
      ? [{
        id: row.id,
        workshopId: row.workshop_id,
        code: row.code,
        role: row.role,
        createdAt: row.created_at,
        expiresAt: row.expires_at,
        usedAt: row.used_at,
        revokedAt: row.revoked_at,
      }]
      : [],
  )
}

export async function createWorkshopInvite(
  client: SupabaseClient,
  workshop: string,
  role: InviteRole,
  days = 7,
): Promise<string> {
  const { data, error } = await client.rpc('create_workshop_invite', {
    p_workshop: workshop,
    p_role: role,
    p_days: days,
  })
  if (error || typeof data !== 'string') throw error ?? new Error('No se pudo generar la invitación.')
  return data
}

export async function revokeWorkshopInvite(
  client: SupabaseClient,
  workshop: string,
  inviteId: string,
): Promise<void> {
  const { error } = await client.rpc('revoke_workshop_invite', {
    p_workshop: workshop,
    p_invite: inviteId,
  })
  if (error) throw error
}
