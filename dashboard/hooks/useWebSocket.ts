"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { ema, computeSpatialMetrics, type SpatialMetrics } from "@/lib/signalProcessor";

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
  csiVariance: number;
  smoothedCSIVariance: number;
  csiVarianceHistory: number[];
  latestCSI: number[];
  metrics: SpatialMetrics;
  demoMode: 0 | 1 | 2;
  startDemo: (mode: 1 | 2) => void;
  stopDemo: () => void;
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
    csiVariance: 0,
    smoothedCSIVariance: 0,
    csiVarianceHistory: [],
    latestCSI: [],
    metrics: computeSpatialMetrics([]),
    demoMode: 0,
    startDemo: () => {},
    stopDemo: () => {},
  });

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<NodeJS.Timeout | null>(null);
  const packetTimestamps = useRef<number[]>([]);
  const smoothedRef = useRef(-100);
  const smoothedCSIRef = useRef(0);
  const simIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const connectionAttempts = useRef(0);

  const stopSimulation = useCallback(() => {
    if (simIntervalRef.current) {
      clearInterval(simIntervalRef.current);
      simIntervalRef.current = null;
    }
    setState((prev) => ({ ...prev, demoMode: 0, simulating: false }));
  }, []);

  const startSimulation = useCallback((mode: 1 | 2 = 1) => {
    stopSimulation();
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
      
      const simVariance = Math.max(0, 150 + Math.sin(phase * 2) * 100 + noise * 10);
      smoothedCSIRef.current = ema(simVariance, smoothedCSIRef.current, 0.3);

      const simCSI = Array.from({ length: 64 }, (_, i) => 
        Math.max(0, Math.round(20 + Math.sin(phase + i * 0.2) * 15 + (Math.random() * 5)))
      );

      setState((prev) => {
        const newHistory = [...prev.history, rssi].slice(-HISTORY_SIZE);
        const newMetrics = computeSpatialMetrics(newHistory);
        return {
          ...prev,
          latestRSSI: rssi,
          smoothedRSSI: Math.round(smoothedRef.current),
          history: newHistory,
          timestamps: [...prev.timestamps, Date.now()].slice(-HISTORY_SIZE),
          totalPackets: prev.totalPackets + 1,
          packetRate: 10,
          latency: 0,
          sensorOnline: true,
          simulating: true,
          demoMode: mode,
          hardware: simHardware,
          channel: 6,
          freeHeap: 32000 + Math.floor(Math.random() * 2000),
          sensorUptime: Math.floor((Date.now() - prev.timestamps[0]) / 1000) || 0,
          csiVariance: Math.round(simVariance),
          smoothedCSIVariance: Math.round(smoothedCSIRef.current),
          csiVarianceHistory: [...prev.csiVarianceHistory, Math.round(simVariance)].slice(-HISTORY_SIZE),
          latestCSI: simCSI,
          metrics: newMetrics,
        };
      });
    }, 100);
  }, []);

  useEffect(() => {
    setState((prev) => ({
      ...prev,
      startDemo: startSimulation,
      stopDemo: stopSimulation,
    }));
  }, [startSimulation, stopSimulation]);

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
          
          if (data.csiVariance !== undefined) {
            smoothedCSIRef.current = ema(data.csiVariance, smoothedCSIRef.current, 0.3);
          }

          setState((prev) => {
            const newHistory = [...prev.history, data.rssi].slice(-HISTORY_SIZE);
            const newMetrics = computeSpatialMetrics(newHistory);
            return {
              ...prev,
              latestRSSI: data.rssi,
              smoothedRSSI: Math.round(smoothedRef.current),
              history: newHistory,
              timestamps: [...prev.timestamps, now].slice(-HISTORY_SIZE),
              packetRate: Math.round(rate),
              latency: Math.max(0, latency),
              totalPackets: data.packetCount || prev.totalPackets + 1,
              sensorOnline: true,
              simulating: false,
              channel: data.channel || prev.channel,
              freeHeap: data.freeHeap || prev.freeHeap,
              sensorUptime: data.uptime || prev.sensorUptime,
              csiVariance: data.csiVariance || prev.csiVariance,
              smoothedCSIVariance: Math.round(smoothedCSIRef.current),
              csiVarianceHistory: data.csiVariance !== undefined 
                ? [...prev.csiVarianceHistory, data.csiVariance].slice(-HISTORY_SIZE) 
                : prev.csiVarianceHistory,
              latestCSI: data.csi || prev.latestCSI,
              metrics: newMetrics,
            };
          });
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
