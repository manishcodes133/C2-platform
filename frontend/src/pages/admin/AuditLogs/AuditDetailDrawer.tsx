import { History, X } from "lucide-react";
import { useEffect } from "react";
import type { ThemeType } from "../../../theme";
import type { AuditLogEntry } from "../../../types/auditLog";
import { ActorBadge, CopyButton, StatusBadge } from "./AuditBadges";

interface Props {
  theme: ThemeType;
  entry: AuditLogEntry;
  onClose: () => void;
  onFilterUser: (userId: string) => void;
}

function Row({ theme, label, children }: { theme: ThemeType; label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "110px minmax(0, 1fr)", gap: 10, padding: "7px 0", borderBottom: `1px solid ${theme.colors.border}` }}>
      <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.5px", textTransform: "uppercase", color: theme.colors.textSecondary, paddingTop: 2 }}>
        {label}
      </div>
      <div style={{ fontSize: 13, color: theme.colors.textPrimary, minWidth: 0, overflowWrap: "anywhere" }}>{children}</div>
    </div>
  );
}

const mono: React.CSSProperties = { fontFamily: "monospace", fontSize: 12 };

/** Read-only detail view of one audit entry. Nothing here edits or deletes. */
export default function AuditDetailDrawer({ theme, entry, onClose, onFilterUser }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const detailsJson = JSON.stringify(entry.details ?? {}, null, 2);
  const empty = Object.keys(entry.details ?? {}).length === 0;

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 1000 }}>
      <div onClick={onClose} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.45)" }} aria-hidden />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Audit entry ${entry.id}`}
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          bottom: 0,
          width: "min(560px, 100vw)",
          boxSizing: "border-box",
          background: theme.colors.surface,
          borderLeft: `1px solid ${theme.colors.border}`,
          boxShadow: theme.shadows.sm,
          display: "flex",
          flexDirection: "column",
        }}
      >
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            padding: "14px 18px",
            borderBottom: `1px solid ${theme.colors.border}`,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.5px", color: theme.colors.textSecondary }}>
              Audit entry #{entry.id}
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: theme.colors.textPrimary, overflowWrap: "anywhere" }}>
              {entry.action ?? "(no action)"}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            title="Close (Esc)"
            style={{ background: "transparent", border: "none", cursor: "pointer", color: theme.colors.textSecondary, padding: 4, flexShrink: 0 }}
          >
            <X size={20} />
          </button>
        </header>

        <div style={{ flex: 1, overflowY: "auto", padding: "8px 18px 20px" }}>
          <Row theme={theme} label="When">
            {entry.timestamp ? new Date(entry.timestamp).toLocaleString() : "—"}
            {entry.timestamp && <div style={{ ...mono, color: theme.colors.textMuted }}>{entry.timestamp}</div>}
          </Row>
          <Row theme={theme} label="Actor">
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <ActorBadge theme={theme} entry={entry} />
              <StatusBadge theme={theme} entry={entry} />
            </div>
          </Row>
          <Row theme={theme} label="User">
            {entry.username ?? (entry.actor_type === "system" ? "system" : "—")}
            {entry.user_id && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
                <span style={{ ...mono, overflowWrap: "anywhere" }}>{entry.user_id}</span>
                <CopyButton theme={theme} value={entry.user_id} label="user id" />
              </div>
            )}
            {entry.user_id && (
              <button
                type="button"
                onClick={() => onFilterUser(entry.user_id as string)}
                style={{
                  marginTop: 8,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 12px",
                  borderRadius: theme.radius.md,
                  border: `1px solid ${theme.colors.primary}`,
                  background: "rgba(0,229,255,0.08)",
                  color: theme.colors.primary,
                  fontWeight: 600,
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                <History size={13} /> View this user's activity
              </button>
            )}
          </Row>
          <Row theme={theme} label="Role">{entry.role ?? "—"}</Row>
          <Row theme={theme} label="Resource">
            {entry.resource_type ?? "—"}
            {entry.resource_id && <div style={{ ...mono, color: theme.colors.textMuted }}>{entry.resource_id}</div>}
          </Row>
          <Row theme={theme} label="Request">
            <span style={mono}>{entry.http_method ?? "—"} {entry.path ?? ""}</span>
          </Row>
          <Row theme={theme} label="IP address"><span style={mono}>{entry.ip_address ?? "—"}</span></Row>
          <Row theme={theme} label="User agent">{entry.user_agent ?? "—"}</Row>
          <Row theme={theme} label="Request id">
            {entry.request_id ? (
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span style={{ ...mono, overflowWrap: "anywhere" }}>{entry.request_id}</span>
                <CopyButton theme={theme} value={entry.request_id} label="request id" />
              </div>
            ) : (
              "—"
            )}
          </Row>

          <div style={{ marginTop: 16, fontSize: 11, fontWeight: 600, letterSpacing: "0.5px", textTransform: "uppercase", color: theme.colors.textSecondary }}>
            Details (read-only)
          </div>
          <pre
            style={{
              margin: "6px 0 0",
              padding: 12,
              borderRadius: theme.radius.md,
              border: `1px solid ${theme.colors.border}`,
              background: theme.colors.surfaceAlt,
              color: theme.colors.textPrimary,
              fontSize: 12,
              lineHeight: 1.5,
              maxHeight: 360, // a very long JSON scrolls inside the box
              overflow: "auto",
              whiteSpace: "pre-wrap",
              overflowWrap: "anywhere",
            }}
          >
            {empty ? "No additional details were recorded." : detailsJson}
          </pre>
        </div>
      </aside>
    </div>
  );
}
