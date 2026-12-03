import { useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { SupabaseClient } from '@supabase/supabase-js'
import { insertCustomer, loadCustomers } from '../../../../apis/customers'
import { useWorkshopData, type DataProps } from '../../../../apis/errors'
import { loadSales } from '../../../../apis/orders'
import type { Customer } from '../../domain/orders'
import { downloadCsv } from '../../lib/csvDownload'
import { LoadingData } from '../../ui/LoadingData'
import { Customers } from './Customers'

async function loadDirectory(client: SupabaseClient, workshop: string, signal: AbortSignal) {
  const [customers, orders] = await Promise.all([loadCustomers(client, workshop, signal), loadSales(client, workshop, signal)])
  return { customers, orders }
}

export function CustomersPage({ client, workshop }: DataProps) {
  const [params] = useSearchParams()
  const { data, setData, failed, retry } = useWorkshopData(client, workshop, loadDirectory)
  const pending = useRef<{ id: string; fields: Omit<Customer, 'id'> } | null>(null)

  async function add(fields: Omit<Customer, 'id'>) {
    const previous = pending.current
    const sameRequest = previous && previous.fields.name === fields.name &&
      previous.fields.phone === fields.phone && previous.fields.usualSize === fields.usualSize
    const id = sameRequest ? previous.id : crypto.randomUUID()
    pending.current = { id, fields }
    const customer = await insertCustomer(client, workshop, id, fields)
    pending.current = null
    if (!customer) return undefined
    setData((current) => !current || current.customers.some((item) => item.id === customer.id)
      ? current : { ...current, customers: [...current.customers, customer] })
    return customer
  }

  function exportCsv() {
    if (!data) return
    if (params.get('vista') === 'por-cobrar') {
      const owedOrders = data.orders.filter((order) => order.balance > 0)
      downloadCsv('cuentas-por-cobrar.csv', owedOrders, [
        { header: 'Folio', value: (o) => o.id },
        { header: 'Cliente', value: (o) => o.customer },
        { header: 'Prenda', value: (o) => o.garment },
        { header: 'Etapa', value: (o) => o.stage },
        { header: 'Total MXN', value: (o) => o.sale ? (o.sale.totalCents / 100).toFixed(2) : '' },
        { header: 'Saldo MXN', value: (o) => o.balance.toFixed(2) },
      ])
    } else {
      downloadCsv('clientes-xokbil.csv', data.customers, [
        { header: 'Nombre', value: (c) => c.name },
        { header: 'Teléfono', value: (c) => c.phone },
        { header: 'Talla habitual', value: (c) => c.usualSize },
      ])
    }
  }

  return data ? <Customers
    customers={data.customers}
    orders={data.orders}
    add={add}
    extraActions={[{ label: 'Exportar CSV', icon: 'export', onClick: exportCsv, disabled: data.customers.length === 0 }]}
  /> : <LoadingData title="Clientes" failed={failed} retry={retry} />
}
