import assert from 'node:assert/strict'
import test from 'node:test'
import { garments, pockets, sleeves } from '../src/domain/orders.ts'
import {
  collarPieces, drawingNumber, dstPlacement, embroideryZones, fabricTone, garmentUnitsPerCm, garmentShape, motifKind,
  motifSpot, pleatPositions, pocketLayout, sleeveShape, stripRepeats, threadTone, zoneArea,
} from '../src/ui/garmentShape.ts'

test('cada manga del configurador tiene su largo y la larga es la de respaldo', () => {
  const wrist = (sleeve: string) => sleeveShape(sleeve).inner[1]
  assert.ok(wrist('Larga') > wrist('Tres cuartos'))
  assert.ok(wrist('Tres cuartos') > wrist('Corta'))
  for (const sleeve of sleeves) assert.match(sleeveShape(sleeve).path, /^M88 54.*Z$/)
  assert.deepEqual(sleeveShape('Otra'), sleeveShape('Larga'))
})

test('la silueta distingue guayabera, guayamisa y filipina', () => {
  const [classic, shirt, filipina] = garments.map((garment) => garmentShape(garment, false))
  assert.equal(classic.slits, true)
  assert.equal(shirt.slits, false)
  assert.ok(shirt.hemCenter > shirt.hemSide, 'la guayamisa lleva faldón curvo')
  assert.equal(filipina.buttons, false, 'la filipina lleva botonadura oculta')
  assert.equal(classic.buttons, true)
  assert.equal(garmentShape('Guayabera tradicional', true).buttons, false, 'la espalda no tiene botones')
  assert.notEqual(garmentShape('Filipina', true).body, filipina.body, 'el escote cambia entre frente y espalda')
})

test('las bolsas siguen la opción elegida', () => {
  assert.deepEqual(pockets.map(pocketLayout), [
    { chest: false, lower: false }, { chest: true, lower: false }, { chest: true, lower: true },
  ])
})

test('el color de la tela sale del nombre y el lino lleva textura', () => {
  assert.equal(fabricTone('Lino flamé').linen, true)
  assert.equal(fabricTone('Algodón blanco').linen, false)
  assert.notEqual(fabricTone('Algodón blanco').fill, fabricTone('Lino natural').fill)
  assert.deepEqual(fabricTone('Popelina'), fabricTone(), 'una tela desconocida usa el color crema')
  assert.equal(fabricTone('Lino personalizado', '#AABBCC').fill, '#AABBCC')
  assert.equal(fabricTone('Lino personalizado', '#AABBCC').linen, true)
})

test('el hilo da color al bordado y el diseño elige su figura', () => {
  assert.notEqual(threadTone('Azul').fill, threadTone('Verde').fill)
  assert.notEqual(threadTone('Marfil').fill, threadTone('Azul').fill)
  assert.equal(threadTone('Hilo personalizado', '#1144AA').fill, '#1144AA')
  assert.equal(motifKind('Greca geométrica'), 'greca')
  assert.equal(motifKind('Colibrí'), 'colibri')
  assert.equal(motifKind('Flor de mayo'), 'flor')
})

test('el bordado aparece solo en la cara donde va', () => {
  assert.ok(motifSpot('left', false))
  assert.equal(motifSpot('left', true), undefined)
  assert.equal(motifSpot('back', false), undefined)
  assert.ok(motifSpot('back', true))
  assert.equal(motifSpot(undefined, false), undefined)
  assert.ok(motifSpot('left', false)!.x > 150 && motifSpot('right', false)!.x < 150,
    'el pecho izquierdo de quien la viste queda a la derecha del dibujo')
})

test('las alforzas se dibujan centradas, separadas y según las medidas', () => {
  assert.deepEqual(pleatPositions(120, 0, .3, .3), [])
  assert.deepEqual(pleatPositions(120, 1, .3, .3), [120])
  const ten = pleatPositions(120, 10, .3, .3)
  assert.equal(ten.length, 10)
  assert.ok(Math.abs((ten[0] + ten[9]) / 2 - 120) < 1e-9, 'el grupo queda centrado')
  ten.slice(1).forEach((x, index) => assert.ok(x - ten[index] >= 2.4 - 1e-9, 'cada alforza se distingue'))
  const wide = pleatPositions(120, 10, 1, 1)
  assert.ok(wide[9] - wide[0] > ten[9] - ten[0], 'alforzas más anchas ocupan más espacio')
  assert.equal(pleatPositions(120, 40, 1, 1).length, 16, 'el dibujo se limita a 16 por grupo')
  assert.ok(pleatPositions(120, 40, 1, 1).every((x) => x >= 105 && x <= 135), 'el grupo no se sale de la prenda')
})

test('los valores inválidos del formulario se dibujan como cero', () => {
  for (const value of ['', 'abc', '-3', 'Infinity']) assert.equal(drawingNumber(value), 0, value)
  assert.equal(drawingNumber('0.4'), .4)
})

