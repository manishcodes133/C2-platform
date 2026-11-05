/**
 * TacticalRadarDashboard — Military-grade C2 Radar Interface
 * Full-screen, no-scroll, 12-column grid layout
 * Real-time WebSocket data, Canvas radar scope, neon military theme
 */
import React, {
  useCallback, useEffect, useMemo, useRef, useState,
} from "react";
import { useAntiDroneData, type DroneTarget } from "../useAntiDroneData";
import { drawRadarScope, type ScopeTarget } from "../radar/RadarCanvas";
import { useAdTheme } from "../AntiDroneThemeContext";
import { getRadarPpiTheme } from "../radar/radarThemeTokens";

// ── Design tokens ─────────────────────────────────────────────────────────────
const T = {
  bg: "#061726",
  panel: "#0B2239",
  border: "#1E3A5F",
  cyan: "#00E5FF",
  blue: "#007BFF",
  text: "#CDEEFF",
  muted: "#4A7A9B",
  friendly: "#00FF9C",
  unknown: "#FFD700",
  hostile: "#FF3B3B",
  glow: (c: string, r = 8) => `0 0 ${r}px ${c}`,
};

const THREAT_COLOR: Record<string, string> = {
  LOW: T.friendly, MEDIUM: T.unknown, HIGH: "#FF8C00", CRITICAL: T.hostile,
};
const STATUS_COLOR: Record<string, string> = {
  TRACKING: T.friendly, LOCKED: T.hostile, NEUTRALIZED: "#a78bfa", MONITOR: T.unknown,
};

// ── Helpers ───────────────────────────────────────────────────────────────────
const BASE_LAT = 12.9716;
const BASE_LON = 77.5946;
const SWEEP_DEG_PER_MS = 360 / 4000;

function toScope(t: DroneTarget, maxKm: number): ScopeTarget {
  const dLat = t.lat - BASE_LAT;
  const dLon = t.lon - BASE_LON;
  const az = ((Math.atan2(dLon, dLat) * 180 / Math.PI) + 360) % 360;
  const trail: [number, number][] = t.path.slice(-12).map(([la, lo]) => {
    const dl = la - BASE_LAT; const dn = lo - BASE_LON;
    return [((Math.atan2(dn, dl) * 180 / Math.PI) + 360) % 360,
    Math.sqrt(dl ** 2 + dn ** 2) / 0.009];
  });
  return {
    id: t.id, distKm: t.distance, azimuthDeg: az,
    speedKmh: t.speed, heading: t.heading, altitude: t.altitude,
    confidence: t.confidence, threatLevel: t.threatLevel,
    status: t.status, signalDbm: t.signalDbm, sources: t.sources,
    trail, jammed: t.jammed,
  };
}

