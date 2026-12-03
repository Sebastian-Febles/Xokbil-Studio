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
