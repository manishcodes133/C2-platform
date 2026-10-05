/**
 * AntiDroneDashboard — MILITARY RADAR SYSTEM
 * Full-screen tactical radar command center.
 * Replaces old card-grid layout with a fixed 4-column military UI.
 * All existing WebSocket data hooks are preserved.
 */
import React, {
  useCallback, useEffect, useMemo, useRef, useState,
} from "react";
import { useAntiDroneData, type DroneTarget, type EventLog } from "./useAntiDroneData";
import { drawRadarScope, type ScopeTarget } from "./radar/RadarCanvas";
import { useRadarHistory } from "./radar/useRadarHistory";
import { useRadarFilter, RANGE_OPTIONS } from "./radar/useRadarFilter";
import { useMultiRadar, RADAR_COLORS } from "./radar/useMultiRadar";
import { useRadarHealth } from "./radar/useRadarHealth";
import RadarSelector from "./radar/RadarSelector";
import RadarGrid from "./radar/RadarGrid";
import { AdThemeProvider, useAdTheme } from "./AntiDroneThemeContext";
import RadarCard from "./radar/RadarCard";
import MapView from "../../components/MapView";
import { getAssets, type AssetRecord } from "../../api/assets";
import { Minus } from "lucide-react";
import RadarPanelControls from "./radar/RadarPanelControls";
import { useRadarPanelVisibility } from "./radar/useRadarPanelVisibility";

// ── Design tokens — driven by CSS variables so theme switch is instant ────────
const C = {
  bg: "var(--ad-bg)",
  panel: "var(--ad-panel)",
  border: "var(--ad-border)",
  cyan: "var(--ad-accent)",
  blue: "#007BFF",
  text: "var(--ad-text)",
  muted: "var(--ad-text-muted)",
  friendly: "#00FF9C",
  unknown: "#FFD700",
  hostile: "#FF3B3B",
  glow: (col: string, r = 8) => `0 0 ${r}px ${col}`,
};

const THREAT_C: Record<string, string> = {
  LOW: C.friendly, MEDIUM: C.unknown, HIGH: "#FF8C00", CRITICAL: C.hostile,
};
const STATUS_C: Record<string, string> = {
  TRACKING: C.friendly, LOCKED: C.hostile, NEUTRALIZED: "#a78bfa",
};
const ALERT_C: Record<string, string> = {
  DETECTION: C.hostile, LOCK: C.hostile, JAMMER: C.unknown,
  ALERT: C.unknown, CLEAR: C.friendly, THREAT: C.hostile, FUSION: C.cyan,
};

const BASE_LAT = 12.9716;
const BASE_LON = 77.5946;
const SWEEP_MS = 4000; // full rotation

// ── Shared primitives ─────────────────────────────────────────────────────────
function Panel({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{
      background: C.panel, border: `1px solid ${C.border}`, borderRadius: 8,
      display: "flex", flexDirection: "column", overflow: "hidden",
      boxShadow: `inset 0 0 24px rgba(0,229,255,0.03)`,
      ...style,
    }}>{children}</div>
  );
}

function PanelHead({ title, accent, right, onHide }: {
  title: string; accent?: string; right?: React.ReactNode; onHide?: () => void;
}) {
  const a = accent ?? C.cyan;
  return (
    <div style={{
      padding: "6px 12px", borderBottom: `1px solid ${C.border}`,
      background: "rgba(0,229,255,0.04)",
      display: "flex", alignItems: "center", gap: 8, flexShrink: 0,
    }}>
      <div style={{ width: 6, height: 6, borderRadius: "50%", background: a, boxShadow: C.glow(a, 6) }} />
      <span style={{ fontSize: 10, fontWeight: 700, color: C.text, letterSpacing: "1.2px" }}>{title}</span>
      <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 }}>
        {right}
        {onHide && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onHide();
            }}
            title={`Hide ${title} panel`}
            aria-label={`Hide ${title} panel`}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 18,
              height: 18,
              padding: 0,
              background: "transparent",
              border: `1px solid ${C.border}`,
              borderRadius: 3,
              color: C.muted,
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = C.hostile;
              e.currentTarget.style.borderColor = C.hostile;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = C.muted;
              e.currentTarget.style.borderColor = C.border;
            }}
          >
            <Minus size={11} />
          </button>
        )}
      </div>
    </div>
  );
}

function NeonSlider({ label, value, min, max, unit, onChange }: {
  label: string; value: number; min: number; max: number; unit: string;
  onChange: (v: number) => void;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
        <span style={{ fontSize: 9, color: C.muted }}>{label}</span>
        <span style={{ fontSize: 9, color: C.cyan, fontFamily: "monospace", fontWeight: 700 }}>{value}{unit}</span>
      </div>
      <div style={{ position: "relative", height: 4, borderRadius: 2, background: "#0d2a40" }}>
        <div style={{ position: "absolute", left: 0, top: 0, height: "100%", width: `${pct}%`, borderRadius: 2, background: `linear-gradient(90deg,${C.blue},${C.cyan})`, boxShadow: C.glow(C.cyan, 4) }} />
        <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer", margin: 0 }} />
      </div>
    </div>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
      <span style={{ fontSize: 9, color: C.muted }}>{label}</span>
      <div onClick={() => onChange(!value)} style={{
        width: 32, height: 16, borderRadius: 8, cursor: "pointer",
        background: value ? C.cyan : "#0d2a40", border: `1px solid ${value ? C.cyan : C.border}`,
        boxShadow: value ? C.glow(C.cyan, 6) : "none", position: "relative", transition: "all 0.2s",
      }}>
        <div style={{ position: "absolute", top: 2, left: value ? 16 : 2, width: 10, height: 10, borderRadius: "50%", background: value ? "#061726" : C.muted, transition: "left 0.2s" }} />
      </div>
    </div>
  );
}

