import type { SupabaseClient } from '@supabase/supabase-js'
import type { Customer } from '../../domain/orders'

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
