/**
 * config.h – MaglockDoor pinout, timing, WiFi, MQTT, backend
 * Edit SSID/password, broker, and BACKEND_BASE_URL for your network.
 */

// ============== Hardware (ESP32) ==============
#define SS_PIN     5   // MFRC522 SDA (SPI CS)
#define RST_PIN   22   // MFRC522 RST
#define GREEN_LED 12   // Authorized / unlocked
#define RED_LED   14   // Denied / locked
#define BUZZER    27   // Piezo for beeps
#define RELAY     26   // Maglock driver (HIGH = unlock)

// ============== Timing ==============
#define RELAY_OPEN_MS 3000   // Relay on time when door opens (then auto-close)

// ============== Storage ==============
#define MAX_AUTHORIZED_CARDS 32   // Max UIDs in NVS + RAM
#define DEVICE_ID_MAX_LEN 32     // Max length of deviceId string

// ============== WiFi (pairing only; 2.4 GHz) ==============
// After pairing, NVS stores state; next boot skips pairing server.
#define WIFI_SSID             "ARRIS-FC85"
#define WIFI_PASSWORD         "874003551243"
#define WIFI_PAIRING_TIMEOUT_MS 15000
#define DEVICE_ID             "door-1"   // Unique id for this door (app reads via BLE, registers with backend)
#define DOOR_NAME             "EC Door 1"  // BLE advertising name (label in app list; discovery is by service UUID)

// BLE (unpaired only). App must use the same UUIDs (see frontend src/lib/ble.ts).
#define BLE_SERVICE_UUID        "8f3c7a20-5d11-4e92-9b6e-1a2c3d4f5e6a"
#define BLE_CHAR_DEVICE_ID_UUID "8f3c7a21-5d11-4e92-9b6e-1a2c3d4f5e6a"
#define BLE_CHAR_PAIR_UUID      "8f3c7a22-5d11-4e92-9b6e-1a2c3d4f5e6a"

// ============== MQTT (when paired; same broker as backend) ==============
#define MQTT_BROKER       "31.220.51.108"
#define MQTT_PORT         1883
#define MQTT_TOPIC_PREFIX "maglock"
// Client ID = storedDeviceId (from app at pair time)

// ============== Backend (card list sync when paired) ==============
#define BACKEND_BASE_URL "http://31.220.51.108:3005"
