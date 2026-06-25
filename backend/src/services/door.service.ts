import { randomUUID } from 'crypto';
import { IsNull, Raw, Repository } from 'typeorm';
import { AppDataSource } from '../config/database';
import { Door } from '../entities/Door';
import { AuthorizedCard } from '../entities/AuthorizedCard';
import { DoorOpenLog } from '../entities/DoorOpenLog';
import { CardActionLog } from '../entities/CardActionLog';
import { broadcastNewLog } from '../ws/doorUpdates';
import {
  CreateDoorDTO,
  UpdateDoorDTO,
  CreateCardDTO,
  UpdateCardDTO,
} from '../schemas/door.schema';

/** Shape returned to API (frontend-compatible). */
export interface DoorResponse {
  id: string;
  name: string;
  location: string;
  isLocked: boolean;
  lastOpenedAt: string | null;
  deviceId?: string | null;
  /** True when ESP has published "online" on status topic (MQTT); false after "offline" or LWT. */
  isOnline?: boolean;
  authorizedCards: { id: string; registeredName: string; cardUid?: string | null }[];
}

/** Response for ESP32 sync: door + list of authorized card UIDs only. */
export interface DoorSyncResponse {
  cardUids: string[];
}

function toResponse(door: Door, isOnline?: boolean): DoorResponse {
  // When device is disconnected, physical door is locked (relay off); report locked so app matches reality.
  const isLocked = isOnline === false ? true : door.isLocked;
  return {
    id: door.id,
    name: door.name,
    location: door.location,
    isLocked,
    lastOpenedAt: door.lastOpenedAt ? door.lastOpenedAt.toISOString() : null,
    deviceId: door.deviceId ?? undefined,
    isOnline,
    authorizedCards: (door.authorizedCards || []).map((c) => ({
      id: c.id,
      registeredName: c.registeredName,
      cardUid: c.cardUid ?? undefined,
    })),
  };
}

/** Consider device offline if we haven't received any status from it in this many ms (LWT can be missed). */
const OFFLINE_AFTER_MS = 90_000;

function normalizeCardUid(uid: string): string {
  return (uid ?? '').replace(/:/g, '').trim().toLowerCase();
}

/** Unified activity item for a door (open events + card actions). */
export type DoorActivityItem =
  | { type: 'opened'; id: string; doorId: string; at: string; cardRegisteredName: string }
  | { type: 'card_added'; id: string; doorId: string; at: string; cardRegisteredName: string }
  | { type: 'card_renamed'; id: string; doorId: string; at: string; cardRegisteredName: string; previousName: string }
  | { type: 'card_removed'; id: string; doorId: string; at: string; cardRegisteredName: string };

export class DoorService {
  private doorRepository: Repository<Door>;
  private cardRepository: Repository<AuthorizedCard>;
  private logRepository: Repository<DoorOpenLog>;
  private cardActionLogRepository: Repository<CardActionLog>;
  /** DeviceId (lowercase) -> online. Updated by MQTT status "online"/"offline". */
  private deviceOnlineMap = new Map<string, boolean>();
  /** DeviceId (lowercase) -> last time we received any status (online/offline/locked/unlocked). */
  private deviceLastSeenAt = new Map<string, number>();

  constructor() {
    this.doorRepository = AppDataSource.getRepository(Door);
    this.cardRepository = AppDataSource.getRepository(AuthorizedCard);
    this.logRepository = AppDataSource.getRepository(DoorOpenLog);
    this.cardActionLogRepository = AppDataSource.getRepository(CardActionLog);
  }

  setDeviceOnline(deviceId: string, online: boolean): void {
    this.deviceOnlineMap.set(deviceId.trim().toLowerCase(), online);
  }

  private touchDeviceLastSeen(deviceId: string): void {
    this.deviceLastSeenAt.set(deviceId.trim().toLowerCase(), Date.now());
  }

  getDeviceOnline(deviceId: string | null | undefined): boolean {
    if (!deviceId) return false;
    const key = deviceId.trim().toLowerCase();
    if (!this.deviceOnlineMap.get(key)) return false;
    const last = this.deviceLastSeenAt.get(key) ?? 0;
    if (Date.now() - last > OFFLINE_AFTER_MS) return false;
    return true;
  }

