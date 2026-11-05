/**
 * RadarGrid — Industrial-Grade Dynamic Multi-Radar Tactical Grid Layout
 *
 * Full-screen space utilization, container-aware dynamic grid geometry,
 * equal card sizing, zero empty central voids, and defensive Command & Control aesthetics.
 *
 * Layout Architecture:
 *   1 radar  → 100% full-width, 100% full-height single scope
 *   2 radars → 2 equal cards horizontally side-by-side
 *   3 radars → 3 equal cards in one row on desktop (>=960px); balanced 2+1 on compact viewports
 *   4 radars → 2×2 equal command grid
 *   5 radars → 3 + 2 balanced grid across 6-column subgrid (zero blank gaps)
 *   6 radars → 3×2 equal command grid
 *   7 radars → 3 + 3 + 1 balanced grid
 *   8 radars → 3 + 3 + 2 balanced grid across 6-column subgrid
 *   9 radars → 3×3 equal command grid
 *   >9 radars → dynamically extended 3 or 4-column grid with smooth vertical scrolling
 */
import React, { useMemo, useCallback, useRef, useState, useEffect } from "react";
import type { DroneTarget } from "../useAntiDroneData";
import RadarCell from "./RadarCell";
import type { RadarNode } from "./useMultiRadar";
import { RADAR_COLORS } from "./useMultiRadar";
import "./radar-grid.css";

export interface RadarGridProps {
  selectedRadarIds: Set<string>;
  radars: RadarNode[];
  targets: DroneTarget[];
  radarData?: Record<string, DroneTarget[]>;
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
  pageStatus?: "initializing" | "loading" | "ready" | "degraded" | "error";
}

interface DynamicLayout {
  cols: number;
  rows: number;
  templateColumns: string;
  templateRows: string;
  isScrollable: boolean;
  layoutClass: string;
  radarIds: string[];
  getCellStyle?: (index: number) => React.CSSProperties;
}

