import { useLayoutEffect, useState, type RefObject } from 'react'

export type FloatingAlign = 'end' | 'start'

/**
 * Alinea un menú flotante al lado donde cabe. Por defecto se abre hacia la izquierda desde el borde derecho
 * del botón (`end`); si así se sale por la izquierda de la pantalla, se abre hacia la derecha (`start`).
 */
export function useFloatingAlign(ref: RefObject<HTMLElement | null>, open: boolean, margin = 8): FloatingAlign {
  const [align, setAlign] = useState<FloatingAlign>('end')

  useLayoutEffect(() => {
    if (!open) {
      setAlign('end')
      return
    }
    const element = ref.current
    if (!element) return
    const anchor = element.offsetParent instanceof HTMLElement ? element.offsetParent.getBoundingClientRect() : undefined
    if (!anchor) return
    const width = element.offsetWidth
    const viewport = document.documentElement.clientWidth
    // Con `end` el menú termina en el borde derecho del ancla; con `start` empieza en su borde izquierdo.
    const fitsEnd = anchor.right - width >= margin
    const fitsStart = anchor.left + width <= viewport - margin
    setAlign(fitsEnd || !fitsStart ? 'end' : 'start')
  }, [ref, open, margin])

  return align
}
