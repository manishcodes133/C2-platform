import { Check, Copy } from "lucide-react";
import { useState } from "react";
import toast from "react-hot-toast";
import type { ThemeType } from "../../../theme";
import type { AuditLogEntry } from "../../../types/auditLog";

function pill(color: string, background: string): React.CSSProperties {
  return {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    padding: "2px 8px",
    borderRadius: 999,
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: "0.3px",
    color,
    background,
    border: `1px solid ${color}`,
    whiteSpace: "nowrap",
  };
}

export function StatusBadge({ theme, entry }: { theme: ThemeType; entry: Pick<AuditLogEntry, "success" | "status_code"> }) {
  const color = entry.success ? theme.colors.success : theme.colors.danger;
  return (
    <span
      style={pill(color, entry.success ? "rgba(0,255,156,0.08)" : "rgba(255,59,59,0.08)")}
      title={entry.status_code !== null ? `HTTP ${entry.status_code}` : undefined}
    >
      {entry.success ? "Success" : "Failed"}
      {entry.status_code !== null && <span style={{ fontWeight: 500, opacity: 0.85 }}>{entry.status_code}</span>}
    </span>
  );
}

const ACTOR_HELP =
  "Person: a logged-in user did this. Automated: the system did this (for example a rule engine action), with no person involved.";

/** "Automated" is visually distinct from "Person": it marks an action taken by
 * the platform itself (for example the rule engine), never attributed to a user. */
export function ActorBadge({ theme, entry }: { theme: ThemeType; entry: Pick<AuditLogEntry, "actor_type" | "username"> }) {
  if (entry.actor_type === "system") {
    return (
      <span style={pill(theme.colors.info, "rgba(127,179,213,0.14)")} title={ACTOR_HELP}>
        Automated
      </span>
    );
  }
  return (
    <span style={pill(theme.colors.textSecondary, "transparent")} title={ACTOR_HELP}>
      Person
    </span>
  );
}

export function CopyButton({ theme, value, label }: { theme: ThemeType; value: string; label: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Copy is not available in this browser context.");
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      title={`Copy ${label}`}
      aria-label={`Copy ${label}`}
      style={{
        background: "transparent",
        border: `1px solid ${theme.colors.border}`,
        borderRadius: theme.radius.sm,
        padding: "2px 6px",
        cursor: "pointer",
        color: copied ? theme.colors.success : theme.colors.textSecondary,
        display: "inline-flex",
        alignItems: "center",
        flexShrink: 0,
      }}
    >
      {copied ? <Check size={13} /> : <Copy size={13} />}
    </button>
  );
}
