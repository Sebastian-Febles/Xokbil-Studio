// Reglas de los archivos de bordado: imagen de referencia y archivo Tajima .DST.
// Supabase repite los límites en el bucket `embroidery` y en sus políticas (migración workshop_embroidery_files).

export type EmbroideryFileKind = 'reference' | 'dst'
export type FileFacts = { name: string; size: number; type: string }
export type CheckedFile = { extension: string; contentType: string }

export const embroideryBucket = 'embroidery'
export const embroideryFileLimit = 5 * 1024 * 1024
export const embroideryColumns: Record<EmbroideryFileKind, 'reference_path' | 'dst_path'> = {
  reference: 'reference_path', dst: 'dst_path',
}
export const imageAccept = 'image/png,image/jpeg,image/webp'

const imageTypes: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }
const imageExtensions: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }

function extensionOf(name: string) {
  const match = /\.([a-z0-9]+)$/i.exec(name.trim())
  return match ? match[1].toLowerCase() : ''
}

/** Valida tamaño y formato antes de subir. Devuelve la extensión y el tipo que se guardan en Storage. */
export function checkEmbroideryFile(kind: EmbroideryFileKind, file: FileFacts): CheckedFile | { message: string } {
  if (file.size <= 0) return { message: 'El archivo está vacío.' }
  if (file.size > embroideryFileLimit) return { message: 'El archivo pesa más de 5 MB.' }
  const extension = extensionOf(file.name)
  if (kind === 'dst') {
    return extension === 'dst'
      ? { extension: 'dst', contentType: 'application/octet-stream' }
      : { message: 'Elige un archivo de bordado con extensión .DST.' }
  }
  const byType = imageTypes[file.type]
  if (byType) return { extension: byType, contentType: file.type }
  const byName = imageExtensions[extension]
  if (!file.type && byName) return { extension: imageTypes[byName], contentType: byName }
  return { message: 'Elige una imagen PNG, JPG o WebP.' }
}

/** Los archivos Tajima .DST empiezan con la etiqueta `LA:` en su encabezado. */
export function isDstHeader(start: string) {
  return start.startsWith('LA:')
}

export function embroideryFilePath(workshop: string, design: string, kind: EmbroideryFileKind, extension: string) {
  return `${workshop}/${design}/${kind === 'dst' ? 'design.dst' : `reference.${extension}`}`
}

/** Nombre con el que se descarga el .DST: la clave del bordado, sin caracteres problemáticos. */
export function dstDownloadName(code: string) {
  const safe = code.trim().replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '')
  return `${safe || 'bordado'}.dst`
}
