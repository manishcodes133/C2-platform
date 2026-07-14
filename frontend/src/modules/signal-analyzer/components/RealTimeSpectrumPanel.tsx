import { memo, useMemo, useState, useEffect } from "react";
import Card from "../../../components/ui/Card";
import FrequencyPowerCard from "../../../components/signal-analyzer/FrequencyPowerCard";
import WaterfallCard from "../../../components/signal-analyzer/WaterfallCard";
import { useTheme } from "../../../context/ThemeContext";
import type { DisplayMode } from "../hooks/useDisplayMode";
import type { SignalData } from "../../../types/signalAnalyzer";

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

function formatFrequencyText(minMhz: number, maxMhz: number) {
  const center = (minMhz + maxMhz) / 2;
  const span = maxMhz - minMhz;
  return {
    centerText: `${center.toFixed(3)} MHz`,
    spanText: `${span.toFixed(0)} MHz`,
  };
}

interface RealTimeSpectrumPanelProps {
  spectrum: SignalData;
  waterfallRows: number[][];
  powerRange: { min: number; max: number };
  displayMode: DisplayMode;
  setDisplayMode: (mode: DisplayMode) => void;
  paused: boolean;
  setPaused: (paused: boolean) => void;
  centerFrequency: number;
  span: number;
  onFrequencyChange?: (center: number, span: number) => void;
  cardRef?: React.RefObject<HTMLDivElement | null>;
}

function RealTimeSpectrumPanel({
  spectrum,
  waterfallRows,
  powerRange,
  displayMode,
  setDisplayMode,
  paused,
  setPaused,
  centerFrequency,
  span,
  onFrequencyChange,
  cardRef,
}: RealTimeSpectrumPanelProps) {
  const { theme } = useTheme();

  // Local editable inputs for center frequency and span
  const [centerFreq, setCenterFreq] = useState<string>(() => centerFrequency.toFixed(3));
  const [spanFreq, setSpanFreq] = useState<string>(() => span.toFixed(0));

  // Keep state synchronized when filters update
  useEffect(() => {
    setCenterFreq(centerFrequency.toFixed(3));
    setSpanFreq(span.toFixed(0));
  }, [centerFrequency, span]);

  const handleCenterFreqSubmit = () => {
    const parsedCenter = parseFloat(centerFreq);
    const parsedSpan = parseFloat(spanFreq);
    if (!isNaN(parsedCenter) && !isNaN(parsedSpan) && onFrequencyChange) {
      onFrequencyChange(parsedCenter, parsedSpan);
    }
  };

  const handleSpanFreqSubmit = () => {
    const parsedCenter = parseFloat(centerFreq);
    const parsedSpan = parseFloat(spanFreq);
    if (!isNaN(parsedCenter) && !isNaN(parsedSpan) && onFrequencyChange) {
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
    <div ref={cardRef} style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
      <Card style={{ display: "flex", flexDirection: "column", gap: theme.spacing.lg, minHeight: 0 }}>
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: theme.spacing.lg }}>
          <div>
            <div style={{
              fontWeight: 600,
              fontSize: "15px",
              color: theme.colors.primary,
              fontFamily: theme.typography.fontFamily,
              letterSpacing: "0.8px",
              textTransform: "uppercase" as const,
              marginBottom: theme.spacing.xs
            }}>
              REAL-TIME VIEW
            </div>
            <div style={{ color: theme.colors.textSecondary, fontSize: 13, fontFamily: theme.typography.fontFamily }}>
              Visualizing signal activity across selected frequency range
            </div>
          </div>

          {/* Right: Center & Span stacked vertically like the reference image */}
          <div style={{ display: "flex", flexDirection: "column", gap: "6px", alignSelf: "center" }}>
            {/* Row 1: Center Freq */}
            <div style={{ display: "flex", alignItems: "center", gap: theme.spacing.sm }}>
              <span style={{
                minWidth: "90px",
                color: theme.colors.textPrimary,
                fontSize: "13px",
                fontWeight: 600,
                fontFamily: theme.typography.fontFamily
              }}>
                Center Freq
              </span>
              <input
                type="text"
                value={centerFreq}
                onChange={(e) => setCenterFreq(e.target.value)}
                onBlur={handleCenterFreqSubmit}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    handleCenterFreqSubmit();
                  }
                }}
                style={{
                  width: "90px",
                  padding: "4px 8px",
                  border: `1px solid ${theme.colors.border}`,
                  borderRadius: theme.radius.sm,
                  background: theme.colors.surface,
                  color: theme.colors.textPrimary,
                  fontSize: "13px",
                  fontFamily: "monospace",
                  textAlign: "center",
                  outline: "none"
                }}
              />
              <span style={{
                minWidth: "35px",
                color: theme.colors.textSecondary,
                fontSize: "13px",
                fontWeight: 500,
                fontFamily: theme.typography.fontFamily
              }}>
                MHz
              </span>
            </div>
            {/* Row 2: Span */}
            <div style={{ display: "flex", alignItems: "center", gap: theme.spacing.sm }}>
              <span style={{
                minWidth: "90px",
                color: theme.colors.textPrimary,
                fontSize: "13px",
                fontWeight: 600,
                fontFamily: theme.typography.fontFamily
              }}>
                Span
              </span>
              <input
                type="text"
                value={spanFreq}
                onChange={(e) => setSpanFreq(e.target.value)}
                onBlur={handleSpanFreqSubmit}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    handleSpanFreqSubmit();
                  }
                }}
                style={{
                  width: "90px",
                  padding: "4px 8px",
                  border: `1px solid ${theme.colors.border}`,
                  borderRadius: theme.radius.sm,
                  background: theme.colors.surface,
                  color: theme.colors.textPrimary,
                  fontSize: "13px",
                  fontFamily: "monospace",
                  textAlign: "center",
                  outline: "none"
                }}
              />
              <span style={{
                minWidth: "35px",
                color: theme.colors.textSecondary,
                fontSize: "13px",
                fontWeight: 500,
                fontFamily: theme.typography.fontFamily
              }}>
                MHz
              </span>
            </div>
          </div>
        </div>

        <div style={{ display: "grid", gap: theme.spacing.lg, minHeight: 0 }}>
          {displayMode !== "waterfall" && (
            <div style={{ minHeight: 320, position: "relative" }}>
              <FrequencyPowerCard spectrum={spectrum} powerRange={powerRange} centerFrequency={centerFrequency} span={span} />
              {paused && (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    background: "rgba(0, 0, 0, 0.35)",
                    color: theme.colors.surface,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontWeight: 700,
                    fontSize: 16,
                    borderRadius: theme.radius.sm,
                    pointerEvents: "none",
                  }}
                >
                  Paused
                </div>
              )}
            </div>
          )}
          {displayMode !== "spectrum" && (
            <div style={{ minHeight: 320, position: "relative" }}>
              <WaterfallCard rows={waterfallRows} powerRange={powerRange} centerFrequency={centerFrequency} span={span} />
              {paused && (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    background: "rgba(0, 0, 0, 0.35)",
                    color: theme.colors.surface,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontWeight: 700,
                    fontSize: 16,
                    borderRadius: theme.radius.sm,
                    pointerEvents: "none",
                  }}
                >
                  Paused
                </div>
              )}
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
                {paused ? "▶ Resume" : "⏸ Pause"}
              </button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

export default memo(RealTimeSpectrumPanel);
