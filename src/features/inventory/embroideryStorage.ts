import type { SupabaseClient } from '@supabase/supabase-js'
import {
  checkEmbroideryFile, dstDownloadName, embroideryBucket, embroideryColumns, embroideryFilePath,
  type EmbroideryFileKind,
} from '../../domain/embroideryFiles'
import { parseDst, type DstDesign } from '../../domain/dst'
import type { InventoryItem } from '../../domain/inventory'
import { inventoryColumns, toInventoryItem, type InventoryRow } from './inventoryData'

// Las URL firmadas duran una hora; la página las vuelve a pedir al recargar los datos.
const imageSeconds = 60 * 60
const downloadSeconds = 5 * 60

export type UploadResult = { item: InventoryItem } | { message: string }

const permissionMessage = 'Tu cuenta no tiene permiso para cargar archivos de bordado en este taller.'

/** Sube la imagen o el .DST, registra la ruta en el bordado y borra el archivo anterior si cambió de nombre. */
export async function uploadEmbroideryFile(client: SupabaseClient, workshop: string, item: InventoryItem,
  kind: EmbroideryFileKind, file: File): Promise<UploadResult> {
  const checked = checkEmbroideryFile(kind, file)
  if ('message' in checked) return checked
  // El DST se decodifica antes de subirlo: así se rechaza un archivo dañado y se guardan sus bloques de color.
  let design: DstDesign | undefined
  if (kind === 'dst') {
    const parsed = parseDst(new Uint8Array(await file.arrayBuffer()))
    if ('message' in parsed) return { message: `${parsed.message} Revisa que lo hayas exportado en formato Tajima.` }
    design = parsed
  }
  const path = embroideryFilePath(workshop, item.id, kind, checked.extension)
  const upload = await client.storage.from(embroideryBucket)
    .upload(path, file, { upsert: true, contentType: checked.contentType, cacheControl: '60' })
  if (upload.error) {
    const status = Number((upload.error as { statusCode?: string | number }).statusCode)
    if (status === 403 || /row-level security|unauthorized/i.test(upload.error.message)) return { message: permissionMessage }
    throw upload.error
  }
  const changes: Record<string, unknown> = { [embroideryColumns[kind]]: path }
  if (design) {
    Object.assign(changes, {
      stitch_count: design.stitches, color_blocks: design.blocks.length,
      width_mm: Math.round(design.widthMm * 10) / 10, height_mm: Math.round(design.heightMm * 10) / 10,
    })
    designs.set(path, Promise.resolve(design))
  }
  const { data, error } = await client.from('embroidery_designs').update(changes)
    .eq('workshop_id', workshop).eq('id', item.id).select(inventoryColumns('embroideries'))
  if (error?.code === '42501') return { message: permissionMessage }
  if (error) throw error
  if (!data.length) return { message: permissionMessage }
  const previous = kind === 'dst' ? item.dstPath : item.referencePath
  if (previous && previous !== path) await client.storage.from(embroideryBucket).remove([previous])
  return { item: toInventoryItem('embroideries', data[0] as unknown as InventoryRow) }
}

/** URL firmadas de las imágenes de referencia, por ruta. Las rutas sin permiso o inexistentes se omiten. */
export async function signEmbroideryImages(client: SupabaseClient, paths: string[]) {
  const unique = [...new Set(paths)]
  if (!unique.length) return {}
  const { data, error } = await client.storage.from(embroideryBucket).createSignedUrls(unique, imageSeconds)
  if (error) throw error
  return Object.fromEntries(data.flatMap((entry) => entry.signedUrl && entry.path ? [[entry.path, entry.signedUrl]] : []))
}

// DST decodificados por ruta, para no descargarlos de nuevo al cambiar de pantalla.
const designs = new Map<string, Promise<DstDesign>>()

/** Descarga y decodifica el DST guardado en `path`. */
export function loadDst(client: SupabaseClient, path: string) {
  let pending = designs.get(path)
  if (!pending) {
    pending = client.storage.from(embroideryBucket).download(path).then(async ({ data, error }) => {
      if (error || !data) throw error ?? new Error('Archivo no disponible')
      const parsed = parseDst(new Uint8Array(await data.arrayBuffer()))
      if ('message' in parsed) throw new Error(parsed.message)
      return parsed
    })
    pending.catch(() => designs.delete(path))
    designs.set(path, pending)
  }
  return pending
}

/** Inicia la descarga del .DST con la clave del bordado como nombre de archivo. */
export async function downloadDst(client: SupabaseClient, design: { code: string; dstPath?: string }) {
  if (!design.dstPath) return
  const { data, error } = await client.storage.from(embroideryBucket)
    .createSignedUrl(design.dstPath, downloadSeconds, { download: dstDownloadName(design.code) })
  if (error) throw error
  window.location.assign(data.signedUrl)
}
