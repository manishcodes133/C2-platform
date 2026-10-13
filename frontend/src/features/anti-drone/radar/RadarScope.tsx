/**
 * RadarScope — Military-grade radar scope with:
 *   - requestAnimationFrame sweep animation (independent of React renders)
 *   - Polar coordinate target rendering
 *   - Ghost trails per target
 *   - Sweep-pass brightening
 *   - Sortable target list
 *   - Click-to-lock target
 *   - Range selector (5 / 10 / 15 / 25 km)
 *   - Dark/light theme
 *   - Responsive canvas (ResizeObserver)
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DroneTarget, RadarState } from "../useAntiDroneData";
import { drawRadarScope, type ScopeTarget, type ScopeConfig } from "./RadarCanvas";
import TargetList from "./TargetList";
import { getRadarPpiTheme } from "./radarThemeTokens";

const BASE_LAT = 12.9716;
const BASE_LON = 77.5946;

// Sweep speed: degrees per millisecond
const SWEEP_DEG_PER_MS = 360 / 4000; // full rotation in 4 seconds

function safeRadius(value: number): number {
  const radius = Number(value);
  if (!Number.isFinite(radius)) return 1;
  return Math.max(1, radius);
}

interface Props {
  radar: RadarState;
  targets: DroneTarget[];
  lockedTarget: string | null;
  onLock: (id: string) => void;
  isDark: boolean;
}

// ── Convert DroneTarget → ScopeTarget ────────────────────────────────────────
function toScopeTarget(t: DroneTarget, maxRangeKm: number): ScopeTarget {
  // Azimuth: angle from base to target, clockwise from North
  const dLat = t.lat - BASE_LAT;
  const dLon = t.lon - BASE_LON;
  const azRad = Math.atan2(dLon, dLat);
  const azDeg = ((azRad * 180 / Math.PI) + 360) % 360;

  // Trail: convert path lat/lon to [azDeg, distKm]
  const trail: [number, number][] = t.path.slice(-15).map(([lat, lon]) => {
    const dlat = lat - BASE_LAT;
    const dlon = lon - BASE_LON;
    const az = ((Math.atan2(dlon, dlat) * 180 / Math.PI) + 360) % 360;
    const dist = Math.sqrt(dlat ** 2 + dlon ** 2) / 0.009;
    return [az, dist];
  });

  return {
    id: t.id,
    distKm: t.distance,
    azimuthDeg: azDeg,
    speedKmh: t.speed,
    heading: t.heading,
    altitude: t.altitude,
    confidence: t.confidence,
    threatLevel: t.threatLevel,
    status: t.status,
    signalDbm: t.signalDbm,
    sources: t.sources,
    trail,
    jammed: t.jammed,
  };
}

const RANGE_OPTIONS = [5, 10, 15, 25];

export default function RadarScope({ radar, targets, lockedTarget, onLock, isDark }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const sweepRef = useRef(0);
  const lastTsRef = useRef<number | null>(null);
  const targetsRef = useRef<ScopeTarget[]>([]);

  const ppiTheme = useMemo(() => getRadarPpiTheme(isDark, "#00e5ff"), [isDark]);

  const cfgRef = useRef<ScopeConfig>({
    maxRangeKm: 15,
    rings: [2, 5, 10, 15],
    sweepDeg: 0,
    isDark,
    lockedId: lockedTarget,
    showGrid: true,
    showRings: true,
    showTracks: true,
    showWeather: false,
    theme: ppiTheme,
  });

  const [maxRange, setMaxRange] = useState(15);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [canvasSize, setCanvasSize] = useState({ w: 300, h: 300 });

  // ── Sync refs with latest props/state ────────────────────────────────────
  useEffect(() => {
    cfgRef.current = {
      maxRangeKm: maxRange,
      rings: RANGE_OPTIONS.filter((r) => r <= maxRange),
      sweepDeg: sweepRef.current,
      isDark,
      lockedId: selectedId ?? lockedTarget,
      showGrid: true,
      showRings: true,
      showTracks: true,
      showWeather: false,
      theme: ppiTheme,
    };
  }, [maxRange, isDark, selectedId, lockedTarget, ppiTheme]);

  useEffect(() => {
    targetsRef.current = targets.map((t) => toScopeTarget(t, maxRange));
  }, [targets, maxRange]);

  // ── ResizeObserver ────────────────────────────────────────────────────────
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(() => {
      const s = Math.min(wrap.clientWidth, wrap.clientHeight);
      setCanvasSize({ w: s, h: s });
    });
    ro.observe(wrap);
    const s = Math.min(wrap.clientWidth, wrap.clientHeight);
    setCanvasSize({ w: s, h: s });
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.floor(canvasSize.w * dpr));
    const height = Math.max(1, Math.floor(canvasSize.h * dpr));
    canvas.style.width = `${canvasSize.w}px`;
    canvas.style.height = `${canvasSize.h}px`;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }, [canvasSize]);

  // ── rAF animation loop ────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const loop = (ts: number) => {
      if (lastTsRef.current === null) lastTsRef.current = ts;
      const dt = ts - lastTsRef.current;
      lastTsRef.current = ts;

      // Advance sweep
      sweepRef.current = (sweepRef.current + SWEEP_DEG_PER_MS * dt) % 360;
      cfgRef.current.sweepDeg = sweepRef.current;

      const ctx = canvas.getContext("2d");
      if (ctx) {
        drawRadarScope(ctx, canvasSize.w, canvasSize.h, targetsRef.current, cfgRef.current);
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, []); // runs once — refs keep it current

  // ── Canvas click → select target ─────────────────────────────────────────
  const handleCanvasClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = (e.clientX - rect.left) * (canvas.width / rect.width);
    const my = (e.clientY - rect.top) * (canvas.height / rect.height);
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const R = safeRadius(Math.min(cx, cy) - 18);

    // Find closest target within 16px
    let closest: string | null = null;
    let minDist = 16;
    targetsRef.current.forEach((t: ScopeTarget) => {
      const frac = Math.min(t.distKm / cfgRef.current.maxRangeKm, 0.97);
      const az = (t.azimuthDeg - 90) * (Math.PI / 180);
      const bx = cx + R * frac * Math.cos(az);
      const by = cy + R * frac * Math.sin(az);
      const d = Math.sqrt((mx - bx) ** 2 + (my - by) ** 2);
      if (d < minDist) { minDist = d; closest = t.id; }
    });

    if (closest) {
      setSelectedId(closest);
      onLock(closest);
    }
  }, [onLock]);

  const handleListSelect = useCallback((id: string) => {
    setSelectedId(id);
    onLock(id);
  }, [onLock]);

  // ── Scope targets for list ────────────────────────────────────────────────
  const scopeTargets = useMemo(() =>
    targets.map((t) => toScopeTarget(t, maxRange)),
    [targets, maxRange]);

  // ── Theme ─────────────────────────────────────────────────────────────────
  const bg = "var(--ad-panel)";
  const border = "var(--ad-border)";
  const muted = "var(--ad-text-muted)";
  const text = "var(--ad-text)";
  const accent = "var(--ad-accent)";
  const panelAlt = "var(--ad-panel-alt)";

  const statusColor = radar.status === "ACTIVE" ? "#4ade80" : radar.status === "SCANNING" ? "#fbbf24" : "#ef4444";

  const critCount = targets.filter((t) => t.threatLevel === "CRITICAL").length;
  const highCount = targets.filter((t) => t.threatLevel === "HIGH").length;

  return (
    <div style={{ background: bg, border: `1px solid ${border}`, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>

      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div style={{ padding: "8px 14px", borderBottom: `1px solid ${border}`, background: panelAlt, display: "flex", alignItems: "center", gap: 8, flexShrink: 0, flexWrap: "wrap" }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: statusColor, boxShadow: `0 0 6px ${statusColor}` }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: text, letterSpacing: "1px" }}>RADAR SCOPE</span>
        <span style={{ fontSize: 9, color: statusColor, fontWeight: 700 }}>{radar.status}</span>

        {critCount > 0 && (
          <span style={{ fontSize: 8, fontWeight: 700, color: "#ef4444", background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.4)", padding: "1px 6px", borderRadius: 3, animation: "adBlink 0.7s ease-in-out infinite" }}>
            {critCount} CRITICAL
          </span>
        )}

        {/* Range selector */}
        <div style={{ display: "flex", gap: 3, marginLeft: "auto" }}>
          <span style={{ fontSize: 8, color: muted, alignSelf: "center", marginRight: 2 }}>RANGE:</span>
          {RANGE_OPTIONS.map((r) => (
            <button key={r} onClick={() => setMaxRange(r)} style={{
              padding: "2px 7px", borderRadius: 4, fontSize: 8, fontWeight: 700, cursor: "pointer",
              border: `1px solid ${maxRange === r ? accent + "80" : border}`,
              background: maxRange === r ? accent + "15" : "transparent",
              color: maxRange === r ? accent : muted,
            }}>{r}km</button>
          ))}
        </div>

        {/* KPIs */}
        <div style={{ display: "flex", gap: 12 }}>
          {[
            { label: "TRACKS", value: targets.length, color: accent },
            { label: "CRITICAL", value: critCount, color: "#ef4444" },
            { label: "HIGH", value: highCount, color: "#f97316" },
            { label: "LOCKED", value: selectedId ? 1 : 0, color: "#ef4444" },
          ].map(({ label, value, color }) => (
            <div key={label} style={{ textAlign: "center" }}>
              <div style={{ fontSize: 13, fontWeight: 700, color, lineHeight: 1 }}>{value}</div>
              <div style={{ fontSize: 8, color: muted, marginTop: 1 }}>{label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Main body: scope + target list ─────────────────────────────── */}
      <div style={{ flex: 1, display: "flex", minHeight: 0, overflow: "hidden" }}>

        {/* Scope canvas */}
        <div
          ref={wrapRef}
          style={{ flex: "0 0 auto", aspectRatio: "1", display: "flex", alignItems: "center", justifyContent: "center", padding: 8, minWidth: 0 }}
        >
          <canvas
            ref={canvasRef}
            width={canvasSize.w}
            height={canvasSize.h}
            onClick={handleCanvasClick}
            style={{
              borderRadius: "50%",
              border: isDark ? "1px solid rgba(0,229,255,0.2)" : `1.5px solid ${ppiTheme.outerRing}`,
              background: ppiTheme.background,
              cursor: "crosshair",
              display: "block",
              boxShadow: isDark ? "0 0 16px rgba(0,229,255,0.1)" : "0 2px 8px rgba(0, 40, 80, 0.08)",
            }}
          />
        </div>

        {/* Target list */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", borderLeft: `1px solid ${border}`, minWidth: 0, overflow: "hidden" }}>
          {/* List header */}
          <div style={{ padding: "5px 10px", borderBottom: `1px solid ${border}`, background: panelAlt, flexShrink: 0 }}>
            <span style={{ fontSize: 9, fontWeight: 700, color: muted, letterSpacing: "0.8px" }}>
              TARGET LIST — {scopeTargets.length} TRACKS
            </span>
            {selectedId && (
              <span style={{ marginLeft: 8, fontSize: 9, color: accent, fontFamily: "monospace" }}>
                LOCKED: {selectedId}
              </span>
            )}
          </div>

          <TargetList
            targets={scopeTargets}
            selectedId={selectedId ?? lockedTarget}
            onSelect={handleListSelect}
            isDark={isDark}
          />

          {/* Selected target detail */}
          {(selectedId ?? lockedTarget) && (() => {
            const t = targets.find((x) => x.id === (selectedId ?? lockedTarget));
            if (!t) return null;
            const tc = { LOW: "#4ade80", MEDIUM: "#fbbf24", HIGH: "#f97316", CRITICAL: "#ef4444" }[t.threatLevel];
            return (
              <div style={{ padding: "8px 12px", borderTop: `1px solid ${border}`, background: isDark ? "rgba(5,11,20,0.6)" : "rgba(220,235,248,0.6)", flexShrink: 0 }}>
                <div style={{ fontSize: 9, fontWeight: 700, color: tc, marginBottom: 4, letterSpacing: "0.5px" }}>
                  ◉ {t.id} — {t.threatLevel}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "2px 10px", fontSize: 9, fontFamily: "monospace" }}>
                  {[
                    ["FREQ", t.frequency],
                    ["CONF", `${(t.confidence * 100).toFixed(0)}%`],
                    ["DOA", `${t.doa.toFixed(0)}°`],
                    ["SPEED", `${t.speed.toFixed(0)} km/h`],
                    ["ALT", `${t.altitude.toFixed(0)} m`],
                    ["SRC", t.sources.join("+").toUpperCase()],
                  ].map(([k, v]) => (
                    <span key={k} style={{ color: muted }}>
                      {k}: <span style={{ color: text }}>{v}</span>
                    </span>
                  ))}
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
