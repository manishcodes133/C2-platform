/**
 * Chronological live alarm feed.
 * Purely presentational — the parent decides what happens when an alarm or
 * its device chip is clicked. Falls back to navigating to the workspace's
 * Alarms tab via a shared store when no handler is provided.
 */

import type { PIDSAlarm } from "../api";
import { useTheme } from "../../../context/ThemeContext";
import SeverityBadge from "./SeverityBadge";

function formatTime(ts: string): string {
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour12: false });
}

interface Props {
  alarms: PIDSAlarm[];
  emptyLabel?: string;
  onAlarmClick?: (alarm: PIDSAlarm) => void;
  onDeviceClick?: (deviceId: string) => void;
}

export default function LiveAlarmFeed({
  alarms,
  emptyLabel = "No alarms yet",
  onAlarmClick,
  onDeviceClick,
}: Props) {
  const { theme } = useTheme();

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
      }}
    >
      {alarms.map((a) => (
        <button
          key={a.id}
          onClick={() => onAlarmClick?.(a)}
          style={{
            display: "grid",
            gridTemplateColumns: "auto 1fr auto",
            gap: 10,
            alignItems: "center",
            padding: "8px 10px",
            border: `1px solid ${theme.colors.border}`,
            background:
              a.status === "ACTIVE"
                ? "rgba(255,72,72,0.05)"
                : theme.colors.surface,
            borderRadius: 6,
            textAlign: "left",
            cursor: onAlarmClick ? "pointer" : "default",
            color: "inherit",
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
      ))}
    </div>
  );
}
