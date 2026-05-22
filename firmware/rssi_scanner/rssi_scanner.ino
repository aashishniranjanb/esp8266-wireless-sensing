/**
 * Wireless Sensing Firmware — Multi-Board
 *
 * Supports: ESP8266, ESP32 (all variants), and ESP32-S2/S3/C3.
 * Streams RSSI telemetry + hardware diagnostics over WebSocket.
 * Falls back to Serial output simultaneously.
 *
 * Required Library (Arduino Library Manager):
 *   "WebSockets" by Markus Sattler (Links2004) — works on both ESP8266 & ESP32
 */

// ── Board Detection ─────────────────────────────────────────────────
#if defined(ESP8266)
  #include <ESP8266WiFi.h>
  #define BOARD_NAME   "ESP8266"
  #define LED_PIN      LED_BUILTIN
  #define LED_ON       LOW
  #define LED_OFF      HIGH
#elif defined(ESP32)
  #include <WiFi.h>
  #include <esp_wifi.h>
  #define BOARD_NAME   ESP.getChipModel()
  #if defined(LED_BUILTIN)
    #define LED_PIN      LED_BUILTIN
  #else
    #define LED_PIN      2
  #endif
  #define LED_ON       HIGH
  #define LED_OFF      LOW
#else
  #error "Unsupported board. This firmware requires ESP8266 or ESP32."
#endif

// ── CSI (Channel State Information) ─────────────────────────────────
#if defined(ESP32)
  bool csiAvailable = false;
  uint8_t csiAmplitudes[64];
  int csiVariance = 0;
  
  void csi_rx_cb(void *ctx, wifi_csi_info_t *info) {
    if (!info || !info->buf || info->len == 0) return;
    
    int8_t *mac_data = (int8_t *)info->buf;
    int data_len = info->len;
    
    int subcarriers = data_len / 2;
    if (subcarriers > 64) subcarriers = 64;
    
    int sum = 0;
    int sumSq = 0;
    
    for (int i = 0; i < subcarriers; i++) {
      int8_t real = mac_data[i * 2];
      int8_t imag = mac_data[i * 2 + 1];
      int amp = sqrt(real * real + imag * imag);
      csiAmplitudes[i] = amp;
      
      sum += amp;
      sumSq += amp * amp;
    }
    
    if (subcarriers > 0) {
      int mean = sum / subcarriers;
      csiVariance = (sumSq / subcarriers) - (mean * mean);
      csiAvailable = true;
    }
  }
#endif

#include <WebSocketsClient.h>

// ── Configuration ───────────────────────────────────────────────────
const char* TARGET_SSID   = "sample";
const char* WIFI_PASSWORD = "sample";

// Dashboard server — set to your laptop's local IP on the same network
// Find it: Windows → ipconfig | Mac/Linux → ifconfig | Linux → ip a
#define WS_SERVER_IP   "192.168.1.5"
#define WS_SERVER_PORT 3000
#define WS_PATH        "/ws?type=sensor"

// Mode: true = connected polling (10 Hz), false = passive scan (~0.5 Hz)
#define USE_CONNECTED_MODE true

const unsigned long POLL_INTERVAL_MS = 100;
const unsigned long SCAN_INTERVAL_MS = 2000;
const unsigned long HARDWARE_REPORT_INTERVAL_MS = 5000;

// ── State ───────────────────────────────────────────────────────────
WebSocketsClient webSocket;
unsigned long lastActionTime = 0;
unsigned long lastHardwareReport = 0;
bool wsConnected = false;

// ── Hardware Info Helpers ────────────────────────────────────────────
String getChipId() {
  #if defined(ESP8266)
    return String(ESP.getChipId(), HEX);
  #elif defined(ESP32)
    uint64_t mac = ESP.getEfuseMac();
    return String((uint32_t)(mac & 0xFFFFFFFF), HEX);
  #endif
}

String getBoardName() {
  #if defined(ESP8266)
    return "ESP8266";
  #elif defined(ESP32)
    return String(ESP.getChipModel());
  #endif
}

int getCoreCount() {
  #if defined(ESP8266)
    return 1;
  #elif defined(ESP32)
    return ESP.getChipCores();
  #endif
}

