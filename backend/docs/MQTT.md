# MQTT protocol (backend ↔ ESP32 doors)

The backend connects to an MQTT broker and uses a fixed topic layout so ESP32 devices (doors) can receive commands and report status/events.

## Configuration

Set in `.env` (all optional; if `MQTT_URL` is empty, MQTT is disabled):

- `MQTT_URL` – broker URL, e.g. `mqtt://localhost:1883` or `mqtts://broker.example.com:8883`
- `MQTT_USERNAME` / `MQTT_PASSWORD` – if the broker requires auth
- `MQTT_TOPIC_PREFIX` – default `maglock`; all topics are under `{prefix}/doors/`

## Topic layout

`{prefix}` = `MQTT_TOPIC_PREFIX` (e.g. `maglock`). `{deviceId}` = door’s `deviceId` (same ID used when registering the door via BLE).

| Direction   | Topic                              | Payload        | Description |
|------------|-------------------------------------|----------------|-------------|
| Backend → ESP32 | `{prefix}/doors/{deviceId}/command` | `lock` / `unlock` | Command to lock or unlock the door |
| Backend → ESP32 | `{prefix}/doors/{deviceId}/expect_card` | `1` | Next card tap should be sent as `card_scanned` (add-card flow) |
| Backend → ESP32 | `{prefix}/doors/{deviceId}/cards_updated` | `1` | Card list changed; ESP32 should re-sync (GET by-device) |
| ESP32 → Backend | `{prefix}/doors/{deviceId}/status`  | `locked` / `unlocked` | Current lock state (backend updates DB) |
| ESP32 → Backend | `{prefix}/doors/{deviceId}/event`   | `opened`       | Door was opened (backend sets `lastOpenedAt`) |
| ESP32 → Backend | `{prefix}/doors/{deviceId}/card_scanned` | UID hex (e.g. `14:88:c3:01`) | Card tapped during add; backend assigns to pending card |

## ESP32 side

1. **Subscribe** to `maglock/doors/{yourDeviceId}/command` (or `{prefix}/doors/{yourDeviceId}/command`).
2. On message `lock` → drive the maglock to locked; on `unlock` → unlock.
3. **Publish** to `maglock/doors/{yourDeviceId}/status` with `locked` or `unlocked` when the state changes (and optionally on boot).
4. **Publish** to `maglock/doors/{yourDeviceId}/event` with `opened` when the door is opened (e.g. after a successful NFC).

Use the same `deviceId` you get from BLE when registering the door in the app (e.g. from `navigator.bluetooth.requestDevice`), so the backend can match messages to the correct door in the database.
