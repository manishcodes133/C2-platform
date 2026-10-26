import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, X, XCircle } from "lucide-react";
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import toast from "react-hot-toast";
import { listRuleLogs } from "../../../api/ruleEngine";
import type { ThemeType } from "../../../theme";
import type { RuleExecutionLogRead } from "../../../types/ruleEngine";
import { selectStyle } from "./formStyles";

interface LogsViewProps {
  theme: ThemeType;
  ruleId: string;
}

const PAGE_SIZE = 25;

/** One entry of a log row's actions_run. Rows written before per-action status
 * existed have no `status`, which reads as "Succeeded" (only successes were kept). */
interface LoggedAction {
  node_id: string;
  type: string;
  params?: Record<string, unknown>;
  status?: string;
  error?: string | null;
}

type MatchedFilter = "" | "true" | "false";
type ErrorFilter = "" | "true" | "false";

export default function LogsView({ theme, ruleId }: LogsViewProps) {
  const [items, setItems] = useState<RuleExecutionLogRead[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [matchedFilter, setMatchedFilter] = useState<MatchedFilter>("");
  const [errorFilter, setErrorFilter] = useState<ErrorFilter>("");
  const [selectedLog, setSelectedLog] = useState<RuleExecutionLogRead | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listRuleLogs(ruleId, {
        limit: PAGE_SIZE,
        offset,
        matched: matchedFilter === "" ? undefined : matchedFilter === "true",
        hasError: errorFilter === "" ? undefined : errorFilter === "true",
      });
      setItems(res.data.items);
      setTotal(res.data.total);
    } catch {
      toast.error("Failed to load execution logs.");
    } finally {
      setLoading(false);
    }
  }, [ruleId, offset, matchedFilter, errorFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleMatchedFilterChange = (value: MatchedFilter) => {
    setOffset(0);
    setMatchedFilter(value);
  };

  const handleErrorFilterChange = (value: ErrorFilter) => {
    setOffset(0);
    setErrorFilter(value);
  };

  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div style={{ padding: theme.spacing.lg, maxWidth: 1200, margin: "0 auto", display: "flex", gap: 24 }}>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ display: "flex", gap: 12, marginBottom: theme.spacing.md, alignItems: "center" }}>
        <select
          value={matchedFilter}
          onChange={(e) => handleMatchedFilterChange(e.target.value as MatchedFilter)}
          style={{ ...selectStyle(theme), width: 160 }}
        >
          <option value="">All (matched + not)</option>
          <option value="true">Matched only</option>
          <option value="false">Not matched only</option>
        </select>
        <select
          value={errorFilter}
          onChange={(e) => handleErrorFilterChange(e.target.value as ErrorFilter)}
          style={{ ...selectStyle(theme), width: 160 }}
        >
          <option value="">All (error + ok)</option>
          <option value="true">Errors only</option>
          <option value="false">No errors only</option>
        </select>
        <span style={{ fontSize: 12, color: theme.colors.textMuted, marginLeft: "auto" }}>{total} total</span>
      </div>

      {loading ? (
        <div style={{ padding: 40, textAlign: "center", color: theme.colors.textSecondary }}>Loading…</div>
      ) : items.length === 0 ? (
        <div
          style={{
            padding: 40,
            textAlign: "center",
            color: theme.colors.textSecondary,
            border: `1px dashed ${theme.colors.border}`,
            borderRadius: theme.radius.lg,
          }}
        >
          No executions logged yet.
        </div>
      ) : (
        <div style={{ border: `1px solid ${theme.colors.border}`, borderRadius: theme.radius.lg, overflow: "hidden", background: theme.colors.surface }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                {["Time", "Matched", "Error", "Duration", "Actions run", ""].map((h) => (
                  <th
                    key={h}
                    style={{
                      textAlign: "left",
                      padding: "10px 14px",
                      fontSize: 11,
                      fontWeight: 600,
                      textTransform: "uppercase",
                      color: theme.colors.textSecondary,
                      borderBottom: `1px solid ${theme.colors.border}`,
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((log) => (
                <tr
                  key={log.id}
                  onClick={() => setSelectedLog(log)}
                  style={{ cursor: "pointer", background: selectedLog?.id === log.id ? "rgba(0,229,255,0.06)" : undefined }}
                  title="Click to view the path taken"
                >
                  <td style={tdStyle(theme)}>{new Date(log.executed_at).toLocaleString()}</td>
                  <td style={tdStyle(theme)}>
                    {log.matched ? (
                      <CheckCircle2 size={14} color={theme.colors.success} />
                    ) : (
                      <XCircle size={14} color={theme.colors.textMuted} />
                    )}
                  </td>
                  <td style={tdStyle(theme)}>
                    {log.error ? (
                      <span style={{ display: "flex", alignItems: "center", gap: 4, color: theme.colors.danger }}>
                        <AlertTriangle size={13} /> {log.error}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td style={tdStyle(theme)}>{log.duration_ms != null ? `${log.duration_ms}ms` : "—"}</td>
                  <td style={tdStyle(theme)}>{log.actions_run.length}</td>
                  <td style={tdStyle(theme)}>
                    <ChevronRight size={14} color={theme.colors.textMuted} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 12, marginTop: theme.spacing.md }}>
        <button
          type="button"
          disabled={offset === 0}
          onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
          style={pagerButtonStyle(theme, offset === 0)}
        >
          <ChevronLeft size={14} />
        </button>
        <span style={{ fontSize: 12, color: theme.colors.textSecondary }}>
          Page {page} of {pageCount}
        </span>
        <button
          type="button"
          disabled={offset + PAGE_SIZE >= total}
          onClick={() => setOffset(offset + PAGE_SIZE)}
          style={pagerButtonStyle(theme, offset + PAGE_SIZE >= total)}
        >
          <ChevronRight size={14} />
        </button>
      </div>
    </div>

    {selectedLog && (
      <div
        style={{
          width: 340,
          flexShrink: 0,
          border: `1px solid ${theme.colors.border}`,
          borderRadius: theme.radius.lg,
          background: theme.colors.surface,
          padding: theme.spacing.md,
          maxHeight: 600,
          overflowY: "auto",
          alignSelf: "flex-start",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <h4 style={{ fontSize: 13, color: theme.colors.textPrimary, margin: 0 }}>
            {new Date(selectedLog.executed_at).toLocaleString()}
          </h4>
          <button
            type="button"
            onClick={() => setSelectedLog(null)}
            style={{ background: "transparent", border: "none", cursor: "pointer", color: theme.colors.textMuted }}
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ fontSize: 11, color: theme.colors.textMuted, marginBottom: 10 }}>
          rule v{selectedLog.rule_version} · {selectedLog.event_type} · {selectedLog.duration_ms ?? "?"}ms
        </div>

        {selectedLog.error && (
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 6,
              padding: 8,
              borderRadius: theme.radius.sm,
              border: `1px solid ${theme.colors.danger}`,
              color: theme.colors.danger,
              fontSize: 11,
              marginBottom: 10,
            }}
          >
            <AlertTriangle size={13} /> {selectedLog.error}
          </div>
        )}

        <h5 style={{ fontSize: 11, textTransform: "uppercase", color: theme.colors.textSecondary, margin: "10px 0 6px 0" }}>
          Path taken
        </h5>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {selectedLog.path_taken.length === 0 ? (
            <span style={{ fontSize: 11, color: theme.colors.textMuted }}>(empty)</span>
          ) : (
            selectedLog.path_taken.map((nodeId, i) => (
              <span key={`${nodeId}-${i}`} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <code
                  style={{
                    fontSize: 11,
                    padding: "2px 6px",
                    borderRadius: 4,
                    background: "rgba(0,229,255,0.08)",
                    color: theme.colors.primary,
                  }}
                >
                  {String(nodeId)}
                </code>
                {i < selectedLog.path_taken.length - 1 && <ChevronRight size={11} color={theme.colors.textMuted} />}
              </span>
            ))
          )}
        </div>

        <h5 style={{ fontSize: 11, textTransform: "uppercase", color: theme.colors.textSecondary, margin: "14px 0 6px 0" }}>
          Actions run ({selectedLog.actions_run.length})
        </h5>
        {selectedLog.actions_run.length === 0 ? (
          <span style={{ fontSize: 11, color: theme.colors.textMuted }}>None reached.</span>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {(selectedLog.actions_run as LoggedAction[]).map((action, i) => {
              const failed = action.status === "failed";
              return (
                <div
                  key={`${action.node_id}-${i}`}
                  style={{
                    padding: 8,
                    borderRadius: theme.radius.sm,
                    border: `1px solid ${failed ? theme.colors.danger : theme.colors.border}`,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 600 }}>
                    {failed ? (
                      <XCircle size={13} color={theme.colors.danger} />
                    ) : (
                      <CheckCircle2 size={13} color={theme.colors.success} />
                    )}
                    <span style={{ color: theme.colors.textPrimary }}>{action.type}</span>
                    <span style={{ color: failed ? theme.colors.danger : theme.colors.success }}>
                      {failed ? "Failed" : "Succeeded"}
                    </span>
                  </div>
                  {failed && action.error && (
                    <div style={{ marginTop: 4, fontSize: 11, color: theme.colors.danger }}>{action.error}</div>
                  )}
                  <pre
                    style={{
                      margin: "6px 0 0 0",
                      fontSize: 10,
                      fontFamily: "monospace",
                      color: theme.colors.textSecondary,
                      whiteSpace: "pre-wrap",
                      wordBreak: "break-word",
                    }}
                  >
                    {JSON.stringify(action.params ?? {}, null, 2)}
                  </pre>
                </div>
              );
            })}
          </div>
        )}
      </div>
    )}
    </div>
  );
}

function tdStyle(theme: ThemeType): CSSProperties {
  return {
    padding: "10px 14px",
    fontSize: 12,
    color: theme.colors.textPrimary,
    borderBottom: `1px solid ${theme.colors.border}`,
  };
}

function pagerButtonStyle(theme: ThemeType, disabled: boolean): CSSProperties {
  return {
    padding: 6,
    borderRadius: theme.radius.sm,
    border: `1px solid ${theme.colors.border}`,
    background: "transparent",
    color: disabled ? theme.colors.textMuted : theme.colors.textPrimary,
    cursor: disabled ? "not-allowed" : "pointer",
  };
}
