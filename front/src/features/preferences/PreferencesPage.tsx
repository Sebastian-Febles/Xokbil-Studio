import { useCallback, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { businessError, useWorkshopData, type DataProps } from '../../../../apis/errors'
import { loadPriceList, savePriceList } from '../../../../apis/quotes'
import {
  loadWorkshopSettings, loadWorkshopTeam, saveWorkshopSettings,
  type TeamMember, type WorkshopSettings,
} from '../../../../apis/settings'
import { roleLabels, type WorkshopRole } from '../../auth/WorkshopAccess'
import type { PriceList } from '../../domain/quotes'
import { DataTable, type DataTableColumn } from '../../ui/DataTable'
import { EmptyState } from '../../ui/EmptyState'
import { LoadingData } from '../../ui/LoadingData'
import { PageHeader } from '../../ui/PageHeader'
import { PriceListPanel } from '../inventory/PriceListPanel'

const dateFmt = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium' })
type PrefTab = 'taller' | 'precios' | 'equipo'

export function PreferencesPage({ client, workshop, workshopName }: DataProps & { workshopName: string }) {
  const [params, setParams] = useSearchParams()
  const rawTab = params.get('tab')
  const tab: PrefTab = rawTab === 'precios' || rawTab === 'equipo' ? rawTab : 'taller'

  const loader = useCallback(async (api: DataProps['client'], workshopId: string, signal: AbortSignal) => {
    const [settings, priceList, team] = await Promise.all([
      loadWorkshopSettings(api, workshopId, signal),
      loadPriceList(api, workshopId, signal).catch((): PriceList | null => null),
      loadWorkshopTeam(api, workshopId).catch((): TeamMember[] => []),
    ])
    return { settings, priceList, team }
  }, [])

  const { data, setData, failed, retry } = useWorkshopData(client, workshop, loader)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const pending = useRef<{ id: string; fingerprint: string } | null>(null)

  async function submitSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setError('')
    setNotice('')
    const form = new FormData(event.currentTarget)
    const address = String(form.get('address') ?? '').trim()
    const phone = String(form.get('phone') ?? '').trim()
    const digits = phone.replace(/\D/g, '')
    const email = String(form.get('email') ?? '').trim()
    const rfc = String(form.get('rfc') ?? '').trim().toUpperCase()
    const ticketFooter = String(form.get('ticketFooter') ?? '').trim()
    const defaultQuoteDays = Number(String(form.get('defaultQuoteDays') ?? '15').trim())
    const lowStockFabricM = Number(String(form.get('lowStockFabricM') ?? '5').trim())
    const lowStockThreadSpools = Number(String(form.get('lowStockThreadSpools') ?? '2').trim())
    const lowStockGarments = Number(String(form.get('lowStockGarments') ?? '2').trim())

    if (phone && (!/^[\d\s()-]+$/.test(phone) || digits.length !== 10)) {
      setError('El teléfono debe tener 10 dígitos o dejarse vacío.')
      return
    }
    if (rfc && !/^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$/.test(rfc)) {
      setError('Ingresa un RFC válido de 12 o 13 caracteres (o déjalo vacío).')
      return
    }
    if (!Number.isInteger(defaultQuoteDays) || defaultQuoteDays < 1 || defaultQuoteDays > 90) {
      setError('La vigencia predeterminada de cotizaciones debe ser entre 1 y 90 días.')
      return
    }
    if (!Number.isFinite(lowStockFabricM) || lowStockFabricM < 0) {
      setError('El mínimo de telas en metros debe ser cero o positivo.')
      return
    }
    if (!Number.isInteger(lowStockThreadSpools) || lowStockThreadSpools < 0) {
      setError('El mínimo de carretes de hilo debe ser un entero cero o positivo.')
      return
    }
    if (!Number.isInteger(lowStockGarments) || lowStockGarments < 0) {
      setError('El mínimo de prendas terminadas debe ser un entero cero o positivo.')
      return
    }

    const nextSettings: WorkshopSettings = {
      address,
      phone: digits,
      email,
      rfc,
      ticketFooter,
      defaultQuoteDays,
      lowStockFabricM: Math.round(lowStockFabricM * 1000) / 1000,
      lowStockThreadSpools,
      lowStockGarments,
    }
    const fingerprint = JSON.stringify(nextSettings)
    if (pending.current?.fingerprint !== fingerprint) {
      pending.current = { id: crypto.randomUUID(), fingerprint }
    }
    setSaving(true)
    try {
      await saveWorkshopSettings(client, workshop, pending.current.id, nextSettings)
      pending.current = null
      setData((current) => current && { ...current, settings: nextSettings })
      setNotice('Datos y preferencias del taller guardados.')
    } catch (failure) {
      setError(businessError(failure) ?? 'No pudimos guardar los datos del taller.')
    } finally {
      setSaving(false)
    }
  }

  async function handleSavePriceList(list: PriceList) {
    try {
      await savePriceList(client, workshop, list)
      setData((current) => current && { ...current, priceList: list })
    } catch (failure) {
      throw new Error(businessError(failure) ?? 'No pudimos guardar la lista de precios.')
    }
  }

  if (!data) return <LoadingData title="Preferencias" failed={failed} retry={retry} />

  const teamColumns: DataTableColumn<TeamMember>[] = [
    {
      key: 'email',
      header: 'Correo',
      mobileRole: 'primary',
      render: (member) => <strong>{member.email}</strong>,
    },
    {
      key: 'role',
      header: 'Rol',
      width: '160px',
      mobileRole: 'status',
      render: (member) => <span className="tag">{roleLabels[member.role as WorkshopRole] ?? member.role}</span>,
    },
    {
      key: 'joined',
      header: 'Incorporación',
      width: '160px',
      mobileRole: 'meta',
      render: (member) => member.joinedAt ? dateFmt.format(new Date(member.joinedAt)) : 'Sin registro',
    },
  ]

  return <>
    <PageHeader
      title="Preferencias"
      subtitle={`Configuración de ${workshopName}, lista de precios y miembros del taller.`}
    />

    <div className="tab-bar" role="tablist" aria-label="Secciones de preferencias">
      <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'taller'}
        onClick={() => setParams({ tab: 'taller' }, { replace: true })}>Taller</button>
      <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'precios'}
        onClick={() => setParams({ tab: 'precios' }, { replace: true })}>Precios</button>
      <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'equipo'}
        onClick={() => setParams({ tab: 'equipo' }, { replace: true })}>Equipo</button>
    </div>

    {tab === 'taller' && <form className="card workflow-card" onSubmit={(event) => void submitSettings(event)} noValidate style={{ maxWidth: '52rem' }}>
      <h2>Datos del taller para tickets y cotizaciones</h2>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="pref-address">Dirección</label>
          <input id="pref-address" name="address" maxLength={200} defaultValue={data.settings.address} />
        </div>
        <div className="field">
          <label htmlFor="pref-phone">Teléfono (10 dígitos)</label>
          <input id="pref-phone" name="phone" type="tel" maxLength={20} defaultValue={data.settings.phone} />
        </div>
        <div className="field">
          <label htmlFor="pref-email">Correo de contacto</label>
          <input id="pref-email" name="email" type="email" maxLength={120} defaultValue={data.settings.email} />
        </div>
        <div className="field">
          <label htmlFor="pref-rfc">RFC (opcional)</label>
          <input id="pref-rfc" name="rfc" maxLength={13} defaultValue={data.settings.rfc} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="pref-footer">Pie de ticket</label>
        <input id="pref-footer" name="ticketFooter" maxLength={200} defaultValue={data.settings.ticketFooter} />
      </div>

      <h2 style={{ marginTop: 8 }}>Reglas operativas y alertas de existencia baja</h2>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="pref-quote-days">Vigencia predeterminada de cotizaciones (días)</label>
          <input id="pref-quote-days" name="defaultQuoteDays" type="number" min={1} max={90}
            defaultValue={data.settings.defaultQuoteDays} />
        </div>
        <div className="field">
          <label htmlFor="pref-low-fabric">Mínimo de telas (metros)</label>
          <input id="pref-low-fabric" name="lowStockFabricM" inputMode="decimal"
            defaultValue={data.settings.lowStockFabricM} />
        </div>
        <div className="field">
          <label htmlFor="pref-low-thread">Mínimo de hilos (carretes)</label>
          <input id="pref-low-thread" name="lowStockThreadSpools" type="number" min={0}
            defaultValue={data.settings.lowStockThreadSpools} />
        </div>
        <div className="field">
          <label htmlFor="pref-low-garment">Mínimo de prendas terminadas (piezas)</label>
          <input id="pref-low-garment" name="lowStockGarments" type="number" min={0}
            defaultValue={data.settings.lowStockGarments} />
        </div>
      </div>

      {error && <p className="field-error" role="alert">{error}</p>}
      {notice && <p className="meta" role="status">{notice}</p>}
      <div className="form-actions">
        <button type="submit" className="button" disabled={saving}>
          {saving ? 'Guardando…' : 'Guardar preferencias'}
        </button>
      </div>
    </form>}

    {tab === 'precios' && <PriceListPanel priceList={data.priceList} onSave={handleSavePriceList} />}

    {tab === 'equipo' && <section className="data-surface" aria-label="Miembros del equipo">
      <div className="section-heading section-heading-padded">
        <div>
          <h2>Miembros del taller</h2>
          <p className="meta">Las altas, bajas y cambios de rol se administran directamente en Supabase.</p>
        </div>
      </div>
      <DataTable
        rows={data.team}
        getRowKey={(member) => member.userId}
        columns={teamColumns}
        caption="Equipo con acceso al taller"
        empty={<EmptyState message="No se encontraron miembros registrados." />}
      />
    </section>}
  </>
}
