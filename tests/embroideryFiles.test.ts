import assert from 'node:assert/strict'
import test from 'node:test'
import {
  checkEmbroideryFile, dstDownloadName, embroideryFileLimit, embroideryFilePath, isDstHeader,
} from '../src/domain/embroideryFiles.ts'

const file = (name: string, type = '', size = 1024) => ({ name, type, size })

test('la imagen de referencia acepta PNG, JPG y WebP', () => {
  assert.deepEqual(checkEmbroideryFile('reference', file('colibri.png', 'image/png')), { extension: 'png', contentType: 'image/png' })
  assert.deepEqual(checkEmbroideryFile('reference', file('foto.JPEG', 'image/jpeg')), { extension: 'jpg', contentType: 'image/jpeg' })
  assert.deepEqual(checkEmbroideryFile('reference', file('greca.webp')), { extension: 'webp', contentType: 'image/webp' },
    'sin tipo del navegador se usa la extensión')
  for (const bad of [file('diseno.gif', 'image/gif'), file('diseno.svg', 'image/svg+xml'), file('diseno.pdf', 'application/pdf')]) {
    assert.ok('message' in checkEmbroideryFile('reference', bad), bad.name)
  }
})

test('el archivo de bordado debe ser .DST y se guarda como binario', () => {
  assert.deepEqual(checkEmbroideryFile('dst', file('COLIBRI.DST')), { extension: 'dst', contentType: 'application/octet-stream' })
  assert.ok('message' in checkEmbroideryFile('dst', file('colibri.pes')))
  assert.ok('message' in checkEmbroideryFile('dst', file('colibri.dst.exe')))
})

test('se rechazan archivos vacíos o de más de 5 MB', () => {
  assert.ok('message' in checkEmbroideryFile('dst', file('a.dst', '', 0)))
  assert.ok('message' in checkEmbroideryFile('reference', file('a.png', 'image/png', embroideryFileLimit + 1)))
  assert.ok(!('message' in checkEmbroideryFile('reference', file('a.png', 'image/png', embroideryFileLimit))))
})

test('el encabezado Tajima empieza con LA:', () => {
  assert.equal(isDstHeader('LA:COLIBRI   '), true)
  assert.equal(isDstHeader('PK\u0003\u0004'), false)
  assert.equal(isDstHeader(''), false)
})

test('la ruta sigue el formato que exigen las políticas de Storage', () => {
  const workshop = 'a6100000-0000-4000-8000-000000000001'
  const design = 'a6200000-0000-4000-8000-000000000001'
  const pattern = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/(reference\.(png|jpg|webp)|design\.dst)$/
  for (const path of [embroideryFilePath(workshop, design, 'reference', 'png'), embroideryFilePath(workshop, design, 'dst', 'dst')]) {
    assert.match(path, pattern)
  }
  assert.equal(embroideryFilePath(workshop, design, 'dst', 'dst'), `${workshop}/${design}/design.dst`)
})

test('el .DST se descarga con la clave del bordado', () => {
  assert.equal(dstDownloadName('hummingbird'), 'hummingbird.dst')
  assert.equal(dstDownloadName(' Greca / 2 '), 'Greca-2.dst')
  assert.equal(dstDownloadName('///'), 'bordado.dst')
})
