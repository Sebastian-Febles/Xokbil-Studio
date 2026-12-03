import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Greca, StitchLine } from '../ui/visuals'
import { XokbilEmblem } from '../ui/XokbilEmblem'

const NAME = 'XOKBIL STUDIO'
/** Momento en que el telón se levanta y empieza a verse la presentación. */
const LIFT_AT_MS = 2900
/** Duración del telón; coincide con la animación landing-intro-lift en styles.css. */
const LIFT_DURATION_MS = 650

/**
 * Intro de marca: el emblema se borda puntada por puntada, gira a su lugar,
 * aparece "XOKBIL STUDIO" letra por letra y el telón se levanta.
 * Se salta con un clic, tocando la pantalla, Escape, Enter o el botón "Saltar intro".
 */
export function LandingIntro({ onReveal, onDone }: { onReveal: () => void; onDone: () => void }) {
  const stageRef = useRef<HTMLDivElement>(null)
  const markRef = useRef<HTMLDivElement>(null)
  const [lifting, setLifting] = useState(false)
  const revealRef = useRef(onReveal)
  const doneRef = useRef(onDone)
  revealRef.current = onReveal
  doneRef.current = onDone

  // El emblema arranca centrado en la pantalla y luego se desliza a su lugar junto al nombre.
  useLayoutEffect(() => {
    // offsetLeft/offsetTop ignoran transformaciones, así que la medida no cambia mientras anima.
    function measure() {
      const stage = stageRef.current
      const mark = markRef.current
      if (!stage || !mark) return
      const dx = stage.clientWidth / 2 - (mark.offsetLeft + mark.offsetWidth / 2)
      const dy = stage.clientHeight / 2 - (mark.offsetTop + mark.offsetHeight / 2)
      stage.style.setProperty('--intro-dx', `${Math.round(dx)}px`)
      stage.style.setProperty('--intro-dy', `${Math.round(dy)}px`)
    }
    measure()
    let cancelled = false
    document.fonts?.ready.then(() => { if (!cancelled) measure() }).catch(() => {})
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    const root = document.documentElement
    const previous = root.style.overflow
    root.style.overflow = 'hidden'
    const timer = window.setTimeout(() => setLifting(true), LIFT_AT_MS)
    return () => {
      window.clearTimeout(timer)
      root.style.overflow = previous
    }
  }, [])

  useEffect(() => {
    if (!lifting) return
    document.documentElement.style.overflow = ''
    revealRef.current()
    const timer = window.setTimeout(() => doneRef.current(), LIFT_DURATION_MS)
    return () => window.clearTimeout(timer)
  }, [lifting])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        setLifting(true)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  return <div
    className="landing-intro"
    data-lifting={lifting ? 'true' : undefined}
    onClick={() => setLifting(true)}
  >
    <p className="sr-only">Xokbil Studio, hecho para Tekit, Yucatán.</p>
    <div className="landing-intro-stage" ref={stageRef} aria-hidden="true">
      <div className="landing-intro-mark" ref={markRef}>
        <div className="landing-intro-spin">
          <XokbilEmblem stitch />
        </div>
      </div>
      <div className="landing-intro-word">
        <span className="landing-intro-name">
          {[...NAME].map((letter, index) => <span
            key={index}
            className={letter === ' ' ? 'landing-intro-space' : 'landing-intro-letter'}
            style={{ '--i': index } as CSSProperties}
          >
            {letter === ' ' ? ' ' : letter}
          </span>)}
        </span>
        <StitchLine
          className="landing-intro-thread"
          viewBox="0 0 240 8"
          d="M2 4 H238"
          strokeWidth={2}
          dash="2.4 1.6"
          preserveAspectRatio="none"
        />
        <span className="landing-intro-tag">Hecho para Tekit, Yucatán</span>
      </div>
    </div>
    <Greca className="landing-intro-greca" />
    <button
      type="button"
      className="landing-intro-skip"
      onClick={(event) => { event.stopPropagation(); setLifting(true) }}
    >
      Saltar intro
    </button>
  </div>
}
