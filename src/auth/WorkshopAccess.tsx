import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ThemeToggle } from '../ui/ThemeToggle'
import { Greca } from '../ui/visuals'
import { WorkshopLogo } from '../ui/WorkshopLogo'

export const roleLabels = {
  admin: 'Administración',
  counter: 'Mostrador',
  production: 'Producción',
} as const

export type WorkshopRole = keyof typeof roleLabels
export type Membership = { id: string; name: string; role: WorkshopRole }

type AccessProps = {
  client: SupabaseClient
  children: (membership: Membership, userId: string, controls: ReactNode) => ReactNode
}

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

function Login({ client }: { client: SupabaseClient }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const email = String(fields.get('email') ?? '').trim()
    const password = String(fields.get('password') ?? '')
    setPending(true)
    setError('')
    try {
      const { error: failure } = await client.auth.signInWithPassword({ email, password })
      if (failure) {
        const message = failure.code === 'invalid_credentials'
          ? 'El correo o la contraseña son incorrectos.'
          : failure.code === 'email_not_confirmed'
            ? 'Confirma tu correo antes de iniciar sesión.'
            : 'No pudimos iniciar sesión. Intenta de nuevo en un momento.'
        setError(message)
      } else {
        form.reset()
      }
    } catch {
      setError('No pudimos conectar con Supabase. Revisa tu conexión e intenta de nuevo.')
    } finally {
      setPending(false)
    }
  }

  return <AccessScreen title="Inicia sesión en tu taller">
    <form className="workflow-card" onSubmit={signIn}>
      <label className="field"><span>Correo electrónico</span>
        <input name="email" type="email" autoComplete="username" required />
      </label>
      <label className="field"><span>Contraseña</span>
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      {error && <p className="field-error" role="alert">{error}</p>}
      <button className="button" type="submit" disabled={pending}>{pending ? 'Iniciando sesión…' : 'Iniciar sesión'}</button>
    </form>
  </AccessScreen>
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
        const { data, error } = await client.from('workshop_members')
          .select('role, workshop:workshops!inner(id,name)').eq('user_id', userId).abortSignal(pending.signal)
        if (pending.signal.aborted) return
        if (error || !data) throw error
        const rows = data as unknown as { role: string; workshop: { id: string; name: string } }[]
        setMemberships(rows.flatMap(({ role, workshop }) =>
          Object.hasOwn(roleLabels, role) && workshop ? [{ ...workshop, role: role as WorkshopRole }] : []))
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
      const { error } = await client.auth.signOut({ scope: 'local' })
      if (error) throw error
    } catch {
      setSignOutError('No se pudo cerrar la sesión. Intenta de nuevo.')
    } finally {
      setLeaving(false)
    }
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
  if (!membership) return <AccessScreen title="Tu cuenta aún no tiene un taller">
    <p>Pide a Administración que te asigne un taller y un rol.</p>
    {exit}
  </AccessScreen>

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

export function WorkshopAccess({ client, children }: AccessProps) {
  const [userId, setUserId] = useState<string | null>()
  useEffect(() => {
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null)
    })
    return () => subscription.unsubscribe()
  }, [client])

  if (userId === undefined) return <AccessScreen title="Abriendo Xokbil Studio"><p role="status">Comprobando la sesión…</p></AccessScreen>
  if (!userId) return <Login client={client} />
  return <MemberAccess key={userId} client={client} userId={userId} render={children} />
}
