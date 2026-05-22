# Hardware & Network Integration Guide: Multi-Board Wi-Fi Sensing System

This document provides complete, step-by-step instructions for selecting, configuring, flashing, and wiring microcontrollers (ESP8266 or ESP32) for the **Real-Time Wi-Fi Sensing & Presence Detection System**. It also details the physics of Radio Frequency (RF) human sensing, how to diagnose network handshakes, and how to troubleshoot connectivity.

---

## 🔌 1. Microcontroller Hardware Selection

This system supports both **ESP8266** and **ESP32** families. They have distinct features, speeds, and antenna styles. Use the comparison table below to select your device:

| Feature | ESP8266 (NodeMCU v1.0) | ESP32 (WROOM-32D / 32U) | ESP32-S3 / C3 / S2 |
| :--- | :--- | :--- | :--- |
| **CPU Architecture** | Tensilica L106 (32-bit) | Tensilica Xtensa Dual-Core LX6 | Xtensa LX7 / RISC-V |
| **Clock Frequency** | 80 MHz | 240 MHz | 160 – 240 MHz |
| **SRAM** | ~80 KB (usable: ~40 KB) | 520 KB (usable: ~300 KB) | 320 KB – 512 KB |
| **Wi-Fi Specs** | 802.11 b/g/n (2.4 GHz) | 802.11 b/g/n (2.4 GHz) | 802.11 b/g/n (2.4 GHz) |
| **USB-to-UART Bridge** | CH340G / CP2102 | CP2102 / CH340K / Native USB | Native USB / CP2102 |
| **Best Use Case** | Budget, single-room node | Multi-sensor nodes, high sample rates | Modern form-factors, external antennas |

### Antenna Types & Their Impact on Sensing
The style of antenna on your microcontroller directly impacts signal sensitivity and spatial stability:
1. **PCB Trace Antenna (Inverted-F / MIFA)**: Found on standard NodeMCU and ESP32-WROOM boards. It is highly directional; rotating the board will change the baseline RSSI even if its distance from the transmitter is constant.
2. **External Dipole Antenna (IPEX/U.FL connector)**: Found on modules like ESP32-WROOM-32U. Connecting an external 2.4 GHz high-gain dipole antenna significantly increases distance ranges and reduces local noise floor fluctuations.

---

## 📡 2. Physical Principles of Wi-Fi Human Sensing

Wireless human sensing is based on **Device-Free Passive Localization** (DFPL) and **RF Channel State Estimation**. When an RF signal passes through a room, the physical environment structures its propagation:

```
                  ┌───────────────────────┐
                  │   Multipath Reflections (Walls, Floors)
                  │       \               │
  📱 Smartphone   │        \   👤 Human   │    📡 Sensor Node
   [Transmitter] ─┼─────────\──[Obstacle]─┼───►  [Receiver]
   (2.4 GHz RF)   │          \            │    (ESP8266/ESP32)
                  │           \           │
                  └───────────────────────┘
```

The system captures the **Received Signal Strength Indicator (RSSI)**, measured in decibels relative to one milliwatt (dBm). RSSI fluctuations are governed by several key physical properties:

### A. Free-Space Path Loss (FSPL)
Electromagnetic waves spread out spherically as they travel. Baseline signal strength drops logarithmically according to the distance $d$ between the transmitter and receiver:
$$\text{FSPL} \propto 20 \log_{10}(d) + 20 \log_{10}(f)$$
* **What you see in the UI:** Moving the smartphone 1 meter away from the sensor when close results in a huge drop (-10 dBm). Moving it another meter away results in a smaller drop (-3 dBm).

### B. Dielectric Body Attenuation & Shielding
Human bodies are composed of approximately 70% water. Liquid water absorbs electromagnetic waves at 2.4 GHz (the resonant frequency of water molecules, which is why microwave ovens operate near this frequency). 
* **The Physics:** When a human stands directly in the Line-of-Sight (LoS) path between the phone and the sensor, their body acts as a dielectric obstacle, absorbing and scattering RF energy.
* **What you see in the UI:** A sudden drop of **5 dBm to 12 dBm** in signal strength when a person stands between the transmitter and receiver, even if they remain static.

