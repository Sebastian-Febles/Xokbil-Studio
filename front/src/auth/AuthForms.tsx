import { useEffect, useId, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  completePasswordRecovery,
  requestPasswordReset,
  resendSignupCode,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
  verifyEmailOtp,
} from '../../../apis/auth'
import {
  checkPasswordRules,
  isCompleteOtpCode,
  isValidEmail,
  NEUTRAL_RECOVERY_MESSAGE,
  otpErrorMessage,
  passwordErrorMessage,
  signInErrorInfo,
  validateNewPassword,
} from '../domain/account'
import { isGoogleAuthEnabled } from '../domain/presentation'
import { Icon } from '../ui/visuals'
import { OtpCodeInput } from './OtpCodeInput'
import { PrivacyNoticeDrawer } from './PrivacyNoticeDrawer'

const RESEND_COOLDOWN_SECONDS = 60

function useCooldown(initialSeconds = 0) {
  const [seconds, setSeconds] = useState(initialSeconds)
  useEffect(() => {
    if (seconds <= 0) return
    const timer = window.setInterval(() => {
      setSeconds((prev) => (prev > 1 ? prev - 1 : 0))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [seconds])
  return { seconds, start: (duration = RESEND_COOLDOWN_SECONDS) => setSeconds(duration) }
}

function PasswordInput({
  id,
  name,
  label,
  value,
  onChange,
  autoComplete,
  disabled,
  error,
}: {
  id: string
  name: string
  label: string
  value: string
  onChange: (next: string) => void
  autoComplete: string
  disabled?: boolean
  error?: string
}) {
  const [visible, setVisible] = useState(false)
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <div className="password-input-wrap">
      <input
        id={id}
        name={name}
        type={visible ? 'text' : 'password'}
        autoComplete={autoComplete}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        aria-invalid={Boolean(error) || undefined}
        required
      />
      <button
        type="button"
        className="password-toggle-btn"
        aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
        aria-pressed={visible}
        onClick={() => setVisible((prev) => !prev)}
        disabled={disabled}
      >
        <Icon name={visible ? 'eye-off' : 'eye'} />
      </button>
    </div>
    {error && <p className="field-error" role="alert">{error}</p>}
  </div>
}

function PasswordStrengthHints({ password }: { password: string }) {
  const rules = checkPasswordRules(password)
  const items = [
    { ok: rules.minLength, label: 'Al menos 8 caracteres' },
    { ok: rules.hasLetter && rules.hasNumber, label: 'Combina letras y números' },
  ]
  return <ul className="password-hints" aria-label="Requisitos de la contraseña">
    {items.map((item) => (
      <li key={item.label} data-ok={item.ok || undefined}>
        <span className="password-hint-icon" aria-hidden="true">
          <Icon name={item.ok ? 'check' : 'info'} />
        </span>
        <span>{item.label}</span>
      </li>
    ))}
  </ul>
}

function GoogleAuthSection({
  client,
  disabled,
  onError,
}: {
  client: SupabaseClient
  disabled?: boolean
  onError: (message: string) => void
}) {
  const [starting, setStarting] = useState(false)
  if (!isGoogleAuthEnabled(import.meta.env)) return null

  async function handleGoogle() {
    if (starting || disabled) return
    setStarting(true)
    onError('')
    try {
      const result = await signInWithGoogle(client)
      if (!result.ok) {
        onError('No pudimos abrir el acceso con Google. Intenta de nuevo en un momento.')
        setStarting(false)
      }
    } catch {
      onError('No pudimos conectar con Google. Revisa tu conexión e intenta de nuevo.')
      setStarting(false)
    }
  }

  return <div className="auth-oauth-group">
    <button
      type="button"
      className="button button-secondary auth-google-btn"
      disabled={disabled || starting}
      onClick={() => void handleGoogle()}
    >
      <svg className="google-mark" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z" />
        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z" />
        <path fill="#FBBC05" d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.57.38-2.29v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1z" />
        <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.95 6.72-4.95z" />
      </svg>
      <span>{starting ? 'Abriendo Google…' : 'Continuar con Google'}</span>
    </button>
    <div className="auth-divider" role="separator">
      <span>o con tu correo</span>
    </div>
  </div>
}

export function LoginForm({
  client,
  initialNotice,
  onGoSignUp,
  onGoForgot,
  onNeedEmailVerify,
}: {
  client: SupabaseClient
  initialNotice?: string
  onGoSignUp: () => void
  onGoForgot: () => void
  onNeedEmailVerify: (email: string) => void
}) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [pending, setPending] = useState(false)
  const [resending, setResending] = useState(false)
  const [error, setError] = useState(initialNotice ?? '')
  const [unconfirmedEmail, setUnconfirmedEmail] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const cleanEmail = email.trim()
    if (!isValidEmail(cleanEmail) || !password) {
      setError('Escribe tu correo electrónico y contraseña.')
      return
    }
    setPending(true)
    setError('')
    setUnconfirmedEmail('')
    try {
      const result = await signInWithEmail(client, cleanEmail, password)
      if (result.failed) {
        const info = signInErrorInfo(result.errorCode)
        setError(info.message)
        if (info.unconfirmed) setUnconfirmedEmail(cleanEmail)
      }
    } catch {
      setError('No pudimos conectar con Supabase. Revisa tu conexión e intenta de nuevo.')
    } finally {
      setPending(false)
    }
  }

  async function handleResendUnconfirmed() {
    if (!unconfirmedEmail || resending) return
    setResending(true)
    setError('')
    try {
      const result = await resendSignupCode(client, unconfirmedEmail, window.location.origin)
      if (!result.ok && (result.errorCode === 'over_email_send_rate_limit' || result.errorCode === 'over_request_rate_limit')) {
        setError('Hubo demasiados envíos. Espera unos minutos e intenta de nuevo.')
        return
      }
      onNeedEmailVerify(unconfirmedEmail)
    } catch {
      setError('No pudimos reenviar el código. Revisa tu conexión e intenta de nuevo.')
    } finally {
      setResending(false)
    }
  }

  return <div className="auth-flow">
    <GoogleAuthSection client={client} disabled={pending || resending} onError={setError} />
    <form className="workflow-card" onSubmit={(event) => void handleSubmit(event)} noValidate>
      <div className="field">
        <label htmlFor="login-email">Correo electrónico</label>
        <input
          id="login-email"
          name="email"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          disabled={pending}
          required
        />
      </div>

      <PasswordInput
        id="login-password"
        name="password"
        label="Contraseña"
        value={password}
        onChange={setPassword}
        autoComplete="current-password"
        disabled={pending}
      />

      {error && <p className="field-error" role="alert">{error}</p>}

      {unconfirmedEmail && (
        <button
          type="button"
          className="button button-secondary"
          disabled={resending}
          onClick={() => void handleResendUnconfirmed()}
        >
          {resending ? 'Reenviando código…' : 'Reenviar código de verificación'}
        </button>
      )}

      <button className="button" type="submit" disabled={pending}>
        {pending ? 'Iniciando sesión…' : 'Iniciar sesión'}
      </button>
    </form>

    <div className="auth-links">
      <button type="button" className="auth-link-btn" onClick={onGoForgot}>
        ¿Olvidaste tu contraseña?
      </button>
      <button type="button" className="auth-link-btn" onClick={onGoSignUp}>
        ¿No tienes cuenta? Crear cuenta
      </button>
    </div>
  </div>
}

export function SignUpFlow({
  client,
  initialVerifyEmail,
  onStepChange,
  onGoSignIn,
}: {
  client: SupabaseClient
  initialVerifyEmail?: string
  onStepChange?: (step: 'form' | 'verify') => void
  onGoSignIn: () => void
}) {
  const [step, setStep] = useState<'form' | 'verify'>(initialVerifyEmail ? 'verify' : 'form')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState(initialVerifyEmail ?? '')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false)
  const [privacyOpen, setPrivacyOpen] = useState(false)
  const [otp, setOtp] = useState('')
  const [pending, setPending] = useState(false)
  const [resending, setResending] = useState(false)
  const [error, setError] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [confirmError, setConfirmError] = useState('')
  const [notice, setNotice] = useState('')
  const cooldown = useCooldown(initialVerifyEmail ? RESEND_COOLDOWN_SECONDS : 0)
  const otpErrorId = useId()

  async function handleSignUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setError('')
    setPasswordError('')
    setConfirmError('')

    const cleanName = fullName.trim()
    const cleanEmail = email.trim()
    if (cleanName.length < 2) {
      setError('Escribe tu nombre completo.')
      return
    }
    if (!isValidEmail(cleanEmail)) {
      setError('Escribe un correo electrónico válido.')
      return
    }
    const pwdIssue = validateNewPassword(password, confirm)
    if (pwdIssue) {
      if (pwdIssue.field === 'next') setPasswordError(pwdIssue.message)
      else setConfirmError(pwdIssue.message)
      return
    }
    if (!acceptedPrivacy) {
      setError('Marca la casilla para aceptar el aviso de privacidad.')
      return
    }

    setPending(true)
    try {
      const result = await signUpWithEmail(client, {
        fullName: cleanName,
        email: cleanEmail,
        password,
        redirectTo: window.location.origin,
      })
      if (result.hasSession) {
        // Confirmación de correo desactivada en Supabase: subscribeAuthState entra directo.
        return
      }
      if (result.failed) {
        if (result.errorCode === 'over_email_send_rate_limit' || result.errorCode === 'over_request_rate_limit') {
          setError('Hubo demasiados intentos. Espera unos minutos antes de volver a intentarlo.')
          return
        }
        if (result.errorCode === 'weak_password') {
          setPasswordError('Elige una contraseña más segura (al menos 8 caracteres con letras y números).')
          return
        }
        if (result.errorCode === 'email_address_invalid') {
          setError('Ese correo no es válido para registrarse. Revísalo o usa otro.')
          return
        }
        if (result.errorCode === 'unexpected_failure' || (result.errorStatus ?? 0) >= 500) {
          // Suele ser el envío del correo (SMTP); los datos de la persona no son el problema.
          setError('No pudimos enviar el correo de verificación. Intenta de nuevo en unos minutos.')
          return
        }
        if (result.errorCode !== 'user_already_exists') {
          setError('No pudimos crear tu cuenta. Revisa los datos e intenta de nuevo.')
          return
        }
      }
      // Nunca revelamos si el correo ya existía; avanzamos a la verificación con mensaje neutro.
      setEmail(cleanEmail)
      setOtp('')
      setNotice('')
      setStep('verify')
      onStepChange?.('verify')
      cooldown.start()
    } catch {
      setError('No pudimos conectar con Supabase. Revisa tu conexión e intenta de nuevo.')
    } finally {
      setPending(false)
    }
  }

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    if (!isCompleteOtpCode(otp)) {
      setError('Escribe los 6 dígitos del código que recibiste por correo.')
      return
    }
    setPending(true)
    setError('')
    setNotice('')
    try {
      const result = await verifyEmailOtp(client, email.trim(), otp, 'signup')
      if (!result.ok) {
        setError(otpErrorMessage(result.errorCode))
      }
    } catch {
      setError('No pudimos verificar el código. Revisa tu conexión e intenta de nuevo.')
    } finally {
      setPending(false)
    }
  }

  async function handleResend() {
    if (cooldown.seconds > 0 || resending) return
    setResending(true)
    setError('')
    setNotice('')
    try {
      const result = await resendSignupCode(client, email.trim(), window.location.origin)
      if (!result.ok && (result.errorCode === 'over_email_send_rate_limit' || result.errorCode === 'over_request_rate_limit')) {
        setError('Espera unos minutos antes de pedir otro código.')
        return
      }
      cooldown.start()
      setNotice('Si el correo puede verificarse, enviamos un código nuevo.')
    } catch {
      setError('No pudimos reenviar el código. Revisa tu conexión e intenta de nuevo.')
    } finally {
      setResending(false)
    }
  }

  if (step === 'verify') {
    return <div className="auth-flow">
      <p className="secondary-text">
        Escribe el código que te enviamos o abre el enlace del correo en <strong>{email}</strong>.
      </p>
      <form className="workflow-card" onSubmit={(event) => void handleVerify(event)} noValidate>
        <OtpCodeInput
          value={otp}
          onChange={setOtp}
          disabled={pending}
          invalid={Boolean(error)}
          describedBy={error ? otpErrorId : undefined}
        />
        {error && <p id={otpErrorId} className="field-error" role="alert">{error}</p>}
        {notice && <p className="meta" role="status">{notice}</p>}
        <button className="button" type="submit" disabled={pending}>
          {pending ? 'Verificando…' : 'Verificar correo'}
        </button>
      </form>
      <div className="auth-links">
        <button
          type="button"
          className="auth-link-btn"
          disabled={cooldown.seconds > 0 || resending}
          onClick={() => void handleResend()}
        >
          {cooldown.seconds > 0 ? `Reenviar código (${cooldown.seconds} s)` : resending ? 'Reenviando…' : 'Reenviar código'}
        </button>
        <button
          type="button"
          className="auth-link-btn auth-link-muted"
          onClick={() => { setStep('form'); onStepChange?.('form'); setError(''); setNotice(''); setOtp('') }}
        >
          Cambiar correo
        </button>
      </div>
    </div>
  }

  return <div className="auth-flow">
    <GoogleAuthSection client={client} disabled={pending} onError={setError} />
    <form className="workflow-card" onSubmit={(event) => void handleSignUp(event)} noValidate>
      <div className="field">
        <label htmlFor="signup-name">Nombre completo</label>
        <input
          id="signup-name"
          name="fullName"
          type="text"
          autoComplete="name"
          maxLength={120}
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
          disabled={pending}
          required
        />
      </div>

      <div className="field">
        <label htmlFor="signup-email">Correo electrónico</label>
        <input
          id="signup-email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          disabled={pending}
          required
        />
      </div>

      <PasswordInput
        id="signup-password"
        name="password"
        label="Contraseña"
        value={password}
        onChange={(next) => { setPassword(next); setPasswordError('') }}
        autoComplete="new-password"
        disabled={pending}
        error={passwordError}
      />

      <PasswordStrengthHints password={password} />

      <PasswordInput
        id="signup-confirm"
        name="confirm"
        label="Confirmar contraseña"
        value={confirm}
        onChange={(next) => { setConfirm(next); setConfirmError('') }}
        autoComplete="new-password"
        disabled={pending}
        error={confirmError}
      />

      <div className="privacy-check-row">
        <label className="privacy-check-label">
          <input
            type="checkbox"
            checked={acceptedPrivacy}
            onChange={(event) => setAcceptedPrivacy(event.target.checked)}
            disabled={pending}
          />
          <span>Acepto el aviso de privacidad</span>
        </label>
        <div className="privacy-row-links">
          <button
            type="button"
            className="auth-link-btn privacy-open-btn"
            onClick={() => setPrivacyOpen(true)}
          >
            Leer aviso
          </button>
          <a
            className="auth-link-btn auth-link-muted privacy-open-btn"
            href="/privacidad/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Ver aviso completo
          </a>
        </div>
      </div>

      {error && <p className="field-error" role="alert">{error}</p>}

      <button className="button" type="submit" disabled={pending}>
        {pending ? 'Creando cuenta…' : 'Crear cuenta'}
      </button>
    </form>

    <div className="auth-links">
      <button type="button" className="auth-link-btn" onClick={onGoSignIn}>
        ¿Ya tienes cuenta? Iniciar sesión
      </button>
    </div>

    <PrivacyNoticeDrawer open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
  </div>
}

