# ESP32 communication options and needs

The door controller (ESP32) must do **only** the physical work:

- Read NFC (MFRC522)
- Compare UID to an **authorized list**
- Drive relay, LEDs, buzzer (grant/deny)

Everything else (where the list comes from, remote unlock, logging) is **communication**.

---

## What we need

| Need | Who provides it |
|------|------------------|
| **Authorized UID list** | Backend (per door). Must reach the ESP somehow. |
| **Remote unlock** | App/backend → “open this door” → ESP. |
| **Status / events** | ESP → “door opened”, “locked” → backend/app (optional). |
| **Card scan events** | ESP → “card X was scanned” → backend (optional, for logs). |

So we need a **channel**: something that can push the list to the ESP, send commands (unlock), and optionally receive events.

---

## Options (without WiFi/BLE on the ESP)

### 1. **Serial (UART) + gateway** ✅ recommended

- **ESP**: No WiFi, no BLE, no MQTT. Only Serial (USB or TX/RX), NFC, GPIO, NVS.
- **Gateway**: A small computer (Raspberry Pi, PC, or another ESP with WiFi) connected to the ESP via USB/Serial. The gateway has network access and runs a small bridge program.

**Flow:**

- Backend (or app) talks to the **gateway** (HTTP/MQTT).
- Gateway talks to the **ESP** over Serial (text protocol: send UID list, UNLOCK, etc.; receive CARD:..., OPEN, DENIED).
- ESP stores the UID list in NVS and uses it for NFC checks.

**Pros:** Very small firmware, no radio stacks, reliable, easy to debug (Serial Monitor).  
**Cons:** You need a device (Pi/PC) next to the door with a USB cable (or UART).

---

### 2. **ESP as Serial peripheral; “master” has WiFi**

- One board (e.g. ESP32 or Pi) has WiFi and runs the bridge (HTTP/MQTT ↔ Serial).
- The **door ESP** is a second board connected by Serial (UART). It only runs the minimal firmware (NFC + relay + Serial protocol).

Same idea as (1); the “gateway” can be an ESP32 with WiFi that talks to the door ESP over UART.

---

### 3. **ESP-NOW (ESP to ESP)**

- **Gateway ESP**: WiFi + MQTT/HTTP, talks to backend; also uses ESP-NOW to talk to door ESP(s).
- **Door ESP**: Only ESP-NOW (and maybe minimal WiFi for ESP-NOW). Receives UID list and commands; sends events.

**Pros:** No USB cable; wireless.  
**Cons:** More complex; ESP-NOW still often needs WiFi on the door ESP; two ESPs and pairing to manage.

---

### 4. **Wired bus (I2C / RS-485)**

- Door controller is a **slave** on a bus. A **master** (Pi, PC, or main ESP) has network and sends “list + commands”; door board only does NFC + relay and answers on the bus.

**Pros:** Can daisy-chain several doors.  
**Cons:** Extra hardware and wiring; more protocol work.

---

### 5. **Keep WiFi on the ESP but shrink everything else**

- Drop BLE and MQTT/HTTP from the ESP; use **WiFi only** with a very small TCP or UDP protocol to a single “gateway” server that bridges to the backend.
- Or use **WiFi + MQTT** but strip BLE and HTTP (no ArduinoJson for sync: receive UID list as a simple string over MQTT).

**Pros:** No gateway device at the door.  
**Cons:** Flash/RAM may still be tight; you’re still carrying the WiFi stack.

---

## Recommended path: Serial + gateway

- **ESP firmware**: Logic only. Serial protocol for:
  - **Host → ESP:** set UID list, UNLOCK, LOCK, PING.
  - **ESP → Host:** READY, CARD:uid, OPEN, DENIED, PONG, UID_LIST:...
- **Gateway program** (on Pi/PC with USB to ESP):
  - On startup (and when backend says “cards changed”): GET card list for this door → send `UID_LIST:...` to ESP.
  - When backend sends “unlock”: send `UNLOCK` to ESP.
  - When ESP sends `CARD:...` or `OPEN`: optionally forward to backend (MQTT/HTTP).

This keeps the ESP under the flash limit and separates “network + backend” from “door logic” clearly. The gateway can be a 5‑line script (e.g. Python with pyserial + requests) or a small Node/Go service.

See **README.md** for the Serial protocol and **MaglockDoor.ino** for the minimal firmware.
