/**
 * Web Bluetooth API for door pairing (unpaired ESP32s only).
 * Requires HTTPS or localhost. UUIDs must match firmware config.h (BLE_SERVICE_UUID, etc.).
 */

/** Service UUID – must match config.h BLE_SERVICE_UUID. */
export const DOOR_SERVICE_UUID = '8f3c7a20-5d11-4e92-9b6e-1a2c3d4f5e6a'
/** Read: deviceId – must match config.h BLE_CHAR_DEVICE_ID_UUID. */
export const DOOR_CHAR_DEVICE_ID = '8f3c7a21-5d11-4e92-9b6e-1a2c3d4f5e6a'
/** Write: pair – must match config.h BLE_CHAR_PAIR_UUID. */
export const DOOR_CHAR_PAIR = '8f3c7a22-5d11-4e92-9b6e-1a2c3d4f5e6a'

export interface DiscoveredDevice {
  id: string
  name: string
  rssi?: number
  device: BluetoothDevice
  /** Set when we read it right after picker (avoids reconnecting later). */
  deviceId?: string
}

/** Whether the browser supports Web Bluetooth (secure context + API). */
export function isBLESupported(): boolean {
  if (typeof navigator === 'undefined') return false
  return !!(
    navigator.bluetooth &&
    (window.isSecureContext || window.location?.hostname === 'localhost')
  )
}

/** Human-readable reason when BLE is not available. */
export function getBLESupportMessage(): string {
  if (typeof navigator === 'undefined') return 'Entorno no soportado.'
  if (!navigator.bluetooth) return 'Bluetooth no está disponible en este navegador. Usa Chrome en Android o escritorio.'
  if (!window.isSecureContext && window.location?.hostname !== 'localhost') {
    return 'Bluetooth requiere HTTPS. Abre la app con HTTPS para buscar dispositivos.'
  }
  return ''
}

/** Connect, read deviceId characteristic. If keepConnected, do NOT disconnect (reuse connection for writePair later). */
export async function readDeviceId(device: BluetoothDevice, options?: { keepConnected?: boolean }): Promise<string> {
  const tryConnect = async (): Promise<string> => {
    const server = await device.gatt!.connect()
    const service = await server.getPrimaryService(DOOR_SERVICE_UUID)
    const char = await service.getCharacteristic(DOOR_CHAR_DEVICE_ID)
    const value = await char.readValue()
    const decoder = new TextDecoder()
    const out = decoder.decode(value).trim() || ''
    if (!options?.keepConnected) server.disconnect()
    return out
  }
  try {
    return await tryConnect()
  } catch (e) {
    await new Promise((r) => setTimeout(r, 800))
    return tryConnect()
  }
}

/** Connect, write deviceId to pair characteristic; ESP saves and reboots. Retries once on failure. */
export async function writePair(device: BluetoothDevice, deviceId: string): Promise<void> {
  const tryWrite = async (): Promise<void> => {
    const server = await device.gatt!.connect()
    try {
      const service = await server.getPrimaryService(DOOR_SERVICE_UUID)
      const char = await service.getCharacteristic(DOOR_CHAR_PAIR)
      const encoder = new TextEncoder()
      await char.writeValue(encoder.encode(deviceId))
    } finally {
      server.disconnect()
    }
  }
  try {
    await tryWrite()
  } catch (e) {
    await new Promise((r) => setTimeout(r, 800))
    await tryWrite()
  }
}

/** Single connection: connect once, read deviceId then write pair (no disconnect in between). Use when the user just tapped Register (fresh gesture). Avoids reconnect which often fails on Chrome Android. */
export async function readDeviceIdAndWritePair(device: BluetoothDevice, deviceId: string): Promise<void> {
  const server = await device.gatt!.connect()
  try {
    const service = await server.getPrimaryService(DOOR_SERVICE_UUID)
    const readChar = await service.getCharacteristic(DOOR_CHAR_DEVICE_ID)
    const readValue = await readChar.readValue()
    const got = new TextDecoder().decode(readValue).trim()
    if (got !== deviceId) throw new Error(`deviceId mismatch: got ${got}`)
    const writeChar = await service.getCharacteristic(DOOR_CHAR_PAIR)
    await writeChar.writeValue(new TextEncoder().encode(deviceId))
  } finally {
    server.disconnect()
  }
}

/** Whether the scanning API (live advertisement list) is available. */
export function isScanningAPIAvailable(): boolean {
  return typeof navigator?.bluetooth?.requestLEScan === 'function'
}

/** Use the system BLE picker to choose one door (fallback when requestLEScan isn't supported, e.g. Chrome Android). Does NOT connect here. */
export async function requestDoorDevice(): Promise<DiscoveredDevice> {
  if (!navigator.bluetooth) throw new Error('Bluetooth no disponible.')
  const device = await navigator.bluetooth.requestDevice({
    filters: [{ services: [DOOR_SERVICE_UUID] }],
    optionalServices: [DOOR_SERVICE_UUID],
  })
  return {
    id: device.id,
    name: device.name ?? `Puerta ${device.id.slice(0, 8)}`,
    device,
  }
}

/** Open picker, connect, read deviceId. Connection stays open for writePair. */
export async function requestDoorAndReadDeviceId(): Promise<{ device: BluetoothDevice; deviceId: string }> {
  if (!navigator.bluetooth) throw new Error('Bluetooth no disponible.')
  const device = await navigator.bluetooth.requestDevice({
    filters: [{ services: [DOOR_SERVICE_UUID] }],
    optionalServices: [DOOR_SERVICE_UUID],
  })
  const server = await device.gatt!.connect()
  const service = await server.getPrimaryService(DOOR_SERVICE_UUID)
  const char = await service.getCharacteristic(DOOR_CHAR_DEVICE_ID)
  const value = await char.readValue()
  const deviceId = new TextDecoder().decode(value).trim() || ''
  if (!deviceId) throw new Error('No se pudo leer deviceId')
  return { device, deviceId }
}

/** Start a live BLE scan; call the callback for each advertisement. Returns a stop function. */
export async function startBLEScan(
  onDevice: (d: DiscoveredDevice) => void
): Promise<() => void> {
  if (!navigator.bluetooth?.requestLEScan) throw new Error('Escaneo BLE no disponible en este navegador.')
  const scan = await navigator.bluetooth.requestLEScan({
    filters: [{ services: [DOOR_SERVICE_UUID] }],
    keepRepeatedDevices: true,
  })
  const seen = new Set<string>()
  const handler = (e: BluetoothAdvertisingEvent) => {
    const device = e.device
    const id = device.id
    if (seen.has(id)) return
    seen.add(id)
    onDevice({
      id,
      name: device.name ?? `Dispositivo ${id.slice(0, 8)}`,
      rssi: e.rssi,
      device,
    })
  }
  navigator.bluetooth.addEventListener('advertisementreceived', handler)
  return () => {
    navigator.bluetooth.removeEventListener('advertisementreceived', handler)
    scan.stop()
  }
}
