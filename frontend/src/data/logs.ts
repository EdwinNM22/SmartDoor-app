export interface DoorLog {
  id: string
  doorId: string
  cardRegisteredName: string
  openedAt: string
}

/** Unified activity item (open events + card actions). */
export type DoorActivityItem =
  | { type: 'opened'; id: string; doorId: string; at: string; cardRegisteredName: string }
  | { type: 'card_added'; id: string; doorId: string; at: string; cardRegisteredName: string }
  | { type: 'card_renamed'; id: string; doorId: string; at: string; cardRegisteredName: string; previousName: string }
  | { type: 'card_removed'; id: string; doorId: string; at: string; cardRegisteredName: string }

/** Returns a map of doorId → most recent log (by openedAt). */
export function getLatestLogPerDoor(logs: DoorLog[]): Map<string, DoorLog> {
  const byDoor = new Map<string, DoorLog>()
  for (const log of logs) {
    const existing = byDoor.get(log.doorId)
    if (!existing || new Date(log.openedAt) > new Date(existing.openedAt)) {
      byDoor.set(log.doorId, log)
    }
  }
  return byDoor
}

/** Logs for a single door, sorted by openedAt descending (newest first). */
export function getLogsForDoor(logs: DoorLog[], doorId: string): DoorLog[] {
  return [...logs]
    .filter((log) => log.doorId === doorId)
    .sort((a, b) => new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime())
}

/** All logs sorted by openedAt descending (newest first). */
export function getLogsSortedByOpenedAt(logs: DoorLog[]): DoorLog[] {
  return [...logs].sort(
    (a, b) => new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime()
  )
}

/**
 * Merge API activity with door open logs from the store (e.g. from WebSocket).
 * Ensures opens from real-time logs appear immediately without refetch.
 */
export function mergeActivityWithDoorLogs(
  activity: DoorActivityItem[],
  doorLogs: DoorLog[],
  doorId: string
): DoorActivityItem[] {
  const openedIds = new Set<string>()
  const openedItems: DoorActivityItem[] = []

  for (const a of activity) {
    if (a.type === 'opened') {
      openedItems.push(a)
      openedIds.add(a.id)
    }
  }
  for (const l of doorLogs) {
    if (l.doorId !== doorId) continue
    if (!openedIds.has(l.id)) {
      openedItems.push({
        type: 'opened',
        id: l.id,
        doorId: l.doorId,
        at: l.openedAt,
        cardRegisteredName: l.cardRegisteredName,
      })
      openedIds.add(l.id)
    }
  }

  const cardItems = activity.filter((a) => a.type !== 'opened')
  const merged = [...openedItems, ...cardItems].sort(
    (a, b) => (b.at > a.at ? 1 : b.at < a.at ? -1 : 0)
  )
  return merged
}
