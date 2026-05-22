#!/usr/bin/env python3
"""
ESP8266 Real-Time Wireless Sensing Dashboard
--------------------------------------------
A high-performance Python application designed to capture real-time Wi-Fi RSSI 
telemetry from an ESP8266 microcontroller, visualize signal changes on a sleek 
dark-mode graph, and log experimental data to a CSV file.

Dependencies:
    - pyserial
    - matplotlib
    - numpy
"""

import os
import sys
import time
import csv
import threading
from collections import deque
import serial
import serial.tools.list_ports
import numpy as np
import matplotlib.pyplot as plt
from matplotlib.animation import FuncAnimation

# ============================================================================
# SYSTEM CONFIGURATION
# ============================================================================
BAUD_RATE = 115200
WINDOW_SIZE = 100          # Number of telemetry points to display on the screen
LOG_FILE = os.path.join(os.path.dirname(__file__), "rssi_log.csv")

# Color palette (Material Dark Design)
BG_COLOR = "#0F172A"       # Tailwind slate-900
PANEL_COLOR = "#1E293B"    # Tailwind slate-800
GRID_COLOR = "#334155"     # Tailwind slate-700
LINE_COLOR = "#10B981"     # Emerald-500 (Base signal line)
GLOW_COLOR = "#34D399"     # Emerald-400 (Signal line highlight)

# ============================================================================
# SERIAL PORT AUTO-DISCOVERY & CONNECTION
# ============================================================================
def select_serial_port():
    """
    Scans the system for serial ports and returns the most probable ESP8266 port.
    If multiple are found or discovery is ambiguous, prompts the user.
    """
    print("\n[System] Scanning for available serial devices...")
    ports = serial.tools.list_ports.comports()
    
    if not ports:
        print("\n[Warning] No active COM/Serial ports detected!")
        print("Please check your USB connection. You can enter a port manually.")
        manual_port = input("Enter port (e.g., COM3, /dev/ttyUSB0) or press Enter to retry: ").strip()
        if not manual_port:
            return select_serial_port()
        return manual_port

    # Filter ports for common USB-UART bridges (CP210x, CH340, FTDI)
    bridge_keywords = ["ch340", "cp210", "usb", "serial", "uart", "ftdi"]
    recommended_ports = []
    
    for port in ports:
        desc = port.description.lower()
        hwid = port.hwid.lower()
        is_match = any(keyword in desc or keyword in hwid for keyword in bridge_keywords)
        if is_match:
            recommended_ports.append(port)

    # Resolve selection
    if len(recommended_ports) == 1:
        selected = recommended_ports[0].device
        print(f"[Auto-Detect] Found ESP8266 interface on: {selected} ({recommended_ports[0].description})")
        return selected
    elif len(ports) == 1:
        selected = ports[0].device
        print(f"[Auto-Detect] Found generic device on: {selected} ({ports[0].description})")
        return selected
    
    # Prompt if multiple interfaces found
    print("\nActive Ports Available:")
    all_ports = list(ports)
    for idx, p in enumerate(all_ports):
        rec_tag = " (Recommended)" if p in recommended_ports else ""
        print(f"  [{idx + 1}] {p.device} - {p.description}{rec_tag}")
        
    while True:
        try:
            choice = input(f"\nSelect port [1-{len(all_ports)}] (or enter custom): ").strip()
            if not choice:
                continue
            if choice.isdigit():
                idx = int(choice) - 1
                if 0 <= idx < len(all_ports):
                    return all_ports[idx].device
            else:
                return choice
        except ValueError:
            print("Invalid input. Please choose a listed index number.")

