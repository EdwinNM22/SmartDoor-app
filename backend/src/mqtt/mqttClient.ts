import mqtt, { type MqttClient } from 'mqtt';

const MQTT_URL = process.env.MQTT_URL || '';
const TOPIC_PREFIX = (process.env.MQTT_TOPIC_PREFIX || 'maglock').replace(/\/$/, '');

export type MqttTopicKind = 'status' | 'event' | 'card_scanned';

export interface MqttMessageHandler {
  (deviceId: string, kind: MqttTopicKind, payload: string): void | Promise<void>;
}

let client: MqttClient | null = null;

function getCommandTopic(deviceId: string): string {
  return `${TOPIC_PREFIX}/doors/${deviceId}/command`;
}

function getStatusTopicPattern(): string {
  return `${TOPIC_PREFIX}/doors/+/status`;
}

function getEventTopicPattern(): string {
  return `${TOPIC_PREFIX}/doors/+/event`;
}

function getCardScannedTopicPattern(): string {
  return `${TOPIC_PREFIX}/doors/+/card_scanned`;
}

function getExpectCardTopic(deviceId: string): string {
  return `${TOPIC_PREFIX}/doors/${deviceId}/expect_card`;
}

function getCardsUpdatedTopic(deviceId: string): string {
  return `${TOPIC_PREFIX}/doors/${deviceId}/cards_updated`;
}

function parseDeviceIdFromTopic(topic: string): string | null {
  const match = topic.match(
    new RegExp(`^${TOPIC_PREFIX.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/doors/([^/]+)/(status|event|card_scanned)$`)
  );
  return match ? match[1]! : null;
}

function getTopicKind(topic: string): MqttTopicKind {
  if (topic.endsWith('/card_scanned')) return 'card_scanned';
  if (topic.endsWith('/status')) return 'status';
  return 'event';
}

/**
 * Connect to MQTT broker and subscribe to status/event/card_scanned topics.
 * No-op if MQTT_URL is not set.
 */
export function connect(onMessage: MqttMessageHandler): void {
  if (!MQTT_URL) {
    console.log('[MQTT] No MQTT_URL set – MQTT disabled');
    return;
  }

  console.log('[MQTT] Connecting to', MQTT_URL, '...');

  const opts: mqtt.IClientOptions = {
    reconnectPeriod: 5000,
    connectTimeout: 10000,
  };
  if (process.env.MQTT_USERNAME) {
    opts.username = process.env.MQTT_USERNAME;
  }
  if (process.env.MQTT_PASSWORD) {
    opts.password = process.env.MQTT_PASSWORD;
  }

  client = mqtt.connect(MQTT_URL, opts);

  client.on('connect', () => {
    console.log('[MQTT] Connected to broker');
    client!.subscribe(getStatusTopicPattern(), (err) => {
      if (err) console.error('[MQTT] Subscribe status failed:', err);
      else console.log('[MQTT] Subscribed to status/event/card_scanned');
    });
    client!.subscribe(getEventTopicPattern());
    client!.subscribe(getCardScannedTopicPattern());
  });

  client.on('close', () => {
    console.log('[MQTT] Disconnected from broker');
  });

  client.on('offline', () => {
    console.log('[MQTT] Gone offline (reconnecting…)');
  });

  client.on('error', (err) => {
    console.error('[MQTT] Error:', err);
  });

  client.on('message', (topic: string, payload: Buffer) => {
    const deviceId = parseDeviceIdFromTopic(topic);
    if (!deviceId) return;
    const kind = getTopicKind(topic);
    const payloadStr = payload.toString('utf8').trim();
    console.log('[MQTT] Incoming', kind, 'deviceId=' + deviceId, 'payload=' + payloadStr);
    try {
      const result = onMessage(deviceId, kind, payloadStr);
      if (result && typeof (result as Promise<unknown>).catch === 'function') {
        (result as Promise<void>).catch((e) => console.error('[MQTT] Handler error:', e));
      }
    } catch (e) {
      console.error('[MQTT] Handler error:', e);
    }
  });
}

/**
 * Publish lock/unlock/unpair command to a door (ESP32) by deviceId.
 * No-op if MQTT is disabled or no deviceId.
 */
export function publishCommand(deviceId: string, command: 'lock' | 'unlock' | 'unpair'): void {
  if (!client?.connected || !deviceId) return;
  const topic = getCommandTopic(deviceId);
  console.log('[MQTT] Publish command', deviceId, command);
  client.publish(topic, command, { qos: 1 }, (err) => {
    if (err) console.error('[MQTT] Publish command failed:', err);
  });
}

const MQTT_WAIT_CONNECT_MS = 5000;

/**
 * Publish command, waiting up to MQTT_WAIT_CONNECT_MS for the broker to be connected if currently disconnected.
 * Use this for unpair/delete so the ESP reliably receives the command even when MQTT is briefly reconnecting.
 */
export function publishCommandAsync(
  deviceId: string,
  command: 'lock' | 'unlock' | 'unpair',
  maxWaitMs: number = MQTT_WAIT_CONNECT_MS
): Promise<void> {
  if (!deviceId) return Promise.resolve();
  if (!client) return Promise.resolve();

  const doPublish = (): Promise<void> =>
    new Promise((resolve) => {
      const topic = getCommandTopic(deviceId);
      console.log('[MQTT] Publish command', deviceId, command);
      client!.publish(topic, command, { qos: 1 }, (err) => {
        if (err) console.error('[MQTT] Publish command failed:', err);
        resolve();
      });
    });

  if (client.connected) return doPublish();

  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      client?.removeListener('connect', onConnect);
      console.warn('[MQTT] Publish command skipped (not connected after', maxWaitMs, 'ms)');
      resolve();
    }, maxWaitMs);
    const onConnect = () => {
      clearTimeout(timeout);
      client!.removeListener('connect', onConnect);
      doPublish().then(resolve);
    };
    client.once('connect', onConnect);
  });
}

/** Tell ESP32 to send the next card tap as card_scanned (for adding a new card). */
export function publishExpectCard(deviceId: string): void {
  if (!client?.connected || !deviceId) return;
  console.log('[MQTT] Publish expect_card', deviceId);
  client.publish(getExpectCardTopic(deviceId), '1', { qos: 1 }, (err) => {
    if (err) console.error('[MQTT] Publish expect_card failed:', err);
  });
}

/** Notify ESP32 that the card list changed so it can re-sync when online. */
export function publishCardsUpdated(deviceId: string): void {
  if (!client?.connected || !deviceId) return;
  console.log('[MQTT] Publish cards_updated', deviceId);
  client.publish(getCardsUpdatedTopic(deviceId), '1', { qos: 1 }, (err) => {
    if (err) console.error('[MQTT] Publish cards_updated failed:', err);
  });
}

export function isConnected(): boolean {
  return client?.connected ?? false;
}

export function disconnect(): void {
  if (client) {
    client.end();
    client = null;
  }
}
