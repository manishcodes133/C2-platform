import { memo } from "react";
import Card from "../../../components/ui/Card";
import { useTheme } from "../../../context/ThemeContext";
import type { DetectedSignal } from "../types/signalAnalyzer.types";

// ---------------------------------------------------------------------------
// Derive a richer detail view from the selected DetectedSignal row
// ---------------------------------------------------------------------------
function buildDetail(sig: DetectedSignal) {
  return [
    { label: "Time",              value: `24/02/2024  ${sig.time}` },
    { label: "Signal Type",       value: sig.type },
    { label: "Frequency",         value: sig.frequency },
    { label: "Band",              value: sig.band },
    { label: "Bandwidth",         value: sig.bandwidth },
    { label: "Modulation",        value: sig.modulation },
    { label: "Identification",    value: sig.identification },
    { label: "Confidence",        value: sig.strengthDbm >= -70 ? "96%" : sig.strengthDbm >= -78 ? "82%" : "61%" },
    { label: "Receiver Location", value: sig.receiver },
    { label: "Signal Strength",   value: sig.strength },
    { label: "SNR",               value: `${Math.min(35, Math.max(8, 80 + sig.strengthDbm + 25))} dB` },
    { label: "GPS Coordinates",   value: sig.gpsCoordinates },
    { label: "Notes",             value: "Telemetry + Video Link" },
  ];
}

// ---------------------------------------------------------------------------
// Signal type colour — same as table
// ---------------------------------------------------------------------------
const TYPE_COLORS: Record<string, string> = {
  "Drone Signal": "#a855f7",
  TETRA: "#22c55e",
  PMR: "#f43f5e",
  "LoRa/LoRaWAN": "#38bdf8",
  "UHF Comm": "#00e5ff",
  "VHF Comm": "#00e5ff",
  "HF Comm": "#facc15",
  Unknown: "#94a3b8",
  Satellite: "#38bdf8",
};

function typeColor(type: string) {
  return TYPE_COLORS[type] ?? "#94a3b8";
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
interface Props {
  signal: DetectedSignal | null;
}

function SignalDetailsPanel({ signal }: Props) {
  const { theme } = useTheme();

  return (
    <Card
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        maxHeight: "100%",
        padding: "16px",
        overflow: "hidden",
      }}
    >
      {/* Header */}
      <div
        style={{
          fontWeight: 800,
          fontSize: "0.95rem",
          color: theme.colors.primary,
          letterSpacing: "0.04em",
          textTransform: "uppercase",
          marginBottom: 12,
          flexShrink: 0,
          borderBottom: `1px solid ${theme.colors.border}`,
          paddingBottom: 8,
        }}
      >
        Signal Details
      </div>

      {/* Content */}
      {signal === null ? (
        <div
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: theme.colors.textSecondary,
            fontSize: "0.85rem",
            textAlign: "center",
            padding: 16,
          }}
        >
          Select a signal from the table to view details
        </div>
      ) : (
        <div
          style={{
            overflow: "hidden",
            flex: 1,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            gap: 2,
          }}
        >
          {/* Field rows */}
          {buildDetail(signal).map(({ label, value }) => (
            <div
              key={label}
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 4,
                padding: "5px 0",
                borderBottom: `1px solid ${theme.colors.border}22`,
                alignItems: "start",
              }}
            >
              <span
                style={{
                  fontSize: "0.75rem",
                  color: theme.colors.textSecondary,
                  fontWeight: 600,
                  lineHeight: 1.4,
                }}
              >
                {label}
              </span>
              <span
                style={{
                  fontSize: "0.78rem",
                  color:
                    label === "Signal Strength"
                      ? signal.strengthDbm >= -70
                        ? "#22c55e"
                        : signal.strengthDbm >= -78
                        ? "#facc15"
                        : "#ef4444"
                      : label === "Signal Type"
                      ? typeColor(signal.type)
                      : label === "Modulation"
                      ? "#38bdf8"
                      : label === "Confidence"
                      ? "#22c55e"
                      : theme.colors.textPrimary,
                  fontWeight:
                    label === "Signal Strength" || label === "Signal Type" || label === "Confidence"
                      ? 700
                      : 400,
                  fontFamily:
                    label === "GPS Coordinates" || label === "Frequency"
                      ? "monospace"
                      : "inherit",
                  lineHeight: 1.4,
                  wordBreak: "break-word",
                }}
              >
                {value}
              </span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

export default memo(SignalDetailsPanel);
