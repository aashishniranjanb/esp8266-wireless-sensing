"use client";

import { motion, AnimatePresence } from "framer-motion";
import { detectPresence, type PresenceState } from "@/lib/signalProcessor";

interface PresenceIndicatorProps {
  history: number[];
}

const stateConfig: Record<
  PresenceState,
  { label: string; desc: string; color: string; pulse: boolean }
> = {
  idle: {
    label: "Idle",
    desc: "No significant movement",
    color: "#475569",
    pulse: false,
  },
  nearby: {
    label: "Nearby",
    desc: "Device in proximity",
    color: "#7c3aed",
    pulse: true,
  },
  active: {
    label: "Active",
    desc: "Movement altering RF field",
    color: "#a855f7",
    pulse: true,
  },
};

export default function PresenceIndicator({ history }: PresenceIndicatorProps) {
  const presence = detectPresence(history);
  const cfg = stateConfig[presence];

  return (
    <div className="glass-card flex flex-col items-center justify-center min-h-[180px]">
      <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-500 mb-5 self-start">
        Presence
      </h3>

      {/* Indicator dot */}
      <div className="relative w-16 h-16 flex items-center justify-center mb-4">
        {cfg.pulse && (
          <motion.div
            className="absolute rounded-full border"
            style={{ borderColor: `${cfg.color}30` }}
            animate={{
              width: [24, 64],
              height: [24, 64],
              opacity: [0.4, 0],
            }}
            transition={{ duration: 2.5, repeat: Infinity, ease: "easeOut" }}
          />
        )}
        <div
          className="w-5 h-5 rounded-full transition-colors duration-500"
          style={{
            backgroundColor: cfg.color,
            boxShadow: cfg.pulse ? `0 0 12px ${cfg.color}40` : "none",
          }}
        />
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={presence}
          className="text-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <p className="text-xs font-medium mb-0.5" style={{ color: cfg.color }}>
            {cfg.label}
          </p>
          <p className="text-[10px] text-slate-600">{cfg.desc}</p>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
