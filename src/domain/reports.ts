// src/domain/reports.ts
export type AgingBucket = '0-15' | '16-30' | '31+'
const dayMs = 86_400_000

/** Fecha de calendario local convertida a un ordinal UTC, sin depender de la zona del equipo. */
function toDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new RangeError('Usa una fecha YYYY-MM-DD.')
  const date = new Date(value + 'T00:00:00Z')
  const time = date.getTime()
  if (!Number.isFinite(time) || date.toISOString().slice(0, 10) !== value) {
    throw new RangeError('Fecha inválida.')
  }
  return time / dayMs
}

export function agingBucket(fecha: string, hoy: string): AgingBucket {
  const age = toDay(hoy) - toDay(fecha)
  if (age < 0) throw new RangeError('La fecha de confirmación supera el cierre del periodo.')
  return age <= 15 ? '0-15' : age <= 30 ? '16-30' : '31+'
}
