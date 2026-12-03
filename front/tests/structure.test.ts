import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const scriptPath = path.resolve(import.meta.dirname, '../../back/scripts/check-structure.mjs')

function runCheck(dir: string) {
  try {
    const stdout = execFileSync(process.execPath, [scriptPath, dir], { encoding: 'utf8', stdio: 'pipe' })
    return { status: 0, output: stdout }
  } catch (failure) {
    const err = failure as { status?: number; stdout?: string; stderr?: string }
    return { status: err.status ?? 1, output: `${err.stdout ?? ''}${err.stderr ?? ''}` }
  }
}

function withTempRepo(files: Record<string, string>, fn: (dir: string) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xokbil-struct-'))
  try {
    for (const [rel, content] of Object.entries(files)) {
      const full = path.join(dir, rel)
      fs.mkdirSync(path.dirname(full), { recursive: true })
      fs.writeFileSync(full, content, 'utf8')
    }
    fn(dir)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

test('check-structure aprueba el repositorio actual', () => {
  const repoRoot = path.resolve(import.meta.dirname, '../..')
  const result = runCheck(repoRoot)
  assert.equal(result.status, 0, result.output)
})

test('check-structure rechaza front importando back', () => {
  withTempRepo({
    'front/src/bad.ts': "import { x } from '../../back/scripts/x.mjs'\nexport const y = x\n",
  }, (dir) => {
    const result = runCheck(dir)
    assert.equal(result.status, 1)
    assert.match(result.output, /front\/src\/bad\.ts:1/)
  })
})

test('check-structure rechaza consultas directas a Supabase en front', () => {
  withTempRepo({
    'front/src/bad.ts': "export const q = (client: any) => client.from('orders').select('*')\n",
  }, (dir) => {
    const result = runCheck(dir)
    assert.equal(result.status, 1)
    assert.match(result.output, /front\/src\/bad\.ts:1/)
  })
})

test('check-structure rechaza import de valor en apis desde front y permite import type de domain', () => {
  withTempRepo({
    'apis/ok.ts': "import type { Order } from '../front/src/domain/orders'\nexport type X = Order\n",
    'apis/badValue.ts': "import { parseCents } from '../front/src/domain/orders'\nexport const x = parseCents('1')\n",
    'apis/badUi.ts': "import type { WorkshopRole } from '../front/src/auth/WorkshopAccess'\nexport type R = WorkshopRole\n",
  }, (dir) => {
    const result = runCheck(dir)
    assert.equal(result.status, 1)
    assert.doesNotMatch(result.output, /apis\/ok\.ts/)
    assert.match(result.output, /apis\/badValue\.ts:1/)
    assert.match(result.output, /apis\/badUi\.ts:1/)
  })
})
