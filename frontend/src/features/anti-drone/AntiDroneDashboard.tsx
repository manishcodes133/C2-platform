import { getApiBaseUrl } from "../../api/endpoints";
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
import { useRadarFilter, formatRangeKm, STATUS_OPTIONS, type RangeFilterValue } from "./radar/useRadarFilter";
import { useMultiRadar, RADAR_COLORS, type NormalizedAlert, type RadarNode, getRadarDisplayName, isUuid } from "./radar/useMultiRadar";
import Radar3D from "./radar/Radar3D";
import Radar3DView from "./radar/Radar3DView";
import { useRadarHealth } from "./radar/useRadarHealth";
import RadarSelector from "./radar/RadarSelector";
import RadarGrid from "./radar/RadarGrid";
import { AdThemeProvider, useAdTheme } from "./AntiDroneThemeContext";
import RadarCard from "./radar/RadarCard";
import { RadarDetectionHistoryPanel } from "./radar/history/RadarDetectionHistoryPanel";
import { getRadarPpiTheme } from "./radar/radarThemeTokens";
import MapView from "../../components/MapView";
import { getAssets, type AssetRecord } from "../../api/assets";
import { Minus } from "lucide-react";
import RadarPanelControls from "./radar/RadarPanelControls";
import { useRadarPanelVisibility } from "./radar/useRadarPanelVisibility";
import type { RadarPanelVisibility } from "./radar/radarPanelTypes";
import RadarTopBar from "./radar/RadarTopBar";
import "./radar/radar-grid.css";

// ── Design tokens — driven by CSS variables so theme switch is instant ────────
const C = {
  bg: "var(--ad-bg)",
  panel: "var(--ad-panel)",
  panelAlt: "var(--ad-panel-alt)",
  border: "var(--ad-border)",
  borderSoft: "var(--ad-border-soft)",
  cyan: "var(--ad-accent)",
  blue: "#0284c7",
  text: "var(--ad-text)",
  muted: "var(--ad-text-muted)",
  dim: "var(--ad-text-dim)",
  friendly: "#10b981",
  unknown: "#f59e0b",
  hostile: "#ef4444",
  glow: (col: string, r = 8) => `0 0 ${r}px ${col}`,
};

