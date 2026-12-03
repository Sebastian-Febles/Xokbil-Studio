import { useEffect, useRef, useState } from 'react'
import { scrollSectionProgress, showcaseStep } from '../domain/emblem'
import { XokbilEmblem } from '../ui/XokbilEmblem'

const steps = [
  {
    part: 'El centro',
    title: 'Todo empieza en un punto',
    detail: 'En el punto de cruz se cuenta el primer hilo. En Xokbil ese punto es el folio: un solo número une cotización, pago, producción y entrega.',
  },
  {
    part: 'Los pétalos',
    title: 'El trabajo se abre por etapas',
    detail: 'Corte, bordado, armado y planchado avanzan cada uno a su ritmo, a cargo de quien los hace, sin perder el hilo del pedido.',
  },
  {
    part: 'El rombo',
    title: 'El taller completo lo cierra',
    detail: 'Administración, Mostrador y Producción rodean cada prenda: cada quien ve lo suyo y la guayabera llega completa a su dueño.',
  },
] as const

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Sección fija: mientras se recorre con el scroll, el emblema se borda puntada por puntada
 * (centro, pétalos y rombo) y el texto de cada momento se ilumina.
 */
export function EmblemShowcase() {
  const sectionRef = useRef<HTMLElement>(null)
  const stickyRef = useRef<HTMLDivElement>(null)
  const [reduced] = useState(prefersReducedMotion)
  const [step, setStep] = useState<0 | 1 | 2>(reduced ? 2 : 0)

  useEffect(() => {
    const section = sectionRef.current
    const sticky = stickyRef.current
    if (!section || !sticky) return
    if (reduced) {
      section.style.setProperty('--p', '1')
      return
    }
    let frame = 0
    function update() {
      frame = 0
      if (!section || !sticky) return
      const stickyTop = parseFloat(getComputedStyle(sticky).top) || 0
      const box = section.getBoundingClientRect()
      const progress = scrollSectionProgress(box.top - stickyTop, box.height, sticky.offsetHeight)
      section.style.setProperty('--p', progress.toFixed(4))
      setStep(showcaseStep(progress))
    }
    function schedule() {
      if (!frame) frame = window.requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      window.cancelAnimationFrame(frame)
    }
  }, [reduced])

  return <section
    ref={sectionRef}
    className="emblem-showcase"
    aria-labelledby="emblem-showcase-title"
    data-static={reduced ? 'true' : undefined}
  >
    <div ref={stickyRef} className="emblem-showcase-sticky">
      <div className="landing-container emblem-showcase-grid">
        <div className="emblem-showcase-art" aria-hidden="true">
          <span className="emblem-showcase-halo" />
          <XokbilEmblem />
        </div>

        <div className="emblem-showcase-copy">
          <p className="landing-kicker">Puntada por puntada</p>
          <h2 id="emblem-showcase-title" className="landing-heading emblem-showcase-title">
            Así se borda un <em>pedido</em> en Xokbil
          </h2>
          <ol className="emblem-showcase-steps">
            {steps.map((item, index) => <li
              key={item.part}
              className="emblem-showcase-step"
              data-active={reduced || index === step ? 'true' : undefined}
              data-done={!reduced && index < step ? 'true' : undefined}
            >
              <span className="emblem-showcase-dot" aria-hidden="true">{index + 1}</span>
              <div>
                <p className="emblem-showcase-part">{item.part}</p>
                <h3>{item.title}</h3>
                <div className="emblem-showcase-detail-wrap">
                  <p className="emblem-showcase-detail">{item.detail}</p>
                </div>
              </div>
            </li>)}
          </ol>
        </div>
      </div>
    </div>
  </section>
}
