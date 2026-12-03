import { useState, type FormEvent } from 'react'
import { passwordLimits, validatePasswordChange, type PasswordFields, type PasswordIssue } from '../../domain/account'
import { PageHeader } from '../../ui/PageHeader'

/** Cambia la contraseña. Devuelve el problema a mostrar o si se cerraron las sesiones de otros equipos. */
export type ChangePassword = (fields: Omit<PasswordFields, 'confirm'>) => Promise<PasswordIssue | { othersClosed: boolean }>

const labels: Record<keyof PasswordFields, string> = {
  current: 'Contraseña actual', next: 'Contraseña nueva', confirm: 'Confirma la contraseña nueva',
}
const autoComplete: Record<keyof PasswordFields, string> = {
  current: 'current-password', next: 'new-password', confirm: 'new-password',
}

export function Account({ email, role, workshop, change }: {
  email?: string; role: string; workshop: string; change: ChangePassword
}) {
  const [issue, setIssue] = useState<PasswordIssue>()
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const [show, setShow] = useState(false)

  function focus(field: keyof PasswordFields) {
    requestAnimationFrame(() => document.getElementById(`password-${field}`)?.focus())
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const form = event.currentTarget
    const data = new FormData(form)
    const fields = {
      current: String(data.get('current') ?? ''), next: String(data.get('next') ?? ''), confirm: String(data.get('confirm') ?? ''),
    }
    const problem = validatePasswordChange(fields)
    setNotice('')
    if (problem) {
      setIssue(problem)
      focus(problem.field)
      return
    }
    setSaving(true)
    setIssue(undefined)
    try {
      const result = await change({ current: fields.current, next: fields.next })
      if ('field' in result) {
        setIssue(result)
        focus(result.field)
        return
      }
      form.reset()
      setShow(false)
      setNotice(result.othersClosed
        ? 'Tu contraseña se actualizó y se cerró la sesión en tus otros dispositivos. Úsala la próxima vez que inicies sesión.'
        : 'Tu contraseña se actualizó. Si iniciaste sesión en otro equipo, cierra esa sesión desde ahí.')
    } catch {
      setIssue({ field: 'next', message: 'No pudimos cambiar la contraseña. Revisa la conexión e intenta de nuevo.' })
    } finally {
      setSaving(false)
    }
  }

  const field = (name: keyof PasswordFields, hint?: string) => <div className="field">
    <label htmlFor={`password-${name}`}>{labels[name]}</label>
    <input id={`password-${name}`} name={name} type={show ? 'text' : 'password'} autoComplete={autoComplete[name]} required
      maxLength={passwordLimits.max * 4} disabled={saving} aria-invalid={issue?.field === name || undefined}
      aria-describedby={[hint && `password-${name}-hint`, issue?.field === name && 'password-error'].filter(Boolean).join(' ') || undefined} />
    {hint && <span className="hint" id={`password-${name}-hint`}>{hint}</span>}
    {issue?.field === name && <p className="field-error" id="password-error" role="alert">{issue.message}</p>}
  </div>

  return <>
    <PageHeader title="Mi cuenta" subtitle="Consulta tu acceso y cambia tu contraseña." />
    <div className="account-grid">
      <section className="card workflow-card" aria-labelledby="account-title">
        <h2 id="account-title">Tu acceso</h2>
        <dl className="specs">
          <dt>Correo</dt><dd>{email ?? 'Consultando…'}</dd>
          <dt>Rol</dt><dd>{role}</dd>
          <dt>Taller</dt><dd>{workshop}</dd>
        </dl>
        <p className="hint">El rol lo asigna Administración desde Supabase.</p>
      </section>
      <section className="card workflow-card" aria-labelledby="password-title">
        <h2 id="password-title">Cambiar contraseña</h2>
        <form className="account-form" onSubmit={submit} noValidate>
          {field('current')}
          {field('next', `Al menos ${passwordLimits.min} caracteres, con letras y números.`)}
          {field('confirm')}
          <label className="check-field"><input type="checkbox" checked={show} disabled={saving}
            onChange={(event) => setShow(event.target.checked)} /> Mostrar contraseñas</label>
          <div className="form-actions">
            <button className="button" type="submit" disabled={saving}>{saving ? 'Guardando…' : 'Cambiar contraseña'}</button>
          </div>
        </form>
        <p className="hint" role="status">{notice}</p>
      </section>
    </div>
  </>
}
