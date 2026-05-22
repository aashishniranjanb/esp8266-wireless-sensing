# ESP8266 Human Sensing System

[![Hardware - ESP8266](https://img.shields.io/badge/Hardware-ESP8266%20NodeMCU-E06C75?style=for-the-badge&logo=espressif&logoColor=white)](https://www.espressif.com/)
[![Frontend - Next.js](https://img.shields.io/badge/Frontend-Next.js%20%2B%20Three.js-000000?style=for-the-badge&logo=next.js&logoColor=white)](https://nextjs.org/)
[![Protocol - WebSocket](https://img.shields.io/badge/Protocol-WebSocket-8B5CF6?style=for-the-badge&logo=socketdotio&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API)
[![License - MIT](https://img.shields.io/badge/License-MIT-00E676?style=for-the-badge)](https://opensource.org/licenses/MIT)

A **hardware-software co-design** project that transforms a low-cost ESP8266 microcontroller into a real-time wireless human sensing system. The ESP8266 captures Wi-Fi signal strength (RSSI) from a nearby smartphone and streams it over WebSockets to a futuristic Next.js dashboard featuring a **3D RF wave visualizer**, live signal graphs, and human presence detection.

---

## 🎥 System Architecture

```mermaid
graph TD
    subgraph "Physical Space"
        A["📱 Smartphone Hotspot<br/>Airtel_Barathy_5G"] -.->|"2.4 GHz RF Signal"| B["📡 ESP8266 Antenna"]
    end

    subgraph "Embedded Hardware"
        B --> C["Wi-Fi Radio"]
        C --> D["ESP8266 MCU"]
        D --> E["RSSI Measurement"]
        E --> F["JSON Telemetry<br/>{rssi, timestamp, device}"]
    end

    subgraph "Network"
        F -->|"WebSocket Client"| G["ws://laptop:3000/ws"]
    end

    subgraph "Dashboard Server"
        G --> H["Node.js + WebSocket Server"]
        H --> I["Broadcast to Viewers"]
    end

    subgraph "Browser Dashboard"
        I --> J["🟣 3D RF Visualizer<br/>Three.js"]
        I --> K["📈 Live RSSI Graph<br/>Recharts"]
        I --> L["🔮 Signal Card"]
        I --> M["👤 Presence Detector"]
        I --> N["⚙️ System Status"]
    end
```

---

## ✨ Features

### 🔌 Dual-Mode Firmware
| Mode | Mechanism | Rate | Use Case |
|------|-----------|------|----------|
| **Active Polling** | `WiFi.RSSI()` while connected | 10 Hz | Smooth real-time graphs |
| **Passive Scanning** | `WiFi.scanNetworks()` | 0.5 Hz | No credentials needed |

### 🖥️ Cyberpunk Dashboard
- **3D RF Wave Visualizer** — Three.js animated icosahedron with pulsing wave rings and particle fields that react to signal strength in real-time
- **Live RSSI Graph** — Rolling area chart with signal quality zones
- **Signal Strength Card** — Dynamic glow intensity + EMA-filtered readings
- **Presence Detection** — Variance-based human movement classification with sonar animation
- **System Status Bar** — WebSocket connectivity, packet rate, latency monitoring

### 🎨 Visual Theme
- Matte black void background with subtle grid overlay
- Purple neon accent lighting (glassmorphism cards)
- Framer Motion micro-animations
- Responsive layout (mobile → desktop)
- **Simulation mode** — Dashboard auto-generates demo data if no ESP8266 is connected

---

## 🚀 Quick Start

### 1. Clone & Install Dashboard

```bash
cd dashboard
npm install
```

### 2. Run the Dashboard

```bash
npm run dev
```

Open **http://localhost:3000** — the dashboard will enter simulation mode automatically, showing a live demo with generated RSSI data.

### 3. Configure & Flash Firmware (for real hardware)

1. Install the **WebSockets** library by Markus Sattler in Arduino IDE:
   - Go to **Sketch → Include Library → Manage Libraries**
   - Search for `WebSockets` by **Links2004** → Install
2. Open `firmware/rssi_scanner.ino`
3. Update the server IP to your laptop's local IP:
   ```cpp
   #define WS_SERVER_IP   "192.168.1.100"  // ← your laptop's IP
   ```
4. Upload to your ESP8266 (NodeMCU 1.0)

### 4. Connect

Once the ESP8266 boots, it will:
1. Connect to your WiFi network
2. Open a WebSocket to the dashboard server
3. Begin streaming RSSI telemetry at 10 Hz

The dashboard will automatically detect the sensor and switch from simulation to live data.

---

## 📂 Project Structure

```text
esp8266-wireless-sensing/
│
├── firmware/
│   └── rssi_scanner.ino         # ESP8266 WebSocket telemetry firmware
│
├── dashboard/                   # Next.js web application
│   ├── server.js                # Custom server (Next.js + WebSocket)
│   ├── app/
│   │   ├── layout.tsx           # Root layout (Inter font, dark theme)
│   │   ├── globals.css          # Neon glow, glassmorphism, animations
│   │   ├── page.tsx             # Dashboard grid composition
│   │   └── components/
│   │       ├── SignalCard.tsx    # RSSI readout + signal quality
│   │       ├── RSSIGraph.tsx    # Recharts live area chart
│   │       ├── PresenceIndicator.tsx  # Movement detection sonar
│   │       ├── RFVisualizer.tsx # Three.js 3D wave animation
│   │       └── SystemStatus.tsx # Connection & telemetry stats
│   ├── hooks/
│   │   └── useWebSocket.ts     # WebSocket state management hook
│   └── lib/
│       └── signalProcessor.ts  # EMA, classification, presence logic
│
├── tools/
│   ├── serial_plotter.py       # Legacy Python matplotlib dashboard
│   └── requirements.txt
│
├── diagrams/
│   └── architecture.mermaid
│
├── .gitignore
├── LICENSE
└── README.md
```

---

## 🔬 The Physics

| Phenomenon | What You'll See |
|-----------|----------------|
| **Free-Space Path Loss** | RSSI drops logarithmically as phone moves away |
| **Obstacle Attenuation** | Signal plummets when phone goes behind a wall |
| **Body Shielding** | Standing between phone and ESP8266 absorbs 5–8 dBm |
| **Multipath Fading** | Small signal oscillations even with static positions |

---

## 🔮 Future Roadmap

- **Multi-Node Triangulation** — 3 ESP8266s for (x, y) position estimation
- **MQTT Broker** — Scalable IoT messaging
- **Edge AI** — Lightweight ML for occupancy classification
- **WebRTC Dashboard** — Browser-to-browser real-time streaming

---

## 📜 License

MIT License — see [LICENSE](LICENSE).
