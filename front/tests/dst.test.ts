import assert from 'node:assert/strict'
import test from 'node:test'
import { decodeDstRecord, dstSvg, formatDstSize, parseDst } from '../src/domain/dst.ts'

type Move = [dx: number, dy: number, kind?: 'stitch' | 'jump' | 'color']

/** Codifica un desplazamiento en ternario balanceado, como lo hace el formato Tajima. */
function digits(value: number) {
  const result: number[] = []
  let rest = value
  for (let i = 0; i < 5; i += 1) {
    const r = ((rest % 3) + 3) % 3
    const digit = r === 2 ? -1 : r
    result.push(digit)
    rest = (rest - digit) / 3
  }
  return result
}

function encode([dx, dy, kind = 'stitch']: Move) {
  const bytes = [0, 0, 0x03]
  const xBits = [[0, 0, 1], [1, 0, 3], [0, 2, 9], [1, 2, 27], [2, 2, 81]] as const // [byte, bit de +, peso]
  const yBits = [[0, 7, 1], [1, 7, 3], [0, 5, 9], [1, 5, 27], [2, 5, 81]] as const
  digits(dx).forEach((digit, i) => {
    const [byte, plus] = xBits[i]
    if (digit === 1) bytes[byte] |= 1 << plus
    if (digit === -1) bytes[byte] |= 1 << (plus + 1)
  })
  digits(dy).forEach((digit, i) => {
    const [byte, plus] = yBits[i]
    if (digit === 1) bytes[byte] |= 1 << plus
    if (digit === -1) bytes[byte] |= 1 << (plus - 1)
  })
  if (kind === 'jump') bytes[2] |= 0x80
  if (kind === 'color') bytes[2] |= 0xc0
  return bytes
}

function dstFile(label: string, moves: Move[], end = true) {
  const header = `LA:${label.padEnd(16)}\rST:${String(moves.length).padStart(7)}\r`.padEnd(512, ' ')
  const body = moves.flatMap(encode)
  return new Uint8Array([...Array.from(header, (char) => char.charCodeAt(0)), ...body, ...(end ? [0, 0, 0xf3] : [])])
}

test('cada registro se decodifica en el desplazamiento y el tipo correctos', () => {
  for (const dx of [-121, -81, -40, -1, 0, 1, 13, 80, 121]) {
    for (const dy of [-121, -27, 0, 5, 121]) {
      const [b0, b1, b2] = encode([dx, dy])
      assert.deepEqual(decodeDstRecord(b0, b1, b2), { dx, dy, kind: 'stitch' })
    }
  }
  assert.equal(decodeDstRecord(...(encode([10, 0, 'jump']) as [number, number, number])).kind, 'jump')
  assert.equal(decodeDstRecord(...(encode([0, 0, 'color']) as [number, number, number])).kind, 'color')
  assert.equal(decodeDstRecord(0, 0, 0xf3).kind, 'end')
})

test('los cambios de hilo separan el diseño en bloques de color', () => {
  const design = parseDst(dstFile('TIRA', [
    [10, 0], [10, 0], [0, 20, 'jump'], [10, 0], // bloque 1: 3 puntadas en 2 tramos
    [0, 0, 'color'], [0, 10], [0, 10], // bloque 2: 2 puntadas
    [0, 0, 'color'], [-5, 0], // bloque 3: 1 puntada
  ]))
  assert.ok(!('message' in design))
  assert.equal(design.label, 'TIRA')
  assert.deepEqual([design.stitches, design.jumps, design.colorChanges], [6, 1, 2])
  assert.deepEqual(design.blocks.map(({ stitches, segments }) => [stitches, segments.length]), [[3, 2], [2, 1], [1, 1]])
  assert.deepEqual(design.bounds, { minX: 0, minY: 0, maxX: 30, maxY: 40 })
  assert.equal(design.widthMm, 3)
  assert.equal(design.heightMm, 4)
})

test('un cambio de hilo sin puntadas no crea un bloque vacío', () => {
  const design = parseDst(dstFile('X', [[5, 5], [0, 0, 'color'], [0, 0, 'color'], [5, 5], [0, 0, 'color']]))
  assert.ok(!('message' in design))
  assert.equal(design.blocks.length, 2)
  assert.equal(design.colorChanges, 3)
})

test('se rechazan archivos que no son bordados Tajima', () => {
  assert.ok('message' in parseDst(new Uint8Array(100)))
  const notDst = dstFile('X', [[1, 1]])
  notDst[0] = 'P'.charCodeAt(0)
  assert.ok('message' in parseDst(notDst))
  assert.ok('message' in parseDst(dstFile('VACIO', [[10, 0, 'jump']])), 'sin puntadas')
  assert.ok(!('message' in parseDst(dstFile('SINFIN', [[3, 3]], false))), 'el fin del archivo también termina el diseño')
})

test('la vista SVG invierte el eje y y recorta las tiras largas', () => {
  const square = parseDst(dstFile('C', [[100, 0], [0, 100]]))
  assert.ok(!('message' in square))
  const svg = dstSvg(square, 10)
  assert.equal(svg.viewBox, '0 0 120 120')
  assert.equal(svg.paths[0], 'M10 110L110 110L110 10')
  assert.equal(svg.cropped, false)

  const strip = parseDst(dstFile('T', Array.from({ length: 80 }, (): Move => [0, 100])))
  assert.ok(!('message' in strip))
  assert.equal(formatDstSize(strip), '0 × 80 cm')
  const long = dstSvg(strip, 0)
  assert.equal(long.cropped, true)
  assert.equal(long.viewBox, '0 0 0 600')
})
