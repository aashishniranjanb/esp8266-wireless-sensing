"use client";

import { motion } from "framer-motion";
import { classifySignal, normalizeRSSI } from "@/lib/signalProcessor";

interface SignalCardProps {
  rssi: number;
  smoothedRSSI: number;
}

export default function SignalCard({ rssi, smoothedRSSI }: SignalCardProps) {
  const classification = classifySignal(smoothedRSSI);
  const intensity = normalizeRSSI(smoothedRSSI);

  return (
    <motion.div
      className="glass-card"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
    >
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-500">
          Signal Strength
        </h3>
        <span
          className="text-[10px] font-mono px-2 py-0.5 rounded-full border"
          style={{
            color: classification.color,
            borderColor: `${classification.color}30`,
            backgroundColor: `${classification.color}08`,
          }}
        >
          {classification.label}
        </span>
      </div>

      {/* RSSI readout */}
      <div className="flex items-baseline gap-1.5 mb-3">
        <span
          className="text-4xl font-bold font-mono tabular-nums"
          style={{ color: classification.color }}
        >
          {smoothedRSSI}
        </span>
        <span className="text-xs text-slate-600 font-mono">dBm</span>
      </div>

      {/* Bar */}
      <div className="w-full h-1.5 bg-white/[0.04] rounded-full overflow-hidden">
        <motion.div
          className="h-full rounded-full"
          style={{ background: classification.color }}
          animate={{ width: `${intensity * 100}%` }}
          transition={{ type: "spring", stiffness: 120, damping: 20 }}
        />
      </div>

      <div className="mt-2.5 flex justify-between text-[10px] text-slate-600 font-mono">
        <span>Raw: {rssi}</span>
        <span>EMA: {smoothedRSSI}</span>
      </div>
    </motion.div>
  );
}
