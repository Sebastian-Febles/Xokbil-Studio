import { useCallback, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { businessError, useWorkshopData, type DataProps } from '../../../../apis/errors'
import { loadPriceList, savePriceList } from '../../../../apis/quotes'
import {
  loadWorkshopSettings, loadWorkshopTeam, saveWorkshopSettings,
  type TeamMember, type WorkshopSettings,
} from '../../../../apis/settings'
import {
  createWorkshopInvite, loadWorkshopInvites, revokeWorkshopInvite,
  type InviteRole, type WorkshopInvite,
} from '../../../../apis/workshops'
import { roleLabels, type WorkshopRole } from '../../auth/WorkshopAccess'
import { formatInviteCode, inviteStatus, inviteWhatsAppUrl } from '../../domain/account'
import type { PriceList } from '../../domain/quotes'
import { DataTable, type DataTableColumn } from '../../ui/DataTable'
import { Drawer } from '../../ui/Drawer'
import { EmptyState } from '../../ui/EmptyState'
import { LoadingData } from '../../ui/LoadingData'
import { PageHeader } from '../../ui/PageHeader'
import { Icon } from '../../ui/visuals'
import { PriceListPanel } from '../inventory/PriceListPanel'

const dateFmt = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium' })
type PrefTab = 'taller' | 'precios' | 'equipo'

const inviteStatusTone: Record<ReturnType<typeof inviteStatus>, string> = {
  Vigente: 'invite-status-active',
  Usada: 'invite-status-used',
  Vencida: 'invite-status-expired',
  Revocada: 'invite-status-revoked',
}

export function PreferencesPage({ client, workshop, workshopName }: DataProps & { workshopName: string }) {
  const [params, setParams] = useSearchParams()
  const rawTab = params.get('tab')
  const tab: PrefTab = rawTab === 'precios' || rawTab === 'equipo' ? rawTab : 'taller'

  const loader = useCallback(async (api: DataProps['client'], workshopId: string, signal: AbortSignal) => {
    const [settings, priceList, team, invites] = await Promise.all([
      loadWorkshopSettings(api, workshopId, signal),
      loadPriceList(api, workshopId, signal).catch((): PriceList | null => null),
      loadWorkshopTeam(api, workshopId).catch((): TeamMember[] => []),
      loadWorkshopInvites(api, workshopId, signal).catch((): WorkshopInvite[] => []),
    ])
    return { settings, priceList, team, invites }
  }, [])

  const { data, setData, failed, retry } = useWorkshopData(client, workshop, loader)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const pending = useRef<{ id: string; fingerprint: string } | null>(null)

  // Invitaciones del equipo (solo Administración).
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteRole, setInviteRole] = useState<InviteRole>('counter')
  const [creatingInvite, setCreatingInvite] = useState(false)
  const [inviteError, setInviteError] = useState('')
  const [generatedInvite, setGeneratedInvite] = useState<{ code: string; role: InviteRole } | null>(null)
  const [copiedCode, setCopiedCode] = useState('')
  const [revokingId, setRevokingId] = useState<string | null>(null)
  const [inviteListError, setInviteListError] = useState('')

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

  async function refreshInvites() {
    const fresh = await loadWorkshopInvites(client, workshop)
    setData((current) => current && { ...current, invites: fresh })
  }

  async function handleCreateInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (creatingInvite) return
    setCreatingInvite(true)
    setInviteError('')
    setCopiedCode('')
    try {
      const code = await createWorkshopInvite(client, workshop, inviteRole, 7)
      setGeneratedInvite({ code, role: inviteRole })
      await refreshInvites()
    } catch (failure) {
      setInviteError(businessError(failure) ?? 'No pudimos generar el código de invitación.')
    } finally {
      setCreatingInvite(false)
    }
  }

  async function handleRevokeInvite(inviteId: string) {
    if (revokingId) return
    setRevokingId(inviteId)
    setInviteListError('')
    try {
      await revokeWorkshopInvite(client, workshop, inviteId)
      await refreshInvites()
    } catch (failure) {
      setInviteListError(businessError(failure) ?? 'No pudimos revocar la invitación.')
    } finally {
      setRevokingId(null)
    }
  }

  async function handleCopyCode(code: string) {
    const text = formatInviteCode(code)
    try {
      await navigator.clipboard.writeText(text)
      setCopiedCode(code)
    } catch {
      setCopiedCode('')
    }
  }

  function openInviteDrawer() {
    setInviteRole('counter')
    setInviteError('')
    setGeneratedInvite(null)
    setCopiedCode('')
    setInviteOpen(true)
  }

  if (!data) return <LoadingData title="Preferencias" failed={failed} retry={retry} />

  const appOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://xokbil-studio.netlify.app'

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

  const inviteColumns: DataTableColumn<WorkshopInvite>[] = [
    {
      key: 'code',
      header: 'Código',
      mobileRole: 'primary',
      render: (invite) => <code className="invite-code-cell">{formatInviteCode(invite.code)}</code>,
    },
    {
      key: 'role',
      header: 'Rol',
      width: '140px',
      mobileRole: 'meta',
      render: (invite) => roleLabels[invite.role],
    },
    {
      key: 'expires',
      header: 'Vence',
      width: '150px',
      mobileRole: 'meta',
      render: (invite) => dateFmt.format(new Date(invite.expiresAt)),
    },
    {
      key: 'status',
      header: 'Estado',
      width: '130px',
      mobileRole: 'status',
      render: (invite) => {
        const status = inviteStatus(invite)
        return <span className={`tag ${inviteStatusTone[status]}`}>{status}</span>
      },
    },
    {
      key: 'actions',
      header: 'Acciones',
      width: '260px',
      mobileRole: 'action',
      render: (invite) => {
        const status = inviteStatus(invite)
        if (status !== 'Vigente') return <span className="meta">—</span>
        const waUrl = inviteWhatsAppUrl(workshopName, roleLabels[invite.role], invite.code, appOrigin)
        return <div className="invite-row-actions">
          <button
            type="button"
            className="button button-secondary button-compact"
            onClick={() => void handleCopyCode(invite.code)}
          >
            <Icon name="copy" />
            <span>{copiedCode === invite.code ? 'Copiado' : 'Copiar'}</span>
          </button>
          <a
            className="button button-secondary button-compact"
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon name="share" />
            <span>WhatsApp</span>
          </a>
          <button
            type="button"
            className="button button-danger button-compact"
            disabled={revokingId === invite.id}
            onClick={() => void handleRevokeInvite(invite.id)}
          >
            {revokingId === invite.id ? 'Revocando…' : 'Revocar'}
          </button>
        </div>
      },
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

    {tab === 'equipo' && <div className="team-stack">
      <section className="data-surface" aria-label="Miembros del equipo">
        <div className="section-heading section-heading-padded">
          <div>
            <h2>Miembros del taller</h2>
            <p className="meta">Personas con acceso activo. Invita nuevos integrantes con un código de 7 días.</p>
          </div>
          <button type="button" className="button" onClick={openInviteDrawer}>
            <Icon name="plus" />
            <span>Invitar persona</span>
          </button>
        </div>
        <DataTable
          rows={data.team}
          getRowKey={(member) => member.userId}
          columns={teamColumns}
          caption="Equipo con acceso al taller"
          empty={<EmptyState message="No se encontraron miembros registrados." />}
        />
      </section>

      <section className="data-surface" aria-label="Invitaciones del taller">
        <div className="section-heading section-heading-padded">
          <div>
            <h2>Invitaciones</h2>
            <p className="meta">Códigos de un solo uso con vigencia de 7 días para Mostrador o Producción.</p>
          </div>
        </div>
        {inviteListError && <p className="field-error" role="alert" style={{ margin: '0 16px 12px' }}>{inviteListError}</p>}
        <DataTable
          rows={data.invites}
          getRowKey={(invite) => invite.id}
          columns={inviteColumns}
          caption="Invitaciones generadas por el taller"
          empty={<EmptyState message="Aún no has creado invitaciones." />}
        />
      </section>

      <Drawer
        open={inviteOpen}
        title="Invitar persona"
        subtitle={`Se unirá a ${workshopName} con un código válido por 7 días.`}
        onClose={() => setInviteOpen(false)}
      >
        {generatedInvite
          ? <div className="invite-result">
            <p className="secondary-text">
              Comparte este código para el rol <strong>{roleLabels[generatedInvite.role]}</strong>. Vence en 7 días y sirve una sola vez.
            </p>
            <div className="invite-code-box" role="status" aria-live="polite">
              <code>{formatInviteCode(generatedInvite.code)}</code>
            </div>
            <div className="invite-share-actions">
              <button
                type="button"
                className="button"
                onClick={() => void handleCopyCode(generatedInvite.code)}
              >
                <Icon name="copy" />
                <span>{copiedCode === generatedInvite.code ? 'Código copiado' : 'Copiar código'}</span>
              </button>
              <a
                className="button button-secondary"
                href={inviteWhatsAppUrl(workshopName, roleLabels[generatedInvite.role], generatedInvite.code, appOrigin)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="share" />
                <span>Compartir por WhatsApp</span>
              </a>
            </div>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => { setGeneratedInvite(null); setCopiedCode('') }}
            >
              Generar otro código
            </button>
          </div>
          : <form className="workflow-card" onSubmit={(event) => void handleCreateInvite(event)} noValidate>
            <fieldset className="invite-role-fieldset">
              <legend>Rol asignado</legend>
              <label className="invite-role-option">
                <input
                  type="radio"
                  name="inviteRole"
                  value="counter"
                  checked={inviteRole === 'counter'}
                  onChange={() => setInviteRole('counter')}
                  disabled={creatingInvite}
                />
                <span>
                  <strong>Mostrador</strong>
                  <span className="meta">Punto de venta, pedidos, abonos, cotizaciones y clientes.</span>
                </span>
              </label>
              <label className="invite-role-option">
                <input
                  type="radio"
                  name="inviteRole"
                  value="production"
                  checked={inviteRole === 'production'}
                  onChange={() => setInviteRole('production')}
                  disabled={creatingInvite}
                />
                <span>
                  <strong>Producción</strong>
                  <span className="meta">Tablero de etapas, fichas técnicas y consulta de materiales.</span>
                </span>
              </label>
            </fieldset>

            <p className="meta">Vigencia fija de 7 días. Podrás revocar el código en cualquier momento mientras no se haya usado.</p>
            {inviteError && <p className="field-error" role="alert">{inviteError}</p>}
            <button type="submit" className="button" disabled={creatingInvite}>
              {creatingInvite ? 'Generando código…' : 'Generar código de invitación'}
            </button>
          </form>}
      </Drawer>
    </div>}
  </>
}
