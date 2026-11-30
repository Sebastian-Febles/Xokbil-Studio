import { useEffect, useRef, useState } from 'react'
import { LoadingData, useWorkshopData, type DataProps } from '../../lib/workshopData'
import {
  hasSameStock, inventoryStock, putInventoryItem,
  type InventoryFields, type InventoryItem, type InventoryKind,
} from '../../domain/inventory'
import type { EmbroideryFileKind } from '../../domain/embroideryFiles'
import { Inventory, type InventoryResult } from './Inventory'
import { downloadDst, signEmbroideryImages, uploadEmbroideryFile } from './embroideryStorage'
import {
  findInventoryItem, inventoryColumns, inventoryTables, loadInventory, stockColumns, toInventoryItem, type InventoryRow,
} from './inventoryData'

const permissionMessage = 'Tu cuenta no tiene permiso para modificar el inventario de este taller.'

export function InventoryPage({ client, workshop, canEdit }: DataProps & { canEdit: boolean }) {
  const { data, setData, failed, retry } = useWorkshopData(client, workshop, loadInventory)
  // Reintentar la misma alta reutiliza el identificador y no duplica el registro.
  const pending = useRef<{ id: string; kind: InventoryKind; fingerprint: string } | null>(null)
  const [images, setImages] = useState<Record<string, string>>({})
  const imagePaths = (data?.embroideries ?? []).flatMap(({ referencePath }) => referencePath ? [referencePath] : [])
  const missingImages = imagePaths.filter((path) => !images[path]).join('|')

  // Firma las imágenes de referencia que todavía no tienen URL. Si falla, el catálogo se muestra con iconos.
  useEffect(() => {
    if (!missingImages) return
    let active = true
    signEmbroideryImages(client, missingImages.split('|'))
      .then((signed) => { if (active) setImages((current) => ({ ...current, ...signed })) })
      .catch(() => undefined)
    return () => { active = false }
  }, [client, missingImages])

  function store(kind: InventoryKind, item: InventoryItem) {
    setData((current) => current && { ...current, [kind]: putInventoryItem(current[kind], item) })
  }

  async function add(kind: InventoryKind, fields: InventoryFields): Promise<InventoryResult> {
    const fingerprint = JSON.stringify(fields)
    const previous = pending.current
    const id = previous && previous.kind === kind && previous.fingerprint === fingerprint ? previous.id : crypto.randomUUID()
    pending.current = { id, kind, fingerprint }
    const row: Record<string, unknown> = { workshop_id: workshop, id, code: fields.code, name: fields.name }
    if (kind !== 'embroideries') row[stockColumns[kind]] = fields.stock ?? 0
    const { data: saved, error } = await client.from(inventoryTables[kind]).insert(row).select(inventoryColumns(kind)).single()
    if (error?.code === '42501') return { message: permissionMessage }
    if (error?.code === '23505') {
      const existing = await findInventoryItem(client, workshop, kind, id)
      if (!existing) {
        pending.current = null
        return { message: 'Ya existe un registro con esa clave en esta categoría.' }
      }
      pending.current = null
      store(kind, existing)
      return { item: existing }
    }
    if (error) throw error
    pending.current = null
    const item = toInventoryItem(kind, saved as unknown as InventoryRow)
    store(kind, item)
    return { item }
  }

  async function update(kind: InventoryKind, expected: InventoryItem, fields: Omit<InventoryFields, 'code'>): Promise<InventoryResult> {
    const changes: Record<string, unknown> = { name: fields.name }
    let request = client.from(inventoryTables[kind]).update(changes)
      .eq('workshop_id', workshop).eq('id', expected.id).eq('name', expected.name)
    if (kind !== 'embroideries') {
      changes[stockColumns[kind]] = fields.stock ?? 0
      request = request.eq(stockColumns[kind], inventoryStock(kind, expected) ?? 0)
    }
    const { data: rows, error } = await request.select(inventoryColumns(kind))
    if (error?.code === '42501') return { message: permissionMessage }
    if (error) throw error
    if (rows.length) {
      const item = toInventoryItem(kind, rows[0] as unknown as InventoryRow)
      store(kind, item)
      return { item }
    }
    // Ninguna fila coincidió: otra cuenta cambió el registro o una respuesta anterior se perdió.
    const current = await findInventoryItem(client, workshop, kind, expected.id)
    if (!current) return { message: canEdit ? 'El registro ya no está disponible. Recarga el inventario.' : permissionMessage }
    store(kind, current)
    if (hasSameStock(kind, current, fields)) return { item: current }
    return { message: 'Otra cuenta cambió este registro. Revisa los datos actuales y vuelve a guardar si hace falta.', current }
  }

  async function upload(item: InventoryItem, kind: EmbroideryFileKind, file: File) {
    const result = await uploadEmbroideryFile(client, workshop, item, kind, file)
    if ('item' in result) {
      store('embroideries', result.item)
      // Una imagen nueva en la misma ruta necesita otra URL firmada para no mostrar la anterior en caché.
      if (kind === 'reference' && result.item.referencePath) {
        const signed = await signEmbroideryImages(client, [result.item.referencePath]).catch(() => ({}))
        setImages((current) => ({ ...current, ...signed }))
      }
    }
    return result
  }

  const files = {
    images, download: (item: InventoryItem) => downloadDst(client, item), upload: canEdit ? upload : undefined,
  }

  return data ? <Inventory catalog={data} editor={canEdit ? { add, update } : undefined} files={files} />
    : <LoadingData title="Inventario y catálogos" failed={failed} retry={retry} />
}
