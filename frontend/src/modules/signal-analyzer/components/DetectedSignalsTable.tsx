import { memo } from "react";
import Card from "../../../components/ui/Card";
import { useTheme } from "../../../context/ThemeContext";
import type { DecodioCarrier } from "../types/signalAnalyzer.types";

// ---------------------------------------------------------------------------
// Decodio Carrier Table Columns
// ---------------------------------------------------------------------------
const COLUMNS = [
  "StreamId",
  "Label",
  "Frequency",
  "SR",
  "Filter BW",
  "Notes",
  "Protocol",
  "Power",
  "Disabled",
  "ChannelStatus",
  "Lock",
  "Device",
];

// ---------------------------------------------------------------------------
// Formatting Helpers (Render-Time Only)
// ---------------------------------------------------------------------------
function formatFrequency(freq?: number | null): string {
  if (typeof freq === "number" && !isNaN(freq) && freq > 0) {
    return `${(freq / 1e6).toFixed(3)} MHz`;
  }
  return "—";
}

function formatFilterBW(bw?: number | null): string {
  if (typeof bw === "number" && !isNaN(bw) && bw > 0) {
    return bw >= 1e6 ? `${(bw / 1e6).toFixed(3)} MHz` : `${(bw / 1e3).toFixed(3)} kHz`;
  }
  return "—";
}

function formatSR(sr?: number | null): string {
  if (typeof sr === "number" && !isNaN(sr) && sr > 0) {
    return `${(sr / 1e3).toFixed(1)} kS/s`;
  }
  return "—";
}

function formatPower(power?: number | string | null): string {
  if (typeof power === "number" && !isNaN(power)) {
    return `${power.toFixed(1)} dBm`;
  }
  if (typeof power === "string" && power.trim() !== "") {
    return power.endsWith("dBm") ? power : `${power} dBm`;
  }
  return "—";
}

function formatBool(val?: boolean | string | null, trueText = "Yes", falseText = "No"): string {
  if (val === true || val === "true" || val === "True") return trueText;
  if (val === false || val === "false" || val === "False") return falseText;
  return "—";
}

function getPowerColor(power?: number | string | null): string {
  let dbm: number | null = null;
  if (typeof power === "number") {
    dbm = power;
  } else if (typeof power === "string") {
    const parsed = parseFloat(power);
    if (!isNaN(parsed)) dbm = parsed;
  }

  if (dbm === null) return "#94a3b8";
  if (dbm >= -65) return "#22c55e"; // strong — green
  if (dbm >= -75) return "#facc15"; // medium — yellow
  return "#ef4444";                 // weak — red
}

// ---------------------------------------------------------------------------
// Component Props
// ---------------------------------------------------------------------------
interface Props {
  onSelectCarrier?: (carrier: DecodioCarrier) => void;
  onSelectSignal?: (carrier: any) => void;
  selectedStreamId?: string | number | null;
  selectedId?: string | number | null;
  carriers?: DecodioCarrier[];
  signals?: any[];
}