const RANGE_OPTIONS = [5, 10, 15, 25, 50];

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
function Panel({ children, style, className }: { children: React.ReactNode; style?: React.CSSProperties; className?: string }) {
  return (
    <div className={className} style={{
      background: C.panel, border: `1px solid ${C.border}`, borderRadius: 8,
      display: "flex", flexDirection: "column", overflow: "hidden",
      boxShadow: "var(--ad-shadow, none)",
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
      padding: "8px 14px", borderBottom: `1px solid ${C.border}`,
      background: "var(--ad-header-bg, rgba(0,229,255,0.06))",
      display: "flex", alignItems: "center", gap: 9, flexShrink: 0,
      minHeight: 38,
    }}>
      <div style={{ width: 8, height: 8, borderRadius: "50%", background: a, boxShadow: C.glow(a, 6), flexShrink: 0 }} />
      <span style={{ fontSize: 13, fontWeight: 800, color: C.text, letterSpacing: "1px", textTransform: "uppercase" }}>{title}</span>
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
              width: 20,
              height: 20,
              padding: 0,
              background: "transparent",
              border: `1px solid ${C.border}`,
              borderRadius: 4,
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
            <Minus size={13} />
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
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
        <span style={{ fontSize: 11, color: C.muted, textTransform: "uppercase", letterSpacing: "0.5px", fontWeight: 700 }}>{label}</span>
        <span style={{ fontSize: 12, color: C.cyan, fontFamily: "'Roboto Mono', monospace", fontWeight: 700 }}>{value}{unit}</span>
      </div>
      <div style={{ position: "relative", height: 5, borderRadius: 3, background: "var(--ad-border-soft, #0d2a40)" }}>
        <div style={{ position: "absolute", left: 0, top: 0, height: "100%", width: `${pct}%`, borderRadius: 3, background: `linear-gradient(90deg,${C.blue},${C.cyan})`, boxShadow: C.glow(C.cyan, 4) }} />
        <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer", margin: 0 }} />
      </div>
    </div>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
      <span style={{ fontSize: 11, color: C.muted, letterSpacing: "0.4px", fontWeight: 600 }}>{label}</span>
      <div onClick={() => onChange(!value)} style={{
        width: 34, height: 18, borderRadius: 9, cursor: "pointer",
        background: value ? C.cyan : "var(--ad-border-soft, #0d2a40)", border: `1px solid ${value ? C.cyan : C.border}`,
        boxShadow: value ? C.glow(C.cyan, 6) : "none", position: "relative", transition: "all 0.2s",
      }}>
        <div style={{ position: "absolute", top: 2, left: value ? 18 : 2, width: 12, height: 12, borderRadius: "50%", background: value ? "var(--ad-panel, #061726)" : C.muted, transition: "left 0.2s" }} />
      </div>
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
      <div style={{ padding: "14px 16px", flex: 1, overflowY: "auto" }}>
        <div style={{ fontSize: 10, color: C.muted, letterSpacing: "1px", fontWeight: 700, marginBottom: 12, borderBottom: `1px solid ${C.border}`, paddingBottom: 6 }}>SIGNAL PARAMETERS</div>
        <NeonSlider label="GAIN" value={gain} min={0} max={100} unit="%" onChange={setGain} />
        <NeonSlider label="RANGE" value={range} min={1} max={250} unit=" km" onChange={setRange} />
        <NeonSlider label="FREQUENCY" value={freq} min={1} max={18} unit=" GHz" onChange={setFreq} />
        <NeonSlider label="SCAN SPEED" value={rpm} min={1} max={60} unit=" RPM" onChange={setRpm} />
        <NeonSlider label="BEAM WIDTH" value={beam} min={1} max={10} unit="°" onChange={setBeam} />
        <NeonSlider label="PULSE LEN" value={pulse} min={1} max={20} unit=" μs" onChange={setPulse} />

        <div style={{ fontSize: 10, color: C.muted, letterSpacing: "1px", fontWeight: 700, margin: "16px 0 12px", borderBottom: `1px solid ${C.border}`, paddingBottom: 6 }}>ADVANCED PROCESSING</div>
        <Toggle label="SIGNAL PROCESSING → ENHANCED" value={sigProc} onChange={setSigProc} />
        <Toggle label="NOISE FILTER → ADAPTIVE" value={noise} onChange={setNoise} />
        <Toggle label="CLUTTER SUPPRESSION" value={clutter} onChange={setClutter} />

        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 16 }}>
          {["AUTO CALIBRATION", "MANUAL TUNE", "SYSTEM DIAGNOSTICS"].map((btn) => (
            <button key={btn} style={{
              padding: "9px 0", borderRadius: 5, fontSize: 11, fontWeight: 700, cursor: "pointer",
              border: `1px solid ${C.border}`, background: "rgba(0,229,255,0.06)", color: C.cyan,
              letterSpacing: "0.5px",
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
  const { isDark } = useAdTheme();
  const ppiTheme = useMemo(() => getRadarPpiTheme(isDark, "#00e5ff"), [isDark]);
  const targetsRef = useRef<ScopeTarget[]>([]);

  const cfgRef = useRef({
    maxRangeKm: rangeKm, rings: [5, 10, 15], sweepDeg: 0, isDark, lockedId: lockedTarget,
    showGrid: true, showRings: true, showTracks: true, showWeather: false,
    theme: ppiTheme,
  });
  const [size, setSize] = useState(400);
  const [hoverId, setHoverId] = useState<string | null>(null);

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
      isDark,
      lockedId: hoverId ?? lockedTarget,
      showGrid: display.grid,
      showRings: display.rings,
      showTracks: display.tracks,
      showWeather: display.weather,
      theme: ppiTheme,
    };
  }, [rangeKm, hoverId, lockedTarget, display, isDark, ppiTheme]);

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
          style={{
            borderRadius: "50%",
            border: isDark ? "1px solid rgba(0,229,255,0.25)" : `1.5px solid ${ppiTheme.outerRing}`,
            background: ppiTheme.background,
            cursor: "crosshair",
            display: display.is3D ? "none" : "block",
            maxWidth: "100%",
            maxHeight: "100%",
            boxShadow: isDark
              ? "0 0 40px rgba(0,229,255,0.12), 0 0 80px rgba(0,229,255,0.04)"
              : "0 2px 12px rgba(0,40,80,0.08)",
          }}
        />
      </div>
    </Panel>
  );
}




