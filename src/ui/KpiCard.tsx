import { Link } from 'react-router-dom'

export function KpiCard({
  label, value, detail, to,
}: {
  label: string
  value: string | number
  detail?: string
  to?: string
}) {
  const content = <>
    <span className="kpi-label">{label}</span>
    <strong className="kpi-value">{value}</strong>
    {detail && <span className="meta kpi-detail">{detail}</span>}
  </>
  return to
    ? <Link className="card kpi-card kpi-link" to={to}>{content}</Link>
    : <article className="card kpi-card">{content}</article>
}
