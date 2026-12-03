/** Saludo del panel de Inicio según la hora local: mañana de 5 a 11, tarde de 12 a 18 y noche el resto. */
export function greetingFor(hour: number): 'Buenos días' | 'Buenas tardes' | 'Buenas noches' {
  if (hour >= 5 && hour < 12) return 'Buenos días'
  if (hour >= 12 && hour < 19) return 'Buenas tardes'
  return 'Buenas noches'
}
