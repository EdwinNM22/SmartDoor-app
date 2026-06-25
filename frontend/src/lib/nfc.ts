/**
 * Web NFC API – read NFC tag UID (serial number).
 * Requires: HTTPS or localhost, user gesture to start, Android Chrome / supported browser.
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Web_NFC_API
 */

declare global {
  interface Window {
    NDEFReader?: new () => NDEFReaderInstance
  }
}

interface NDEFReaderInstance {
  addEventListener(
    type: 'reading',
    callback: (event: NDEFReadingEvent) => void,
    options?: { once?: boolean }
  ): void
  removeEventListener(type: 'reading', callback: (event: NDEFReadingEvent) => void): void
  scan(options?: { signal?: AbortSignal }): Promise<void>
}

interface NDEFReadingEvent {
  serialNumber: string
}

export function isNFCSupported(): boolean {
  if (typeof window === 'undefined') return false
  return 'NDEFReader' in window && window.NDEFReader != null
}

export function isSecureContext(): boolean {
  return typeof window !== 'undefined' && window.isSecureContext
}

export type NFCScanResult = {
  serialNumber: string
}

export type NFCScanCallbacks = {
  onTagRead: (result: NFCScanResult) => void
  onError?: (error: Error) => void
}

let reader: NDEFReaderInstance | null = null
let abortController: AbortController | null = null

export async function startNFCScan(callbacks: NFCScanCallbacks): Promise<void> {
  const { onTagRead, onError } = callbacks
  if (!isNFCSupported()) {
    onError?.(new Error('NFC is not supported in this browser. Use Chrome on Android with HTTPS or localhost.'))
    return
  }
  if (!isSecureContext()) {
    onError?.(new Error('NFC requires a secure context (HTTPS or localhost).'))
    return
  }

  stopNFCScan()

  try {
    reader = new window.NDEFReader!()
    abortController = new AbortController()

    reader.addEventListener('reading', (event: NDEFReadingEvent) => {
      const serialNumber = event.serialNumber ?? ''
      if (serialNumber) {
        onTagRead({ serialNumber })
      }
    })

    await reader.scan({ signal: abortController.signal })
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err))
    if (error.name === 'AbortError') return
    onError?.(error)
  }
}

export function stopNFCScan(): void {
  if (abortController) {
    abortController.abort()
    abortController = null
  }
  reader = null
}
