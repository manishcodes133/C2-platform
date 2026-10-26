import { Copy, Loader2, Pencil, Trash2 } from "lucide-react";
import type { ThemeType } from "../../../theme";
import type { RuleListItem } from "../../../types/ruleEngine";

interface RulesTableProps {
  theme: ThemeType;
  rules: RuleListItem[];
  busyRuleId: string | null;
  onEdit: (ruleId: string) => void;
  onDuplicate: (ruleId: string) => void;
  onDelete: (ruleId: string, name: string) => void;
  onToggleEnabled: (ruleId: string, enabled: boolean) => void;
}

function thStyle(theme: ThemeType): React.CSSProperties {
  return {
    textAlign: "left",
    padding: "10px 14px",
    fontSize: 12,
    fontWeight: 600,
    letterSpacing: "0.6px",
    textTransform: "uppercase",
    color: theme.colors.textSecondary,
    borderBottom: `1px solid ${theme.colors.border}`,
    whiteSpace: "nowrap",
  };
}

function tdStyle(theme: ThemeType): React.CSSProperties {
  return {
    padding: "10px 14px",
    fontSize: 13,
    color: theme.colors.textPrimary,
    borderBottom: `1px solid ${theme.colors.border}`,
    verticalAlign: "middle",
  };
}

function ToggleSwitch({
  theme,
  checked,
  disabled,
  onChange,
}: {
  theme: ThemeType;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      title={checked ? "Enabled — click to disable" : "Disabled — click to enable"}
      style={{
        width: 38,
        height: 20,
        borderRadius: 999,
        border: `1px solid ${checked ? theme.colors.primary : theme.colors.border}`,
        background: checked ? "rgba(0,229,255,0.08)" : theme.colors.surfaceAlt,
        position: "relative",
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.6 : 1,
        transition: "border-color 0.15s ease",
        padding: 0,
      }}
    >
      <span
        style={{
          position: "absolute",
          top: 1,
          left: checked ? 19 : 1,
          width: 16,
          height: 16,
          borderRadius: "50%",
          background: checked ? theme.colors.primary : theme.colors.textMuted,
          transition: "left 0.15s ease",
        }}
      />
    </button>
  );
}

export default function RulesTable({
  theme,
  rules,
  busyRuleId,
  onEdit,
  onDuplicate,
  onDelete,
  onToggleEnabled,
}: RulesTableProps) {
  if (rules.length === 0) {
    return (
      <div
        style={{
          padding: 40,
          textAlign: "center",
          color: theme.colors.textSecondary,
          border: `1px dashed ${theme.colors.border}`,
          borderRadius: theme.radius.lg,
        }}
      >
        No rules yet. Click "New Rule" to build one.
      </div>
    );
  }

  return (
    <div
      style={{
        border: `1px solid ${theme.colors.border}`,
        borderRadius: theme.radius.lg,
        overflow: "hidden",
        background: theme.colors.surface,
      }}
    >
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>
            <th style={thStyle(theme)}>Name</th>
            <th style={thStyle(theme)}>Trigger Event</th>
            <th style={thStyle(theme)}>Enabled</th>
            <th style={thStyle(theme)}>Priority</th>
            <th style={thStyle(theme)}>Cooldown</th>
            <th style={thStyle(theme)}>Updated</th>
            <th style={thStyle(theme)}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {rules.map((rule) => {
            const busy = busyRuleId === rule.id;
            return (
              <tr key={rule.id}>
                <td style={{ ...tdStyle(theme), fontWeight: 600 }}>{rule.name}</td>
                <td style={tdStyle(theme)}>
                  <code style={{ fontSize: 12, color: theme.colors.textSecondary }}>
                    {rule.trigger_event || "(no trigger)"}
                  </code>
                </td>
                <td style={tdStyle(theme)}>
                  <ToggleSwitch
                    theme={theme}
                    checked={rule.enabled}
                    disabled={busy}
                    onChange={(next) => onToggleEnabled(rule.id, next)}
                  />
                </td>
                <td style={tdStyle(theme)}>{rule.priority}</td>
                <td style={tdStyle(theme)}>{rule.cooldown_seconds ?? 0}s</td>
                <td style={tdStyle(theme)}>
                  {rule.updated_at ? new Date(rule.updated_at).toLocaleString() : "—"}
                </td>
                <td style={tdStyle(theme)}>
                  <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                    <button
                      type="button"
                      title="Edit rule"
                      onClick={() => onEdit(rule.id)}
                      style={{ background: "transparent", border: "none", padding: 0, cursor: "pointer" }}
                    >
                      <Pencil size={16} color={theme.colors.primary} strokeWidth={2.2} />
                    </button>
                    <button
                      type="button"
                      title="Duplicate rule"
                      disabled={busy}
                      onClick={() => onDuplicate(rule.id)}
                      style={{ background: "transparent", border: "none", padding: 0, cursor: busy ? "wait" : "pointer" }}
                    >
                      <Copy size={16} color={theme.colors.textSecondary} strokeWidth={2.2} />
                    </button>
                    <button
                      type="button"
                      title="Delete rule"
                      disabled={busy}
                      onClick={() => onDelete(rule.id, rule.name)}
                      style={{ background: "transparent", border: "none", padding: 0, cursor: busy ? "wait" : "pointer" }}
                    >
                      {busy ? (
                        <Loader2 size={16} color={theme.colors.danger} className="animate-spin" />
                      ) : (
                        <Trash2 size={16} color={theme.colors.danger} strokeWidth={2.2} />
                      )}
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
