import { Search, X } from "lucide-react";
import type { ThemeType } from "../../../theme";
import type { AuditFilterOptions, AuditFilters } from "../../../types/auditLog";
import { hasActiveFilters } from "./filterState";

interface Props {
  theme: ThemeType;
  draft: AuditFilters;
  options: AuditFilterOptions;
  dirty: boolean;
  onChange: (next: AuditFilters) => void;
  onApply: () => void;
  onClear: () => void;
}

export default function AuditFiltersBar({ theme, draft, options, dirty, onChange, onApply, onClear }: Props) {
  const control: React.CSSProperties = {
    width: "100%",
    boxSizing: "border-box",
    padding: "8px 10px",
    borderRadius: theme.radius.sm,
    border: `1px solid ${theme.colors.border}`,
    background: theme.colors.surfaceAlt,
    color: theme.colors.textPrimary,
    fontSize: 13,
    minWidth: 0,
  };
  const label: React.CSSProperties = {
    display: "block",
    marginBottom: 4,
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: "0.5px",
    textTransform: "uppercase",
    color: theme.colors.textSecondary,
  };
  const set = <K extends keyof AuditFilters>(key: K, value: AuditFilters[K]) => onChange({ ...draft, [key]: value });

  // Keep a value that came from the URL selectable even if the lists do not (yet) contain it.
  const withCurrent = (list: string[], current: string) => (current && !list.includes(current) ? [current, ...list] : list);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onApply();
      }}
      style={{
        border: `1px solid ${theme.colors.border}`,
        borderRadius: theme.radius.lg,
        background: theme.colors.surface,
        padding: theme.spacing.md,
        marginBottom: theme.spacing.md,
      }}
    >
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
        <div>
          <label style={label} htmlFor="audit-user">User id or username</label>
          <input
            id="audit-user"
            value={draft.user}
            onChange={(e) => set("user", e.target.value)}
            placeholder="UUID or name"
            style={control}
            autoComplete="off"
          />
        </div>
        <div>
          <label style={label} htmlFor="audit-action">Action</label>
          <select id="audit-action" value={draft.action} onChange={(e) => set("action", e.target.value)} style={control}>
            <option value="">All actions</option>
            {withCurrent(options.actions, draft.action).map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>
        <div>
          <label style={label} htmlFor="audit-resource">Resource type</label>
          <select id="audit-resource" value={draft.resource_type} onChange={(e) => set("resource_type", e.target.value)} style={control}>
            <option value="">All resources</option>
            {withCurrent(options.resource_types, draft.resource_type).map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </div>
        <div>
          <label style={label} htmlFor="audit-result">Result</label>
          <select id="audit-result" value={draft.success} onChange={(e) => set("success", e.target.value as AuditFilters["success"])} style={control}>
            <option value="">Success or failed</option>
            <option value="true">Success</option>
            <option value="false">Failed</option>
          </select>
        </div>
        <div>
          <label style={label} htmlFor="audit-actor">Actor</label>
          <select id="audit-actor" value={draft.actor_type} onChange={(e) => set("actor_type", e.target.value as AuditFilters["actor_type"])} style={control}>
            <option value="">Person and automated</option>
            <option value="user">Person</option>
            <option value="system">Automated</option>
          </select>
        </div>
        <div>
          <label style={label} htmlFor="audit-start">From</label>
          <input id="audit-start" type="date" value={draft.start} max={draft.end || undefined} onChange={(e) => set("start", e.target.value)} style={control} />
        </div>
        <div>
          <label style={label} htmlFor="audit-end">To</label>
          <input id="audit-end" type="date" value={draft.end} min={draft.start || undefined} onChange={(e) => set("end", e.target.value)} style={control} />
        </div>
        <div>
          <label style={label} htmlFor="audit-q">Search</label>
          <input
            id="audit-q"
            value={draft.q}
            onChange={(e) => set("q", e.target.value)}
            placeholder="Text in action, path, IP, details…"
            style={control}
            autoComplete="off"
          />
        </div>
      </div>

      <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap", alignItems: "center" }}>
        <button
          type="submit"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 16px",
            borderRadius: theme.radius.md,
            border: `1px solid ${theme.colors.primary}`,
            background: dirty ? "rgba(0,229,255,0.12)" : "rgba(0,229,255,0.04)",
            color: theme.colors.primary,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          <Search size={14} /> Apply
        </button>
        <button
          type="button"
          onClick={onClear}
          disabled={!hasActiveFilters(draft)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 14px",
            borderRadius: theme.radius.md,
            border: `1px solid ${theme.colors.border}`,
            background: "transparent",
            color: theme.colors.textSecondary,
            cursor: hasActiveFilters(draft) ? "pointer" : "not-allowed",
            opacity: hasActiveFilters(draft) ? 1 : 0.5,
          }}
        >
          <X size={14} /> Clear filters
        </button>
        <span style={{ fontSize: 12, color: theme.colors.textMuted }}>
          {dirty ? "Applying shortly… (or press Apply)" : "Filters are kept in the address bar, so this view can be shared."}
        </span>
      </div>
    </form>
  );
}
