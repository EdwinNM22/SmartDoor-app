/**
 * MaglockDoor.ino – Maglock door controller with one-time WiFi pairing
 * ---------------------------------------------------------------------
 * Unpaired:  WiFi + HTTP server for pairing only. App discovers ESP, POSTs
 *            deviceId to /pair; ESP saves to NVS and reboots. Door stays
 *            unlocked (authorized mode) so no one is trapped.
 * Paired:    No pairing server. NFC + Serial + MQTT (lock/unlock from app,
 *            card list sync). Relay auto-closes after RELAY_OPEN_MS.
 * See:       firmware/README.md, COMMUNICATION.md
 */

#include "config.h"
#include <SPI.h>
#include <MFRC522.h>
#include <Preferences.h>
#include <WiFi.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEService.h>
#include <BLECharacteristic.h>
#include <BLEUtils.h>
#include <PubSubClient.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>

// ----- Hardware / NFC -----
MFRC522 rfid(SS_PIN, RST_PIN);
Preferences prefs;

// Authorized card UIDs (4 bytes each), loaded from NVS or backend sync.
byte authorizedUIDs[MAX_AUTHORIZED_CARDS][4];
size_t authorizedCount = 0;

// ----- Relay / lock state -----
unsigned long relayTimer = 0;   // When relay was turned on (for auto-close)
bool relayActive = false;      // True while relay is held open
bool lockedState = true;        // Logical state reported to backend

// ----- Pairing (NVS + BLE when unpaired) -----
bool isPaired = false;
char storedDeviceId[DEVICE_ID_MAX_LEN] = {0};  // Set by app via BLE write
BLEServer *bleServer = nullptr;
BLECharacteristic *bleCharDeviceId = nullptr;
BLECharacteristic *bleCharPair = nullptr;

// ----- MQTT (when paired) -----
WiFiClient wifiClient;
PubSubClient mqtt(wifiClient);
String topicCommand;       // Subscribe: lock / unlock / unpair
String topicCardsUpdated;  // Subscribe: trigger card list sync
String topicStatus;        // Publish: online, locked, unlocked
String topicEvent;         // Publish: card UID when door opened by card
bool mqttConnected = false;
unsigned long lastMqttReconnect = 0;
#define MQTT_RECONNECT_INTERVAL_MS 15000
unsigned long lastStatusHeartbeat = 0;
#define STATUS_HEARTBEAT_MS 30000
bool syncCardsRequested = false;  // Set by MQTT cards_updated; sync in loop

// ----- Serial (debug / alternate control) -----
#define SERIAL_LINE_MAX 384
char serialLine[SERIAL_LINE_MAX];
size_t serialLen = 0;

// Forward declarations
void setRelayUnlocked();
void setRelayLocked(bool withBeepAndPublish);
void failSignal();
void successSignal();
void pairingSound();
void pairedSound();
void unpairedSound();
void newCardSound();
void loadCardUidsFromNvs();
void saveCardUidsToNvs();
void processSerialCommand();
bool parseHexUid(const char *hex, size_t len, byte *out4);
void uidToHex(const MFRC522::Uid &uid, char *buf, size_t bufSize);
void loadPairingState();
void startBlePairingServer();
void mqttCallback(char *topic, byte *payload, unsigned int length);
void ensureMqttConnected();
void syncCardsFromBackend();
void publishLockState(const char* state);
void publishEventOpened(const char* cardUid);
void clearPairingAndReboot();
bool waitForWifi(unsigned long timeoutMs);
void printUidListToSerial();
bool isUidAuthorized(const MFRC522::Uid &uid);

// =============================================================================
// Door / relay and feedback (grant + deny)
// =============================================================================

/** Set relay + LEDs to unlocked; beep and publish. Caller sets relayTimer/relayActive. */
void setRelayUnlocked() {
  digitalWrite(RELAY, HIGH);
  digitalWrite(GREEN_LED, HIGH);
  digitalWrite(RED_LED, LOW);
  tone(BUZZER, 2000, 200);
  lockedState = false;
  publishLockState("unlocked");
}

/** Set relay + LEDs to locked; optionally beep and publish. */
void setRelayLocked(bool withBeepAndPublish) {
  digitalWrite(RELAY, LOW);
  digitalWrite(GREEN_LED, LOW);
  digitalWrite(RED_LED, HIGH);
  relayActive = false;
  lockedState = true;
  if (withBeepAndPublish) {
    tone(BUZZER, 2000, 200);
    publishLockState("locked");
  }
}

