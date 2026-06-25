/** Format ISO date for "last opened" — e.g. "Hoy 9:15", "Ayer 18:00" */
export function formatLastOpened(iso: string | null): string {
  if (!iso) return 'Nunca'
  const d = new Date(iso)
  const now = new Date()
  const today = now.toDateString()
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  const dateStr = d.toDateString()
  const time = d.toLocaleTimeString('es', {
    hour: '2-digit',
    minute: '2-digit',
  })
  if (dateStr === today) return `Hoy ${time}`
  if (dateStr === yesterday.toDateString()) return `Ayer ${time}`
  return d.toLocaleDateString('es', { month: 'short', day: 'numeric' }) + ` ${time}`
}

/** Format ISO time for logs — e.g. "09:57" */
export function formatLogTime(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleTimeString('es', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

/** Format "Who opened when" for main page — e.g. "María abrió 16 feb 08:32" o "Nunca abierta" */
export function formatLastOpenedBy(log: { cardRegisteredName: string; openedAt: string } | null): string {
  if (!log) return 'Nunca abierta'
  const d = new Date(log.openedAt)
  const now = new Date()
  const today = now.toDateString()
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  const dateStr = d.toDateString()
  const time = d.toLocaleTimeString('es', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  let dateLabel: string
  if (dateStr === today) dateLabel = 'Hoy'
  else if (dateStr === yesterday.toDateString()) dateLabel = 'Ayer'
  else dateLabel = d.toLocaleDateString('es', { month: 'short', day: 'numeric' })
  return `${log.cardRegisteredName} abrió ${dateLabel} ${time}`
}
