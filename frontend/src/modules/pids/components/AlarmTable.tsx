/**
 * Enterprise SOC-style alarm table with optional multi-select for bulk ack.
 * Used by the Alarms tab.
 */
import { useMemo } from "react";
import { CheckCircle2 } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import type { PIDSAlarm } from "../api";
import SeverityBadge from "./SeverityBadge";
import StatusPill from "./StatusPill";

interface Props {
  alarms: PIDSAlarm[];
  onSelect?: (a: PIDSAlarm) => void;
  onAcknowledge?: (a: PIDSAlarm) => void;
  selectedId?: string | null;
  dense?: boolean;

  // Multi-select for bulk ack
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  onToggleSelectAll?: () => void;
}

function fmt(ts: string | null | undefined): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleTimeString([], { hour12: false });
}

export default function AlarmTable({
  alarms,
  onSelect,
  onAcknowledge,
  selectedId,
  dense = false,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
}: Props) {
  const { theme } = useTheme();
  const cellPad = dense ? "6px 10px" : "8px 12px";
  const multiSelect = Boolean(selectedIds && onToggleSelect);

  const activeCount = useMemo(
    () => alarms.filter((a) => a.status === "ACTIVE").length,
    [alarms],
  );
  const allSelected = multiSelect && selectedIds!.size > 0 && selectedIds!.size === activeCount;

  const headers = useMemo(() => {
    const base = [
      "Time",
      "Device",
      "Type",
      "Severity",
      "Status",
      "Location",
      "",
    ];
    return multiSelect ? ["", ...base] : base;
  }, [multiSelect]);

  return (
    <div
      style={{
        border: `1px solid ${theme.colors.border}`,
        borderRadius: 6,
        overflow: "auto",
        background: theme.colors.surface,
      }}
    >
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th
                key={i}
                style={{
                  textAlign: "left",
                  padding: cellPad,
                  borderBottom: `1px solid ${theme.colors.border}`,
                  fontSize: 10,
                  letterSpacing: 1,
                  color: theme.colors.textSecondary ?? "#8fa0b8",
                  textTransform: "uppercase",
                  fontWeight: 600,
                  background: theme.colors.surfaceAlt ?? theme.colors.surface,
                  position: "sticky",
                  top: 0,
                  width: multiSelect && i === 0 ? 32 : undefined,
                }}
              >
                {multiSelect && i === 0 ? (
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={() => onToggleSelectAll?.()}
                    aria-label="Select all"
                  />
                ) : (
                  h
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {alarms.length === 0 && (
            <tr>
              <td
                colSpan={headers.length}
                style={{
                  padding: 24,
                  textAlign: "center",
                  color: theme.colors.textSecondary ?? "#8fa0b8",
                  fontSize: 12,
                }}
              >
                No alarms match the current filter.
              </td>
            </tr>
          )}
          {alarms.map((a) => {
            const active = selectedId === a.id;
            const checked = multiSelect && selectedIds!.has(a.id);
            const isRowActive = a.status === "ACTIVE";
            return (
              <tr
                key={a.id}
                onClick={() => onSelect?.(a)}
                style={{
                  cursor: onSelect ? "pointer" : "default",
                  background: active ? "rgba(17,193,202,0.06)" : "transparent",
                  borderBottom: `1px solid ${theme.colors.border}`,
                }}
              >
                {multiSelect && (
                  <td
                    style={{ padding: cellPad }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      disabled={!isRowActive}
                      checked={checked}
                      onChange={() => onToggleSelect!(a.id)}
                      aria-label={`Select alarm ${a.id}`}
                    />
                  </td>
                )}
                <td style={{ padding: cellPad, fontFamily: "'IBM Plex Mono', monospace" }}>
                  {fmt(a.raised_at)}
                </td>
                <td style={{ padding: cellPad }}>
                  <div style={{ fontWeight: 500 }}>{a.device_name}</div>
                  <div
                    style={{
                      fontSize: 11,
                      color: theme.colors.textSecondary ?? "#8fa0b8",
                    }}
                  >
                    {a.device_model} · pt {a.point}
                  </div>
                </td>
                <td style={{ padding: cellPad }}>{a.alarm_type}</td>
                <td style={{ padding: cellPad }}>
                  <SeverityBadge severity={a.severity} />
                </td>
                <td style={{ padding: cellPad }}>
                  <StatusPill status={a.status.toLowerCase()} label={a.status} />
                </td>
                <td style={{ padding: cellPad }}>
                  {a.latitude != null && a.longitude != null 
                    ? `${a.latitude.toFixed(5)}, ${a.longitude.toFixed(5)}`
                    : a.location_distance_m != null
                    ? `${a.location_distance_m}m${a.location_side ? ` · ${a.location_side}` : ""}`
                    : "—"}
                </td>
                <td style={{ padding: cellPad, textAlign: "right" }}>
                  {onAcknowledge && isRowActive && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onAcknowledge(a);
                      }}
                      title="Acknowledge"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        padding: "4px 10px",
                        background: "rgba(17,193,202,0.08)",
                        border: "1px solid rgba(17,193,202,0.35)",
                        color: "#11c1ca",
                        borderRadius: 4,
                        cursor: "pointer",
                        fontSize: 11,
                        letterSpacing: 0.5,
                      }}
                    >
                      <CheckCircle2 size={12} />
                      ACK
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
