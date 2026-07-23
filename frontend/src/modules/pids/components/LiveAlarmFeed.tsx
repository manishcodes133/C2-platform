/**
 * Chronological live alarm feed.
 * Purely presentational — the parent decides what happens when an alarm or
 * its device chip is clicked. Falls back to navigating to the workspace's
 * Alarms tab via a shared store when no handler is provided.
 */

import type { PIDSAlarm } from "../api";
import { useTheme } from "../../../context/ThemeContext";
import SeverityBadge from "./SeverityBadge";
import { useState } from "react";

function formatTime(ts: string): string {
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour12: false });
}

interface Props {
  alarms: PIDSAlarm[];
  emptyLabel?: string;
  onAlarmClick?: (alarm: PIDSAlarm) => void;
  onDeviceClick?: (deviceId: string) => void;
  onAckAlarm?: (alarm: PIDSAlarm) => Promise<void>;
  selectedAlarmId?: string | null;
  showAllAlarms?: boolean;
  onToggleShowAll?: () => void;
}

export default function LiveAlarmFeed({
  alarms,
  emptyLabel = "No alarms yet",
  onAlarmClick,
  onDeviceClick,
  onAckAlarm,
  selectedAlarmId,
  showAllAlarms,
  onToggleShowAll,
}: Props) {
  const { theme } = useTheme();
  const [ackingIds, setAckingIds] = useState<Set<string>>(new Set());

  console.log("[FRONTEND TRACE] LiveAlarmFeed rendered. Alarms prop:", alarms);

  if (alarms.length === 0) {
    return (
      <div
        style={{
          padding: 24,
          textAlign: "center",
          color: theme.colors.textSecondary ?? "#8fa0b8",
          fontSize: 12,
          letterSpacing: 0.5,
        }}
      >
        {emptyLabel}
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 6,
        overflowY: "auto",
        height: "100%",
      }}
    >
      {onToggleShowAll && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            padding: "4px 8px",
            borderBottom: `1px solid ${theme.colors.border}`,
            marginBottom: 4,
            fontSize: 12,
            color: theme.colors.textSecondary ?? "#8fa0b8",
          }}
        >
          <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={showAllAlarms || false}
              onChange={onToggleShowAll}
            />
            Show All Alarms
          </label>
        </div>
      )}
      {alarms.map((a) => {
        const isSelected = a.id === selectedAlarmId;
        return (
          <div key={a.id} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <button
              onClick={() => onAlarmClick?.(a)}
              style={{
                display: "grid",
                gridTemplateColumns: "auto 1fr auto",
                gap: 10,
                alignItems: "center",
                padding: "8px 10px",
                border: `1px solid ${
                  isSelected 
                    ? `color-mix(in srgb, ${theme.colors.danger} 80%, transparent)`
                    : a.status === "ACTIVE" 
                    ? `color-mix(in srgb, ${theme.colors.danger} 50%, transparent)` 
                    : theme.colors.border
                }`,
                background:
                  isSelected
                    ? `color-mix(in srgb, ${theme.colors.danger} 15%, transparent)`
                    : a.status === "ACTIVE"
                    ? `color-mix(in srgb, ${theme.colors.danger} 10%, transparent)`
                    : theme.colors.surface,
                borderRadius: 6,
                textAlign: "left",
                cursor: onAlarmClick ? "pointer" : "default",
                color: "inherit",
                boxShadow: isSelected 
                  ? `0 0 12px ${theme.colors.dangerGlow}` 
                  : a.status === "ACTIVE" 
                  ? `0 0 6px color-mix(in srgb, ${theme.colors.dangerGlow} 50%, transparent)` 
                  : "none",
                transition: "all 0.2s ease-in-out",
              }}
            >
              <SeverityBadge severity={a.severity} />
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {a.alarm_type}
                </div>
                <div
                  style={{
                    fontSize: 11,
                    color: theme.colors.textSecondary ?? "#8fa0b8",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {onDeviceClick ? (
                    <span
                      onClick={(ev) => {
                        ev.stopPropagation();
                        onDeviceClick(a.device_id);
                      }}
                      style={{
                        cursor: "pointer",
                        textDecoration: "underline dotted",
                        textUnderlineOffset: 2,
                      }}
                    >
                      {a.device_name}
                    </span>
                  ) : (
                    a.device_name
                  )}{" "}
                  · pt {a.point}
                  {a.location_distance_m != null &&
                    ` · ${a.location_distance_m}m${a.location_side ? ` (${a.location_side})` : ""}`}
                </div>
              </div>
              <div
                style={{
                  fontSize: 11,
                  color: theme.colors.textSecondary ?? "#8fa0b8",
                  fontFamily: "'IBM Plex Mono', 'JetBrains Mono', monospace",
                }}
              >
                {formatTime(a.raised_at)}
              </div>
            </button>
            {isSelected && (
              <div
                style={{
                  padding: "8px 10px",
                  background: theme.colors.surfaceAlt ?? theme.colors.surface,
                  border: `1px solid ${theme.colors.border}`,
                  borderRadius: 6,
                  fontSize: 11,
                  marginLeft: 12,
                  marginTop: -2, // pull slightly closer to button
                }}
              >
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 12px" }}>
                  <div><span style={{ opacity: 0.6 }}>Category:</span> {a.category}</div>
                  {a.latitude != null && a.longitude != null && (
                    <div style={{ gridColumn: "1 / -1" }}>
                      <span style={{ opacity: 0.6 }}>Coords:</span> {a.latitude.toFixed(5)}, {a.longitude.toFixed(5)}
                    </div>
                  )}
                  <div style={{ gridColumn: "1 / -1" }}>
                    <span style={{ opacity: 0.6 }}>SDK Trace:</span>{" "}
                    <span style={{ fontFamily: "monospace", fontSize: 10 }}>{a.sdk_message_type || "—"}</span>
                  </div>
                </div>
                {onAckAlarm && a.status === "ACTIVE" && (
                  <div style={{ marginTop: 6, display: "flex", justifyContent: "flex-end" }}>
                    <button
                      disabled={ackingIds.has(a.id)}
                      onClick={async (ev) => {
                        ev.stopPropagation();
                        setAckingIds(prev => new Set(prev).add(a.id));
                        try {
                          await onAckAlarm(a);
                        } finally {
                          setAckingIds(prev => {
                            const next = new Set(prev);
                            next.delete(a.id);
                            return next;
                          });
                        }
                      }}
                      style={{
                        padding: "4px 14px",
                        fontSize: 11,
                        fontWeight: 600,
                        borderRadius: 4,
                        border: `1px solid ${theme.colors.success ?? "#22c55e"}`,
                        background: ackingIds.has(a.id)
                          ? `color-mix(in srgb, ${theme.colors.success ?? "#22c55e"} 30%, transparent)`
                          : `color-mix(in srgb, ${theme.colors.success ?? "#22c55e"} 15%, transparent)`,
                        color: theme.colors.success ?? "#22c55e",
                        cursor: ackingIds.has(a.id) ? "wait" : "pointer",
                        transition: "all 0.15s",
                      }}
                    >
                      {ackingIds.has(a.id) ? "Acknowledging…" : "✓ Acknowledge"}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