// ── TARGET LIST ───────────────────────────────────────────────────────────────
const TargetList = React.memo(function TargetList({
  targets,
  totalCount,
  visibleCount,
  lockedTarget,
  onLock,
  rangeFilter,
  onRangeFilterChange,
  statusFilter,
  onStatusFilterChange,
  rangeOptions,
  radarMaxRangeKm,
  radars,
  onHide,
}: {
  targets: (DroneTarget & { radarId?: string; radarName?: string; raw_id?: string; elevation_deg?: number; speed_mps?: number })[];
  totalCount: number;
  visibleCount: number;
  lockedTarget: string | null;
  onLock: (id: string) => void;
  rangeFilter: RangeFilterValue;
  onRangeFilterChange: (val: RangeFilterValue) => void;
  statusFilter: string;
  onStatusFilterChange: (val: string) => void;
  rangeOptions: number[];
  radarMaxRangeKm: number;
  radars?: RadarNode[];
  onHide?: () => void;
}) {
  const TH: React.CSSProperties = {
    padding: "6px 8px",
    fontSize: 10,
    fontWeight: 800,
    color: C.text,
    textAlign: "left",
    letterSpacing: "0.6px",
    borderBottom: `1px solid ${C.border}`,
    background: "var(--ad-panel-alt, rgba(6,13,26,0.95))",
    position: "sticky",
    top: 0,
    zIndex: 2,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    textTransform: "uppercase",
  };
  const TD: React.CSSProperties = {
    padding: "6px 8px",
    fontSize: 11,
    color: C.text,
    borderBottom: `1px solid var(--ad-border-soft, rgba(30,58,95,0.4))`,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontFamily: "'Roboto Mono', monospace",
  };

  const isFiltered = rangeFilter !== "all" || statusFilter !== "ACTIVE_SURVEILLANCE";

  return (
    <Panel
      className="target-list-panel"
      style={{
        height: "100%",
        width: "100%",
        minHeight: 0,
        minWidth: 0,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        boxSizing: "border-box",
      }}
    >
      <div style={{ flex: "0 0 auto" }}>
        <PanelHead
          title="TARGET LIST"
          accent={C.unknown}
          right={
            <span style={{ fontSize: 11, color: C.cyan, fontWeight: 800, fontFamily: "'Roboto Mono', monospace" }}>
              {isFiltered ? `${visibleCount} / ${totalCount} TARGETS` : `${totalCount} TARGETS`}
            </span>
          }
          onHide={onHide}
        />
      </div>

      {/* Military/C2 Range & Status Filter Bar */}
      <div
        style={{
          flex: "0 0 auto",
          display: "flex",
          gap: 12,
          alignItems: "center",
          flexWrap: "wrap",
          padding: "6px 12px",
          background: "var(--ad-panel-alt, rgba(6,13,26,0.7))",
          borderBottom: `1px solid var(--ad-border-soft, rgba(30,58,95,0.5))`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontSize: 10, fontWeight: 800, color: C.muted, textTransform: "uppercase", letterSpacing: "0.5px" }}>
            RANGE:
          </span>
          <select
            value={rangeFilter}
            onChange={(e) => onRangeFilterChange(e.target.value === "all" ? "all" : Number(e.target.value))}
            style={{
              background: "var(--ad-panel, rgba(11,34,57,0.85))",
              color: C.cyan,
              border: `1px solid var(--ad-border, rgba(0,229,255,0.3))`,
              borderRadius: 4,
              padding: "3px 8px",
              fontSize: 11,
              fontWeight: 800,
              fontFamily: "'Roboto Mono', monospace",
              outline: "none",
              cursor: "pointer",
            }}
          >
            <option value="all">ALL (≤ {formatRangeKm(radarMaxRangeKm)})</option>
            {rangeOptions.map((r) => (
              <option key={r} value={r}>
                ≤ {formatRangeKm(r)}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontSize: 10, fontWeight: 800, color: C.muted, textTransform: "uppercase", letterSpacing: "0.5px" }}>
            STATUS:
          </span>
          <select
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
            style={{
              background: "var(--ad-panel, rgba(11,34,57,0.85))",
              color: C.text,
              border: `1px solid var(--ad-border, rgba(30,58,95,0.8))`,
              borderRadius: 4,
              padding: "3px 8px",
              fontSize: 11,
              fontWeight: 800,
              fontFamily: "'Roboto Mono', monospace",
              outline: "none",
              cursor: "pointer",
            }}
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div
        className="target-list-content"
        style={{
          flex: "1 1 0%",
          minHeight: 0,
          minWidth: 0,
          overflowY: "auto",
          overflowX: "auto",
        }}
      >
        <table
          className="target-list-table"
          style={{
            width: "100%",
            minWidth: "100%",
            tableLayout: "fixed",
            borderCollapse: "collapse",
          }}
        >
          <colgroup>
            <col style={{ width: "17%" }} />
            <col style={{ width: "15%" }} />
            <col style={{ width: "12%" }} />
            <col style={{ width: "10%" }} />
            <col style={{ width: "8%" }} />
            <col style={{ width: "8%" }} />
            <col style={{ width: "11%" }} />
            <col style={{ width: "8%" }} />
            <col style={{ width: "11%" }} />
          </colgroup>
          <thead>
            <tr>
              {["TARGET ID", "RADAR", "CLASS", "RANGE", "AZIMUTH", "ELEVATION", "SPEED", "HEADING", "STATUS"].map((h) => (
                <th key={h} style={TH} title={h}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {targets.length === 0 ? (
              <tr>
                <td colSpan={9} style={{ ...TD, textAlign: "center", color: C.muted, padding: "32px 16px" }}>
                  <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: "0.5px", color: C.muted }}>
                    No matching targets detected.
                  </div>
                  <div style={{ fontSize: 11, opacity: 0.8, marginTop: 4, color: C.muted }}>
                    {totalCount > 0 ? "Adjust range or status filter above." : "Waiting for radar telemetry data..."}
                  </div>
                </td>
              </tr>
            ) : (
              targets.map((t, i) => {
                const sc = STATUS_C[t.status] ?? (t.status === "DETECTED" ? C.unknown : t.status === "OUT_OF_RANGE" ? "#FF8C00" : C.muted);
                const tc = THREAT_C[t.threatLevel] ?? C.muted;
                const effectiveId = t.trackId || t.id;
                const locked = effectiveId === lockedTarget || t.id === lockedTarget;
                const classification = t.classification?.signalType || "UNKNOWN";
                const matchedRadar = radars?.find((r) => r.id === t.radarId || r.name === t.radarName || r.id === t.radarName);
                const radarDisplayName = getRadarDisplayName(matchedRadar?.name || t.radarName);
                const targetDisplayId = t.displayId || t.raw_id || t.id;

                return (
                  <tr
                    key={effectiveId}
                    onClick={() => onLock(effectiveId)}
                    style={{
                      cursor: "pointer",
                      background: locked
                        ? "rgba(0,229,255,0.16)"
                        : i % 2 === 0
                        ? "var(--ad-row-alt, rgba(11,34,57,0.4))"
                        : "transparent",
                      outline: locked ? `1px solid ${C.cyan}` : "none",
                      transition: "background 0.15s ease",
                    }}
                  >
                    <td style={{ ...TD, color: tc, fontWeight: 900 }} title={String(targetDisplayId)}>{targetDisplayId}</td>
                    <td style={{ ...TD, color: C.cyan, fontWeight: 700 }} title={radarDisplayName}>{radarDisplayName}</td>
                    <td
                      style={{
                        ...TD,
                        color: classification === "DRONE" ? C.hostile : classification === "UNKNOWN" ? C.unknown : C.friendly,
                        fontWeight: 800,
                      }}
                      title={classification}
                    >
                      {classification}
                    </td>
                    <td style={{ ...TD, fontWeight: 800, color: C.text }} title={formatRangeKm(t.distance)}>{formatRangeKm(t.distance)}</td>
                    <td style={{ ...TD, fontWeight: 600 }} title={`${t.doa.toFixed(1)}°`}>{t.doa.toFixed(1)}°</td>
                    <td style={{ ...TD, fontWeight: 600 }} title={`${(t.elevation_deg ?? 0).toFixed(1)}°`}>{(t.elevation_deg ?? 0).toFixed(1)}°</td>
                    <td style={{ ...TD, fontWeight: 600 }} title={`${t.speed.toFixed(1)} km/h`}>{t.speed.toFixed(1)} km/h</td>
                    <td style={{ ...TD, fontWeight: 600 }} title={`${t.heading.toFixed(1)}°`}>{t.heading.toFixed(1)}°</td>
                    <td style={TD} title={t.status}>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 800,
                          color: sc,
                          background: `${sc}18`,
                          border: `1px solid ${sc}50`,
                          padding: "2px 7px",
                          borderRadius: 4,
                          textTransform: "uppercase",
                          letterSpacing: "0.5px",
                        }}
                      >
                        ● {t.status}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  );
});

// ── RADAR TELEMETRY SECTION ──────────────────────────────────────────────────
const RadarTelemetrySection = React.memo(function RadarTelemetrySection({
  radars,
  radarData,
  selectedIds,
  toggleRadar,
  onHide,
}: {
  radars: RadarNode[];
  radarData: Record<string, DroneTarget[]>;
  selectedIds: Set<string>;
  toggleRadar: (id: string) => void;
  onHide?: () => void;
}) {
  return (
    <Panel
      className="radar-telemetry-panel"
      style={{
        height: "100%",
        width: "100%",
        minHeight: 0,
        minWidth: 0,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        boxSizing: "border-box",
      }}
    >
      <div style={{ flex: "0 0 auto" }}>
        <PanelHead
          title="RADAR TELEMETRY"
          accent={C.cyan}
          right={
            <span style={{ fontSize: 11, color: C.cyan, fontWeight: 800, fontFamily: "'Roboto Mono', monospace" }}>
              {radars.length} {radars.length === 1 ? "RADAR" : "RADARS"}
            </span>
          }
          onHide={onHide}
        />
      </div>

      <div
        className="radar-telemetry-content"
        style={{
          flex: "1 1 0%",
          minHeight: 0,
          minWidth: 0,
          overflowY: "auto",
          overflowX: "hidden",
          padding: "8px 10px",
          display: "flex",
          flexDirection: "column",
          gap: 6,
        }}
      >
        {radars.length === 0 ? (
          <div style={{ padding: "24px 16px", textAlign: "center", color: C.muted }}>
            <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: "0.5px" }}>
              No radar telemetry available.
            </div>
            <div style={{ fontSize: 11, opacity: 0.8, marginTop: 4 }}>
              Connecting to radar TCP endpoints...
            </div>
          </div>
        ) : (
          radars.map((r) => (
            <RadarCard
              key={r.id}
              radar={r}
              targets={radarData[r.id] ?? radarData[r.name] ?? []}
              isSelected={selectedIds.has(r.id)}
              onSelect={() => toggleRadar(r.id)}
            />
          ))
        )}
      </div>
    </Panel>
  );
});

// Helper to determine right column grid track rows based on panel visibility
function getRightColumnGridRows(vis: RadarPanelVisibility): string {
  const hasTargetList = vis.targetList;
  const hasTelemetry = vis.radarTelemetry;
  const hasMap = vis.map;
  const hasSysInfo = vis.systemInfo;
  const hasSysHealth = vis.systemHealth;
  const hasAlerts = vis.alerts;

  // Standard case: Only Target List & Telemetry (exact requirement from specification)
  if (hasTargetList && hasTelemetry && !hasMap && !hasSysInfo && !hasSysHealth && !hasAlerts) {
    return "minmax(0, 1fr) minmax(180px, 30%)";
  }

  // If only Target List
  if (hasTargetList && !hasTelemetry && !hasMap && !hasSysInfo && !hasSysHealth && !hasAlerts) {
    return "minmax(0, 1fr)";
  }

  // If only Telemetry
  if (!hasTargetList && hasTelemetry && !hasMap && !hasSysInfo && !hasSysHealth && !hasAlerts) {
    return "minmax(0, 1fr)";
  }

  // If secondary panels are enabled along with Target List & Telemetry
  const rows: string[] = [];
  if (hasTargetList) rows.push("minmax(0, 1fr)");
  if (hasTelemetry) rows.push("minmax(180px, 28%)");
  if (hasMap) rows.push("minmax(180px, 220px)");
  if (hasSysInfo) rows.push("minmax(130px, 140px)");
  if (hasSysHealth) rows.push("minmax(130px, 140px)");
  if (hasAlerts) rows.push("minmax(140px, 160px)");

  return rows.length > 0 ? rows.join(" ") : "1fr";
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
          <div key={l} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 0", borderBottom: `1px solid var(--ad-border-soft, rgba(30,58,95,0.3))` }}>
            <span style={{ fontSize: 11, color: C.muted, textTransform: "uppercase", letterSpacing: "0.5px", fontWeight: 700 }}>{l}</span>
            <span style={{ fontSize: 13, color: c, fontFamily: "'Roboto Mono', monospace", fontWeight: 800 }}>{v}</span>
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
    const API = getApiBaseUrl();

    const poll = async () => {
      try {
        const res = await fetch(`${API}/system/metrics/host`, { credentials: "include" });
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
        right={error ? <span style={{ fontSize: 10, fontWeight: 800, color: C.hostile, fontFamily: "'Roboto Mono', monospace" }}>OFFLINE</span> : undefined}
        onHide={onHide}
      />
      <div style={{ padding: "14px 16px", flex: 1 }}>
        {bars.map(({ l, v, c }) => (
          <div key={l} style={{ marginBottom: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
              <span style={{ fontSize: 11, color: C.muted, fontWeight: 700, letterSpacing: "0.5px" }}>{l}</span>
              <span style={{ fontSize: 13, color: c, fontFamily: "'Roboto Mono', monospace", fontWeight: 800 }}>{v.toFixed(1)}%</span>
            </div>
            <div style={{ height: 7, borderRadius: 3, background: "var(--ad-border-soft, #0d2a40)", overflow: "hidden" }}>
              <div style={{ height: "100%", width: `${v}%`, borderRadius: 3, background: `linear-gradient(90deg,${c}80,${c})`, boxShadow: C.glow(c, 4), transition: "width 0.6s ease" }} />
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

// ── ALERTS ────────────────────────────────────────────────────────────────────
function AlertsPanel({
  alerts = [],
  logs = [],
  onAcknowledge,
  onHide,
}: {
  alerts?: NormalizedAlert[];
  logs?: EventLog[];
  onAcknowledge?: (id: string) => void;
  onHide?: () => void;
}) {
  const combinedAlerts = useMemo(() => {
    const list: (NormalizedAlert | (EventLog & { isLegacy?: boolean }))[] = [...alerts];
    if (list.length === 0 && logs.length > 0) {
      logs.forEach((l) => list.push({ ...l, isLegacy: true }));
    }
    return list;
  }, [alerts, logs]);

  const SEV_COLOR: Record<string, string> = {
    CRITICAL: C.hostile,
    HIGH: "#FF8C00",
    MEDIUM: C.unknown,
    LOW: C.cyan,
    INFO: C.blue,
  };

  return (
    <Panel style={{ height: "100%", overflow: "hidden" }}>
      <PanelHead
        title="ALERTS"
        accent={C.hostile}
        right={
          <span style={{ fontSize: 11, color: combinedAlerts.length > 0 ? C.hostile : C.muted, fontWeight: 800, fontFamily: "'Roboto Mono', monospace" }}>
            {combinedAlerts.length} ALERTS
          </span>
        }
        onHide={onHide}
      />
      <div style={{ flex: 1, overflowY: "auto", minHeight: 90 }}>
        {combinedAlerts.length === 0 ? (
          <div style={{ padding: "32px 16px", textAlign: "center", color: C.muted }}>
            <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: "0.5px" }}>No active alerts.</div>
            <div style={{ fontSize: 11, opacity: 0.8, marginTop: 4 }}>System surveillance monitoring active...</div>
          </div>
        ) : (
          combinedAlerts.map((item) => {
            const isNorm = "alert_id" in item;
            const id = isNorm ? item.alert_id : item.id;
            const sev = isNorm ? item.severity : "HIGH";
            const col = SEV_COLOR[sev] ?? C.hostile;
            const msg = isNorm ? item.message : item.message;
            const timeStr = isNorm
              ? new Date(item.timestamp).toLocaleTimeString()
              : item.time;
            const ack = isNorm ? item.acknowledged : false;
            const rName = isNorm ? item.radar_name : undefined;
            const tgtId = isNorm ? item.target_id : (item as any).targetId;
            const rngKm = isNorm ? item.data?.range_km : undefined;
            const azDeg = isNorm ? item.data?.azimuth_deg : undefined;

            return (
              <div
                key={id}
                style={{
                  padding: "10px 14px",
                  borderBottom: `1px solid var(--ad-border-soft, rgba(30,58,95,0.4))`,
                  display: "flex",
                  gap: 12,
                  alignItems: "flex-start",
                  background: ack ? "var(--ad-row-alt, rgba(11,34,57,0.2))" : "rgba(255,59,59,0.06)",
                  transition: "background 0.2s",
                }}
              >
                <div
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: col,
                    boxShadow: C.glow(col, 6),
                    marginTop: 4,
                    flexShrink: 0,
                  }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "space-between" }}>
                    <span style={{ fontSize: 11, color: col, fontWeight: 800, letterSpacing: "0.6px", textTransform: "uppercase" }}>
                      ● {sev} {isNorm ? `— ${item.alert_type}` : ""}
                    </span>
                    <span style={{ fontSize: 10, color: C.muted, fontFamily: "'Roboto Mono', monospace", fontWeight: 600 }}>{timeStr}</span>
                  </div>
                  <div style={{ fontSize: 12, color: C.text, marginTop: 3, fontWeight: 700, lineHeight: 1.3 }}>{msg}</div>
                  {(rName || tgtId || rngKm !== undefined || azDeg !== undefined) && (
                    <div style={{ fontSize: 10, color: C.muted, marginTop: 4, fontFamily: "'Roboto Mono', monospace", display: "flex", gap: 10, flexWrap: "wrap", fontWeight: 600 }}>
                      {rName && <span>Radar: <strong style={{ color: C.cyan }}>{rName}</strong></span>}
                      {tgtId && <span>Target: <strong style={{ color: C.text }}>{tgtId}</strong></span>}
                      {rngKm !== undefined && <span>Range: {rngKm} km</span>}
                      {azDeg !== undefined && <span>Azimuth: {azDeg}°</span>}
                    </div>
                  )}
                </div>
                {isNorm && onAcknowledge && (
                  <button
                    onClick={() => onAcknowledge(item.alert_id)}
                    disabled={ack}
                    style={{
                      padding: "3px 8px",
                      borderRadius: 4,
                      fontSize: 10,
                      fontWeight: 800,
                      cursor: ack ? "default" : "pointer",
                      border: `1px solid ${ack ? C.border : col}`,
                      background: ack ? "transparent" : `${col}25`,
                      color: ack ? C.muted : col,
                      flexShrink: 0,
                      letterSpacing: "0.5px",
                    }}
                  >
                    {ack ? "ACK'D" : "ACK"}
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </Panel>
  );
}

// ── BOTTOM BAR ────────────────────────────────────────────────────────────────
interface DisplayState {
  grid: boolean; rings: boolean; tracks: boolean;
  weather: boolean; is3D: boolean; history: boolean;
}

function BottomBar({ display, onToggle, wsStatus }: {
  display: DisplayState;
  onToggle: (k: keyof DisplayState) => void;
  wsStatus?: string;
}) {
  const LABELS: { key: keyof DisplayState; label: string }[] = [
    { key: "grid", label: "GRID" },
    { key: "rings", label: "RINGS" },
    { key: "tracks", label: "TRACKS" },
    { key: "weather", label: "WEATHER" },
    { key: "is3D", label: "3D VIEW" },
    { key: "history", label: "HISTORY" },
  ];
  const isConn = wsStatus === "connected";
  const statusColor = isConn ? C.friendly : wsStatus === "connecting" ? "#f59e0b" : C.muted;
  const statusText = isConn ? "LIVE CONNECTION: CONNECTED" : wsStatus === "connecting" ? "LIVE CONNECTION: CONNECTING" : "LIVE CONNECTION: DISCONNECTED";

  return (
    <div style={{ gridColumn: "1 / -1", height: 44, display: "flex", alignItems: "center", padding: "0 20px", gap: 8, background: C.panel, borderTop: `1px solid ${C.border}` }}>
      <span style={{ fontSize: 11, color: C.muted, letterSpacing: "0.8px", marginRight: 8, fontWeight: 800 }}>DISPLAY:</span>
      {LABELS.map(({ key, label }) => {
        const v = display[key];
        return (
          <button key={key} onClick={() => onToggle(key)} style={{ padding: "5px 12px", borderRadius: 4, fontSize: 11, fontWeight: 800, cursor: "pointer", border: `1px solid ${v ? C.cyan + "80" : C.border}`, background: v ? "var(--ad-header-bg, rgba(0,229,255,0.12))" : "transparent", color: v ? C.cyan : C.muted, boxShadow: v ? C.glow(C.cyan, 3) : "none" }}>{label}</button>
        );
      })}
      <div style={{ marginLeft: "auto", display: "flex", gap: 14, alignItems: "center" }}>
        <span style={{ fontSize: 10, color: C.muted, fontFamily: "'Roboto Mono', monospace", fontWeight: 600 }}>COORD: WGS-84</span>
        <span style={{ fontSize: 10, color: C.muted, fontFamily: "'Roboto Mono', monospace", fontWeight: 600 }}>DATUM: EGM96</span>
        <span style={{ fontSize: 11, color: statusColor, fontWeight: 800, letterSpacing: "0.5px" }}>● {statusText}</span>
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
    mergedTargets, radarData, alerts, acknowledgeAlert,
    pageStatus, multiRadarStatus,
  } = useMultiRadar(targets, mode, updateLastDataTimestamp);

  // ── Radar-only assets for the embedded map
  const [radarOnlyAssets, setRadarOnlyAssets] = useState<AssetRecord[]>([]);
  useEffect(() => {
    let cancelled = false;
    const loadRadarAssets = () => {
      getAssets()
        .then((res) => {
          if (cancelled) return;
          setRadarOnlyAssets(
            res.data
              .filter((a) => (a.type ?? "").toUpperCase() === "RADAR")
              .map((a) => ({
                ...a,
                range_m: a.circle_range_km ? a.circle_range_km * 1000 : (a.range_m ?? 50000),
                circle_range_km: a.circle_range_km ?? ((a.range_m ?? 50000) / 1000),
              })),
          );
        })
        .catch(() => {});
    };
    loadRadarAssets();
    const id = setInterval(loadRadarAssets, 10000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  // ── Calculate active radar detection range (authoritative single source of truth)
  const activeRadarMaxRangeKm = useMemo(() => {
    const currentRadars = radars;
    const activeRadars = selMode === "ALL"
      ? currentRadars
      : currentRadars.filter((r) => selectedIds.has(r.id) || selectedIds.has(r.name));
    if (activeRadars.length === 1 && activeRadars[0].circle_range_km) {
      return activeRadars[0].circle_range_km;
    }
    if (activeRadars.length > 1) {
      const ranges = activeRadars.map((r) => r.circle_range_km || 50.0);
      return Math.max(...ranges);
    }
    return 50.0;
  }, [radars, selectedIds, selMode]);

  // ── Single source of truth for range & status filtering ────────────────────
  const {
    filteredTargets,
    rangeFilter,
    setRangeFilter,
    statusFilter,
    setStatusFilter,
    rangeOptions,
    totalCount,
    visibleCount,
    rangeKm,
    setRangeKm,
  } = useRadarFilter(mergedTargets, activeRadarMaxRangeKm);

  // ── Display state (wired to bottom bar + radar rendering) ─────────────────
  const [display, setDisplay] = useState<DisplayState>({
    grid: true, rings: true, tracks: true,
    weather: false, is3D: false, history: false,
  });
  const [historyViewMode, setHistoryViewMode] = useState<"split" | "full">("split");
  const [hasOpened3DOnce, setHasOpened3DOnce] = useState(display.is3D);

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

  const unackAlertCount = useMemo(() => {
    if (alerts && alerts.length > 0) {
      return alerts.filter((a) => !a.acknowledged).length;
    }
    return visibleLogs.length;
  }, [alerts, visibleLogs]);

  const toggleDisplay = useCallback((key: keyof DisplayState) => {
    setDisplay((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (key === "is3D" && next.is3D) {
        setHasOpened3DOnce(true);
      }
      console.log(`[RADAR] ${key}:`, next[key]);
      return next;
    });
  }, []);

  const {
    panelVisibility,
    togglePanel,
    showAll,
    hideAll,
    resetDefaults,
    visibleCount: visPanelCount,
    totalCount: totPanelCount,
    allPanelsHidden,
  } = useRadarPanelVisibility();

  return (
    <div
      className={allPanelsHidden ? "radar-dashboard-grid radar-dashboard-grid--all-hidden" : "radar-dashboard-grid"}
      style={{
        width: "100%", height: "100%",
        flex: "1 1 0%", minHeight: 0, minWidth: 0,
        display: "grid",
        gridTemplateColumns: allPanelsHidden ? "var(--radar-left-sidebar-width, 250px) minmax(0, 1fr)" : "var(--radar-left-sidebar-width, 250px) minmax(0, 1fr) var(--radar-right-sidebar-width, clamp(420px, 29vw, 560px))",
        gridTemplateRows: "70px minmax(0, 1fr) 44px",
        background: C.bg,
        fontFamily: "'Inter', 'Roboto Mono', system-ui, sans-serif",
        overflow: "hidden", color: C.text,
        gap: 0,
        boxSizing: "border-box",
        transition: "grid-template-columns 0.3s ease",
      }}
    >
      {/* Row 1: Military-Grade C2 Radar Command Top Bar (full width) */}
      <RadarTopBar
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
            visibleCount={visPanelCount}
            totalCount={totPanelCount}
          />
        }
        alertsHidden={!panelVisibility.alerts}
        alertCount={unackAlertCount}
        radars={radars}
        multiRadarStatus={multiRadarStatus}
        onOpenAlerts={() => {
          if (!panelVisibility.alerts) togglePanel("alerts");
        }}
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

      {/* Row 2 Col 2: Multi-Radar Grid & Detection History Panel */}
      <div
        className="radar-center-column"
        style={{
          display: "flex",
          flexDirection: "column",
          height: "100%",
          minHeight: 0,
          minWidth: 0,
          overflow: "hidden",
          gap: display.history ? 8 : 0,
          padding: display.history ? 8 : 0,
          boxSizing: "border-box",
        }}
      >
        {(!display.history || historyViewMode === "split") && (
          <div
            style={{
              flex: display.history ? "0 0 clamp(240px, 36vh, 360px)" : "1 1 0%",
              minHeight: display.history ? 220 : 0,
              minWidth: 0,
              width: "100%",
              height: display.history ? undefined : "100%",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              transition: "all 0.25s ease",
            }}
          >
            {/* 3D Situational Awareness View */}
            {hasOpened3DOnce && (
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  display: display.is3D ? "flex" : "none",
                  flexDirection: "column",
                  minHeight: 0,
                  minWidth: 0,
                  overflow: "hidden",
                }}
              >
                <Radar3DView
                  isActive={display.is3D}
                  selectedRadarIds={selectedIds}
                  radars={radars}
                  targets={visibleTargets}
                  lockedTarget={lockedTarget}
                  onLock={(id) => { if (id !== null) lockTarget(id); }}
                  display={display}
                  mode={mode}
                  rangeKm={rangeKm}
                  onRangeChange={setRangeKm}
                  isDark={isDark}
                  radarData={radarData}
                  wsStatus={multiRadarStatus}
                />
              </div>
            )}

            {/* 2D Multi-Radar Grid View */}
            <div
              style={{
                width: "100%",
                height: "100%",
                display: !display.is3D ? "flex" : "none",
                flexDirection: "column",
                minHeight: 0,
                minWidth: 0,
                overflow: "hidden",
              }}
            >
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
                pageStatus={pageStatus}
              />
            </div>
          </div>
        )}

        {display.history && (
          <div
            style={{
              flex: "1 1 0%",
              minHeight: 0,
              minWidth: 0,
              overflow: "hidden",
              transition: "all 0.25s ease",
            }}
          >
            <RadarDetectionHistoryPanel
              onClose={() => toggleDisplay("history")}
              isDark={isDark}
              radars={radars.map((r) => ({ id: r.id, name: r.name }))}
              viewMode={historyViewMode}
              onToggleViewMode={() =>
                setHistoryViewMode((m) => (m === "split" ? "full" : "split"))
              }
            />
          </div>
        )}
      </div>

      {/* Row 2 Col 3: Right panel — Target List on top, Radar Telemetry below it (hidden if all panels disabled) */}
      {!allPanelsHidden && (
        <div
          className="radar-right-column radar-right-sidebar"
          style={{
            display: "grid",
            gridTemplateRows: getRightColumnGridRows(panelVisibility),
            minWidth: 0,
            minHeight: 0,
            height: "100%",
            overflow: "hidden",
            boxSizing: "border-box",
            gap: 8,
            padding: 8,
          }}
        >
          {/* Target List (Primary Top Panel) */}
          {panelVisibility.targetList && (
            <div className="target-list-panel" style={{ minWidth: 0, minHeight: 0, height: "100%", overflow: "hidden", boxSizing: "border-box" }}>
              <TargetList
                targets={visibleTargets}
                totalCount={totalCount}
                visibleCount={visibleCount}
                lockedTarget={lockedTarget}
                onLock={lockTarget}
                rangeFilter={rangeFilter}
                onRangeFilterChange={setRangeFilter}
                statusFilter={statusFilter}
                onStatusFilterChange={setStatusFilter}
                rangeOptions={rangeOptions}
                radarMaxRangeKm={activeRadarMaxRangeKm}
                radars={radars}
                onHide={() => togglePanel("targetList")}
              />
            </div>
          )}

          {/* Radar Telemetry (Primary Bottom Panel) */}
          {panelVisibility.radarTelemetry && (
            <div className="radar-telemetry-panel" style={{ minWidth: 0, minHeight: 0, height: "100%", overflow: "hidden", boxSizing: "border-box" }}>
              <RadarTelemetrySection
                radars={radars}
                radarData={radarData}
                selectedIds={selectedIds}
                toggleRadar={toggleRadar}
                onHide={() => togglePanel("radarTelemetry")}
              />
            </div>
          )}

          {/* Tactical Map — operator's MapView (Optional secondary panel) */}
          {panelVisibility.map && (
            <div style={{ minWidth: 0, minHeight: 0, height: "100%", overflow: "hidden", boxSizing: "border-box" }}>
              <Panel style={{ height: "100%", overflow: "hidden", borderRadius: 8 }}>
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
            </div>
          )}

          {/* System Info (Optional secondary panel) */}
          {panelVisibility.systemInfo && (
            <div style={{ minWidth: 0, minHeight: 0, height: "100%", overflow: "hidden", boxSizing: "border-box" }}>
              <SystemInfo onHide={() => togglePanel("systemInfo")} />
            </div>
          )}

          {/* System Health (Optional secondary panel) */}
          {panelVisibility.systemHealth && (
            <div style={{ minWidth: 0, minHeight: 0, height: "100%", overflow: "hidden", boxSizing: "border-box" }}>
              <SystemHealth onHide={() => togglePanel("systemHealth")} />
            </div>
          )}

          {/* Alerts (Optional secondary panel) */}
          {panelVisibility.alerts && (
            <div style={{ minWidth: 0, minHeight: 0, height: "100%", overflow: "hidden", boxSizing: "border-box" }}>
              <AlertsPanel alerts={alerts} logs={visibleLogs} onAcknowledge={acknowledgeAlert} onHide={() => togglePanel("alerts")} />
            </div>
          )}
        </div>
      )}

      {/* Row 3: Bottom bar (full width) */}
      <BottomBar display={display} onToggle={toggleDisplay} wsStatus={multiRadarStatus} />

      <style>{`
        @keyframes tacBlink { 0%,100%{opacity:1} 50%{opacity:0.15} }
        *{box-sizing:border-box;}
        ::-webkit-scrollbar{width:5px;height:5px;}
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
