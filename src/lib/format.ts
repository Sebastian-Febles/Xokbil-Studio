export const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })

/** Búsqueda sin distinguir mayúsculas ni acentos. */
export function matchesSearch(value: string, query: string) {
  const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-MX')
  return normalize(value).includes(normalize(query.trim()))
}