# ============================================================================
# DATA INGESTION CLIENT
# ============================================================================
class TelemetryClient:
    def __init__(self, port, baud_rate):
        self.port = port
        self.baud_rate = baud_rate
        self.serial_conn = None
        self.is_running = False
        self.data_queue = deque(maxlen=WINDOW_SIZE * 2)
        
        # Signal Metrics
        self.current_rssi = -100
        self.last_update_time = time.time()
        self.sample_count = 0
        
        # Setup Logger CSV
        with open(LOG_FILE, mode="a", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            # Write header if file is empty
            if os.path.getsize(LOG_FILE) == 0:
                writer.writerow(["Timestamp", "RSSI_dBm", "Classification"])

    def start(self):
        try:
            self.serial_conn = serial.Serial(self.port, self.baud_rate, timeout=1.0)
            self.serial_conn.reset_input_buffer()
            self.is_running = True
            # Spawn receiver thread
            self.thread = threading.Thread(target=self._recv_loop, daemon=True)
            self.thread.start()
            print(f"[Telemetry] Successfully connected to {self.port} at {self.baud_rate} baud.")
            print(f"[Telemetry] Logging data to {LOG_FILE}\n")
        except Exception as e:
            print(f"\n[Error] Failed to open port {self.port}: {e}")
            sys.exit(1)

    def _recv_loop(self):
        while self.is_running:
            try:
                if self.serial_conn.in_waiting > 0:
                    line = self.serial_conn.readline().decode('utf-8', errors='ignore').strip()
                    if line.startswith("RSSI:"):
                        val_str = line.split(":")[1]
                        rssi_val = int(val_str)
                        
                        # Guard against anomalous glitches
                        if -120 <= rssi_val <= 0:
                            classification = self.classify_signal(rssi_val)
                            timestamp = time.strftime("%Y-%m-%d %H:%M:%S")
                            
                            # Append to queue
                            self.data_queue.append((time.time(), rssi_val))
                            self.current_rssi = rssi_val
                            self.last_update_time = time.time()
                            self.sample_count += 1
                            
                            # Log to CSV
                            with open(LOG_FILE, mode="a", newline="", encoding="utf-8") as f:
                                writer = csv.writer(f)
                                writer.writerow([timestamp, rssi_val, classification])
                else:
                    time.sleep(0.01)
            except Exception as e:
                print(f"\n[Error] Serial connection lost: {e}")
                self.is_running = False
                break

    @staticmethod
    def classify_signal(rssi):
        if rssi >= -50:
            return "🟢 Excellent"
        elif -65 <= rssi < -50:
            return "🟡 Good"
        elif -80 <= rssi < -65:
            return "🟠 Fair"
        else:
            return "🔴 Poor / Out of Range"

    def stop(self):
        self.is_running = False
        if self.serial_conn and self.serial_conn.is_open:
            self.serial_conn.close()
        print("\n[Telemetry] Connection terminated cleanly.")

# ============================================================================
# LIVE VISUALIZATION ENGINE
# ============================================================================
class Visualizer:
    def __init__(self, client):
        self.client = client
        self.x_data = deque([0.0] * WINDOW_SIZE, maxlen=WINDOW_SIZE)
        self.y_data = deque([-100.0] * WINDOW_SIZE, maxlen=WINDOW_SIZE)
        
        # Configure style
        plt.style.use('dark_background')
        self.fig, self.ax = plt.subplots(figsize=(10, 6), facecolor=BG_COLOR)
        self.fig.canvas.manager.set_window_title("ESP8266 Live RSSI Dashboard")
        
        # Setup axis properties
        self.ax.set_facecolor(PANEL_COLOR)
        self.ax.set_xlim(0, WINDOW_SIZE - 1)
        self.ax.set_ylim(-105, -25)
        self.ax.set_ylabel("Signal Strength (RSSI in dBm)", fontsize=11, color="#94A3B8", fontweight='bold')
        self.ax.set_xlabel("Time (Samples, rolling window)", fontsize=11, color="#94A3B8", fontweight='bold')
        self.ax.grid(True, color=GRID_COLOR, linestyle='--', linewidth=0.5)

        # Plot components
        self.line, = self.ax.plot(self.y_data, color=LINE_COLOR, linewidth=2.5, 
                                  solid_capstyle='round', label="RSSI Strength")
        
        # Zone thresholds (horizontal segments)
        self.ax.axhline(-50, color="#10B981", linestyle=":", alpha=0.6, linewidth=1.2) # Excellent
        self.ax.axhline(-65, color="#F59E0B", linestyle=":", alpha=0.6, linewidth=1.2) # Good
        self.ax.axhline(-80, color="#EF4444", linestyle=":", alpha=0.6, linewidth=1.2) # Fair

        # Status text box annotations
        self.text_metric = self.ax.text(0.02, 0.93, "", transform=self.ax.transAxes, 
                                        fontsize=14, fontweight='bold', color="#F8FAFC",
                                        bbox=dict(facecolor=BG_COLOR, alpha=0.8, edgecolor=GRID_COLOR, boxstyle="round,pad=0.5"))
        
        self.text_info = self.ax.text(0.98, 0.93, "", transform=self.ax.transAxes, 
                                      fontsize=10, color="#64748B", ha="right",
                                      bbox=dict(facecolor=BG_COLOR, alpha=0.8, edgecolor=GRID_COLOR, boxstyle="round,pad=0.4"))
        
        # Fill regions representing signal qualities
        # 1. Excellent region (-25 to -50)
        self.ax.fill_between([0, WINDOW_SIZE], -50, -25, color="#10B981", alpha=0.03)
        # 2. Good region (-50 to -65)
        self.ax.fill_between([0, WINDOW_SIZE], -65, -50, color="#F59E0B", alpha=0.02)
        # 3. Poor region (-80 to -105)
        self.ax.fill_between([0, WINDOW_SIZE], -105, -80, color="#EF4444", alpha=0.03)

        self.start_time = time.time()

    def update(self, frame):
        # Update local plot buffers with current telemetry
        current_rssi = self.client.current_rssi
        
        # Check connection status
        if not self.client.is_running:
            self.text_metric.set_text("⚠️ CONNECTION LOST")
            self.text_metric.set_color("#EF4444")
            return self.line, self.text_metric

        self.y_data.append(current_rssi)
        self.line.set_ydata(self.y_data)

        # Signal Classification
        class_str = self.client.classify_signal(current_rssi)
        
        # Color mapping for lines based on signal quality
        if current_rssi >= -50:
            self.line.set_color("#10B981") # Emerald Green
        elif -65 <= current_rssi < -50:
            self.line.set_color("#F59E0B") # Amber
        elif -80 <= current_rssi < -65:
            self.line.set_color("#F97316") # Orange
        else:
            self.line.set_color("#EF4444") # Red

        # Update metric text overlay
        self.text_metric.set_text(f"Signal: {current_rssi} dBm\nStatus: {class_str}")
        
        # Update details text overlay (sample frequency, logger count)
        elapsed = time.time() - self.start_time
        fps = self.client.sample_count / elapsed if elapsed > 0 else 0
        self.text_info.set_text(
            f"Port: {self.client.port}\n"
            f"Total Logs: {self.client.sample_count}\n"
            f"Telemetry Freq: {fps:.1f} Hz"
        )

        return self.line, self.text_metric, self.text_info

    def run(self):
        # Establish animation loop (runs update function every 50ms)
        self.ani = FuncAnimation(self.fig, self.update, interval=50, blit=True)
        plt.tight_layout()
        plt.show()

# ============================================================================
# MAIN ORCHESTRATOR
# ============================================================================
def main():
    print("==========================================================")
    print("      ESP8266 WIRELESS RSSI LIVE DASHBOARD ENGINE")
    print("==========================================================")
    
    # 1. Ask for serial port
    target_port = select_serial_port()
    
    # 2. Spin up client thread
    client = TelemetryClient(target_port, BAUD_RATE)
    client.start()
    
    # 3. Run UI (must be in main thread for matplotlib)
    try:
        viz = Visualizer(client)
        viz.run()
    except KeyboardInterrupt:
        print("\n[System] User interrupted application.")
    finally:
        client.stop()
        print("[System] Dashboard closed.")

if __name__ == "__main__":
    main()
