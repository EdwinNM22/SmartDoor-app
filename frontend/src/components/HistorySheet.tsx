import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { useDoorsStore } from '@/stores/useDoorsStore'
import { getLogsSortedByOpenedAt, type DoorLog } from '@/data/logs'
import { formatLogTime } from '@/lib/format'

function formatHistoryDate(iso: string): string {
  const d = new Date(iso)
  const now = new Date()
  const today = now.toDateString()
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  const dateStr = d.toDateString()
  if (dateStr === today) return 'Hoy'
  if (dateStr === yesterday.toDateString()) return 'Ayer'
  return d.toLocaleDateString('es', { month: 'short', day: 'numeric' })
}

export function HistorySheet() {
  const [open, setOpen] = useState(false)
  const doors = useDoorsStore((s) => s.doors)
  const logs = useDoorsStore((s) => s.logs)

  const doorNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const d of doors) map.set(d.id, d.name)
    return map
  }, [doors])

  const sortedLogs = useMemo(() => getLogsSortedByOpenedAt(logs), [logs])

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          className="bg-muted/80 text-muted-foreground hover:bg-muted hover:text-foreground active:bg-muted/90 flex min-h-[40px] items-center rounded-full px-4 text-[0.8125rem] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          aria-label="Abrir historial de actividad"
        >
          Historial
        </button>
      </SheetTrigger>
      <SheetContent
        side="right"
        className="flex w-full flex-col border-border bg-card p-0 sm:max-w-md"
      >
        <SheetHeader className="border-b border-border/60 px-4 py-4">
          <SheetTitle className="text-[1.125rem] font-bold tracking-tight">
            Historial de actividad
          </SheetTitle>
          <p className="text-muted-foreground text-[0.8125rem]">
            Todas las aperturas de puertas
          </p>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto">
          {sortedLogs.length === 0 ? (
            <p className="text-muted-foreground px-4 py-6 text-center text-sm">
              No hay actividad aún.
            </p>
          ) : (
          <ul className="divide-y divide-border/60">
            {sortedLogs.map((log, index) => (
              <HistoryRow
                key={log.id}
                log={log}
                doorName={doorNameById.get(log.doorId) ?? 'Desconocido'}
                onNavigate={() => setOpen(false)}
                style={{ animationDelay: `${index * 30}ms` }}
              />
            ))}
          </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}

function HistoryRow({
  log,
  doorName,
  onNavigate,
  style,
}: {
  log: DoorLog
  doorName: string
  onNavigate: () => void
  style?: React.CSSProperties
}) {
  const dateLabel = formatHistoryDate(log.openedAt)
  const time = formatLogTime(log.openedAt)

  return (
    <li className="animate-list-in opacity-0" style={style}>
      <Link
        to={`/doors/${log.doorId}`}
        className="hover:bg-muted/50 active:bg-muted block px-4 py-3 transition-colors"
        onClick={onNavigate}
      >
        <p className="text-foreground text-[0.875rem] font-medium">
          {log.cardRegisteredName}
        </p>
        <p className="text-muted-foreground mt-0.5 text-[0.8125rem]">
          {doorName} · {dateLabel} {time}
        </p>
      </Link>
    </li>
  )
}
