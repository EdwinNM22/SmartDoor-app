import { ChevronRight, CreditCard, Lock, LockOpen, Loader2, Plus, Wifi } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { useNFC } from '@/hooks/useNFC'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Navbar } from '@/components/Navbar'
import { useDoorsStore } from '@/stores/useDoorsStore'
import { type AuthorizedCard } from '@/data/doors'
import { getLogsForDoor, mergeActivityWithDoorLogs, type DoorActivityItem } from '@/data/logs'
import { DatePicker } from '@/components/ui/date-picker'
import { formatLastOpened, formatLogTime } from '@/lib/format'
import { cn } from '@/lib/utils'

const cardShadow =
  'shadow-[0_1px_3px_0_oklch(0_0_0/0.06),0_1px_2px_-1px_oklch(0_0_0/0.06)]'

export default function DoorDetail() {
  const { id } = useParams<{ id: string }>()
  const doors = useDoorsStore((s) => s.doors)
  const logs = useDoorsStore((s) => s.logs)
  const getDoors = useDoorsStore((s) => s.getDoors)
  const getLogs = useDoorsStore((s) => s.getLogs)
  const getDoorActivity = useDoorsStore((s) => s.getDoorActivity)
  const updateCard = useDoorsStore((s) => s.updateCard)
  const removeCard = useDoorsStore((s) => s.removeCard)
  const addCard = useDoorsStore((s) => s.addCard)
  const updateDoor = useDoorsStore((s) => s.updateDoor)
  const isUpdatingDoor = useDoorsStore((s) => s.isUpdatingDoor)
  const navigate = useNavigate()
  const door = id ? doors.find((d) => d.id === id) : undefined

  const [scanDialogOpen, setScanDialogOpen] = useState(false)
  const [allCardsDialogOpen, setAllCardsDialogOpen] = useState(false)
  const [allActivityDialogOpen, setAllActivityDialogOpen] = useState(false)
  const [selectedCard, setSelectedCard] = useState<AuthorizedCard | null>(null)
  const [cardDialogOpen, setCardDialogOpen] = useState(false)
  const [cardEditName, setCardEditName] = useState('')
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false)
  const [scanCardName, setScanCardName] = useState('')
  const [activityDateFilter, setActivityDateFilter] = useState<'all' | 'week' | string>('all')
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [unpairDialogOpen, setUnpairDialogOpen] = useState(false)
  const [activity, setActivity] = useState<DoorActivityItem[]>([])
  const [optimisticOpen, setOptimisticOpen] = useState<{ doorId: string; at: string } | null>(null)

  const { status: nfcStatus, lastUid: scannedUid, error: nfcError, clearLastUid } = useNFC(scanDialogOpen)

  const openCardDialog = (card: AuthorizedCard) => {
    setSelectedCard(card)
    setCardEditName(card.registeredName)
    setCardDialogOpen(true)
    setAllCardsDialogOpen(false)
  }

  const refetchActivity = () => {
    if (door?.id) getDoorActivity(door.id).then(setActivity).catch(() => setActivity([]))
  }

  const saveAndCloseCardDialog = async () => {
    if (!selectedCard || !door) {
      setCardDialogOpen(false)
      setSelectedCard(null)
      return
    }
    const newName = cardEditName.trim()
    if (newName && newName !== selectedCard.registeredName) {
      await updateCard(door.id, selectedCard.id, newName)
      refetchActivity()
    }
    setCardDialogOpen(false)
    setSelectedCard(null)
  }

  const handleRemoveAccess = async () => {
    if (!selectedCard || !door) return
    await removeCard(door.id, selectedCard.id)
    refetchActivity()
    setConfirmRemoveOpen(false)
    setCardDialogOpen(false)
    setSelectedCard(null)
  }

  // If scanned card already exists (same id in list), open edit dialog instead of add flow
  useEffect(() => {
    if (!scannedUid || !door) return
    const cardId = `nfc-${scannedUid.replace(/:/g, '')}`
    const existing = door.authorizedCards.find((c) => c.id === cardId)
    if (existing) {
      setScanDialogOpen(false)
      setSelectedCard(existing)
      setCardEditName(existing.registeredName)
      setCardDialogOpen(true)
      setAllCardsDialogOpen(false)
      clearLastUid()
      setScanCardName('')
    }
  }, [scannedUid, door, clearLastUid])

  useEffect(() => {
    if (id) {
      getDoors()
      getLogs().catch(() => {})
      getDoorActivity(id).then(setActivity).catch(() => setActivity([]))
    }
  }, [id, getDoors, getLogs, getDoorActivity])

  const mergedActivity = useMemo(() => {
    const base =
      door?.id
        ? mergeActivityWithDoorLogs(activity, getLogsForDoor(logs, door.id), door.id)
        : activity
    if (!door?.id || !optimisticOpen || optimisticOpen.doorId !== door.id) return base
    const hasRecentAppOpen = base.some(
      (item) =>
        item.type === 'opened' &&
        item.cardRegisteredName === 'La aplicación' &&
        Math.abs(new Date(item.at).getTime() - new Date(optimisticOpen.at).getTime()) < 5000
    )
    if (hasRecentAppOpen) return base
    const optimisticItem: DoorActivityItem = {
      type: 'opened',
      id: 'optimistic-app',
      doorId: door.id,
      at: optimisticOpen.at,
      cardRegisteredName: 'La aplicación',
    }
    return [optimisticItem, ...base]
  }, [activity, logs, door?.id, optimisticOpen])

  const filteredActivity = useMemo(() => {
    const now = new Date()
    if (activityDateFilter === 'all') return mergedActivity
    if (activityDateFilter === 'week') {
      const day = now.getDay()
      const mondayOffset = day === 0 ? -6 : 1 - day
      const weekStart = new Date(now)
      weekStart.setDate(weekStart.getDate() + mondayOffset)
      weekStart.setHours(0, 0, 0, 0)
      return mergedActivity.filter((item) => {
        const at = new Date(item.at)
        return at >= weekStart && at <= now
      })
    }
    if (activityDateFilter && /^\d{4}-\d{2}-\d{2}$/.test(activityDateFilter)) {
      return mergedActivity.filter((item) => item.at.slice(0, 10) === activityDateFilter)
    }
    return mergedActivity
  }, [mergedActivity, activityDateFilter])

  if (!door) {
    return (
      <div className="min-h-screen min-h-[100dvh]">
        <Navbar backTo="/" title="Puerta no encontrada" />
        <main className="mx-auto max-w-lg px-4 py-8">
          <p className="text-muted-foreground text-sm">
            Esta puerta no existe o fue eliminada.
          </p>
        </main>
      </div>
    )
  }

  const effectiveCards: AuthorizedCard[] = door.authorizedCards ?? []
  const displayedCards = effectiveCards.slice(0, 3)
  const hasMoreCards = effectiveCards.length > 3
  const displayedActivity = filteredActivity.slice(0, 5)
  const hasMoreActivity = filteredActivity.length > 5

  return (
    <div className="min-h-screen min-h-[100dvh]">
      <Navbar
        backTo="/"
        title={door.name}
        subtitle={door.location}
      />

      <main className="mx-auto max-w-lg px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-6 sm:px-5 animate-in fade-in duration-300">
        {/* Status block – lock/unlock via MQTT */}
        <Card
          className={cn(
            'border-0 bg-card rounded-2xl mb-5 py-0',
            cardShadow,
            'border-l-4',
            door.isLocked
              ? 'border-l-zinc-300 dark:border-l-zinc-600'
              : 'border-l-emerald-500'
          )}
        >
          <CardContent className="flex flex-col gap-3 px-4 py-3">
            <div className="flex flex-row items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-foreground text-[0.875rem] font-semibold">
                  {door.isLocked ? 'Cerrado' : 'Abierto'}
                </p>
                <p className="text-muted-foreground truncate text-[0.75rem]">
                  Última apertura {formatLastOpened(door.lastOpenedAt)}
                </p>
                {door.deviceId != null && (
                  <p
                    className={cn(
                      'mt-1 flex items-center gap-1.5 text-[0.75rem]',
                      door.isOnline
                        ? 'text-emerald-600 dark:text-blue-400'
                        : 'text-muted-foreground'
                    )}
                  >
                    <Wifi
                      className={cn('size-3.5 shrink-0', !door.isOnline && 'opacity-50')}
                      aria-hidden
                    />
                    {door.isOnline ? 'Conectado' : 'Desconectado'}
                  </p>
                )}
              </div>
              <span
                className={cn(
                  'shrink-0 rounded-full px-2.5 py-1 text-[0.6875rem] font-semibold uppercase tracking-wider',
                  door.isLocked
                    ? 'bg-zinc-100 text-zinc-600 dark:bg-blue-500/15 dark:text-blue-300'
                    : 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400'
                )}
              >
                {door.isLocked ? 'Cerrado' : 'Abierto'}
              </span>
            </div>
            <button
              type="button"
              disabled={!door.deviceId || !door.isOnline || isUpdatingDoor}
              onClick={async () => {
                await getDoors()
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
                setOptimisticOpen({ doorId: door.id, at: new Date().toISOString() })
                updateDoor(door.id, { isLocked: !door.isLocked })
                  .then(() => refetchActivity())
                  .finally(() => setOptimisticOpen(null))
              }}
              className={cn(
                'flex w-full items-center justify-center gap-3 rounded-2xl py-3.5 px-5 font-semibold text-[0.9375rem] transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50',
                door.isLocked
                  ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/25 hover:shadow-xl hover:shadow-primary/30 active:scale-[0.99]'
                  : 'bg-muted text-muted-foreground hover:bg-muted/80 dark:bg-secondary dark:text-secondary-foreground dark:hover:bg-secondary/80 dark:border dark:border-border'
              )}
            >
              {isUpdatingDoor ? (
                <>
                  <Loader2 className="size-5 shrink-0 animate-spin" aria-hidden />
                  {door.isLocked ? 'Abriendo…' : 'Cerrando…'}
                </>
              ) : door.isLocked ? (
                <>
                  <LockOpen className="size-5 shrink-0" aria-hidden />
                  Abrir puerta
                </>
              ) : (
                <>
                  <Lock className="size-5 shrink-0" aria-hidden />
                  Cerrar puerta
                </>
              )}
            </button>
          </CardContent>
        </Card>

        {/* Authorized cards */}
        <h2 className="text-muted-foreground mb-3 text-[0.8125rem] font-semibold uppercase tracking-wider">
          Tarjetas autorizadas ({effectiveCards.length})
        </h2>
        <ul className="mb-6 flex flex-col gap-2">
          <li>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setScanDialogOpen(true)}
              className={cn(
                'h-auto w-full justify-start gap-2 rounded-2xl border-2 border-dashed border-border/80 bg-muted/30 py-3 text-[0.9375rem] font-medium text-muted-foreground hover:border-primary/50 hover:bg-muted/50 hover:text-foreground',
                cardShadow
              )}
            >
              <Plus className="size-4 shrink-0" aria-hidden />
              Añadir tarjeta
            </Button>
          </li>
          {displayedCards.map((card) => (
            <li key={card.id}>
              <Button
                type="button"
                variant="ghost"
                onClick={() => openCardDialog(card)}
                className={cn(
                  'h-auto w-full justify-start gap-2 rounded-2xl border-0 bg-card px-5 py-3 text-left font-medium hover:bg-muted/50 sm:px-6',
                  cardShadow
                )}
              >
                <span className="min-w-0 flex-1 truncate text-foreground text-[0.9375rem]">
                  {card.registeredName}
                </span>
                <ChevronRight className="text-muted-foreground/60 size-4 shrink-0" aria-hidden />
              </Button>
            </li>
          ))}
          {hasMoreCards && (
            <li>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setAllCardsDialogOpen(true)}
                className={cn(
                  'h-auto w-full justify-center gap-1.5 rounded-2xl py-3 text-[0.8125rem] font-medium text-muted-foreground hover:bg-muted/50 hover:text-foreground',
                  cardShadow
                )}
              >
                Ver las {effectiveCards.length} tarjetas
                <ChevronRight className="size-3.5" aria-hidden />
              </Button>
            </li>
          )}
        </ul>

        {/* Activity */}
        {filteredActivity.length > 0 && (
          <>
            <h2 className="text-muted-foreground mb-3 text-[0.8125rem] font-semibold uppercase tracking-wider">
              Actividad ({filteredActivity.length})
            </h2>
            <ul className="flex flex-col gap-2">
              {displayedActivity.map((item) => (
                <li key={item.id}>
                  <Card className={cn('border-0 bg-card rounded-2xl py-3', cardShadow)}>
                    <CardContent className="px-5 sm:px-6">
                      <p className="text-foreground text-[0.8125rem]">
                        {item.type === 'opened' && (
                          <>
                            <span className="font-semibold">{item.cardRegisteredName}</span>
                            {' abrió la puerta a las '}
                            <span className="text-muted-foreground">{formatLogTime(item.at)}</span>
                          </>
                        )}
                        {item.type === 'card_added' && (
                          <>
                            Tarjeta <span className="font-semibold">{item.cardRegisteredName}</span>
                            {' añadida a las '}
                            <span className="text-muted-foreground">{formatLogTime(item.at)}</span>
                          </>
                        )}
                        {item.type === 'card_renamed' && (
                          <>
                            Tarjeta <span className="font-semibold">{item.previousName}</span>
                            {' renombrada a '}
                            <span className="font-semibold">{item.cardRegisteredName}</span>
                            {' a las '}
                            <span className="text-muted-foreground">{formatLogTime(item.at)}</span>
                          </>
                        )}
                        {item.type === 'card_removed' && (
                          <>
                            Tarjeta <span className="font-semibold">{item.cardRegisteredName}</span>
                            {' eliminada a las '}
                            <span className="text-muted-foreground">{formatLogTime(item.at)}</span>
                          </>
                        )}
                      </p>
                    </CardContent>
                  </Card>
                </li>
              ))}
              {hasMoreActivity && (
                <li>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setAllActivityDialogOpen(true)}
                    className={cn(
                      'h-auto w-full justify-center gap-1.5 rounded-2xl py-3 text-[0.8125rem] font-medium text-muted-foreground hover:bg-muted/50 hover:text-foreground',
                      cardShadow
                    )}
                  >
                    Ver las {filteredActivity.length} actividades
                    <ChevronRight className="size-3.5" aria-hidden />
                  </Button>
                </li>
              )}
            </ul>
          </>
        )}

        {/* Unpair = hide from app (data kept); Delete = remove from DB (with confirmation) */}
        <div className="mt-8 pt-6 border-t border-border/60 space-y-3">
          <Button
            type="button"
            variant="outline"
            className="w-full rounded-xl text-muted-foreground border-dashed"
            disabled={isUpdatingDoor}
            onClick={() => setUnpairDialogOpen(true)}
          >
            Desemparejar puerta
          </Button>
          <Button
            type="button"
            variant="outline"
            className="w-full rounded-xl text-destructive border-destructive/30 hover:bg-destructive/10 hover:text-destructive"
            disabled={isUpdatingDoor}
            onClick={() => setDeleteDialogOpen(true)}
          >
            Eliminar puerta y registros
          </Button>
        </div>
      </main>

      <Dialog
        open={scanDialogOpen}
        onOpenChange={(open) => {
          if (!open) {
            clearLastUid()
            setScanCardName('')
          }
          setScanDialogOpen(open)
        }}
      >
        <DialogContent
          className="rounded-2xl border-border bg-card p-0 gap-0 overflow-hidden sm:max-w-sm"
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <DialogHeader className="px-5 pt-5 pb-4 text-left">
            <DialogTitle className="text-[1.125rem] font-bold tracking-tight">
              Añadir tarjeta autorizada
            </DialogTitle>
            <DialogDescription className="text-[0.8125rem]">
              {scannedUid
                ? 'Pon un nombre y añade la tarjeta.'
                : 'Activa el NFC y acerca la tarjeta a la parte trasera del móvil.'}
            </DialogDescription>
          </DialogHeader>
          <div className="border-t border-border/60 px-5 py-6">
            {(nfcStatus === 'unsupported' || nfcStatus === 'insecure' || nfcStatus === 'error') && (
              <div className="rounded-xl bg-muted/40 px-4 py-3">
                <p className="text-destructive text-[0.8125rem] font-medium">
                  {nfcError ?? 'NFC no disponible'}
                </p>
                <p className="text-muted-foreground mt-1 text-[0.75rem]">
                  Usa Chrome en Android con HTTPS o localhost. Activa el NFC en ajustes del sistema.
                </p>
              </div>
            )}
            {nfcStatus === 'scanning' && !scannedUid && !nfcError && (
              <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border/80 bg-muted/20 py-10">
                <CreditCard className="text-muted-foreground size-10" aria-hidden />
                <p className="text-muted-foreground text-center text-[0.8125rem] font-medium">
                  Esperando tarjeta…
                </p>
                <p className="text-muted-foreground/80 text-center text-[0.75rem]">
                  Coloca la tarjeta contra la parte trasera del móvil.
                </p>
              </div>
            )}
            {scannedUid && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <label htmlFor="scan-card-name" className="text-muted-foreground text-[0.8125rem] font-medium">
                    Nombre registrado
                  </label>
                  <input
                    id="scan-card-name"
                    type="text"
                    value={scanCardName}
                    onChange={(e) => setScanCardName(e.target.value)}
                    className="border-border bg-background text-foreground placeholder:text-muted-foreground w-full rounded-xl border px-3.5 py-2.5 text-[0.9375rem] outline-none transition-[box-shadow] focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
                    placeholder="p. ej. María García"
                  />
                </div>
                <Button
                  type="button"
                  onClick={async () => {
                    const name = scanCardName.trim()
                    if (!name || !door || !scannedUid) return
                    await addCard(door.id, name, scannedUid)
                    refetchActivity()
                    clearLastUid()
                    setScanCardName('')
                    setScanDialogOpen(false)
                  }}
                  disabled={!scanCardName.trim() || !scannedUid}
                  className="rounded-xl"
                >
                  Añadir tarjeta
                </Button>
                <p className="text-muted-foreground text-[0.8125rem]">
                  La tarjeta quedará autorizada cuando la puerta se conecté a la red Wi-Fi.
                </p>
              </div>
            )}
          </div>
          <DialogFooter className="border-t border-border/60 px-5 py-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                clearLastUid()
                setScanCardName('')
                setScanDialogOpen(false)
              }}
              className="rounded-xl"
            >
              Cancelar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={allCardsDialogOpen} onOpenChange={setAllCardsDialogOpen}>
        <DialogContent className="flex max-h-[85dvh] flex-col rounded-2xl border-border bg-card p-0 gap-0 overflow-hidden sm:max-w-sm">
          <DialogHeader className="shrink-0 px-5 pt-5 pb-3 text-left">
            <DialogTitle className="text-[1.125rem] font-bold tracking-tight">
              Todas las tarjetas autorizadas
            </DialogTitle>
            <DialogDescription className="text-[0.8125rem]">
              {effectiveCards.length} tarjeta{effectiveCards.length !== 1 ? 's' : ''} pueden abrir esta puerta.
            </DialogDescription>
          </DialogHeader>
          <ul className="flex-1 overflow-y-auto border-t border-border/60 divide-y divide-border/60">
            {effectiveCards.map((card) => (
              <li key={card.id} className="px-3 first:pt-2 last:pb-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => openCardDialog(card)}
                  className="h-auto w-full justify-start rounded-lg py-3 px-3 text-left font-medium hover:bg-muted/50"
                >
                  <span className="text-foreground text-[0.9375rem]">{card.registeredName}</span>
                  {!card.cardUid && (
                    <span className="text-muted-foreground ml-2 text-[0.75rem]">(pendiente de registrar)</span>
                  )}
                  <ChevronRight className="text-muted-foreground/60 ml-auto size-4 shrink-0" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
          <DialogFooter className="shrink-0 border-t border-border/60 px-5 py-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAllCardsDialogOpen(false)}
              className="rounded-xl"
            >
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {selectedCard && (
        <Dialog open={cardDialogOpen} onOpenChange={(open) => !open && saveAndCloseCardDialog()}>
          <DialogContent
            className="rounded-2xl border-border bg-card p-0 gap-0 overflow-hidden sm:max-w-sm"
            onOpenAutoFocus={(e) => e.preventDefault()}
          >
            <DialogHeader className="px-5 pt-5 pb-1 text-left">
              <p className="text-muted-foreground mb-1 text-[0.6875rem] font-semibold uppercase tracking-wider">
                Tarjeta autorizada
              </p>
              <DialogTitle className="text-[1.125rem] font-bold tracking-tight text-foreground">
                Editar esta tarjeta
              </DialogTitle>
            </DialogHeader>
            <div className="px-5 py-2">
              <label htmlFor="card-name" className="text-muted-foreground mb-2 block text-[0.8125rem] font-medium">
                Nombre registrado
              </label>
              <input
                id="card-name"
                type="text"
                value={cardEditName}
                onChange={(e) => setCardEditName(e.target.value)}
                className="border-border bg-background text-foreground placeholder:text-muted-foreground w-full rounded-xl border px-3.5 py-2.5 text-[0.9375rem] outline-none transition-[box-shadow] focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
                placeholder="p. ej. María García"
              />
            </div>
            <DialogFooter className="flex flex-row justify-end gap-2 border-t border-border/50 px-5 py-4">
              <Button
                type="button"
                variant="outline"
                onClick={saveAndCloseCardDialog}
                className="rounded-xl min-w-[72px]"
              >
                Cerrar
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => setConfirmRemoveOpen(true)}
                className="rounded-xl min-w-[100px]"
              >
                Quitar acceso
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      <Dialog open={confirmRemoveOpen} onOpenChange={setConfirmRemoveOpen}>
        <DialogContent className="rounded-2xl border-border bg-card sm:max-w-sm">
          <DialogHeader className="text-left">
            <DialogTitle className="text-[1.125rem] font-bold tracking-tight">
              ¿Quitar acceso?
            </DialogTitle>
            <DialogDescription className="text-[0.8125rem] mt-1">
              {(selectedCard ? (cardEditName.trim() || selectedCard.registeredName) : 'This card')} will no longer be able to open this door.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex flex-row justify-end gap-2 sm:mt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmRemoveOpen(false)}
              className="rounded-xl"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleRemoveAccess}
              className="rounded-xl"
            >
              Quitar acceso
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={unpairDialogOpen} onOpenChange={setUnpairDialogOpen}>
        <DialogContent className="rounded-2xl border-border bg-card sm:max-w-sm">
          <DialogHeader className="text-left">
            <DialogTitle className="text-[1.125rem] font-bold tracking-tight">
              Desemparejar puerta
            </DialogTitle>
            <DialogDescription className="text-[0.8125rem] mt-1">
              La puerta se ocultará de la lista y la cerradura pasará a modo emparejamiento. Los registros y tarjetas se conservan. Podrás volver a emparechar la misma cerradura desde la pantalla principal.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex flex-row justify-end gap-2 sm:mt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setUnpairDialogOpen(false)}
              className="rounded-xl"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={isUpdatingDoor}
              onClick={async () => {
                await useDoorsStore.getState().unpairDoor(door.id)
                setUnpairDialogOpen(false)
                navigate('/')
              }}
              className="rounded-xl"
            >
              Desemparejar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent className="rounded-2xl border-border bg-card sm:max-w-sm">
          <DialogHeader className="text-left">
            <DialogTitle className="text-[1.125rem] font-bold tracking-tight text-destructive">
              Eliminar puerta
            </DialogTitle>
            <DialogDescription className="text-[0.8125rem] mt-1">
              Se eliminará la puerta y todos sus registros de apertura. Esta acción no se puede deshacer.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex flex-row justify-end gap-2 sm:mt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteDialogOpen(false)}
              className="rounded-xl"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isUpdatingDoor}
              onClick={async () => {
                await useDoorsStore.getState().deleteDoor(door.id)
                setDeleteDialogOpen(false)
                navigate('/')
              }}
              className="rounded-xl"
            >
              Eliminar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={allActivityDialogOpen}
        onOpenChange={(open) => {
          setAllActivityDialogOpen(open)
          if (open) refetchActivity()
          if (!open) setActivityDateFilter('all')
        }}
      >
        <DialogContent className="flex max-h-[85dvh] flex-col rounded-2xl border-border bg-card p-0 gap-0 overflow-hidden sm:max-w-sm">
          <DialogHeader className="shrink-0 px-5 pt-5 pb-3 text-left">
            <DialogTitle className="text-[1.125rem] font-bold tracking-tight">
              Toda la actividad
            </DialogTitle>
            <DialogDescription className="text-[0.8125rem]">
              {filteredActivity.length} evento{filteredActivity.length !== 1 ? 's' : ''} en esta puerta.
            </DialogDescription>
          </DialogHeader>
          <div className="shrink-0 border-t border-border/60 px-4 py-3">
            <p className="text-muted-foreground mb-2 text-[0.6875rem] font-semibold uppercase tracking-wider">
              Ver por fecha
            </p>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant={activityDateFilter === 'all' ? 'secondary' : 'outline'}
                size="sm"
                onClick={() => setActivityDateFilter('all')}
                className="rounded-lg text-[0.8125rem] shrink-0"
              >
                Todo
              </Button>
              <Button
                type="button"
                variant={activityDateFilter === 'week' ? 'secondary' : 'outline'}
                size="sm"
                onClick={() => setActivityDateFilter('week')}
                className="rounded-lg text-[0.8125rem] shrink-0"
              >
                Semana
              </Button>
              <div className="min-w-0 flex-1">
                <DatePicker
                  placeholder="Seleccionar fecha"
                  value={
                    activityDateFilter && /^\d{4}-\d{2}-\d{2}$/.test(activityDateFilter)
                      ? new Date(activityDateFilter + 'T00:00:00')
                      : undefined
                  }
                  onChange={(date) =>
                    setActivityDateFilter(date ? date.toISOString().slice(0, 10) : 'all')
                  }
                  className="text-[0.8125rem] h-9"
                />
              </div>
            </div>
          </div>
          <ul className="flex-1 overflow-y-auto border-t border-border/60 divide-y divide-border/60">
            {filteredActivity.map((item) => (
              <li key={item.id} className="px-3 first:pt-2 last:pb-2">
                <div className="rounded-lg py-3 px-3">
                  <p className="text-foreground text-[0.8125rem]">
                    {item.type === 'opened' && (
                      <>
                        <span className="font-semibold">{item.cardRegisteredName}</span>
                        {' abrió la puerta a las '}
                        <span className="text-muted-foreground">{formatLogTime(item.at)}</span>
                      </>
                    )}
                    {item.type === 'card_added' && (
                      <>
                        Tarjeta <span className="font-semibold">{item.cardRegisteredName}</span>
                        {' añadida a las '}
                        <span className="text-muted-foreground">{formatLogTime(item.at)}</span>
                      </>
                    )}
                    {item.type === 'card_renamed' && (
                      <>
                        Tarjeta <span className="font-semibold">{item.previousName}</span>
                        {' renombrada a '}
                        <span className="font-semibold">{item.cardRegisteredName}</span>
                        {' a las '}
                        <span className="text-muted-foreground">{formatLogTime(item.at)}</span>
                      </>
                    )}
                    {item.type === 'card_removed' && (
                      <>
                        Tarjeta <span className="font-semibold">{item.cardRegisteredName}</span>
                        {' eliminada a las '}
                        <span className="text-muted-foreground">{formatLogTime(item.at)}</span>
                      </>
                    )}
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <DialogFooter className="shrink-0 border-t border-border/60 px-5 py-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAllActivityDialogOpen(false)}
              className="rounded-xl"
            >
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
