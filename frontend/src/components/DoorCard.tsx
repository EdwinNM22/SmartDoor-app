import { Link } from 'react-router-dom'
import { Lock, LockOpen, Loader2, Wifi } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { useDoorsStore } from '@/stores/useDoorsStore'
import type { Door } from '@/data/doors'
import type { DoorLog } from '@/data/logs'
import { formatLastOpenedBy } from '@/lib/format'
import { cn } from '@/lib/utils'

interface DoorCardProps {
  door: Door
  /** Latest log for this door (who opened last); if null, shows "Never opened". */
  lastOpenedLog?: DoorLog | null
}

export function DoorCard({ door, lastOpenedLog }: DoorCardProps) {
  const isUpdatingDoor = useDoorsStore((s) => s.isUpdatingDoor)

  const handleToggleLock = async (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    await useDoorsStore.getState().getDoors()
    const freshDoors = useDoorsStore.getState().doors
    const freshDoor = freshDoors.find((d) => d.id === door.id)
    if (!freshDoor?.deviceId) {
      toast.error('Esta puerta no está emparejada')
      return
    }
    if (!freshDoor.isOnline) {
      toast.error('La puerta está desconectada')
      return
    }
    useDoorsStore.getState().updateDoor(door.id, { isLocked: !door.isLocked })
  }

  return (
    <Card
      className={cn(
        'touch-manipulation overflow-hidden border-0 bg-card transition-shadow duration-200 ease-out',
        'shadow-[0_1px_3px_0_oklch(0_0_0/0.06),0_1px_2px_-1px_oklch(0_0_0/0.06)] hover:shadow-[0_4px_12px_-2px_oklch(0_0_0/0.08),0_2px_6px_-2px_oklch(0_0_0/0.04)]',
        'dark:shadow-[var(--shadow-sm)] dark:hover:shadow-[var(--shadow)]',
        'min-h-[84px] gap-0 rounded-2xl py-0 sm:min-h-0',
        'border-l-4',
        door.isLocked
          ? 'border-l-zinc-300 dark:border-l-blue-500/50'
          : 'border-l-emerald-500 dark:border-l-emerald-500/90'
      )}
    >
      <Link
        to={`/doors/${door.id}`}
        className="block transition-[transform,box-shadow] duration-200 ease-out active:scale-[0.99]"
      >
        <CardHeader className="flex flex-row items-center justify-between gap-3 px-5 py-4 sm:py-5">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[1rem] font-semibold tracking-tight text-foreground">
              {door.name}
            </p>
            <span
              className={cn(
                'mt-0.5 flex items-center gap-1.5 text-[0.8125rem] font-medium',
                door.deviceId == null
                  ? 'text-muted-foreground'
                  : door.isOnline
                    ? 'text-emerald-600 dark:text-blue-400'
                    : 'text-muted-foreground'
              )}
              aria-label={door.deviceId == null ? 'Sin emparejar' : door.isOnline ? 'Conectado' : 'Desconectado'}
            >
              <Wifi className={cn('size-3.5 shrink-0', door.deviceId != null && !door.isOnline && 'opacity-50')} aria-hidden />
              {door.deviceId == null ? 'Sin emparejar' : door.isOnline ? 'Conectado' : 'Desconectado'}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span
              className={cn(
                'rounded-full px-2.5 py-1 text-[0.6875rem] font-semibold uppercase tracking-wider',
                door.isLocked
                  ? 'bg-zinc-100 text-zinc-600 dark:bg-blue-500/15 dark:text-blue-300'
                  : 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400'
              )}
            >
              {door.isLocked ? 'Cerrado' : 'Abierto'}
            </span>
          </div>
          <span
            className="text-muted-foreground/50 shrink-0 text-[1.25rem] leading-none"
            aria-hidden
          >
            ›
          </span>
        </CardHeader>
      </Link>
      <CardContent className="px-5 pb-4 sm:pb-5">
        <button
          type="button"
          disabled={!door.deviceId || !door.isOnline || isUpdatingDoor}
          onClick={handleToggleLock}
          className={cn(
            'flex w-full items-center justify-center gap-2 rounded-xl py-2.5 px-4 font-semibold text-[0.8125rem] transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50',
            door.isLocked
              ? 'bg-primary text-primary-foreground shadow-md shadow-primary/20 hover:shadow-lg hover:shadow-primary/25 active:scale-[0.99]'
              : 'bg-muted text-muted-foreground hover:bg-muted/80 dark:bg-secondary dark:text-secondary-foreground dark:hover:bg-secondary/80 dark:border dark:border-border'
          )}
        >
          {isUpdatingDoor ? (
            <>
              <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
              {door.isLocked ? 'Abriendo…' : 'Cerrando…'}
            </>
          ) : door.isLocked ? (
            <>
              <LockOpen className="size-4 shrink-0" aria-hidden />
              Abrir puerta
            </>
          ) : (
            <>
              <Lock className="size-4 shrink-0" aria-hidden />
              Cerrar puerta
            </>
          )}
        </button>
        <p className="text-muted-foreground mt-2 text-[0.75rem]">
          {formatLastOpenedBy(lastOpenedLog ?? null)}
        </p>
      </CardContent>
    </Card>
  )
}