export function ForgotPasswordFlow({
  client,
  onBackSignIn,
  onSetRecoveryMode,
}: {
  client: SupabaseClient
  onBackSignIn: () => void
  onSetRecoveryMode: (active: boolean) => void
}) {
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [pending, setPending] = useState(false)
  const [resending, setResending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const cooldown = useCooldown(0)
  const otpErrorId = useId()

  async function sendReset(targetEmail: string, isResend: boolean) {
    const result = await requestPasswordReset(client, targetEmail, window.location.origin)
    if (!result.ok && (result.errorCode === 'over_email_send_rate_limit' || result.errorCode === 'over_request_rate_limit')) {
      setError('Hubo demasiados intentos. Espera unos minutos antes de volver a intentarlo.')
      return false
    }
    cooldown.start()
    setNotice(isResend ? `${NEUTRAL_RECOVERY_MESSAGE} Revisa también tu carpeta de correo no deseado.` : NEUTRAL_RECOVERY_MESSAGE)
    return true
  }

  async function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const cleanEmail = email.trim()
    if (!isValidEmail(cleanEmail)) {
      setError('Escribe un correo electrónico válido.')
      return
    }
    setPending(true)
    setError('')
    try {
      const ok = await sendReset(cleanEmail, false)
      if (ok) {
        setEmail(cleanEmail)
        setOtp('')
        setStep('code')
      }
    } catch {
      setError('No pudimos conectar con Supabase. Revisa tu conexión e intenta de nuevo.')
    } finally {
      setPending(false)
    }
  }

  async function handleVerifyRecovery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    if (!isCompleteOtpCode(otp)) {
      setError('Escribe los 6 dígitos del código que te enviamos.')
      return
    }
    setPending(true)
    setError('')
    onSetRecoveryMode(true)
    try {
      const result = await verifyEmailOtp(client, email.trim(), otp, 'recovery')
      if (!result.ok) {
        onSetRecoveryMode(false)
        setError(otpErrorMessage(result.errorCode))
      }
    } catch {
      onSetRecoveryMode(false)
      setError('No pudimos verificar el código. Revisa tu conexión e intenta de nuevo.')
    } finally {
      setPending(false)
    }
  }

  async function handleResend() {
    if (cooldown.seconds > 0 || resending) return
    setResending(true)
    setError('')
    try {
      await sendReset(email.trim(), true)
    } catch {
      setError('No pudimos reenviar el código. Revisa tu conexión e intenta de nuevo.')
    } finally {
      setResending(false)
    }
  }

  if (step === 'code') {
    return <div className="auth-flow">
      <p className="secondary-text" role="status">{notice || NEUTRAL_RECOVERY_MESSAGE}</p>
      <p className="meta">Escribe el código que te enviamos o abre el enlace del correo.</p>
      <form className="workflow-card" onSubmit={(event) => void handleVerifyRecovery(event)} noValidate>
        <OtpCodeInput
          value={otp}
          onChange={setOtp}
          disabled={pending}
          invalid={Boolean(error)}
          describedBy={error ? otpErrorId : undefined}
        />
        {error && <p id={otpErrorId} className="field-error" role="alert">{error}</p>}
        <button className="button" type="submit" disabled={pending}>
          {pending ? 'Verificando…' : 'Continuar'}
        </button>
      </form>
      <div className="auth-links">
        <button
          type="button"
          className="auth-link-btn"
          disabled={cooldown.seconds > 0 || resending}
          onClick={() => void handleResend()}
        >
          {cooldown.seconds > 0 ? `Reenviar código (${cooldown.seconds} s)` : resending ? 'Reenviando…' : 'Reenviar código'}
        </button>
        <button
          type="button"
          className="auth-link-btn auth-link-muted"
          onClick={() => { setStep('email'); setError(''); setOtp('') }}
        >
          Cambiar correo
        </button>
      </div>
    </div>
  }

  return <div className="auth-flow">
    <p className="secondary-text">
      Ingresa tu correo electrónico para recibir un código de 6 dígitos o un enlace de recuperación.
    </p>
    <form className="workflow-card" onSubmit={(event) => void handleEmailSubmit(event)} noValidate>
      <div className="field">
        <label htmlFor="forgot-email">Correo electrónico</label>
        <input
          id="forgot-email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          disabled={pending}
          required
        />
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <button className="button" type="submit" disabled={pending}>
        {pending ? 'Enviando código…' : 'Enviar código'}
      </button>
    </form>
    <div className="auth-links">
      <button type="button" className="auth-link-btn auth-link-muted" onClick={onBackSignIn}>
        <Icon name="back" />
        <span>Volver a iniciar sesión</span>
      </button>
    </div>
  </div>
}

