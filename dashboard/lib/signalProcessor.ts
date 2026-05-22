/**
 * Signal Processing Pipeline
 *
 * Provides RSSI smoothing, classification, and human presence
 * detection via statistical variance analysis.
 */

// ── Types ───────────────────────────────────────────────────────────
export interface SignalClassification {
  label: string;
  color: string;
  glowIntensity: number; // 0.0 – 1.0
  emoji: string;
}

export type PresenceState = "idle" | "nearby" | "active";

// ── Exponential Moving Average ──────────────────────────────────────
export function ema(current: number, previous: number, alpha = 0.3): number {
  return alpha * current + (1 - alpha) * previous;
}

// ── Signal Classification ───────────────────────────────────────────
export function classifySignal(rssi: number): SignalClassification {
  if (rssi >= -50) {
    return {
      label: "Excellent",
      color: "#10B981",
      glowIntensity: 1.0,
      emoji: "🟢",
    };
  }
  if (rssi >= -65) {
    return {
      label: "Good",
      color: "#A855F7",
      glowIntensity: 0.75,
      emoji: "🟡",
    };
  }
  if (rssi >= -80) {
    return {
      label: "Fair",
      color: "#F59E0B",
      glowIntensity: 0.45,
      emoji: "🟠",
    };
  }
  return {
    label: "Poor",
    color: "#EF4444",
    glowIntensity: 0.2,
    emoji: "🔴",
  };
}

// ── Presence Detection via Variance ─────────────────────────────────
export function detectPresence(history: number[]): PresenceState {
  if (history.length < 5) return "idle";

  const recent = history.slice(-15);
  const mean = recent.reduce((a, b) => a + b, 0) / recent.length;
  const variance =
    recent.reduce((sum, v) => sum + (v - mean) ** 2, 0) / recent.length;

  if (variance > 25) return "active";
  if (variance > 6) return "nearby";
  return "idle";
}

// ── Normalize RSSI to 0–1 range ─────────────────────────────────────
export function normalizeRSSI(rssi: number): number {
  // Clamp between -100 and -30
  const clamped = Math.max(-100, Math.min(-30, rssi));
  return (clamped + 100) / 70; // maps -100→0, -30→1
}
