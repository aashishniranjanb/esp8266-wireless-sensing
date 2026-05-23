# Wireless Human Sensing: Edge-AI Spatial Radar

This repository transforms a standard ESP8266/ESP32 into a **Privacy-First Spatial Awareness System**. By analyzing the microscopic disruptions in standard Wi-Fi radio waves (RSSI/CSI), this system can detect human presence, gross motor movement, and even estimate breathing rates—all without cameras or wearables.

The project includes a **C++ Firmware Node** and a stunning, high-performance **Next.js 3D Digital Twin Dashboard** built with Three.js.

![Digital Twin Dashboard Preview](diagrams/dashboard_preview.webp)


## 🌟 Key Features

*   **Privacy-First Edge AI**: Detects humans through walls entirely via Wi-Fi signal variance. No visual data is ever captured.
*   **Dual-Mode Firmware**: The ESP8266 automatically falls back to AP-scanning mode to collect massive RSSI sample sizes. If an ESP32 is used, it captures high-fidelity Channel State Information (CSI) subcarriers.
*   **Real-Time Mathematical Engine**: A custom TypeScript signal processor computes:
    *   **Presence Confidence**: Distinguishes between ambient noise and human bodies.
    *   **Movement Index**: Maps the intensity of human activity.
    *   **Breathing Estimation**: Detects 8–30 BPM micro-oscillations when a target is completely still.
    *   **Signal Stability**: Tracks high-frequency RF jitter.
*   **Interactive 3D Digital Twin**: A fully interactive Three.js environment that acts as a holographic command center.
    *   **Wireframe Human Detection**: A holographic figure materializes and moves/breathes matching the mathematical engine's output.
    *   **Dynamic Shaders**: The floor grid warps and scatters ambient RF dust around the detected human.
    *   **Interactive Camera**: Click, drag, and zoom to view the spatial radar from any angle.
    *   **Built-in Demo Modes**: Test the dashboard UI even without hardware connected.

---

## 🛠️ Architecture Stack

**Hardware Layer:**
*   ESP8266 (NodeMCU v3 / Wemos D1 Mini)
*   PlatformIO / Arduino Core
*   WebSockets (ESPAsyncWebServer)

**Software & Visualization Layer:**
*   **Framework**: Next.js 14 (React)
*   **3D Engine**: Three.js (`@react-three/fiber` compatible logic)
*   **Styling**: Tailwind CSS & Framer Motion
*   **Signal Math**: Custom Exponential Moving Average (EMA) and frequency-domain analysis.

---

## 📐 System Architecture Diagram

The system architecture diagram below illustrates the real-time data ingestion flow. The physical smart node captures RF disruptions, processes the signals using custom edge-filtering algorithms, frames the serial/WebSocket telemetry, and streams it to the Next.js 3D Digital Twin Dashboard:

![System Architecture](diagrams/system_architecture.png)

---

## 🚀 Getting Started

### 1. Flash the Firmware
The firmware is located in the `firmware/rssi_scanner/` directory.

1. Install [Arduino IDE](https://www.arduino.cc/en/software) or [PlatformIO](https://platformio.org/).
2. Install the ESP8266 board manager and the following libraries:
   * `ESPAsyncTCP`
   * `ESPAsyncWebServer`
   * `ArduinoJson`
3. Open `rssi_scanner.ino`.
4. Connect your ESP8266 via USB (ensure the CH340 driver is installed if using NodeMCU v3).
5. Compile and upload. The ESP will spin up its own Wi-Fi network or connect to your local network based on your configuration.

### 2. Run the Digital Twin Dashboard
The dashboard is a modern Next.js application located in the `dashboard/` directory.

1. Open your terminal and navigate to the dashboard directory:
   ```bash
   cd dashboard
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```
4. Open your browser and navigate to **[http://localhost:3000](http://localhost:3000)**.

---

## 🎮 Interacting with the Dashboard

*   **Digital Twin Control**: Click and drag inside the 3D room to rotate the camera. Right-click to pan. Scroll to zoom.
*   **Fullscreen Mode**: Click the expand icon in the bottom right of the 3D visualizer to enter fullscreen command-center mode.
*   **Demo Modes**: At the top of the dashboard, you will find buttons for **Demo: 1 Person** and **Demo: 2 People**. Clicking these will inject simulated math into the engine, allowing you to see the visualizer react to moving and breathing targets.

## 🖼️ Dashboard & Live Interface Showcase

Here is a visual tour of the interactive cyber-physical command center dashboard and hardware node details:

| 1. High-Performance 3D Digital Twin | 2. Simulated Target Mapping |
|:---:|:---:|
| ![Refined 3D Aesthetic](diagrams/dashboard_refined_aesthetic.png) | ![Multi-Person Simulation](diagrams/dashboard_demo_mode.png) |
| *Stunning cyber-physical HUD with interactive Three.js camera.* | *Demo mode showing multi-person tracking and confidence mapping.* |

| 3. Hardware Connectivity Node | 4. Real-time Telemetry Verification |
|:---:|:---:|
| ![Hardware Node Integration](diagrams/dashboard_hardware_interface.png) | ![Signal Stability Engine](diagrams/dashboard_verified.png) |
| *Hardware connection status pane displaying real-time node polling.* | *Real-time telemetry and custom mathematical engine outputs.* |

## 🤝 Contributing
Contributions are welcome. If you are adding multi-node triangulation or integrating ESP32 S3 raw CSI data, please ensure that your PR includes both the firmware expansion and the required TS data structures for the `signalProcessor`.

## 📄 License
This project is open-source and available under the MIT License.
