import { memo, useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { EyeOff } from "lucide-react";
import Card from "../../../components/ui/Card";
import { useTheme } from "../../../context/ThemeContext";
import PanelHeaderMeta from "./PanelHeaderMeta";
import { DETECTED_SIGNALS_ROWS } from "./detectedSignalsLayout";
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
  onDeleteStream?: (streamId: string | number) => void;
  selectedStreamId?: string | number | null;
  selectedId?: string | number | null;
  carriers?: DecodioCarrier[];
  signals?: any[];
  wsStatus?: "disconnected" | "connecting" | "connected";
  historical?: boolean;
  deviceConnected?: boolean | null;
}

function DetectedSignalsTable({
  onSelectCarrier,
  onSelectSignal,
  onDeleteStream,
  selectedStreamId,
  selectedId,
  carriers,
  signals,
  wsStatus = "connected",
  historical = false,
  deviceConnected,
}: Props) {
  const { theme } = useTheme();

  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; carrier: DecodioCarrier } | null>(null);

  // Close context menu on global click, right click outside, or Escape key
  useEffect(() => {
    const handleGlobalDismiss = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent && e.key === "Escape") {
        // Tell the workspace this Escape was used to close the menu, so a maximized panel stays maximized.
        if (document.querySelector("[data-dismissible-overlay]")) e.preventDefault();
        setContextMenu(null);
        return;
      }
      setContextMenu(null);
    };

    window.addEventListener("click", handleGlobalDismiss);
    window.addEventListener("contextmenu", handleGlobalDismiss);
    window.addEventListener("keydown", handleGlobalDismiss);
    return () => {
      window.removeEventListener("click", handleGlobalDismiss);
      window.removeEventListener("contextmenu", handleGlobalDismiss);
      window.removeEventListener("keydown", handleGlobalDismiss);
    };
  }, []);

  // If carriers prop is explicitly provided, rely strictly on carriers.
  // Otherwise fall back to signals if carriers prop is undefined.
  const carrierList: DecodioCarrier[] = carriers !== undefined
    ? carriers
    : (signals && signals.length > 0 ? (signals as DecodioCarrier[]) : []);

  const activeSelectedId = selectedStreamId ?? selectedId;

  const statusColor = deviceConnected === false ? theme.colors.warning : wsStatus === "connected"
    ? theme.colors.success
    : wsStatus === "connecting"
    ? "#facc15"
    : theme.colors.danger;

  const statusLabel = historical ? "(Historical records, latest 1,000)" : deviceConnected === false ? "(Device offline — cached records)" : wsStatus === "connected"
    ? "(Live Stream Feed)"
    : wsStatus === "connecting"
    ? "(Connecting...)"
    : "(Offline)";

  const thStyle: React.CSSProperties = {
    textAlign: "left",
    padding: "0 12px",
    height: "var(--ds-head-h)",
    boxSizing: "border-box",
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
    padding: "0 12px",
    height: "var(--ds-row-h)",
    boxSizing: "border-box",
    lineHeight: 1.25,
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
      {/* Status and carrier count, rendered in the panel header beside the title */}
      <PanelHeaderMeta>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          flexShrink: 0,
        }}
      >
        {/* Connection status indicator dot */}
        <span
          style={{
            display: "inline-block",
            width: 8,
            height: 8,
            borderRadius: "50%",
            background: statusColor,
            boxShadow: `0 0 6px ${statusColor}`,
            flexShrink: 0,
            transition: "all 0.3s ease",
          }}
        />
        <span
          style={{
            fontSize: "11px",
            color: wsStatus === "connected" ? theme.colors.textSecondary : statusColor,
            fontWeight: 500,
            fontFamily: theme.typography.fontFamily,
          }}
        >
          {statusLabel}
        </span>
        <span
          style={{
            fontSize: "11px",
            color: theme.colors.textSecondary,
            fontFamily: theme.typography.fontFamily,
          }}
        >
          {carrierList.length} carriers
        </span>
      </div>
      </PanelHeaderMeta>

      {/* Scrollable table wrapper */}
      <div style={{ overflow: "auto", flex: "1 1 auto", minHeight: 0 }}>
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
                    padding: 0,
                    height: `calc(${DETECTED_SIGNALS_ROWS} * var(--ds-row-h))`,
                    verticalAlign: "middle",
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
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      handleRowClick(carrier);

                      const menuWidth = 180;
                      const menuHeight = 50;
                      const posX = e.clientX + menuWidth > window.innerWidth ? Math.max(10, window.innerWidth - menuWidth - 10) : e.clientX;
                      const posY = e.clientY + menuHeight > window.innerHeight ? Math.max(10, window.innerHeight - menuHeight - 10) : e.clientY;

                      setContextMenu({ x: posX, y: posY, carrier });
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

      {/* Right-click Context Menu */}
      {contextMenu && createPortal(
        <div
          data-dismissible-overlay=""
          style={{
            position: "fixed",
            top: contextMenu.y,
            left: contextMenu.x,
            zIndex: 99999,
            background: "#0f172a",
            border: `1px solid ${theme.colors.border}`,
            borderRadius: 8,
            boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.5), 0 8px 10px -6px rgba(0, 0, 0, 0.5)",
            padding: "4px",
            minWidth: 160,
          }}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <button
            type="button"
            title="Hide from view"
            aria-label="Hide from view"
            onClick={(e) => {
              e.stopPropagation();
              const carrier = contextMenu.carrier;
              const targetId = carrier.StreamId ?? carrier.streamId ?? carrier.id;
              if (targetId !== undefined && targetId !== null && onDeleteStream) {
                onDeleteStream(targetId);
              }
              setContextMenu(null);
            }}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              width: "100%",
              padding: "8px 12px",
              background: "transparent",
              border: "none",
              borderRadius: 6,
              color: "#ef4444",
              cursor: "pointer",
              fontSize: "13px",
              fontWeight: 500,
              fontFamily: theme.typography.fontFamily,
              textAlign: "left",
              transition: "background 0.15s ease",
            }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLElement).style.background = "#ef44441a";
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLElement).style.background = "transparent";
            }}
          >
            <EyeOff size={15} aria-hidden="true" />
            <span>Hide from view</span>
          </button>
        </div>,
        document.body
      )}
    </Card>
  );
}

export default memo(DetectedSignalsTable);
