import { memo } from "react";
import Card from "../../../components/ui/Card";
import { useTheme } from "../../../context/ThemeContext";
import type { DetectedSignal, DecodioCarrier } from "../types/signalAnalyzer.types";

// ---------------------------------------------------------------------------
// Derive a richer detail view from selected DecodioCarrier or DetectedSignal row
// ---------------------------------------------------------------------------
function buildDetail(item: any) {
  if (!item) return [];

  // Check if item is a DecodioCarrier
  const isDecodio =
    item.StreamId !== undefined ||
    item["Filter BW"] !== undefined ||
    item.FilterBW !== undefined ||
    item.ChannelStatus !== undefined ||
    item.Protocol !== undefined ||
    item.Label !== undefined;

  if (isDecodio) {
    const streamId = item.StreamId ?? item.streamId ?? "—";
    const label = item.Label ?? item.label ?? "—";

    let freqStr = "—";
    const freq = item.Frequency ?? item.frequencyHz ?? item.frequency;
    if (typeof freq === "number" && !isNaN(freq) && freq > 0) {
      freqStr = `${(freq / 1e6).toFixed(3)} MHz (${freq.toLocaleString()} Hz)`;
    } else if (typeof freq === "string") {
      freqStr = freq;
    }

    let srStr = "—";
    const sr = item.SR ?? item.symbolRate;
    if (typeof sr === "number" && !isNaN(sr) && sr > 0) {
      srStr = `${(sr / 1e3).toFixed(1)} kS/s`;
    } else if (typeof sr === "string") {
      srStr = sr;
    }

    let bwStr = "—";
    const bw = item["Filter BW"] ?? item.FilterBW ?? item.bandwidth;
    if (typeof bw === "number" && !isNaN(bw) && bw > 0) {
      bwStr = bw >= 1e6 ? `${(bw / 1e6).toFixed(3)} MHz` : `${(bw / 1e3).toFixed(3)} kHz`;
    } else if (typeof bw === "string") {
      bwStr = bw;
    }

    const notes = item.Notes || "—";
    const protocol = item.Protocol || "—";

    let powerStr = "—";
    const pwr = item.Power ?? item.power;
    if (typeof pwr === "number" && !isNaN(pwr)) {
      powerStr = `${pwr.toFixed(1)} dBm`;
    } else if (typeof pwr === "string" && pwr.trim() !== "") {
      powerStr = pwr.endsWith("dBm") ? pwr : `${pwr} dBm`;
    }

    const disabled = item.Disabled === true || item.Disabled === "true" ? "Yes" : "No";
    const status = item.ChannelStatus || (item.Running ? "RUNNING" : "STOP");
    const lock = item.Lock === true || item.Lock === "true" || item.Lock === "True" ? "Locked" : item.Lock === false || item.Lock === "false" || item.Lock === "False" || !item.Lock ? "Unlocked" : String(item.Lock);
    const device = item.DeviceAlias || (item.DeviceId != null ? String(item.DeviceId) : item.Device != null ? String(item.Device) : "—");

    return [
      { label: "Stream ID",         value: String(streamId) },
      { label: "Label",             value: String(label) },
      { label: "Frequency",         value: freqStr },
      { label: "Symbol Rate (SR)",  value: srStr },
      { label: "Filter Bandwidth",  value: bwStr },
      { label: "Protocol",          value: String(protocol) },
      { label: "Signal Power",      value: powerStr },
      { label: "Channel Status",    value: String(status) },
      { label: "Lock State",        value: String(lock) },
      { label: "Device ID",         value: String(device) },
      { label: "Disabled",          value: disabled },
      { label: "Notes",             value: String(notes) },
    ];
  }

  // Fallback for legacy DetectedSignal
  const sig = item as DetectedSignal;
  return [
    { label: "Time",              value: `24/02/2024  ${sig.time}` },
    { label: "Signal Type",       value: sig.type || "—" },
    { label: "Frequency",         value: sig.frequency || "—" },
    { label: "Band",              value: sig.band || "—" },
    { label: "Bandwidth",         value: sig.bandwidth || "—" },
    { label: "Modulation",        value: sig.modulation || "—" },
    { label: "Identification",    value: sig.identification || "—" },
    { label: "Confidence",        value: sig.strengthDbm >= -70 ? "96%" : sig.strengthDbm >= -78 ? "82%" : "61%" },
    { label: "Receiver Location", value: sig.receiver || "—" },
    { label: "Signal Strength",   value: sig.strength || "—" },
    { label: "SNR",               value: `${Math.min(35, Math.max(8, 80 + (sig.strengthDbm || -70) + 25))} dB` },
    { label: "GPS Coordinates",   value: sig.gpsCoordinates || "—" },
    { label: "Notes",             value: "Telemetry + Video Link" },
  ];
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
interface Props {
  signal?: DetectedSignal | null;
  carrier?: DecodioCarrier | null;
}

/**
 * Height reserved for the full field list so selecting or clearing a carrier never resizes the panel:
 * a row is a 1.4 line-height line (12px) plus 5px padding top and bottom and a 1px border (about 28px); Frequency
 * and Notes may wrap to two lines. 12 rows, 11 gaps of 2px, and the card padding and border (34px).
 */
const ROW_H = 28;
const TWO_LINE_ROW_H = 45;
const TWO_LINE_LABELS = new Set(["Frequency", "Notes"]);
const DETAILS_MIN_HEIGHT = 10 * ROW_H + 2 * TWO_LINE_ROW_H + 11 * 2 + 34;

function SignalDetailsPanel({ signal, carrier }: Props) {
  const { theme } = useTheme();

  const activeItem = carrier || signal || null;

  return (
    <Card
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        minHeight: DETAILS_MIN_HEIGHT,
        maxHeight: "100%",
        padding: "16px",
        overflow: "hidden",
      }}
    >
      {/* Content */}
      {activeItem === null ? (
        <div
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: theme.colors.textSecondary,
            fontSize: "13px",
            textAlign: "center",
            padding: 16,
            fontFamily: theme.typography.fontFamily,
          }}
        >
          Select a signal from the table to view details
        </div>
      ) : (
        <div
          style={{
            overflowY: "auto",
            flex: 1,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            gap: 2,
            paddingRight: 4,
          }}
        >
          {/* Field rows */}
          {buildDetail(activeItem).map(({ label, value }) => (
            <div
              key={label}
              style={{
                display: "grid",
                gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.1fr)",
                gap: 6,
                minHeight: TWO_LINE_LABELS.has(label) ? TWO_LINE_ROW_H : ROW_H,
                padding: "5px 0",
                borderBottom: `1px solid ${theme.colors.border}22`,
                alignItems: "center",
              }}
            >
              <span
                style={{
                  fontSize: "11px",
                  color: theme.colors.textSecondary,
                  fontWeight: 500,
                  fontFamily: theme.typography.fontFamily,
                  lineHeight: 1.4,
                }}
              >
                {label}
              </span>
              <span
                style={{
                  fontSize: "12px",
                  color:
                    label === "Signal Power" || label === "Signal Strength"
                      ? "#38bdf8"
                      : label === "Channel Status"
                      ? value === "DISC" || value === "RUNNING"
                        ? theme.colors.success
                        : theme.colors.warning
                      : label === "Stream ID" || label === "Protocol"
                      ? theme.colors.primary
                      : theme.colors.textPrimary,
                  fontWeight:
                    label === "Stream ID" || label === "Signal Power" || label === "Channel Status"
                      ? 700
                      : 400,
                  fontFamily:
                    label === "Frequency" || label === "Stream ID" || label === "Filter Bandwidth" || label === "Symbol Rate (SR)"
                      ? "monospace"
                      : theme.typography.fontFamily,
                  lineHeight: 1.4,
                  wordBreak: "break-word",
                  overflow: "hidden",
                  ...(TWO_LINE_LABELS.has(label)
                    ? { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2 }
                    : { textOverflow: "ellipsis", whiteSpace: "nowrap" }),
                }}
                title={value}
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