function DetectedSignalsTable({
  onSelectCarrier,
  onSelectSignal,
  selectedStreamId,
  selectedId,
  carriers,
  signals,
}: Props) {
  const { theme } = useTheme();

  // Support carriers prop or signals prop fallback dynamically
  const carrierList: DecodioCarrier[] = (carriers && carriers.length > 0)
    ? carriers
    : (signals as DecodioCarrier[]) || [];

  const activeSelectedId = selectedStreamId ?? selectedId;

  const thStyle: React.CSSProperties = {
    textAlign: "left",
    padding: "10px 12px",
    borderBottom: `1px solid ${theme.colors.border}`,
    fontWeight: 600,
    fontSize: "12px",
    color: theme.colors.primary,
    whiteSpace: "nowrap",
    background: theme.colors.surfaceAlt,
    fontFamily: theme.typography.fontFamily,
    letterSpacing: "0.5px",
  };

  const tdStyle = (selected: boolean): React.CSSProperties => ({
    padding: "8px 12px",
    fontSize: "12px",
    whiteSpace: "nowrap",
    color: selected ? "#ffffff" : theme.colors.textPrimary,
    borderBottom: `1px solid ${theme.colors.border}`,
  });

  const handleRowClick = (carrier: DecodioCarrier) => {
    if (onSelectCarrier) {
      onSelectCarrier(carrier);
    } else if (onSelectSignal) {
      onSelectSignal(carrier);
    }
  };

  return (
    <Card
      style={{
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
        height: "100%",
        maxHeight: "100%",
        overflow: "hidden",
        padding: "16px",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          marginBottom: 12,
          flexShrink: 0,
        }}
      >
        {/* Green live indicator */}
        <span
          style={{
            display: "inline-block",
            width: 8,
            height: 8,
            borderRadius: "50%",
            background: theme.colors.success,
            boxShadow: `0 0 6px ${theme.colors.success}`,
            flexShrink: 0,
          }}
        />
        <span
          style={{
            fontWeight: 600,
            fontSize: "15px",
            color: theme.colors.primary,
            fontFamily: theme.typography.fontFamily,
            letterSpacing: "0.8px",
            textTransform: "uppercase" as const,
          }}
        >
          Detected SignalS
        </span>
        <span
          style={{
            fontSize: "11px",
            color: theme.colors.textSecondary,
            fontWeight: 500,
            fontFamily: theme.typography.fontFamily,
          }}
        >
          (Live Stream Feed)
        </span>
        <span
          style={{
            marginLeft: "auto",
            fontSize: "11px",
            color: theme.colors.textSecondary,
            fontFamily: theme.typography.fontFamily,
          }}
        >
          {carrierList.length} carriers
        </span>
      </div>

      {/* Scrollable table wrapper */}
      <div style={{ overflow: "auto", flex: 1, minHeight: 0 }}>
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            tableLayout: "auto",
          }}
        >
          <thead style={{ position: "sticky", top: 0, zIndex: 10 }}>
            <tr>
              {COLUMNS.map((col) => (
                <th key={col} style={thStyle}>
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {carrierList.length === 0 ? (
              <tr>
                <td
                  colSpan={COLUMNS.length}
                  style={{
                    padding: "40px 20px",
                    textAlign: "center",
                    color: theme.colors.textSecondary,
                    fontFamily: theme.typography.fontFamily,
                    fontSize: "13px",
                  }}
                >
                  No carrier data available
                </td>
              </tr>
            ) : (
              carrierList.map((carrier) => {
                const streamId = carrier.StreamId ?? carrier.streamId ?? carrier.id ?? "—";
                const isSelected = String(streamId) === String(activeSelectedId);
                const rowBg = isSelected
                  ? `${theme.colors.primary}22`
                  : "transparent";

                const filterBwVal = carrier["Filter BW"] ?? carrier.FilterBW ?? carrier.bandwidth;
                const deviceVal = carrier.DeviceAlias || (carrier.DeviceId != null ? String(carrier.DeviceId) : "—");
                const channelStatusVal = carrier.ChannelStatus || carrier.Status || "—";

                return (
                  <tr
                    key={String(streamId)}
                    onClick={() => handleRowClick(carrier)}
                    style={{
                      background: rowBg,
                      cursor: "pointer",
                      transition: "background 0.15s ease",
                      outline: isSelected
                        ? `1px solid ${theme.colors.primary}66`
                        : "none",
                    }}
                    onMouseEnter={(e) => {
                      if (!isSelected)
                        (e.currentTarget as HTMLElement).style.background = `${theme.colors.primary}11`;
                    }}
                    onMouseLeave={(e) => {
                      if (!isSelected)
                        (e.currentTarget as HTMLElement).style.background = "transparent";
                    }}
                  >
                    {/* StreamId */}
                    <td style={tdStyle(isSelected)}>
                      <span
                        style={{
                          color: theme.colors.primary,
                          fontWeight: 700,
                          fontFamily: "monospace",
                          fontSize: "12px",
                        }}
                      >
                        {streamId}
                      </span>
                    </td>

                    {/* Label */}
                    <td style={tdStyle(isSelected)}>
                      <span
                        style={{
                          color: theme.colors.textPrimary,
                          fontWeight: 600,
                          fontFamily: theme.typography.fontFamily,
                          fontSize: "12px",
                        }}
                      >
                        {carrier.Label || "—"}
                      </span>
                    </td>

                    {/* Frequency */}
                    <td style={tdStyle(isSelected)}>
                      <span
                        style={{
                          color: theme.colors.textPrimary,
                          fontWeight: 600,
                          fontFamily: "monospace",
                          fontSize: "12px",
                        }}
                      >
                        {formatFrequency(carrier.Frequency ?? carrier.frequencyHz)}
                      </span>
                    </td>

                    {/* SR (Sample Rate) */}
                    <td style={tdStyle(isSelected)}>
                      <span style={{ color: theme.colors.textSecondary, fontSize: "12px", fontFamily: "monospace" }}>
                        {formatSR(carrier.SR)}
                      </span>
                    </td>

                    {/* Filter BW */}
                    <td style={tdStyle(isSelected)}>
                      <span style={{ color: theme.colors.textSecondary, fontSize: "12px", fontFamily: "monospace" }}>
                        {formatFilterBW(filterBwVal)}
                      </span>
                    </td>

                    {/* Notes */}
                    <td style={tdStyle(isSelected)}>
                      <span
                        style={{
                          color: theme.colors.textSecondary,
                          fontSize: "12px",
                          fontFamily: theme.typography.fontFamily,
                        }}
                      >
                        {carrier.Notes || "—"}
                      </span>
                    </td>

                    {/* Protocol */}
                    <td style={tdStyle(isSelected)}>
                      <span
                        style={{
                          color: "#38bdf8",
                          fontWeight: 600,
                          fontSize: "12px",
                          fontFamily: theme.typography.fontFamily,
                        }}
                      >
                        {carrier.Protocol || "—"}
                      </span>
                    </td>

                    {/* Power */}
                    <td style={tdStyle(isSelected)}>
                      <span
                        style={{
                          color: getPowerColor(carrier.Power),
                          fontWeight: 700,
                          fontFamily: "monospace",
                          fontSize: "12px",
                        }}
                      >
                        {formatPower(carrier.Power)}
                      </span>
                    </td>

                    {/* Disabled */}
                    <td style={tdStyle(isSelected)}>
                      <span
                        style={{
                          color: carrier.Disabled ? "#ef4444" : theme.colors.textSecondary,
                          fontSize: "12px",
                          fontWeight: carrier.Disabled ? 600 : 400,
                        }}
                      >
                        {formatBool(carrier.Disabled)}
                      </span>
                    </td>

                    {/* ChannelStatus */}
                    <td style={tdStyle(isSelected)}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          padding: "2px 6px",
                          borderRadius: 4,
                          fontSize: "10px",
                          fontWeight: 700,
                          background: channelStatusVal.toUpperCase() === "RUNNING" || channelStatusVal.toUpperCase() === "ACTIVE"
                            ? "#22c55e22"
                            : "#94a3b822",
                          color: channelStatusVal.toUpperCase() === "RUNNING" || channelStatusVal.toUpperCase() === "ACTIVE"
                            ? "#22c55e"
                            : "#94a3b8",
                          border: `1px solid ${channelStatusVal.toUpperCase() === "RUNNING" || channelStatusVal.toUpperCase() === "ACTIVE" ? "#22c55e55" : "#94a3b855"}`,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {channelStatusVal}
                      </span>
                    </td>

                    {/* Lock */}
                    <td style={tdStyle(isSelected)}>
                      <span
                        style={{
                          color: carrier.Lock ? "#facc15" : theme.colors.textSecondary,
                          fontSize: "12px",
                        }}
                      >
                        {formatBool(carrier.Lock, "Locked", "Unlocked")}
                      </span>
                    </td>

                    {/* Device */}
                    <td style={tdStyle(isSelected)}>
                      <span
                        style={{
                          color: theme.colors.textSecondary,
                          fontFamily: "monospace",
                          fontSize: "12px",
                        }}
                      >
                        {deviceVal}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </Card >
  );
}

export default memo(DetectedSignalsTable);
