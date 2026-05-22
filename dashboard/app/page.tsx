"use client";

import dynamic from "next/dynamic";
import { useWebSocket } from "@/hooks/useWebSocket";
import SignalCard from "./components/SignalCard";
import RSSIGraph from "./components/RSSIGraph";
import PresenceIndicator from "./components/PresenceIndicator";
import SystemStatus from "./components/SystemStatus";
import HardwareInfoPanel from "./components/HardwareInfo";

const RFVisualizer = dynamic(() => import("./components/RFVisualizer"), {
  ssr: false,
  loading: () => (
    <div className="glass-card h-[370px] flex items-center justify-center">
      <span className="text-xs text-slate-600 font-mono">Loading 3D…</span>
    </div>
  ),
});

export default function DashboardPage() {
  const ws = useWebSocket();

  return (
    <main className="min-h-screen p-4 md:p-6 lg:p-8 max-w-7xl mx-auto">
      {/* Header */}
      <header className="mb-6">
        <div className="flex items-center gap-2.5 mb-0.5">
          <div className="w-1.5 h-1.5 rounded-full bg-purple-500 opacity-70 animate-pulse" />
          <h1 className="text-lg md:text-xl font-semibold tracking-tight">
            <span className="accent-text">{ws.hardware?.board || "Wireless"}</span>{" "}
            <span className="text-slate-300">Human Sensing System</span>
          </h1>
        </div>
        <p className="text-[10px] text-slate-600 ml-4 font-mono tracking-wide">
          Hardware–Software Co-Design · Real-Time Wireless Sensing Lab
        </p>
      </header>

      {/* Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {/* Left: Signal + Presence */}
        <div className="flex flex-col gap-3">
          <SignalCard rssi={ws.latestRSSI} smoothedRSSI={ws.smoothedRSSI} />
          <PresenceIndicator history={ws.history} />
        </div>

        {/* Right 2-col: 3D Visualizer */}
        <div className="lg:col-span-2">
          <RFVisualizer rssi={ws.smoothedRSSI} />
        </div>

        {/* Full: RSSI Graph */}
        <div className="lg:col-span-3">
          <RSSIGraph history={ws.history} />
        </div>

        {/* Full: Hardware Info */}
        <div className="lg:col-span-3">
          <HardwareInfoPanel
            hardware={ws.hardware}
            hardwareReport={ws.hardwareReport}
            channel={ws.channel}
            freeHeap={ws.freeHeap}
            sensorUptime={ws.sensorUptime}
            simulating={ws.simulating}
          />
        </div>

        {/* Full: System Status */}
        <div className="lg:col-span-3">
          <SystemStatus
            connected={ws.connected}
            sensorOnline={ws.sensorOnline}
            packetRate={ws.packetRate}
            latency={ws.latency}
            totalPackets={ws.totalPackets}
            simulating={ws.simulating}
            boardName={ws.hardware?.board}
          />
        </div>
      </div>

      <footer className="mt-6 text-center text-[9px] text-slate-700 font-mono">
        Wireless Sensing Co-Design · Next.js · Three.js · WebSocket
      </footer>
    </main>
  );
}
