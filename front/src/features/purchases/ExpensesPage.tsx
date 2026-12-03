import { useCallback, useMemo, useRef, useState, type FormEvent } from 'react'
import { businessError, useWorkshopData, type DataProps } from '../../../../apis/errors'
import {
  deleteWorkshopExpense, expenseCategories, loadExpenses, recordWorkshopExpense,
  type ExpenseCategory, type ExpenseRecord,
} from '../../../../apis/purchases'
import { paymentMethods, type PaymentMethod } from '../../../../apis/sales'
import { parseCents } from '../../domain/orders'
import { downloadCsv, todayMerida } from '../../lib/csvDownload'
import { matchesSearch, money } from '../../lib/format'
import { DataTable, type DataTableColumn } from '../../ui/DataTable'
import { DataToolbar } from '../../ui/DataToolbar'
import { Drawer } from '../../ui/Drawer'
import { EmptyState } from '../../ui/EmptyState'
import { KpiCard } from '../../ui/KpiCard'
import { LoadingData } from '../../ui/LoadingData'
import { PageHeader } from '../../ui/PageHeader'
import { Icon } from '../../ui/visuals'

const dayFmt = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium' })
const sortOptions = [
  { value: 'date-desc', label: 'Más recientes' },
  { value: 'amount-desc', label: 'Mayor importe' },
] as const