function useUtcClock() {
  const [d, setD] = useState(() => new Date());
  useEffect(() => { const id = setInterval(() => setD(new Date()), 1000); return () => clearInterval(id); }, []);
  return d;
}
function p2(n: number) { return String(n).padStart(2, "0"); }

// ── TOP BAR ───────────────────────────────────────────────────────────────────
function TopBar({
  targets,
  threat,
  mode,
  onMode,
  panelControlsSlot,
  alertsHidden,
  alertCount,
}: {
  targets: DroneTarget[];
  threat: { level: string; score: number };
  mode: string;
  onMode: (m: "LIVE" | "SIMULATOR") => void;
  panelControlsSlot?: React.ReactNode;
  alertsHidden?: boolean;
  alertCount?: number;
}) {
  const now = useUtcClock();
  const tc = THREAT_C[threat.level] ?? C.cyan;
  const drones = targets.filter((t) => t.classification.signalType === "DRONE").length;
  const { isDark, toggle: toggleTheme } = useAdTheme();

  const radarHealth = useRadarHealth(2000);

  return (
    <div style={{
      gridColumn: "1 / -1", height: 70, display: "flex", alignItems: "center",
      padding: "0 20px", gap: 16, background: C.panel,
      borderBottom: `1px solid ${C.border}`,
      boxShadow: `0 2px 20px rgba(0,229,255,0.06)`,
    }}>
      {/* Identity */}
      <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 200 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 8, height: 8, borderRadius: "50%", background: C.friendly, boxShadow: C.glow(C.friendly), animation: "tacBlink 1.4s ease-in-out infinite" }} />
          <span style={{ fontSize: 13, fontWeight: 800, color: C.cyan, letterSpacing: "1.5px" }}>
            <span style={{ fontWeight: 900 }}>(i)</span>Radar
          </span>
        </div>
        <span style={{ fontSize: 9, color: C.muted, letterSpacing: "1.5px", paddingLeft: 16 }}>Military radar system</span>
      </div>

      {/* Radar TCP Status Indicator (Req 17) */}
      <div style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "4px 10px",
        borderRadius: 6,
        background: radarHealth.status === "CONNECTED" ? "rgba(0, 255, 156, 0.08)" : "rgba(255, 59, 59, 0.08)",
        border: `1px solid ${radarHealth.status === "CONNECTED" ? "rgba(0, 255, 156, 0.3)" : "rgba(255, 59, 59, 0.3)"}`,
      }}>
        <div style={{
          width: 8,
          height: 8,
          borderRadius: "50%",
          background: radarHealth.status === "CONNECTED" ? C.friendly : C.hostile,
          boxShadow: C.glow(radarHealth.status === "CONNECTED" ? C.friendly : C.hostile, 6),
          animation: radarHealth.status === "CONNECTED" ? "tacBlink 1.4s ease-in-out infinite" : "none",
        }} />
        <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{
              fontSize: 10,
              fontWeight: 800,
              color: radarHealth.status === "CONNECTED" ? C.friendly : C.hostile,
              letterSpacing: "0.5px",
              fontFamily: "monospace",
            }}>
              RADAR TCP: {radarHealth.status}
            </span>
            <span style={{ fontSize: 9, color: C.muted, fontFamily: "monospace" }}>
              {radarHealth.connection}
            </span>
          </div>
          <div style={{ display: "flex", gap: 6, fontSize: 8, color: C.muted, fontFamily: "monospace" }}>
            <span style={{ color: C.text, fontWeight: 700 }}>{radarHealth.targetCount} Targets</span>
            <span>•</span>
            <span style={{ color: C.cyan, fontWeight: 700 }}>{radarHealth.updateRateHz.toFixed(1)} Hz</span>
            {radarHealth.lastPacket && (
              <>
                <span>•</span>
                <span>Last: {new Date(radarHealth.lastPacket).toLocaleTimeString()}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Center metrics */}
      <div style={{ flex: 1, display: "flex", justifyContent: "center", gap: 24 }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 9, color: C.muted, letterSpacing: "0.8px" }}>OPERATOR</div>
          <div style={{ fontSize: 11, color: C.text, fontFamily: "monospace", fontWeight: 700 }}>OPR-001</div>
        </div>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 9, color: C.muted, letterSpacing: "0.8px" }}>LOCATION</div>
          <div style={{ fontSize: 10, color: C.text, fontFamily: "monospace" }}>{BASE_LAT.toFixed(4)}°N {BASE_LON.toFixed(4)}°E</div>
        </div>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 9, color: C.muted, letterSpacing: "0.8px" }}>UTC TIME</div>
          <div style={{ fontSize: 14, color: C.cyan, fontFamily: "monospace", fontWeight: 700, letterSpacing: "1px" }}>
            {p2(now.getUTCHours())}:{p2(now.getUTCMinutes())}:{p2(now.getUTCSeconds())} UTC
          </div>
        </div>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 9, color: C.muted, letterSpacing: "0.8px" }}>DATE</div>
          <div style={{ fontSize: 10, color: C.text, fontFamily: "monospace" }}>{now.toUTCString().slice(0, 16)}</div>
        </div>
      </div>

      {/* KPIs */}
      <div style={{ display: "flex", gap: 16 }}>
        {[
          { l: "TRACKS", v: targets.length, c: C.cyan },
          { l: "DRONES", v: drones, c: C.hostile },
          { l: "THREAT", v: threat.level, c: tc },
          { l: "SCORE", v: threat.score, c: tc },
        ].map(({ l, v, c }) => (
          <div key={l} style={{ textAlign: "center" }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: c, lineHeight: 1, fontFamily: "monospace" }}>{v}</div>
            <div style={{ fontSize: 8, color: C.muted, marginTop: 2, letterSpacing: "0.5px" }}>{l}</div>
          </div>
        ))}
      </div>

      {/* Mode selector */}
      <div style={{ display: "flex", gap: 4 }}>
        {(["LIVE", "SIMULATOR"] as const).map((m) => (
          <button key={m} onClick={() => onMode(m)} style={{
            padding: "5px 12px", borderRadius: 5, fontSize: 9, fontWeight: 700, cursor: "pointer",
            border: `1px solid ${mode === m ? C.cyan + "80" : C.border}`,
            background: mode === m ? "rgba(0,229,255,0.12)" : "transparent",
            color: mode === m ? C.cyan : C.muted,
            boxShadow: mode === m ? C.glow(C.cyan, 4) : "none",
          }}>{m}</button>
        ))}
      </div>

      {/* Status */}
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: C.friendly, boxShadow: C.glow(C.friendly), animation: "tacBlink 1.4s ease-in-out infinite" }} />
        <span style={{ fontSize: 9, color: C.friendly, fontWeight: 700, letterSpacing: "0.5px" }}>OPERATIONAL</span>
      </div>

      {/* Global alert indicator when Alerts panel is hidden and alerts exist */}
      {alertsHidden && (alertCount ?? 0) > 0 && (
        <div
          title={`${alertCount} events logged while Alerts panel is hidden`}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 5,
            padding: "4px 9px",
            borderRadius: 5,
            fontSize: 9,
            fontWeight: 800,
            background: "rgba(255, 59, 59, 0.15)",
            border: "1px solid rgba(255, 59, 59, 0.4)",
            color: C.hostile,
            fontFamily: "monospace",
            boxShadow: "0 0 10px rgba(255, 59, 59, 0.2)",
          }}
        >
          <div style={{ width: 6, height: 6, borderRadius: "50%", background: C.hostile, animation: "tacBlink 1s infinite" }} />
          <span>ALERTS {alertCount}</span>
        </div>
      )}

      {/* Panel visibility controls */}
      {panelControlsSlot}

      {/* Theme toggle */}
      <button
        onClick={() => { toggleTheme(); console.log("Current theme:", isDark ? "light" : "dark"); }}
        title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
        style={{
          padding: "4px 10px", borderRadius: 5, fontSize: 11, cursor: "pointer",
          border: `1px solid ${C.border}`, background: "transparent",
          color: C.muted, lineHeight: 1, flexShrink: 0,
        }}
      >{isDark ? "☀ LIGHT" : "🌙 DARK"}</button>
    </div>
  );
}

