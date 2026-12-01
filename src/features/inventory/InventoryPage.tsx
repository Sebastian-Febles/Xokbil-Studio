import { useCallback, useEffect, useRef, useState } from 'react'
import type { WorkshopRole } from '../../auth/WorkshopAccess'
import { businessError, LoadingData, useWorkshopData, type DataProps } from '../../lib/workshopData'
import {
  hasSameStock, putInventoryItem,
  type InventoryCatalog, type InventoryFields, type InventoryItem, type InventoryKind,
} from '../../domain/inventory'
import type { EmbroideryFileKind } from '../../domain/embroideryFiles'
import type { FinishedGarment, ParsedFinishedGarment, ParsedFinishedMovement } from '../../domain/finishedGarments'
import type { Customer } from '../../domain/orders'
import type { PriceList } from '../../domain/quotes'
import { loadCustomers } from '../customers/customerData'
import { loadPriceList, savePriceList } from '../orders/quoteData'
import { downloadDst, loadDst, signEmbroideryImages, uploadEmbroideryFile } from './embroideryStorage'
import {
  createFinishedGarment, loadFinishedGarments, loadFinishedMovements, moveFinishedStock,
} from './finishedGarmentsData'
import type { MoveResult } from './FinishedGarmentsPanel'
import { Inventory, type InventoryResult, type InventoryUpdate } from './Inventory'
import {
  correctStock, findInventoryItem, inventoryColumns, inventoryTables, loadAdjustments, loadInventory, setMaterialColor,
  stockColumns, toInventoryItem, type InventoryRow, type StockKind,
} from './inventoryData'

const permissionMessage = 'Tu cuenta no tiene permiso para modificar el inventario de este taller.'

type InventoryBundle = {
  catalog: InventoryCatalog
  finished: FinishedGarment[]
  priceList: PriceList | null
  customers: Customer[]
}

export function InventoryPage({ client, workshop, canEdit, role = canEdit ? 'admin' : 'production' }: DataProps & {
  canEdit: boolean; role?: WorkshopRole
}) {
  const loader = useCallback(async (api: DataProps['client'], workshopId: string, signal: AbortSignal): Promise<InventoryBundle> => {
    const [catalog, finished, priceList, customers] = await Promise.all([
      loadInventory(api, workshopId, signal),
      loadFinishedGarments(api, workshopId, signal).catch((): FinishedGarment[] => []),
      role === 'admin' ? loadPriceList(api, workshopId, signal).catch((): PriceList | null => null) : Promise.resolve(null),
      role === 'admin' || role === 'counter' ? loadCustomers(api, workshopId, signal).catch((): Customer[] => []) : Promise.resolve([]),
    ])
    return { catalog, finished, priceList, customers }
  }, [role])

  const { data, setData, failed, retry } = useWorkshopData(client, workshop, loader)
  // Reintentar la misma alta reutiliza el identificador y no duplica el registro.
  const pending = useRef<{ id: string; kind: InventoryKind; fingerprint: string } | null>(null)
  const [images, setImages] = useState<Record<string, string>>({})
  const imagePaths = (data?.catalog.embroideries ?? []).flatMap(({ referencePath }) => referencePath ? [referencePath] : [])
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
    setData((current) => current && {
      ...current, catalog: { ...current.catalog, [kind]: putInventoryItem(current.catalog[kind], item) },
    })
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

  async function update(kind: InventoryKind, expected: InventoryItem, fields: InventoryUpdate): Promise<InventoryResult> {
    if (kind !== 'embroideries') {
      try {
        const item = await correctStock(client, workshop, kind, expected, { ...fields, stock: fields.stock ?? 0 })
        store(kind, item)
        return { item }
      } catch (failure) {
        const reason = businessError(failure)
        if (!reason) throw failure
        // Si otra cuenta cambió el registro, el formulario se vuelve a abrir con los datos vigentes.
        const current = reason.startsWith('Otra cuenta') ? await findInventoryItem(client, workshop, kind, expected.id) : undefined
        if (current) store(kind, current)
        return { message: reason, current }
      }
    }
    const { data: rows, error } = await client.from(inventoryTables[kind]).update({ name: fields.name })
      .eq('workshop_id', workshop).eq('id', expected.id).eq('name', expected.name).select(inventoryColumns(kind))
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

  async function setColor(kind: StockKind, item: InventoryItem, colorHex: string | null): Promise<InventoryResult> {
    try {
      await setMaterialColor(client, workshop, kind, item.id, colorHex)
      const updated: InventoryItem = { ...item, colorHex: colorHex ? colorHex.toUpperCase() : undefined }
      store(kind, updated)
      return { item: updated }
    } catch (failure) {
      const reason = businessError(failure)
      if (reason) return { message: reason }
      return { message: 'No pudimos guardar el color. Revisa tu conexión e intenta de nuevo.' }
    }
  }

  async function refreshFinished() {
    const latest = await loadFinishedGarments(client, workshop, AbortSignal.timeout(10000))
    setData((current) => current && { ...current, finished: latest })
  }

  async function handleCreateFinished(input: ParsedFinishedGarment) {
    try {
      const id = await createFinishedGarment(client, workshop, input)
      await refreshFinished()
      return { id }
    } catch (failure) {
      return { message: businessError(failure) ?? 'No pudimos dar de alta la prenda terminada.' }
    }
  }

  async function handleMoveFinished(item: FinishedGarment, movement: ParsedFinishedMovement): Promise<MoveResult> {
    try {
      const stock = await moveFinishedStock(client, workshop, item.id, item.stock, movement)
      setData((current) => current && {
        ...current,
        finished: current.finished.map((entry) => entry.id === item.id ? { ...entry, stock } : entry),
      })
      return { stock }
    } catch (failure) {
      const isConflict = Boolean(failure && typeof failure === 'object' && 'code' in failure && failure.code === '40001')
      if (isConflict) {
        await refreshFinished().catch(() => undefined)
        const message = 'message' in (failure as { message?: unknown }) && typeof (failure as { message?: unknown }).message === 'string'
          ? (failure as { message: string }).message
          : 'La existencia cambió. Actualizamos la lista para que vuelvas a revisar el movimiento.'
        return { message, conflict: true }
      }
      return { message: businessError(failure) ?? 'No pudimos registrar el movimiento.' }
    }
  }

  async function handleSavePriceList(list: PriceList) {
    try {
      await savePriceList(client, workshop, list)
      setData((current) => current && { ...current, priceList: list })
    } catch (failure) {
      throw new Error(businessError(failure) ?? 'No pudimos guardar la lista de precios.')
    }
  }

  const loadDesign = useCallback((path: string) => loadDst(client, path), [client])
  const files = {
    images, download: (item: InventoryItem) => downloadDst(client, item), loadDst: loadDesign,
    upload: canEdit ? upload : undefined,
  }

  const history = useCallback((item: InventoryItem) => loadAdjustments(client, workshop, item.id), [client, workshop])
  const finishedHistory = useCallback((itemId: string) => loadFinishedMovements(client, workshop, itemId), [client, workshop])

  return data ? <Inventory
    catalog={data.catalog}
    role={role}
    editor={canEdit ? { add, update, history, setColor } : undefined}
    files={files}
    finishedGarments={data.finished}
    customers={data.customers}
    onCreateFinished={canEdit ? handleCreateFinished : undefined}
    onMoveFinished={handleMoveFinished}
    loadFinishedMovements={finishedHistory}
    priceList={data.priceList}
    onSavePriceList={canEdit ? handleSavePriceList : undefined}
  /> : <LoadingData title="Inventario y catálogos" failed={failed} retry={retry} />
}
