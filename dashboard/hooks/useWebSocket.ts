"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { ema } from "@/lib/signalProcessor";

export interface HardwareInfo {
  board: string;
  chipId: string;
  cores: number;
  cpuMHz: number;
  flashSize: number;
  sdkVersion: string;
  mac: string;
}

export interface HardwareReport {
  freeHeap: number;
  uptime: number;
  channel: number;
  bssid: string;
  ip: string;
}

export interface WebSocketState {
  connected: boolean;
  sensorOnline: boolean;
  latestRSSI: number;
  smoothedRSSI: number;
  history: number[];
  timestamps: number[];
  packetRate: number;
  latency: number;
  totalPackets: number;
  simulating: boolean;
  hardware: HardwareInfo | null;
  hardwareReport: HardwareReport | null;
  channel: number;
  freeHeap: number;
  sensorUptime: number;
}

const HISTORY_SIZE = 100;
const RECONNECT_DELAY = 3000;

export function useWebSocket(): WebSocketState {
  const [state, setState] = useState<WebSocketState>({
    connected: false,
    sensorOnline: false,
    latestRSSI: -100,
    smoothedRSSI: -100,
    history: [],
    timestamps: [],
    packetRate: 0,
    latency: 0,
    totalPackets: 0,
    simulating: false,
    hardware: null,
    hardwareReport: null,
    channel: 0,
    freeHeap: 0,
    sensorUptime: 0,
  });

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<NodeJS.Timeout | null>(null);
  const packetTimestamps = useRef<number[]>([]);
  const smoothedRef = useRef(-100);
  const simIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const connectionAttempts = useRef(0);

  const startSimulation = useCallback(() => {
    let phase = 0;
    const simHardware: HardwareInfo = {
      board: "ESP8266 (Simulated)",
      chipId: "a1b2c3",
      cores: 1,
      cpuMHz: 80,
      flashSize: 4194304,
      sdkVersion: "3.0.2",
      mac: "AA:BB:CC:DD:EE:FF",
    };

    simIntervalRef.current = setInterval(() => {
      phase += 0.05;
      const baseRSSI = -58 + Math.sin(phase) * 18;
      const noise = (Math.random() - 0.5) * 6;
      const rssi = Math.round(baseRSSI + noise);
      smoothedRef.current = ema(rssi, smoothedRef.current, 0.3);

      setState((prev) => ({
        ...prev,
        latestRSSI: rssi,
        smoothedRSSI: Math.round(smoothedRef.current),
        history: [...prev.history, rssi].slice(-HISTORY_SIZE),
        timestamps: [...prev.timestamps, Date.now()].slice(-HISTORY_SIZE),
        totalPackets: prev.totalPackets + 1,
        packetRate: 10,
        latency: 0,
        sensorOnline: true,
        simulating: true,
        hardware: simHardware,
        channel: 6,
        freeHeap: 32000 + Math.floor(Math.random() * 2000),
        sensorUptime: Math.floor((Date.now() - prev.timestamps[0]) / 1000) || 0,
      }));
    }, 100);
  }, []);

  const stopSimulation = useCallback(() => {
    if (simIntervalRef.current) {
      clearInterval(simIntervalRef.current);
      simIntervalRef.current = null;
    }
  }, []);

  const connect = useCallback(() => {
    if (typeof window === "undefined") return;
    try {
      const protocol = window.location.protocol === "https:" ? "wss" : "ws";
      const ws = new WebSocket(
        `${protocol}://${window.location.host}/ws?type=viewer`
      );
      wsRef.current = ws;

      ws.onopen = () => {
        connectionAttempts.current = 0;
        stopSimulation();
        setState((prev) => ({ ...prev, connected: true, simulating: false }));
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);

          if (data.type === "sensor_offline") {
            setState((prev) => ({ ...prev, sensorOnline: false }));
            return;
          }
          if (data.type === "status") {
            setState((prev) => ({
              ...prev,
              sensorOnline: data.sensorsOnline > 0,
              totalPackets: data.totalPackets || prev.totalPackets,
            }));
            return;
          }
          if (data.type === "handshake" && data.hardware) {
            setState((prev) => ({ ...prev, hardware: data.hardware, sensorOnline: true }));
            return;
          }
          if (data.type === "hardware_report") {
            setState((prev) => ({
              ...prev,
              hardwareReport: {
                freeHeap: data.freeHeap,
                uptime: data.uptime,
                channel: data.channel,
                bssid: data.bssid,
                ip: data.ip,
              },
              freeHeap: data.freeHeap,
              channel: data.channel,
              sensorUptime: data.uptime,
            }));
            return;
          }

          if (typeof data.rssi !== "number") return;

          const now = Date.now();
          packetTimestamps.current.push(now);
          packetTimestamps.current = packetTimestamps.current.filter(
            (t) => now - t < 2000
          );
          const rate = packetTimestamps.current.length / 2;
          const latency = data.serverTimestamp ? now - data.serverTimestamp : 0;
          smoothedRef.current = ema(data.rssi, smoothedRef.current, 0.3);

          setState((prev) => ({
            ...prev,
            latestRSSI: data.rssi,
            smoothedRSSI: Math.round(smoothedRef.current),
            history: [...prev.history, data.rssi].slice(-HISTORY_SIZE),
            timestamps: [...prev.timestamps, now].slice(-HISTORY_SIZE),
            packetRate: Math.round(rate),
            latency: Math.max(0, latency),
            totalPackets: data.packetCount || prev.totalPackets + 1,
            sensorOnline: true,
            simulating: false,
            channel: data.channel || prev.channel,
            freeHeap: data.freeHeap || prev.freeHeap,
            sensorUptime: data.uptime || prev.sensorUptime,
          }));
        } catch { /* ignore */ }
      };

      ws.onclose = () => {
        setState((prev) => ({ ...prev, connected: false }));
        wsRef.current = null;
        connectionAttempts.current++;
        if (connectionAttempts.current >= 3) startSimulation();
        reconnectTimer.current = setTimeout(connect, RECONNECT_DELAY);
      };

      ws.onerror = () => ws.close();
    } catch {
      reconnectTimer.current = setTimeout(connect, RECONNECT_DELAY);
    }
  }, [startSimulation, stopSimulation]);

  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      stopSimulation();
      wsRef.current?.close();
    };
  }, [connect, stopSimulation]);

  return state;
}
