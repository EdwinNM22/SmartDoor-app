import { createContext, useContext, useState, type ReactNode } from 'react'
import type { Door } from '@/data/doors'
import type { DoorLog } from '@/data/logs'

interface AppDataContextValue {
  doors: Door[]
  setDoors: React.Dispatch<React.SetStateAction<Door[]>>
  logs: DoorLog[]
  setLogs: React.Dispatch<React.SetStateAction<DoorLog[]>>
}

const AppDataContext = createContext<AppDataContextValue | null>(null)

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [doors, setDoors] = useState<Door[]>([])
  const [logs, setLogs] = useState<DoorLog[]>([])
  return (
    <AppDataContext.Provider value={{ doors, setDoors, logs, setLogs }}>
      {children}
    </AppDataContext.Provider>
  )
}

export function useAppData() {
  const ctx = useContext(AppDataContext)
  if (!ctx) throw new Error('useAppData must be used within AppDataProvider')
  return ctx
}
