import type { SupabaseClient } from '@supabase/supabase-js'
import {
  checkEmbroideryFile, dstDownloadName, embroideryBucket, embroideryColumns, embroideryFilePath, isDstHeader,
  type EmbroideryFileKind,
} from '../../domain/embroideryFiles'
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
  if (kind === 'dst' && !isDstHeader(await file.slice(0, 3).text())) {
    return { message: 'El archivo no parece un bordado Tajima .DST. Revisa que lo hayas exportado en ese formato.' }
  }
  const path = embroideryFilePath(workshop, item.id, kind, checked.extension)
  const upload = await client.storage.from(embroideryBucket)
    .upload(path, file, { upsert: true, contentType: checked.contentType, cacheControl: '60' })
  if (upload.error) {
    const status = Number((upload.error as { statusCode?: string | number }).statusCode)
    if (status === 403 || /row-level security|unauthorized/i.test(upload.error.message)) return { message: permissionMessage }
    throw upload.error
  }
  const { data, error } = await client.from('embroidery_designs').update({ [embroideryColumns[kind]]: path })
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

/** Inicia la descarga del .DST con la clave del bordado como nombre de archivo. */
export async function downloadDst(client: SupabaseClient, design: { code: string; dstPath?: string }) {
  if (!design.dstPath) return
  const { data, error } = await client.storage.from(embroideryBucket)
    .createSignedUrl(design.dstPath, downloadSeconds, { download: dstDownloadName(design.code) })
  if (error) throw error
  window.location.assign(data.signedUrl)
}