### C. Multipath Fading & Constructive/Destructive Interference
In indoor settings, Wi-Fi waves reflect off walls, floors, metal desks, and ceilings. The receiver captures the sum of these reflections, which arrive at different phases:
* **Constructive Interference:** Waves arrive in-phase and amplify each other, raising the RSSI.
* **Destructive Interference:** Waves arrive out-of-phase and cancel each other, causing deep signal fades.
* **The Human Effect:** As a person walks through the room, they constantly alter the reflection paths. This creates rapid, high-amplitude oscillations in RSSI.
* **What you see in the UI:** High variance (standard deviation) in the live signal graph while someone is moving, which is captured by our variance-based presence algorithm.

---

## 🛠️ 3. Firmware Flashing & Configuration

Follow these step-by-step instructions to compile and upload the C++ firmware.

### Prerequisites

1. **Install Arduino IDE**: Download and install the latest [Arduino IDE](https://www.arduino.cc/en/software).
2. **Install Board Definitions**:
   * **For ESP8266**: Go to **File → Preferences**, add `http://arduino.esp8266.com/stable/package_esp8266com_index.json` to the *Additional Boards Manager URLs* field. Go to **Tools → Board → Boards Manager**, search for `esp8266` and click **Install**.
   * **For ESP32**: Go to **File → Preferences**, add `https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json` to the *Additional Boards Manager URLs* field. Go to **Tools → Board → Boards Manager**, search for `esp32` and click **Install**.
3. **Install the WebSockets Library**:
   * Go to **Sketch → Include Library → Manage Libraries**.
   * Search for `WebSockets` by **Markus Sattler** (Links2004).
   * Install the latest version. This highly efficient library supports both ESP8266 and ESP32 with the exact same interface.

---

### Step 1: Configure Firmware Settings
Open `firmware/rssi_scanner.ino`. Edit the following parameters to match your local network layout:

```cpp
// Target SSID and password you want to observe
const char* TARGET_SSID   = "YOUR_WIFI_NAME";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

// Your laptop's local network IP on the same Wi-Fi subnet
#define WS_SERVER_IP   "192.168.1.XX"  // Change to your laptop's local IP address
#define WS_SERVER_PORT 3000
#define WS_PATH        "/ws?type=sensor"

// Mode Select
// true  = Connected mode: Board authenticates to target Wi-Fi and reads RSSI at 10 Hz (Very fast, highly stable)
// false = Passive scan: Board searches surrounding channels for the target AP name at ~0.5 Hz (No password required)
#define USE_CONNECTED_MODE true
```

---

### Step 2: Device Wiring & Onboard LED Pinouts
No external circuitry is needed! The firmware automatically utilizes the onboard hardware status LEDs:

* **ESP8266 (NodeMCU / Wemos D1)**: Onboard LED is located on pin `D4` (`GPIO2`). It operates on **Active-LOW** logic (writing `LOW` turns the LED ON, `HIGH` turns it OFF).
* **ESP32 (WROOM-32)**: Onboard LED is typically on pin `GPIO2` and operates on **Active-HIGH** logic.

The firmware abstracts these configurations using compile-time board checks:
```cpp
#if defined(ESP8266)
  #define LED_PIN      LED_BUILTIN
  #define LED_ON       LOW
  #define LED_OFF      HIGH
#elif defined(ESP32)
  #define LED_PIN      2
  #define LED_ON       HIGH
  #define LED_OFF      LOW
#endif
```

#### LED Pulse Status Indicators:
1. **Flashing at 5 Hz (Fast Blinking)**: Attempting to connect to Wi-Fi.
2. **Short 5ms Flash (Once every 100ms)**: Actively transmitting a telemetry packet to the server over WebSockets.
3. **Off**: WebSocket disconnected or Wi-Fi lost.

---

### Step 3: Compiling and Flashing
1. Connect your microcontroller to your laptop using a high-quality data-enabled micro-USB or USB-C cable (avoid "charge-only" power cords).
2. Under **Tools → Board**, select your target board (e.g., `NodeMCU 1.0 (ESP-12E Module)` or `ESP32 Dev Module`).
3. Under **Tools → Port**, select the virtual COM port linked to the USB-UART bridge (e.g., `COM3`, `COM5` on Windows, or `/dev/cu.usbserial-xxx` on macOS/Linux).
4. Click the **Upload** button (arrow icon in top-left).

---

## 🌐 4. Network Setup & Locating Host Laptop IP

For the microcontroller to stream data to your laptop, both must be connected to the **exact same Wi-Fi subnet**. The local WebSocket server binds to `0.0.0.0` (all interface adapters) on port `3000`.

### Locating Your Laptop's Local IP Address

#### A. On Windows (PowerShell / Command Prompt)
1. Press `Win + R`, type `cmd`, and press Enter.
2. Run the command:
   ```cmd
   ipconfig
   ```
3. Locate the active network adapter (usually `Wireless LAN adapter Wi-Fi`).
4. Read the **IPv4 Address** (e.g., `192.168.1.104`). Use this value for `WS_SERVER_IP` in the firmware.

#### B. On macOS (Terminal)
1. Open Terminal.
2. Run the command:
   ```bash
   ipconfig getifaddr en0
   ```
   (If on a wired connection or alternate adapter, try `en1` or `en2`).
3. Copy the outputted IP.

#### C. On Linux (Terminal)
1. Run the command:
   ```bash
   ip a | grep inet
   ```
2. Locate your wireless interface (e.g., `wlan0` or `wlp2s0`) and note the IP.

---

## 🔒 5. Firewall Configuration (Critical Step)

Microcontrollers are frequently blocked from connecting to local development servers by default operating system security firewalls.

### Windows Defender Firewall Setup
1. Press the Windows Key, search for `Windows Defender Firewall with Advanced Security`, and open it.
2. Click **Inbound Rules** in the left panel, then click **New Rule...** in the right panel.
3. Choose **Port**, click Next.
4. Select **TCP**, and under *Specific local ports*, type `3000`. Click Next.
5. Choose **Allow the connection**, click Next.
6. Check all profiles (*Domain, Private, Public*), click Next.
7. Name the rule `ESP8266/ESP32 Sensing WebSocket` and click **Finish**.

---

## 🔍 6. Diagnosing Telemetry and Connection States

Once flashed and powered, open the **Arduino Serial Monitor** (set baud rate to **115200**) to view the status log:

### Expected Boot Output (Connected Mode):
```text
──────────────────────────────────────
  Wireless Sensing Firmware
  Board:  ESP8266
  Target: Airtel_Barathy_5G
  Server: 192.168.1.104:3000
  Mode:   Connected Polling (10 Hz)
──────────────────────────────────────

Connecting to 'Airtel_Barathy_5G'...
.....
Connected! IP: 192.168.1.108
[WS] Connected
[WS] Handshake sent
RSSI:-52
RSSI:-51
RSSI:-53
```

---

## 🛠️ 7. Troubleshooting Guide

### Issue A: Serial Monitor prints `Connecting to '...'` indefinitely
* **Cause**: Incorrect Wi-Fi credentials or weak signal.
* **Fix**: Check `TARGET_SSID` and `WIFI_PASSWORD` spellings. Ensure the board is positioned within 10 meters of the access point.

### Issue B: Wi-Fi connects, but Serial Monitor prints `[WS] Disconnected` repeatedly
* **Cause**: The board cannot reach the WebSocket server.
* **Fixes**:
  1. Verify the Next.js server is actively running by opening `http://localhost:3000` on your laptop.
  2. Confirm your laptop's IP hasn't changed (DHCP lease renewal). Run `ipconfig` again.
  3. Ensure the laptop and ESP board are connected to the **same SSID** (e.g., check that one is not on a Guest network or 5GHz band while the other is on 2.4GHz).
  4. Ensure your local network doesn't have "AP Isolation" or "Client Isolation" enabled in the router settings (typical on corporate/university networks).

### Issue C: Handshake arrives, but RSSI readings are frozen in the UI
* **Cause**: Telemetry loop is blocked by delay processes.
* **Fix**: Ensure `USE_CONNECTED_MODE` matches your application. In passive scanning mode, scans can take up to 2 seconds per cycle. Set it to `true` for instant connected measurements.
