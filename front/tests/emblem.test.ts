import assert from 'node:assert/strict'
import test from 'node:test'
import { EMBLEM_CELLS, EMBLEM_RADIUS, scrollSectionProgress, shouldPlayIntro, showcaseStep } from '../src/domain/emblem.ts'

test('el emblema no repite puntadas y queda dentro de la cuadrícula', () => {
  const keys = new Set(EMBLEM_CELLS.map(({ x, y }) => `${x},${y}`))
  assert.equal(keys.size, EMBLEM_CELLS.length)
  for (const { x, y } of EMBLEM_CELLS) {
    assert.ok(Math.abs(x) <= EMBLEM_RADIUS && Math.abs(y) <= EMBLEM_RADIUS)
  }
})

test('el emblema es simétrico al girarlo 90 grados', () => {
  const kinds = new Map(EMBLEM_CELLS.map(({ x, y, kind }) => [`${x},${y}`, kind]))
  for (const { x, y, kind } of EMBLEM_CELLS) {
    const rx = -y === 0 ? 0 : -y
    assert.equal(kinds.get(`${rx},${x}`), kind, `falta la celda girada de ${x},${y}`)
  }
})

test('la flor y el rombo quedan separados por una línea vacía', () => {
  const flower = EMBLEM_CELLS.filter((cell) => cell.kind !== 'band')
  const band = EMBLEM_CELLS.filter((cell) => cell.kind === 'band')
  const maxFlower = Math.max(...flower.map(({ x, y }) => Math.abs(x) + Math.abs(y)))
  const minBand = Math.min(...band.map(({ x, y }) => Math.abs(x) + Math.abs(y)))
  assert.ok(minBand - maxFlower >= 2)
  assert.ok(flower.some((cell) => cell.kind === 'petal'))
  assert.ok(flower.some((cell) => cell.kind === 'core'))
})

test('el orden de bordado va de 0 a 1 en cada grupo', () => {
  for (const kind of ['band', 'petal', 'core'] as const) {
    const orders = EMBLEM_CELLS.filter((cell) => cell.kind === kind).map((cell) => cell.order)
    assert.equal(Math.min(...orders), 0)
    assert.equal(Math.max(...orders), 1)
  }
})

test('el intro se muestra una sola vez por sesión y nunca con movimiento reducido', () => {
  assert.equal(shouldPlayIntro(false, false), true)
  assert.equal(shouldPlayIntro(true, false), false)
  assert.equal(shouldPlayIntro(false, true), false)
  assert.equal(shouldPlayIntro(true, true), false)
})

test('el avance de la sección del emblema va de 0 a 1 con el scroll', () => {
  assert.equal(scrollSectionProgress(100, 2000, 800), 0)
  assert.equal(scrollSectionProgress(0, 2000, 800), 0)
  assert.equal(scrollSectionProgress(-600, 2000, 800), 0.5)
  assert.equal(scrollSectionProgress(-1200, 2000, 800), 1)
  assert.equal(scrollSectionProgress(-5000, 2000, 800), 1)
  assert.equal(scrollSectionProgress(-10, 500, 800), 1)
})

test('el emblema pasa por centro, pétalos y rombo', () => {
  assert.equal(showcaseStep(0), 0)
  assert.equal(showcaseStep(0.2), 0)
  assert.equal(showcaseStep(0.3), 1)
  assert.equal(showcaseStep(0.7), 2)
  assert.equal(showcaseStep(1), 2)
  assert.equal(showcaseStep(Number.NaN), 0)
})
