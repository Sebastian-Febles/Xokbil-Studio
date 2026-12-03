import { useEffect, useState } from 'react'
import { Icon, type IconName } from './visuals'

export type ThemePreference = 'system' | 'light' | 'dark'

const storageKey = 'xokbil-tema'
const themeOrder: readonly ThemePreference[] = ['system', 'light', 'dark']
const themeMeta: Record<ThemePreference, { icon: IconName; label: string }> = {
  system: { icon: 'monitor', label: 'Tema: sistema. Cambiar a claro' },
  light: { icon: 'sun', label: 'Tema: claro. Cambiar a oscuro' },
  dark: { icon: 'moon', label: 'Tema: oscuro. Cambiar a sistema' },
}

function readPreference(): ThemePreference {
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved
  } catch { /* Sin almacenamiento persistente, sigue la preferencia del sistema. */ }
  return 'system'
}

function applyTheme(preference: ThemePreference) {
  const prefersDark = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-color-scheme: dark)').matches
  const effective = preference === 'dark' || (preference === 'system' && prefersDark) ? 'dark' : 'light'
  document.documentElement.dataset.theme = effective
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', effective === 'dark' ? '#0C0E0F' : '#F6F4EF')
}

export function ThemeToggle() {
  const [preference, setPreference] = useState<ThemePreference>(readPreference)

  useEffect(() => {
    applyTheme(preference)
    if (preference !== 'system' || typeof window.matchMedia !== 'function') return
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyTheme('system')
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [preference])

  function cycle() {
    const next = themeOrder[(themeOrder.indexOf(preference) + 1) % themeOrder.length]
    setPreference(next)
    try { localStorage.setItem(storageKey, next) } catch { /* Conserva el cambio durante la sesión actual. */ }
  }

  const { icon, label } = themeMeta[preference]
  return <button type="button" className="button button-icon theme-toggle" onClick={cycle} aria-label={label} title={label}>
    <Icon name={icon} />
  </button>
}