  async findAll(): Promise<DoorResponse[]> {
    const doors = await this.doorRepository.find({
      where: { archived: false },
      relations: ['authorizedCards'],
      order: { createdAt: 'DESC' },
    });
    return doors.map((d) => toResponse(d, this.getDeviceOnline(d.deviceId)));
  }

  async findById(id: string): Promise<DoorResponse | null> {
    const door = await this.doorRepository.findOne({
      where: { id, archived: false },
      relations: ['authorizedCards'],
    });
    return door ? toResponse(door, this.getDeviceOnline(door.deviceId)) : null;
  }

  /** Find door by deviceId (case-insensitive). Only non-archived doors. */
  async findByDeviceId(deviceId: string): Promise<DoorResponse | null> {
    const door = await this.doorRepository.findOne({
      where: {
        deviceId: Raw((alias) => `LOWER(${alias}) = LOWER(:v)`, { v: deviceId.trim() }),
        archived: false,
      },
      relations: ['authorizedCards'],
    });
    return door ? toResponse(door, this.getDeviceOnline(door.deviceId)) : null;
  }

  /** For ESP32 sync: return only the list of card UIDs for that door (non-null). Only non-archived. */
  async getCardUidsByDeviceId(deviceId: string): Promise<DoorSyncResponse> {
    const door = await this.doorRepository.findOne({
      where: {
        deviceId: Raw((alias) => `LOWER(${alias}) = LOWER(:v)`, { v: deviceId.trim() }),
        archived: false,
      },
      relations: ['authorizedCards'],
    });
    const cards = door?.authorizedCards ?? [];
    const uids = cards.map((c) => c.cardUid).filter((uid): uid is string => !!uid);
    console.log(
      '[Sync] by-device',
      deviceId,
      'doorFound=',
      !!door,
      'totalCards=',
      cards.length,
      'cardsWithUid=',
      uids.length,
      uids.length > 0 ? 'uids=' + JSON.stringify(uids) : ''
    );
    if (!door) {
      const allDoors = await this.doorRepository.find({
        select: ['id', 'name', 'deviceId'],
        order: { createdAt: 'DESC' },
      });
      console.log(
        '[Sync] No door matched. All doors in DB:',
        allDoors.map((d) => ({ id: d.id, name: d.name, deviceId: d.deviceId ?? '(null)' }))
      );
    }
    return { cardUids: uids };
  }

  /**
   * Assign NFC UID to the most recent card with null cardUid for this door (from ESP32 card_scanned).
   */
  async assignCardUidFromScan(deviceId: string, cardUid: string): Promise<void> {
    const door = await this.doorRepository.findOne({
      where: { deviceId: Raw((alias) => `LOWER(${alias}) = LOWER(:v)`, { v: deviceId.trim() }) },
    });
    if (!door) {
      console.log('[MQTT] card_scanned: no door for deviceId=', deviceId);
      return;
    }
    const pending = await this.cardRepository.findOne({
      where: { doorId: door.id, cardUid: IsNull() },
      order: { createdAt: 'DESC' },
    });
    if (!pending) {
      console.log('[MQTT] card_scanned: no pending card (add one in app first) deviceId=', deviceId, 'uid=', cardUid);
      return;
    }
    const uid = cardUid.trim();
    pending.cardUid = uid;
    await this.cardRepository.save(pending);
    console.log('[MQTT] card_scanned: assigned UID', uid, 'to card', pending.registeredName);
  }