// ── Send Handshake (once on WS connect) ─────────────────────────────
void sendHandshake() {
  String j;
  j.reserve(256);
  j = "{\"type\":\"handshake\",\"hardware\":{";
  j += "\"board\":\"" + getBoardName() + "\"";
  j += ",\"chipId\":\"" + getChipId() + "\"";
  j += ",\"cores\":" + String(getCoreCount());
  j += ",\"cpuMHz\":" + String(ESP.getCpuFreqMHz());
  j += ",\"flashSize\":" + String(ESP.getFlashChipSize());
  j += ",\"sdkVersion\":\"" + String(ESP.getSdkVersion()) + "\"";
  j += ",\"mac\":\"" + WiFi.macAddress() + "\"";
  j += "}}";
  webSocket.sendTXT(j);
  Serial.println("[WS] Handshake sent");
}

// ── Send Telemetry ──────────────────────────────────────────────────
void sendTelemetry(int32_t rssi) {
  // Always print to Serial (USB debug)
  Serial.print("RSSI:");
  Serial.println(rssi);

  if (wsConnected) {
    String j;
    j.reserve(1024);
    j = "{\"rssi\":";
    j += rssi;
    j += ",\"timestamp\":";
    j += millis();
    j += ",\"device\":\"";
    j += TARGET_SSID;
    j += "\",\"channel\":";
    j += WiFi.channel();
    j += ",\"freeHeap\":";
    j += ESP.getFreeHeap();
    j += ",\"uptime\":";
    j += millis() / 1000;

    #if defined(ESP32)
      if (csiAvailable) {
        j += ",\"csiVariance\":";
        j += csiVariance;
        j += ",\"csi\":[";
        for (int i = 0; i < 64; i++) {
          j += csiAmplitudes[i];
          if (i < 63) j += ",";
        }
        j += "]";
        csiAvailable = false;
      }
    #endif

    j += "}";
    webSocket.sendTXT(j);
  }

  // Brief LED pulse
  digitalWrite(LED_PIN, LED_ON);
  delay(5);
  digitalWrite(LED_PIN, LED_OFF);
}

// ── Send Periodic Hardware Report ───────────────────────────────────
void sendHardwareReport() {
  if (!wsConnected) return;
  String j;
  j.reserve(256);
  j = "{\"type\":\"hardware_report\"";
  j += ",\"freeHeap\":";
  j += ESP.getFreeHeap();
  j += ",\"uptime\":";
  j += millis() / 1000;
  j += ",\"rssi\":";
  j += WiFi.RSSI();
  j += ",\"channel\":";
  j += WiFi.channel();
  j += ",\"bssid\":\"";
  j += WiFi.BSSIDstr();
  j += "\",\"ip\":\"";
  j += WiFi.localIP().toString();
  j += "\"}";
  webSocket.sendTXT(j);
}

// ── WebSocket Events ────────────────────────────────────────────────
void webSocketEvent(WStype_t type, uint8_t* payload, size_t length) {
  switch (type) {
    case WStype_DISCONNECTED:
      wsConnected = false;
      Serial.println("[WS] Disconnected");
      break;
    case WStype_CONNECTED:
      wsConnected = true;
      Serial.println("[WS] Connected");
      sendHandshake();
      break;
    case WStype_TEXT:
      Serial.print("[WS] Received: ");
      Serial.println((char*)payload);
      break;
    default:
      break;
  }
}

