import { useCallback, useEffect, useState } from 'react'
import { isNFCSupported, isSecureContext, startNFCScan, stopNFCScan } from '@/lib/nfc'

export type NFCStatus = 'idle' | 'scanning' | 'unsupported' | 'insecure' | 'error'

export function useNFC(active: boolean) {
  const [status, setStatus] = useState<NFCStatus>('idle')
  const [lastUid, setLastUid] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleTagRead = useCallback((result: { serialNumber: string }) => {
    setLastUid(result.serialNumber)
    setError(null)
  }, [])

  const handleError = useCallback((err: Error) => {
    setError(err.message)
    setStatus('error')
  }, [])

  useEffect(() => {
    if (!active) {
      stopNFCScan()
      setStatus('idle')
      return
    }

    if (!isNFCSupported()) {
      setStatus('unsupported')
      setError('NFC is not supported. Use Chrome on Android (HTTPS or localhost).')
      return
    }
    if (!isSecureContext()) {
      setStatus('insecure')
      setError('NFC requires HTTPS or localhost.')
      return
    }

    setStatus('scanning')
    setLastUid(null)
    setError(null)

    startNFCScan({
      onTagRead: handleTagRead,
      onError: handleError,
    }).catch(handleError)

    return () => {
      stopNFCScan()
      setStatus('idle')
    }
  }, [active, handleTagRead, handleError])

  const clearLastUid = useCallback(() => {
    setLastUid(null)
  }, [])

  return { status, lastUid, error, clearLastUid, isSupported: isNFCSupported(), isSecure: isSecureContext() }
}