/** Grant access: unlock, start auto-close timer. */
void successSignal() {
  Serial.println("OPEN");
  setRelayUnlocked();
  relayTimer = millis();
  relayActive = true;
}

/** Deny access: lock (no beep), then red LED flash + three low beeps only. */
void failSignal() {
  Serial.println("DENIED");
  setRelayLocked(false);  // Relay + LEDs only; no 2000 Hz beep (would sound like "grant")
  for (int i = 0; i < 3; i++) {
    digitalWrite(RED_LED, LOW);
    tone(BUZZER, 400, 100);
    delay(100);
    digitalWrite(RED_LED, HIGH);
    noTone(BUZZER);
    delay(100);
  }
  digitalWrite(RED_LED, HIGH);
  publishLockState("locked");
}

// =============================================================================
// Buzzer sounds (boot, pairing, grant/deny, sync)
// =============================================================================

/** Boot: short single beep when device has safe defaults set. */
void bootSound() {
  tone(BUZZER, 660, 60);
  delay(80);
  noTone(BUZZER);
}

/** Short beep: pairing mode / pairing in progress. */
void pairingSound() {
  tone(BUZZER, 800, 150);
  delay(180);
  noTone(BUZZER);
}

/** Pairing succeeded: two short beeps before reboot. */
void pairedSound() {
  tone(BUZZER, 2000, 100);
  delay(120);
  noTone(BUZZER);
  delay(80);
  tone(BUZZER, 2000, 100);
  delay(120);
  noTone(BUZZER);
}

/** Unpair: descending tones before reboot into pairing mode. */
void unpairedSound() {
  tone(BUZZER, 600, 150);
  delay(180);
  noTone(BUZZER);
  delay(60);
  tone(BUZZER, 400, 150);
  delay(180);
  noTone(BUZZER);
}

/** Ready to pair: ascending double beep when pairing server is listening. */
void readyToPairSound() {
  tone(BUZZER, 1000, 120);
  delay(140);
  noTone(BUZZER);
  delay(80);
  tone(BUZZER, 1600, 120);
  delay(140);
  noTone(BUZZER);
}

/** New card added via sync: short beep when card list grew. */
void newCardSound() {
  tone(BUZZER, 1600, 80);
  delay(100);
  noTone(BUZZER);
}

// =============================================================================
// MQTT publish helpers
// =============================================================================

/** Publish lock state to status topic so backend and app stay in sync. */
void publishLockState(const char* state) {
  if (mqtt.connected() && topicStatus.length() > 0)
    mqtt.publish(topicStatus.c_str(), state, false);
}

/** Publish opened event (card UID) so backend can log who opened the door. */
void publishEventOpened(const char* cardUid) {
  if (mqtt.connected() && topicEvent.length() > 0 && cardUid && strlen(cardUid) >= 8)
    mqtt.publish(topicEvent.c_str(), cardUid, false);
}

// =============================================================================
// Card UID parsing and NVS (authorized list)
// =============================================================================

/** Parse hex string (e.g. "ab:cd:ef:01" or "abcdef01") into 4 bytes. */
bool parseHexUid(const char *hex, size_t len, byte *out4) {
  if (len < 8) return false;
  int idx = 0;
  for (int i = 0; i < 4 && idx + 2 <= (int)len; i++) {
    if (hex[idx] == ':') idx++;
    if (idx + 2 > (int)len) return false;
    unsigned int b;
    char two[3] = { hex[idx], hex[idx + 1], '\0' };
    if (sscanf(two, "%2x", &b) != 1) return false;
    out4[i] = (byte)(b & 0xff);
    idx += 2;
  }
  return true;
}

/** Format 4-byte UID as "aa:bb:cc:dd" for Serial/MQTT. */
void uidToHex(const MFRC522::Uid &uid, char *buf, size_t bufSize) {
  if (uid.size >= 4 && bufSize >= 12) {
    snprintf(buf, bufSize, "%02x:%02x:%02x:%02x",
             uid.uidByte[0], uid.uidByte[1], uid.uidByte[2], uid.uidByte[3]);
  } else {
    buf[0] = '\0';
  }
}