function useUtcClock() {
  const [ts, setTs] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setTs(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return ts;
}

function pad2(n: number) { return String(n).padStart(2, "0"); }
function utcStr(d: Date) {
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())} UTC`;
}
function dateStr(d: Date) {
  return d.toUTCString().slice(0, 16);
}

// ── Sub-components ────────────────────────────────────────────────────────────

/** Neon slider */
function NeonSlider({ label, value, min, max, unit, onChange }: {
  label: string; value: number; min: number; max: number; unit: string;
  onChange: (v: number) => void;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
        <span style={{ fontSize: 9, color: T.muted, letterSpacing: "0.5px" }}>{label}</span>
        <span style={{ fontSize: 9, color: T.cyan, fontFamily: "monospace", fontWeight: 700 }}>
          {value}{unit}
        </span>
      </div>
      <div style={{ position: "relative", height: 4, borderRadius: 2, background: "#0d2a40" }}>
        <div style={{
          position: "absolute", left: 0, top: 0, height: "100%",
          width: `${pct}%`, borderRadius: 2,
          background: `linear-gradient(90deg, ${T.blue}, ${T.cyan})`,
          boxShadow: T.glow(T.cyan, 4),
        }} />
        <input
          type="range" min={min} max={max} value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          style={{
            position: "absolute", inset: 0, width: "100%", height: "100%",
            opacity: 0, cursor: "pointer", margin: 0,
          }}
        />
      </div>
    </div>
  );
}

/** Toggle switch */
function Toggle({ label, value, onChange }: {
  label: string; value: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
      <span style={{ fontSize: 9, color: T.muted }}>{label}</span>
      <div
        onClick={() => onChange(!value)}
        style={{
          width: 32, height: 16, borderRadius: 8, cursor: "pointer",
          background: value ? T.cyan : "#0d2a40",
          border: `1px solid ${value ? T.cyan : T.border}`,
          boxShadow: value ? T.glow(T.cyan, 6) : "none",
          position: "relative", transition: "all 0.2s",
        }}
      >
        <div style={{
          position: "absolute", top: 2, left: value ? 16 : 2,
          width: 10, height: 10, borderRadius: "50%",
          background: value ? "#061726" : T.muted,
          transition: "left 0.2s",
        }} />
      </div>
    </div>
  );
}

/** Panel wrapper */
function Panel({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{
      background: T.panel, border: `1px solid ${T.border}`, borderRadius: 8,
      overflow: "hidden", display: "flex", flexDirection: "column",
      backdropFilter: "blur(4px)",
      boxShadow: `inset 0 0 20px rgba(0,229,255,0.03), 0 0 0 1px ${T.border}`,
      ...style,
    }}>
      {children}
    </div>
  );
}

/** Panel header */
function PanelHeader({ title, accent, right }: {
  title: string; accent?: string; right?: React.ReactNode;
}) {
  const c = accent ?? T.cyan;
  return (
    <div style={{
      padding: "6px 12px", borderBottom: `1px solid ${T.border}`,
      background: "rgba(0,229,255,0.04)",
      display: "flex", alignItems: "center", gap: 8, flexShrink: 0,
    }}>
      <div style={{ width: 6, height: 6, borderRadius: "50%", background: c, boxShadow: T.glow(c, 6) }} />
      <span style={{ fontSize: 10, fontWeight: 700, color: T.text, letterSpacing: "1.2px" }}>{title}</span>
      {right && <div style={{ marginLeft: "auto" }}>{right}</div>}
    </div>
  );
}

// ── 1. TOP COMMAND BAR ────────────────────────────────────────────────────────
function CommandBar({ targets, threat, mode, onMode, onNav }: {
  targets: DroneTarget[]; threat: { level: string; score: number };
  mode: string; onMode: (m: "LIVE" | "SIMULATOR") => void;
  onNav: (v: string) => void;
}) {
  const now = useUtcClock();
  const tc = THREAT_COLOR[threat.level] ?? T.cyan;
  const drones = targets.filter((t) => t.classification.signalType === "DRONE").length;

  return (
    <div style={{
      height: 70, flexShrink: 0, display: "flex", alignItems: "center",
      padding: "0 20px", gap: 20,
      background: T.panel, borderBottom: `1px solid ${T.border}`,
      boxShadow: `0 2px 20px rgba(0,229,255,0.06)`,
    }}>
      {/* LEFT */}
      <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 220 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{
            width: 8, height: 8, borderRadius: "50%", background: T.friendly,
            boxShadow: T.glow(T.friendly),
            animation: "tacBlink 1.4s ease-in-out infinite",
          }} />
          <span style={{ fontSize: 13, fontWeight: 800, color: T.cyan, letterSpacing: "1.5px" }}>
            ANTI-DRONE RF INTELLIGENCE
          </span>
        </div>
        <span style={{ fontSize: 9, color: T.muted, letterSpacing: "2px", paddingLeft: 16 }}>
          COUNTER-UAS COMMAND CENTER
        </span>
      </div>

      {/* CENTER */}
      <div style={{ flex: 1, display: "flex", justifyContent: "center", gap: 32 }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 9, color: T.muted, letterSpacing: "0.8px" }}>OPERATOR</div>
          <div style={{ fontSize: 11, color: T.text, fontFamily: "monospace", fontWeight: 700 }}>OPR-001</div>
        </div>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 9, color: T.muted, letterSpacing: "0.8px" }}>LOCATION</div>
          <div style={{ fontSize: 10, color: T.text, fontFamily: "monospace" }}>
            {BASE_LAT.toFixed(4)}°N {BASE_LON.toFixed(4)}°E
          </div>
        </div>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 9, color: T.muted, letterSpacing: "0.8px" }}>UTC TIME</div>
          <div style={{ fontSize: 13, color: T.cyan, fontFamily: "monospace", fontWeight: 700, letterSpacing: "1px" }}>
            {utcStr(now)}
          </div>
        </div>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 9, color: T.muted, letterSpacing: "0.8px" }}>DATE</div>
          <div style={{ fontSize: 10, color: T.text, fontFamily: "monospace" }}>{dateStr(now)}</div>
        </div>
      </div>

      {/* KPIs */}
      <div style={{ display: "flex", gap: 16 }}>
        {[
          { l: "TRACKS", v: targets.length, c: T.cyan },
          { l: "DRONES", v: drones, c: T.hostile },
          { l: "THREAT", v: threat.level, c: tc },
          { l: "SCORE", v: threat.score, c: tc },
        ].map(({ l, v, c }) => (
          <div key={l} style={{ textAlign: "center" }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: c, lineHeight: 1, fontFamily: "monospace" }}>{v}</div>
            <div style={{ fontSize: 8, color: T.muted, marginTop: 2, letterSpacing: "0.5px" }}>{l}</div>
          </div>
        ))}
      </div>

      {/* Mode selector */}
      <div style={{ display: "flex", gap: 4 }}>
        {(["LIVE", "SIMULATOR"] as const).map((m) => (
          <button key={m} onClick={() => onMode(m)} style={{
            padding: "5px 12px", borderRadius: 5, fontSize: 9, fontWeight: 700,
            cursor: "pointer", letterSpacing: "0.5px",
            border: `1px solid ${mode === m ? T.cyan + "80" : T.border}`,
            background: mode === m ? "rgba(0,229,255,0.12)" : "transparent",
            color: mode === m ? T.cyan : T.muted,
            boxShadow: mode === m ? T.glow(T.cyan, 4) : "none",
          }}>{m}</button>
        ))}
      </div>

      {/* RIGHT: status + nav */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 200, justifyContent: "flex-end" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <div style={{ width: 7, height: 7, borderRadius: "50%", background: T.friendly, boxShadow: T.glow(T.friendly), animation: "tacBlink 1.4s ease-in-out infinite" }} />
          <span style={{ fontSize: 9, color: T.friendly, fontWeight: 700, letterSpacing: "0.5px" }}>OPERATIONAL</span>
        </div>
        <div style={{ display: "flex", gap: 4 }}>
          {["Dashboard", "Archive", "Settings"].map((n) => (
            <button key={n} onClick={() => onNav(n)} style={{
              padding: "4px 10px", borderRadius: 5, fontSize: 9, fontWeight: 600,
              cursor: "pointer", border: `1px solid ${T.border}`,
              background: "transparent", color: T.muted,
            }}>{n}</button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── 2. LEFT CONTROL PANEL ─────────────────────────────────────────────────────
function ControlPanel() {
  const [gain, setGain] = useState(75);
  const [range, setRange] = useState(50);
  const [freq, setFreq] = useState(9);
  const [scanSpeed, setScanSpeed] = useState(12);
  const [beamWidth, setBeamWidth] = useState(3);
  const [pulse, setPulse] = useState(5);
  const [sigProc, setSigProc] = useState(true);
  const [noiseFilter, setNoise] = useState(true);
  const [clutter, setClutter] = useState(true);

  return (
    <Panel style={{ height: "100%", overflowY: "auto" }}>
      <PanelHeader title="RADAR CONTROL" accent={T.blue} />
      <div style={{ padding: "12px 14px", flex: 1, overflowY: "auto" }}>

        <div style={{ fontSize: 8, color: T.muted, letterSpacing: "1px", marginBottom: 10, borderBottom: `1px solid ${T.border}`, paddingBottom: 6 }}>
          SIGNAL PARAMETERS
        </div>
        <NeonSlider label="GAIN" value={gain} min={0} max={100} unit="%" onChange={setGain} />
        <NeonSlider label="RANGE" value={range} min={1} max={250} unit=" km" onChange={setRange} />
        <NeonSlider label="FREQUENCY" value={freq} min={1} max={18} unit=" GHz" onChange={setFreq} />
        <NeonSlider label="SCAN SPEED" value={scanSpeed} min={1} max={60} unit=" RPM" onChange={setScanSpeed} />
        <NeonSlider label="BEAM WIDTH" value={beamWidth} min={1} max={10} unit="°" onChange={setBeamWidth} />
        <NeonSlider label="PULSE LEN" value={pulse} min={1} max={20} unit=" μs" onChange={setPulse} />

        <div style={{ fontSize: 8, color: T.muted, letterSpacing: "1px", margin: "14px 0 10px", borderBottom: `1px solid ${T.border}`, paddingBottom: 6 }}>
          ADVANCED PROCESSING
        </div>
        <Toggle label="SIGNAL PROCESSING → ENHANCED" value={sigProc} onChange={setSigProc} />
        <Toggle label="NOISE FILTER → ADAPTIVE" value={noiseFilter} onChange={setNoise} />
        <Toggle label="CLUTTER SUPPRESSION" value={clutter} onChange={setClutter} />

        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 14 }}>
          {["AUTO CALIBRATION", "MANUAL TUNE", "SYSTEM DIAGNOSTICS"].map((btn) => (
            <button key={btn} style={{
              padding: "7px 0", borderRadius: 5, fontSize: 9, fontWeight: 700,
              cursor: "pointer", letterSpacing: "0.8px",
              border: `1px solid ${T.border}`, background: "rgba(0,229,255,0.05)",
              color: T.cyan,
            }}
              onMouseEnter={(e) => (e.currentTarget.style.boxShadow = T.glow(T.cyan, 6))}
              onMouseLeave={(e) => (e.currentTarget.style.boxShadow = "none")}
            >{btn}</button>
          ))}
        </div>
      </div>
    </Panel>
  );
}



// ── 3. CENTRAL RADAR SCOPE ────────────────────────────────────────────────────
function RadarScopePanel({ targets, lockedTarget, onLock }: {
  targets: DroneTarget[]; lockedTarget: string | null; onLock: (id: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const sweepRef = useRef(0);
  const lastTsRef = useRef<number | null>(null);
  const targetsRef = useRef<ScopeTarget[]>([]);
  const { isDark } = useAdTheme();
  const ppiTheme = useMemo(() => getRadarPpiTheme(isDark, T.cyan), [isDark]);

  const cfgRef = useRef({
    maxRangeKm: 15,
    rings: [5, 10, 15],
    sweepDeg: 0,
    isDark,
    lockedId: lockedTarget,
    showGrid: true,
    showRings: true,
    showTracks: true,
    showWeather: false,
    theme: ppiTheme,
  });
  const [size, setSize] = useState(400);
  const [maxRange, setMaxRange] = useState(15);
  const [hoverId, setHoverId] = useState<string | null>(null);

  useEffect(() => {
    targetsRef.current = targets.map((t) => toScope(t, maxRange));
  }, [targets, maxRange]);

  useEffect(() => {
    cfgRef.current = {
      maxRangeKm: maxRange,
      rings: [5, 10, 15].filter((r) => r <= maxRange),
      sweepDeg: sweepRef.current,
      isDark,
      lockedId: hoverId ?? lockedTarget,
      showGrid: true,
      showRings: true,
      showTracks: true,
      showWeather: false,
      theme: ppiTheme,
    };
  }, [maxRange, hoverId, lockedTarget, isDark, ppiTheme]);

  useEffect(() => {
    const wrap = wrapRef.current; if (!wrap) return;
    const ro = new ResizeObserver(() => {
      const s = Math.min(wrap.clientWidth, wrap.clientHeight);
      setSize(s);
    });
    ro.observe(wrap);
    setSize(Math.min(wrap.clientWidth, wrap.clientHeight));
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current; if (!canvas) return;
    const loop = (ts: number) => {
      if (lastTsRef.current === null) lastTsRef.current = ts;
      const dt = ts - lastTsRef.current; lastTsRef.current = ts;
      sweepRef.current = (sweepRef.current + SWEEP_DEG_PER_MS * dt) % 360;
      cfgRef.current.sweepDeg = sweepRef.current;
      const ctx = canvas.getContext("2d");
      if (ctx) drawRadarScope(ctx, canvas.width, canvas.height, targetsRef.current, cfgRef.current);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, []);

  const handleClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current; if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = (e.clientX - rect.left) * (canvas.width / rect.width);
    const my = (e.clientY - rect.top) * (canvas.height / rect.height);
    const cx = canvas.width / 2; const cy = canvas.height / 2;
    const R = Math.min(cx, cy) - 18;
    let closest: string | null = null; let minD = 18;
    targetsRef.current.forEach((t) => {
      const frac = Math.min(t.distKm / cfgRef.current.maxRangeKm, 0.97);
      const az = (t.azimuthDeg - 90) * (Math.PI / 180);
      const bx = cx + R * frac * Math.cos(az);
      const by = cy + R * frac * Math.sin(az);
      const d = Math.sqrt((mx - bx) ** 2 + (my - by) ** 2);
      if (d < minD) { minD = d; closest = t.id; }
    });
    if (closest) onLock(closest);
  }, [onLock]);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current; if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = (e.clientX - rect.left) * (canvas.width / rect.width);
    const my = (e.clientY - rect.top) * (canvas.height / rect.height);
    const cx = canvas.width / 2; const cy = canvas.height / 2;
    const R = Math.min(cx, cy) - 18;
    let closest: string | null = null; let minD = 20;
    targetsRef.current.forEach((t) => {
      const frac = Math.min(t.distKm / cfgRef.current.maxRangeKm, 0.97);
      const az = (t.azimuthDeg - 90) * (Math.PI / 180);
      const bx = cx + R * frac * Math.cos(az);
      const by = cy + R * frac * Math.sin(az);
      const d = Math.sqrt((mx - bx) ** 2 + (my - by) ** 2);
      if (d < minD) { minD = d; closest = t.id; }
    });
    setHoverId(closest);
  }, []);

  const critCount = targets.filter((t) => t.threatLevel === "CRITICAL").length;

  return (
    <Panel style={{ height: "100%" }}>
      <PanelHeader
        title="RADAR SCOPE"
        accent={T.cyan}
        right={
          <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
            {critCount > 0 && (
              <span style={{ fontSize: 8, color: T.hostile, background: "rgba(255,59,59,0.15)", border: "1px solid rgba(255,59,59,0.4)", padding: "1px 6px", borderRadius: 3, animation: "tacBlink 0.7s ease-in-out infinite" }}>
                {critCount} CRITICAL
              </span>
            )}
            {[5, 10, 15, 25].map((r) => (
              <button key={r} onClick={() => setMaxRange(r)} style={{
                padding: "2px 7px", borderRadius: 4, fontSize: 8, fontWeight: 700, cursor: "pointer",
                border: `1px solid ${maxRange === r ? T.cyan + "80" : T.border}`,
                background: maxRange === r ? "rgba(0,229,255,0.12)" : "transparent",
                color: maxRange === r ? T.cyan : T.muted,
              }}>{r}km</button>
            ))}
          </div>
        }
      />
      <div ref={wrapRef} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 8, minHeight: 0 }}>
        <canvas
          ref={canvasRef}
          width={size}
          height={size}
          onClick={handleClick}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverId(null)}
          style={{
            borderRadius: "50%",
            border: isDark ? "1px solid rgba(0,229,255,0.2)" : `1.5px solid ${ppiTheme.outerRing}`,
            background: ppiTheme.background,
            cursor: "crosshair",
            display: "block",
            boxShadow: isDark ? "0 0 30px rgba(0,229,255,0.08)" : "0 2px 10px rgba(0,40,80,0.08)",
          }}
        />
      </div>
    </Panel>
  );
}

// ── 4. TARGET LIST PANEL ──────────────────────────────────────────────────────
function TargetListPanel({ targets, lockedTarget, onLock }: {
  targets: DroneTarget[]; lockedTarget: string | null; onLock: (id: string) => void;
}) {
  const TH: React.CSSProperties = {
    padding: "5px 8px", fontSize: 8, fontWeight: 700, color: T.muted,
    textAlign: "left", letterSpacing: "0.5px",
    borderBottom: `1px solid ${T.border}`, background: "rgba(0,229,255,0.04)",
    position: "sticky", top: 0, zIndex: 2, whiteSpace: "nowrap",
  };
  const TD: React.CSSProperties = {
    padding: "5px 8px", fontSize: 10, color: T.text,
    borderBottom: `1px solid rgba(30,58,95,0.5)`, whiteSpace: "nowrap",
    fontFamily: "monospace",
  };

  return (
    <Panel style={{ height: "100%" }}>
      <PanelHeader title="TARGET LIST" accent={T.unknown}
        right={<span style={{ fontSize: 9, color: T.muted }}>{targets.length} TRACKS</span>}
      />
      <div style={{ flex: 1, overflowY: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              {["ID", "TYPE", "RANGE", "BEARING", "SPEED", "ALT", "STATUS"].map((h) => (
                <th key={h} style={TH}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {targets.length === 0 && (
              <tr><td colSpan={7} style={{ ...TD, textAlign: "center", color: T.muted, padding: 20 }}>
                NO ACTIVE TRACKS
              </td></tr>
            )}
            {targets.map((t, i) => {
              const sc = STATUS_COLOR[t.status] ?? T.muted;
              const tc = THREAT_COLOR[t.threatLevel] ?? T.muted;
              const isLocked = t.id === lockedTarget;
              return (
                <tr
                  key={t.id}
                  onClick={() => onLock(t.id)}
                  style={{
                    cursor: "pointer",
                    background: isLocked ? "rgba(0,229,255,0.08)" : i % 2 === 0 ? "rgba(11,34,57,0.5)" : "transparent",
                    outline: isLocked ? `1px solid ${T.cyan}40` : "none",
                  }}
                >
                  <td style={{ ...TD, color: tc, fontWeight: 700 }}>{t.id}</td>
                  <td style={{ ...TD, color: t.classification.signalType === "DRONE" ? T.hostile : T.unknown }}>
                    {t.classification.signalType}
                  </td>
                  <td style={TD}>{t.distance.toFixed(1)} km</td>
                  <td style={TD}>{t.doa.toFixed(0)}°</td>
                  <td style={TD}>{t.speed.toFixed(0)} km/h</td>
                  <td style={TD}>{t.altitude.toFixed(0)} m</td>
                  <td style={{ ...TD }}>
                    <span style={{ fontSize: 8, fontWeight: 700, color: sc, background: sc + "18", border: `1px solid ${sc}30`, padding: "1px 5px", borderRadius: 3 }}>
                      {t.status}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

// ── 6. SYSTEM INFO PANEL ──────────────────────────────────────────────────────
function SystemInfoPanel() {
  const [temp] = useState(() => (28 + Math.random() * 8).toFixed(1));
  const [wind] = useState(() => (5 + Math.random() * 15).toFixed(0));
  const [hum] = useState(() => (40 + Math.random() * 30).toFixed(0));

  const rows = [
    { label: "RADAR STATUS", value: "ACTIVE", color: T.friendly },
    { label: "ANTENNA", value: "ROTATING", color: T.cyan },
    { label: "TRANSMITTER", value: "ONLINE", color: T.friendly },
    { label: "RECEIVER", value: "ONLINE", color: T.friendly },
    { label: "POWER SUPPLY", value: "NOMINAL", color: T.friendly },
    { label: "TEMPERATURE", value: `${temp}°C`, color: Number(temp) > 34 ? T.unknown : T.friendly },
    { label: "WIND SPEED", value: `${wind} km/h`, color: T.text },
    { label: "HUMIDITY", value: `${hum}%`, color: T.text },
  ];

  return (
    <Panel style={{ height: "100%" }}>
      <PanelHeader title="SYSTEM INFO" accent={T.friendly} />
      <div style={{ padding: "8px 12px", flex: 1, overflowY: "auto" }}>
        {rows.map(({ label, value, color }) => (
          <div key={label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "5px 0", borderBottom: `1px solid rgba(30,58,95,0.4)` }}>
            <span style={{ fontSize: 9, color: T.muted, letterSpacing: "0.4px" }}>{label}</span>
            <span style={{ fontSize: 10, color, fontFamily: "monospace", fontWeight: 700 }}>{value}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

// ── 7. SYSTEM HEALTH PANEL ────────────────────────────────────────────────────
function SystemHealthPanel() {
  const [metrics, setMetrics] = useState({ cpu: 34, mem: 52, disk: 28, net: 67 });

  useEffect(() => {
    const id = setInterval(() => {
      setMetrics((p) => ({
        cpu: Math.max(5, Math.min(95, p.cpu + (Math.random() - 0.5) * 8)),
        mem: Math.max(20, Math.min(90, p.mem + (Math.random() - 0.5) * 4)),
        disk: Math.max(10, Math.min(80, p.disk + (Math.random() - 0.5) * 2)),
        net: Math.max(5, Math.min(99, p.net + (Math.random() - 0.5) * 12)),
      }));
    }, 2000);
    return () => clearInterval(id);
  }, []);

  const bars = [
    { label: "CPU", value: metrics.cpu, color: metrics.cpu > 80 ? T.hostile : T.cyan },
    { label: "MEMORY", value: metrics.mem, color: metrics.mem > 80 ? T.hostile : T.blue },
    { label: "DISK", value: metrics.disk, color: T.friendly },
    { label: "NETWORK", value: metrics.net, color: metrics.net > 80 ? T.unknown : T.cyan },
  ];

  return (
    <Panel style={{ height: "100%" }}>
      <PanelHeader title="SYSTEM HEALTH" accent={T.blue} />
      <div style={{ padding: "10px 14px", flex: 1 }}>
        {bars.map(({ label, value, color }) => (
          <div key={label} style={{ marginBottom: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
              <span style={{ fontSize: 9, color: T.muted }}>{label}</span>
              <span style={{ fontSize: 9, color, fontFamily: "monospace", fontWeight: 700 }}>{value.toFixed(0)}%</span>
            </div>
            <div style={{ height: 6, borderRadius: 3, background: "#0d2a40", overflow: "hidden" }}>
              <div style={{
                height: "100%", width: `${value}%`, borderRadius: 3,
                background: `linear-gradient(90deg, ${color}80, ${color})`,
                boxShadow: T.glow(color, 4),
                transition: "width 0.8s ease",
              }} />
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

// ── 8. ALERTS PANEL ───────────────────────────────────────────────────────────
function AlertsPanel({ logs }: { logs: { id: string; time: string; type: string; message: string }[] }) {
  const ALERT_COLOR: Record<string, string> = {
    DETECTION: T.hostile, LOCK: T.hostile, JAMMER: T.unknown,
    ALERT: T.unknown, CLEAR: T.friendly, THREAT: T.hostile, FUSION: T.cyan,
  };

  return (
    <Panel style={{ height: "100%" }}>
      <PanelHeader title="ALERTS" accent={T.hostile}
        right={<span style={{ fontSize: 8, color: T.muted }}>{logs.length} EVENTS</span>}
      />
      <div style={{ flex: 1, overflowY: "auto" }}>
        {logs.length === 0 && (
          <div style={{ padding: 16, textAlign: "center", color: T.muted, fontSize: 10 }}>No alerts</div>
        )}
        {logs.map((log) => {
          const c = ALERT_COLOR[log.type] ?? T.muted;
          return (
            <div key={log.id} style={{
              padding: "7px 12px", borderBottom: `1px solid rgba(30,58,95,0.4)`,
              display: "flex", gap: 8, alignItems: "flex-start",
            }}>
              <div style={{ width: 5, height: 5, borderRadius: "50%", background: c, boxShadow: T.glow(c, 4), marginTop: 4, flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 9, color: c, fontWeight: 700, letterSpacing: "0.3px" }}>{log.type}</div>
                <div style={{ fontSize: 10, color: T.text, marginTop: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{log.message}</div>
              </div>
              <span style={{ fontSize: 8, color: T.muted, fontFamily: "monospace", flexShrink: 0 }}>{log.time}</span>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

// ── 9. BOTTOM CONTROL BAR ─────────────────────────────────────────────────────
function BottomBar() {
  const [grid, setGrid] = useState(true);
  const [rings, setRings] = useState(true);
  const [tracks, setTracks] = useState(true);
  const [weather, setWeather] = useState(false);
  const [mode3d, setMode3d] = useState(false);
  const [history, setHistory] = useState(true);

  const toggles = [
    { label: "GRID", value: grid, set: setGrid },
    { label: "RINGS", value: rings, set: setRings },
    { label: "TRACKS", value: tracks, set: setTracks },
    { label: "WEATHER", value: weather, set: setWeather },
    { label: "3D VIEW", value: mode3d, set: setMode3d },
    { label: "HISTORY", value: history, set: setHistory },
  ];

  return (
    <div style={{
      height: 44, flexShrink: 0, display: "flex", alignItems: "center",
      padding: "0 20px", gap: 8,
      background: T.panel, borderTop: `1px solid ${T.border}`,
    }}>
      <span style={{ fontSize: 9, color: T.muted, letterSpacing: "0.8px", marginRight: 8 }}>DISPLAY:</span>
      {toggles.map(({ label, value, set }) => (
        <button
          key={label}
          onClick={() => set(!value)}
          style={{
            padding: "4px 12px", borderRadius: 4, fontSize: 9, fontWeight: 700,
            cursor: "pointer", letterSpacing: "0.5px",
            border: `1px solid ${value ? T.cyan + "60" : T.border}`,
            background: value ? "rgba(0,229,255,0.1)" : "transparent",
            color: value ? T.cyan : T.muted,
            boxShadow: value ? T.glow(T.cyan, 3) : "none",
          }}
        >{label}</button>
      ))}
      <div style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>
        <span style={{ fontSize: 8, color: T.muted }}>COORD SYS: WGS-84</span>
        <span style={{ fontSize: 8, color: T.muted }}>|</span>
        <span style={{ fontSize: 8, color: T.muted }}>DATUM: EGM96</span>
        <span style={{ fontSize: 8, color: T.muted }}>|</span>
        <span style={{ fontSize: 8, color: T.friendly, fontWeight: 700 }}>● SYSTEM NOMINAL</span>
      </div>
    </div>
  );
}

// ── 5. MINI MAP (placeholder — real map via TacticalMapView) ──────────────────
function MiniMapPanel({ targets }: { targets: DroneTarget[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const W = wrap.clientWidth; const H = wrap.clientHeight;
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d"); if (!ctx) return;

    ctx.fillStyle = "#040e1a"; ctx.fillRect(0, 0, W, H);

    // Grid lines
    ctx.strokeStyle = "rgba(0,229,255,0.06)"; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 30) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 30) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    // Detection radius
    const cx = W / 2; const cy = H / 2;
    ctx.strokeStyle = "rgba(0,229,255,0.15)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, Math.min(W, H) * 0.4, 0, Math.PI * 2); ctx.stroke();

    // Base marker
    ctx.fillStyle = T.cyan; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = T.cyan; ctx.font = "8px monospace"; ctx.fillText("BASE", cx + 6, cy + 3);

    // Targets
    const scale = Math.min(W, H) * 0.4 / 15;
    targets.forEach((t) => {
      const dLat = t.lat - BASE_LAT; const dLon = t.lon - BASE_LON;
      const px = cx + dLon * scale * 111; const py = cy - dLat * scale * 111;
      const c = t.threatLevel === "CRITICAL" ? T.hostile : t.threatLevel === "HIGH" ? "#FF8C00" : T.unknown;
      ctx.fillStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 6;
      ctx.beginPath(); ctx.arc(px, py, 3, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = c; ctx.font = "7px monospace";
      ctx.fillText(t.id.slice(-4), px + 4, py - 2);
    });
  }, [targets]);

  return (
    <Panel style={{ height: "100%" }}>
      <PanelHeader title="TACTICAL MAP" accent={T.friendly}
        right={<span style={{ fontSize: 8, color: T.muted }}>{targets.length} CONTACTS</span>}
      />
      <div ref={wrapRef} style={{ flex: 1, position: "relative" }}>
        <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
      </div>
    </Panel>
  );
}

// ── MAIN DASHBOARD ────────────────────────────────────────────────────────────
export default function TacticalRadarDashboard() {
  const { state, lockTarget, setMode } = useAntiDroneData();
  const { targets, threat, logs, lockedTarget, mode } = state;

  return (
    <div style={{
      width: "100vw", height: "100vh",
      background: T.bg, display: "flex", flexDirection: "column",
      fontFamily: "'Inter', 'Roboto Mono', system-ui, sans-serif",
      overflow: "hidden", color: T.text,
    }}>
      {/* TOP BAR */}
      <CommandBar
        targets={targets}
        threat={threat}
        mode={mode}
        onMode={setMode}
        onNav={(n) => console.log("Nav:", n)}
      />

      {/* MAIN CONTENT — 12-column grid */}
      <div style={{
        flex: 1, display: "grid", minHeight: 0,
        gridTemplateColumns: "300px 1fr 1fr 280px",
        gridTemplateRows: "1fr 1fr",
        gap: 8, padding: 8,
      }}>
        {/* Col 1: Control Panel (spans 2 rows) */}
        <div style={{ gridRow: "1 / 3" }}>
          <ControlPanel />
        </div>

        {/* Col 2: Radar Scope (spans 2 rows) */}
        <div style={{ gridRow: "1 / 3" }}>
          <RadarScopePanel targets={targets} lockedTarget={lockedTarget} onLock={lockTarget} />
        </div>

        {/* Col 3 Row 1: Mini Map */}
        <div>
          <MiniMapPanel targets={targets} />
        </div>

        {/* Col 4 Row 1: Target List */}
        <div>
          <TargetListPanel targets={targets} lockedTarget={lockedTarget} onLock={lockTarget} />
        </div>

        {/* Col 3 Row 2: System Info + Health stacked */}
        <div style={{ display: "grid", gridTemplateRows: "1fr 1fr", gap: 8 }}>
          <SystemInfoPanel />
          <SystemHealthPanel />
        </div>

        {/* Col 4 Row 2: Alerts */}
        <div>
          <AlertsPanel logs={logs} />
        </div>
      </div>

      {/* BOTTOM BAR */}
      <BottomBar />

      <style>{`
        @keyframes tacBlink { 0%,100%{opacity:1} 50%{opacity:0.15} }
        * { box-sizing: border-box; }
        ::-webkit-scrollbar { width: 4px; height: 4px; }
        ::-webkit-scrollbar-track { background: #040e1a; }
        ::-webkit-scrollbar-thumb { background: #1E3A5F; border-radius: 2px; }
        ::-webkit-scrollbar-thumb:hover { background: #00E5FF40; }
        button { transition: all 0.15s; }
      `}</style>
    </div>
  );
}
