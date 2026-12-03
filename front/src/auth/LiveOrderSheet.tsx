import { useEffect, useState } from 'react'
import {
  LIVE_SHEET_INTERVAL_MS,
  LIVE_SHEET_REDUCED_STAGE_INDEX,
  LIVE_SHEET_STAGES,
  nextLiveStageIndex,
} from '../domain/presentation'
import { Garment } from '../ui/Garment'

const demoEmbroideries = [
  {
    zone: 'front-left-strip' as const,
    colors: ['#2B6350'],
    repeat: 5,
    mirror: false,
    fallbackDesign: 'Greca',
    fallbackThread: 'Verde monte',
  },
  {
    zone: 'front-right-strip' as const,
    colors: ['#2B6350'],
    repeat: 5,
    mirror: true,
    fallbackDesign: 'Greca',
    fallbackThread: 'Verde monte',
  },
]

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Tarjeta animada que muestra una guayabera real y el avance cíclico de las 6 etapas. */
export function LiveOrderSheet({ compact = false }: { compact?: boolean }) {
  const [stageIndex, setStageIndex] = useState(() => (prefersReducedMotion() ? LIVE_SHEET_REDUCED_STAGE_INDEX : 0))

  useEffect(() => {
    if (prefersReducedMotion()) {
      setStageIndex(LIVE_SHEET_REDUCED_STAGE_INDEX)
      return
    }
    let timer: number | undefined

    function start() {
      if (timer !== undefined || document.hidden) return
      timer = window.setInterval(() => {
        setStageIndex((prev) => nextLiveStageIndex(prev))
      }, LIVE_SHEET_INTERVAL_MS)
    }

    function stop() {
      if (timer !== undefined) {
        window.clearInterval(timer)
        timer = undefined
      }
    }

    function onVisibilityChange() {
      if (document.hidden) stop()
      else start()
    }

    start()
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [])

  const active = LIVE_SHEET_STAGES[stageIndex]

  return <div
    className={`live-sheet${compact ? ' live-sheet-compact' : ''}`}
    aria-label={`Ficha ilustrativa TK-2026-042, Guayabera tradicional talla 40, etapa actual ${active.label}`}
  >
    <div className="live-sheet-head">
      <div className="live-sheet-id">
        <span className="live-sheet-folio">TK-2026-042</span>
        <span className="live-sheet-garment">Guayabera tradicional · Talla 40</span>
      </div>
      <span className="live-sheet-badge" data-stage={active.key}>
        {active.label}
      </span>
    </div>

    <div className="live-sheet-body">
      <div className="live-sheet-preview" aria-hidden="true">
        <Garment
          back={false}
          garment="Guayabera tradicional"
          collar="Camisero"
          sleeve="Corta"
          pockets="4 bolsas"
          frontPleats={10}
          backPleats={0}
          pleatWidth={0.5}
          pleatGap={0.3}
          fabric="Lino blanco"
          fabricColor="#F7F4EC"
          animated={false}
          embroideries={demoEmbroideries}
        />
      </div>

      {!compact && <div className="live-sheet-specs">
        <p className="live-sheet-note">{active.note}</p>
        <dl className="live-sheet-meta">
          <div><dt>Tela</dt><dd>Lino blanco</dd></div>
          <div><dt>Bordado</dt><dd>Ambas pecheras</dd></div>
          <div><dt>Alforzas</dt><dd>10 al frente</dd></div>
        </dl>
      </div>}
    </div>

    <ol className="live-sheet-stages" aria-hidden="true">
      {LIVE_SHEET_STAGES.map((stage, index) => {
        const state = index < stageIndex ? 'done' : index === stageIndex ? 'active' : 'upcoming'
        return <li key={stage.key} className="live-sheet-stage" data-state={state}>
          <span className="live-sheet-dot" />
          <span className="live-sheet-stage-label">{stage.label}</span>
        </li>
      })}
    </ol>
  </div>
}