/** True if uid matches any authorized UID (forward or reverse byte order). */
bool isUidAuthorized(const MFRC522::Uid &uid) {
  if (uid.size != 4) return false;
  for (size_t i = 0; i < authorizedCount; i++) {
    bool fwd = true, rev = true;
    for (byte j = 0; j < 4; j++) {
      if (uid.uidByte[j] != authorizedUIDs[i][j]) fwd = false;
      if (uid.uidByte[j] != authorizedUIDs[i][3 - j]) rev = false;
    }
    if (fwd || rev) return true;
  }
  return false;
}

/** Print UID_LIST:aa:bb:cc:dd,... to Serial. */
void printUidListToSerial() {
  Serial.print("UID_LIST:");
  char buf[12];
  for (size_t i = 0; i < authorizedCount; i++) {
    if (i > 0) Serial.print(',');
    snprintf(buf, sizeof(buf), "%02x:%02x:%02x:%02x",
             authorizedUIDs[i][0], authorizedUIDs[i][1], authorizedUIDs[i][2], authorizedUIDs[i][3]);
    Serial.print(buf);
  }
  Serial.println();
}

/** Load authorized card UIDs from NVS key "card_uids" (comma-separated hex). */
void loadCardUidsFromNvs() {
  prefs.begin("maglock", true);
  String s = prefs.getString("card_uids", "");
  prefs.end();
  authorizedCount = 0;
  if (s.length() == 0) return;
  int start = 0;
  while (authorizedCount < MAX_AUTHORIZED_CARDS) {
    int comma = s.indexOf(',', start);
    String one = comma >= 0 ? s.substring(start, comma) : s.substring(start);
    one.trim();
    if (one.length() > 0 && parseHexUid(one.c_str(), one.length(), authorizedUIDs[authorizedCount])) {
      authorizedCount++;
    }
    if (comma < 0) break;
    start = comma + 1;
  }
}

/** Persist authorized card UIDs to NVS. */
void saveCardUidsToNvs() {
  char buf[12];
  String s;
  for (size_t i = 0; i < authorizedCount; i++) {
    if (i > 0) s += ',';
    snprintf(buf, sizeof(buf), "%02x:%02x:%02x:%02x",
             authorizedUIDs[i][0], authorizedUIDs[i][1], authorizedUIDs[i][2], authorizedUIDs[i][3]);
    s += buf;
  }
  prefs.begin("maglock", false);
  prefs.putString("card_uids", s);
  prefs.end();
}

// =============================================================================
// Pairing: NVS state + HTTP server when unpaired
// =============================================================================

/** Read paired flag and device_id from NVS. */
void loadPairingState() {
  prefs.begin("maglock", true);
  isPaired = (prefs.getUChar("paired", 0) != 0);
  String did = prefs.getString("device_id", "");
  prefs.end();
  did.trim();
  if (did.length() >= DEVICE_ID_MAX_LEN) did = did.substring(0, DEVICE_ID_MAX_LEN - 1);
  did.toCharArray(storedDeviceId, DEVICE_ID_MAX_LEN);
  storedDeviceId[DEVICE_ID_MAX_LEN - 1] = '\0';
}

/** Clear pairing in NVS, play sound, reboot into pairing mode. */
void clearPairingAndReboot() {
  unpairedSound();
  prefs.begin("maglock", false);
  prefs.putUChar("paired", 0);
  prefs.putString("device_id", "");
  prefs.end();
  delay(200);
  ESP.restart();
}

/** Block until WiFi connected or timeout; return true if connected. */
bool waitForWifi(unsigned long timeoutMs) {
  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && (millis() - start) < timeoutMs) {
    delay(200);
    if ((millis() - start) % 2000 < 250) Serial.print(".");
  }
  return (WiFi.status() == WL_CONNECTED);
}

/** BLE pair characteristic: on write, save deviceId to NVS and reboot. */
class PairCharacteristicCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *pCharacteristic) {
    String deviceId = pCharacteristic->getValue();
    deviceId.trim();
    if (deviceId.length() == 0 || deviceId.length() >= (size_t)DEVICE_ID_MAX_LEN) return;
    pairingSound();
    prefs.begin("maglock", false);
    prefs.putUChar("paired", 1);
    prefs.putString("device_id", deviceId);
    prefs.end();
    deviceId.toCharArray(storedDeviceId, DEVICE_ID_MAX_LEN);
    storedDeviceId[DEVICE_ID_MAX_LEN - 1] = '\0';
    isPaired = true;
    pairedSound();
    Serial.print("[BLE] Paired deviceId=");
    Serial.println(storedDeviceId);
    delay(300);
    ESP.restart();
  }
};

