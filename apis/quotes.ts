import type { SupabaseClient } from '@supabase/supabase-js'
import type { PriceLine, PriceList, QuoteRecord, StoredQuoteStatus } from '../front/src/domain/quotes'
import { toDraft } from './orders'

type QuoteRow = {
  id: string
  folio: string
  customer_id: string | null
  prospect_name: string | null
  prospect_phone: string | null
  garment: Record<string, unknown>
  quantity: number
  unit_price_cents: number
  breakdown: PriceLine[]
  valid_until: string
  status: StoredQuoteStatus
  order_folio: string | null
  created_at: string
  customer: { name: string; phone: string | null } | null
}

function toQuoteRecord(row: QuoteRow): QuoteRecord {
  const breakdown = Array.isArray(row.breakdown)
    ? row.breakdown.filter((item) => item && typeof item.concepto === 'string' && typeof item.centavos === 'number')
    : []
  return {
    id: row.id,
    folio: row.folio,
    customerId: row.customer_id ?? undefined,
    customerName: row.customer?.name ?? undefined,
    customerPhone: row.customer?.phone ?? undefined,
    prospectName: row.prospect_name ?? undefined,
    prospectPhone: row.prospect_phone ?? undefined,
    garment: row.garment,
    draft: toDraft(row.garment),
    quantity: row.quantity,
    unitPriceCents: row.unit_price_cents,
    breakdown,
    validUntil: row.valid_until,
    status: row.status,
    orderFolio: row.order_folio ?? undefined,
    createdAt: row.created_at,
  }
}

export async function loadPriceList(client: SupabaseClient, workshop: string, signal: AbortSignal): Promise<PriceList | null> {
  const { data, error } = await client.from('price_lists')
    .select('base_guayabera_cents,base_guayamisa_cents,base_filipina_cents,long_sleeve_cents,per_pleat_cents,per_pocket_cents,per_thousand_stitches_cents,margin_percent')
    .eq('workshop_id', workshop).abortSignal(signal).maybeSingle()
  if (error) throw error
  return data as PriceList | null
}

export async function savePriceList(client: SupabaseClient, workshop: string, list: PriceList) {
  const { error } = await client.rpc('set_workshop_price_list', {
    p_workshop: workshop,
    p_base_guayabera: list.base_guayabera_cents,
    p_base_guayamisa: list.base_guayamisa_cents,
    p_base_filipina: list.base_filipina_cents,
    p_long_sleeve: list.long_sleeve_cents,
    p_per_pleat: list.per_pleat_cents,
    p_per_pocket: list.per_pocket_cents,
    p_per_thousand_stitches: list.per_thousand_stitches_cents,
    p_margin: list.margin_percent,
  })
  if (error) throw error
}

export async function loadQuoteFabricCosts(client: SupabaseClient, workshop: string): Promise<Record<string, number>> {
  const { data, error } = await client.rpc('get_workshop_quote_fabric_costs', { p_workshop: workshop })
  if (error) throw error
  const costs: Record<string, number> = {}
  for (const row of (data ?? []) as { fabric_id: string; cost_per_meter_cents: number }[]) {
    costs[row.fabric_id] = row.cost_per_meter_cents
  }
  return costs
}

const quoteColumns = 'id,folio,customer_id,prospect_name,prospect_phone,garment,quantity,unit_price_cents,breakdown,valid_until,status,order_folio,created_at,customer:customers(name,phone)'

export async function loadQuotes(client: SupabaseClient, workshop: string, signal: AbortSignal, folio?: string) {
  let query = client.from('quotes').select(quoteColumns).eq('workshop_id', workshop)
  if (folio) query = query.eq('folio', folio)
  const { data, error } = await query.order('created_at', { ascending: false }).limit(200).abortSignal(signal)
  if (error) throw error
  return (data as unknown as QuoteRow[]).map(toQuoteRecord)
}

export async function saveWorkshopQuote(client: SupabaseClient, params: {
  workshop: string
  request: string
  customerId: string | null
  prospect: { name: string; phone: string } | null
  garment: Record<string, unknown>
  quantity: number
  unitPriceCents: number
  breakdown: PriceLine[]
  validDays: number
}) {
  const { data, error } = await client.rpc('save_workshop_quote', {
    p_workshop: params.workshop,
    p_request: params.request,
    p_customer: params.customerId,
    p_prospect: params.prospect,
    p_garment: params.garment,
    p_quantity: params.quantity,
    p_unit_cents: params.unitPriceCents,
    p_breakdown: params.breakdown,
    p_valid_days: params.validDays,
  })
  if (error) throw error
  if (typeof data !== 'string' || !data) throw new Error('Supabase no devolvió el folio de la cotización.')
  return data
}

export async function acceptWorkshopQuote(client: SupabaseClient, workshop: string, quoteFolio: string, orderFolio: string) {
  const { error } = await client.rpc('accept_workshop_quote', {
    p_workshop: workshop, p_quote_folio: quoteFolio, p_order_folio: orderFolio,
  })
  if (error) throw error
}

export async function cancelWorkshopQuote(client: SupabaseClient, workshop: string, quoteFolio: string) {
  const { error } = await client.rpc('cancel_workshop_quote', {
    p_workshop: workshop, p_quote_folio: quoteFolio,
  })
  if (error) throw error
}
