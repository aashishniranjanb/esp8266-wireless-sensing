"use client";

import { motion } from "framer-motion";

interface SystemStatusProps {
  connected: boolean;
  sensorOnline: boolean;
  packetRate: number;
  latency: number;
  totalPackets: number;
  simulating: boolean;
  boardName?: string;
}

function StatusDot({ active, color }: { active: boolean; color: string }) {
  return (
    <span className="relative flex h-2.5 w-2.5">
      {active && (
        <span
          className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-50"
          style={{ backgroundColor: color }}
        />
      )}
      <span
        className="relative inline-flex h-2.5 w-2.5 rounded-full"
        style={{ backgroundColor: active ? color : "#334155" }}
      />
    </span>
  );
}

export default function SystemStatus({
  connected,
  sensorOnline,
  packetRate,
  latency,
  totalPackets,
  simulating,
  boardName,
}: SystemStatusProps) {
  const items = [
    {
      label: "WebSocket",
      value: connected ? "Connected" : "Disconnected",
      active: connected,
      color: "#10B981",
    },
    {
      label: boardName || "MCU Status",
      value: sensorOnline
        ? simulating
          ? "Simulated"
          : "Online"
        : "Offline",
      active: sensorOnline,
      color: sensorOnline ? (simulating ? "#F59E0B" : "#A855F7") : "#EF4444",
    },
    {
      label: "Packet Rate",
      value: `${packetRate} Hz`,
      active: packetRate > 0,
      color: "#8B5CF6",
    },
    {
      label: "Latency",
      value: simulating ? "—" : `${latency} ms`,
      active: latency < 100 && !simulating,
      color: latency < 50 ? "#10B981" : latency < 100 ? "#F59E0B" : "#EF4444",
    },
    {
      label: "Total Packets",
      value: totalPackets.toLocaleString(),
      active: totalPackets > 0,
      color: "#8B5CF6",
    },
  ];

  return (
    <motion.div
      className="glass-card"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.4 }}
    >
      <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
        {items.map((item) => (
          <div key={item.label} className="flex items-center gap-2.5">
            <StatusDot active={item.active} color={item.color} />
            <div className="flex items-baseline gap-1.5">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                {item.label}
              </span>
              <span
                className="text-xs font-mono"
                style={{ color: item.active ? item.color : "#64748b" }}
              >
                {item.value}
              </span>
            </div>
          </div>
        ))}

        {simulating && (
          <div className="ml-auto text-[10px] uppercase tracking-wider text-yellow-500/70 font-semibold border border-yellow-500/20 rounded-full px-3 py-0.5">
            Demo Mode
          </div>
        )}
      </div>
    </motion.div>
  );
}