// =============================================================================
// Card list sync (HTTP GET when paired)
// =============================================================================

/** Fetch card UIDs from backend, update NVS and authorizedUIDs; beep if list grew. */
void syncCardsFromBackend() {
  if (WiFi.status() != WL_CONNECTED) return;
  HTTPClient http;
  String url = String(BACKEND_BASE_URL) + "/doors/by-device/" + String(storedDeviceId);
  Serial.print("[Sync] GET ");
  Serial.println(url);
  http.begin(url);
  http.setTimeout(8000);
  int code = http.GET();
  if (code != 200) {
    Serial.print("[Sync] HTTP ");
    Serial.println(code);
    http.end();
    return;
  }
  String body = http.getString();
  http.end();
  DynamicJsonDocument doc(1536);
  if (deserializeJson(doc, body) != DeserializationError::Ok) {
    Serial.println("[Sync] JSON error");
    return;
  }
  JsonArray arr = doc["data"]["cardUids"];
  if (arr.isNull()) {
    Serial.println("[Sync] No cardUids in response");
    return;
  }
  size_t prevCount = authorizedCount;
  authorizedCount = 0;
  for (JsonVariant v : arr) {
    if (authorizedCount >= MAX_AUTHORIZED_CARDS) break;
    String hex = v.as<String>();
    if (parseHexUid(hex.c_str(), hex.length(), authorizedUIDs[authorizedCount])) authorizedCount++;
  }
  saveCardUidsToNvs();
  if (authorizedCount > prevCount) newCardSound();
  Serial.print("[Sync] OK – ");
  Serial.print(authorizedCount);
  Serial.println(" card(s)");
}

// =============================================================================
// MQTT: command handler and connection
// =============================================================================

/** Handle incoming MQTT: lock, unlock, unpair, or set syncCardsRequested. */
void mqttCallback(char *topic, byte *payload, unsigned int length) {
  Serial.print("[MQTT] RX topic=");
  Serial.println(topic);
  if (length > 0 && length < 64) {
    char buf[64];
    memcpy(buf, payload, length);
    buf[length] = '\0';
    Serial.print("[MQTT] RX payload=");
    Serial.println(buf);
    if (strstr(topic, "/cards_updated") != nullptr) {
      Serial.println("[MQTT] -> cards_updated (will sync list)");
      syncCardsRequested = true;
      return;
    }
    if (strcmp(buf, "unlock") == 0 || strcmp(buf, "open") == 0) {
      Serial.println("[MQTT] -> unlock");
      setRelayUnlocked();
      relayTimer = millis();
      relayActive = true;
    } else if (strcmp(buf, "lock") == 0) {
      Serial.println("[MQTT] -> lock");
      setRelayLocked(true);
    } else if (strcmp(buf, "unpair") == 0) {
      Serial.println("[MQTT] -> unpair");
      clearPairingAndReboot();
    } else {
      Serial.print("[MQTT] Unknown command: ");
      Serial.println(buf);
    }
  }
}

/** Connect to MQTT if needed; subscribe to command + cards_updated; publish online. */
void ensureMqttConnected() {
  if (mqtt.connected()) {
    mqttConnected = true;
    return;
  }
  if (WiFi.status() != WL_CONNECTED) return;
  unsigned long now = millis();
  /* Only throttle retries after a failed attempt; allow first attempt immediately. */
  if (lastMqttReconnect != 0 && (now - lastMqttReconnect) < (unsigned long)MQTT_RECONNECT_INTERVAL_MS) return;
  lastMqttReconnect = now;
  Serial.print("[MQTT] Connecting to ");
  Serial.print(MQTT_BROKER);
  Serial.print(":");
  Serial.println(MQTT_PORT);
  if (mqtt.connect(storedDeviceId, nullptr, nullptr, topicStatus.c_str(), 1, false, "offline")) {
    mqttConnected = true;
    Serial.println("[MQTT] Connected");
    mqtt.subscribe(topicCommand.c_str());
    Serial.print("[MQTT] Subscribed to ");
    Serial.println(topicCommand);
    mqtt.subscribe(topicCardsUpdated.c_str());
    Serial.print("[MQTT] Subscribed to ");
    Serial.println(topicCardsUpdated);
    mqtt.publish(topicStatus.c_str(), "online", true);
    Serial.println("[MQTT] Published online");
    lastStatusHeartbeat = millis();
  } else {
    Serial.print("[MQTT] Failed rc=");
    Serial.println(mqtt.state());
  }
}