export function RecoveryPasswordForm({
  client,
  onDone,
}: {
  client: SupabaseClient
  onDone: () => void
}) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [pending, setPending] = useState(false)
  const [updated, setUpdated] = useState(false)
  const [passwordError, setPasswordError] = useState('')
  const [confirmError, setConfirmError] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!updated) return
    const timer = window.setTimeout(onDone, 1200)
    return () => window.clearTimeout(timer)
  }, [updated, onDone])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setPasswordError('')
    setConfirmError('')
    setError('')

    const issue = validateNewPassword(password, confirm)
    if (issue) {
      if (issue.field === 'next') setPasswordError(issue.message)
      else setConfirmError(issue.message)
      return
    }

    setPending(true)
    try {
      const result = await completePasswordRecovery(client, password)
      if (!result.ok) {
        const mapped = passwordErrorMessage(result.errorCode, 'update')
        if (mapped.field === 'next') setPasswordError(mapped.message)
        else setError(mapped.message)
        return
      }
      setUpdated(true)
    } catch {
      setError('No pudimos actualizar la contraseña. Revisa tu conexión e intenta de nuevo.')
    } finally {
      setPending(false)
    }
  }

  if (updated) {
    return <div className="auth-flow">
      <p className="auth-success-banner" role="status">
        <Icon name="check" />
        <span>Contraseña actualizada</span>
      </p>
      <p className="secondary-text">Entrando a tu taller…</p>
      <button type="button" className="button" onClick={onDone}>
        Entrar al taller
      </button>
    </div>
  }

  return <div className="auth-flow">
    <p className="secondary-text">Elige una contraseña nueva para tu cuenta.</p>
    <form className="workflow-card" onSubmit={(event) => void handleSubmit(event)} noValidate>
      <PasswordInput
        id="recovery-password"
        name="password"
        label="Nueva contraseña"
        value={password}
        onChange={(next) => { setPassword(next); setPasswordError('') }}
        autoComplete="new-password"
        disabled={pending}
        error={passwordError}
      />

      <PasswordStrengthHints password={password} />

      <PasswordInput
        id="recovery-confirm"
        name="confirm"
        label="Confirmar contraseña"
        value={confirm}
        onChange={(next) => { setConfirm(next); setConfirmError('') }}
        autoComplete="new-password"
        disabled={pending}
        error={confirmError}
      />

      {error && <p className="field-error" role="alert">{error}</p>}

      <button className="button" type="submit" disabled={pending}>
        {pending ? 'Guardando contraseña…' : 'Guardar nueva contraseña'}
      </button>
    </form>
  </div>
}
