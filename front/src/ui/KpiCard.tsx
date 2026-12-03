import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { Icon, type IconName } from './visuals'

export function KpiCard({
  label, value, detail, to, icon, index,
}: {
  label: string
  icon?: IconName
  /** Posición en la cuadrícula, para escalonar la entrada. */
  index?: number
  value: string | number
  detail?: string
  to?: string
}) {
  const content = <>
    <span className="kpi-head">
      {icon && <span className="kpi-icon"><Icon name={icon} /></span>}
      <span className="kpi-label">{label}</span>
      {to && <span className="kpi-arrow"><Icon name="arrow" /></span>}
    </span>
    <strong className="kpi-value">{value}</strong>
    {detail && <span className="meta kpi-detail">{detail}</span>}
  </>
  const style = index === undefined ? undefined : { '--k': index } as CSSProperties
  return to
    ? <Link className="card kpi-card kpi-link" to={to} style={style}>{content}</Link>
    : <article className="card kpi-card" style={style}>{content}</article>
}
