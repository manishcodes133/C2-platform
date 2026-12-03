import { memo, useMemo, useState, useEffect } from "react";
import { Pause, Play } from "lucide-react";
import Card from "../../../components/ui/Card";
import FrequencyPowerCard from "../../../components/signal-analyzer/FrequencyPowerCard";
import WaterfallCard from "../../../components/signal-analyzer/WaterfallCard";
import { useTheme } from "../../../context/ThemeContext";
import PanelHeaderMeta, { usePanelMaximized } from "./PanelHeaderMeta";
import type { DisplayMode } from "../hooks/useDisplayMode";
import type { SignalData } from "../../../types/signalAnalyzer";
import type { DetectedSignal, DecodioCarrier } from "../types/signalAnalyzer.types";
import type { FeedStatus } from "../feedStatus";

const INTENSITY_STOPS = [
  { color: "#3b82f6", label: "-120 dBm" },
  { color: "#10b981", label: "-90 dBm" },
  { color: "#eab308", label: "-60 dBm" },
  { color: "#f97316", label: "-30 dBm" },
  { color: "#ef4444", label: "0 dBm" },
];

const buttonStyle = (active: boolean, theme: any) => ({
  cursor: "pointer",
  border: active ? "none" : `1px solid ${theme.colors.border}`,
  background: active ? theme.colors.primary : theme.colors.surfaceAlt,
  color: active ? "#ffffff" : theme.colors.textPrimary,
  borderRadius: theme.radius.md,
  padding: `6px 16px`,
  fontWeight: 700,
  minWidth: 96,
  transition: "all 0.2s ease",
  fontFamily: theme.typography.fontFamily,
  fontSize: "12px",
});

const statusButtonStyle = (paused: boolean, theme: any) => ({
  cursor: "pointer",
  border: `1px solid ${paused ? theme.colors.warning : theme.colors.border}`,
  background: theme.colors.surfaceAlt,
  color: paused ? theme.colors.warning : theme.colors.textPrimary,
  borderRadius: theme.radius.md,
  padding: `6px 16px`,
  fontWeight: 700,
  minWidth: 120,
  transition: "all 0.2s ease",
  fontFamily: theme.typography.fontFamily,
  fontSize: "12px",
});

export interface LiveMetadata {
  wsStatus: "disconnected" | "connecting" | "connected";
  deviceId: number;
  centerFrequencyHz: number;
  visibleBandwidthHz: number;
  fftSize: number;
  lastTimestamp: string;
  frameCount: number;
  fps: number;
}

interface RealTimeSpectrumPanelProps {
  dataStatus?: FeedStatus;
  deviceIds?: string[];
  selectedDeviceId?: string | null;
  onDeviceChange?: (id: string) => void;
  spectrum: SignalData;
  waterfallRows: number[][];
  waterfallTimestamps?: string[];
  powerRange: { min: number; max: number };
  displayMode: DisplayMode;
  setDisplayMode: (mode: DisplayMode) => void;
  paused: boolean;
  setPaused: (paused: boolean) => void;
  centerFrequency: number;
  span: number;
  onFollowDevice?: () => void;
  onFrequencyChange?: (center: number, span: number) => void;
  cardRef?: React.RefObject<HTMLDivElement>;
  liveMetadata?: LiveMetadata | null;
  signals?: DetectedSignal[];
  carriers?: DecodioCarrier[];
  selectedStreamId?: string | number | null;
  onSelectCarrier?: (carrier: DecodioCarrier) => void;
}

