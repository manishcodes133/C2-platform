/**
 * RadarCell — Individual radar scope within the multi-radar command grid.
 * Independent canvas, sweep, and target stream per radar unit.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DroneTarget } from "../useAntiDroneData";
import { drawRadarScope, type ScopeTarget, type ScopeConfig } from "./RadarCanvas";
import type { RadarStatus } from "./useMultiRadar";
import { getRadarPpiTheme } from "./radarThemeTokens";
import RadarDiagnosticsPopup from "./RadarDiagnosticsPopup";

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
  style?: React.CSSProperties;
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
    style,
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

  const ppiTheme = useMemo(
    () => getRadarPpiTheme(isDark, radarColor),
    [isDark, radarColor]
  );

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
    theme: ppiTheme,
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
      theme: ppiTheme,
    };
  }, [effectiveRangeKm, rings, isDark, lockedTarget, display, radarColor, bearingDeg, fovDeg, ppiTheme]);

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
        history[t.id] = ([...hist, [t.lat, t.lon, now]] as [number, number, number][]).slice(-600);
      }
      const recent = (history[t.id] ?? []).filter(([, , ts]) => now - ts <= TRAIL_WINDOW_MS);
      return toScopeTarget(t, rangeKm, recent, radarLat, radarLon);
    });

    Object.keys(history).forEach((id) => {
      if (!seenIds.has(id)) delete history[id];
    });
  }, [targets, rangeKm, radarLat, radarLon]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    let rafId: number | null = null;
    const measure = () => {
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (w > 0 && h > 0) {
        // Maximize circle diameter to use 100% of usable area within square ratio
        const side = Math.max(120, Math.floor(Math.min(w - 6, h - 6)));
        setCanvasSide((prev) => (Math.abs(prev - side) >= 1 ? side : prev));
      }
    };

    const ro = new ResizeObserver(() => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(measure);
    });
    ro.observe(wrap);
    measure();

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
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
  const statusColor = (STATUS_COLOR as Record<string, string>)[effectiveStatus] ?? (STATUS_COLOR as Record<string, string>)[radarStatus] ?? C.muted;
  const isUuid = (val?: string) => Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim()));
  const cleanName = radarName && typeof radarName === "string" ? radarName.trim() : "";
  const displayName = cleanName && !isUuid(cleanName) ? cleanName : "Unnamed Radar";

  return (
    <div
      ref={ref}
      className={className}
      style={{
        display: "flex",
        flexDirection: "column",
        background: C.panel,
        border: `1.5px solid ${radarColor}60`,
        borderRadius: 8,
        overflow: "hidden",
        boxShadow: `inset 0 0 12px ${radarColor}15, 0 0 16px ${radarColor}08`,
        height: "100%",
        width: "100%",
        minHeight: 0,
        minWidth: 0,
        boxSizing: "border-box",
        ...style,
      }}
    >
      {/* ── Header: Name, Secondary ID, DBG button, Status Badge ── */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 0,
          borderBottom: `1px solid ${radarColor}35`,
          background: isDark
            ? `linear-gradient(90deg, ${radarColor}18 0%, rgba(6,13,26,0.6) 100%)`
            : `linear-gradient(90deg, ${radarColor}15 0%, rgba(241,245,249,0.95) 100%)`,
          flexShrink: 0,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            padding: "6px 12px 4px",
            minHeight: 36,
          }}
        >
          {/* Left: Indicator dot, Primary Radar Name */}
          <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0, flex: 1 }}>
            <div
              style={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                background: radarColor,
                boxShadow: `0 0 8px ${radarColor}`,
                flexShrink: 0,
              }}
            />
            <span
              title={displayName}
              style={{
                fontSize: 14,
                fontWeight: 800,
                color: C.text,
                letterSpacing: "0.8px",
                textTransform: "uppercase",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                maxWidth: "280px",
              }}
            >
              {displayName}
            </span>
          </div>

          {/* Right: DBG Toggle and Status Badge */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            <button
              onClick={() => setShowDebug((v) => !v)}
              title="Toggle Radar Diagnostics (DBG / DEG)"
              aria-label="Toggle Radar Diagnostics (DBG / DEG)"
              aria-expanded={showDebug}
              data-testid="radar-debug-btn"
              style={{
                fontSize: 10,
                fontFamily: "'Roboto Mono', monospace",
                fontWeight: 700,
                padding: "2px 7px",
                borderRadius: 4,
                border: `1px solid ${showDebug ? radarColor : `${radarColor}40`}`,
                background: showDebug ? `${radarColor}30` : "transparent",
                color: showDebug ? (isDark ? "#ffffff" : radarColor) : C.muted,
                boxShadow: showDebug ? `0 0 8px ${radarColor}40` : "none",
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              DBG
            </button>
            <span
              style={{
                fontSize: 10,
                fontWeight: 800,
                color: statusColor,
                letterSpacing: "0.8px",
                fontFamily: "'Roboto Mono', monospace",
                background: `${statusColor}18`,
                border: `1px solid ${statusColor}50`,
                padding: "3px 8px",
                borderRadius: 4,
                textTransform: "uppercase",
                boxShadow: `0 0 6px ${statusColor}20`,
              }}
            >
              ● {effectiveStatus}
            </span>
          </div>
        </div>

        {/* ── Metadata Row: 4-column aligned grid with clear labels and values ── */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
            gap: "4px 10px",
            padding: "3px 12px 5px",
            borderTop: `1px solid ${radarColor}20`,
            background: isDark ? "rgba(0,0,0,0.18)" : "rgba(0,0,0,0.03)",
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 9, color: C.muted, textTransform: "uppercase", letterSpacing: "0.5px", fontWeight: 700 }}>Range</div>
            <div style={{ fontSize: 11.5, color: radarColor, fontWeight: 800, fontFamily: "'Roboto Mono', monospace" }}>
              {effectiveRangeKm < 10 ? `${effectiveRangeKm.toFixed(2)} km` : `${effectiveRangeKm.toFixed(1)} km`}
            </div>
          </div>

          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 9, color: C.muted, textTransform: "uppercase", letterSpacing: "0.5px", fontWeight: 700 }}>Bearing / FOV</div>
            <div style={{ fontSize: 11, color: C.text, fontWeight: 700, fontFamily: "'Roboto Mono', monospace", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {bearingDeg !== undefined && fovDeg !== undefined ? `${bearingDeg}° / ${fovDeg}°` : "360°"}
            </div>
          </div>

          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 9, color: C.muted, textTransform: "uppercase", letterSpacing: "0.5px", fontWeight: 700 }}>Tracks</div>
            <div style={{ fontSize: 11.5, color: stats.total > 0 ? (isDark ? "#00FF9C" : "#16a34a") : C.muted, fontWeight: 800, fontFamily: "'Roboto Mono', monospace" }}>
              {stats.total.toString().padStart(2, "0")} {stats.critical > 0 ? <span style={{ color: "#dc2626", fontSize: 9.5 }}>(!{stats.critical})</span> : ""}
            </div>
          </div>

          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 9, color: C.muted, textTransform: "uppercase", letterSpacing: "0.5px", fontWeight: 700 }}>Connection</div>
            <div style={{ fontSize: 10.5, color: C.text, fontWeight: 700, fontFamily: "'Roboto Mono', monospace", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={ipAddress ? `${ipAddress}:${port ?? "N/A"}` : "LOCAL"}>
              {ipAddress ? `${ipAddress}:${port ?? ""}` : "TCP / AUTO"}
            </div>
          </div>
        </div>
      </div>

      <div
        ref={wrapRef}
        style={{
          flex: "1 1 0%",
          display: "flex",
          position: "relative",
          alignItems: "center",
          justifyContent: "center",
          minHeight: 0,
          minWidth: 0,
          width: "100%",
          height: "100%",
          overflow: "hidden",
          padding: 4,
          boxSizing: "border-box",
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
            border: isDark ? `1px solid ${radarColor}40` : `1.5px solid ${ppiTheme.outerRing}`,
            boxShadow: isDark ? `0 0 16px ${radarColor}15` : `0 2px 8px rgba(0, 40, 80, 0.08)`,
            background: ppiTheme.background,
            flexShrink: 0,
          }}
        />

        {showDebug && (
          <RadarDiagnosticsPopup
            radarId={radarId}
            radarName={displayName}
            radarColor={radarColor}
            canvasSide={canvasSide}
            dpr={typeof window !== "undefined" ? window.devicePixelRatio : 1}
            effectiveRangeKm={effectiveRangeKm}
            bearingDeg={bearingDeg}
            fovDeg={fovDeg}
            targetsCount={targets.length}
            criticalCount={stats.critical}
            effectiveStatus={effectiveStatus}
            statusColor={statusColor}
            ipAddress={ipAddress}
            port={port}
            isDark={isDark}
            onClose={() => setShowDebug(false)}
          />
        )}
      </div>
    </div>
  );
});

RadarCellInner.displayName = "RadarCell";

export default React.memo(RadarCellInner);