  /**
   * Handle MQTT messages from ESP32: status (locked/unlocked), events (e.g. opened), card_scanned (UID).
   * Returns an update to broadcast to WebSocket clients so the app stays in sync in real time.
   */
  async handleMqttMessage(
    deviceId: string,
    kind: 'status' | 'event' | 'card_scanned',
    payload: string
  ): Promise<{ doorId: string; isLocked?: boolean; isOnline?: boolean } | null> {
    if (kind === 'card_scanned') {
      await this.assignCardUidFromScan(deviceId, payload);
      return null;
    }

    const door = await this.doorRepository.findOne({
      where: {
        deviceId: Raw((alias) => `LOWER(${alias}) = LOWER(:v)`, { v: deviceId.trim() }),
        archived: false,
      },
    });
    if (!door) return null;

    if (kind === 'status') {
      this.touchDeviceLastSeen(deviceId);
      const pl = payload.toLowerCase();
      if (pl === 'online' || pl === 'offline') {
        this.setDeviceOnline(deviceId, pl === 'online');
        const online = pl === 'online';
        return {
          doorId: door.id,
          isOnline: online,
          ...(online ? {} : { isLocked: true }),
        };
      }
      const locked = pl === 'locked';
      door.isLocked = locked;
      await this.doorRepository.save(door);
      return { doorId: door.id, isLocked: locked };
    }
    if (kind === 'event') {
      const pl = payload.trim();
      const isOpened = pl.toLowerCase() === 'opened' || pl.length >= 8;
      if (isOpened) {
        const now = new Date();
        door.lastOpenedAt = now;
        await this.doorRepository.save(door);

        let openedBy = 'La aplicación';
        if (pl.length >= 8 && /^[0-9a-fA-F:]+$/.test(pl)) {
          const normalized = normalizeCardUid(pl);
          const cards = await this.cardRepository.find({
            where: { doorId: door.id },
          });
          const card = cards.find(
            (c) => c.cardUid && normalizeCardUid(c.cardUid) === normalized
          );
          if (card) openedBy = card.registeredName;
        }

        const log = this.logRepository.create({
          id: randomUUID(),
          doorId: door.id,
          openedAt: now,
          openedBy,
        });
        await this.logRepository.save(log);
        broadcastNewLog({
          id: log.id,
          doorId: log.doorId,
          openedAt: log.openedAt.toISOString(),
          cardRegisteredName: log.openedBy,
        });
      }
    }
    return null;
  }

  async create(data: CreateDoorDTO): Promise<DoorResponse> {
    const deviceId =
      data.deviceId != null && data.deviceId.trim() !== ''
        ? data.deviceId.trim().toLowerCase()
        : null;
    if (!deviceId) throw new Error('deviceId es obligatorio (emparejar por BLE primero).');

    const existingActive = await this.doorRepository.findOne({
      where: { deviceId, archived: false },
      select: ['id'],
    });
    if (existingActive) throw new Error('Esta puerta ya está registrada.');

    const archivedWithSameDevice = await this.doorRepository.findOne({
      where: { deviceId, archived: true },
      relations: ['authorizedCards'],
    });
    if (archivedWithSameDevice) {
      archivedWithSameDevice.archived = false;
      archivedWithSameDevice.name = data.name;
      archivedWithSameDevice.location = data.location ?? archivedWithSameDevice.location ?? 'Por configurar';
      await this.doorRepository.save(archivedWithSameDevice);
      const updated = await this.doorRepository.findOne({
        where: { id: archivedWithSameDevice.id },
        relations: ['authorizedCards'],
      });
      if (!updated) throw new Error('Error al restaurar puerta');
      return toResponse(updated, this.getDeviceOnline(updated.deviceId));
    }

    const door = this.doorRepository.create({
      id: randomUUID(),
      name: data.name,
      location: data.location ?? 'Por configurar',
      isLocked: true,
      lastOpenedAt: null,
      deviceId,
    });
    const saved = await this.doorRepository.save(door);
    return toResponse(saved, this.getDeviceOnline(saved.deviceId));
  }

  async update(id: string, data: UpdateDoorDTO): Promise<DoorResponse> {
    const door = await this.doorRepository.findOne({
      where: { id, archived: false },
      relations: ['authorizedCards'],
    });
    if (!door) throw new Error('Puerta no encontrada');

    if (data.name !== undefined) door.name = data.name;
    if (data.location !== undefined) door.location = data.location;
    if (data.isLocked !== undefined) door.isLocked = data.isLocked;
    if (data.lastOpenedAt !== undefined) {
      door.lastOpenedAt = data.lastOpenedAt ? new Date(data.lastOpenedAt) : null;
    }
    if (data.deviceId !== undefined) door.deviceId = (data.deviceId ?? '').trim().toLowerCase() || null;

    await this.doorRepository.save(door);
    const updated = await this.doorRepository.findOne({
      where: { id },
      relations: ['authorizedCards'],
    });
    if (!updated) throw new Error('Error al actualizar puerta');
    return toResponse(updated, this.getDeviceOnline(updated.deviceId));
  }

