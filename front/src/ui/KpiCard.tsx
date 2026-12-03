import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { CountUp } from './CountUp'
import { Icon, type IconName } from './visuals'

export function KpiCard({
  label, value, detail, to, icon, index, format,
}: {
  label: string
  /** Con un valor numérico, el número cuenta hasta su valor usando este formato. */
  format?: (value: number) => string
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
    <strong className="kpi-value">
      {typeof value === 'number' ? <CountUp value={value} format={format} delay={200 + (index ?? 0) * 90} /> : value}
    </strong>
    {detail && <span className="meta kpi-detail">{detail}</span>}
  </>
  const style = index === undefined ? undefined : { '--k': index } as CSSProperties
  return to
    ? <Link className="card kpi-card kpi-link" to={to} style={style}>{content}</Link>
    : <article className="card kpi-card" style={style}>{content}</article>
}
