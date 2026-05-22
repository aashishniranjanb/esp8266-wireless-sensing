"use client";

import type { HardwareInfo, HardwareReport } from "@/hooks/useWebSocket";

interface HardwareInfoPanelProps {
  hardware: HardwareInfo | null;
  hardwareReport: HardwareReport | null;
  channel: number;
  freeHeap: number;
  sensorUptime: number;
  simulating: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

function formatUptime(seconds: number): string {
  if (seconds === 0) return "—";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export default function HardwareInfoPanel({
  hardware,
  hardwareReport,
  channel,
  freeHeap,
  sensorUptime,
  simulating,
}: HardwareInfoPanelProps) {
  const staticFields = hardware
    ? [
        { label: "Board", value: hardware.board },
        { label: "Chip ID", value: `0x${hardware.chipId.toUpperCase()}` },
        { label: "CPU Cores", value: String(hardware.cores) },
        { label: "CPU Freq", value: `${hardware.cpuMHz} MHz` },
        { label: "Flash", value: formatBytes(hardware.flashSize) },
        { label: "SDK", value: hardware.sdkVersion },
        { label: "MAC", value: hardware.mac },
      ]
    : [];

  const dynamicFields = [
    { label: "Wi-Fi Channel", value: channel > 0 ? String(channel) : "—" },
    { label: "Free Heap", value: formatBytes(freeHeap) },
    { label: "Uptime", value: formatUptime(sensorUptime) },
    {
      label: "BSSID",
      value: hardwareReport?.bssid || "—",
    },
    {
      label: "Device IP",
      value: hardwareReport?.ip || "—",
    },
  ];

  return (
    <div className="glass-card">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-400">
          Hardware Interface
        </h3>
        {simulating && (
          <span className="text-[10px] uppercase tracking-wider text-amber-500/70 font-medium">
            Simulated
          </span>
        )}
      </div>

      {!hardware ? (
        <p className="text-xs text-slate-600 font-mono">
          Waiting for sensor handshake…
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-0.5">
          {/* Static Hardware Info */}
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-500 mb-1.5 font-semibold">
              Device
            </p>
            {staticFields.map((f) => (
              <div
                key={f.label}
                className="flex justify-between py-1 border-b border-white/[0.03]"
              >
                <span className="text-[11px] text-slate-500">{f.label}</span>
                <span className="text-[11px] font-mono text-slate-300">
                  {f.value}
                </span>
              </div>
            ))}
          </div>

          {/* Dynamic Runtime Info */}
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-500 mb-1.5 font-semibold">
              Runtime
            </p>
            {dynamicFields.map((f) => (
              <div
                key={f.label}
                className="flex justify-between py-1 border-b border-white/[0.03]"
              >
                <span className="text-[11px] text-slate-500">{f.label}</span>
                <span className="text-[11px] font-mono text-slate-300">
                  {f.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
