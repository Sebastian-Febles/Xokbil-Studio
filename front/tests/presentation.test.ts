import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatAnimatedCount,
  isGoogleAuthEnabled,
  LIVE_SHEET_STAGES,
  nextLiveStageIndex,
  PRODUCT_METRICS,
} from '../src/domain/presentation.ts'

test('la ficha viva avanza cíclicamente por las 6 etapas y vuelve a empezar', () => {
  assert.equal(LIVE_SHEET_STAGES.length, 6)
  assert.equal(nextLiveStageIndex(0), 1)
  assert.equal(nextLiveStageIndex(1), 2)
  assert.equal(nextLiveStageIndex(2), 3)
  assert.equal(nextLiveStageIndex(3), 4)
  assert.equal(nextLiveStageIndex(4), 5)
  assert.equal(nextLiveStageIndex(5), 0)
  assert.equal(nextLiveStageIndex(-1), 0)
  assert.equal(nextLiveStageIndex(Number.NaN), 0)
})

test('formatAnimatedCount formatea progreso inicial, intermedio y final de contadores', () => {
  assert.equal(formatAnimatedCount(6, 0), '0')
  assert.equal(formatAnimatedCount(6, -0.5), '0')
  assert.equal(formatAnimatedCount(6, 1), '6')
  assert.equal(formatAnimatedCount(9, 1.5), '9')
  assert.equal(formatAnimatedCount(1, 0.5), '1')
  assert.equal(formatAnimatedCount(1000, 1), (1000).toLocaleString('es-MX'))
  const mid = Number(formatAnimatedCount(100, 0.5))
  assert.ok(mid > 50 && mid < 100, 'la curva ease-out acelera al principio')
  assert.equal(PRODUCT_METRICS.length, 4)
})

test('isGoogleAuthEnabled solo activa Google cuando VITE_GOOGLE_AUTH es exactamente "true"', () => {
  assert.equal(isGoogleAuthEnabled({ VITE_GOOGLE_AUTH: 'true' }), true)
  assert.equal(isGoogleAuthEnabled({ VITE_GOOGLE_AUTH: 'false' }), false)
  assert.equal(isGoogleAuthEnabled({ VITE_GOOGLE_AUTH: 'TRUE' }), false)
  assert.equal(isGoogleAuthEnabled({ VITE_GOOGLE_AUTH: '1' }), false)
  assert.equal(isGoogleAuthEnabled({ VITE_GOOGLE_AUTH: '' }), false)
  assert.equal(isGoogleAuthEnabled({}), false)
  assert.equal(isGoogleAuthEnabled(undefined), false)
})

test('animatedValue cuenta de un valor a otro y termina exacto', async () => {
  const { animatedValue } = await import('../src/domain/presentation.ts')
  assert.equal(animatedValue(0, 100, 0), 0)
  assert.equal(animatedValue(0, 100, 1), 100)
  assert.equal(animatedValue(0, 100, 2), 100)
  assert.equal(animatedValue(0, 100, 0.5), 87.5)
  assert.equal(animatedValue(50, -50, 1), -50)
  assert.equal(animatedValue(Number.NaN, 10, 1), 10)
  assert.equal(animatedValue(5, 10, Number.NaN), 5)
})