test('el DST se coloca a su tamaño real sobre la guayabera', () => {
  const star = dstPlacement({ widthMm: 20.6, heightMm: 20.4 }, 'left', false)
  assert.ok(star && !star.strip)
  assert.ok(Math.abs(star.width - 2.06 * garmentUnitsPerCm) < 1e-9, '2 cm de estrella son 2 cm en la prenda')
  assert.ok(Math.abs(star.x + star.width / 2 - 185) < 1e-9 && Math.abs(star.y + star.height / 2 - 88) < 1e-9, 'centrada en el pecho izquierdo')
  assert.ok(star.focus.size >= 40 && star.focus.x < star.x && star.focus.y < star.y, 'el zoom encuadra el diseño')
  assert.equal(dstPlacement({ widthMm: 20, heightMm: 20 }, 'left', true), undefined, 'el pecho no se ve en la espalda')
  assert.equal(dstPlacement({ widthMm: 20, heightMm: 20 }, undefined, false), undefined)

  const strip = dstPlacement({ widthMm: 46, heightMm: 850.6 }, 'left', false)
  assert.ok(strip?.strip, 'una tira de 85 cm se dibuja como tira')
  assert.equal(strip.x, 160, 'la tira izquierda baja junto a la botonadura')
  assert.equal(strip.y, 77, 'desde el canesú')
  const mirrored = dstPlacement({ widthMm: 46, heightMm: 850.6 }, 'right', false)
  assert.ok(mirrored && Math.abs(mirrored.x + mirrored.width - 140) < 1e-9, 'la tira derecha queda del otro lado de la botonadura')
  const back = dstPlacement({ widthMm: 46, heightMm: 850.6 }, 'back', true)
  assert.ok(back && Math.abs(back.x + back.width / 2 - 150) < 1e-9 && back.y === 92, 'en la espalda va centrada bajo el canesú')
})

const front = { garment: 'Guayabera tradicional', collar: 'Camisero', sleeve: 'Larga', pockets: 'Cuatro bolsas' }

test('las pecheras corren a ambos lados de la botonadura desde el canesú hasta el bajo', () => {
  const [left] = zoneArea('front-left-strip', front, false)!
  const [right] = zoneArea('front-right-strip', front, false)!
  assert.ok(left.x > 150 && right.x + right.width < 150)
  assert.equal(left.x + right.x + right.width, 300)
  assert.equal(left.height, right.height)
  assert.equal(left.horizontal, false)
  assert.equal(right.mirrorOf, 'front-left-strip')
  assert.ok(left.y >= 70 && left.y <= 80)
  assert.ok(left.y + left.height >= garmentShape(front.garment, false).hemSide - 7)
  assert.equal(zoneArea('front-left-strip', front, true), undefined)
})

test('el cuello, los puños y el canesú reciben motivos horizontales en las caras visibles', () => {
  for (const back of [true, false]) {
    const [collar] = zoneArea('collar', front, back)!
    assert.equal(collar.horizontal, true)
    const [left, right] = zoneArea('cuffs', front, back)!
    assert.equal(left.horizontal, true)
    assert.equal(right.horizontal, true)
    assert.equal(left.x + right.x + right.width, 300)
    assert.ok(zoneArea('cuffs', { ...front, sleeve: 'Corta' }, back)![0].y < left.y - 100)
  }
  assert.equal(zoneArea('back-yoke', front, false), undefined)
  assert.equal(zoneArea('back-yoke', front, true)![0].horizontal, true)
  assert.equal(zoneArea('back-center', front, false), undefined)
  assert.equal(zoneArea('back-center', front, true)![0].horizontal, false)
})

test('cada bolsa tiene zona propia y una prenda sin bolsas devuelve una lista vacía', () => {
  assert.equal(zoneArea('pockets', front, false)?.length, 4)
  assert.equal(zoneArea('pockets', { ...front, pockets: 'Dos bolsas' }, false)?.length, 2)
  assert.deepEqual(zoneArea('pockets', { ...front, pockets: 'Sin bolsas' }, false), [])
  assert.equal(zoneArea('pockets', front, true), undefined)
  assert.equal(zoneArea('chest-left', front, true), undefined)
  assert.equal(zoneArea('chest-right', front, true), undefined)
})

test('las zonas visibles están dentro de la cuadrícula original en todas las variantes', () => {
  for (const garment of garments) for (const sleeve of sleeves) for (const back of [false, true]) {
    for (const zone of embroideryZones) {
      for (const area of zoneArea(zone, { ...front, garment, sleeve }, back) ?? []) {
        assert.ok(area.x >= 0 && area.y >= 0 && area.width > 0 && area.height > 0)
        assert.ok(area.x + area.width <= 300 && area.y + area.height <= 300)
      }
    }
  }
})

test('los cuellos se distinguen y la filipina conserva el Mao aunque llegue un cuello anterior', () => {
  assert.notDeepEqual(collarPieces(front.garment, 'Camisero', false), collarPieces(front.garment, 'Francés', false))
  assert.equal(collarPieces(front.garment, 'Mao', false).length, 1)
  assert.deepEqual(collarPieces('Filipina', 'Camisero', false), collarPieces('Filipina', 'Mao', false))
})

test('las repeticiones usan diseños completos y se limitan entre uno y veinte', () => {
  assert.equal(stripRepeats(179, 42), 4)
  assert.equal(stripRepeats(42, 42), 1)
  assert.equal(stripRepeats(10, 42), 1)
  assert.equal(stripRepeats(500, 4), 20)
  for (const invalid of [0, -1, NaN, Infinity]) assert.equal(stripRepeats(120, invalid), 1)
  assert.equal(stripRepeats(NaN, 4), 1)
})