function calculateDynamicLayout(
  selectedIds: Set<string>,
  width: number,
  height: number,
): DynamicLayout {
  const radarIds = Array.from(selectedIds);
  const count = radarIds.length;

  if (count <= 1) {
    return {
      cols: 1,
      rows: 1,
      templateColumns: "1fr",
      templateRows: "1fr",
      isScrollable: false,
      layoutClass: "ad-radar-grid--1",
      radarIds,
      getCellStyle: () => ({
        gridColumn: "1 / -1",
        width: "100%",
        height: "100%",
      }),
    };
  }

  if (count === 2) {
    const stack = width > 0 && width < 640;
    return {
      cols: stack ? 1 : 2,
      rows: stack ? 2 : 1,
      templateColumns: stack ? "1fr" : "repeat(2, minmax(0, 1fr))",
      templateRows: stack
        ? (height >= 460 ? "repeat(2, minmax(0, 1fr))" : "repeat(2, minmax(230px, 1fr))")
        : "1fr",
      isScrollable: stack && height > 0 && height < 460,
      layoutClass: stack ? "ad-radar-grid--2-stack" : "ad-radar-grid--2",
      radarIds,
      getCellStyle: () => ({
        width: "100%",
        height: "100%",
      }),
    };
  }

  if (count === 3) {
    // Wide desktop layout: 3 equal cards in ONE row
    const wideEnoughFor3InRow = width >= 960 || width === 0;
    if (wideEnoughFor3InRow) {
      return {
        cols: 3,
        rows: 1,
        templateColumns: "repeat(3, minmax(0, 1fr))",
        templateRows: "1fr",
        isScrollable: false,
        layoutClass: "ad-radar-grid--3-row",
        radarIds,
        getCellStyle: () => ({
          width: "100%",
          height: "100%",
        }),
      };
    }

    // Medium width (600px - 959px): 2 rows. Row 1 has 2 cards, Row 2 has 1 card spanning 100% width
    const canDo2Cols = width >= 600;
    if (canDo2Cols) {
      const needScroll = height > 0 && height < 480;
      return {
        cols: 2,
        rows: 2,
        templateColumns: "repeat(2, minmax(0, 1fr))",
        templateRows: needScroll ? "repeat(2, minmax(240px, 1fr))" : "repeat(2, minmax(0, 1fr))",
        isScrollable: needScroll,
        layoutClass: "ad-radar-grid--3-balanced",
        radarIds,
        getCellStyle: (idx: number) => ({
          gridColumn: idx === 2 ? "1 / -1" : undefined,
          width: "100%",
          height: "100%",
        }),
      };
    }

    // Narrow screens (< 600px): stacked
    return {
      cols: 1,
      rows: 3,
      templateColumns: "1fr",
      templateRows: "repeat(3, minmax(230px, 1fr))",
      isScrollable: true,
      layoutClass: "ad-radar-grid--3-stack",
      radarIds,
      getCellStyle: () => ({
        width: "100%",
        height: "100%",
      }),
    };
  }

  if (count === 4) {
    const needScroll = height > 0 && height < 480;
    return {
      cols: 2,
      rows: 2,
      templateColumns: "repeat(2, minmax(0, 1fr))",
      templateRows: needScroll ? "repeat(2, minmax(240px, 1fr))" : "repeat(2, minmax(0, 1fr))",
      isScrollable: needScroll,
      layoutClass: "ad-radar-grid--4",
      radarIds,
      getCellStyle: () => ({
        width: "100%",
        height: "100%",
      }),
    };
  }

  if (count === 5) {
    // 3 + 2 balanced grid on 6-column base grid (Row 1 spans 2 each, Row 2 spans 3 each)
    const wideEnough = width >= 900 || width === 0;
    if (wideEnough) {
      const needScroll = height > 0 && height < 480;
      return {
        cols: 6,
        rows: 2,
        templateColumns: "repeat(6, minmax(0, 1fr))",
        templateRows: needScroll ? "repeat(2, minmax(240px, 1fr))" : "repeat(2, minmax(0, 1fr))",
        isScrollable: needScroll,
        layoutClass: "ad-radar-grid--5-balanced",
        radarIds,
        getCellStyle: (idx: number) => ({
          gridColumn: idx < 3 ? "span 2" : "span 3",
          width: "100%",
          height: "100%",
        }),
      };
    }

    return {
      cols: 2,
      rows: 3,
      templateColumns: "repeat(2, minmax(0, 1fr))",
      templateRows: "repeat(3, minmax(230px, 1fr))",
      isScrollable: true,
      layoutClass: "ad-radar-grid--5-scroll",
      radarIds,
      getCellStyle: (idx: number) => ({
        gridColumn: idx === 4 ? "1 / -1" : undefined,
        width: "100%",
        height: "100%",
      }),
    };
  }

  if (count === 6) {
    const wide = width >= 900 || width === 0;
    if (wide) {
      const needScroll = height > 0 && height < 480;
      return {
        cols: 3,
        rows: 2,
        templateColumns: "repeat(3, minmax(0, 1fr))",
        templateRows: needScroll ? "repeat(2, minmax(240px, 1fr))" : "repeat(2, minmax(0, 1fr))",
        isScrollable: needScroll,
        layoutClass: "ad-radar-grid--6",
        radarIds,
        getCellStyle: () => ({
          width: "100%",
          height: "100%",
        }),
      };
    }

    return {
      cols: 2,
      rows: 3,
      templateColumns: "repeat(2, minmax(0, 1fr))",
      templateRows: "repeat(3, minmax(230px, 1fr))",
      isScrollable: true,
      layoutClass: "ad-radar-grid--6-scroll",
      radarIds,
      getCellStyle: () => ({
        width: "100%",
        height: "100%",
      }),
    };
  }

  if (count === 7) {
    const needScroll = height > 0 && height < 680;
    return {
      cols: 3,
      rows: 3,
      templateColumns: "repeat(3, minmax(0, 1fr))",
      templateRows: needScroll ? "repeat(3, minmax(220px, 1fr))" : "repeat(3, minmax(0, 1fr))",
      isScrollable: needScroll,
      layoutClass: "ad-radar-grid--7",
      radarIds,
      getCellStyle: (idx: number) => ({
        gridColumn: idx === 6 ? "1 / -1" : undefined,
        width: "100%",
        height: "100%",
      }),
    };
  }

  if (count === 8) {
    // 3 + 3 + 2 balanced layout across 6-column base grid
    const needScroll = height > 0 && height < 680;
    return {
      cols: 6,
      rows: 3,
      templateColumns: "repeat(6, minmax(0, 1fr))",
      templateRows: needScroll ? "repeat(3, minmax(220px, 1fr))" : "repeat(3, minmax(0, 1fr))",
      isScrollable: needScroll,
      layoutClass: "ad-radar-grid--8",
      radarIds,
      getCellStyle: (idx: number) => ({
        gridColumn: idx >= 6 ? "span 3" : "span 2",
        width: "100%",
        height: "100%",
      }),
    };
  }

  if (count === 9) {
    const needScroll = height > 0 && height < 680;
    return {
      cols: 3,
      rows: 3,
      templateColumns: "repeat(3, minmax(0, 1fr))",
      templateRows: needScroll ? "repeat(3, minmax(220px, 1fr))" : "repeat(3, minmax(0, 1fr))",
      isScrollable: needScroll,
      layoutClass: "ad-radar-grid--9",
      radarIds,
      getCellStyle: () => ({
        width: "100%",
        height: "100%",
      }),
    };
  }

  // > 9 radars: dynamically extended grid
  const cols = width >= 1600 ? 4 : 3;
  const rows = Math.ceil(count / cols);
  return {
    cols,
    rows,
    templateColumns: `repeat(${cols}, minmax(0, 1fr))`,
    templateRows: `repeat(${rows}, minmax(240px, 1fr))`,
    isScrollable: true,
    layoutClass: "ad-radar-grid--extended",
    radarIds,
    getCellStyle: () => ({
      width: "100%",
      height: "100%",
    }),
  };
}

