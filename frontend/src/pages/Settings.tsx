import { Moon, Monitor, Sun } from 'lucide-react'
import { useState } from 'react'
import { Navbar } from '@/components/Navbar'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { getStoredTheme, setTheme, type Theme } from '@/lib/theme'
import { cn } from '@/lib/utils'

const themeOptions: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Oscuro', icon: Moon },
  { value: 'system', label: 'Sistema', icon: Monitor },
]

export default function Settings() {
  const [theme, setThemeState] = useState<Theme>(() => getStoredTheme())

  const handleThemeChange = (value: Theme) => {
    setTheme(value)
    setThemeState(value)
  }

  return (
    <div className="min-h-screen min-h-[100dvh]">
      <Navbar
        backTo="/"
        title="Ajustes"
        subtitle="Configura dispositivos y reglas de acceso"
      />

      <main className="mx-auto max-w-lg px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-6 space-y-6">
        <Card className="border-border">
          <CardHeader>
            <CardTitle>Preferencias</CardTitle>
            <CardDescription>
              Apariencia y preferencias de la aplicación.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground mb-3 text-[0.8125rem] font-medium">
              Tema
            </p>
            <div className="flex gap-2">
              {themeOptions.map((opt) => {
                const Icon = opt.icon
                const isSelected = theme === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleThemeChange(opt.value)}
                    className={cn(
                      'flex flex-1 items-center justify-center gap-2 rounded-xl border py-2.5 px-3 text-[0.8125rem] font-medium transition-colors',
                      isSelected
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border bg-muted/30 text-muted-foreground hover:bg-muted/50 hover:text-foreground'
                    )}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden />
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardHeader>
            <CardTitle>Configuración de dispositivos</CardTitle>
            <CardDescription>
              Añade o quita cerraduras y configura sus opciones.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground text-sm">
              Panel de ajustes. Conecta tus dispositivos para empezar.
            </p>
          </CardContent>
        </Card>
      </main>
    </div>
  )
}
