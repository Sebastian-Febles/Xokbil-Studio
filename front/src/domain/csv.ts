// src/domain/csv.ts
export type CsvValue = string | number | boolean | null | undefined
export type CsvColumn<Row> = { header: string; value: (row: Row) => CsvValue }

function cell(value: CsvValue): string {
  let text = value === null || value === undefined ? '' : String(value)
  if (typeof value === 'number' && !Number.isFinite(value)) throw new RangeError('Hay un número inválido para exportar.')
  // Solo se neutralizan fórmulas que procedan de cadenas de texto, también tras espacios.
  if (typeof value === 'string' && (/^[\s]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text))) text = "'" + text
  return '"' + text.replaceAll('"', '""') + '"'
}

export function toCsv<Row>(rows: readonly Row[], columns: readonly CsvColumn<Row>[]): string {
  const lines = [columns.map(column => cell(column.header)).join(',')]
  for (const row of rows) lines.push(columns.map(column => cell(column.value(row))).join(','))
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}
