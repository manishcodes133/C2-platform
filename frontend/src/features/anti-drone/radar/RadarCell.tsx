/**
 * RadarCell — Individual radar scope within the multi-radar command grid.
 * Independent canvas, sweep, and target stream per radar unit.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DroneTarget } from "../useAntiDroneData";
import { drawRadarScope, type ScopeTarget, type ScopeConfig } from "./RadarCanvas";
import type { RadarStatus } from "./useMultiRadar";

const BASE_LAT = 12.9716;
const BASE_LON = 77.5946;
const SWEEP_DEG_PER_MS = 360 / 4000;
const RANGE_OPTIONS = [5, 10, 15, 25];

const C = {
  panel: "var(--ad-panel)",
  border: "var(--ad-border)",
  text: "var(--ad-text)",
  muted: "var(--ad-text-muted)",
  accent: "var(--ad-accent)",
};

const STATUS_COLOR: Record<RadarStatus, string> = {
  LIVE: "#00FF9C",
  OFFLINE: "#FF3B3B",
  STANDBY: "#FFD700",
  CONNECTING: "#00E5FF",
};

interface RadarCellProps {
  radarId: string;
  radarName: string;
  radarColor: string;
  radarStatus: RadarStatus;
  targets: DroneTarget[];
  lockedTarget: string | null;
  onLock: (id: string) => void;
  display: {
    grid: boolean;
    rings: boolean;
    tracks: boolean;
    weather: boolean;
    is3D: boolean;
    history: boolean;
  };
  mode: string;
  rangeKm: number;
  onRangeChange: (r: number) => void;
  isDark: boolean;
  className?: string;
}

function toScopeTarget(
  t: DroneTarget,
  maxRangeKm: number,
  trailHistory: [number, number, number][],
): ScopeTarget {
  const dLat = t.lat - BASE_LAT;
  const dLon = t.lon - BASE_LON;
  const azRad = Math.atan2(dLon, dLat);
  const azDeg = ((azRad * 180 / Math.PI) + 360) % 360;

  const trail: [number, number][] = trailHistory.map(([lat, lon]) => {
    const dlat = lat - BASE_LAT;
    const dlon = lon - BASE_LON;
    const az = ((Math.atan2(dlon, dlat) * 180 / Math.PI) + 360) % 360;
    const dist = Math.sqrt(dlat ** 2 + dlon ** 2) * 111.32;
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

const RadarCellInner = React.forwardRef<HTMLDivElement, RadarCellProps>(function RadarCellInner(
  {
    radarId,
    radarName,
    radarColor,
    radarStatus,
    targets,
    lockedTarget,
    onLock,
    display,
    rangeKm,
    isDark,
    className,
  },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const sweepRef = useRef(0);
  const lastTsRef = useRef<number | null>(null);
  const targetsRef = useRef<ScopeTarget[]>([]);
  const trailHistoryRef = useRef<Record<string, [number, number, number][]>>({});
  const cfgRef = useRef<ScopeConfig>({
    maxRangeKm: rangeKm,
    rings: RANGE_OPTIONS.filter((r) => r <= rangeKm),
    sweepDeg: 0,
    isDark,
    lockedId: lockedTarget,
    showGrid: display.grid,
    showRings: display.rings,
    showTracks: display.tracks,
    showWeather: display.weather,
    accentColor: radarColor,
  });

  const [canvasSize, setCanvasSize] = useState({ w: 200, h: 200 });

  useEffect(() => {
    cfgRef.current = {
      maxRangeKm: rangeKm,
      rings: RANGE_OPTIONS.filter((r) => r <= rangeKm),
      sweepDeg: sweepRef.current,
      isDark,
      lockedId: lockedTarget,
      showGrid: display.grid,
      showRings: display.rings,
      showTracks: display.tracks,
      showWeather: display.weather,
      accentColor: radarColor,
    };
  }, [rangeKm, isDark, lockedTarget, display, radarColor]);

useEffect(() => {
  const TRAIL_WINDOW_MS = 180000;
  const now = Date.now();
  const history = trailHistoryRef.current;
  const seenIds = new Set<string>();

  console.log(
    "[TRAIL DEBUG]",
    radarId,
    "targets received:",
    targets.length,
    targets[0]?.id,
    targets[0]?.lat,
    targets[0]?.lon
  );

  targetsRef.current = targets.map((t) => {
    seenIds.add(t.id);

    const hist = history[t.id] ?? [];
    const last = hist[hist.length - 1];

    if (!last || last[0] !== t.lat || last[1] !== t.lon) {
      history[t.id] = [
        ...hist,
        [t.lat, t.lon, now] as [number, number, number],
      ].slice(-600);
    }

    const recent = (history[t.id] ?? []).filter(
      ([, , ts]) => now - ts <= TRAIL_WINDOW_MS
    );

    console.log(
      "[TRAIL DEBUG]",
      t.id,
      "history points:",
      (history[t.id] ?? []).length,
      "recent:",
      recent.length
    );

    return toScopeTarget(t, rangeKm, recent);
  });

  Object.keys(history).forEach((id) => {
    if (!seenIds.has(id)) delete history[id];
  });
}, [targets, rangeKm]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    const ro = new ResizeObserver(() => {
      const s = Math.min(wrap.clientWidth, wrap.clientHeight);
      if (s > 0) setCanvasSize({ w: s, h: s });
    });

    ro.observe(wrap);
    const s = Math.min(wrap.clientWidth, wrap.clientHeight);
    if (s > 0) setCanvasSize({ w: s, h: s });

    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const loop = (ts: number) => {
      if (lastTsRef.current === null) lastTsRef.current = ts;
      const dt = ts - lastTsRef.current;
      lastTsRef.current = ts;

      sweepRef.current = (sweepRef.current + SWEEP_DEG_PER_MS * dt) % 360;
      cfgRef.current.sweepDeg = sweepRef.current;

      const ctx = canvas.getContext("2d");
      if (ctx) {
        drawRadarScope(ctx, canvas.width, canvas.height, targetsRef.current, cfgRef.current);
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleCanvasClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const rect = canvas.getBoundingClientRect();
      const mx = (e.clientX - rect.left) * (canvas.width / rect.width);
      const my = (e.clientY - rect.top) * (canvas.height / rect.height);
      const cx = canvas.width / 2;
      const cy = canvas.height / 2;
      const R = Math.min(cx, cy) - 18;

      let closest: string | null = null;
      let minDist = 16;

      targetsRef.current.forEach((t) => {
        const frac = Math.min(t.distKm / cfgRef.current.maxRangeKm, 0.97);
        const az = (t.azimuthDeg - 90) * (Math.PI / 180);
        const bx = cx + R * frac * Math.cos(az);
        const by = cy + R * frac * Math.sin(az);
        const d = Math.sqrt((mx - bx) ** 2 + (my - by) ** 2);

        if (d < minDist) {
          minDist = d;
          closest = t.id;
        }
      });

      if (closest) onLock(closest);
    },
    [onLock],
  );

  const stats = useMemo(
    () => ({
      total: targets.length,
      critical: targets.filter((t) => t.threatLevel === "CRITICAL").length,
    }),
    [targets],
  );

  const statusColor = STATUS_COLOR[radarStatus] ?? C.muted;
  const displayName = radarName.toUpperCase();

  return (
    <div
      ref={ref}
      className={className}
      style={{
        display: "flex",
        flexDirection: "column",
        background: C.panel,
        border: `2px solid ${radarColor}60`,
        borderRadius: 8,
        overflow: "hidden",
        boxShadow: `inset 0 0 12px ${radarColor}15, 0 0 16px ${radarColor}08`,
        height: "100%",
        minHeight: 0,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 4,
          padding: "8px 12px",
          borderBottom: `1px solid ${radarColor}40`,
          background: `linear-gradient(90deg, ${radarColor}12 0%, transparent 100%)`,
          flexShrink: 0,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                background: radarColor,
                boxShadow: `0 0 8px ${radarColor}`,
              }}
            />
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: C.text,
                letterSpacing: "1px",
              }}
            >
              {displayName}
            </span>
            <span
              style={{
                fontSize: 8,
                fontFamily: "monospace",
                color: C.muted,
                letterSpacing: "0.5px",
              }}
            >
              {radarId}
            </span>
          </div>

          <span
            style={{
              fontSize: 9,
              fontWeight: 700,
              color: statusColor,
              letterSpacing: "0.6px",
              fontFamily: "monospace",
            }}
          >
            {radarStatus}
          </span>
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 12,
            fontSize: 9,
            fontFamily: "monospace",
            color: C.muted,
          }}
        >
          <span>
            Targets: <span style={{ color: radarColor, fontWeight: 700 }}>{stats.total}</span>
          </span>
          <span>
            Range: <span style={{ color: C.text }}>{rangeKm}km</span>
          </span>
          {stats.critical > 0 && (
            <span style={{ color: "#ef4444", fontWeight: 700 }}>
              CRIT: {stats.critical}
            </span>
          )}
        </div>
      </div>

      <div
        ref={wrapRef}
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          minHeight: 0,
          overflow: "hidden",
          padding: 4,
        }}
      >
        <canvas
          ref={canvasRef}
          width={canvasSize.w}
          height={canvasSize.h}
          onClick={handleCanvasClick}
          style={{
            width: "100%",
            height: "100%",
            maxWidth: "100%",
            maxHeight: "100%",
            aspectRatio: "1",
            cursor: "crosshair",
            display: "block",
            borderRadius: "50%",
            border: `1px solid ${radarColor}30`,
          }}
        />
      </div>
    </div>
  );
});

RadarCellInner.displayName = "RadarCell";

export default React.memo(RadarCellInner);
