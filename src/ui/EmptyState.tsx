import { Link } from 'react-router-dom'
import { Icon, type IconName } from './visuals'

export function EmptyState({
  message, detail, action,
}: {
  message: string
  detail?: string
  action?: {
    label: string
    to?: string
    onClick?: () => void
    icon?: IconName
    variant?: 'primary' | 'secondary'
  }
}) {
  const buttonClass = action?.variant === 'secondary' ? 'button button-secondary' : 'button'
  return <div className="empty-state" role="status">
    <p className="empty-state-message">{message}</p>
    {detail && <p className="empty-state-detail">{detail}</p>}
    {action && (action.to
      ? <Link className={buttonClass} to={action.to}>
        {action.icon && <Icon name={action.icon} />}{action.label}
      </Link>
      : <button type="button" className={buttonClass} onClick={action.onClick}>
        {action.icon && <Icon name={action.icon} />}{action.label}
      </button>)}
  </div>
}