  async delete(id: string): Promise<void> {
    const door = await this.doorRepository.findOne({ where: { id }, select: ['id', 'deviceId'] });
    if (!door) throw new Error('Puerta no encontrada');
    if (door.deviceId) {
      const { publishCommandAsync } = await import('../mqtt/mqttClient');
      await publishCommandAsync(door.deviceId, 'unlock');
      await new Promise((r) => setTimeout(r, 300));
      await publishCommandAsync(door.deviceId, 'unpair');
    }
    const result = await this.doorRepository.delete(id);
    if (result.affected === 0) throw new Error('Puerta no encontrada');
  }

  /** Record an app-initiated (remote) open: create log with "La aplicación", update lastOpenedAt, broadcast to WS. */
  async recordRemoteOpen(doorId: string): Promise<void> {
    const door = await this.doorRepository.findOne({
      where: { id: doorId, archived: false },
    });
    if (!door) return;
    const now = new Date();
    door.lastOpenedAt = now;
    await this.doorRepository.save(door);
    const log = this.logRepository.create({
      id: randomUUID(),
      doorId: door.id,
      openedAt: now,
      openedBy: 'La aplicación',
    });
    await this.logRepository.save(log);
    broadcastNewLog({
      id: log.id,
      doorId: log.doorId,
      openedAt: log.openedAt.toISOString(),
      cardRegisteredName: log.openedBy,
    });
  }

  /** Unpair: hide door from app (archived). Door stays in DB; re-pairing same ESP restores it. Sends unlock then unpair to ESP so it stays unlocked and reboots to pairing mode. */
  async unpair(id: string): Promise<void> {
    const door = await this.doorRepository.findOne({ where: { id, archived: false } });
    if (!door) throw new Error('Puerta no encontrada');
    if (door.deviceId) {
      const { publishCommandAsync } = await import('../mqtt/mqttClient');
      await publishCommandAsync(door.deviceId, 'unlock');
      await new Promise((r) => setTimeout(r, 300));
      await publishCommandAsync(door.deviceId, 'unpair');
    }
    door.archived = true;
    await this.doorRepository.save(door);
  }

  async addCard(doorId: string, data: CreateCardDTO): Promise<DoorResponse> {
    const door = await this.doorRepository.findOne({ where: { id: doorId } });
    if (!door) throw new Error('Puerta no encontrada');

    const cardUid = data.cardUid?.trim() || null;
    const card = this.cardRepository.create({
      id: randomUUID(),
      doorId,
      registeredName: data.registeredName,
      cardUid,
    });
    await this.cardRepository.save(card);
    await this.cardActionLogRepository.save(
      this.cardActionLogRepository.create({
        id: randomUUID(),
        doorId,
        action: 'added',
        cardId: card.id,
        cardRegisteredName: card.registeredName,
        previousRegisteredName: null,
      })
    );
    const updated = await this.doorRepository.findOne({
      where: { id: doorId },
      relations: ['authorizedCards'],
    });
    if (!updated) throw new Error('Error al añadir tarjeta');
    return toResponse(updated, this.getDeviceOnline(updated.deviceId));
  }

  async updateCard(doorId: string, cardId: string, data: UpdateCardDTO): Promise<DoorResponse> {
    const card = await this.cardRepository.findOne({
      where: { id: cardId, doorId },
    });
    if (!card) throw new Error('Tarjeta no encontrada');
    const previousName = card.registeredName;
    card.registeredName = data.registeredName;
    await this.cardRepository.save(card);
    await this.cardActionLogRepository.save(
      this.cardActionLogRepository.create({
        id: randomUUID(),
        doorId,
        action: 'renamed',
        cardId: card.id,
        cardRegisteredName: card.registeredName,
        previousRegisteredName: previousName,
      })
    );
    const door = await this.doorRepository.findOne({
      where: { id: doorId },
      relations: ['authorizedCards'],
    });
    if (!door) throw new Error('Puerta no encontrada');
    return toResponse(door, this.getDeviceOnline(door.deviceId));
  }