export function ExpensesPage({ client, workshop }: DataProps) {
  const loader = useCallback((api: DataProps['client'], workshopId: string, signal: AbortSignal) =>
    loadExpenses(api, workshopId, signal), [])
  const { data, setData, failed, retry } = useWorkshopData(client, workshop, loader)
  const [query, setQuery] = useState('')
  const [monthFilter, setMonthFilter] = useState(() => todayMerida().slice(0, 7))
  const [categoryFilter, setCategoryFilter] = useState<'' | ExpenseCategory>('')
  const [sortBy, setSortBy] = useState<string>('date-desc')
  const [createOpen, setCreateOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<ExpenseRecord | null>(null)
  const [category, setCategory] = useState<ExpenseCategory>('Insumos')
  const [amountInput, setAmountInput] = useState('')
  const [spentOn, setSpentOn] = useState(() => todayMerida())
  const [method, setMethod] = useState<PaymentMethod>('Efectivo')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const pendingCreate = useRef<{ id: string; fingerprint: string } | null>(null)
  const pendingDelete = useRef<{ id: string; expenseId: string } | null>(null)

  const expenses = data ?? []
  const visible = useMemo(() => {
    const filtered = expenses.filter((expense) => {
      if (!matchesSearch(`${expense.category} ${expense.method} ${expense.note ?? ''}`, query)) return false
      if (monthFilter && !expense.spentOn.startsWith(monthFilter)) return false
      if (categoryFilter && expense.category !== categoryFilter) return false
      return true
    })
    return filtered.slice().sort((a, b) =>
      sortBy === 'amount-desc' ? b.amountCents - a.amountCents : b.spentOn.localeCompare(a.spentOn))
  }, [expenses, query, monthFilter, categoryFilter, sortBy])

  const totalVisibleCents = visible.reduce((sum, item) => sum + item.amountCents, 0)
  const currentMonth = todayMerida().slice(0, 7)
  const thisMonthCents = expenses.filter((e) => e.spentOn.startsWith(currentMonth)).reduce((s, e) => s + e.amountCents, 0)

  async function submitCreate(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    setError('')
    const amountCents = parseCents(amountInput)
    if (!amountCents || amountCents <= 0) {
      setError('Ingresa un importe mayor que cero (hasta dos decimales).')
      return
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(spentOn)) {
      setError('Elige una fecha válida.')
      return
    }
    if (category === 'Otro' && !note.trim()) {
      setError('Escribe una nota cuando la categoría es «Otro».')
      return
    }
    const fingerprint = JSON.stringify({ category, amountCents, spentOn, method, note: note.trim() })
    if (pendingCreate.current?.fingerprint !== fingerprint) {
      pendingCreate.current = { id: crypto.randomUUID(), fingerprint }
    }
    setSaving(true)
    try {
      await recordWorkshopExpense(client, {
        workshop,
        requestId: pendingCreate.current.id,
        category,
        amountCents,
        spentOn,
        method,
        note,
      })
      pendingCreate.current = null
      const refreshed = await loadExpenses(client, workshop, AbortSignal.timeout(10000))
      setData(refreshed)
      setCreateOpen(false)
      setAmountInput('')
      setNote('')
      setNotice(`Gasto de ${money.format(amountCents / 100)} registrado.`)
    } catch (failure) {
      setError(businessError(failure) ?? 'No pudimos guardar el gasto. Intenta de nuevo.')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!confirmDelete || saving) return
    if (pendingDelete.current?.expenseId !== confirmDelete.id) {
      pendingDelete.current = { id: crypto.randomUUID(), expenseId: confirmDelete.id }
    }
    setSaving(true)
    setError('')
    try {
      await deleteWorkshopExpense(client, workshop, pendingDelete.current.id, confirmDelete.id)
      pendingDelete.current = null
      setData((current) => current?.filter((item) => item.id !== confirmDelete.id))
      setNotice(`Gasto de ${money.format(confirmDelete.amountCents / 100)} eliminado.`)
      setConfirmDelete(null)
    } catch (failure) {
      setError(businessError(failure) ?? 'No pudimos eliminar el gasto.')
    } finally {
      setSaving(false)
    }
  }

  function exportCsv() {
    downloadCsv('gastos-taller.csv', visible, [
      { header: 'Fecha', value: (e) => e.spentOn },
      { header: 'Categoría', value: (e) => e.category },
      { header: 'Método', value: (e) => e.method },
      { header: 'Importe MXN', value: (e) => (e.amountCents / 100).toFixed(2) },
      { header: 'Nota', value: (e) => e.note ?? '' },
    ])
  }

  if (!data) return <LoadingData title="Gastos" failed={failed} retry={retry} />

  const filterCount = (monthFilter ? 1 : 0) + (categoryFilter ? 1 : 0)

  const columns: DataTableColumn<ExpenseRecord>[] = [
    {
      key: 'date',
      header: 'Fecha',
      width: '130px',
      mobileRole: 'meta',
      render: (e) => dayFmt.format(new Date(`${e.spentOn}T12:00:00`)),
    },
    {
      key: 'category',
      header: 'Categoría y nota',
      mobileRole: 'primary',
      render: (e) => <div className="table-cell-stack">
        <strong>{e.category}</strong>
        {e.note && <span className="meta">{e.note}</span>}
      </div>,
    },
    {
      key: 'method',
      header: 'Método',
      width: '130px',
      hideOnTablet: true,
      mobileRole: 'meta',
      render: (e) => e.method,
    },
    {
      key: 'amount',
      header: 'Importe',
      align: 'end',
      width: '130px',
      mobileRole: 'value',
      render: (e) => money.format(e.amountCents / 100),
    },
    {
      key: 'actions',
      header: 'Acción',
      align: 'end',
      width: '120px',
      mobileRole: 'action',
      render: (e) => <button type="button" className="button button-danger" onClick={() => { setError(''); setConfirmDelete(e) }}>
        Eliminar
      </button>,
    },
  ]

  return <>
    <PageHeader
      title="Gastos"
      subtitle="Control de renta, servicios, sueldos y gastos operativos del taller."
      primaryAction={<button type="button" className="button" onClick={() => { setError(''); setSpentOn(todayMerida()); setCreateOpen(true) }}>
        <Icon name="plus" />Registrar gasto
      </button>}
      secondaryActions={[{ label: 'Exportar CSV', icon: 'export', onClick: exportCsv, disabled: visible.length === 0 }]}
    />

    <div className="kpi-grid" aria-label="Resumen de gastos">
      <KpiCard label="Total filtrado" value={money.format(totalVisibleCents / 100)} detail={`${visible.length} registro(s)`} />
      <KpiCard label="Gastos de este mes" value={money.format(thisMonthCents / 100)} />
    </div>

    {notice && <p className="meta" role="status" style={{ marginBottom: 12 }}>{notice}</p>}

    <section className="data-surface" aria-label="Listado de gastos">
      <DataToolbar
        search={{
          id: 'expense-search',
          label: 'Buscar por categoría, método o nota',
          value: query,
          onChange: setQuery,
        }}
        filters={{
          activeCount: filterCount,
          content: <>
            <div className="field">
              <label htmlFor="exp-month">Mes</label>
              <input id="exp-month" type="month" value={monthFilter} onChange={(event) => setMonthFilter(event.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="exp-cat">Categoría</label>
              <select id="exp-cat" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value as '' | ExpenseCategory)}>
                <option value="">Todas</option>
                {expenseCategories.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
              </select>
            </div>
          </>,
          onClear: () => { setMonthFilter(''); setCategoryFilter('') },
        }}
        sort={{ options: sortOptions, value: sortBy, onChange: setSortBy }}
        countText={`${visible.length} ${visible.length === 1 ? 'gasto' : 'gastos'}`}
      />
      <DataTable
        rows={visible}
        getRowKey={(e) => e.id}
        columns={columns}
        caption="Gastos operativos del taller"
        empty={expenses.length
          ? <EmptyState
            message="No hay gastos en ese periodo o categoría."
            action={{ label: 'Ver todos', variant: 'secondary', onClick: () => { setQuery(''); setMonthFilter(''); setCategoryFilter('') } }}
          />
          : <EmptyState
            message="Aún no hay gastos registrados."
            action={{ label: 'Registrar gasto', icon: 'plus', onClick: () => { setError(''); setCreateOpen(true) } }}
          />}
      />
    </section>

    <Drawer
      open={createOpen}
      title="Registrar gasto"
      onClose={() => { if (!saving) setCreateOpen(false) }}
      footer={<>
        <button type="button" className="button button-secondary" disabled={saving} onClick={() => setCreateOpen(false)}>Cancelar</button>
        <button type="submit" form="expense-form" className="button" disabled={saving}>{saving ? 'Guardando…' : 'Guardar gasto'}</button>
      </>}
    >
      <form id="expense-form" className="workflow-card" onSubmit={(event) => void submitCreate(event)} noValidate>
        <div className="field">
          <label htmlFor="exp-new-cat">Categoría</label>
          <select id="exp-new-cat" value={category} disabled={saving} onChange={(event) => setCategory(event.target.value as ExpenseCategory)}>
            {expenseCategories.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
          </select>
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="exp-new-amount">Importe (MXN)</label>
            <input id="exp-new-amount" inputMode="decimal" required placeholder="0.00"
              value={amountInput} disabled={saving} onChange={(event) => setAmountInput(event.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="exp-new-date">Fecha del gasto</label>
            <input id="exp-new-date" type="date" required value={spentOn} disabled={saving}
              onChange={(event) => setSpentOn(event.target.value)} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="exp-new-method">Método de pago</label>
          <select id="exp-new-method" value={method} disabled={saving} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>
            {paymentMethods.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="exp-new-note">{category === 'Otro' ? 'Nota (obligatoria)' : 'Nota (opcional)'}</label>
          <input id="exp-new-note" maxLength={200} required={category === 'Otro'} value={note} disabled={saving}
            onChange={(event) => setNote(event.target.value)} />
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
      </form>
    </Drawer>

    <Drawer
      open={Boolean(confirmDelete)}
      title="Eliminar gasto"
      onClose={() => { if (!saving) setConfirmDelete(null) }}
      footer={<>
        <button type="button" className="button button-secondary" disabled={saving} onClick={() => setConfirmDelete(null)}>Cancelar</button>
        <button type="button" className="button button-danger" disabled={saving} onClick={() => void handleDelete()}>
          {saving ? 'Eliminando…' : 'Eliminar gasto'}
        </button>
      </>}
    >
      {confirmDelete && <div className="workflow-card">
        <p>¿Seguro que deseas eliminar este gasto? Esta acción descontará el monto de los reportes.</p>
        <dl className="client-facts">
          <div><dt>Categoría</dt><dd>{confirmDelete.category}</dd></div>
          <div><dt>Importe</dt><dd className="money">{money.format(confirmDelete.amountCents / 100)}</dd></div>
          <div><dt>Fecha</dt><dd>{confirmDelete.spentOn}</dd></div>
          <div><dt>Método</dt><dd>{confirmDelete.method}</dd></div>
        </dl>
        {confirmDelete.note && <p className="meta">Nota: {confirmDelete.note}</p>}
        {error && <p className="field-error" role="alert">{error}</p>}
      </div>}
    </Drawer>
  </>
}
