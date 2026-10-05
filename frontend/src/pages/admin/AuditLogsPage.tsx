import { Download, Loader2, RefreshCw, ShieldAlert } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { exportAuditLogsCsv } from "../../api/auditLogs";
import { useTheme } from "../../context/ThemeContext";
import type { AuditFilters, AuditLogEntry } from "../../types/auditLog";
import AuditDetailDrawer from "./AuditLogs/AuditDetailDrawer";
import AuditFiltersBar from "./AuditLogs/AuditFiltersBar";
import AuditLogsTable from "./AuditLogs/AuditLogsTable";
import {
  EMPTY_FILTERS,
  PAGE_SIZES,
  errorMessage,
  filtersEqual,
  filtersFromParams,
  hasActiveFilters,
  pagingFromParams,
  paramsFromState,
  queryFromFilters,
} from "./AuditLogs/filterState";
import { useAuditFilterOptions, useAuditLogs } from "./AuditLogs/useAuditLogs";

const FILTER_DEBOUNCE_MS = 700;
const AUTO_REFRESH_MS = 30_000;

interface ExportNotice {
  rows: number;
  total: number | null;
  capped: boolean;
}

/**
 * Admin > Audit Logs. Read-only: it only ever GETs /api/audit-logs. Filters and
 * paging live in the URL query string so a view can be shared and the browser
 * back button restores it.
 */
