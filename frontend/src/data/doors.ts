export interface AuthorizedCard {
  id: string
  registeredName: string
  /** NFC UID once user taps card on reader (null = pending, tap on door to register). */
  cardUid?: string | null
}

export interface Door {
  id: string
  name: string
  location: string
  isLocked: boolean
  lastOpenedAt: string | null
  authorizedCards: AuthorizedCard[]
  /** Web Bluetooth device.id for reconnection (ESP32). */
  deviceId?: string
  /** True when ESP is connected to MQTT (backend tracks status topic). */
  isOnline?: boolean
}
