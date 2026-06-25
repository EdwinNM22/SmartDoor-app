# Maglock door firmware (ESP32)

- **One-time pairing over BLE**: When not yet paired, the ESP advertises over Bluetooth LE. The app scans for the door service, reads `deviceId`, registers the door with the backend, then writes the same `deviceId` to the pair characteristic. The ESP saves **paired** + **device_id** to NVS and reboots; on the next boot it runs WiFi + MQTT only (no BLE).
- **Paired operation**: NFC + Serial + **MQTT** (lock/unlock from app). Subscribes to `{prefix}/doors/{deviceId}/command`; on `lock` / `unlock` drives the relay and LEDs.
- A **gateway** (e.g. Pi/PC over Serial) can still feed the UID list and commands; see **COMMUNICATION.md**.

## Hardware

- **ESP32** (any board)
- **MFRC522** on SPI: SDA=5, RST=22, SCK=18, MOSI=19, MISO=23
- **Outputs**: GREEN_LED=12, RED_LED=14, BUZZER=27, RELAY=26

## Arduino IDE

1. Install **ESP32** board support (Board Manager → “esp32” by Espressif).
2. Install **MFRC522** (Library Manager).
3. Open `MaglockDoor/MaglockDoor.ino`.
4. **Partition Scheme**: set to **"Minimal SPIFFS (1.9MB APP with OTA/190KB SPIFFS)"** (Tools → Partition Scheme). The sketch uses BLE + WiFi + MQTT and needs more than the default 1.3MB app partition.
5. Optionally **Optimize** → "Size" (Tools) to reduce code size.

## One-time pairing (BLE)

1. Set **DEVICE_ID** and **DOOR_NAME** in `config.h` (e.g. `door-1`, `EC Door 1`). Set **WIFI_SSID** and **WIFI_PASSWORD** for after pairing.
2. Power the ESP. Serial will show `[Pairing] Not paired. Starting BLE...` and `[BLE] Advertising. Pair via app.`
3. In the app, tap “Registrar puerta” → “Buscar puertas”. The app scans BLE (or opens the system picker on Android). Select the door, tap “Registrar”, enter a name, confirm. The app reads `deviceId` from the ESP, creates the door on the backend, then writes `deviceId` to the pair characteristic. **The ESP does not need internet or WiFi for pairing** – only BLE; after pairing it reboots and then connects to WiFi/MQTT.
4. The ESP saves **paired** and **device_id** to NVS, reboots, connects to WiFi and MQTT; BLE is not used again until unpair.

**If the door doesn’t appear in the picker:** open “Buscar puertas” first so the picker is visible, then power on or reset the door. Some browsers only show devices that start advertising while the picker is open.

**BLE (only when unpaired):** The app discovers doors by **service UUID** only (not by name). Service `8f3c7a20-5d11-4e92-9b6e-1a2c3d4f5e6a`. Characteristics: read `deviceId` (`8f3c7a21-...`), write `pair` with deviceId string (`8f3c7a22-...`). **DOOR_NAME** is only the label shown in the app list (e.g. "EC-Door-1").

## Config (`config.h`)

- **SS_PIN, RST_PIN** – MFRC522.
- **GREEN_LED, RED_LED, BUZZER, RELAY** – GPIOs.
- **RELAY_OPEN_MS** – How long the relay stays on (default 5000).
- **MAX_AUTHORIZED_CARDS** – Max UIDs in NVS (default 32).
- **WIFI_SSID, WIFI_PASSWORD** – For pairing only (2.4 GHz).
- **WIFI_PAIRING_TIMEOUT_MS** – How long to wait for WiFi when paired (default 15000).
- **DEVICE_ID** – Unique id for this door (app reads it over BLE, backend uses it as `deviceId`). e.g. `door-1`.
- **DOOR_NAME** – BLE advertising name for the list in the app (spaces → hyphens). Discovery is by service UUID, not by this name.
- **BLE_SERVICE_UUID**, **BLE_CHAR_DEVICE_ID_UUID**, **BLE_CHAR_PAIR_UUID** – BLE IDs for pairing. If you change these, update the app’s `frontend/src/lib/ble.ts` to match.
- **MQTT_BROKER, MQTT_PORT, MQTT_TOPIC_PREFIX** – When paired, ESP connects to WiFi and MQTT **using deviceId as the MQTT client ID**. Subscribes to `{prefix}/doors/{deviceId}/command` (lock/unlock) and `{prefix}/doors/{deviceId}/cards_updated`. On `cards_updated` it fetches the new list from the backend and updates NVS.
- **BACKEND_BASE_URL** – For card sync (e.g. `http://192.168.0.194:3005`). ESP GETs `/doors/by-device/{deviceId}` on boot and when it receives `cards_updated` over MQTT. Add/remove card in the app updates the backend and publishes `cards_updated`, so the door’s list stays in sync.

## Serial protocol (115200 baud, line-based)

**Host → ESP (one line, `\n` or `\r`):**

| Command | Effect |
|--------|--------|
| `UID_LIST:aa:bb:cc:dd,ee:ff:00:11,...` | Set authorized UIDs (comma-separated). Saved to NVS. ESP replies `UID_LIST:...` with current list. |
| `UNLOCK` or `OPEN` | Open the door (relay on, then auto-off after RELAY_OPEN_MS). |
| `LOCK` | Turn relay off. ESP replies `LOCKED`. |
| `PING` | ESP replies `PONG`. |
| `UNPAIR` | Clear pairing (NVS). ESP reboots into pairing mode (WiFi + HTTP server for re-pairing). Use when you removed the door on the backend and need to pair again. |
| `GET_UID_LIST` | ESP replies `UID_LIST:...` with current list. |

**ESP → Host (one line per event):**

| Message | When |
|--------|------|
| `READY` | Once at boot after init. |
| `CARD:aa:bb:cc:dd` | A card was scanned (4-byte UID in hex with colons). |
| `OPEN` | Door opened (authorized card or UNLOCK command). |
| `DENIED` | Scanned card not in the list. |
| `LOCKED` | Reply to LOCK command. |
| `PONG` | Reply to PING. |
| `UID_LIST:...` | Reply to UID_LIST or GET_UID_LIST. |

UID format: 4 bytes in hex, with or without colons (e.g. `e1:b0:f9:04` or `e1b0f904`). Matching on the ESP uses both forward and reverse byte order (phone NFC often uses the opposite order).

## Gateway (your side)

A small program on a Pi/PC with USB to the ESP should:

1. **On startup**: GET `/doors/by-device/{deviceId}` (or your door’s card list), then send `UID_LIST:...` to the ESP.
2. **On backend “cards changed”** (e.g. MQTT `cards_updated`): re-fetch list, send `UID_LIST:...`.
3. **On backend “unlock”**: send `UNLOCK` to the ESP.
4. **Optional**: When ESP sends `CARD:...` or `OPEN`, forward to backend (HTTP/MQTT) for logging.

The gateway needs a **deviceId** for the door (e.g. from the app when you “link” the door to this ESP). You can fix that in the app’s “ID del dispositivo” field (see main app README).