// ── LEFT CONTROL PANEL ────────────────────────────────────────────────────────
interface ControlPanelProps {
  radarSelectorSlot: React.ReactNode;
}

function ControlPanel({ radarSelectorSlot }: ControlPanelProps) {
  const [gain, setGain] = useState(75);
  const [range, setRange] = useState(50);
  const [freq, setFreq] = useState(9);
  const [rpm, setRpm] = useState(12);
  const [beam, setBeam] = useState(3);
  const [pulse, setPulse] = useState(5);
  const [sigProc, setSigProc] = useState(true);
  const [noise, setNoise] = useState(true);
  const [clutter, setClutter] = useState(true);

  return (
    <Panel style={{ gridRow: "2 / 3", overflowY: "auto", display: "flex", flexDirection: "column", gap: 0 }}>
      {/* Radar selector slot — injected from root */}
      {radarSelectorSlot && (
        <div style={{ padding: "8px 8px 0" }}>{radarSelectorSlot}</div>
      )}
      <PanelHead title="RADAR CONTROL" accent={C.blue} />
      <div style={{ padding: "12px 14px", flex: 1, overflowY: "auto" }}>
        <div style={{ fontSize: 8, color: C.muted, letterSpacing: "1px", marginBottom: 10, borderBottom: `1px solid ${C.border}`, paddingBottom: 6 }}>SIGNAL PARAMETERS</div>
        <NeonSlider label="GAIN" value={gain} min={0} max={100} unit="%" onChange={setGain} />
        <NeonSlider label="RANGE" value={range} min={1} max={250} unit=" km" onChange={setRange} />
        <NeonSlider label="FREQUENCY" value={freq} min={1} max={18} unit=" GHz" onChange={setFreq} />
        <NeonSlider label="SCAN SPEED" value={rpm} min={1} max={60} unit=" RPM" onChange={setRpm} />
        <NeonSlider label="BEAM WIDTH" value={beam} min={1} max={10} unit="°" onChange={setBeam} />
        <NeonSlider label="PULSE LEN" value={pulse} min={1} max={20} unit=" μs" onChange={setPulse} />

        <div style={{ fontSize: 8, color: C.muted, letterSpacing: "1px", margin: "14px 0 10px", borderBottom: `1px solid ${C.border}`, paddingBottom: 6 }}>ADVANCED PROCESSING</div>
        <Toggle label="SIGNAL PROCESSING → ENHANCED" value={sigProc} onChange={setSigProc} />
        <Toggle label="NOISE FILTER → ADAPTIVE" value={noise} onChange={setNoise} />
        <Toggle label="CLUTTER SUPPRESSION" value={clutter} onChange={setClutter} />

        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 14 }}>
          {["AUTO CALIBRATION", "MANUAL TUNE", "SYSTEM DIAGNOSTICS"].map((btn) => (
            <button key={btn} style={{
              padding: "7px 0", borderRadius: 5, fontSize: 9, fontWeight: 700, cursor: "pointer",
              border: `1px solid ${C.border}`, background: "rgba(0,229,255,0.05)", color: C.cyan,
            }}
              onMouseEnter={(e) => (e.currentTarget.style.boxShadow = C.glow(C.cyan, 6))}
              onMouseLeave={(e) => (e.currentTarget.style.boxShadow = "none")}
            >{btn}</button>
          ))}
        </div>
      </div>
    </Panel>
  );
}

