import { useState, type FormEvent } from 'react'
import { parsePriceListForm, type PriceList, type PriceListForm } from '../../domain/quotes'

function toMxn(cents: number | undefined) {
  return ((cents ?? 0) / 100).toFixed(2)
}

function initialForm(list: PriceList | null): PriceListForm {
  return {
    baseGuayabera: toMxn(list?.base_guayabera_cents),
    baseGuayamisa: toMxn(list?.base_guayamisa_cents),
    baseFilipina: toMxn(list?.base_filipina_cents),
    longSleeve: toMxn(list?.long_sleeve_cents),
    perPleat: toMxn(list?.per_pleat_cents),
    perPocket: toMxn(list?.per_pocket_cents),
    perThousandStitches: toMxn(list?.per_thousand_stitches_cents),
    marginPercent: String(list?.margin_percent ?? 20),
  }
}

const fieldList: readonly { name: keyof PriceListForm; label: string; hint?: string }[] = [
  { name: 'baseGuayabera', label: 'Base Guayabera tradicional (MXN)' },
  { name: 'baseGuayamisa', label: 'Base Guayamisa (MXN)' },
  { name: 'baseFilipina', label: 'Base Filipina (MXN)' },
  { name: 'longSleeve', label: 'Extra por manga larga (MXN)' },
  { name: 'perPleat', label: 'Costo por alforza (MXN)', hint: 'Se cobra cada alforza de ambos lados.' },
  { name: 'perPocket', label: 'Costo por bolsa (MXN)' },
  { name: 'perThousandStitches', label: 'Tarifa por 1,000 puntadas (MXN)' },
  { name: 'marginPercent', label: 'Margen de ganancia (%)', hint: 'Entero entre 0 y 300 %.' },
]

export function PriceListPanel({ priceList, onSave }: {
  priceList: PriceList | null
  onSave: (list: PriceList) => Promise<void>
}) {
  const [form, setForm] = useState<PriceListForm>(() => initialForm(priceList))
  const [issue, setIssue] = useState<{ field?: keyof PriceListForm; message: string }>()
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const parsed = parsePriceListForm(form)
    if ('field' in parsed) {
      setIssue(parsed)
      setNotice('')
      document.getElementById(`price-${parsed.field}`)?.focus()
      return
    }
    setSaving(true)
    setIssue(undefined)
    setNotice('')
    try {
      await onSave(parsed)
      setNotice('Lista de precios guardada.')
    } catch (failure) {
      setIssue({ message: failure instanceof Error ? failure.message : 'No pudimos guardar la lista de precios.' })
    } finally {
      setSaving(false)
    }
  }

  return <form className="workflow-card inset" onSubmit={submit} noValidate aria-labelledby="prices-panel-title">
    <h3 id="prices-panel-title">Lista de precios para cotizaciones</h3>
    <p className="hint">Define las tarifas base del taller. Las cotizaciones ya guardadas conservan sus importes originales.</p>
    <div className="form-grid">
      {fieldList.map(({ name, label, hint }) => <div className="field" key={name}>
        <label htmlFor={`price-${name}`}>{label}</label>
        <input id={`price-${name}`} inputMode={name === 'marginPercent' ? 'numeric' : 'decimal'}
          value={form[name]} disabled={saving}
          aria-invalid={issue?.field === name || undefined}
          onChange={(event) => { setForm((current) => ({ ...current, [name]: event.target.value })); setIssue(undefined) }} />
        {hint && <span className="hint">{hint}</span>}
      </div>)}
    </div>
    {issue && <p className="field-error" role="alert">{issue.message}</p>}
    <p className="hint" role="status">{notice}</p>
    <div className="form-actions">
      <button className="button" type="submit" disabled={saving}>{saving ? 'Guardando…' : 'Guardar lista de precios'}</button>
    </div>
  </form>
}
