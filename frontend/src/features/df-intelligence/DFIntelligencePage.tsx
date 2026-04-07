import React, { useCallback, useEffect, useRef, useState } from "react";
import { DFProvider, useDFContext } from "./context/DFContext";
import DFDevicePanel from "./components/DFDevicePanel";
import MapView from "./components/MapView";
import CompassPanel from "./components/CompassPanel";
import RssiChartPanel from "./components/RssiChartPanel";
import SpectrumChart from "./components/SpectrumChart";
import WaterfallChart from "./components/WaterfallChart";
import FrequencyTable from "./components/FrequencyTable";
import { useTheme } from "../../context/ThemeContext";

type ViewportState = {
  width: number;
  height: number;
};

type LayoutState = {
  leftWidth: number;
  rightWidth: number;
  bottomHeight: number;
  bottomTableWidth: number;
  bottomCompassWidth: number;
  spectrumHeight: number;
};

type ResizeHandleProps = {
  direction: "horizontal" | "vertical";
  onMouseDown: (event: React.MouseEvent<HTMLDivElement>) => void;
  color: string;
};

const LAYOUT_STORAGE_KEY = "ui.df.layout.v5";
const DEFAULT_LAYOUT: LayoutState = {
  leftWidth: 240,
  rightWidth: 360,
  bottomHeight: 360,
  bottomTableWidth: 1080,
  bottomCompassWidth: 300,
  spectrumHeight: 240,
};
const HANDLE_SIZE = 8;
const LEFT_MIN_WIDTH = 180;
const RIGHT_MIN_WIDTH = 280;
const CENTER_MIN_WIDTH = 360;
const MAIN_MIN_HEIGHT = 360;
const BOTTOM_MIN_HEIGHT = 260;
const BOTTOM_TABLE_MIN_WIDTH = 760;
const BOTTOM_COMPASS_MIN_WIDTH = 280;
const BOTTOM_RSSI_MIN_WIDTH = 300;
const SPECTRUM_MIN_HEIGHT = 160;
const WATERFALL_MIN_HEIGHT = 190;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function loadLayoutState() {
  if (typeof window === "undefined") {
    return DEFAULT_LAYOUT;
  }

  try {
    const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_LAYOUT;
    }

    const parsed = JSON.parse(raw) as Partial<LayoutState>;
    return {
      leftWidth: typeof parsed.leftWidth === "number" ? parsed.leftWidth : DEFAULT_LAYOUT.leftWidth,
      rightWidth: typeof parsed.rightWidth === "number" ? parsed.rightWidth : DEFAULT_LAYOUT.rightWidth,
      bottomHeight: typeof parsed.bottomHeight === "number" ? parsed.bottomHeight : DEFAULT_LAYOUT.bottomHeight,
      bottomTableWidth: typeof parsed.bottomTableWidth === "number" ? parsed.bottomTableWidth : DEFAULT_LAYOUT.bottomTableWidth,
      bottomCompassWidth: typeof parsed.bottomCompassWidth === "number" ? parsed.bottomCompassWidth : DEFAULT_LAYOUT.bottomCompassWidth,
      spectrumHeight: typeof parsed.spectrumHeight === "number" ? parsed.spectrumHeight : DEFAULT_LAYOUT.spectrumHeight,
    };
  } catch {
    return DEFAULT_LAYOUT;
  }
}

function ResizeHandle({ direction, onMouseDown, color }: ResizeHandleProps) {
  return (
    <div
      onMouseDown={onMouseDown}
      role="separator"
      aria-orientation={direction}
      style={{
        position: "relative",
        cursor: direction === "vertical" ? "col-resize" : "row-resize",
        background: "transparent",
        minWidth: direction === "vertical" ? HANDLE_SIZE : undefined,
        minHeight: direction === "horizontal" ? HANDLE_SIZE : undefined,
        userSelect: "none",
        touchAction: "none",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: direction === "vertical" ? "0 2px" : "2px 0",
          borderRadius: 999,
          background: `${color}30`,
        }}
      />
    </div>
  );
}

