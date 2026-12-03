import type { SupabaseClient } from '@supabase/supabase-js'
import type { EmbroideryFileKind } from '../front/src/domain/embroideryFiles'
import type { InventoryItem } from '../front/src/domain/inventory'
import { inventoryColumns, toInventoryItem, type InventoryRow } from './inventory'

// Las URL firmadas duran una hora; la página las vuelve a pedir al recargar los datos.
const imageSeconds = 60 * 60
const downloadSeconds = 5 * 60
const embroideryBucket = 'embroidery'

export type UploadResult = { item: InventoryItem } | { message: string }

export type EmbroideryUploadMeta = {
  path: string
  contentType: string
  column: 'reference_path' | 'dst_path'
  dstMeta?: { stitches: number; blocks: number; widthMm: number; heightMm: number }
}

const permissionMessage = 'Tu cuenta no tiene permiso para cargar archivos de bordado en este taller.'

/** Sube un archivo previamente validado, registra su ruta en el bordado y borra el anterior si cambió. */
export async function uploadEmbroideryFile(
  client: SupabaseClient, workshop: string, item: InventoryItem,
  kind: EmbroideryFileKind, file: File, meta: EmbroideryUploadMeta,
): Promise<UploadResult> {
  const upload = await client.storage.from(embroideryBucket)
    .upload(meta.path, file, { upsert: true, contentType: meta.contentType, cacheControl: '60' })
  if (upload.error) {
    const status = Number((upload.error as { statusCode?: string | number }).statusCode)
    if (status === 403 || /row-level security|unauthorized/i.test(upload.error.message)) return { message: permissionMessage }
    throw upload.error
  }
  const changes: Record<string, unknown> = { [meta.column]: meta.path }
  if (meta.dstMeta) {
    Object.assign(changes, {
      stitch_count: meta.dstMeta.stitches,
      color_blocks: meta.dstMeta.blocks,
      width_mm: Math.round(meta.dstMeta.widthMm * 10) / 10,
      height_mm: Math.round(meta.dstMeta.heightMm * 10) / 10,
    })
    dstBytesCache.delete(meta.path)
  }
  const { data, error } = await client.from('embroidery_designs').update(changes)
    .eq('workshop_id', workshop).eq('id', item.id).select(inventoryColumns('embroideries'))
  if (error?.code === '42501') return { message: permissionMessage }
  if (error) throw error
  if (!data.length) return { message: permissionMessage }
  const previous = kind === 'dst' ? item.dstPath : item.referencePath
  if (previous && previous !== meta.path) await client.storage.from(embroideryBucket).remove([previous])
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

// Bytes .DST descargados por ruta, para no bajar el mismo archivo al cambiar de pantalla.
const dstBytesCache = new Map<string, Promise<Uint8Array>>()

/** Descarga los bytes del archivo .DST guardado en `path`. */
export function downloadDstBytes(client: SupabaseClient, path: string): Promise<Uint8Array> {
  let pending = dstBytesCache.get(path)
  if (!pending) {
    pending = client.storage.from(embroideryBucket).download(path).then(async ({ data, error }) => {
      if (error || !data) throw error ?? new Error('Archivo no disponible')
      return new Uint8Array(await data.arrayBuffer())
    })
    pending.catch(() => dstBytesCache.delete(path))
    dstBytesCache.set(path, pending)
  }
  return pending
}

/** Obtiene una URL firmada para descargar el .DST con el nombre de archivo indicado. */
export async function createDstDownloadUrl(client: SupabaseClient, dstPath: string, filename: string): Promise<string> {
  const { data, error } = await client.storage.from(embroideryBucket)
    .createSignedUrl(dstPath, downloadSeconds, { download: filename })
  if (error) throw error
  return data.signedUrl
}
