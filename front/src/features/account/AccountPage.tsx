import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadCurrentUserEmail, updateCurrentUserPassword } from '../../../../apis/auth'
import { passwordErrorMessage } from '../../domain/account'
import { Account, type ChangePassword } from './Account'

export function AccountPage({ client, role, workshop }: { client: SupabaseClient; role: string; workshop: string }) {
  const [email, setEmail] = useState<string>()

  useEffect(() => {
    let active = true
    void loadCurrentUserEmail(client).then((value) => { if (active) setEmail(value) })
    return () => { active = false }
  }, [client])

  // Primero confirma la contraseña actual para que una sesión abierta en otro equipo no baste para cambiarla.
  const change: ChangePassword = async ({ current, next }) => {
    const result = await updateCurrentUserPassword(client, current, next)
    if (!result.ok) {
      if (result.step === 'session') {
        return { field: 'current', message: 'Tu sesión terminó. Vuelve a iniciar sesión.' }
      }
      return passwordErrorMessage(result.code, result.step)
    }
    return { othersClosed: result.othersClosed }
  }

  return <Account email={email} role={role} workshop={workshop} change={change} />
}
