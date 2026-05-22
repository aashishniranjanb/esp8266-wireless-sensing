"use client";

import { useMemo } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  ResponsiveContainer,
  Tooltip,
} from "recharts";

interface CSIHeatmapProps {
  csiData: number[];
  hardwareName?: string;
}

export default function CSIHeatmap({ csiData, hardwareName }: CSIHeatmapProps) {
  // Format the 64 subcarriers into chart data points
  const chartData = useMemo(() => {
    if (!csiData || csiData.length === 0) return [];
    return csiData.map((amplitude, index) => ({
      subcarrier: index,
      amplitude: amplitude,
    }));
  }, [csiData]);

  const isESP32 = hardwareName?.includes("ESP32") || hardwareName?.includes("Simulated");

  if (!isESP32) {
    return (
      <div className="glass-card flex flex-col justify-center items-center h-48 opacity-60">
        <h3 className="text-xs font-semibold text-slate-400 mb-2 font-mono uppercase tracking-widest">
          Channel State Info (CSI)
        </h3>
        <p className="text-[10px] text-slate-500 font-mono text-center">
          Hardware Limitation:<br />ESP8266 does not support CSI.<br />Upgrade to ESP32 for radar features.
        </p>
      </div>
    );
  }

  return (
    <div className="glass-card flex flex-col h-48">
      <div className="flex justify-between items-end mb-2">
        <h3 className="text-xs font-semibold text-slate-300 font-mono uppercase tracking-widest">
          Subcarrier Amplitude (CSI)
        </h3>
        <span className="text-[10px] text-purple-400 font-mono">
          64 Bands
        </span>
      </div>

      <div className="flex-grow w-full relative">
        {chartData.length > 0 ? (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id="colorCsi" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis 
                dataKey="subcarrier" 
                hide 
              />
              <YAxis 
                domain={[0, 100]} 
                hide 
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "rgba(10, 10, 20, 0.9)",
                  border: "1px solid rgba(139, 92, 246, 0.2)",
                  borderRadius: "8px",
                  fontSize: "10px",
                  fontFamily: "monospace"
                }}
                itemStyle={{ color: "#a78bfa" }}
                labelStyle={{ color: "#94a3b8" }}
                formatter={(val: number) => [val, "Amplitude"]}
                labelFormatter={(label) => `Subcarrier ${label}`}
              />
              <Area
                type="monotone"
                dataKey="amplitude"
                stroke="#8b5cf6"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#colorCsi)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-[10px] text-slate-500 font-mono animate-pulse">
              Awaiting CSI packets...
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
