"use client";

import { motion } from "framer-motion";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";

interface RSSIGraphProps {
  history: number[];
}

export default function RSSIGraph({ history }: RSSIGraphProps) {
  const data = history.map((rssi, i) => ({ idx: i, rssi }));

  const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload?.[0]) {
      return (
        <div className="glass-card !p-2 !rounded-lg text-xs font-mono">
          <span className="text-purple-400">{payload[0].value} dBm</span>
        </div>
      );
    }
    return null;
  };

  return (
    <motion.div
      className="glass-card"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.2 }}
    >
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-400">
          Real-Time Signal Trace
        </h3>
        <span className="text-xs font-mono text-slate-500">
          {history.length} samples
        </span>
      </div>

      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 5, right: 5, bottom: 0, left: -20 }}>
            <defs>
              <linearGradient id="rssiGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#7c3aed" stopOpacity={0.2} />
                <stop offset="50%" stopColor="#7c3aed" stopOpacity={0.06} />
                <stop offset="100%" stopColor="#7c3aed" stopOpacity={0} />
              </linearGradient>
            </defs>

            <XAxis
              dataKey="idx"
              hide
              domain={[0, 99]}
            />
            <YAxis
              domain={[-100, -25]}
              tick={{ fill: "#475569", fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v: number) => `${v}`}
            />

            <Tooltip content={<CustomTooltip />} />

            {/* Signal quality zones */}
            <ReferenceLine
              y={-50}
              stroke="#10B981"
              strokeDasharray="4 4"
              strokeOpacity={0.3}
              label={{ value: "Excellent", position: "right", fill: "#10B981", fontSize: 9 }}
            />
            <ReferenceLine
              y={-65}
              stroke="#F59E0B"
              strokeDasharray="4 4"
              strokeOpacity={0.3}
            />
            <ReferenceLine
              y={-80}
              stroke="#EF4444"
              strokeDasharray="4 4"
              strokeOpacity={0.3}
              label={{ value: "Poor", position: "right", fill: "#EF4444", fontSize: 9 }}
            />

            <Area
              type="monotone"
              dataKey="rssi"
              stroke="#A855F7"
              strokeWidth={2}
              fill="url(#rssiGradient)"
              dot={false}
              activeDot={{
                r: 4,
                fill: "#C084FC",
                stroke: "#A855F7",
                strokeWidth: 2,
              }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </motion.div>
  );
}
