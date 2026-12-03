import type { SupabaseClient } from '@supabase/supabase-js'
import type { Customer } from '../front/src/domain/orders'

export type CustomerRow = { id: string; name: string; phone: string | null; usual_size: string | null }
export const customerColumns = 'id,name,phone,usual_size'

export function toCustomer(row: CustomerRow): Customer {
  return { id: row.id, name: row.name, phone: row.phone ?? '', usualSize: row.usual_size ?? '' }
}

export async function loadCustomers(client: SupabaseClient, workshop: string, signal: AbortSignal) {
  const customers: Customer[] = []
  const pageSize = 500
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await client.from('customers').select(customerColumns)
      .eq('workshop_id', workshop).order('id').range(offset, offset + pageSize - 1).abortSignal(signal)
    if (error) throw error
    customers.push(...data.map(toCustomer))
    if (data.length < pageSize) return customers.sort((a, b) => a.name.localeCompare(b.name, 'es-MX'))
  }
}

/** Inserta un cliente con id estable; devuelve undefined si ya existe otro cliente con ese teléfono. */
export async function insertCustomer(
  client: SupabaseClient, workshop: string, id: string, fields: Omit<Customer, 'id'>,
): Promise<Customer | undefined> {
  const result = await client.from('customers').insert({
    workshop_id: workshop,
    id,
    name: fields.name,
    phone: fields.phone || null,
    usual_size: fields.usualSize || null,
  }).select(customerColumns).single()

  let row = result.data
  if (result.error?.code === '23505') {
    const existing = await client.from('customers').select(customerColumns)
      .eq('workshop_id', workshop).eq('id', id).maybeSingle()
    if (existing.error) throw existing.error
    row = existing.data
    if (!row) return undefined
  } else if (result.error) {
    throw result.error
  }
  if (!row) throw new Error('Supabase no devolvió el cliente guardado.')
  return toCustomer(row)
}

/** Registra un prospecto como cliente formal desde el configurador; indica si el teléfono ya existe. */
export async function insertProspectCustomer(
  client: SupabaseClient, workshop: string, id: string,
  prospect: { name: string; phone: string; usualSize: string },
): Promise<{ customer: Customer } | { duplicatePhone: true }> {
  const { data: saved, error } = await client.from('customers').insert({
    workshop_id: workshop,
    id,
    name: prospect.name,
    phone: prospect.phone,
    usual_size: prospect.usualSize || null,
  }).select(customerColumns).single()
  if (error?.code === '23505') return { duplicatePhone: true }
  if (error || !saved) throw error ?? new Error('No pudimos registrar el cliente.')
  return { customer: toCustomer(saved) }
}