/** Start BLE server for pairing: service + deviceId (read) + pair (write). */
void startBlePairingServer() {
  String localName = String(DOOR_NAME);
  localName.replace(' ', '-');
  BLEDevice::init(localName.c_str());
  bleServer = BLEDevice::createServer();
  BLEService *svc = bleServer->createService(BLE_SERVICE_UUID);
  bleCharDeviceId = svc->createCharacteristic(BLE_CHAR_DEVICE_ID_UUID, BLECharacteristic::PROPERTY_READ);
  bleCharDeviceId->setValue(String(DEVICE_ID).c_str());
  bleCharPair = svc->createCharacteristic(BLE_CHAR_PAIR_UUID, BLECharacteristic::PROPERTY_WRITE);
  bleCharPair->setCallbacks(new PairCharacteristicCallbacks());
  svc->start();
  BLEAdvertising *adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(BLE_SERVICE_UUID);
  adv->setScanResponse(true);
  // Faster advertising (20–40 ms) so Android/Chrome can connect reliably
  adv->setMinInterval(0x20);   // 20 ms
  adv->setMaxInterval(0x40);  // 40 ms
  BLEDevice::startAdvertising();
  Serial.println("[BLE] Advertising. Pair via app.");
}

// =============================================================================
// Serial commands (debug / alternate control)
// =============================================================================

/** Process one line from Serial: UID_LIST, UNLOCK, LOCK, PING, UNPAIR, GET_UID_LIST. */
void processSerialCommand() {
  if (serialLen == 0) return;
  serialLine[serialLen] = '\0';

  if (strncmp(serialLine, "UID_LIST:", 9) == 0) {
    const char *list = serialLine + 9;
    authorizedCount = 0;
    while (authorizedCount < MAX_AUTHORIZED_CARDS && *list) {
      while (*list == ' ' || *list == ',') list++;
      const char *start = list;
      while (*list && *list != ',') list++;
      size_t len = (size_t)(list - start);
      if (len >= 8 && parseHexUid(start, len, authorizedUIDs[authorizedCount])) {
        authorizedCount++;
      }
      if (!*list) break;
    }
    saveCardUidsToNvs();
    printUidListToSerial();
  } else if (strcmp(serialLine, "UNLOCK") == 0 || strcmp(serialLine, "OPEN") == 0) {
    successSignal();
  } else if (strcmp(serialLine, "LOCK") == 0) {
    setRelayLocked(true);
    Serial.println("LOCKED");
  } else if (strcmp(serialLine, "PING") == 0) {
    Serial.println("PONG");
  } else if (strcmp(serialLine, "UNPAIR") == 0) {
    Serial.println("[UNPAIR] Clearing pairing, rebooting...");
    clearPairingAndReboot();
  } else if (strcmp(serialLine, "GET_UID_LIST") == 0) {
    printUidListToSerial();
  }
  serialLen = 0;
}

// =============================================================================
// setup() and loop()
// =============================================================================