// ── WiFi Connection ─────────────────────────────────────────────────
void connectToWifi() {
  Serial.print("Connecting to '");
  Serial.print(TARGET_SSID);
  Serial.println("'...");
  
  WiFi.mode(WIFI_STA);
  #if defined(ESP8266)
    WiFi.setAutoConnect(true);
    WiFi.setAutoReconnect(true);
  #elif defined(ESP32)
    WiFi.setAutoReconnect(true);
  #endif
  
  WiFi.begin(TARGET_SSID, WIFI_PASSWORD);
  
  unsigned long startAttempt = millis();
  const unsigned long timeoutMs = 15000; // 15-second non-blocking limit
  
  while (WiFi.status() != WL_CONNECTED && (millis() - startAttempt < timeoutMs)) {
    digitalWrite(LED_PIN, LED_ON);
    delay(100);
    digitalWrite(LED_PIN, LED_OFF);
    delay(100);
    Serial.print(".");
  }
  
  if (WiFi.status() == WL_CONNECTED) {
    digitalWrite(LED_PIN, LED_OFF);
    Serial.println("\nConnected! IP: " + WiFi.localIP().toString());
    
    #if defined(ESP32)
      wifi_csi_config_t csi_config = {
          .lltf_en           = true,
          .htltf_en          = true,
          .stbc_htltf2_en    = true,
          .ltf_merge_en      = true,
          .channel_filter_en = true,
          .manu_scale        = false,
          .shift             = false,
      };
      esp_wifi_set_csi_config(&csi_config);
      esp_wifi_set_csi_rx_cb(&csi_rx_cb, NULL);
      esp_wifi_set_csi(true);
      Serial.println("[CSI] Enabled");
    #endif
  } else {
    Serial.println("\nConnection timeout. Will continue retrying in background...");
  }
}

// ── Sensing Modes ───────────────────────────────────────────────────
void runConnectedTelemetry() {
  if (WiFi.status() != WL_CONNECTED) {
    static unsigned long lastWarnTime = 0;
    if (millis() - lastWarnTime > 5000) {
      Serial.println("[WiFi] Lost connection! Reconnecting in background...");
      lastWarnTime = millis();
    }
    // Slow blink LED to indicate disconnected/reconnecting state
    digitalWrite(LED_PIN, (millis() / 500) % 2 == 0 ? LED_ON : LED_OFF);
    return;
  }
  sendTelemetry(WiFi.RSSI());
}

void runScanningTelemetry() {
  if (WiFi.status() != WL_CONNECTED) {
    static unsigned long lastWarnTime = 0;
    if (millis() - lastWarnTime > 5000) {
      Serial.println("[WiFi] Lost connection! Reconnecting in background...");
      lastWarnTime = millis();
    }
    digitalWrite(LED_PIN, (millis() / 500) % 2 == 0 ? LED_ON : LED_OFF);
  }

  digitalWrite(LED_PIN, LED_ON);
  int n = WiFi.scanNetworks(false, false);
  digitalWrite(LED_PIN, LED_OFF);
  int32_t targetRssi = -100;
  if (n >= 0) {
    for (int i = 0; i < n; ++i) {
      if (WiFi.SSID(i) == String(TARGET_SSID)) {
        targetRssi = WiFi.RSSI(i);
        break;
      }
    }
    WiFi.scanDelete();
  }
  sendTelemetry(targetRssi);
}

// ── Arduino Entry Points ────────────────────────────────────────────
void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(LED_PIN, LED_OFF);

  Serial.println("\n──────────────────────────────────────");
  Serial.println("  Wireless Sensing Firmware");
  Serial.print("  Board:  "); Serial.println(getBoardName());
  Serial.print("  Target: "); Serial.println(TARGET_SSID);
  Serial.print("  Server: "); Serial.print(WS_SERVER_IP);
  Serial.print(":"); Serial.println(WS_SERVER_PORT);
  Serial.print("  Mode:   ");
  Serial.println(USE_CONNECTED_MODE ? "Connected Polling (10 Hz)" : "Passive Scan");
  Serial.println("──────────────────────────────────────\n");

  connectToWifi();

  webSocket.begin(WS_SERVER_IP, WS_SERVER_PORT, WS_PATH);
  webSocket.onEvent(webSocketEvent);
  webSocket.setReconnectInterval(5000);
}

void loop() {
  webSocket.loop();
  unsigned long now = millis();

  // Telemetry
  if (USE_CONNECTED_MODE) {
    if (now - lastActionTime >= POLL_INTERVAL_MS) {
      lastActionTime = now;
      runConnectedTelemetry();
    }
  } else {
    if (now - lastActionTime >= SCAN_INTERVAL_MS) {
      lastActionTime = now;
      runScanningTelemetry();
    }
  }

  // Periodic hardware diagnostics
  if (now - lastHardwareReport >= HARDWARE_REPORT_INTERVAL_MS) {
    lastHardwareReport = now;
    sendHardwareReport();
  }
}