function RealTimeSpectrumPanel({
  dataStatus = "live",
  deviceIds = [],
  selectedDeviceId,
  onDeviceChange,
  spectrum,
  waterfallRows,
  waterfallTimestamps,
  powerRange,
  displayMode,
  setDisplayMode,
  paused,
  setPaused,
  centerFrequency,
  span,
  onFrequencyChange,
  onFollowDevice,
  cardRef,
  liveMetadata,
  signals,
  carriers,
  selectedStreamId,
  onSelectCarrier,
}: RealTimeSpectrumPanelProps) {
  const { theme } = useTheme();
  const maximized = usePanelMaximized();
  const statusColor = dataStatus === "live" ? "#22c55e" : dataStatus === "server-disconnected" ? "#ef4444" : "#eab308";
  const statusLabel = {live: "LIVE DATA", waiting: "WAITING FOR DATA", stale: "STALE DATA", offline: "DEVICE OFFLINE", "server-disconnected": "SERVER DISCONNECTED"}[dataStatus];

  // Local editable inputs for center frequency and span
  const [centerFreq, setCenterFreq] = useState<string>(() => centerFrequency.toFixed(3));
  const [spanFreq, setSpanFreq] = useState<string>(() => String(span));

  // Configurable visualization parameters retained internally for future Advanced Settings exposure
  const brightness = 0.0;
  const contrast = 1.0;
  const gamma = 1.3;

  // Configurable power display settings matching professional spectrum analyzers
  const [refLevel, setRefLevel] = useState<number>(-20);
  const [displayRange, setDisplayRange] = useState<number>(120);
  const [refLevelInput, setRefLevelInput] = useState<string>("-20");
  const [displayRangeInput, setDisplayRangeInput] = useState<string>("120");
  const [isAutoRef, setIsAutoRef] = useState<boolean>(false);
  const [smoothedPeak, setSmoothedPeak] = useState<number | null>(null);

  useEffect(() => {
    setRefLevelInput(refLevel.toString());
  }, [refLevel]);

  useEffect(() => {
    setDisplayRangeInput(displayRange.toString());
  }, [displayRange]);

  const handleRefLevelSubmit = () => {
    const val = parseFloat(refLevelInput);
    if (Number.isFinite(val)) {
      setRefLevel(val);
    } else {
      setRefLevelInput(refLevel.toString());
    }
  };

  const handleDisplayRangeSubmit = () => {
    const val = parseFloat(displayRangeInput);
    if (Number.isFinite(val) && val > 0) {
      setDisplayRange(val);
    } else {
      setDisplayRangeInput(displayRange.toString());
    }
  };



  // Dynamic Peak tracking and auto-ref update logic (ready for UI engagement in future stages)
  useEffect(() => {
    if (!isAutoRef || !spectrum || !spectrum.power || spectrum.power.length === 0) return;
    const framePeak = Math.max(...spectrum.power);
    const alpha = 0.9; // Smooth smoothing factor
    setSmoothedPeak((prev) => {
      if (prev === null) return framePeak;
      return prev * alpha + framePeak * (1 - alpha);
    });
  }, [spectrum, isAutoRef]);

  useEffect(() => {
    if (isAutoRef && smoothedPeak !== null) {
      const targetRef = Math.ceil((smoothedPeak + 10) / 10) * 10;
      setRefLevel(targetRef);
    }
  }, [smoothedPeak, isAutoRef]);

  // Keep state synchronized when filters update
  useEffect(() => {
    setCenterFreq(centerFrequency.toFixed(3));
    setSpanFreq(String(span));
  }, [centerFrequency, span]);

  const handleCenterFreqSubmit = () => {
    const parsedCenter = parseFloat(centerFreq);
    const parsedSpan = parseFloat(spanFreq);
    if (Number.isFinite(parsedCenter) && parsedCenter > 0 && Number.isFinite(parsedSpan) && parsedSpan > 0 && onFrequencyChange) {
      onFrequencyChange(parsedCenter, parsedSpan);
    }
  };

  const handleSpanFreqSubmit = () => {
    const parsedCenter = parseFloat(centerFreq);
    const parsedSpan = parseFloat(spanFreq);
    if (Number.isFinite(parsedCenter) && parsedCenter > 0 && Number.isFinite(parsedSpan) && parsedSpan > 0 && onFrequencyChange) {
      onFrequencyChange(parsedCenter, parsedSpan);
    }
  };

  const intensityGradient = useMemo(
    () => ({
      background: `linear-gradient(90deg, ${INTENSITY_STOPS.map((stop) => stop.color).join(", ")})`,
    }),
    [],
  );

  return (
    <div ref={cardRef} style={{ display: "flex", flexDirection: "column", minHeight: 0, ...(maximized ? { height: "100%" } : {}) }}>
      <Card style={{ display: "flex", flexDirection: "column", gap: theme.spacing.lg, minHeight: 0, ...(maximized ? { flex: "1 1 auto" } : {}) }}>
        {/* Live Decodio metadata status, rendered in the panel header beside the title */}
        {liveMetadata && (
          <PanelHeaderMeta><div style={{
            display: "flex",
            flexWrap: "nowrap",
            alignItems: "center",
            gap: "10px",
            fontSize: "12px",
            fontFamily: theme.typography.fontFamily,
            color: theme.colors.textPrimary,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: 700 }}>
              <span style={{
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                backgroundColor: statusColor,
                boxShadow: dataStatus === "live" ? "0 0 8px #22c55e" : "none",
              }} />
              <span style={{
                color: statusColor,
                textTransform: "uppercase",
                letterSpacing: "0.5px",
              }}>
                {statusLabel}
              </span>
            </div>

            <div style={{ width: "1px", height: "14px", background: theme.colors.border }} />

            <div><span style={{ color: theme.colors.textSecondary }}>Device:</span> <strong style={{ color: theme.colors.primary }}>#{liveMetadata.deviceId}</strong></div>
            <div><span style={{ color: theme.colors.textSecondary }}>FFT Bins:</span> <strong>{liveMetadata.fftSize.toLocaleString()}</strong></div>
            <div><span style={{ color: theme.colors.textSecondary }}>FPS:</span> <strong>{dataStatus === "live" ? liveMetadata.fps : 0}</strong></div>
            <div><span style={{ color: theme.colors.textSecondary }}>Frames:</span> <strong>{liveMetadata.frameCount.toLocaleString()}</strong></div>
            <div><span style={{ color: theme.colors.textSecondary }}>Updated:</span> <strong>{liveMetadata.lastTimestamp ? new Date(liveMetadata.lastTimestamp).toLocaleTimeString() : "—"}</strong></div>
          </div></PanelHeaderMeta>
        )}

        {/* Single toolbar row: Spectrum | View Center | Span | Ref Level | Range */}
        <div style={{ display: "flex", flexWrap: "nowrap", alignItems: "center", justifyContent: "space-between", width: "100%", minWidth: 0, gap: 6, whiteSpace: "nowrap", overflowX: "auto", scrollbarWidth: "thin" }}>
          <div style={{ fontWeight: 800, color: theme.colors.primary, fontSize: "0.95em", flex: "0 0 auto" }}>{displayMode === "waterfall" ? "Waterfall" : "Spectrum"}</div>

          {/* Compact horizontal controls: Center Freq | Span | Ref Level | Range */}
          <div style={{ display: "flex", flex: "0 0 auto", flexWrap: "nowrap", alignItems: "center", justifyContent: "flex-end", gap: 6, whiteSpace: "nowrap" }}>
            {/* Center Freq control */}
            <div style={{ display: "flex", alignItems: "center", gap: 3, flex: "0 0 auto" }}>
              <span style={{ color: theme.colors.textPrimary, fontSize: "12px", fontWeight: 600, fontFamily: theme.typography.fontFamily }}>View Center</span>
              <input
                type="text"
                value={centerFreq}
                onChange={(e) => setCenterFreq(e.target.value)}
                onBlur={handleCenterFreqSubmit}
                onKeyDown={(e) => { if (e.key === "Enter") handleCenterFreqSubmit(); }}
                style={{ width: "58px", padding: "2px 3px", border: `1px solid ${theme.colors.border}`, borderRadius: theme.radius.sm, background: theme.colors.surface, color: theme.colors.textPrimary, fontSize: "12px", fontFamily: "monospace", textAlign: "center", outline: "none" }}
              />
              <span style={{ color: theme.colors.textSecondary, fontSize: "12px", fontWeight: 500, fontFamily: theme.typography.fontFamily }}>MHz</span>
            </div>

            {/* Span control */}
            <div style={{ display: "flex", alignItems: "center", gap: 3, flex: "0 0 auto" }}>
              <span style={{ color: theme.colors.textPrimary, fontSize: "12px", fontWeight: 600, fontFamily: theme.typography.fontFamily }}>Span</span>
              <input
                type="text"
                value={spanFreq}
                onChange={(e) => setSpanFreq(e.target.value)}
                onBlur={handleSpanFreqSubmit}
                onKeyDown={(e) => { if (e.key === "Enter") handleSpanFreqSubmit(); }}
                style={{ width: "38px", padding: "2px 3px", border: `1px solid ${theme.colors.border}`, borderRadius: theme.radius.sm, background: theme.colors.surface, color: theme.colors.textPrimary, fontSize: "12px", fontFamily: "monospace", textAlign: "center", outline: "none" }}
              />
              <span style={{ color: theme.colors.textSecondary, fontSize: "12px", fontWeight: 500, fontFamily: theme.typography.fontFamily }}>MHz</span>
            </div>

            {/* Ref Level control */}
            <div style={{ display: "flex", alignItems: "center", gap: 3, flex: "0 0 auto" }}>
              <span style={{ color: theme.colors.textPrimary, fontSize: "12px", fontWeight: 600, fontFamily: theme.typography.fontFamily }}>Ref Level</span>
              <input
                type="text"
                value={refLevelInput}
                onChange={(e) => setRefLevelInput(e.target.value)}
                onBlur={handleRefLevelSubmit}
                onKeyDown={(e) => { if (e.key === "Enter") handleRefLevelSubmit(); }}
                style={{ width: "38px", padding: "2px 3px", border: `1px solid ${theme.colors.border}`, borderRadius: theme.radius.sm, background: theme.colors.surface, color: theme.colors.textPrimary, fontSize: "12px", fontFamily: "monospace", textAlign: "center", outline: "none" }}
              />
              <span style={{ color: theme.colors.textSecondary, fontSize: "12px", fontWeight: 500, fontFamily: theme.typography.fontFamily }}>dBm</span>
            </div>

            {/* Range control */}
            <div style={{ display: "flex", alignItems: "center", gap: 3, flex: "0 0 auto" }}>
              <span style={{ color: theme.colors.textPrimary, fontSize: "12px", fontWeight: 600, fontFamily: theme.typography.fontFamily }}>Range</span>
              <input
                type="text"
                value={displayRangeInput}
                onChange={(e) => setDisplayRangeInput(e.target.value)}
                onBlur={handleDisplayRangeSubmit}
                onKeyDown={(e) => { if (e.key === "Enter") handleDisplayRangeSubmit(); }}
                style={{ width: "38px", padding: "2px 3px", border: `1px solid ${theme.colors.border}`, borderRadius: theme.radius.sm, background: theme.colors.surface, color: theme.colors.textPrimary, fontSize: "12px", fontFamily: "monospace", textAlign: "center", outline: "none" }}
              />
              <span style={{ color: theme.colors.textSecondary, fontSize: "12px", fontWeight: 500, fontFamily: theme.typography.fontFamily }}>dB</span>
            </div>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gap: displayMode === "both" ? 20 : 0,
            minHeight: maximized ? (displayMode === "both" ? 660 : 320) : (displayMode === "both" ? 716 : 520),
            ...(maximized ? { flex: "1 1 0" } : { height: displayMode === "both" ? 716 : 520 }),
            gridTemplateRows: displayMode === "both" ? "1fr 1fr" : "1fr",
          }}>
          {displayMode !== "waterfall" && (
            <div
              style={{
                height: "100%",
                minHeight: 0,
                position: "relative",
                display: "flex",
                flexDirection: "column",
              }}
            >
              <FrequencyPowerCard
                hideTitle
                spectrum={spectrum}
                refLevel={refLevel}
                displayRange={displayRange}
                centerFrequency={centerFrequency}
                span={span}
                signals={signals}
                carriers={carriers}
                selectedStreamId={selectedStreamId}
                onSelectCarrier={onSelectCarrier}
              />
              {/* Paused overlay intentionally removed (visual-only change). */}
            </div>
          )}
          {displayMode !== "spectrum" && (
            <div
              style={{
                height: "100%",
                minHeight: 0,
                position: "relative",
                display: "flex",
                flexDirection: "column",
              }}
            >
              <WaterfallCard
                hideTitle={displayMode === "waterfall"}
                rows={waterfallRows}
                timestamps={waterfallTimestamps}
                refLevel={refLevel}
                displayRange={displayRange}
                centerFrequency={centerFrequency}
                span={span}
                brightnessDb={brightness}
                contrast={contrast}
                gamma={gamma}
              />
              {/* Paused overlay intentionally removed (visual-only change). */}
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: theme.spacing.sm }}>
          {/* <div style={{ fontWeight: 700, color: theme.colors.primary }}>Signal Intensity (dBm)</div>
          <div style={{ display: "flex", alignItems: "center", gap: theme.spacing.sm }}>
            <div style={{ flex: 1, height: 12, borderRadius: theme.radius.sm, ...intensityGradient }} />
            <div style={{ display: "flex", gap: theme.spacing.sm, color: theme.colors.textSecondary, fontSize: 12 }}>
              {INTENSITY_STOPS.map((stop) => (
                <span key={stop.label}>{stop.label}</span>
              ))}
            </div>
          </div> */}

          <div>
            {/* <div style={{ fontWeight: 700, color: theme.colors.primary, marginBottom: theme.spacing.sm }}>Display Mode</div> */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
              {/* Device selection and follow stay functional; moved here to keep the toolbar single-line. */}
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginRight: "auto" }}>
                {deviceIds.length > 0 && <label>Device <select aria-label="Spectrum device" value={selectedDeviceId ?? ""} onChange={e => onDeviceChange?.(e.target.value)}>{deviceIds.map(id => <option key={id} value={id}>{id}</option>)}</select></label>}
                <button type="button" onClick={onFollowDevice}>Follow device</button>
              </div>
              <button type="button" onClick={() => setDisplayMode("waterfall")} style={buttonStyle(displayMode === "waterfall", theme)}>
                Waterfall
              </button>
              <button type="button" onClick={() => setDisplayMode("spectrum")} style={buttonStyle(displayMode === "spectrum", theme)}>
                Spectrum
              </button>
              <button type="button" onClick={() => setDisplayMode("both")} style={buttonStyle(displayMode === "both", theme)}>
                Both
              </button>
              <button
                type="button"
                onClick={() => setPaused(!paused)}
                style={statusButtonStyle(paused, theme)}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>{paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}{paused ? "Resume" : "Pause"}</span>
              </button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

export default memo(RealTimeSpectrumPanel);
