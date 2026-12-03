import type { SupabaseClient } from '@supabase/supabase-js'
import type { PaymentMethod } from '../sales/salesData'

export const expenseCategories = [
  'Renta', 'Luz y agua', 'Sueldos', 'Transporte', 'Mantenimiento', 'Insumos', 'Otro',
] as const
export type ExpenseCategory = typeof expenseCategories[number]

export type SupplierRecord = {
  id: string
  name: string
  phone: string
  email: string
  notes: string
  active: boolean
  createdAt: string
}

export type PurchaseLineInput = {
  kind: 'fabrics' | 'threads'
  itemId: string
  quantity: number
  unitCents: number
}

export type PurchaseLineRecord = {
  position: number
  kind: 'fabrics' | 'threads'
  itemId: string
  itemCode: string
  itemName: string
  quantity: number
  unitCostCents: number
  lineTotalCents: number
}

export type PurchaseRecord = {
  id: string
  folio: string
  supplierId: string
  supplierName: string
  note?: string
  totalCents: number
  createdAt: string
  lines: PurchaseLineRecord[]
}

export type ExpenseRecord = {
  id: string
  category: ExpenseCategory
  amountCents: number
  spentOn: string
  method: PaymentMethod
  note?: string
  createdAt: string
}

export async function loadSuppliers(
  client: SupabaseClient, workshop: string, signal: AbortSignal,
): Promise<SupplierRecord[]> {
  const { data, error } = await client.from('suppliers')
    .select('id,name,phone,email,notes,active,created_at')
    .eq('workshop_id', workshop)
    .order('name')
    .abortSignal(signal)
  if (error) throw error
  return (data as {
    id: string; name: string; phone: string | null; email: string | null
    notes: string | null; active: boolean; created_at: string
  }[]).map((row) => ({
    id: row.id,
    name: row.name,
    phone: row.phone ?? '',
    email: row.email ?? '',
    notes: row.notes ?? '',
    active: row.active,
    createdAt: row.created_at,
  }))
}

export async function saveWorkshopSupplier(
  client: SupabaseClient,
  input: {
    workshop: string
    requestId: string
    supplierId: string | null
    name: string
    phone: string
    email: string
    notes: string
    active: boolean
  },
): Promise<string> {
  const cleanPhone = input.phone.replace(/\D/g, '')
  const { data, error } = await client.rpc('save_workshop_supplier', {
    p_workshop: input.workshop,
    p_request: input.requestId,
    p_supplier: input.supplierId,
    p_name: input.name.trim(),
    p_phone: cleanPhone || null,
    p_email: input.email.trim() || null,
    p_notes: input.notes.trim() || null,
    p_active: input.active,
  })
  if (error) throw error
  if (typeof data !== 'string' || !data) throw new Error('Supabase no devolvió el identificador del proveedor.')
  return data
}

export async function loadPurchases(
  client: SupabaseClient, workshop: string, signal: AbortSignal,
): Promise<PurchaseRecord[]> {
  const { data, error } = await client.from('purchases')
    .select(
      'id,folio,supplier_id,note,total_cents,created_at,'
      + 'supplier:suppliers(name),'
      + 'lines:purchase_lines(position,kind,item_id,item_code,item_name,quantity,unit_cost_cents,line_total_cents)',
    )
    .eq('workshop_id', workshop)
    .order('created_at', { ascending: false })
    .abortSignal(signal)
  if (error) throw error
  return (data as unknown as {
    id: string; folio: string; supplier_id: string; note: string | null; total_cents: number; created_at: string
    supplier: { name: string } | null
    lines: {
      position: number; kind: 'fabrics' | 'threads'; item_id: string; item_code: string
      item_name: string; quantity: number | string; unit_cost_cents: number; line_total_cents: number
    }[]
  }[]).map((row) => ({
    id: row.id,
    folio: row.folio,
    supplierId: row.supplier_id,
    supplierName: row.supplier?.name ?? 'Proveedor',
    note: row.note ?? undefined,
    totalCents: Number(row.total_cents),
    createdAt: row.created_at,
    lines: (row.lines ?? []).slice().sort((a, b) => a.position - b.position).map((line) => ({
      position: line.position,
      kind: line.kind,
      itemId: line.item_id,
      itemCode: line.item_code,
      itemName: line.item_name,
      quantity: Number(line.quantity),
      unitCostCents: Number(line.unit_cost_cents),
      lineTotalCents: Number(line.line_total_cents),
    })),
  }))
}

export async function registerWorkshopPurchase(
  client: SupabaseClient,
  input: {
    workshop: string
    requestId: string
    supplierId: string
    lines: readonly PurchaseLineInput[]
    note: string
  },
): Promise<string> {
  const payloadLines = input.lines.map((line) => ({
    kind: line.kind,
    itemId: line.itemId,
    quantity: line.quantity,
    unitCents: line.unitCents,
  }))
  const { data, error } = await client.rpc('register_workshop_purchase', {
    p_workshop: input.workshop,
    p_request: input.requestId,
    p_supplier: input.supplierId,
    p_lines: payloadLines,
    p_note: input.note.trim() || null,
  })
  if (error) throw error
  if (typeof data !== 'string' || !data) throw new Error('Supabase no devolvió el folio de la compra.')
  return data
}

export async function loadExpenses(
  client: SupabaseClient, workshop: string, signal: AbortSignal,
): Promise<ExpenseRecord[]> {
  const { data, error } = await client.from('expenses')
    .select('id,category,amount_cents,spent_on,method,note,created_at')
    .eq('workshop_id', workshop)
    .order('spent_on', { ascending: false })
    .order('created_at', { ascending: false })
    .abortSignal(signal)
  if (error) throw error
  return (data as {
    id: string; category: ExpenseCategory; amount_cents: number; spent_on: string
    method: PaymentMethod; note: string | null; created_at: string
  }[]).map((row) => ({
    id: row.id,
    category: row.category,
    amountCents: Number(row.amount_cents),
    spentOn: row.spent_on,
    method: row.method,
    note: row.note ?? undefined,
    createdAt: row.created_at,
  }))
}

export async function recordWorkshopExpense(
  client: SupabaseClient,
  input: {
    workshop: string
    requestId: string
    category: ExpenseCategory
    amountCents: number
    spentOn: string
    method: PaymentMethod
    note: string
  },
): Promise<string> {
  const { data, error } = await client.rpc('record_workshop_expense', {
    p_workshop: input.workshop,
    p_request: input.requestId,
    p_category: input.category,
    p_amount_cents: input.amountCents,
    p_spent_on: input.spentOn,
    p_method: input.method,
    p_note: input.note.trim() || null,
  })
  if (error) throw error
  if (typeof data !== 'string' || !data) throw new Error('Supabase no devolvió el gasto registrado.')
  return data
}

export async function deleteWorkshopExpense(
  client: SupabaseClient, workshop: string, requestId: string, expenseId: string,
) {
  const { error } = await client.rpc('delete_workshop_expense', {
    p_workshop: workshop,
    p_request: requestId,
    p_expense: expenseId,
  })
  if (error) throw error
}
