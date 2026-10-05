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
  connectionStatus?: string;
  ipAddress?: string;
  port?: number;
  circleRangeKm?: number;
  bearingDeg?: number;
  fovDeg?: number;
  radarLat?: number;
  radarLon?: number;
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
  baseLat: number = BASE_LAT,
  baseLon: number = BASE_LON,
): ScopeTarget {
  const dLat = t.lat - baseLat;
  const dLon = t.lon - baseLon;
  const azRad = Math.atan2(dLon, dLat);
  const azDeg = ((azRad * 180 / Math.PI) + 360) % 360;

  const trail: [number, number][] = trailHistory.map(([lat, lon]) => {
    const dlat = lat - baseLat;
    const dlon = lon - baseLon;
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
    connectionStatus,
    ipAddress,
    port,
    circleRangeKm,
    bearingDeg,
    fovDeg,
    radarLat,
    radarLon,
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
  const [canvasSide, setCanvasSide] = useState<number>(220);
  const [showDebug, setShowDebug] = useState<boolean>(false);
  const effectiveRangeKm = Math.max(0.1, Number(circleRangeKm ?? rangeKm ?? 5.0));
  const isInvalidRange = Boolean(circleRangeKm !== undefined && circleRangeKm <= 0);
  const rings = useMemo(() => {
    return [0.25, 0.5, 0.75, 1.0].map((f) => Number((effectiveRangeKm * f).toFixed(1)));
  }, [effectiveRangeKm]);

  const cfgRef = useRef<ScopeConfig>({
    maxRangeKm: effectiveRangeKm,
    rings,
    sweepDeg: 0,
    isDark,
    lockedId: lockedTarget,
    showGrid: display.grid,
    showRings: display.rings,
    showTracks: display.tracks,
    showWeather: display.weather,
    accentColor: radarColor,
    bearingDeg,
    fovDeg,
  });

  useEffect(() => {
    cfgRef.current = {
      maxRangeKm: effectiveRangeKm,
      rings,
      sweepDeg: sweepRef.current,
      isDark,
      lockedId: lockedTarget,
      showGrid: display.grid,
      showRings: display.rings,
      showTracks: display.tracks,
      showWeather: display.weather,
      accentColor: radarColor,
      bearingDeg,
      fovDeg,
    };
  }, [effectiveRangeKm, rings, isDark, lockedTarget, display, radarColor, bearingDeg, fovDeg]);

<<<<<<< HEAD
  useEffect(() => {
    const TRAIL_WINDOW_MS = 180000;
    const now = Date.now();
    const history = trailHistoryRef.current;
    const seenIds = new Set<string>();

    targetsRef.current = targets.map((t) => {
      seenIds.add(t.id);
      const hist = history[t.id] ?? [];
      const last = hist[hist.length - 1];
      if (!last || last[0] !== t.lat || last[1] !== t.lon) {
        history[t.id] = [...hist, [t.lat, t.lon, now]].slice(-600);
      }
      const recent = (history[t.id] ?? []).filter(([, , ts]) => now - ts <= TRAIL_WINDOW_MS);
      return toScopeTarget(t, rangeKm, recent, radarLat, radarLon);
    });

    Object.keys(history).forEach((id) => {
      if (!seenIds.has(id)) delete history[id];
    });
  }, [targets, rangeKm, radarLat, radarLon]);
=======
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
>>>>>>> 9ac356ab665fefd5e1164200ef67b6141c739ea6

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    const measure = () => {
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (w > 0 && h > 0) {
        const side = Math.max(100, Math.floor(Math.min(w - 8, h - 8)));
        setCanvasSide((prev) => (Math.abs(prev - side) > 1 ? side : prev));
      }
    };

    const ro = new ResizeObserver(measure);
    ro.observe(wrap);
    measure();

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

      const dpr = typeof window !== "undefined" ? (window.devicePixelRatio || 1) : 1;
      const targetW = Math.round(canvasSide * dpr);
      const targetH = Math.round(canvasSide * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        try {
          drawRadarScope(ctx, canvasSide, canvasSide, targetsRef.current, cfgRef.current);
        } catch (err) {
          console.error(`[RADAR_RENDER_ERROR] Radar ${radarId} failed to render:`, err);
        } finally {
          ctx.restore();
        }
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [canvasSide, radarId]);

  const handleCanvasClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const rect = canvas.getBoundingClientRect();
      const scaleX = canvasSide / (rect.width || 1);
      const scaleY = canvasSide / (rect.height || 1);
      const mx = (e.clientX - rect.left) * scaleX;
      const my = (e.clientY - rect.top) * scaleY;
      const cx = canvasSide / 2;
      const cy = canvasSide / 2;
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
    [canvasSide, onLock],
  );

  const stats = useMemo(
    () => ({
      total: targets.length,
      critical: targets.filter((t) => t.threatLevel === "CRITICAL").length,
    }),
    [targets],
  );

  const effectiveStatus = (connectionStatus || radarStatus || "DISCONNECTED").toUpperCase();
  const statusColor = STATUS_COLOR[effectiveStatus] ?? STATUS_COLOR[radarStatus] ?? C.muted;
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

          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              onClick={() => setShowDebug((v) => !v)}
              title="Toggle Diagnostic Debug Overlay"
              style={{
                fontSize: 8,
                fontFamily: "monospace",
                fontWeight: 700,
                padding: "1px 5px",
                borderRadius: 3,
                border: `1px solid ${showDebug ? radarColor : `${radarColor}40`}`,
                background: showDebug ? `${radarColor}25` : "transparent",
                color: showDebug ? radarColor : C.muted,
                cursor: "pointer",
              }}
            >
              DBG
            </button>
            <span
              style={{
                fontSize: 9,
                fontWeight: 700,
                color: statusColor,
                letterSpacing: "0.6px",
                fontFamily: "monospace",
                background: `${statusColor}18`,
                border: `1px solid ${statusColor}40`,
                padding: "1px 6px",
                borderRadius: 3,
              }}
            >
              {effectiveStatus}
            </span>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 10,
            fontSize: 9,
            fontFamily: "monospace",
            color: C.muted,
          }}
        >
          {ipAddress && (
            <span>
              TCP: <span style={{ color: C.text }}>{ipAddress}:{port ?? "N/A"}</span>
            </span>
          )}
          <span>
            Targets: <span style={{ color: radarColor, fontWeight: 700 }}>{stats.total}</span>
          </span>
          <span>
            Range: <span style={{ color: radarColor, fontWeight: 700 }}>{effectiveRangeKm.toFixed(1)}km</span>
          </span>
          {bearingDeg !== undefined && fovDeg !== undefined && (
            <span>
              FOV: <span style={{ color: C.text }}>{bearingDeg}°/{fovDeg}°</span>
            </span>
          )}
          {stats.critical > 0 && (
            <span style={{ color: "#ef4444", fontWeight: 700 }}>
              CRIT: {stats.critical}
            </span>
          )}
          {isInvalidRange && (
            <span style={{ color: "#ef4444", fontWeight: 700 }}>
              [INVALID RANGE]
            </span>
          )}
        </div>
      </div>

      <div
        ref={wrapRef}
        style={{
          flex: 1,
          display: "flex",
          position: "relative",
          alignItems: "center",
          justifyContent: "center",
          minHeight: 0,
          overflow: "hidden",
          padding: 4,
        }}
      >
        <canvas
          ref={canvasRef}
          onClick={handleCanvasClick}
          style={{
            width: `${canvasSide}px`,
            height: `${canvasSide}px`,
            cursor: "crosshair",
            display: "block",
            borderRadius: "50%",
            border: `1px solid ${radarColor}30`,
            boxShadow: `0 0 16px ${radarColor}15`,
            flexShrink: 0,
          }}
        />

        {showDebug && (
          <div
            style={{
              position: "absolute",
              top: 6,
              left: 6,
              background: "rgba(5, 15, 25, 0.88)",
              border: `1px solid ${radarColor}80`,
              borderRadius: 4,
              padding: "4px 8px",
              fontSize: 9,
              fontFamily: "monospace",
              color: radarColor,
              pointerEvents: "none",
              zIndex: 10,
              lineHeight: 1.4,
            }}
          >
            <div>SCOPE: {canvasSide}×{canvasSide}px (DPR: {typeof window !== "undefined" ? window.devicePixelRatio : 1})</div>
            <div>RANGE: {effectiveRangeKm.toFixed(1)}km | FOV: {fovDeg ?? 360}° | BRG: {bearingDeg ?? 0}°</div>
            <div>TARGETS: {targets.length} active</div>
            <div>STATUS: {effectiveStatus}</div>
          </div>
        )}
      </div>
    </div>
  );
});

RadarCellInner.displayName = "RadarCell";

export default React.memo(RadarCellInner);
