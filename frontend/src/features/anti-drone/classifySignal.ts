/**
 * RF Signal Classification Engine
 * Classifies signals as DRONE / WIFI / BLUETOOTH / UNKNOWN
 * using frequency band, bandwidth, power variation, and DOA movement.
 */

export type SignalType = "DRONE" | "WIFI" | "BLUETOOTH" | "UNKNOWN";

export interface ClassificationResult {
  signalType: SignalType;
  confidence: number;   // 0-1
  reason: string;
  isThreat: boolean;
}

export interface SignalFeatures {
  freqMhz: number;
  bandwidthMhz: number;
  powerDbm: number;
  doaDeltaDeg: number;   // change in DOA over last N samples (0 = static)
  burstPattern: boolean; // true if signal is intermittent
  hopCount: number;      // frequency hops detected
  durationSec: number;
}

// ── Band definitions ──────────────────────────────────────────────────────────
function getBand(mhz: number): string {
  if (mhz >= 430 && mhz <= 440)   return "433MHz";
  if (mhz >= 900 && mhz <= 930)   return "900MHz";
  if (mhz >= 2400 && mhz <= 2483) return "2.4GHz";
  if (mhz >= 5725 && mhz <= 5875) return "5.8GHz";
  return "OTHER";
}

export function classifySignal(f: SignalFeatures): ClassificationResult {
  const band = getBand(f.freqMhz);
  const reasons: string[] = [];
  let droneScore = 0, wifiScore = 0, btScore = 0;

  // ── 1. Frequency band scoring ─────────────────────────────────────────
  if (band === "5.8GHz") {
    droneScore += 40;
    reasons.push("5.8 GHz FPV band");
  } else if (band === "433MHz" || band === "900MHz") {
    droneScore += 35;
    reasons.push(`${band} long-range control`);
  } else if (band === "2.4GHz") {
    droneScore += 15;
    wifiScore  += 20;
    btScore    += 10;
    reasons.push("2.4 GHz shared band");
  }

  // ── 2. Bandwidth scoring ──────────────────────────────────────────────
  if (f.bandwidthMhz < 5) {
    btScore    += 25;
    reasons.push("narrow BW (<5 MHz) → BT");
  } else if (f.bandwidthMhz <= 20) {
    droneScore += 20;
    reasons.push("medium BW (5-20 MHz) → drone");
  } else {
    wifiScore  += 25;
    reasons.push("wide BW (>20 MHz) → WiFi");
  }

  // ── 3. DOA movement ───────────────────────────────────────────────────
  if (f.doaDeltaDeg > 8) {
    droneScore += 25;
    reasons.push(`moving DOA (+${f.doaDeltaDeg.toFixed(0)}°)`);
  } else if (f.doaDeltaDeg < 2) {
    wifiScore  += 15;
    reasons.push("static DOA → WiFi/AP");
  }

  // ── 4. Burst / hopping pattern ────────────────────────────────────────
  if (f.burstPattern) {
    droneScore += 15;
    reasons.push("burst pattern");
  }
  if (f.hopCount > 3) {
    btScore    += 20;
    droneScore += 10;
    reasons.push(`freq hopping (${f.hopCount} hops)`);
  }

  // ── 5. Power level ────────────────────────────────────────────────────
  if (f.powerDbm > -60) {
    droneScore += 10;
    reasons.push("strong signal");
  } else if (f.powerDbm < -85) {
    btScore    += 10;
    reasons.push("weak signal → BT");
  }

  // ── Determine winner ──────────────────────────────────────────────────
  const total = droneScore + wifiScore + btScore || 1;
  let signalType: SignalType;
  let rawConf: number;

  if (droneScore >= wifiScore && droneScore >= btScore) {
    signalType = "DRONE";
    rawConf    = droneScore / total;
  } else if (wifiScore >= btScore) {
    signalType = "WIFI";
    rawConf    = wifiScore / total;
  } else {
    signalType = "BLUETOOTH";
    rawConf    = btScore / total;
  }

  // Clamp confidence to realistic range
  const confidence = Math.min(0.98, Math.max(0.45, rawConf + 0.1));
  const isThreat   = signalType === "DRONE" && confidence >= 0.85;

  return {
    signalType,
    confidence,
    reason: reasons.slice(0, 3).join(" + "),
    isThreat,
  };
}
