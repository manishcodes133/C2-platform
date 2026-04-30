/**
 * Multi-Sensor Fusion Engine — AI-enhanced
 * Combines RF, Radar, CCTV, and Tracking data into fused target objects.
 * Uses Kalman filter smoothing, trajectory prediction, and behavior analysis.
 */
import type { DroneTarget } from "../anti-drone/useAntiDroneData";
import type { Vehicle, Person, Asset } from "../tracking/useTrackingData";
import { runAIAnalysis, type TargetHistory, type AIAnalysis } from "./aiEngine";

export type FusionStatus = "DETECTED" | "TRACKING" | "LOCKED" | "NEUTRALIZED" | "LOST";
export type ThreatLevel  = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface FusedTarget {
  id:              string;
  type:            "DRONE" | "UNKNOWN" | "FRIENDLY";
  lat:             number;
  lon:             number;
  smoothedLat:     number;
  smoothedLon:     number;
  predictedPath:   [number, number][];
  speed:           number;
  heading:         number;
  altitude:        number;
  confidence:      number;   // 0-100 (rule-based + AI boost)
  sources:         string[];
  status:          FusionStatus;
  threatLevel:     ThreatLevel;
  frequency?:      string;
  signalDbm?:      number;
  doa?:            number;
  doaDelta?:       number;
  classification?: string;
  behavior:        string;
  behaviorConf:    number;
  anomalies:       string[];
  reason:          string;
  firstSeen:       string;
  lastUpdated:     string;
  action?:         string;
}

export interface FusionEvent {
  id:        string;
  time:      string;
  targetId:  string;
  eventType: "DETECTION" | "UPGRADE" | "LOCK" | "JAMMER" | "LOST" | "FRIENDLY_CLEAR";
  message:   string;
  severity:  ThreatLevel;
}

// ── Confidence scoring ────────────────────────────────────────────────────────
function scoreTarget(t: DroneTarget): { score: number; sources: string[]; reason: string[] } {
  const sources: string[] = [];
  const reason:  string[] = [];
  let score = 0;

  // RF detection
  if (t.sources.includes("rf")) {
    score += 30; sources.push("RF");
    reason.push("RF detected");
  }
  // Signal classification
  if (t.classification?.signalType === "DRONE") {
    score += 25; reason.push(`classified DRONE (${(t.classification.confidence * 100).toFixed(0)}%)`);
  } else if (t.classification?.signalType === "WIFI") {
    score -= 10; reason.push("classified WiFi");
  }
  // DOA movement
  if (t.doaDelta && t.doaDelta > 5) {
    score += 15; reason.push(`moving DOA +${t.doaDelta.toFixed(1)}°`);
  }
  // Radar
  if (t.sources.includes("radar")) {
    score += 20; sources.push("Radar");
    reason.push("radar echo");
  }
  // CCTV
  if (t.sources.includes("vision")) {
    score += 10; sources.push("CCTV");
    reason.push("visual confirm");
  }
  // Frequency hopping
  if (t.hopCount > 3) {
    score += 5; reason.push(`freq hopping (${t.hopCount})`);
  }

  return { score: Math.max(0, Math.min(100, score)), sources, reason };
}

function threatFromScore(score: number, dist: number): ThreatLevel {
  const distFactor = dist < 1 ? 20 : dist < 3 ? 10 : 0;
  const total = score + distFactor;
  if (total >= 85) return "CRITICAL";
  if (total >= 65) return "HIGH";
  if (total >= 40) return "MEDIUM";
  return "LOW";
}

function suggestAction(threat: ThreatLevel, score: number): string {
  if (score >= 80 && (threat === "CRITICAL" || threat === "HIGH")) return "ACTIVATE JAMMER";
  if (score >= 50) return "TRACK & MONITOR";
  return "OBSERVE";
}

// ── Friendly check ────────────────────────────────────────────────────────────
function isFriendly(
  lat: number, lon: number,
  vehicles: Vehicle[], people: Person[], assets: Asset[],
): boolean {
  const THRESH = 0.002; // ~200m
  const near = (a: number, b: number) => Math.abs(a - b) < THRESH;
  return (
    vehicles.some((v) => near(v.lat, lat) && near(v.lon, lon)) ||
    people.some((p)   => near(p.lat, lat) && near(p.lon, lon)) ||
    assets.some((a)   => near(a.lat, lat) && near(a.lon, lon))
  );
}

