// Reglas puras de la presentación pública, la ficha viva y la activación del acceso con Google.

export type LiveSheetStage = {
  readonly key: 'pending' | 'cutting' | 'embroidery' | 'assembly' | 'ready' | 'delivered'
  readonly label: string
  readonly note: string
}

export const LIVE_SHEET_STAGES: readonly LiveSheetStage[] = [
  { key: 'pending', label: 'Pendiente', note: 'Pedido confirmado con anticipo' },
  { key: 'cutting', label: 'En corte', note: 'Trazo y corte en lino blanco' },
  { key: 'embroidery', label: 'En bordado', note: 'Pecheras en hilo verde monte' },
  { key: 'assembly', label: 'En armado', note: 'Alforzas, cuello camisero y bolsas' },
  { key: 'ready', label: 'Listo', note: 'Planchado y revisión de entrega' },
  { key: 'delivered', label: 'Entregado', note: 'Saldo liquidado en mostrador' },
]

export const LIVE_SHEET_INTERVAL_MS = 2200
export const LIVE_SHEET_REDUCED_STAGE_INDEX = 2

/** Avanza de forma cíclica por las 6 etapas de la ficha viva. */
export function nextLiveStageIndex(current: number, total = LIVE_SHEET_STAGES.length): number {
  if (!Number.isFinite(total) || total <= 0) return 0
  const size = Math.floor(total)
  if (!Number.isFinite(current) || current < 0) return 0
  return (Math.floor(current) + 1) % size
}

export type ProductMetric = {
  readonly value: number
  readonly label: string
}

/** Cifras reales de la aplicación, sin estadísticas ni clientes inventados. */
export const PRODUCT_METRICS: readonly ProductMetric[] = [
  { value: 6, label: 'etapas de producción' },
  { value: 9, label: 'zonas de bordado' },
  { value: 3, label: 'roles con permisos' },
  { value: 1, label: 'folio de la cotización a la entrega' },
]

/** Formatea un contador animado con curva suave ease-out cúbica entre 0 y 1. */
export function formatAnimatedCount(target: number, progress: number): string {
  const safeTarget = Number.isFinite(target) ? Math.max(0, Math.round(target)) : 0
  if (!Number.isFinite(progress) || progress <= 0) return '0'
  if (progress >= 1) return safeTarget.toLocaleString('es-MX')
  const eased = 1 - (1 - progress) ** 3
  return Math.round(safeTarget * eased).toLocaleString('es-MX')
}

/** Valor intermedio de un número que cuenta de "from" a "to" con desaceleración (cúbica de salida). */
export function animatedValue(from: number, to: number, progress: number): number {
  const start = Number.isFinite(from) ? from : 0
  const end = Number.isFinite(to) ? to : 0
  if (!Number.isFinite(progress) || progress <= 0) return start
  if (progress >= 1) return end
  return start + (end - start) * (1 - (1 - progress) ** 3)
}

/** El botón de Google aparece únicamente cuando VITE_GOOGLE_AUTH está explícitamente en "true". */
export function isGoogleAuthEnabled(env: { readonly VITE_GOOGLE_AUTH?: string } | undefined): boolean {
  return env?.VITE_GOOGLE_AUTH === 'true'
}
