import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'])
const IGNORED_DIRS = new Set(['node_modules', 'dist', '.git', '.temp'])

/**
 * Elimina comentarios (// y /* ... *\/) preservando los saltos de línea
 * para mantener exactos los números de línea al reportar infracciones.
 */
function stripComments(source) {
  let out = ''
  let i = 0
  let inSingle = false
  let inDouble = false
  let inTemplate = false

  while (i < source.length) {
    const ch = source[i]
    const next = source[i + 1]

    if (inSingle) {
      out += ch
      if (ch === '\\' && next !== undefined) { out += next; i += 2; continue }
      if (ch === "'") inSingle = false
      i++
      continue
    }
    if (inDouble) {
      out += ch
      if (ch === '\\' && next !== undefined) { out += next; i += 2; continue }
      if (ch === '"') inDouble = false
      i++
      continue
    }
    if (inTemplate) {
      out += ch
      if (ch === '\\' && next !== undefined) { out += next; i += 2; continue }
      if (ch === '`') inTemplate = false
      i++
      continue
    }

    if (ch === '/' && next === '/') {
      i += 2
      while (i < source.length && source[i] !== '\n') i++
      continue
    }
    if (ch === '/' && next === '*') {
      i += 2
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') out += '\n'
        i++
      }
      i += 2
      continue
    }

    if (ch === "'") inSingle = true
    else if (ch === '"') inDouble = true
    else if (ch === '`') inTemplate = true

    out += ch
    i++
  }
  return out
}

function lineNumberAt(text, index) {
  let line = 1
  for (let i = 0; i < index; i++) {
    if (text[i] === '\n') line++
  }
  return line
}

function walkFiles(dir) {
  if (!fs.existsSync(dir)) return []
  const files = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_DIRS.has(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) files.push(...walkFiles(full))
    else if (SOURCE_EXTENSIONS.has(path.extname(entry.name))) files.push(full)
  }
  return files
}

/** Extrae sentencias import/export con ruta y llamadas dinámicas import('...'). */
function extractImports(code) {
  const results = []
  const staticRe = /(?:^|[;\n])\s*(import|export)\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/g
  let match
  while ((match = staticRe.exec(code)) !== null) {
    const keyword = match[1]
    const clause = match[2].trim()
    const specifier = match[3]
    const line = lineNumberAt(code, match.index + match[0].indexOf(keyword))
    const isTypeOnly = /^type\b/.test(clause)
    results.push({ keyword, specifier, isTypeOnly, line })
  }

  const sideEffectRe = /(?:^|[;\n])\s*import\s+['"]([^'"]+)['"]/g
  while ((match = sideEffectRe.exec(code)) !== null) {
    results.push({
      keyword: 'import',
      specifier: match[1],
      isTypeOnly: false,
      line: lineNumberAt(code, match.index),
    })
  }

  const dynamicRe = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g
  while ((match = dynamicRe.exec(code)) !== null) {
    results.push({
      keyword: 'import()',
      specifier: match[1],
      isTypeOnly: false,
      line: lineNumberAt(code, match.index),
    })
  }
  return results
}

function toPosix(relPath) {
  return relPath.split(path.sep).join('/')
}

function resolveLayer(rootDir, fromFile, specifier) {
  if (!specifier.startsWith('.') && !specifier.startsWith('/')) return null
  const resolved = specifier.startsWith('/')
    ? path.resolve(rootDir, specifier.slice(1))
    : path.resolve(path.dirname(fromFile), specifier)
  const rel = toPosix(path.relative(rootDir, resolved))
  if (rel.startsWith('..')) return null
  return rel
}

const DIRECT_SUPABASE_RE = /\b(?!(?:Array|Uint8Array|Int8Array|Uint16Array|Uint32Array|Float32Array|Float64Array|Buffer|Set)\b)[A-Za-z_$][\w$]*\.(?:(?:from|rpc)\s*\(|(?:storage|auth)\b)/g

export function checkRepository(rootDir) {
  const violations = []
  const layers = ['front', 'apis', 'back']

  for (const layer of layers) {
    const layerDir = path.join(rootDir, layer)
    for (const file of walkFiles(layerDir)) {
      const relFile = toPosix(path.relative(rootDir, file))
      const raw = fs.readFileSync(file, 'utf8')
      const code = stripComments(raw)
      const imports = extractImports(code)

      if (layer === 'front') {
        for (const imp of imports) {
          const target = resolveLayer(rootDir, file, imp.specifier)
          if (target && (target === 'back' || target.startsWith('back/'))) {
            violations.push(`${relFile}:${imp.line} — front/ no puede importar back/ ("${imp.specifier}")`)
          }
        }

        // Las pruebas de front/tests/ pueden mencionar texto de ejemplo; la regla aplica al código de front/src/.
        if (relFile.startsWith('front/src/')) {
          DIRECT_SUPABASE_RE.lastIndex = 0
          let match
          while ((match = DIRECT_SUPABASE_RE.exec(code)) !== null) {
            const line = lineNumberAt(code, match.index)
            violations.push(
              `${relFile}:${line} — front/ no debe llamar directamente a Supabase ("${match[0].trim()}"); mueve la consulta a apis/.`,
            )
          }
        }
      }

      if (layer === 'apis') {
        for (const imp of imports) {
          const target = resolveLayer(rootDir, file, imp.specifier)
          if (!target) continue
          if (target === 'back' || target.startsWith('back/')) {
            violations.push(`${relFile}:${imp.line} — apis/ no puede importar back/ ("${imp.specifier}")`)
          } else if (target === 'front' || target.startsWith('front/')) {
            if (!imp.isTypeOnly) {
              violations.push(
                `${relFile}:${imp.line} — apis/ solo puede importar tipos (import type) desde front/src/domain ("${imp.specifier}")`,
              )
            } else if (!target.startsWith('front/src/domain/')) {
              violations.push(
                `${relFile}:${imp.line} — apis/ solo puede importar tipos de front/src/domain/, nunca componentes ni páginas ("${imp.specifier}")`,
              )
            }
          }
        }
      }

      if (layer === 'back') {
        for (const imp of imports) {
          const target = resolveLayer(rootDir, file, imp.specifier)
          if (target && (target === 'front' || target.startsWith('front/') || target === 'apis' || target.startsWith('apis/'))) {
            violations.push(`${relFile}:${imp.line} — back/ no puede importar front/ ni apis/ ("${imp.specifier}")`)
          }
        }
      }
    }
  }

  return violations
}

const currentFile = fileURLToPath(import.meta.url)
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(currentFile)) {
  const defaultRoot = path.resolve(path.dirname(currentFile), '../..')
  const rootDir = process.argv[2] ? path.resolve(process.argv[2]) : defaultRoot
  const violations = checkRepository(rootDir)

  if (violations.length > 0) {
    console.error(`Estructura inválida (${violations.length} ${violations.length === 1 ? 'infracción' : 'infracciones'}):`)
    for (const issue of violations) console.error(`  - ${issue}`)
    process.exit(1)
  }

  console.log('Estructura verificada: front/, apis/ y back/ cumplen todas las reglas de dependencia.')
}