export default function AuditLogsPage() {
  const { theme } = useTheme();
  const [searchParams, setSearchParams] = useSearchParams();

  const paramString = searchParams.toString();
  const applied = useMemo(() => filtersFromParams(new URLSearchParams(paramString)), [paramString]);
  const { page, pageSize } = useMemo(() => pagingFromParams(new URLSearchParams(paramString)), [paramString]);

  const [draft, setDraft] = useState<AuditFilters>(applied);
  const [selected, setSelected] = useState<AuditLogEntry | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<ExportNotice | null>(null);

  const { data, loading, error, forbidden, updatedAt, reload } = useAuditLogs(applied, page, pageSize);
  const options = useAuditFilterOptions();

  // Back/forward (or a shared link) changes the URL: bring the form back in sync.
  useEffect(() => {
    setDraft(applied);
  }, [applied]);

  const dirty = !filtersEqual(draft, applied);

  const go = useCallback(
    (filters: AuditFilters, nextPage: number, nextPageSize: number) => {
      setSearchParams(paramsFromState(filters, nextPage, nextPageSize)); // pushes history, so Back works
    },
    [setSearchParams]
  );

  // Apply after a short pause in typing / selecting (the Apply button applies immediately).
  useEffect(() => {
    if (!dirty) return;
    const timer = window.setTimeout(() => go(draft, 1, pageSize), FILTER_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [dirty, draft, go, pageSize]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) reload();
    }, AUTO_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [autoRefresh, reload]);

  const filterUser = useCallback(
    (userId: string) => {
      setSelected(null);
      go({ ...applied, user: userId }, 1, pageSize);
    },
    [applied, go, pageSize]
  );

  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const firstShown = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastShown = Math.min(total, page * pageSize);

  const handleExport = async () => {
    setExporting(true);
    setExportNotice(null);
    try {
      const result = await exportAuditLogsCsv(queryFromFilters(applied), data ? data.total : null);
      const url = URL.createObjectURL(result.blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = result.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setExportNotice({ rows: result.rows, total: data ? data.total : null, capped: result.capped });
      if (result.capped) {
        toast.error(`Export was capped at ${result.rows.toLocaleString()} rows — narrow the filters to get the rest.`, { duration: 8000 });
      } else {
        toast.success(`Exported ${result.rows.toLocaleString()} rows.`);
      }
    } catch (err) {
      toast.error(errorMessage(err).text);
    } finally {
      setExporting(false);
    }
  };

  const button = (primary = false): React.CSSProperties => ({
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "9px 14px",
    borderRadius: theme.radius.md,
    border: `1px solid ${primary ? theme.colors.primary : theme.colors.border}`,
    background: primary ? "rgba(0,229,255,0.08)" : "transparent",
    color: primary ? theme.colors.primary : theme.colors.textPrimary,
    fontWeight: 600,
    fontSize: 13,
    cursor: "pointer",
  });

  return (
    <div style={{ padding: theme.spacing.xl, maxWidth: 1400, margin: "0 auto", boxSizing: "border-box" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: 12,
          marginBottom: theme.spacing.lg,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <h1 style={{ ...theme.typography.h1, color: theme.colors.textPrimary, margin: 0 }}>Audit Logs</h1>
          <p style={{ color: theme.colors.textSecondary, marginTop: 6, marginBottom: 0 }}>
            A read-only record of who did what, when and from where. Entries cannot be edited or deleted.
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: theme.colors.textSecondary, cursor: "pointer" }}>
            <input type="checkbox" checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)} />
            Auto-refresh (30s)
          </label>
          <button type="button" onClick={reload} disabled={loading} style={button()} title="Reload the current page">
            <RefreshCw size={14} className={loading ? "animate-spin" : undefined} /> Refresh
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting || forbidden}
            style={{ ...button(true), opacity: exporting || forbidden ? 0.6 : 1 }}
            title="Download a CSV of everything matching the current filters"
          >
            {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Export CSV
          </button>
        </div>
      </div>

      {forbidden ? (
        <div
          role="alert"
          style={{
            display: "flex",
            gap: 12,
            alignItems: "center",
            padding: 20,
            borderRadius: theme.radius.lg,
            border: `1px solid ${theme.colors.danger}`,
            background: "rgba(255,59,59,0.08)",
            color: theme.colors.danger,
          }}
        >
          <ShieldAlert size={22} />
          <div>
            <div style={{ fontWeight: 700 }}>Access denied (403)</div>
            <div style={{ fontSize: 13, marginTop: 2 }}>{error}</div>
          </div>
        </div>
      ) : (
        <>
          <AuditFiltersBar
            theme={theme}
            draft={draft}
            options={options}
            dirty={dirty}
            onChange={setDraft}
            onApply={() => go(draft, 1, pageSize)}
            onClear={() => {
              setDraft(EMPTY_FILTERS);
              go(EMPTY_FILTERS, 1, pageSize);
            }}
          />

          {exportNotice && (
            <div
              role="status"
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                padding: 12,
                marginBottom: theme.spacing.md,
                borderRadius: theme.radius.md,
                border: `1px solid ${exportNotice.capped ? theme.colors.warning : theme.colors.success}`,
                background: exportNotice.capped ? "rgba(255,176,32,0.08)" : "rgba(0,255,156,0.06)",
                color: exportNotice.capped ? theme.colors.warning : theme.colors.success,
                fontSize: 13,
              }}
            >
              <span>
                {exportNotice.capped
                  ? `The export was capped: it contains the newest ${exportNotice.rows.toLocaleString()} rows${
                      exportNotice.total !== null ? ` of ${exportNotice.total.toLocaleString()} matching entries` : ""
                    }. Narrow the date range, user or action to export the rest.`
                  : `Exported ${exportNotice.rows.toLocaleString()} rows matching the current filters.`}
              </span>
              <button
                type="button"
                onClick={() => setExportNotice(null)}
                style={{ background: "transparent", border: "none", color: "inherit", cursor: "pointer", fontWeight: 700 }}
                aria-label="Dismiss"
              >
                ×
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                padding: 12,
                marginBottom: theme.spacing.md,
                borderRadius: theme.radius.md,
                border: `1px solid ${theme.colors.danger}`,
                color: theme.colors.danger,
                background: "rgba(255,59,59,0.08)",
              }}
            >
              <span>{error}</span>
              <button type="button" onClick={reload} style={button()}>
                Retry
              </button>
            </div>
          )}

          {loading && !data ? (
            <div style={{ padding: 40, textAlign: "center", color: theme.colors.textSecondary }}>
              <Loader2 size={18} className="animate-spin" style={{ verticalAlign: "middle", marginRight: 8 }} />
              Loading audit log…
            </div>
          ) : data && data.items.length > 0 ? (
            <>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 8,
                  marginBottom: 8,
                  fontSize: 12,
                  color: theme.colors.textSecondary,
                }}
              >
                <span>
                  Showing {firstShown.toLocaleString()}–{lastShown.toLocaleString()} of {total.toLocaleString()} entries, newest first
                </span>
                <span>
                  {loading ? "Updating… " : ""}
                  {updatedAt ? `Updated ${updatedAt.toLocaleTimeString()}` : ""}
                </span>
              </div>
              <div style={{ opacity: loading ? 0.6 : 1, transition: "opacity 0.15s ease" }}>
                <AuditLogsTable
                  theme={theme}
                  entries={data.items}
                  selectedId={selected?.id ?? null}
                  onOpen={setSelected}
                  onFilterUser={filterUser}
                />
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 10,
                  marginTop: theme.spacing.md,
                }}
              >
                <label style={{ fontSize: 13, color: theme.colors.textSecondary, display: "inline-flex", alignItems: "center", gap: 8 }}>
                  Rows per page
                  <select
                    value={pageSize}
                    onChange={(e) => go(applied, 1, Number(e.target.value))}
                    style={{
                      padding: "6px 8px",
                      borderRadius: theme.radius.sm,
                      border: `1px solid ${theme.colors.border}`,
                      background: theme.colors.surfaceAlt,
                      color: theme.colors.textPrimary,
                    }}
                  >
                    {PAGE_SIZES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
                <div style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                  <button
                    type="button"
                    disabled={page <= 1 || loading}
                    onClick={() => go(applied, page - 1, pageSize)}
                    style={{ ...button(), opacity: page <= 1 ? 0.5 : 1, cursor: page <= 1 ? "not-allowed" : "pointer" }}
                  >
                    Previous
                  </button>
                  <span style={{ fontSize: 13, color: theme.colors.textSecondary }}>
                    Page {page} of {pageCount}
                  </span>
                  <button
                    type="button"
                    disabled={page >= pageCount || loading}
                    onClick={() => go(applied, page + 1, pageSize)}
                    style={{ ...button(), opacity: page >= pageCount ? 0.5 : 1, cursor: page >= pageCount ? "not-allowed" : "pointer" }}
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          ) : data ? (
            <div
              style={{
                padding: 40,
                textAlign: "center",
                color: theme.colors.textSecondary,
                border: `1px dashed ${theme.colors.border}`,
                borderRadius: theme.radius.lg,
              }}
            >
              {total > 0 ? (
                <>
                  There are no entries on page {page}.{" "}
                  <button type="button" onClick={() => go(applied, 1, pageSize)} style={{ ...button(), marginLeft: 8 }}>
                    Go to page 1
                  </button>
                </>
              ) : hasActiveFilters(applied) ? (
                "No audit entries match these filters."
              ) : (
                "No audit entries have been recorded yet."
              )}
            </div>
          ) : null}
        </>
      )}

      {selected && <AuditDetailDrawer theme={theme} entry={selected} onClose={() => setSelected(null)} onFilterUser={filterUser} />}
    </div>
  );
}
