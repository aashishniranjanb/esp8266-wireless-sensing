# Dual-Board Wi-Fi Human Sensing System (ESP8266 & ESP32)

[![Hardware - ESP8266 & ESP32](https://img.shields.io/badge/Hardware-ESP8266%20%7C%20ESP32-E06C75?style=for-the-badge&logo=espressif&logoColor=white)](docs/HARDWARE_INTEGRATION.md)
[![Frontend - Next.js](https://img.shields.io/badge/Frontend-Next.js%2014%20%2B%20Three.js-000000?style=for-the-badge&logo=next.js&logoColor=white)](https://nextjs.org/)
[![Protocol - WebSocket](https://img.shields.io/badge/Protocol-WebSocket%20Telemetry-8B5CF6?style=for-the-badge&logo=socketdotio&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API)
[![License - MIT](https://img.shields.io/badge/License-MIT-00E676?style=for-the-badge)](LICENSE)

A hardware-software co-design platform that transforms standard **ESP8266** or **ESP32** microcontrollers into active, real-time wireless human sensing nodes. By analyzing Received Signal Strength Indicator (RSSI) fluctuations over local WebSockets, the system detects physical human presence, movement, and shielding, visualizing the results on a minimalist, lab-grade research dashboard.

---

## 🎥 System Architecture & Data Flow

```mermaid
graph TD
    subgraph Physical Space [Physical Space]
        A["📱 Smartphone Hotspot<br/>(Transmitter)"] -.->|"2.4 GHz RF Signal<br/>(Body Attenuation & Scattering)"| B["📡 Microcontroller Antenna"]
    end

    subgraph Embedded Hardware [Embedded Hardware]
        B --> C["Wi-Fi Radio Transceiver"]
        C --> D["MCU (ESP8266 / ESP32)"]
        D --> E["RSSI Telemetry Parser"]
        E --> F["JSON Serialization"]
    end

    subgraph Network Subsystem [Network Subsystem]
        F -->|"WebSocket Client (10 Hz)"| G["ws://laptop-ip:3000/ws?type=sensor"]
    end

    subgraph Custom Next.js Server [Custom Next.js Server (port 3000)]
        G --> H["Node.js HTTP + ws Server"]
        H --> I["Multiplex & Broadcast"]
    end

    subgraph Research Dashboard [Research Dashboard]
        I --> J["🟣 3D RF Visualizer (Three.js)"]
        I --> K["📈 Live RSSI Area Graph"]
        I --> L["👤 Sonar Presence Detector"]
        I --> M["⚙️ Diagnostics & Status Panel"]
    end

    style Physical Space fill:#0A0A14,stroke:#3B0066,stroke-width:2px,color:#EAEAEA
    style Embedded Hardware fill:#0F0F1E,stroke:#4B2875,stroke-width:2px,color:#EAEAEA
    style Network Subsystem fill:#05050A,stroke:#2D1F3F,stroke-width:1px,color:#EAEAEA
    style Research Dashboard fill:#080818,stroke:#8B5CF6,stroke-width:2px,color:#EAEAEA
```

For an exhaustive, step-by-step breakdown of the hardware specifications, onboard LED behaviors, firewall configurations, and antenna setup, see the **[Hardware & Network Integration Guide](docs/HARDWARE_INTEGRATION.md)**.

---

## ✨ Features

### 🔌 Multi-Board C++ Firmware (`/firmware`)
* **Unified Compiler Design**: Native support for **ESP8266**, standard **ESP32**, and modern variants (**ESP32-S2**, **ESP32-S3**, **ESP32-C3**) within a single code base.
* **Dual Operation Modes**:
  * **Active Connected Polling (10 Hz)**: Authenticates to target AP and queries hardware registers directly. Produces smooth, high-fidelity real-time streams.
  * **Passive Scanning (~0.5 Hz)**: Sweeps Wi-Fi bands for target SSID beacons. Operates passively without requiring Wi-Fi credentials.
* **Real-time Diagnostic Payload**: Streams heap usage, IP status, channel, and BSSID alongside standard RSSI.

### 🖥️ Lab-Grade Research Dashboard (`/dashboard`)
* **Subtle Research Aesthetic**: Designed with a high-fidelity dark-matte layout featuring minimal glowing violet accents, glassmorphic panels, and zero distracting gaming styles.
* **3D RF Wave Visualizer**: Dynamic Three.js 3D icosahedron showing active wave ripples and particle clouds that dynamically expand and contract based on signal strength.
* **Presence & Movement Detection**: Employs a variance-based standard deviation algorithm to identify when a moving human body disrupts the RF field, accompanied by a pulsing sonar animation.
* **Graceful Demo Simulation**: When no physical sensor node is connected, the UI automatically transitions to an active simulation mode, feeding generated signal noise into the dashboard.

---

## 📂 Project Structure

```text
esp8266-wireless-sensing/
│
├── firmware/
│   └── rssi_scanner.ino         # Multi-board ESP8266/ESP32 C++ firmware
│
├── dashboard/                   # Next.js Fullstack Dashboard
│   ├── server.js                # Custom Next.js server + WS multiplexer
│   ├── app/
│   │   ├── layout.tsx           # Page structure, Inter typography
│   │   ├── globals.css          # CSS grid, glassmorphic styles
│   │   ├── page.tsx             # Main responsive dashboard layout
│   │   └── components/
│   │       ├── SignalCard.tsx   # Live signal metrics & quality assessment
│   │       ├── RSSIGraph.tsx    # Rolling area chart with signal zones
│   │       ├── PresenceIndicator.tsx # Variance-based movement classifier
│   │       ├── RFVisualizer.tsx # Three.js animated 3D RF waves
│   │       └── HardwareInfo.tsx # Static & dynamic system parameters
│   ├── hooks/
│   │   └── useWebSocket.ts      # Client state & telemetry receiver
│   └── lib/
│       └── signalProcessor.ts   # Mathematical filters (EMA, presence detection)
│
├── docs/
│   └── HARDWARE_INTEGRATION.md  # Detailed setup, pinouts, network configuration
│
├── tools/
│   ├── serial_plotter.py        # Legacy standalone Python/Matplotlib UI
│   └── requirements.txt         # Serial dependencies
│
├── diagrams/
│   └── architecture.mermaid     # Mermaid flow source
│
├── .gitignore
├── LICENSE
└── README.md
```

---

## 🚀 Quick Start in 3 Steps

### 1. Clone & Build Dashboard Server

Ensure you have **Node.js 18+** installed.

```bash
# Navigate to the dashboard directory
cd dashboard

# Install packages
npm install

# Run the unified development server
npm run dev
```

Open **`http://localhost:3000`** in your browser. The dashboard will automatically launch in **Simulation Mode**, demonstrating active telemetry and dynamic 3D responses.

---

### 2. Configure & Flash Microcontroller

1. Open `firmware/rssi_scanner.ino` in your **Arduino IDE**.
2. Install the **WebSockets** library by Markus Sattler (Links2004) via the Library Manager.
3. Determine your laptop's local IP address (e.g., run `ipconfig` on Windows, or `ifconfig` on macOS/Linux).
4. Update the C++ configuration variables:
   ```cpp
   const char* TARGET_SSID   = "YOUR_WIFI_SSID";
   const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
   #define WS_SERVER_IP   "192.168.1.XX" // Your laptop's local IP
   ```
5. Select your board and COM port, then click **Upload**.

*Review the [Hardware Integration Guide](docs/HARDWARE_INTEGRATION.md) if you encounter board compilation or USB port detection issues.*

---

### 3. Stream Telemetry

Once the microcontroller is powered and connects to your local Wi-Fi, it will establish a direct WebSocket connection to your host laptop. The Next.js dashboard will automatically:
1. Detect the handshake payload.
2. Stop the local simulation.
3. Stream active live sensor readings at 10 Hz!

---

## 🔬 Scientific & Physical Principles

Wi-Fi sensing utilizes standard 2.4 GHz RF signal degradation properties to infer physical space alterations.

### Exponential Moving Average (EMA) Filter
Raw RSSI is highly susceptible to thermal noise and transient interference. To extract a stable signal baseline, we pass the raw data through an Exponential Moving Average filter:
$$y_t = \alpha \cdot x_t + (1 - \alpha) \cdot y_{t-1}$$
* $\alpha = 0.3$ serves as the smoothing coefficient, yielding rapid responsiveness with suppressed spikes.

### Variance-Based Presence Classification
Human bodies contain ~70% water, which actively absorbs and scatters 2.4 GHz Wi-Fi waves. When a human walks between the transmitter and receiver, it creates severe constructive and destructive reflections (Multipath Fading). We detect presence by computing the variance $\sigma^2$ over a rolling window:
$$\sigma^2 = \frac{1}{N} \sum_{i=1}^N (x_i - \bar{x})^2$$
* **Static Environment**: Low variance ($\sigma^2 < 0.5$). Classified as `No Movement`.
* **Dynamic Body Movement**: High variance ($\sigma^2 \ge 1.2$). Triggering the custom `Movement Detected` visualizer alerts.

---

## 📜 License

Distributed under the MIT License. See [LICENSE](LICENSE) for more information.
