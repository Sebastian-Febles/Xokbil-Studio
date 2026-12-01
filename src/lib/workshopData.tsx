import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'

/** Cliente de Supabase y taller activo que recibe cada página. */
export type DataProps = { client: SupabaseClient; workshop: string }

/** Mensaje de negocio que Supabase devuelve desde sus funciones (validación o permiso). */
export function businessError(failure: unknown) {
  if (!failure || typeof failure !== 'object' || !('code' in failure) || !('message' in failure)) return undefined
  return (failure.code === '22023' || failure.code === '42501') && typeof failure.message === 'string'
    ? failure.message : undefined
}

/** Carga datos del taller, cancela la petición al salir y permite reintentar. */
export function useWorkshopData<T>(client: SupabaseClient, workshop: string,
  load: (client: SupabaseClient, workshop: string, signal: AbortSignal) => Promise<T>) {
  const [data, setData] = useState<T>()
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const request = new AbortController()
    void load(client, workshop, request.signal)
      .then((value) => { if (!request.signal.aborted) setData(value) })
      .catch(() => { if (!request.signal.aborted) setFailed(true) })
      .finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [attempt, client, workshop, load])
  return { data, setData, failed, loading, retry: () => { setFailed(false); setLoading(true); setAttempt((value) => value + 1) } }
}

export function LoadingData({ title, failed = false, retry }: { title: string; failed?: boolean; retry?: () => void }) {
  return <section className="card empty">
    <h1 tabIndex={-1}>{title}</h1>
    {failed ? <>
      <p role="alert">No pudimos consultar Supabase.</p>
      {retry && <button className="button" type="button" onClick={retry}>Reintentar</button>}
    </> : <div className="loading-skeleton" role="status">
      <span aria-hidden="true" />
      <span aria-hidden="true" />
      <span aria-hidden="true" />
      <p className="sr-only">Cargando…</p>
    </div>}
  </section>
}
