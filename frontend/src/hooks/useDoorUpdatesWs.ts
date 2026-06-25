import { useEffect, useRef } from 'react'
import { useDoorsStore } from '@/stores/useDoorsStore'

function getWebSocketUrl(): string {
  const apiBase = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_IP || '/api'
  if (typeof apiBase === 'string' && apiBase.startsWith('http')) {
    const u = new URL('/ws', apiBase)
    return u.href.replace(/^http/, 'ws')
  }
  if (typeof window !== 'undefined') {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    return `${protocol}//${window.location.host}/ws`
  }
  return 'ws://localhost:3005/ws'
}

export function useDoorUpdatesWs(): void {
  const applyDoorUpdate = useDoorsStore((s) => s.applyDoorUpdate)
  const addLog = useDoorsStore((s) => s.addLog)
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    let ws: WebSocket | null = null
    let closed = false

    const connect = () => {
      if (closed) return
      const url = getWebSocketUrl()
      ws = new WebSocket(url)

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data as string)
          if (data?.type === 'door_update' && data.doorId) {
            applyDoorUpdate({
              doorId: data.doorId,
              isLocked: data.isLocked,
              isOnline: data.isOnline,
            })
          } else if (data?.type === 'door_log' && data.id && data.doorId && data.openedAt != null && data.cardRegisteredName != null) {
            addLog({
              id: data.id,
              doorId: data.doorId,
              openedAt: data.openedAt,
              cardRegisteredName: data.cardRegisteredName,
            })
          }
        } catch {
          // ignore parse errors
        }
      }

      ws.onclose = () => {
        ws = null
        if (!closed) {
          reconnectTimeoutRef.current = setTimeout(connect, 3000)
        }
      }

      ws.onerror = () => {
        // reconnect handled in onclose
      }
    }

    connect()

    return () => {
      closed = true
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current)
        reconnectTimeoutRef.current = null
      }
      if (ws) {
        ws.close()
        ws = null
      }
    }
  }, [applyDoorUpdate, addLog])
}