function Dashboard() {
  const { filteredRecords, systemIds, selectedSystems, wsStatus } = useDFContext();
  const { theme } = useTheme();
  const dashboardRef = useRef<HTMLDivElement>(null);
  const splitLayoutRef = useRef<HTMLDivElement>(null);
  const columnLayoutRef = useRef<HTMLDivElement>(null);
  const chartLayoutRef = useRef<HTMLDivElement>(null);
  const bottomRowRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<LayoutState>(() => loadLayoutState());
  const [viewport, setViewport] = useState<ViewportState>({ width: 0, height: 0 });

  const activeIds = selectedSystems.length > 0 ? selectedSystems : systemIds;
  const wsColor = wsStatus === "live" ? "#4ade80" : wsStatus === "connecting" ? "#fbbf24" : "#f87171";
  const accentColor = theme.colors.primary;
  const mutedColor = theme.colors.textSecondary;

  useEffect(() => {
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
  }, [layout]);

  useEffect(() => {
    const node = dashboardRef.current;
    if (!node || typeof ResizeObserver === "undefined") {
      return undefined;
    }

    const syncViewport = () => {
      setViewport({
        width: node.clientWidth,
        height: node.clientHeight,
      });
    };

    syncViewport();

    const observer = new ResizeObserver(() => {
      syncViewport();
    });

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const isWideLayout = viewport.width >= 1500 && viewport.height >= 760;
  const isMediumLayout = !isWideLayout && viewport.width >= 1080;
  const useAdaptiveLayout = !isWideLayout;

  const splitGridRows = isWideLayout
    ? `minmax(${MAIN_MIN_HEIGHT}px, 1fr) ${HANDLE_SIZE}px minmax(${layout.bottomHeight}px, auto)`
    : isMediumLayout
      ? "minmax(480px, auto) minmax(420px, auto)"
      : "repeat(2, minmax(360px, auto))";

  const topGridColumns = isWideLayout
    ? `${layout.leftWidth}px ${HANDLE_SIZE}px minmax(${CENTER_MIN_WIDTH}px, 1fr) ${HANDLE_SIZE}px ${layout.rightWidth}px`
    : isMediumLayout
      ? "minmax(240px, 320px) minmax(0, 1fr)"
      : "minmax(0, 1fr)";

  const topGridAreas = isWideLayout
    ? undefined
    : isMediumLayout
      ? '"left center" "right right"'
      : '"left" "center" "right"';

  const bottomGridColumns = isWideLayout
    ? `${layout.bottomTableWidth}px ${HANDLE_SIZE}px ${layout.bottomCompassWidth}px ${HANDLE_SIZE}px minmax(${BOTTOM_RSSI_MIN_WIDTH}px, 1fr)`
    : isMediumLayout
      ? "minmax(0, 1.4fr) minmax(0, 1fr)"
      : "minmax(0, 1fr)";

  const bottomGridAreas = isWideLayout
    ? undefined
    : isMediumLayout
      ? '"table table" "compass rssi"'
      : '"table" "compass" "rssi"';

  const chartGridRows = isWideLayout
    ? `${layout.spectrumHeight}px ${HANDLE_SIZE}px minmax(${WATERFALL_MIN_HEIGHT}px, 1fr)`
    : "minmax(240px, 1fr) minmax(260px, 1fr)";

  const topSectionMinHeight = isWideLayout ? 620 : 0;
  const wideLayoutMinHeight = MAIN_MIN_HEIGHT + HANDLE_SIZE + layout.bottomHeight + 32;

  const startColumnResize = useCallback((side: "left" | "right", event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = side === "left" ? layout.leftWidth : layout.rightWidth;
    const totalWidth = columnLayoutRef.current?.clientWidth ?? 0;
    const available = totalWidth - HANDLE_SIZE * 2 - CENTER_MIN_WIDTH;
    const maxLeft = Math.max(LEFT_MIN_WIDTH, available - layout.rightWidth);
    const maxRight = Math.max(RIGHT_MIN_WIDTH, available - layout.leftWidth);

    const onMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientX - startX;
      setLayout((current: LayoutState) => ({
        ...current,
        leftWidth: side === "left"
          ? clamp(startWidth + delta, LEFT_MIN_WIDTH, maxLeft)
          : current.leftWidth,
        rightWidth: side === "right"
          ? clamp(startWidth - delta, RIGHT_MIN_WIDTH, maxRight)
          : current.rightWidth,
      }));
    };

    const onUp = () => {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };

    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, [layout.leftWidth, layout.rightWidth]);

  const startBottomResize = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = layout.bottomHeight;
    const totalHeight = splitLayoutRef.current?.clientHeight ?? 0;
    const maxBottom = Math.max(BOTTOM_MIN_HEIGHT, totalHeight - HANDLE_SIZE - MAIN_MIN_HEIGHT);

    const onMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientY - startY;
      setLayout((current: LayoutState) => ({
        ...current,
        bottomHeight: clamp(startHeight - delta, BOTTOM_MIN_HEIGHT, maxBottom),
      }));
    };

    const onUp = () => {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };

    document.body.style.cursor = "row-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, [layout.bottomHeight]);

  const startRightStackResize = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = layout.spectrumHeight;
    const totalHeight = chartLayoutRef.current?.clientHeight ?? 0;
    const maxSpectrum = Math.max(SPECTRUM_MIN_HEIGHT, totalHeight - HANDLE_SIZE - WATERFALL_MIN_HEIGHT);

    const onMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientY - startY;
      setLayout((current: LayoutState) => ({
        ...current,
        spectrumHeight: clamp(startHeight + delta, SPECTRUM_MIN_HEIGHT, maxSpectrum),
      }));
    };

    const onUp = () => {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };

    document.body.style.cursor = "row-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, [layout.spectrumHeight]);

  const startBottomColumnResize = useCallback((side: "table" | "compass", event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = side === "table" ? layout.bottomTableWidth : layout.bottomCompassWidth;
    const totalWidth = bottomRowRef.current?.clientWidth ?? 0;
    const available = totalWidth - HANDLE_SIZE * 2;
    const maxTable = Math.max(BOTTOM_TABLE_MIN_WIDTH, available - layout.bottomCompassWidth - BOTTOM_RSSI_MIN_WIDTH);
    const maxCompass = Math.max(BOTTOM_COMPASS_MIN_WIDTH, available - layout.bottomTableWidth - BOTTOM_RSSI_MIN_WIDTH);

    const onMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientX - startX;
      setLayout((current: LayoutState) => ({
        ...current,
        bottomTableWidth: side === "table"
          ? clamp(startWidth + delta, BOTTOM_TABLE_MIN_WIDTH, maxTable)
          : current.bottomTableWidth,
        bottomCompassWidth: side === "compass"
          ? clamp(startWidth + delta, BOTTOM_COMPASS_MIN_WIDTH, maxCompass)
          : current.bottomCompassWidth,
      }));
    };

    const onUp = () => {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };

    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, [layout.bottomCompassWidth, layout.bottomTableWidth]);

  return (
    <div ref={dashboardRef} style={{
      background: theme.colors.background,
      display: "flex", flexDirection: "column",
      minHeight: "100%",
      gap: 12, padding: 14,
      fontFamily: theme.typography.fontFamily,
      boxSizing: "border-box",
      overflow: "auto",
    }}>

      {/* Status bar */}
      <div style={{
        flexShrink: 0, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap",
        padding: "9px 16px", background: theme.colors.surface,
        border: `1px solid ${theme.colors.border}`, borderRadius: 10,
        boxShadow: theme.shadows.sm,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 8, height: 8, borderRadius: "50%", background: wsColor, boxShadow: `0 0 8px ${wsColor}` }} />
          <span style={{ fontSize: 13, fontWeight: 700, color: accentColor, letterSpacing: "1px" }}>DF INTELLIGENCE</span>
          <span style={{ fontSize: 11, color: mutedColor, fontWeight: 500 }}>DIRECTION FINDER COMMAND CENTER</span>
        </div>
        <div style={{ display: "flex", gap: 20, marginLeft: "auto", flexWrap: "wrap" }}>
          {([
            { label: "SYSTEMS",  value: String(systemIds.length),       color: accentColor },
            { label: "SELECTED", value: String(activeIds.length),       color: "#4ade80" },
            { label: "RECORDS",  value: String(filteredRecords.length), color: "#fbbf24" },
          ] as { label: string; value: string; color: string }[]).map(({ label, value, color }) => (
            <div key={label} style={{ textAlign: "center" }}>
              <div style={{ fontSize: 20, fontWeight: 700, color, lineHeight: 1 }}>{value}</div>
              <div style={{ fontSize: 10, color: mutedColor, marginTop: 3, letterSpacing: "0.4px", fontWeight: 500 }}>{label}</div>
            </div>
          ))}
        </div>
        <div style={{ padding: "5px 14px", borderRadius: 20, background: `${wsColor}15`, border: `1px solid ${wsColor}40`, fontSize: 11, color: wsColor, fontWeight: 600 }}>
          WS: {wsStatus.toUpperCase()}
        </div>
      </div>

      <div
        ref={splitLayoutRef}
        style={{
          flex: "0 0 auto",
          minHeight: isWideLayout ? wideLayoutMinHeight : topSectionMinHeight,
          minWidth: isWideLayout ? LEFT_MIN_WIDTH + CENTER_MIN_WIDTH + RIGHT_MIN_WIDTH + HANDLE_SIZE * 2 + 24 : 0,
          display: "grid",
          gap: useAdaptiveLayout ? 12 : 0,
          gridTemplateRows: splitGridRows,
        }}
      >
        <div
          ref={columnLayoutRef}
          style={{
            minHeight: 0,
            minWidth: 0,
            display: "grid",
            gap: useAdaptiveLayout ? 12 : 0,
            gridTemplateColumns: topGridColumns,
            gridTemplateAreas: topGridAreas,
            gridAutoRows: useAdaptiveLayout ? "minmax(300px, auto)" : undefined,
          }}
        >
          <div style={{ minWidth: 0, minHeight: 0, paddingRight: isWideLayout ? 6 : 0, gridArea: isWideLayout ? undefined : "left" }}>
            <DFDevicePanel />
          </div>

          {isWideLayout && (
            <ResizeHandle direction="vertical" onMouseDown={(event) => startColumnResize("left", event)} color={accentColor} />
          )}

          <div style={{ minWidth: 0, minHeight: 0, padding: isWideLayout ? "0 6px" : 0, gridArea: isWideLayout ? undefined : "center" }}>
            <MapView />
          </div>

          {isWideLayout && (
            <ResizeHandle direction="vertical" onMouseDown={(event) => startColumnResize("right", event)} color={accentColor} />
          )}

          <div
            ref={chartLayoutRef}
            style={{
              minWidth: 0,
              minHeight: 0,
              paddingLeft: isWideLayout ? 6 : 0,
              display: "grid",
              gap: isWideLayout ? 0 : 12,
              gridArea: isWideLayout ? undefined : "right",
              gridTemplateRows: chartGridRows,
            }}
          >
            <div style={{ minHeight: 0, paddingBottom: isWideLayout ? 6 : 0 }}>
              <SpectrumChart />
            </div>
            {isWideLayout && (
              <ResizeHandle direction="horizontal" onMouseDown={startRightStackResize} color={accentColor} />
            )}
            <div style={{ minHeight: 0, paddingTop: isWideLayout ? 6 : 0 }}>
              <WaterfallChart />
            </div>
          </div>
        </div>

        {isWideLayout && (
          <ResizeHandle direction="horizontal" onMouseDown={startBottomResize} color={accentColor} />
        )}

        <div
          ref={bottomRowRef}
          style={{
            minHeight: 0,
            minWidth: 0,
            paddingTop: isWideLayout ? 18 : 0,
            display: "grid",
            alignItems: isWideLayout ? "start" : undefined,
            gap: useAdaptiveLayout ? 12 : 0,
            gridTemplateColumns: bottomGridColumns,
            gridTemplateAreas: bottomGridAreas,
            gridAutoRows: useAdaptiveLayout ? "minmax(280px, auto)" : undefined,
          }}
        >
          <div style={{ minWidth: 0, minHeight: 0, paddingRight: isWideLayout ? 6 : 0, display: "flex", alignSelf: "stretch", gridArea: isWideLayout ? undefined : "table" }}>
            <FrequencyTable />
          </div>
          {isWideLayout && (
            <ResizeHandle direction="vertical" onMouseDown={(event) => startBottomColumnResize("table", event)} color={accentColor} />
          )}
          <div style={{ minWidth: 0, minHeight: 0, padding: isWideLayout ? "0 6px" : 0, display: "flex", alignSelf: isWideLayout ? "start" : undefined, gridArea: isWideLayout ? undefined : "compass" }}>
            <CompassPanel />
          </div>
          {isWideLayout && (
            <ResizeHandle direction="vertical" onMouseDown={(event) => startBottomColumnResize("compass", event)} color={accentColor} />
          )}
          <div style={{ minWidth: 0, minHeight: 0, paddingLeft: isWideLayout ? 6 : 0, display: "flex", alignSelf: isWideLayout ? "start" : undefined, gridArea: isWideLayout ? undefined : "rssi" }}>
            <RssiChartPanel />
          </div>
        </div>
      </div>

      <style>{`
        @keyframes dfPulse { 0%,100%{opacity:1} 50%{opacity:0.35} }
        @keyframes dfDash { to { stroke-dashoffset: -20; } }
        .df-line { animation: dfDash 1.2s linear infinite; }
      `}</style>
    </div>
  );
}

export default function DFIntelligencePage() {
  return (
    <DFProvider>
      <Dashboard />
    </DFProvider>
  );
}
