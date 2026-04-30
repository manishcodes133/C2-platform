/**
 * Shared RF Spectrum Engine
 * Single source of truth for both FFT and Spectrogram panels.
 * Computes a realistic spectrum array every 120ms using:
 *  - Pink-noise floor (-90 to -110 dBm)
 *  - Gaussian signal peaks per target (type-specific bandwidth)
 *  - Frequency hopping simulation for drone/BT signals
 *  - Jammer noise injection on suppressed bands
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { DroneTarget } from "./useAntiDroneData";

export const N_BINS  = 512;
export const F_MIN   = 0;     // MHz
export const F_MAX   = 6200;  // MHz

// Signal bandwidth by type and frequency
const BW_MHZ: Record<string, number> = {
  "900MHz":  12,   // drone long-range
  "2.4GHz":  22,   // drone/wifi
  "5.8GHz":  38,   // FPV drone
  "433MHz":  8,
};
const FREQ_MHZ: Record<string, number> = {
  "900MHz": 915, "2.4GHz": 2440, "5.8GHz": 5800, "433MHz": 433,
};

// Per-target signal type bandwidth multiplier
const TYPE_BW_MULT: Record<string, number> = {
  DRONE:     1.0,   // medium bandwidth
  WIFI:      2.2,   // wide
  BLUETOOTH: 0.15,  // narrow spikes
  UNKNOWN:   1.0,
};

export interface SpectrumFrame {
  bins:      Float32Array;  // N_BINS values, each = dBm (-115 to -30)
  timestamp: number;
}

function binIndex(mhz: number): number {
  return Math.round(((mhz - F_MIN) / (F_MAX - F_MIN)) * N_BINS);
}

function gaussian(x: number, center: number, sigma: number): number {
  const d = x - center;
  return Math.exp(-(d * d) / (2 * sigma * sigma));
}

export function useRFSpectrum(
  targets: DroneTarget[],
  jammerActive: boolean,
  jammerFreq: string,
  intervalMs = 120,
) {
  const noiseRef  = useRef<Float32Array | null>(null);
  const phaseRef  = useRef<number[]>([]);
  const hopRef    = useRef<number[]>([]);   // per-target hop offset
  const frameRef  = useRef(0);

  const [frame, setFrame] = useState<SpectrumFrame>({
    bins: new Float32Array(N_BINS).fill(-105),
    timestamp: Date.now(),
  });

  const compute = useCallback((): SpectrumFrame => {
    frameRef.current += 1;
    const f = frameRef.current;

    // ── 1. Pink-noise floor ───────────────────────────────────────────
    if (!noiseRef.current || noiseRef.current.length !== N_BINS) {
      noiseRef.current = new Float32Array(N_BINS);
      for (let i = 0; i < N_BINS; i++) {
        noiseRef.current[i] = -105 + (Math.random() * 8 - 4);
      }
    }
    // Drift: low-freq bins drift more (pink noise characteristic)
    for (let i = 0; i < N_BINS; i++) {
      const drift = (Math.random() - 0.5) * (1.8 - i / N_BINS * 0.8);
      noiseRef.current[i] = Math.max(-115, Math.min(-92, noiseRef.current[i] + drift));
    }

    const bins = new Float32Array(noiseRef.current);

    // ── 2. Per-target signal peaks ────────────────────────────────────
    while (phaseRef.current.length < targets.length) phaseRef.current.push(Math.random() * Math.PI * 2);
    while (hopRef.current.length   < targets.length) hopRef.current.push(0);

    targets.forEach((t, ti) => {
      const sigType = t.classification?.signalType ?? "UNKNOWN";
      const baseMhz = FREQ_MHZ[t.frequency] ?? 2440;
      const bwMhz   = (BW_MHZ[t.frequency] ?? 22) * TYPE_BW_MULT[sigType];
      const peakDbm = t.signalDbm;

      // Phase drift for power ripple
      phaseRef.current[ti] = (phaseRef.current[ti] + 0.05) % (Math.PI * 2);

      // Frequency hopping for DRONE and BLUETOOTH
      let centerMhz = baseMhz;
      if (sigType === "DRONE" && t.hopCount > 2) {
        // Hop every ~20 frames
        if (f % 20 === ti % 20) hopRef.current[ti] = (Math.random() - 0.5) * bwMhz * 1.5;
        centerMhz = baseMhz + hopRef.current[ti];
      } else if (sigType === "BLUETOOTH") {
        // Fast hopping — different offset every frame
        centerMhz = baseMhz + (Math.sin(f * 0.4 + ti * 1.3) * bwMhz * 3);
      }

      // Burst pattern for DRONE: intermittent power
      const burstFactor = (sigType === "DRONE" && t.burstPattern)
        ? (Math.sin(f * 0.15 + ti) > 0 ? 1.0 : 0.3)
        : 1.0;

      const sigma = bwMhz / 2.35; // FWHM → sigma
      const centerBin = binIndex(centerMhz);
      const spreadBins = Math.ceil(sigma / (F_MAX - F_MIN) * N_BINS * 4);

      for (let i = Math.max(0, centerBin - spreadBins); i < Math.min(N_BINS, centerBin + spreadBins); i++) {
        const freqMhz = F_MIN + (i / N_BINS) * (F_MAX - F_MIN);
        const g       = gaussian(freqMhz, centerMhz, sigma);
        const ripple  = Math.sin(phaseRef.current[ti] + (freqMhz - centerMhz) * 0.2) * 1.5 * g;
        const val     = peakDbm + g * 40 * burstFactor + ripple;
        if (val > bins[i]) bins[i] = val;
      }
    });

    // ── 3. Jammer noise injection ─────────────────────────────────────
    if (jammerActive) {
      const JAMMER_BANDS: Record<string, [number, number]> = {
        "2.4GHz":   [2400, 2483],
        "5.8GHz":   [5725, 5875],
        "900MHz":   [900,  930],
        "ALL BANDS":[400,  6000],
      };
      const range = JAMMER_BANDS[jammerFreq];
      if (range) {
        const [flo, fhi] = range;
        for (let i = 0; i < N_BINS; i++) {
          const mhz = F_MIN + (i / N_BINS) * (F_MAX - F_MIN);
          if (mhz >= flo && mhz <= fhi) {
            // Chaotic broadband noise
            const noise = -60 + Math.random() * 20 + Math.sin(f * 0.3 + i * 0.08) * 8;
            if (noise > bins[i]) bins[i] = noise;
          }
        }
      }
    }

    return { bins, timestamp: Date.now() };
  }, [targets, jammerActive, jammerFreq]);

  useEffect(() => {
    const id = setInterval(() => {
      setFrame(compute());
    }, intervalMs);
    return () => clearInterval(id);
  }, [compute, intervalMs]);

  return frame;
}