void setup() {
  Serial.begin(115200);

  // GPIO: safe boot default is unlocked, LEDs off until we know pairing state
  pinMode(GREEN_LED, OUTPUT);
  pinMode(RED_LED, OUTPUT);
  pinMode(BUZZER, OUTPUT);
  pinMode(RELAY, OUTPUT);
  digitalWrite(RELAY, HIGH);  // Safe default: unlocked until we know pairing state
  digitalWrite(GREEN_LED, LOW);
  digitalWrite(RED_LED, LOW);
  bootSound();

  loadPairingState();

  if (!isPaired) {
    digitalWrite(RED_LED, LOW);  // Green blinks in loop when pairing server is up
  }

  if (isPaired) {
    setRelayLocked(false);  // Start locked; no beep/publish on boot
    SPI.begin(18, 19, 23, SS_PIN);
    rfid.PCD_Init();
    loadCardUidsFromNvs();
    String topicBase = String(MQTT_TOPIC_PREFIX) + "/doors/" + String(storedDeviceId);
    topicCommand      = topicBase + "/command";
    topicCardsUpdated = topicBase + "/cards_updated";
    topicStatus       = topicBase + "/status";
    topicEvent        = topicBase + "/event";
    Serial.print("[MQTT] Command topic: ");
    Serial.println(topicCommand);
    WiFi.mode(WIFI_STA);
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    Serial.println("[WiFi] Connecting for MQTT...");
    if (waitForWifi((unsigned long)WIFI_PAIRING_TIMEOUT_MS)) {
      Serial.println();
      Serial.print("[WiFi] IP: ");
      Serial.println(WiFi.localIP());
      mqtt.setServer(MQTT_BROKER, MQTT_PORT);
      mqtt.setCallback(mqttCallback);
      mqtt.setBufferSize(256);
      ensureMqttConnected();
      syncCardsFromBackend();
    } else {
      Serial.println(" (timeout – MQTT disabled, NFC/Serial only)");
    }
    Serial.println("READY");
    return;
  }

  // ----- Unpaired: BLE only (no WiFi until paired) -----
  Serial.println("[Pairing] Not paired. Starting BLE...");
  digitalWrite(RED_LED, LOW);
  startBlePairingServer();
  readyToPairSound();
}

// Blink green LED every 500 ms while in pairing mode
static unsigned long lastPairingBlink = 0;
static bool pairingLedOn = false;
// Restart BLE advertising once after disconnect, after 500 ms (Android stack needs this)
static int prevConnected = 0;
static unsigned long disconnectAt = 0;

void loop() {
  // ----- Unpaired: BLE advertising, blink green -----
  if (!isPaired) {
    int connected = bleServer ? bleServer->getConnectedCount() : 0;
    if (prevConnected > 0 && connected == 0)
      disconnectAt = millis();
    prevConnected = connected;
    if (connected == 0 && disconnectAt != 0 && (millis() - disconnectAt >= 500)) {
      BLEDevice::startAdvertising();
      disconnectAt = 0;
    }
    unsigned long now = millis();
    if (now - lastPairingBlink >= 500) {
      lastPairingBlink = now;
      pairingLedOn = !pairingLedOn;
      digitalWrite(GREEN_LED, pairingLedOn ? HIGH : LOW);
    }
    return;
  }

  // ----- Paired: MQTT, Serial, relay auto-close, NFC -----
  ensureMqttConnected();
  if (mqtt.connected()) {
    mqtt.loop();
    unsigned long now = millis();
    if (topicStatus.length() > 0 && (now - lastStatusHeartbeat >= (unsigned long)STATUS_HEARTBEAT_MS)) {
      lastStatusHeartbeat = now;
      mqtt.publish(topicStatus.c_str(), "online", true);
    }
  }

  // Deferred card list sync (triggered by MQTT cards_updated)
  if (syncCardsRequested && WiFi.status() == WL_CONNECTED) {
    syncCardsRequested = false;
    syncCardsFromBackend();
  }

  // Serial command line
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n' || c == '\r') {
      processSerialCommand();
    } else if (serialLen < SERIAL_LINE_MAX - 1) {
      serialLine[serialLen++] = c;
    } else {
      serialLen = 0;
    }
  }

  // Auto-close relay after RELAY_OPEN_MS
  if (relayActive && relayTimer != 0 && (millis() - relayTimer >= (unsigned long)RELAY_OPEN_MS)) {
    setRelayLocked(false);
    publishLockState("locked");
  }

  // NFC: poll for card, check UID against authorized list (forward or reverse byte order)
  if (!rfid.PICC_IsNewCardPresent()) return;
  if (!rfid.PICC_ReadCardSerial()) return;

  if (rfid.uid.size != 4) {
    rfid.PICC_HaltA();
    delay(500);
    return;
  }

  char uidStr[16];
  uidToHex(rfid.uid, uidStr, sizeof(uidStr));
  Serial.print("CARD:");
  Serial.println(uidStr);

  if (isUidAuthorized(rfid.uid)) {
    publishEventOpened(uidStr);
    successSignal();
  } else {
    failSignal();
  }

  rfid.PICC_HaltA();
  delay(500);
}
