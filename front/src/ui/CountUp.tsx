import { useEffect, useRef, useState } from 'react'
import { animatedValue } from '../domain/presentation'
import { prefersReducedMotion, useInView } from './useInView'

const integer = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 })

/**
 * Número que cuenta hasta su valor cuando aparece en pantalla y vuelve a contar si el valor cambia.
 * Los lectores de pantalla reciben solo el valor final.
 */
export function CountUp({
  value, format = (n) => integer.format(n), duration = 1100, delay = 0,
}: {
  value: number
  format?: (value: number) => string
  duration?: number
  delay?: number
}) {
  const { ref, visible } = useInView<HTMLSpanElement>(0.3)
  const [display, setDisplay] = useState(() => (prefersReducedMotion() ? value : 0))
  const shown = useRef(display)

  useEffect(() => {
    if (!visible) return
    if (prefersReducedMotion()) {
      shown.current = value
      setDisplay(value)
      return
    }
    const from = shown.current
    let frame = 0
    const timer = window.setTimeout(() => {
      const start = performance.now()
      const tick = (now: number) => {
        const next = animatedValue(from, value, (now - start) / duration)
        shown.current = next
        setDisplay(next)
        if (next !== value) frame = window.requestAnimationFrame(tick)
      }
      frame = window.requestAnimationFrame(tick)
    }, from === 0 ? delay : 0)
    return () => {
      window.clearTimeout(timer)
      window.cancelAnimationFrame(frame)
    }
  }, [visible, value, duration, delay])

  return <span ref={ref} className="count-up">
    <span className="sr-only">{format(value)}</span>
    <span aria-hidden="true">{format(display)}</span>
  </span>
}
