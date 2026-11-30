import { useEffect, useState, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Link, Route, Routes } from 'react-router-dom'
import { AccessScreen, roleLabels, WorkshopAccess, type Membership } from '../auth/WorkshopAccess'
import { loadSupabaseClient } from '../lib/supabase'
import { AccountPage } from '../features/account/AccountPage'
import { CustomersPage } from '../features/customers/CustomersPage'
import { DashboardPage } from '../features/dashboard/DashboardPage'
import { InventoryPage } from '../features/inventory/InventoryPage'
import { ConfiguratorPage, OrderPage, SalesPage } from '../features/orders/OrderPages'
import { ProductionPage } from '../features/production/ProductionPage'
import { canOpen, Notice, WorkshopShell } from './WorkshopShell'

function WorkshopRoutes({ client, membership, controls }: {
  client: SupabaseClient; membership: Membership; controls: ReactNode
}) {
  const { role } = membership
  const canSell = canOpen(role, '/pedidos')
  const canProduce = canOpen(role, '/produccion')
  const data = { client, workshop: membership.id }
  const home = <Link className="button" to="/">Volver al panel</Link>
  const blocked = <Notice title="Sección de otro rol" detail="Tu rol del taller no tiene acceso a esta sección.">{home}</Notice>
  const guard = (path: string, page: ReactNode) => canOpen(role, path) ? page : blocked

  return <WorkshopShell role={role} workshopName={membership.name} controls={controls}>
    <Routes>
      <Route path="/" element={<DashboardPage {...data} canSell={canSell} canProduce={canProduce} />} />
      <Route path="/clientes" element={guard('/clientes', <CustomersPage {...data} />)} />
      <Route path="/inventario" element={guard('/inventario', <InventoryPage {...data} canEdit={role === 'admin'} />)} />
      <Route path="/pedidos" element={guard('/pedidos', <SalesPage {...data} />)} />
      <Route path="/pedidos/configurador" element={guard('/pedidos', <ConfiguratorPage {...data} />)} />
      <Route path="/pedidos/:id" element={guard('/pedidos', <OrderPage {...data} canSell />)} />
      <Route path="/produccion" element={guard('/produccion', <ProductionPage {...data} canSell={canSell} />)} />
      <Route path="/fichas/:id" element={<OrderPage {...data} canSell={canSell} sheet />} />
      <Route path="/cuenta" element={<AccountPage client={client} role={roleLabels[role]} workshop={membership.name} />} />
      <Route path="*" element={<Notice title="Página fuera del taller" detail="La dirección solicitada no corresponde a una sección disponible.">{home}</Notice>} />
    </Routes>
  </WorkshopShell>
}

export function App() {
  const [client, setClient] = useState<SupabaseClient | null>()
  useEffect(() => {
    let active = true
    void loadSupabaseClient()
      .then((connection) => { if (active) setClient(connection) })
      .catch(() => { if (active) setClient(null) })
    return () => { active = false }
  }, [])
  if (client === undefined) return <AccessScreen title="Abriendo Xokbil Studio"><p role="status">Cargando el acceso…</p></AccessScreen>
  if (!client) return <AccessScreen title="Configuración incompleta">
    <p>Falta la conexión con Supabase. Copia <code>.env.example</code> a <code>.env.local</code>, completa la URL y la clave publicable, y reinicia el servidor.</p>
  </AccessScreen>
  return <WorkshopAccess client={client}>{(membership, userId, controls) =>
    <WorkshopRoutes key={`${userId}:${membership.id}`} client={client} membership={membership} controls={controls} />
  }</WorkshopAccess>
}
