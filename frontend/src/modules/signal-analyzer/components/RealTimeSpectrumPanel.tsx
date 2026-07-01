import { memo, useMemo, useState } from "react";
import Card from "../../../components/ui/Card";
import FrequencyPowerCard from "../../../components/signal-analyzer/FrequencyPowerCard";
import WaterfallCard from "../../../components/signal-analyzer/WaterfallCard";
import { useTheme } from "../../../context/ThemeContext";
import type { DisplayMode } from "../hooks/useDisplayMode";
import type { SignalData } from "../../../types/signalAnalyzer";
import AdaptiveInput from "../../../components/ui/AdaptiveInput";

const INTENSITY_STOPS = [
  { color: "#3b82f6", label: "-120 dBm" },
  { color: "#10b981", label: "-90 dBm" },
  { color: "#eab308", label: "-60 dBm" },
  { color: "#f97316", label: "-30 dBm" },
  { color: "#ef4444", label: "0 dBm" },
];

const buttonStyle = (active: boolean, theme: any) => ({
  cursor: "pointer",
  border: `1px solid ${active ? theme.colors.primary : theme.colors.border}`,
  background: active ? theme.colors.primary : theme.colors.surface,
  color: active ? theme.colors.surface : theme.colors.textPrimary,
  borderRadius: theme.radius.sm,
  padding: `${theme.spacing.xs} ${theme.spacing.sm}`,
  fontWeight: 700,
  minWidth: 96,
});

const statusButtonStyle = (paused: boolean, theme: any) => ({
  cursor: "pointer",
  border: `1px solid ${theme.colors.border}`,
  background: paused ? theme.colors.warning : theme.colors.primary,
  color: theme.colors.surface,
  borderRadius: theme.radius.sm,
  padding: `${theme.spacing.xs} ${theme.spacing.md}`,
  fontWeight: 700,
  minWidth: 120,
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
  minFrequencyMhz: number;
  maxFrequencyMhz: number;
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
  minFrequencyMhz,
  maxFrequencyMhz,
  cardRef,
}: RealTimeSpectrumPanelProps) {
  const { theme } = useTheme();
  const { centerText: initialCenterText, spanText: initialSpanText } = useMemo(
    () => formatFrequencyText(minFrequencyMhz, maxFrequencyMhz),
    [minFrequencyMhz, maxFrequencyMhz],
  );

  // Local editable inputs for center frequency and span (local state only)
  const [centerFreq, setCenterFreq] = useState<string>(() => initialCenterText.replace(/\s*MHz$/i, ""));
  const [spanFreq, setSpanFreq] = useState<string>(() => initialSpanText.replace(/\s*MHz$/i, ""));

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
            <div style={{ fontWeight: 800, color: theme.colors.primary, marginBottom: theme.spacing.xs }}>
              REAL-TIME VIEW
            </div>
            <div style={{ color: theme.colors.textSecondary, fontSize: 14 }}>
              Visualizing signal activity across selected frequency range
            </div>
          </div>

          {/* Right: editable Center / Span stacked */}
          <div style={{ display: "flex", flexDirection: "column", gap: theme.spacing.sm, alignItems: "flex-end", minWidth: 200 }}>
            <div style={{ display: "flex", gap: theme.spacing.sm, alignItems: "center" }}>
              <AdaptiveInput label="Center Freq" value={centerFreq} onChange={(v) => setCenterFreq(v)} width="140px" />
              <div style={{ color: theme.colors.textSecondary, fontSize: 12 }}>MHz</div>
            </div>
            <div style={{ display: "flex", gap: theme.spacing.sm, alignItems: "center" }}>
              <AdaptiveInput label="Span" value={spanFreq} onChange={(v) => setSpanFreq(v)} width="110px" />
              <div style={{ color: theme.colors.textSecondary, fontSize: 12 }}>MHz</div>
            </div>
          </div>
        </div>

        <div style={{ display: "grid", gap: theme.spacing.lg, minHeight: 0 }}>
          {displayMode !== "waterfall" && (
            <div style={{ minHeight: 320, position: "relative" }}>
              <FrequencyPowerCard spectrum={spectrum} powerRange={powerRange} />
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
              <WaterfallCard rows={waterfallRows} powerRange={powerRange} sampleRate={spectrum.sampleRate ?? 1024} />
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
