import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react'
import { cleanOtpCode, OTP_LENGTH } from '../domain/account'

type OtpCodeInputProps = {
  value: string
  onChange: (next: string) => void
  disabled?: boolean
  invalid?: boolean
  describedBy?: string
}

/** Seis cuadros numéricos accesibles para códigos OTP; acepta pegar el código completo. */
export function OtpCodeInput({
  value, onChange, disabled = false, invalid = false, describedBy,
}: OtpCodeInputProps) {
  const refs = useRef<(HTMLInputElement | null)[]>([])
  const digits = Array.from({ length: OTP_LENGTH }, (_, index) => value[index] ?? '')

  function focusBox(index: number) {
    const clamped = Math.max(0, Math.min(OTP_LENGTH - 1, index))
    refs.current[clamped]?.focus()
    refs.current[clamped]?.select()
  }

  function applyChunk(index: number, raw: string) {
    const clean = cleanOtpCode(raw)
    if (!clean) {
      const next = [...digits]
      next[index] = ''
      onChange(next.join(''))
      return
    }
    if (clean.length > 1) {
      const merged = cleanOtpCode(digits.slice(0, index).join('') + clean)
      onChange(merged)
      focusBox(Math.min(index + clean.length, OTP_LENGTH - 1))
      return
    }
    const next = [...digits]
    next[index] = clean
    onChange(next.join(''))
    if (index < OTP_LENGTH - 1) focusBox(index + 1)
  }

  function onKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Backspace') {
      if (digits[index]) {
        event.preventDefault()
        const next = [...digits]
        next[index] = ''
        onChange(next.join(''))
      } else if (index > 0) {
        event.preventDefault()
        const next = [...digits]
        next[index - 1] = ''
        onChange(next.join(''))
        focusBox(index - 1)
      }
      return
    }
    if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault()
      focusBox(index - 1)
    } else if (event.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      event.preventDefault()
      focusBox(index + 1)
    }
  }

  function onPaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = cleanOtpCode(event.clipboardData.getData('text'))
    if (!pasted) return
    event.preventDefault()
    onChange(pasted)
    focusBox(Math.min(pasted.length, OTP_LENGTH - 1))
  }

  return <div className="otp-grid" role="group" aria-label="Código de verificación de 6 dígitos">
    {digits.map((digit, index) => (
      <input
        key={index}
        ref={(node) => { refs.current[index] = node }}
        className="otp-box"
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete={index === 0 ? 'one-time-code' : 'off'}
        aria-label={`Dígito ${index + 1} de ${OTP_LENGTH}`}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        maxLength={OTP_LENGTH}
        disabled={disabled}
        value={digit}
        onChange={(event) => applyChunk(index, event.target.value)}
        onKeyDown={(event) => onKeyDown(index, event)}
        onPaste={onPaste}
        onFocus={(event) => event.currentTarget.select()}
      />
    ))}
  </div>
}
