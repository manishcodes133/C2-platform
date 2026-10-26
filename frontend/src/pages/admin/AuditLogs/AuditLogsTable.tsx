import { History } from "lucide-react";
import type { ThemeType } from "../../../theme";
import type { AuditLogEntry } from "../../../types/auditLog";
import { ActorBadge, StatusBadge } from "./AuditBadges";

interface Props {
  theme: ThemeType;
  entries: AuditLogEntry[];
  selectedId: number | null;
  onOpen: (entry: AuditLogEntry) => void;
  onFilterUser: (userId: string) => void;
}

function th(theme: ThemeType): React.CSSProperties {
  return {
    textAlign: "left",
    padding: "10px 12px",
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: "0.6px",
    textTransform: "uppercase",
    color: theme.colors.textSecondary,
    borderBottom: `1px solid ${theme.colors.border}`,
    whiteSpace: "nowrap",
    position: "sticky",
    top: 0,
    background: theme.colors.surface,
  };
}

function td(theme: ThemeType): React.CSSProperties {
  return {
    padding: "9px 12px",
    fontSize: 13,
    color: theme.colors.textPrimary,
    borderBottom: `1px solid ${theme.colors.border}`,
    verticalAlign: "middle",
  };
}

const mono: React.CSSProperties = { fontFamily: "monospace", fontSize: 12 };

export default function AuditLogsTable({ theme, entries, selectedId, onOpen, onFilterUser }: Props) {
  return (
    <div
      style={{
        border: `1px solid ${theme.colors.border}`,
        borderRadius: theme.radius.lg,
        background: theme.colors.surface,
        overflowX: "auto", // a narrow window scrolls the table, not the page
      }}
    >
      <table style={{ width: "100%", minWidth: 980, borderCollapse: "collapse" }}>
        <thead>
          <tr>
            <th style={th(theme)}>Time</th>
            <th style={th(theme)}>User</th>
            <th style={th(theme)}>Role</th>
            <th style={th(theme)}>Action</th>
            <th style={th(theme)}>Resource</th>
            <th style={th(theme)}>Result</th>
            <th style={th(theme)}>Actor</th>
            <th style={th(theme)}>IP address</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => {
            const selected = e.id === selectedId;
            return (
              <tr
                key={e.id}
                tabIndex={0}
                role="button"
                aria-label={`Open audit entry ${e.id}`}
                onClick={() => onOpen(e)}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter" || ev.key === " ") {
                    ev.preventDefault();
                    onOpen(e);
                  }
                }}
                style={{ cursor: "pointer", background: selected ? "rgba(0,229,255,0.06)" : "transparent" }}
              >
                <td style={{ ...td(theme), whiteSpace: "nowrap" }} title={e.timestamp ?? undefined}>
                  {e.timestamp ? new Date(e.timestamp).toLocaleString() : "—"}
                </td>
                <td style={{ ...td(theme), maxWidth: 220 }}>
                  <div style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {e.username ?? (e.actor_type === "system" ? "system" : "—")}
                  </div>
                  {e.user_id && (
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
                      <span style={{ ...mono, color: theme.colors.textMuted }} title={e.user_id}>
                        {e.user_id.slice(0, 8)}…
                      </span>
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          onFilterUser(e.user_id as string);
                        }}
                        title="View this user's activity"
                        aria-label="View this user's activity"
                        style={{
                          background: "transparent",
                          border: "none",
                          padding: 0,
                          cursor: "pointer",
                          color: theme.colors.primary,
                          display: "inline-flex",
                        }}
                      >
                        <History size={13} />
                      </button>
                    </div>
                  )}
                </td>
                <td style={td(theme)}>{e.role ?? "—"}</td>
                <td style={td(theme)}>
                  <code style={{ fontSize: 12 }}>{e.action ?? "—"}</code>
                </td>
                <td style={{ ...td(theme), maxWidth: 220 }}>
                  <div>{e.resource_type ?? "—"}</div>
                  {e.resource_id && (
                    <div
                      style={{ ...mono, color: theme.colors.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                      title={e.resource_id}
                    >
                      {e.resource_id}
                    </div>
                  )}
                </td>
                <td style={td(theme)}>
                  <StatusBadge theme={theme} entry={e} />
                </td>
                <td style={td(theme)}>
                  <ActorBadge theme={theme} entry={e} />
                </td>
                <td style={{ ...td(theme), ...mono, whiteSpace: "nowrap" }}>{e.ip_address ?? "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
