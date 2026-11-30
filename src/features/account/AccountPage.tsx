import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { passwordErrorMessage } from '../../domain/account'
import { Account, type ChangePassword } from './Account'

export function AccountPage({ client, role, workshop }: { client: SupabaseClient; role: string; workshop: string }) {
  const [email, setEmail] = useState<string>()

  useEffect(() => {
    let active = true
    void client.auth.getUser().then(({ data }) => { if (active) setEmail(data.user?.email ?? 'Sin correo') })
    return () => { active = false }
  }, [client])

  // Primero confirma la contraseña actual para que una sesión abierta en otro equipo no baste para cambiarla.
  const change: ChangePassword = async ({ current, next }) => {
    const { data } = await client.auth.getUser()
    const address = data.user?.email
    if (!address) return { field: 'current', message: 'Tu sesión terminó. Vuelve a iniciar sesión.' }
    const verify = await client.auth.signInWithPassword({ email: address, password: current })
    if (verify.error) return passwordErrorMessage(verify.error.code, 'verify')
    const update = await client.auth.updateUser({ password: next })
    if (update.error) return passwordErrorMessage(update.error.code, 'update')
    // Las sesiones abiertas en otros equipos dejan de funcionar; esta sigue activa.
    const others = await client.auth.signOut({ scope: 'others' })
    return { othersClosed: !others.error }
  }

  return <Account email={email} role={role} workshop={workshop} change={change} />
}
