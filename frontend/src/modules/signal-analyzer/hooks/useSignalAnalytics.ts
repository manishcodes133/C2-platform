import { useMemo } from "react";
import type { DetectedSignal, DecodioCarrier } from "../types/signalAnalyzer.types";

// ---------------------------------------------------------------------------
// Return types
// ---------------------------------------------------------------------------
export interface BandUtilizationItem {
  band: string;
  pct: number;
  color: string;
}

export interface TopFrequencyItem {
  frequency: string;
  band: string;
  usage?: string;
  detections: number;
  lastSeen: string;
}

export interface ClassificationItem {
  label: string;
  count: number;
  pct: number;
  color: string;
  carriers?: DecodioCarrier[];
}

export interface IncidentItem {
  label: string;
  count: number;
  icon: string;
  color: string;
}

export interface SignalStats {
  totalDetections: number;
  totalUniqueSignals: number;
  activeSignals: number;
  avgStrengthDbm: number;
  strongestDbm: number;
  weakestDbm: number;
}

export interface SignalAnalyticsResult {
  bandUtilization: BandUtilizationItem[];
  topFrequencies: TopFrequencyItem[];
  classification: ClassificationItem[];
  incidents: IncidentItem[];
  stats: SignalStats;
}

// ---------------------------------------------------------------------------
// Band color map
// ---------------------------------------------------------------------------
const BAND_COLORS: Record<string, string> = {
  HF: "#ef4444",
  VHF: "#22c55e",
  UHF: "#3b82f6",
};

function getBandBucket(band: string): string {
  if (band === "HF") return "HF";
  if (band === "VHF") return "VHF";
  // UHF, SHF, ISM → UHF bucket
  return "UHF";
}

// ---------------------------------------------------------------------------
// Classification helpers
// ---------------------------------------------------------------------------
function classifySignal(sig: DetectedSignal): string {
  const type = sig.type ?? "";
  const ident = sig.identification ?? "";
  const mod = sig.modulation ?? "";

  if (
    type.includes("UHF Comm") ||
    type.includes("VHF Comm") ||
    ident.includes("Mil") ||
    ident.includes("Army")
  ) {
    return "Military Communication";
  }
  if (type === "TETRA" || mod.includes("TETRA") || mod.includes("π/4-DQPSK")) {
    return "Tactical Radio";
  }
  if (type.includes("Drone")) {
    return "Drone / UAV";
  }
  if (type === "PMR" || ident.includes("PMR")) {
    return "PMR / Private Radio";
  }
  if (type.includes("LoRa") || mod.includes("LoRa")) {
    return "LoRa / Telemetry";
  }
  return "Others";
}

const CLASSIFICATION_COLORS: Record<string, string> = {
  "Military Communication": "#3b82f6",
  "Tactical Radio": "#22c55e",
  "Drone / UAV": "#a855f7",
  "PMR / Private Radio": "#f43f5e",
  "LoRa / Telemetry": "#38bdf8",
  Others: "#94a3b8",
};

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------
export function useSignalAnalytics(signals: DetectedSignal[]): SignalAnalyticsResult {
  // ── Band Utilization ──────────────────────────────────────────────────────
  const bandUtilization = useMemo<BandUtilizationItem[]>(() => {
    const counts: Record<string, number> = { HF: 0, VHF: 0, UHF: 0 };
    for (const sig of signals) {
      const bucket = getBandBucket(sig.band);
      counts[bucket] = (counts[bucket] ?? 0) + 1;
    }
    const total = signals.length || 1;
    // Return in display order: VHF, UHF, HF
    return ["VHF", "UHF", "HF"].map((band) => ({
      band,
      pct: Math.round((counts[band] / total) * 100),
      color: BAND_COLORS[band],
    }));
  }, [signals]);

  // ── Top Active Frequencies ────────────────────────────────────────────────
  const topFrequencies = useMemo<TopFrequencyItem[]>(() => {
    const freqMap = new Map<
      string,
      { band: string; usage: string; detections: number; lastSeen: string }
    >();

    for (const sig of signals) {
      const existing = freqMap.get(sig.frequency);
      if (!existing) {
        freqMap.set(sig.frequency, {
          band: getBandBucket(sig.band),
          usage: sig.identification,
          detections: 1,
          lastSeen: sig.time,
        });
      } else {
        existing.detections += 1;
        // signals are ordered newest-first; first encountered = most recent
      }
    }

    return Array.from(freqMap.entries())
      .map(([frequency, data]) => ({ frequency, ...data }))
      .sort((a, b) => b.detections - a.detections)
      .slice(0, 5);
  }, [signals]);

  // ── Signal Classification ─────────────────────────────────────────────────
  const classification = useMemo<ClassificationItem[]>(() => {
    const counts: Record<string, number> = {};
    for (const sig of signals) {
      const cat = classifySignal(sig);
      counts[cat] = (counts[cat] ?? 0) + 1;
    }
    const total = signals.length || 1;
    return Object.entries(counts)
      .map(([label, count]) => ({
        label,
        count,
        pct: Math.round((count / total) * 100),
        color: CLASSIFICATION_COLORS[label] ?? "#94a3b8",
      }))
      .sort((a, b) => b.count - a.count);
  }, [signals]);

  // ── Incidents ─────────────────────────────────────────────────────────────
  const incidents = useMemo<IncidentItem[]>(() => {
    let drones = 0;
    let pmr = 0;
    let tetra = 0;
    let hf = 0;

    for (const sig of signals) {
      if (sig.type.includes("Drone")) drones += 1;
      if (sig.type === "PMR") pmr += 1;
      if (sig.type === "TETRA") tetra += 1;
      if (sig.type === "HF Comm" || sig.band === "HF") hf += 1;
    }

    return [
      { label: "Drone Intrusions", count: drones, icon: "🚁", color: "#a855f7" },
      { label: "PMR Radio Usage", count: pmr, icon: "📻", color: "#f43f5e" },
      { label: "TETRA Activity", count: tetra, icon: "📡", color: "#22c55e" },
      { label: "HF Communications", count: hf, icon: "📶", color: "#facc15" },
    ];
  }, [signals]);

  // ── Statistics ────────────────────────────────────────────────────────────
  const stats = useMemo<SignalStats>(() => {
    if (signals.length === 0) {
      return {
        totalDetections: 0,
        totalUniqueSignals: 0,
        activeSignals: 0,
        avgStrengthDbm: 0,
        strongestDbm: 0,
        weakestDbm: 0,
      };
    }

    const uniqueFreqs = new Set(signals.map((s) => s.frequency)).size;
    const active = signals.filter((s) => s.strengthDbm >= -75).length;
    const dbmValues = signals.map((s) => s.strengthDbm);
    const avg = dbmValues.reduce((acc, v) => acc + v, 0) / dbmValues.length;
    const strongest = Math.max(...dbmValues);
    const weakest = Math.min(...dbmValues);

    return {
      totalDetections: signals.length,
      totalUniqueSignals: uniqueFreqs,
      activeSignals: active,
      avgStrengthDbm: avg,
      strongestDbm: strongest,
      weakestDbm: weakest,
    };
  }, [signals]);

  return { bandUtilization, topFrequencies, classification, incidents, stats };
}
