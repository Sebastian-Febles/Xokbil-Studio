import type { SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

let clientPromise: Promise<SupabaseClient> | undefined

export function loadSupabaseClient() {
  if (!url || !URL.canParse(url) || !/^https?:\/\//i.test(url) || !key?.startsWith('sb_publishable_')) {
    return Promise.reject(new Error('Configuración incompleta'))
  }
  clientPromise ??= import('@supabase/supabase-js')
    .then(({ createClient }) => createClient(url, key, { auth: { detectSessionInUrl: false } }))
  return clientPromise
}
