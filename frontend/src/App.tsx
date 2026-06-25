import { useEffect } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { AppDataProvider } from '@/context/AppData'
import { useDoorsStore } from '@/stores/useDoorsStore'
import { useDoorUpdatesWs } from '@/hooks/useDoorUpdatesWs'
import DoorDetail from '@/pages/DoorDetail'
import Main from '@/pages/Main'
import Settings from '@/pages/Settings'
import NotFound from '@/pages/NotFound'
import Error from '@/pages/Error'

function RefreshDoorsOnVisible() {
  const getDoors = useDoorsStore((s) => s.getDoors)
  const getLogs = useDoorsStore((s) => s.getLogs)
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        getDoors()
        getLogs().catch(() => {})
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [getDoors, getLogs])
  return null
}

function App() {
  useDoorUpdatesWs()

  return (
    <BrowserRouter>
      <Toaster theme="dark" richColors position="bottom-right" />
      <AppDataProvider>
        <RefreshDoorsOnVisible />
        <Routes>
          <Route path="/" element={<Main />} errorElement={<Error />} />
          <Route path="/doors/:id" element={<DoorDetail />} errorElement={<Error />} />
          <Route path="/settings" element={<Settings />} errorElement={<Error />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </AppDataProvider>
    </BrowserRouter>
  )
}

export default App
