/**
 * Unified RF Data Model — used by both Demo and Live modes.
 * All RF data flowing into the system is normalized to this shape.
 */
import { classifySignal, type ClassificationResult } from "./classifySignal";

export type RFBand = "2.4GHz" | "5.8GHz" | "900MHz" | "433MHz" | "OTHER";

export interface RFRecord {
  id:             string;
  frequency:      string;       // human label: "2.4GHz"
  frequencyMhz:   number;       // numeric MHz
  band:           RFBand;
  powerDbm:       number;
  snr:            number;       // dB
  snrDb?:         number;       // alias
  doa:            number;       // degrees
  doaDelta:       number;       // degrees/s
  classification: ClassificationResult;
  confidence:     number;       // 0-1
  source:         string;       // "demo" | "ws" | "sdr" | "df"
  sources?:       string[];     // multi-sensor sources
  hopCount:       number;
  burstPattern:   boolean;
  timestamp:      string;
  // Validation
  valid:          boolean;
  validationErrors: string[];
}

const FREQ_MHZ: Record<string, number> = {
  "900MHz": 915, "2.4GHz": 2440, "5.8GHz": 5800, "433MHz": 433,
};
const BW_MHZ: Record<string, number> = {
  "900MHz": 12, "2.4GHz": 22, "5.8GHz": 38, "433MHz": 8,
};

function getBand(mhz: number): RFBand {
  if (mhz >= 430 && mhz <= 440)   return "433MHz";
  if (mhz >= 900 && mhz <= 930)   return "900MHz";
  if (mhz >= 2400 && mhz <= 2483) return "2.4GHz";
  if (mhz >= 5725 && mhz <= 5875) return "5.8GHz";
  return "OTHER";
}

function validate(r: Partial<RFRecord>): string[] {
  const errors: string[] = [];
  if (r.frequencyMhz === undefined || isNaN(r.frequencyMhz)) errors.push("missing frequency");
  if (r.powerDbm === undefined || isNaN(r.powerDbm))         errors.push("missing power");
  if (r.doa === undefined || isNaN(r.doa))                   errors.push("missing DOA");
  if (r.powerDbm !== undefined && (r.powerDbm > 0 || r.powerDbm < -130)) errors.push("power out of range");
  if (r.doa !== undefined && (r.doa < 0 || r.doa >= 360))   errors.push("DOA out of range");
  return errors;
}

// ── From DroneTarget (demo mode) ──────────────────────────────────────────────
import type { DroneTarget } from "./useAntiDroneData";

export function rfFromDroneTarget(t: DroneTarget): RFRecord {
  const freqMhz = FREQ_MHZ[t.frequency] ?? 2440;
  const bwMhz   = BW_MHZ[t.frequency]   ?? 22;
  const cls     = t.classification ?? classifySignal({
    freqMhz, bandwidthMhz: bwMhz, powerDbm: t.signalDbm,
    doaDeltaDeg: t.doaDelta, burstPattern: t.burstPattern,
    hopCount: t.hopCount, durationSec: 10,
  });
  const band = getBand(freqMhz);
  const rec: Partial<RFRecord> = {
    id: t.id, frequency: t.frequency, frequencyMhz: freqMhz, band,
    powerDbm: t.signalDbm, snr: Math.max(0, t.signalDbm + 110), snrDb: Math.max(0, t.signalDbm + 110),
    doa: t.doa, doaDelta: t.doaDelta,
    classification: cls, confidence: cls.confidence,
    source: "demo", sources: t.sources, hopCount: t.hopCount, burstPattern: t.burstPattern,
    timestamp: new Date().toISOString(),
  };
  const errors = validate(rec);
  return { ...rec, valid: errors.length === 0, validationErrors: errors } as RFRecord;
}

// ── From raw WebSocket / SDR / DF message (live mode) ────────────────────────
export function rfFromLiveMessage(raw: Record<string, unknown>): RFRecord | null {
  try {
    // Accept multiple field name conventions
    const freqMhz = Number(
      raw.frequencyMhz ?? raw.frequency_mhz ?? raw.freq ??
      (raw.frequency_hz ? Number(raw.frequency_hz) / 1e6 : undefined) ?? NaN
    );
    const powerDbm = Number(raw.powerDbm ?? raw.power_dbm ?? raw.power ?? NaN);
    const snr      = Number(raw.snr ?? raw.snr_db ?? 0);
    const doa      = Number(raw.doa ?? raw.doa_azimuth_deg ?? raw.bearing ?? NaN);
    const doaDelta = Number(raw.doaDelta ?? raw.doa_delta ?? 0);
    const hopCount = Number(raw.hopCount ?? raw.hop_count ?? 0);
    const burst    = Boolean(raw.burstPattern ?? raw.burst_pattern ?? false);
    const id       = String(raw.id ?? raw.system_id ?? raw.source_node ?? "LIVE_" + Date.now());
    const source   = String(raw.source ?? raw.type ?? "ws");

    const band = getBand(freqMhz);
    const freqLabel = band !== "OTHER" ? band : `${freqMhz.toFixed(0)}MHz`;
    const bwMhz = BW_MHZ[freqLabel] ?? 20;

    const cls = classifySignal({
      freqMhz, bandwidthMhz: bwMhz, powerDbm,
      doaDeltaDeg: doaDelta, burstPattern: burst,
      hopCount, durationSec: 10,
    });

    const rec: Partial<RFRecord> = {
      id, frequency: freqLabel, frequencyMhz: freqMhz, band,
      powerDbm, snr, snrDb: snr, doa, doaDelta,
      classification: cls, confidence: cls.confidence,
      source, sources: [source], hopCount, burstPattern: burst,
      timestamp: String(raw.timestamp ?? new Date().toISOString()),
    };

    const errors = validate(rec);
    if (errors.length) {
      console.warn("[RF LIVE] Validation errors for", id, ":", errors.join(", "), "| raw:", raw);
    }

    return { ...rec, valid: errors.length === 0, validationErrors: errors } as RFRecord;
  } catch (err) {
    console.error("[RF LIVE] Parse error:", err, "| raw:", raw);
    return null;
  }
}