// ── RADAR SCOPE ───────────────────────────────────────────────────────────────
function toScope(t: DroneTarget, maxKm: number): ScopeTarget {
  const dLat = t.lat - BASE_LAT; const dLon = t.lon - BASE_LON;
  const az = ((Math.atan2(dLon, dLat) * 180 / Math.PI) + 360) % 360;
  const trail: [number, number][] = t.path.slice(-12).map(([la, lo]) => {
    const dl = la - BASE_LAT; const dn = lo - BASE_LON;
    return [((Math.atan2(dn, dl) * 180 / Math.PI) + 360) % 360, Math.sqrt(dl ** 2 + dn ** 2) / 0.009];
  });
  return { id: t.id, distKm: t.distance, azimuthDeg: az, speedKmh: t.speed, heading: t.heading, altitude: t.altitude, confidence: t.confidence, threatLevel: t.threatLevel, status: t.status, signalDbm: t.signalDbm, sources: t.sources, trail, jammed: t.jammed };
}

function RadarScopePanel({ targets, lockedTarget, onLock, display, mode, rangeKm, onRangeChange }: {
  targets: DroneTarget[]; lockedTarget: string | null; onLock: (id: string) => void;
  display: DisplayState; mode: string;
  rangeKm: number; onRangeChange: (r: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const sweepRef = useRef(0);
  const lastTsRef = useRef<number | null>(null);
  const targetsRef = useRef<ScopeTarget[]>([]);
  const cfgRef = useRef({
    maxRangeKm: rangeKm, rings: [5, 10, 15], sweepDeg: 0, isDark: true, lockedId: lockedTarget,
    showGrid: true, showRings: true, showTracks: true, showWeather: false,
  });
  const [size, setSize] = useState(400);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const { isDark } = useAdTheme();

  // ── Convert DroneTarget → ScopeTarget ─────────────────────────────────────
  // targets are already filtered by rangeKm from the parent — just convert
  const liveScope: ScopeTarget[] = targets.map((t) => toScope(t, rangeKm));

  // ── History engine: buffers live frames, replays when history mode ON ──────
  const { displayTargets, replay } = useRadarHistory(liveScope, display.history);

  // ── Sync refs for rAF loop ────────────────────────────────────────────────
  useEffect(() => {
    targetsRef.current = displayTargets;
  }, [displayTargets]);

  useEffect(() => {
    cfgRef.current = {
      maxRangeKm: rangeKm,
      rings: RANGE_OPTIONS.filter((r) => r <= rangeKm),
      sweepDeg: sweepRef.current,
      isDark: isDark,
      lockedId: hoverId ?? lockedTarget,
      showGrid: display.grid,
      showRings: display.rings,
      showTracks: display.tracks,
      showWeather: display.weather,
    };
  }, [rangeKm, hoverId, lockedTarget, display]);

  // ── ResizeObserver ────────────────────────────────────────────────────────
  useEffect(() => {
    const wrap = wrapRef.current; if (!wrap) return;
    const measure = () => {
      const s = Math.min(wrap.clientWidth, wrap.clientHeight);
      if (s > 10) { setSize(s); console.log("Radar canvas size:", s); }
    };
    const ro = new ResizeObserver(measure);
    ro.observe(wrap);
    measure();
    const t = setTimeout(measure, 100);
    return () => { ro.disconnect(); clearTimeout(t); };
  }, []);

  // ── rAF draw loop (2D canvas) ─────────────────────────────────────────────
  useEffect(() => {
    if (display.is3D) {
      if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
      return;
    }
    const canvas = canvasRef.current; if (!canvas) return;
    const loop = (ts: number) => {
      if (lastTsRef.current === null) lastTsRef.current = ts;
      const dt = ts - lastTsRef.current; lastTsRef.current = ts;
      if (!display.history) {
        sweepRef.current = (sweepRef.current + (360 / SWEEP_MS) * dt) % 360;
      }
      cfgRef.current.sweepDeg = sweepRef.current;
      const ctx = canvas.getContext("2d");
      if (ctx) drawRadarScope(ctx, canvas.width, canvas.height, targetsRef.current, cfgRef.current);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [display.is3D, display.history]);

  // ── Hit test ──────────────────────────────────────────────────────────────
  const hitTest = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current; if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const mx = (e.clientX - rect.left) * (canvas.width / rect.width);
    const my = (e.clientY - rect.top) * (canvas.height / rect.height);
    const cx = canvas.width / 2; const cy = canvas.height / 2;
    const R = Math.min(cx, cy) - 18;
    let closest: string | null = null; let minD = 18;
    targetsRef.current.forEach((t) => {
      const frac = Math.min(t.distKm / cfgRef.current.maxRangeKm, 0.97);
      const az = (t.azimuthDeg - 90) * (Math.PI / 180);
      const d = Math.sqrt((mx - (cx + R * frac * Math.cos(az))) ** 2 + (my - (cy + R * frac * Math.sin(az))) ** 2);
      if (d < minD) { minD = d; closest = t.id; }
    });
    return closest;
  }, []);

  // ── Debug logs ────────────────────────────────────────────────────────────
  useEffect(() => {
    console.log("[RADAR] Grid:", display.grid, "| Rings:", display.rings, "| Tracks:", display.tracks);
    console.log("[RADAR] Weather:", display.weather, "| 3D:", display.is3D, "| History:", display.history);
    console.log("[RADAR] Mode:", mode, "| Tracks:", targetsRef.current.length);
    console.log("[RADAR] History buffer size:", replay.totalFrames);
  }, [display, mode, replay.totalFrames]);

  const critCount = targets.filter((t) => t.threatLevel === "CRITICAL").length;

  return (
    <Panel style={{ gridRow: "2 / 3", overflow: "hidden" }}>
      <PanelHead title={display.is3D ? "(i)Radar — 3D" : "(i)Radar"} accent={C.cyan}
        right={
          <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
            {critCount > 0 && <span style={{ fontSize: 8, color: C.hostile, background: "rgba(255,59,59,0.15)", border: "1px solid rgba(255,59,59,0.4)", padding: "1px 6px", borderRadius: 3, animation: "tacBlink 0.7s ease-in-out infinite" }}>{critCount} CRITICAL</span>}
            {!display.is3D && RANGE_OPTIONS.map((r) => (
              <button key={r} onClick={() => onRangeChange(r)} style={{ padding: "2px 7px", borderRadius: 4, fontSize: 8, fontWeight: 700, cursor: "pointer", border: `1px solid ${rangeKm === r ? C.cyan + "80" : C.border}`, background: rangeKm === r ? "rgba(0,229,255,0.12)" : "transparent", color: rangeKm === r ? C.cyan : C.muted }}>{r}km</button>
            ))}
          </div>
        }
      />

      {/* History controls bar */}
      {display.history && (
        <div style={{ padding: "4px 12px", borderBottom: `1px solid ${C.border}`, background: "rgba(255,191,36,0.06)", display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
          <span style={{ fontSize: 9, color: "#fbbf24", fontWeight: 700 }}>⏪ HISTORY REPLAY</span>
          <span style={{ fontSize: 8, color: C.muted }}>Frame {replay.frameIndex}/{replay.totalFrames}</span>
          <button onClick={replay.playing ? replay.pause : replay.play} style={{ padding: "2px 8px", borderRadius: 3, fontSize: 9, fontWeight: 700, cursor: "pointer", border: "1px solid #fbbf2460", background: "rgba(255,191,36,0.1)", color: "#fbbf24" }}>
            {replay.playing ? "⏸ PAUSE" : "▶ PLAY"}
          </button>
          {[1, 2, 5].map((s) => (
            <button key={s} onClick={() => replay.setSpeed(s)} style={{ padding: "2px 6px", borderRadius: 3, fontSize: 8, fontWeight: 700, cursor: "pointer", border: `1px solid ${replay.speed === s ? "#fbbf2480" : C.border}`, background: replay.speed === s ? "rgba(255,191,36,0.15)" : "transparent", color: replay.speed === s ? "#fbbf24" : C.muted }}>{s}x</button>
          ))}
          <input type="range" min={0} max={Math.max(0, replay.totalFrames - 1)} value={replay.frameIndex}
            onChange={(e) => replay.seek(Number(e.target.value))}
            style={{ flex: 1, accentColor: "#fbbf24", cursor: "pointer" }}
          />
          {replay.totalFrames === 0 && <span style={{ fontSize: 8, color: C.hostile }}>NO DATA — switch to LIVE first</span>}
        </div>
      )}

      <div ref={wrapRef} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 12, minHeight: 0, overflow: "hidden", position: "relative" }}>
        {/* 3D renderer */}
        {display.is3D && (
          <div style={{ position: "absolute", inset: 12, borderRadius: "50%", overflow: "hidden" }}>
            <Radar3D targets={displayTargets} maxRangeKm={rangeKm} />
          </div>
        )}
        {/* 2D canvas */}
        <canvas
          ref={canvasRef} width={size} height={size}
          onClick={(e) => { const id = hitTest(e); if (id) onLock(id); }}
          onMouseMove={(e) => setHoverId(hitTest(e))}
          onMouseLeave={() => setHoverId(null)}
          style={{ borderRadius: "50%", border: "1px solid rgba(0,229,255,0.25)", cursor: "crosshair", display: display.is3D ? "none" : "block", maxWidth: "100%", maxHeight: "100%", boxShadow: "0 0 40px rgba(0,229,255,0.12), 0 0 80px rgba(0,229,255,0.04)" }}
        />
      </div>
    </Panel>
  );
}




// ── TARGET LIST ───────────────────────────────────────────────────────────────
function TargetList({ targets, lockedTarget, onLock, rangeKm, onHide }: {
  targets: DroneTarget[]; lockedTarget: string | null; onLock: (id: string) => void;
  rangeKm: number; onHide?: () => void;
}) {
  const TH: React.CSSProperties = { padding: "5px 8px", fontSize: 8, fontWeight: 700, color: C.muted, textAlign: "left", letterSpacing: "0.5px", borderBottom: `1px solid ${C.border}`, background: "rgba(0,229,255,0.04)", position: "sticky", top: 0, zIndex: 2, whiteSpace: "nowrap" };
  const TD: React.CSSProperties = { padding: "5px 8px", fontSize: 10, color: C.text, borderBottom: `1px solid rgba(30,58,95,0.5)`, whiteSpace: "nowrap", fontFamily: "monospace" };

  return (
    <Panel style={{ height: "100%", overflow: "hidden" }}>
      <PanelHead title="TARGET LIST" accent={C.unknown}
        right={<span style={{ fontSize: 9, color: C.muted }}>{targets.length} within {rangeKm}km</span>}
        onHide={onHide}
      />
      <div style={{ flex: 1, overflowY: "auto", minHeight: 80 }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>{["ID", "TYPE", "RANGE", "BRG", "SPD", "ALT", "STATUS"].map((h) => <th key={h} style={TH}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {targets.length === 0 && <tr><td colSpan={7} style={{ ...TD, textAlign: "center", color: C.muted, padding: 20 }}>NO TARGETS WITHIN {rangeKm}km</td></tr>}
            {targets.map((t, i) => {
              const sc = STATUS_C[t.status] ?? C.muted;
              const tc = THREAT_C[t.threatLevel] ?? C.muted;
              const locked = t.id === lockedTarget;
              return (
                <tr key={t.id} onClick={() => onLock(t.id)} style={{ cursor: "pointer", background: locked ? "rgba(0,229,255,0.08)" : i % 2 === 0 ? "rgba(11,34,57,0.5)" : "transparent", outline: locked ? `1px solid ${C.cyan}40` : "none" }}>
                  <td style={{ ...TD, color: tc, fontWeight: 700 }}>{t.id}</td>
                  <td style={{ ...TD, color: t.classification.signalType === "DRONE" ? C.hostile : C.unknown }}>{t.classification.signalType}</td>
                  <td style={TD}>{t.distance.toFixed(1)}km</td>
                  <td style={TD}>{t.doa.toFixed(0)}°</td>
                  <td style={TD}>{t.speed.toFixed(0)}</td>
                  <td style={TD}>{t.altitude.toFixed(0)}m</td>
                  <td style={TD}><span style={{ fontSize: 8, fontWeight: 700, color: sc, background: sc + "18", border: `1px solid ${sc}30`, padding: "1px 5px", borderRadius: 3 }}>{t.status}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

// ── SYSTEM INFO ───────────────────────────────────────────────────────────────
function SystemInfo({ onHide }: { onHide?: () => void }) {
  const rows = [
    { l: "RADAR STATUS", v: "ACTIVE", c: C.friendly },
    { l: "ANTENNA", v: "ROTATING", c: C.cyan },
    { l: "TRANSMITTER", v: "ONLINE", c: C.friendly },
    { l: "RECEIVER", v: "ONLINE", c: C.friendly },
    { l: "POWER SUPPLY", v: "NOMINAL", c: C.friendly },
    { l: "TEMPERATURE", v: "31.4°C", c: C.friendly },
    { l: "WIND SPEED", v: "12 km/h", c: C.text },
    { l: "HUMIDITY", v: "58%", c: C.text },
  ];
  return (
    <Panel style={{ flex: 1, height: "100%" }}>
      <PanelHead title="SYSTEM INFO" accent={C.friendly} onHide={onHide} />
      <div style={{ padding: "12px 16px", flex: 1, overflowY: "auto" }}>
        {rows.map(({ l, v, c }) => (
          <div key={l} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 0", borderBottom: `1px solid rgba(30,58,95,0.4)` }}>
            <span style={{ fontSize: 11, color: C.muted }}>{l}</span>
            <span style={{ fontSize: 13, color: c, fontFamily: "monospace", fontWeight: 700 }}>{v}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

// ── SYSTEM HEALTH ─────────────────────────────────────────────────────────────
function SystemHealth({ onHide }: { onHide?: () => void }) {
  const [m, setM] = useState({ cpu: 0, memory: 0, disk: 0, network: 0 });
  const [error, setError] = useState(false);

  useEffect(() => {
    const API = (typeof window !== "undefined" && window.location.hostname !== "localhost")
      ? ""
      : "http://localhost:8000";

    const poll = async () => {
      try {
        const res = await fetch(`${API}/system/metrics/host`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json() as { cpu: number; memory: number; disk: number; network: number };
        setM({ cpu: data.cpu, memory: data.memory, disk: data.disk, network: data.network });
        setError(false);
      } catch {
        setError(true);
      }
    };

    poll();
    const id = setInterval(poll, 2000);
    return () => clearInterval(id);
  }, []);

  const metricColor = (v: number) =>
    v > 80 ? C.hostile : v > 50 ? C.unknown : C.friendly;

  const bars = [
    { l: "CPU", v: m.cpu, c: metricColor(m.cpu) },
    { l: "MEMORY", v: m.memory, c: metricColor(m.memory) },
    { l: "DISK", v: m.disk, c: metricColor(m.disk) },
    { l: "NETWORK", v: m.network, c: metricColor(m.network) },
  ];

  return (
    <Panel style={{ flex: 1, height: "100%" }}>
      <PanelHead title="SYSTEM HEALTH" accent={C.blue}
        right={error ? <span style={{ fontSize: 8, color: C.hostile }}>OFFLINE</span> : undefined}
        onHide={onHide}
      />
      <div style={{ padding: "12px 16px", flex: 1 }}>
        {bars.map(({ l, v, c }) => (
          <div key={l} style={{ marginBottom: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
              <span style={{ fontSize: 11, color: C.muted }}>{l}</span>
              <span style={{ fontSize: 13, color: c, fontFamily: "monospace", fontWeight: 700 }}>{v.toFixed(1)}%</span>
            </div>
            <div style={{ height: 6, borderRadius: 3, background: "#0d2a40", overflow: "hidden" }}>
              <div style={{ height: "100%", width: `${v}%`, borderRadius: 3, background: `linear-gradient(90deg,${c}80,${c})`, boxShadow: C.glow(c, 4), transition: "width 0.6s ease" }} />
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

// ── ALERTS ────────────────────────────────────────────────────────────────────
function AlertsPanel({ logs, onHide }: { logs: EventLog[]; onHide?: () => void }) {
  return (
    <Panel style={{ height: "100%", overflow: "hidden" }}>
      <PanelHead title="ALERTS" accent={C.hostile}
        right={<span style={{ fontSize: 8, color: C.muted }}>{logs.length} EVENTS</span>}
        onHide={onHide}
      />
      <div style={{ flex: 1, overflowY: "auto", minHeight: 80 }}>
        {logs.length === 0 && <div style={{ padding: 16, textAlign: "center", color: C.muted, fontSize: 10 }}>No alerts</div>}
        {logs.map((log) => {
          const col = ALERT_C[log.type] ?? C.muted;
          return (
            <div key={log.id} style={{ padding: "7px 12px", borderBottom: `1px solid rgba(30,58,95,0.4)`, display: "flex", gap: 8, alignItems: "flex-start" }}>
              <div style={{ width: 5, height: 5, borderRadius: "50%", background: col, boxShadow: C.glow(col, 4), marginTop: 4, flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 9, color: col, fontWeight: 700 }}>{log.type}</div>
                <div style={{ fontSize: 10, color: C.text, marginTop: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{log.message}</div>
              </div>
              <span style={{ fontSize: 8, color: C.muted, fontFamily: "monospace", flexShrink: 0 }}>{log.time}</span>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

// ── BOTTOM BAR ────────────────────────────────────────────────────────────────
interface DisplayState {
  grid: boolean; rings: boolean; tracks: boolean;
  weather: boolean; is3D: boolean; history: boolean;
}

function BottomBar({ display, onToggle }: {
  display: DisplayState;
  onToggle: (k: keyof DisplayState) => void;
}) {
  const LABELS: { key: keyof DisplayState; label: string }[] = [
    { key: "grid", label: "GRID" },
    { key: "rings", label: "RINGS" },
    { key: "tracks", label: "TRACKS" },
    { key: "weather", label: "WEATHER" },
    { key: "is3D", label: "3D VIEW" },
    { key: "history", label: "HISTORY" },
  ];
  return (
    <div style={{ gridColumn: "1 / -1", height: 44, display: "flex", alignItems: "center", padding: "0 20px", gap: 8, background: C.panel, borderTop: `1px solid ${C.border}` }}>
      <span style={{ fontSize: 9, color: C.muted, letterSpacing: "0.8px", marginRight: 8 }}>DISPLAY:</span>
      {LABELS.map(({ key, label }) => {
        const v = display[key];
        return (
          <button key={key} onClick={() => onToggle(key)} style={{ padding: "4px 12px", borderRadius: 4, fontSize: 9, fontWeight: 700, cursor: "pointer", border: `1px solid ${v ? C.cyan + "60" : C.border}`, background: v ? "rgba(0,229,255,0.1)" : "transparent", color: v ? C.cyan : C.muted, boxShadow: v ? C.glow(C.cyan, 3) : "none" }}>{label}</button>
        );
      })}
      <div style={{ marginLeft: "auto", display: "flex", gap: 12, alignItems: "center" }}>
        <span style={{ fontSize: 8, color: C.muted }}>COORD SYS: WGS-84</span>
        <span style={{ fontSize: 8, color: C.muted }}>DATUM: EGM96</span>
        <span style={{ fontSize: 8, color: C.friendly, fontWeight: 700 }}>● SYSTEM NOMINAL</span>
      </div>
    </div>
  );
}

// ── ROOT DASHBOARD ────────────────────────────────────────────────────────────
export default function AntiDroneDashboard() {
  return (
    <AdThemeProvider>
      <DashboardInner />
    </AdThemeProvider>
  );
}

function DashboardInner() {
  const { state, lockTarget, setMode, updateLastDataTimestamp } = useAntiDroneData();
  const { targets, threat, logs, lockedTarget, mode } = state;
  const { isDark } = useAdTheme();

  // ── Multi-radar selection + data fusion ──────────────────────────────────
  const {
    radars, selectedIds, selMode,
    toggleRadar, selectAll, clearAll, setMode: setRadarMode,
    mergedTargets, radarData,
  } = useMultiRadar(targets, mode, updateLastDataTimestamp);

    // ── Radar-only assets for the embedded map
  const [radarOnlyAssets, setRadarOnlyAssets] = useState<AssetRecord[]>([]);
  const [showToolbarBox, setShowToolbarBox] = useState(true);
  useEffect(() => {
    let cancelled = false;
    const loadRadarAssets = () => {
      getAssets()
        .then((res) => {
          if (cancelled) return;
          setRadarOnlyAssets(
            res.data.filter((a) => (a.type ?? "").toUpperCase() === "RADAR"),
          );
        })
        .catch(() => {
        });
    };
    loadRadarAssets();
    const id = setInterval(loadRadarAssets, 10000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);
  

  // ── Single source of truth for range filtering ────────────────────────────
  // mergedTargets replaces raw targets — only selected radars contribute
  const { filteredTargets, rangeKm, setRangeKm } = useRadarFilter(mergedTargets);

  // ── Display state (wired to bottom bar + radar rendering) ─────────────────
  const [display, setDisplay] = useState<DisplayState>({
    grid: true, rings: true, tracks: true,
    weather: false, is3D: false, history: false,
  });

  // ── TRACKS toggle: gate all target-dependent modules from one place ────────
  const visibleTargets = useMemo(() => {
    if (!display.tracks) return [];
    return filteredTargets;
  }, [filteredTargets, display.tracks]);

  // ── TRACKS toggle: filter tracking-related alerts ─────────────────────────
  const visibleLogs = useMemo(() => {
    if (!display.tracks) {
      return logs.filter((l) => !["DETECTION", "LOCK", "FUSION", "THREAT"].includes(l.type));
    }
    return logs;
  }, [logs, display.tracks]);

  const toggleDisplay = useCallback((key: keyof DisplayState) => {
    setDisplay((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      console.log(`[RADAR] ${key}:`, next[key]);
      if (key === "tracks") {
        console.log("Tracks enabled:", next.tracks);
      }
      return next;
    });
  }, []);

  const {
    panelVisibility,
    togglePanel,
    showAll,
    hideAll,
    resetDefaults,
    visibleCount,
    totalCount,
    allPanelsHidden,
  } = useRadarPanelVisibility();

  return (
    <div style={{
      width: "100%", height: "100%",
      flex: 1, minHeight: 0,
      display: "grid",
      gridTemplateColumns: allPanelsHidden ? "260px 1fr" : "260px 2.4fr 1.5fr",
      gridTemplateRows: "70px 1fr 44px",
      background: C.bg,
      fontFamily: "'Inter', 'Roboto Mono', system-ui, sans-serif",
      overflow: "hidden", color: C.text,
      gap: 0,
      transition: "grid-template-columns 0.3s ease",
    }}>
      {/* Row 1: Top bar (full width) */}
      <TopBar
        targets={visibleTargets}
        threat={threat}
        mode={mode}
        onMode={setMode}
        panelControlsSlot={
          <RadarPanelControls
            panelVisibility={panelVisibility}
            onToggle={togglePanel}
            onShowAll={showAll}
            onHideAll={hideAll}
            onResetDefaults={resetDefaults}
            visibleCount={visibleCount}
            totalCount={totalCount}
          />
        }
        alertsHidden={!panelVisibility.alerts}
        alertCount={visibleLogs.length}
      />

      {/* Row 2 Col 1: Control panel + Radar selector */}
      <ControlPanel radarSelectorSlot={
        <RadarSelector
          radars={radars}
          selectedIds={selectedIds}
          selMode={selMode}
          onToggle={toggleRadar}
          onSelectAll={selectAll}
          onClearAll={clearAll}
          onSetMode={setRadarMode}
          radarData={radarData}
        />
      } />

      {/* Row 2 Col 2: Multi-Radar Grid */}
      <RadarGrid
        selectedRadarIds={selectedIds}
        radars={radars}
        targets={visibleTargets}
        lockedTarget={lockedTarget}
        onLock={lockTarget}
        display={display}
        mode={mode}
        rangeKm={rangeKm}
        onRangeChange={setRangeKm}
        isDark={isDark}
        radarData={radarData}
      />

      {/* Row 2 Col 3: Right panel — all sections stacked, scrollable (hidden if all panels disabled) */}
      {!allPanelsHidden && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: 6, minHeight: 0, overflowY: "auto", overflowX: "hidden" }}>
          {/* Tactical Map — operator's MapView, radar-only assets + radar tracks */}
          {panelVisibility.map && (
            <Panel style={{ flexShrink: 0, height: 260, overflow: "hidden", borderRadius: 8 }}>
              <PanelHead title="TACTICAL MAP" accent={C.cyan} onHide={() => togglePanel("map")} />
              <div style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
                <MapView
                  assets={radarOnlyAssets}
                  radarTracks={visibleTargets}
                  mapHeight="100%"
                  initialShowAlerts={false}
                  initialShowSignals={false}
                />
              </div>
            </Panel>
          )}

          {/* Target List */}
          {panelVisibility.targetList && (
            <div style={{ flexShrink: 0, minHeight: 160, overflow: "hidden" }}>
              <TargetList
                targets={visibleTargets}
                lockedTarget={lockedTarget}
                onLock={lockTarget}
                rangeKm={rangeKm}
                onHide={() => togglePanel("targetList")}
              />
            </div>
          )}

          {/* Radar Telemetry Cards */}
          {panelVisibility.radarTelemetry && radars.length > 0 && (
            <Panel style={{ flexShrink: 0, minHeight: 100 }}>
              <PanelHead title="RADAR TELEMETRY" accent={C.cyan} onHide={() => togglePanel("radarTelemetry")} />
              <div style={{ padding: "8px 10px", display: "flex", flexDirection: "column", gap: 6 }}>
                {radars.map((r) => (
                  <RadarCard
                    key={r.id}
                    radar={r}
                    targets={radarData[r.id] ?? []}
                    isSelected={selectedIds.has(r.id)}
                    onSelect={() => toggleRadar(r.id)}
                  />
                ))}
              </div>
            </Panel>
          )}

          {/* System Info */}
          {panelVisibility.systemInfo && (
            <div style={{ flexShrink: 0, minHeight: 140, overflow: "hidden" }}>
              <SystemInfo onHide={() => togglePanel("systemInfo")} />
            </div>
          )}

          {/* System Health */}
          {panelVisibility.systemHealth && (
            <div style={{ flexShrink: 0, minHeight: 140, overflow: "hidden" }}>
              <SystemHealth onHide={() => togglePanel("systemHealth")} />
            </div>
          )}

          {/* Alerts */}
          {panelVisibility.alerts && (
            <div style={{ flexShrink: 0, minHeight: 160, overflow: "hidden" }}>
              <AlertsPanel logs={visibleLogs} onHide={() => togglePanel("alerts")} />
            </div>
          )}
        </div>
      )}

      {/* Row 3: Bottom bar (full width) */}
      <BottomBar display={display} onToggle={toggleDisplay} />

      <style>{`
        @keyframes tacBlink { 0%,100%{opacity:1} 50%{opacity:0.15} }
        *{box-sizing:border-box;}
        ::-webkit-scrollbar{width:4px;height:4px;}
        ::-webkit-scrollbar-track{background:var(--ad-bg);}
        ::-webkit-scrollbar-thumb{background:var(--ad-accent);border-radius:4px;}
        ::-webkit-scrollbar-thumb:hover{background:var(--ad-accent)cc;}
        button{transition:all 0.15s;}
        /* Smooth theme transition */
        *{transition:background-color 0.25s ease, border-color 0.25s ease, color 0.25s ease;}
        canvas,svg{transition:none !important;}
      `}</style>
    </div>
  );
}