  async removeCard(doorId: string, cardId: string): Promise<DoorResponse> {
    const card = await this.cardRepository.findOne({
      where: { id: cardId, doorId },
    });
    if (!card) throw new Error('Tarjeta no encontrada');
    const cardName = card.registeredName;
    await this.cardRepository.remove(card);
    await this.cardActionLogRepository.save(
      this.cardActionLogRepository.create({
        id: randomUUID(),
        doorId,
        action: 'removed',
        cardId: null,
        cardRegisteredName: cardName,
        previousRegisteredName: null,
      })
    );
    const door = await this.doorRepository.findOne({
      where: { id: doorId },
      relations: ['authorizedCards'],
    });
    if (!door) throw new Error('Puerta no encontrada');
    return toResponse(door, this.getDeviceOnline(door.deviceId));
  }

  /** Logs for one door (for door detail). */
  async getLogsByDoorId(doorId: string): Promise<{ id: string; doorId: string; openedAt: string; cardRegisteredName: string }[]> {
    const logs = await this.logRepository.find({
      where: { doorId },
      order: { openedAt: 'DESC' },
      take: 500,
    });
    return logs.map((l) => ({
      id: l.id,
      doorId: l.doorId,
      openedAt: l.openedAt.toISOString(),
      cardRegisteredName: l.openedBy,
    }));
  }

  /** Unified activity for one door: open events + card added/renamed/removed, sorted by date desc. */
  async getActivityByDoorId(doorId: string): Promise<DoorActivityItem[]> {
    const [openLogs, cardLogs] = await Promise.all([
      this.logRepository.find({ where: { doorId }, order: { openedAt: 'DESC' }, take: 200 }),
      this.cardActionLogRepository.find({ where: { doorId }, order: { createdAt: 'DESC' }, take: 200 }),
    ]);
    const items: DoorActivityItem[] = [
      ...openLogs.map((l) => ({
        type: 'opened' as const,
        id: l.id,
        doorId: l.doorId,
        at: l.openedAt.toISOString(),
        cardRegisteredName: l.openedBy,
      })),
      ...cardLogs.map((l) => {
        const at = l.createdAt.toISOString();
        if (l.action === 'added') {
          return { type: 'card_added' as const, id: l.id, doorId: l.doorId, at, cardRegisteredName: l.cardRegisteredName };
        }
        if (l.action === 'renamed' && l.previousRegisteredName != null) {
          return {
            type: 'card_renamed' as const,
            id: l.id,
            doorId: l.doorId,
            at,
            cardRegisteredName: l.cardRegisteredName,
            previousName: l.previousRegisteredName,
          };
        }
        return { type: 'card_removed' as const, id: l.id, doorId: l.doorId, at, cardRegisteredName: l.cardRegisteredName };
      }),
    ];
    items.sort((a, b) => (b.at > a.at ? 1 : -1));
    return items.slice(0, 300);
  }

  /** All logs (for history / main). */
  async getAllLogs(): Promise<{ id: string; doorId: string; openedAt: string; cardRegisteredName: string }[]> {
    const logs = await this.logRepository.find({
      order: { openedAt: 'DESC' },
      take: 500,
    });
    return logs.map((l) => ({
      id: l.id,
      doorId: l.doorId,
      openedAt: l.openedAt.toISOString(),
      cardRegisteredName: l.openedBy,
    }));
  }
}

/** Single shared instance so MQTT handler and API use the same deviceOnlineMap. */
let doorServiceInstance: DoorService | null = null;

export function getDoorService(): DoorService {
  if (!doorServiceInstance) doorServiceInstance = new DoorService();
  return doorServiceInstance;
}
