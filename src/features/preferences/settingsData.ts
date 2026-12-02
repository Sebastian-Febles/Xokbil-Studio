import type { SupabaseClient } from '@supabase/supabase-js'
import type { WorkshopRole } from '../../auth/WorkshopAccess'

export type WorkshopSettings = {
  address: string
  phone: string
  email: string
  rfc: string
  ticketFooter: string
  defaultQuoteDays: number
  lowStockFabricM: number
  lowStockThreadSpools: number
  lowStockGarments: number
}

export const DEFAULT_WORKSHOP_SETTINGS: WorkshopSettings = {
  address: '',
  phone: '',
  email: '',
  rfc: '',
  ticketFooter: 'Gracias por su compra.',
  defaultQuoteDays: 15,
  lowStockFabricM: 5,
  lowStockThreadSpools: 2,
  lowStockGarments: 2,
}

type SettingsRow = {
  address: string | null
  phone: string | null
  email: string | null
  rfc: string | null
  ticket_footer: string | null
  default_quote_days: number
  low_stock_fabric_m: number | string
  low_stock_thread_spools: number
  low_stock_garments: number
}

export async function loadWorkshopSettings(
  client: SupabaseClient, workshop: string, signal?: AbortSignal,
): Promise<WorkshopSettings> {
  try {
    let query = client.from('workshop_settings')
      .select('address,phone,email,rfc,ticket_footer,default_quote_days,low_stock_fabric_m,low_stock_thread_spools,low_stock_garments')
      .eq('workshop_id', workshop)
    if (signal) query = query.abortSignal(signal)
    const { data, error } = await query.maybeSingle()
    if (error || !data) return DEFAULT_WORKSHOP_SETTINGS
    const row = data as unknown as SettingsRow
    return {
      address: row.address ?? '',
      phone: row.phone ?? '',
      email: row.email ?? '',
      rfc: row.rfc ?? '',
      ticketFooter: row.ticket_footer ?? DEFAULT_WORKSHOP_SETTINGS.ticketFooter,
      defaultQuoteDays: Number(row.default_quote_days ?? DEFAULT_WORKSHOP_SETTINGS.defaultQuoteDays),
      lowStockFabricM: Number(row.low_stock_fabric_m ?? DEFAULT_WORKSHOP_SETTINGS.lowStockFabricM),
      lowStockThreadSpools: Number(row.low_stock_thread_spools ?? DEFAULT_WORKSHOP_SETTINGS.lowStockThreadSpools),
      lowStockGarments: Number(row.low_stock_garments ?? DEFAULT_WORKSHOP_SETTINGS.lowStockGarments),
    }
  } catch {
    return DEFAULT_WORKSHOP_SETTINGS
  }
}

export async function saveWorkshopSettings(
  client: SupabaseClient, workshop: string, requestId: string, settings: WorkshopSettings,
) {
  const cleanPhone = settings.phone.replace(/\D/g, '')
  const cleanRfc = settings.rfc.trim().toUpperCase()
  const { error } = await client.rpc('set_workshop_settings', {
    p_workshop: workshop,
    p_request: requestId,
    p_address: settings.address.trim() || null,
    p_phone: cleanPhone || null,
    p_email: settings.email.trim() || null,
    p_rfc: cleanRfc || null,
    p_ticket_footer: settings.ticketFooter.trim() || null,
    p_default_quote_days: settings.defaultQuoteDays,
    p_low_stock_fabric_m: settings.lowStockFabricM,
    p_low_stock_thread_spools: settings.lowStockThreadSpools,
    p_low_stock_garments: settings.lowStockGarments,
  })
  if (error) throw error
}

export type TeamMember = {
  userId: string
  email: string
  role: WorkshopRole | string
  joinedAt: string | null
}

export async function loadWorkshopTeam(client: SupabaseClient, workshop: string): Promise<TeamMember[]> {
  const { data, error } = await client.rpc('workshop_team', { p_workshop: workshop })
  if (error) throw error
  const rows = (data ?? []) as { user_id: string; email: string; role: string; joined_at: string | null }[]
  return rows.map((row) => ({
    userId: row.user_id,
    email: row.email,
    role: row.role,
    joinedAt: row.joined_at,
  }))
}