// ── Main fusion function ──────────────────────────────────────────────────────
export function fuseTargets(
  droneTargets: DroneTarget[],
  vehicles: Vehicle[],
  people: Person[],
  assets: Asset[],
  prevFused: FusedTarget[],
  aiHistories: Record<string, TargetHistory>,
): { fused: FusedTarget[]; events: FusionEvent[]; updatedHistories: Record<string, TargetHistory> } {
  const now = new Date().toLocaleTimeString();
  const events: FusionEvent[] = [];
  const fused: FusedTarget[] = [];
  const updatedHistories: Record<string, TargetHistory> = { ...aiHistories };

  droneTargets.forEach((t) => {
    const { score, sources, reason } = scoreTarget(t);
    const friendly = isFriendly(t.lat, t.lon, vehicles, people, assets);

    if (friendly) {
      events.push({ id: Date.now().toString() + Math.random(), time: now, targetId: t.id, eventType: "FRIENDLY_CLEAR", message: `${t.id} identified as friendly unit`, severity: "LOW" });
      return;
    }

    // Run AI analysis
    const history = aiHistories[t.id] ?? { path: [], speeds: [], signals: [], kalman: null };
    const { analysis, updatedHistory } = runAIAnalysis(t.lat, t.lon, t.speed, t.signalDbm, t.doaDelta ?? 0, history);
    updatedHistories[t.id] = updatedHistory;

    // AI-boosted score
    const boostedScore = Math.min(100, score + analysis.threatBoost);

    const type: FusedTarget["type"] = boostedScore >= 50 ? "DRONE" : "UNKNOWN";
    const threat = threatFromScore(boostedScore, t.distance);
    const prev   = prevFused.find((p) => p.id === t.id);

    let status: FusionStatus = "DETECTED";
    if (boostedScore >= 80)      status = t.status === "LOCKED" ? "LOCKED" : "TRACKING";
    else if (boostedScore >= 50) status = "TRACKING";

    if (prev && prev.confidence < 50 && boostedScore >= 50) {
      events.push({ id: Date.now().toString() + Math.random(), time: now, targetId: t.id, eventType: "UPGRADE", message: `${t.id} upgraded to SUSPECTED (score ${boostedScore}, behavior: ${analysis.behavior})`, severity: "MEDIUM" });
    }
    if (prev && prev.confidence < 80 && boostedScore >= 80) {
      events.push({ id: Date.now().toString() + Math.random(), time: now, targetId: t.id, eventType: "LOCK", message: `${t.id} CONFIRMED DRONE — ${analysis.behavior} pattern`, severity: "CRITICAL" });
    }
    if (!prev) {
      events.push({ id: Date.now().toString() + Math.random(), time: now, targetId: t.id, eventType: "DETECTION", message: `${t.id} detected [${sources.join("+")}] score=${boostedScore}`, severity: threat });
    }
    // Anomaly events
    analysis.anomalies.forEach((a) => {
      events.push({ id: Date.now().toString() + Math.random(), time: now, targetId: t.id, eventType: "DETECTION", message: `ANOMALY ${t.id}: ${a}`, severity: "HIGH" });
    });

    fused.push({
      id:             t.id,
      type,
      lat:            t.lat,
      lon:            t.lon,
      smoothedLat:    analysis.smoothedLat,
      smoothedLon:    analysis.smoothedLon,
      predictedPath:  analysis.predictedPath,
      speed:          t.speed,
      heading:        t.heading,
      altitude:       t.altitude,
      confidence:     boostedScore,
      sources,
      status,
      threatLevel:    threat,
      frequency:      t.frequency,
      signalDbm:      t.signalDbm,
      doa:            t.doa,
      doaDelta:       t.doaDelta,
      classification: t.classification?.signalType,
      behavior:       analysis.behavior,
      behaviorConf:   analysis.behaviorConf,
      anomalies:      analysis.anomalies,
      reason:         [...reason, analysis.behavior !== "NORMAL" ? `AI:${analysis.behavior}` : ""].filter(Boolean).join(" + "),
      firstSeen:      prev?.firstSeen ?? now,
      lastUpdated:    now,
      action:         suggestAction(threat, boostedScore),
    });
  });

  return { fused, events, updatedHistories };
}