function filterTargetsByRadar(targets: DroneTarget[], radar: RadarNode): DroneTarget[] {
  return targets.filter((t) => {
    const targetRadarId =
      (t as DroneTarget & { radarId?: string; radar_id?: string }).radarId ??
      (t as DroneTarget & { radar_id?: string }).radar_id;
    if (targetRadarId) {
      return (
        targetRadarId === radar.id ||
        targetRadarId === radar.name ||
        (radar.port && targetRadarId === String(radar.port))
      );
    }
    const id = t.id ?? "";
    if (id.startsWith(`${radar.id}_`) || id.startsWith(`${radar.name}_`)) return true;
    return false;
  });
}

function resolveCellTargets(
  radar: RadarNode,
  targets: DroneTarget[],
  radarData?: Record<string, DroneTarget[]>,
): DroneTarget[] {
  const bucket =
    radarData?.[radar.id] ??
    radarData?.[radar.name] ??
    (radar.port ? radarData?.[String(radar.port)] : undefined);
  if (bucket && bucket.length > 0) {
    return bucket;
  }
  return filterTargetsByRadar(targets, radar);
}

export default React.memo(function RadarGrid({
  selectedRadarIds,
  radars,
  targets,
  radarData,
  lockedTarget,
  onLock,
  display,
  mode,
  rangeKm,
  onRangeChange,
  isDark,
  pageStatus = "ready",
}: RadarGridProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  // Precise container ResizeObserver with requestAnimationFrame throttling
  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;

    let rafId: number | null = null;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setContainerSize((prev) =>
          prev.width === w && prev.height === h ? prev : { width: w, height: h },
        );
      }
    };

    const ro = new ResizeObserver(() => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(measure);
    });

    ro.observe(el);
    measure();

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const layout = useMemo(
    () => calculateDynamicLayout(selectedRadarIds, containerSize.width, containerSize.height),
    [selectedRadarIds, containerSize.width, containerSize.height],
  );

  const radarsList = useMemo(
    () => layout.radarIds.map((id) => radars.find((r) => r.id === id)!).filter(Boolean),
    [layout.radarIds, radars],
  );

  const targetsByRadar = useMemo(() => {
    const result: Record<string, DroneTarget[]> = {};
    radarsList.forEach((radar) => {
      result[radar.id] = resolveCellTargets(radar, targets, radarData);
    });
    return result;
  }, [targets, radarsList, radarData]);

  const handleRangeChange = useCallback(
    (r: number) => onRangeChange(r),
    [onRangeChange],
  );

  if (radarsList.length === 0) {
    if (pageStatus === "initializing" || pageStatus === "loading") {
      return (
        <div
          ref={gridRef}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            height: "100%",
            width: "100%",
            background: "var(--ad-panel, #081626)",
            color: "var(--ad-accent, #00E5FF)",
            fontFamily: "'Roboto Mono', monospace",
            gap: 16,
            padding: 32,
            borderRadius: 8,
            border: "1px solid var(--ad-border, #133454)",
            boxSizing: "border-box",
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: "50%",
              border: "3px solid rgba(0, 229, 255, 0.15)",
              borderTopColor: "var(--ad-accent, #00E5FF)",
              animation: "spin 1s linear infinite",
            }}
          />
          <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: "1px" }}>
            RADAR SYSTEM INITIALIZING...
          </div>
          <div style={{ fontSize: 11, color: "var(--ad-text-muted, #64748b)" }}>
            Loading radar snapshot & synchronizing telemetry streams
          </div>
        </div>
      );
    }

    return (
      <div
        ref={gridRef}
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          height: "100%",
          width: "100%",
          background: "var(--ad-panel, #081626)",
          color: "var(--ad-text-muted, #94a3b8)",
          fontFamily: "'Inter', sans-serif",
          gap: 12,
          padding: 32,
          borderRadius: 8,
          border: "1px solid var(--ad-border, #133454)",
          textAlign: "center",
          boxSizing: "border-box",
        }}
      >
        <div style={{ fontSize: 14, fontWeight: 700, color: "var(--ad-text, #f8fafc)", letterSpacing: "0.5px" }}>
          NO RADAR SYSTEMS CONFIGURED
        </div>
        <div style={{ fontSize: 12, color: "var(--ad-text-muted, #64748b)", maxWidth: 360 }}>
          No active radar assets found. Configure Radar Assets in Admin Settings or verify TCP ports.
        </div>
      </div>
    );
  }

  return (
    <div
      ref={gridRef}
      className={`ad-radar-grid ${layout.layoutClass} ${layout.isScrollable ? "is-scrollable" : ""}`}
      style={{
        display: "grid",
        width: "100%",
        height: "100%",
        minHeight: 0,
        minWidth: 0,
        boxSizing: "border-box",
        gridTemplateColumns: layout.templateColumns,
        gridTemplateRows: layout.templateRows,
        overflowY: layout.isScrollable ? "auto" : "hidden",
        overflowX: "hidden",
      }}
    >
      {radarsList.map((radar, idx) => {
        const radarId = layout.radarIds[idx];
        const radarTargets = targetsByRadar[radarId] ?? [];
        const color = RADAR_COLORS[radarId] ?? radar.color ?? "#00E5FF";
        const cellStyle = layout.getCellStyle?.(idx);

        return (
          <RadarCell
            key={radarId}
            className="ad-radar-cell"
            style={cellStyle}
            radarId={radarId}
            radarName={radar.name}
            radarColor={color}
            radarStatus={radar.status}
            connectionStatus={radar.connection_status}
            ipAddress={radar.ip_address}
            port={radar.port}
            circleRangeKm={radar.circle_range_km}
            bearingDeg={radar.bearing_deg}
            fovDeg={radar.fov_deg}
            radarLat={radar.latitude}
            radarLon={radar.longitude}
            targets={radarTargets}
            lockedTarget={lockedTarget}
            onLock={onLock}
            display={display}
            mode={mode}
            rangeKm={radar.circle_range_km ?? rangeKm}
            onRangeChange={handleRangeChange}
            isDark={isDark}
          />
        );
      })}
    </div>
  );
});
