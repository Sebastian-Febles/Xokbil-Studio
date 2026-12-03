import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Link, Route, Routes } from 'react-router-dom'
import { AccessScreen, roleLabels, WorkshopAccess, type Membership } from '../auth/WorkshopAccess'
import type { AuthCallbackResult } from '../domain/account'
import { loadSupabaseClient } from '../../../apis/supabaseClient'
import { LoadingData } from '../ui/LoadingData'
import { AccountPage } from '../features/account/AccountPage'
import { DashboardPage, loadPendingSummary } from '../features/dashboard/DashboardPage'
import { canOpen, Notice, WorkshopShell } from './WorkshopShell'

const CustomersPage = lazy(() => import('../features/customers/CustomersPage').then((m) => ({ default: m.CustomersPage })))
const InventoryPage = lazy(() => import('../features/inventory/InventoryPage').then((m) => ({ default: m.InventoryPage })))
const ConfiguratorPage = lazy(() => import('../features/orders/OrderPages').then((m) => ({ default: m.ConfiguratorPage })))
const OrderPage = lazy(() => import('../features/orders/OrderPages').then((m) => ({ default: m.OrderPage })))
const SalesPage = lazy(() => import('../features/orders/OrderPages').then((m) => ({ default: m.SalesPage })))
const QuoteDetailPage = lazy(() => import('../features/orders/QuoteDetailPage').then((m) => ({ default: m.QuoteDetailPage })))
const ProductionPage = lazy(() => import('../features/production/ProductionPage').then((m) => ({ default: m.ProductionPage })))
const PosPage = lazy(() => import('../features/sales/PosPage').then((m) => ({ default: m.PosPage })))
const CounterSalesPage = lazy(() => import('../features/sales/CounterSalesPage').then((m) => ({ default: m.CounterSalesPage })))
const PurchasesPage = lazy(() => import('../features/purchases/PurchasesPage').then((m) => ({ default: m.PurchasesPage })))
const SuppliersPage = lazy(() => import('../features/purchases/SuppliersPage').then((m) => ({ default: m.SuppliersPage })))
const ExpensesPage = lazy(() => import('../features/purchases/ExpensesPage').then((m) => ({ default: m.ExpensesPage })))
const ReportsPage = lazy(() => import('../features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })))
const PreferencesPage = lazy(() => import('../features/preferences/PreferencesPage').then((m) => ({ default: m.PreferencesPage })))

function WorkshopRoutes({ client, membership, controls }: {
  client: SupabaseClient; membership: Membership; controls: ReactNode
}) {
  const { role } = membership
  const canSell = canOpen(role, '/pedidos')
  const canProduce = canOpen(role, '/produccion')
  const data = { client, workshop: membership.id }
  const [pendingCount, setPendingCount] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    void loadPendingSummary(client, membership.id, role, controller.signal)
      .then((summary) => { if (!controller.signal.aborted) setPendingCount(summary.totalPending) })
      .catch(() => undefined)
    return () => controller.abort()
  }, [client, membership.id, role])

  const handlePendingCount = useCallback((count: number) => {
    setPendingCount(count)
  }, [])

  const home = <Link className="button" to="/">Volver al inicio</Link>
  const blocked = <Notice title="Sección de otro rol" detail="Tu rol del taller no tiene acceso a esta sección.">{home}</Notice>
  const lazyPage = (title: string, page: ReactNode) => <Suspense fallback={<LoadingData title={title} />}>{page}</Suspense>
  const guard = (path: string, title: string, page: ReactNode) => canOpen(role, path) ? lazyPage(title, page) : blocked

  return <WorkshopShell role={role} workshopName={membership.name} controls={controls} pendingCount={pendingCount}>
    <Routes>
      <Route path="/" element={<DashboardPage {...data} role={role} canSell={canSell} canProduce={canProduce} onPendingCount={handlePendingCount} />} />
      <Route path="/venta" element={guard('/venta', 'Nueva venta', <PosPage {...data} workshopName={membership.name} />)} />
      <Route path="/ventas" element={guard('/ventas', 'Ventas de mostrador', <CounterSalesPage {...data} workshopName={membership.name} role={role} />)} />
      <Route path="/clientes" element={guard('/clientes', 'Clientes', <CustomersPage {...data} />)} />
      <Route path="/inventario" element={lazyPage('Productos', <InventoryPage {...data} role={role} canEdit={role === 'admin'} />)} />
      <Route path="/pedidos" element={guard('/pedidos', 'Pedidos y cotizaciones', <SalesPage {...data} />)} />
      <Route path="/pedidos/configurador" element={guard('/pedidos', 'Configurador de prenda', <ConfiguratorPage {...data} />)} />
      <Route path="/pedidos/:id" element={guard('/pedidos', 'Detalle del pedido', <OrderPage {...data} canSell />)} />
      <Route path="/cotizaciones/:folio" element={guard('/pedidos', 'Cotización', <QuoteDetailPage {...data} workshopName={membership.name} />)} />
      <Route path="/produccion" element={guard('/produccion', 'Producción', <ProductionPage {...data} canSell={canSell} />)} />
      <Route path="/fichas/:id" element={lazyPage('Ficha técnica de producción', <OrderPage {...data} canSell={canSell} sheet />)} />
      <Route path="/compras" element={guard('/compras', 'Compras', <PurchasesPage {...data} />)} />
      <Route path="/proveedores" element={guard('/proveedores', 'Proveedores', <SuppliersPage {...data} />)} />
      <Route path="/gastos" element={guard('/gastos', 'Gastos', <ExpensesPage {...data} />)} />
      <Route path="/reportes" element={guard('/reportes', 'Reportes', <ReportsPage {...data} workshopName={membership.name} />)} />
      <Route path="/preferencias" element={guard('/preferencias', 'Preferencias', <PreferencesPage {...data} workshopName={membership.name} />)} />
      <Route path="/cuenta" element={<AccountPage client={client} role={roleLabels[role]} workshop={membership.name} />} />
      <Route path="*" element={<Notice title="Página fuera del taller" detail="La dirección solicitada no corresponde a una sección disponible.">{home}</Notice>} />
    </Routes>
  </WorkshopShell>
}

export function App({ initialAuthCallback }: { initialAuthCallback?: AuthCallbackResult }) {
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
  return <WorkshopAccess client={client} initialAuthCallback={initialAuthCallback}>{(membership, userId, controls) =>
    <WorkshopRoutes key={`${userId}:${membership.id}`} client={client} membership={membership} controls={controls} />
  }</WorkshopAccess>
}
