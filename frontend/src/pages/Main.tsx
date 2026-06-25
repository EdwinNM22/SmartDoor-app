import { Loader2, Plus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { DoorCard } from '@/components/DoorCard'
import { HistorySheet } from '@/components/HistorySheet'
import { Navbar } from '@/components/Navbar'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useDoorsStore } from '@/stores/useDoorsStore'
import { getLatestLogPerDoor } from '@/data/logs'
import {
  isBLESupported,
  getBLESupportMessage,
  requestDoorAndReadDeviceId,
  writePair,
} from '@/lib/ble'

export default function Main() {
  const navigate = useNavigate()
  const { doors, logs, getDoors, getLogs, createDoor, isCreatingDoor } = useDoorsStore()
  const latestLogByDoor = useMemo(() => getLatestLogPerDoor(logs), [logs])

  const [registerError, setRegisterError] = useState<string | null>(null)
  const [nameDialogOpen, setNameDialogOpen] = useState(false)
  const [confirmName, setConfirmName] = useState('')
  const [pending, setPending] = useState<{
    device: BluetoothDevice
    deviceId: string
    deviceName: string
  } | null>(null)
  const [registerLoading, setRegisterLoading] = useState(false)

  useEffect(() => {
    getDoors()
  }, [getDoors])

  useEffect(() => {
    getLogs().catch(() => {})
  }, [getLogs])

  const handleRegisterTap = useCallback(async () => {
    if (!isBLESupported()) {
      setRegisterError(getBLESupportMessage() || 'Bluetooth no disponible.')
      return
    }
    setRegisterError(null)
    setRegisterLoading(true)
    try {
      const { device, deviceId } = await requestDoorAndReadDeviceId()
      const deviceName = device.name?.trim() || 'Puerta nueva'
      if (doors.some((d) => d.deviceId === deviceId)) {
        setRegisterError('Esta puerta ya está registrada.')
        setRegisterLoading(false)
        return
      }
      setPending({ device, deviceId, deviceName })
      setConfirmName(deviceName)
      setNameDialogOpen(true)
    } catch (e) {
      const err = e as Error
      if ((e as Error)?.name === 'NotFoundError') {
        setRegisterError('No se seleccionó ningún dispositivo.')
      } else if (
        (e as Error)?.message?.includes('Connection') ||
        (e as Error)?.name === 'NetworkError'
      ) {
        setRegisterError(
          'No se pudo conectar a la cerradura. Acércala, asegúrate de que esté en modo emparejamiento y vuelve a intentar.'
        )
      } else {
        setRegisterError(err?.message || 'Error al conectar por Bluetooth.')
      }
    } finally {
      setRegisterLoading(false)
    }
  }, [doors])

  const closeNameDialog = useCallback(() => {
    setNameDialogOpen(false)
    setPending(null)
  }, [])

  const handleConfirmName = useCallback(async () => {
    if (!pending) return
    const name = confirmName.trim() || 'Puerta nueva'
    let newDoor: { id: string } | null = null
    try {
      newDoor = await createDoor({
        name,
        location: 'Por configurar',
        deviceId: pending.deviceId,
      })
      if (!newDoor) return
      setRegisterError(null)
      closeNameDialog()
      navigate(`/doors/${newDoor.id}`, { replace: true })
      await writePair(pending.device, pending.deviceId)
    } catch (e) {
      const err = e as Error & { response?: { data?: { message?: string } }; message?: string }
      const serverMsg = err?.response?.data?.message
      const msg = serverMsg || (err?.message ?? '')
      if (newDoor) {
        toast.error(
          'Puerta registrada. No se pudo enviar el emparejamiento a la cerradura. Acércate y vuelve a intentar desde la página de la puerta.'
        )
      } else {
        if (msg.includes('fetch') || msg.includes('network'))
          setRegisterError('Error de red. Comprueba tu conexión a internet.')
        else if (serverMsg) setRegisterError(serverMsg)
        else setRegisterError(err?.message || 'Error al registrar.')
      }
    }
  }, [pending, confirmName, createDoor, closeNameDialog, navigate])

  return (
    <div className="min-h-screen min-h-[100dvh]">
      <Navbar
        title="Puertas"
        subtitle={`${doors.length} puerta${doors.length !== 1 ? 's' : ''} registrada${doors.length !== 1 ? 's' : ''}`}
        right={
          <div className="flex shrink-0 items-center gap-2">
            <HistorySheet />
            <Link
              to="/settings"
              className="bg-muted/80 text-muted-foreground hover:bg-muted hover:text-foreground active:bg-muted/90 flex min-h-[40px] items-center rounded-full px-4 text-[0.8125rem] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              aria-label="Ajustes"
            >
              Ajustes
            </Link>
          </div>
        }
      />

      <main className="mx-auto max-w-lg px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-6 sm:px-5">
        <ul className="flex flex-col gap-3 sm:gap-4">
          <li>
            <button
              type="button"
              onClick={handleRegisterTap}
              disabled={registerLoading}
              className="flex h-auto w-full items-center justify-start gap-2 rounded-2xl border-2 border-dashed border-border/80 bg-muted/30 py-3 px-5 text-left text-[0.9375rem] font-medium text-muted-foreground shadow-[0_1px_3px_0_oklch(0_0_0/0.06),0_1px_2px_-1px_oklch(0_0_0/0.06)] transition-colors hover:border-primary/50 hover:bg-muted/50 hover:text-foreground disabled:opacity-70 sm:px-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              {registerLoading ? (
                <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
              ) : (
                <Plus className="size-4 shrink-0" aria-hidden />
              )}
              {registerLoading ? 'Conectando…' : 'Registrar puerta'}
            </button>
          </li>
          {registerError && (
            <li>
              <p className="text-destructive text-sm font-medium">{registerError}</p>
            </li>
          )}
          {doors.length === 0 ? (
            <li>
              <p className="text-muted-foreground text-center text-sm">
                No hay puertas registradas. Aquí podrás ver todas las puertas registradas.
              </p>
            </li>
          ) : (
            doors.map((door, index) => (
              <li
                key={door.id}
                className="animate-list-in opacity-0"
                style={{ animationDelay: `${index * 50}ms` }}
              >
                <DoorCard door={door} lastOpenedLog={latestLogByDoor.get(door.id) ?? null} />
              </li>
            ))
          )}
        </ul>

        <Dialog open={nameDialogOpen} onOpenChange={(open) => !open && closeNameDialog()}>
          <DialogContent
            className="rounded-2xl border-border bg-card sm:max-w-sm"
            onOpenAutoFocus={(e) => e.preventDefault()}
          >
            <DialogHeader className="text-left">
              <DialogTitle className="text-[1.125rem] font-bold tracking-tight">
                Nombre de la puerta
              </DialogTitle>
            </DialogHeader>
            <div className="py-2">
              <label
                htmlFor="register-door-name"
                className="text-muted-foreground mb-2 block text-[0.8125rem] font-medium"
              >
                Así aparecerá en la app
              </label>
              <input
                id="register-door-name"
                type="text"
                value={confirmName}
                onChange={(e) => setConfirmName(e.target.value)}
                className="border-border bg-background text-foreground placeholder:text-muted-foreground w-full rounded-xl border px-3.5 py-2.5 text-[0.9375rem] outline-none transition-[box-shadow] focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
                placeholder="p. ej. Entrada principal"
              />
            </div>
            <DialogFooter className="flex flex-row justify-end gap-2 sm:mt-2">
              <Button
                type="button"
                variant="outline"
                onClick={closeNameDialog}
                className="rounded-xl"
                disabled={isCreatingDoor}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={handleConfirmName}
                className="rounded-xl gap-2"
                disabled={isCreatingDoor}
              >
                {isCreatingDoor ? (
                  <>
                    <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
                    Registrando…
                  </>
                ) : (
                  'Registrar'
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  )
}
