import { useState, type FormEvent, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { businessError } from '../../../apis/errors'
import { acceptWorkshopInvite, createWorkshop } from '../../../apis/workshops'
import {
  cleanInviteCode, formatInviteCode, isValidInviteCode, validateWorkshopName,
} from '../domain/account'
import { ThemeToggle } from '../ui/ThemeToggle'
import { Greca, Icon } from '../ui/visuals'
import { WorkshopLogo } from '../ui/WorkshopLogo'

type WelcomeMode = 'create' | 'invite'

export function WorkshopWelcome({
  client,
  exitControl,
  onWorkshopJoined,
}: {
  client: SupabaseClient
  exitControl: ReactNode
  onWorkshopJoined: (workshopId: string) => void
}) {
  const [mode, setMode] = useState<WelcomeMode>('create')
  const [workshopName, setWorkshopName] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const issue = validateWorkshopName(workshopName)
    if (issue) {
      setError(issue)
      return
    }
    setPending(true)
    setError('')
    try {
      const workshopId = await createWorkshop(client, workshopName)
      onWorkshopJoined(workshopId)
    } catch (failure) {
      setError(businessError(failure) ?? 'No pudimos registrar tu taller. Intenta de nuevo en un momento.')
    } finally {
      setPending(false)
    }
  }

  async function handleAcceptInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    if (!isValidInviteCode(inviteCode)) {
      setError('Escribe el código de invitación de 8 caracteres (sin 0/O ni 1/I).')
      return
    }
    setPending(true)
    setError('')
    try {
      const workshopId = await acceptWorkshopInvite(client, inviteCode)
      onWorkshopJoined(workshopId)
    } catch (failure) {
      setError(businessError(failure) ?? 'No pudimos validar el código de invitación. Revísalo e intenta de nuevo.')
    } finally {
      setPending(false)
    }
  }

  function switchMode(next: WelcomeMode) {
    setMode(next)
    setError('')
  }

  return <main className="access-page">
    <section className="card workflow-card access-card access-card-wide" aria-labelledby="welcome-title">
      <Greca className="access-greca" />
      <div className="access-header">
        <WorkshopLogo />
        <ThemeToggle />
      </div>

      <div className="welcome-intro">
        <h1 id="welcome-title">Te damos la bienvenida</h1>
        <p className="secondary-text">
          Tu cuenta está lista. Registra tu propio taller o entra al de tu equipo con un código de invitación.
        </p>
      </div>

      <div className="welcome-mode-grid" role="tablist" aria-label="Cómo empezar">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'create'}
          className="welcome-mode-btn"
          onClick={() => switchMode('create')}
        >
          <Icon name="home" />
          <span>Registrar mi taller</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'invite'}
          className="welcome-mode-btn"
          onClick={() => switchMode('invite')}
        >
          <Icon name="key" />
          <span>Tengo un código de invitación</span>
        </button>
      </div>

      {mode === 'create'
        ? <form className="workflow-card" onSubmit={(event) => void handleCreate(event)} noValidate>
          <div className="field">
            <label htmlFor="welcome-workshop-name">Nombre del taller</label>
            <input
              id="welcome-workshop-name"
              name="workshopName"
              type="text"
              maxLength={100}
              placeholder="Ej. Guayaberas Tekit"
              value={workshopName}
              onChange={(event) => setWorkshopName(event.target.value)}
              disabled={pending}
              required
            />
            <span className="meta">Quedarás como Administración y podrás invitar a tu equipo desde Preferencias.</span>
          </div>
          {error && <p className="field-error" role="alert">{error}</p>}
          <button className="button" type="submit" disabled={pending}>
            {pending ? 'Registrando taller…' : 'Registrar mi taller'}
          </button>
        </form>
        : <form className="workflow-card" onSubmit={(event) => void handleAcceptInvite(event)} noValidate>
          <div className="field">
            <label htmlFor="welcome-invite-code">Código de invitación (8 caracteres)</label>
            <input
              id="welcome-invite-code"
              name="inviteCode"
              type="text"
              className="invite-code-input"
              maxLength={9}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              placeholder="ABCD-EFGH"
              value={formatInviteCode(inviteCode)}
              onChange={(event) => setInviteCode(cleanInviteCode(event.target.value))}
              disabled={pending}
              required
            />
            <span className="meta">Pide el código a la persona de Administración de tu taller.</span>
          </div>
          {error && <p className="field-error" role="alert">{error}</p>}
          <button className="button" type="submit" disabled={pending}>
            {pending ? 'Verificando código…' : 'Unirme al taller'}
          </button>
        </form>}

      <div className="welcome-footer">
        {exitControl}
      </div>
    </section>
  </main>
}
