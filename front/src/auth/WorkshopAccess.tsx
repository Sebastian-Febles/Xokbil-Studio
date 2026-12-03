import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  loadUserMemberships, roleLabels, signOutLocal, subscribeAuthState,
  type Membership, type WorkshopRole,
} from '../../../apis/auth'
import type { AuthCallbackResult } from '../domain/account'
import { ThemeToggle } from '../ui/ThemeToggle'
import { Greca } from '../ui/visuals'
import { WorkshopLogo } from '../ui/WorkshopLogo'
import { ForgotPasswordFlow, LoginForm, RecoveryPasswordForm, SignUpFlow } from './AuthForms'
import { PublicLanding } from './PublicLanding'
import { WorkshopWelcome } from './WorkshopWelcome'

export { roleLabels, type Membership, type WorkshopRole }

type AccessProps = {
  client: SupabaseClient
  initialAuthCallback?: AuthCallbackResult
  children: (membership: Membership, userId: string, controls: ReactNode) => ReactNode
}

type PublicView = 'landing' | 'login' | 'signup' | 'forgot'

export function AccessScreen({ title, children }: { title: string; children: ReactNode }) {
  return <main className="access-page">
    <section className="card workflow-card access-card" aria-labelledby="access-title">
      <Greca className="access-greca" />
      <div className="access-header">
        <WorkshopLogo />
        <ThemeToggle />
      </div>
      <h1 id="access-title">{title}</h1>
      {children}
    </section>
  </main>
}

function MemberAccess({ client, userId, render }: { client: SupabaseClient; userId: string; render: AccessProps['children'] }) {
  const [memberships, setMemberships] = useState<Membership[] | null>(null)
  const [membershipId, setMembershipId] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [loadError, setLoadError] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [signOutError, setSignOutError] = useState('')

  useEffect(() => {
    const pending = new AbortController()
    async function loadMemberships() {
      try {
        const loaded = await loadUserMemberships(client, userId, pending.signal)
        if (!pending.signal.aborted) setMemberships(loaded)
      } catch {
        if (!pending.signal.aborted) setLoadError(true)
      }
    }
    void loadMemberships()
    return () => pending.abort()
  }, [client, userId, attempt])

  async function signOut() {
    if (leaving) return
    setLeaving(true)
    setSignOutError('')
    try {
      await signOutLocal(client)
    } catch {
      setSignOutError('No se pudo cerrar la sesión. Intenta de nuevo.')
    } finally {
      setLeaving(false)
    }
  }

  function handleWorkshopJoined(workshopId: string) {
    setMembershipId(workshopId)
    setMemberships(null)
    setLoadError(false)
    setAttempt((value) => value + 1)
  }

  const exit = <>
    <button className="button button-secondary" type="button" onClick={() => void signOut()} disabled={leaving}>
      {leaving ? 'Cerrando…' : 'Cerrar sesión'}
    </button>
    {signOutError && <p className="field-error" role="alert">{signOutError}</p>}
  </>
  const membership = memberships?.find(({ id }) => id === membershipId) ?? memberships?.[0]

  if (loadError) return <AccessScreen title="No se pudo cargar tu acceso">
    <p role="alert">Intenta cargar de nuevo los permisos de tu cuenta.</p>
    <div className="preview-actions">
      <button className="button" type="button" onClick={() => { setLoadError(false); setAttempt(attempt + 1) }}>Reintentar</button>
      {exit}
    </div>
  </AccessScreen>
  if (!memberships) return <AccessScreen title="Cargando tu acceso"><p role="status">Consultando tu taller…</p></AccessScreen>
  if (!membership) {
    return <WorkshopWelcome client={client} exitControl={exit} onWorkshopJoined={handleWorkshopJoined} />
  }

  return render(membership, userId, <>
    {memberships.length > 1 && <label className="role-control">
      <span className="sr-only">Taller activo</span>
      <select value={membership.id} onChange={(event) => setMembershipId(event.target.value)}>
        {memberships.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>}
    {exit}
  </>)
}

export function WorkshopAccess({ client, initialAuthCallback, children }: AccessProps) {
  const [userId, setUserId] = useState<string | null>()
  const [recoveryMode, setRecoveryMode] = useState(initialAuthCallback?.kind === 'recovery')
  const [publicView, setPublicView] = useState<PublicView>(
    initialAuthCallback?.kind === 'error' ? 'login' : 'landing',
  )
  const [verifyEmail, setVerifyEmail] = useState('')
  const [signUpStep, setSignUpStep] = useState<'form' | 'verify'>('form')
  const [callbackError, setCallbackError] = useState(
    initialAuthCallback?.kind === 'error' ? initialAuthCallback.errorMessage ?? '' : '',
  )

  const handleRecoveryEvent = useCallback(() => {
    setRecoveryMode(true)
  }, [])

  useEffect(() => subscribeAuthState(client, setUserId, handleRecoveryEvent), [client, handleRecoveryEvent])

  const finishRecovery = useCallback(() => {
    setRecoveryMode(false)
  }, [])

  if (userId === undefined) return <AccessScreen title="Abriendo Xokbil Studio"><p role="status">Comprobando la sesión…</p></AccessScreen>

  if (userId && recoveryMode) {
    return <AccessScreen title="Nueva contraseña">
      <RecoveryPasswordForm client={client} onDone={finishRecovery} />
    </AccessScreen>
  }

  if (!userId) {
    if (publicView === 'landing') {
      return <PublicLanding
        onSignIn={() => { setCallbackError(''); setPublicView('login') }}
        onSignUp={() => { setVerifyEmail(''); setSignUpStep('form'); setCallbackError(''); setPublicView('signup') }}
      />
    }
    if (publicView === 'signup') {
      return <AccessScreen title={signUpStep === 'verify' ? 'Verifica tu correo' : 'Crear cuenta'}>
        <SignUpFlow
          key={verifyEmail || 'form'}
          client={client}
          initialVerifyEmail={verifyEmail || undefined}
          onStepChange={setSignUpStep}
          onBackHome={() => { setVerifyEmail(''); setSignUpStep('form'); setPublicView('landing') }}
          onGoSignIn={() => { setVerifyEmail(''); setSignUpStep('form'); setPublicView('login') }}
        />
      </AccessScreen>
    }
    if (publicView === 'forgot') {
      return <AccessScreen title="Recuperar contraseña">
        <ForgotPasswordFlow
          client={client}
          onBackSignIn={() => { setRecoveryMode(false); setPublicView('login') }}
          onSetRecoveryMode={setRecoveryMode}
        />
      </AccessScreen>
    }
    return <AccessScreen title="Inicia sesión en tu taller">
      <LoginForm
        client={client}
        initialNotice={callbackError}
        onBackHome={() => { setCallbackError(''); setPublicView('landing') }}
        onGoSignUp={() => { setVerifyEmail(''); setSignUpStep('form'); setCallbackError(''); setPublicView('signup') }}
        onGoForgot={() => { setCallbackError(''); setPublicView('forgot') }}
        onNeedEmailVerify={(email) => { setVerifyEmail(email); setSignUpStep('verify'); setCallbackError(''); setPublicView('signup') }}
      />
    </AccessScreen>
  }

  return <MemberAccess key={userId} client={client} userId={userId} render={children} />
}
