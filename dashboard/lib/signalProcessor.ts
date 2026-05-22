/**
 * Advanced Signal Processing Pipeline
 *
 * Extracts maximum intelligence from raw RSSI data streams.
 * Computes: presence, movement index, breathing rate estimation,
 * signal stability, and environment mapping metrics.
 *
 * These derived parameters drive the 3D spatial radar visualization.
 */

// ── Types ───────────────────────────────────────────────────────────
export interface SignalClassification {
  label: string;
  color: string;
  glowIntensity: number;
  emoji: string;
}

export type PresenceState = "absent" | "still" | "moving";

export interface SpatialMetrics {
  presence: PresenceState;
  presenceConfidence: number;    // 0.0 – 1.0
  movementIndex: number;         // 0.0 – 1.0 (smoothed variance)
  breathingRate: number;         // estimated breaths/min (0 if undetectable)
  breathingAmplitude: number;    // 0.0 – 1.0
  signalStability: number;       // 0.0 – 1.0 (1 = perfectly stable)
  proximityEstimate: number;     // 0.0 – 1.0 (1 = very close)
  environmentNoise: number;      // 0.0 – 1.0
  rssiTrend: number;             // -1 to +1 (signal getting stronger/weaker)
  peakActivity: number;          // 0.0 – 1.0 (max activity in recent window)
}

// ── Exponential Moving Average ──────────────────────────────────────
export function ema(current: number, previous: number, alpha = 0.3): number {
  return alpha * current + (1 - alpha) * previous;
}

// ── Signal Classification ───────────────────────────────────────────
export function classifySignal(rssi: number): SignalClassification {
  if (rssi >= -50) {
    return { label: "Excellent", color: "#10B981", glowIntensity: 1.0, emoji: "🟢" };
  }
  if (rssi >= -65) {
    return { label: "Good", color: "#A855F7", glowIntensity: 0.75, emoji: "🟡" };
  }
  if (rssi >= -80) {
    return { label: "Fair", color: "#F59E0B", glowIntensity: 0.45, emoji: "🟠" };
  }
  return { label: "Poor", color: "#EF4444", glowIntensity: 0.2, emoji: "🔴" };
}

// ── Normalize RSSI to 0–1 range ─────────────────────────────────────
export function normalizeRSSI(rssi: number): number {
  const clamped = Math.max(-100, Math.min(-30, rssi));
  return (clamped + 100) / 70;
}

// ── Variance over a window ──────────────────────────────────────────
function computeVariance(data: number[]): number {
  if (data.length < 2) return 0;
  const mean = data.reduce((a, b) => a + b, 0) / data.length;
  return data.reduce((sum, v) => sum + (v - mean) ** 2, 0) / data.length;
}

// ── Detect dominant low-frequency oscillation (breathing proxy) ─────
function estimateBreathing(history: number[]): { rate: number; amplitude: number } {
  if (history.length < 30) return { rate: 0, amplitude: 0 };

  const recent = history.slice(-60);
  const mean = recent.reduce((a, b) => a + b, 0) / recent.length;
  const centered = recent.map(v => v - mean);

  // Simple zero-crossing counter for dominant frequency
  let crossings = 0;
  for (let i = 1; i < centered.length; i++) {
    if ((centered[i - 1] < 0 && centered[i] >= 0) ||
        (centered[i - 1] >= 0 && centered[i] < 0)) {
      crossings++;
    }
  }

  // At 10 Hz sampling, 60 samples = 6 seconds
  // crossings / 2 = full cycles in 6 seconds
  // multiply by 10 to get cycles/minute
  const cyclesPerMinute = (crossings / 2) * 10;

  // Breathing range: 10–25 breaths/min
  const amplitude = Math.min(1, Math.max(0,
    Math.sqrt(computeVariance(centered)) / 5
  ));

  if (cyclesPerMinute >= 8 && cyclesPerMinute <= 30 && amplitude > 0.1) {
    return { rate: Math.round(cyclesPerMinute), amplitude };
  }
  return { rate: 0, amplitude: 0 };
}

// ── Linear Regression Slope (trend) ─────────────────────────────────
function computeTrend(data: number[]): number {
  if (data.length < 5) return 0;
  const recent = data.slice(-20);
  const n = recent.length;
  const xMean = (n - 1) / 2;
  const yMean = recent.reduce((a, b) => a + b, 0) / n;

  let num = 0, den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - xMean) * (recent[i] - yMean);
    den += (i - xMean) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  return Math.max(-1, Math.min(1, slope / 3));
}

// ── Presence Detection via Variance ─────────────────────────────────
export function detectPresence(history: number[]): PresenceState {
  if (history.length < 5) return "absent";
  const recent = history.slice(-15);
  const variance = computeVariance(recent);
  if (variance > 25) return "moving";
  if (variance > 6) return "still";
  return "absent";
}

// ── Full Spatial Metrics Computation ────────────────────────────────
export function computeSpatialMetrics(history: number[]): SpatialMetrics {
  const defaults: SpatialMetrics = {
    presence: "absent",
    presenceConfidence: 0,
    movementIndex: 0,
    breathingRate: 0,
    breathingAmplitude: 0,
    signalStability: 1,
    proximityEstimate: 0,
    environmentNoise: 0,
    rssiTrend: 0,
    peakActivity: 0,
  };

  if (history.length < 5) return defaults;

  const recent15 = history.slice(-15);
  const recent30 = history.slice(-30);
  const recent60 = history.slice(-60);

  // Variance (movement proxy)
  const variance15 = computeVariance(recent15);
  const variance30 = computeVariance(recent30);

  // Presence
  const presence = detectPresence(history);
  const presenceConfidence = presence === "absent"
    ? Math.max(0, 0.3 - variance15 * 0.05)
    : Math.min(1, 0.3 + variance15 * 0.04);

  // Movement index: exponential mapping of variance
  const movementIndex = Math.min(1, Math.sqrt(variance15) / 8);

  // Breathing
  const breathing = estimateBreathing(history);

  // Signal stability (inverse of short-window variance)
  const signalStability = Math.max(0, Math.min(1, 1 - variance15 / 50));

  // Proximity (based on average RSSI level)
  const avgRSSI = recent15.reduce((a, b) => a + b, 0) / recent15.length;
  const proximityEstimate = normalizeRSSI(avgRSSI);

  // Environment noise (high-frequency jitter)
  let jitterSum = 0;
  for (let i = 1; i < recent15.length; i++) {
    jitterSum += Math.abs(recent15[i] - recent15[i - 1]);
  }
  const environmentNoise = Math.min(1, jitterSum / (recent15.length * 8));

  // Trend
  const rssiTrend = computeTrend(history);

  // Peak activity in the last 60 samples
  const peakActivity = Math.min(1, Math.sqrt(computeVariance(recent60)) / 10);

  return {
    presence,
    presenceConfidence: Math.max(0, Math.min(1, presenceConfidence)),
    movementIndex,
    breathingRate: breathing.rate,
    breathingAmplitude: breathing.amplitude,
    signalStability,
    proximityEstimate,
    environmentNoise,
    rssiTrend,
    peakActivity,
  };
}
