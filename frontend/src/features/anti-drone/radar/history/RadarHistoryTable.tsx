import React from "react";
import type { RadarDetectionEvent } from "../../../../api/radarHistory";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Copy,
  Check,
  ExternalLink,
} from "lucide-react";

interface RadarHistoryTableProps {
  events: RadarDetectionEvent[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  loading: boolean;
  sortBy: string;
  sortDir: "asc" | "desc";
  onSortChange: (column: string) => void;
  onPageChange: (newPage: number) => void;
  onPageSizeChange: (newSize: number) => void;
  onSelectTarget: (targetId: string) => void;
  isDark: boolean;
}

export const RadarHistoryTable: React.FC<RadarHistoryTableProps> = ({
  events,
  total,
  page,
  pageSize,
  totalPages,
  loading,
  sortBy,
  sortDir,
  onSortChange,
  onPageChange,
  onPageSizeChange,
  onSelectTarget,
  isDark,
}) => {
  const [copiedId, setCopiedId] = React.useState<string | null>(null);

  const handleCopy = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const formatTimestamp = (ts: string) => {
    try {
      const d = new Date(ts);
      const timeStr = d.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      });
      const dateStr = d.toLocaleDateString([], { month: "short", day: "numeric" });
      return `${timeStr} ${dateStr}`;
    } catch {
      return ts;
    }
  };

  const renderSortIcon = (colKey: string) => {
    if (sortBy !== colKey) {
      return <ArrowUpDown size={11} style={{ opacity: 0.3, marginLeft: 4 }} />;
    }
    return sortDir === "asc" ? (
      <ArrowUp size={11} style={{ color: "var(--ad-accent, #00e5ff)", marginLeft: 4 }} />
    ) : (
      <ArrowDown size={11} style={{ color: "var(--ad-accent, #00e5ff)", marginLeft: 4 }} />
    );
  };

  const getClassificationBadge = (cls: string) => {
    const upper = (cls || "UNKNOWN").toUpperCase();
    let bg = "rgba(100, 116, 139, 0.15)";
    let fg = "#94a3b8";

    if (upper === "DRONE") {
      bg = "rgba(239, 68, 68, 0.15)";
      fg = "#ef4444";
    } else if (upper === "AIRCRAFT") {
      bg = "rgba(59, 130, 246, 0.15)";
      fg = "#3b82f6";
    } else if (upper === "BIRD") {
      bg = "rgba(245, 158, 11, 0.15)";
      fg = "#f59e0b";
    } else if (upper === "UNKNOWN") {
      bg = "rgba(0, 229, 255, 0.15)";
      fg = "var(--ad-accent, #00e5ff)";
    }

    return (
      <span
        style={{
          background: bg,
          color: fg,
          padding: "2px 6px",
          borderRadius: 3,
          fontSize: 9,
          fontWeight: 700,
          letterSpacing: "0.4px",
        }}
      >
        {upper}
      </span>
    );
  };

  const getStatusBadge = (status: string) => {
    const upper = (status || "ACTIVE").toUpperCase();
    const isActive = upper === "ACTIVE" || upper === "TRACKED";
    return (
      <span
        style={{
          background: isActive ? "rgba(16, 185, 129, 0.15)" : "rgba(148, 163, 184, 0.15)",
          color: isActive ? "#10b981" : "#94a3b8",
          padding: "1px 5px",
          borderRadius: 3,
          fontSize: 9,
          fontWeight: 700,
        }}
      >
        {upper}
      </span>
    );
  };

  const tableHeaderStyle: React.CSSProperties = {
    padding: "8px 10px",
    fontWeight: 700,
    fontSize: 10,
    color: "var(--ad-text-muted, #94a3b8)",
    textAlign: "left",
    cursor: "pointer",
    userSelect: "none",
    whiteSpace: "nowrap",
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        minHeight: 0,
        background: isDark ? "rgba(15, 23, 42, 0.5)" : "#ffffff",
        border: `1px solid ${isDark ? "var(--ad-border, #334155)" : "#e2e8f0"}`,
        borderRadius: 6,
        overflow: "hidden",
      }}
    >
      {/* ── Table Container ── */}
      <div style={{ flex: 1, minHeight: 0, overflowX: "auto", overflowY: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
          <thead
            style={{
              position: "sticky",
              top: 0,
              zIndex: 10,
              background: isDark ? "rgba(30, 41, 59, 0.95)" : "#f1f5f9",
              borderBottom: `2px solid ${isDark ? "var(--ad-border, #334155)" : "#cbd5e1"}`,
            }}
          >
            <tr>
              <th style={tableHeaderStyle}>Event ID</th>
              <th style={tableHeaderStyle} onClick={() => onSortChange("timestamp")}>
                <div style={{ display: "flex", alignItems: "center" }}>
                  <span>Timestamp (UTC)</span>
                  {renderSortIcon("timestamp")}
                </div>
              </th>
              <th style={tableHeaderStyle} onClick={() => onSortChange("radar_name")}>
                <div style={{ display: "flex", alignItems: "center" }}>
                  <span>Radar Name</span>
                  {renderSortIcon("radar_name")}
                </div>
              </th>
              <th style={tableHeaderStyle}>Radar ID</th>
              <th style={tableHeaderStyle} onClick={() => onSortChange("target_id")}>
                <div style={{ display: "flex", alignItems: "center" }}>
                  <span>Target ID</span>
                  {renderSortIcon("target_id")}
                </div>
              </th>
              <th style={tableHeaderStyle}>Classification</th>
              <th style={{ ...tableHeaderStyle, textAlign: "right" }} onClick={() => onSortChange("range")}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end" }}>
                  <span>Range</span>
                  {renderSortIcon("range")}
                </div>
              </th>
              <th style={{ ...tableHeaderStyle, textAlign: "right" }} onClick={() => onSortChange("speed")}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end" }}>
                  <span>Speed</span>
                  {renderSortIcon("speed")}
                </div>
              </th>
              <th style={{ ...tableHeaderStyle, textAlign: "right" }} onClick={() => onSortChange("bearing")}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end" }}>
                  <span>Bearing</span>
                  {renderSortIcon("bearing")}
                </div>
              </th>
              <th style={{ ...tableHeaderStyle, textAlign: "right" }}>Elevation</th>
              <th style={{ ...tableHeaderStyle, textAlign: "center" }}>Quality</th>
              <th style={{ ...tableHeaderStyle, textAlign: "center" }}>Status</th>
              <th style={tableHeaderStyle}>Last Seen</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={13} style={{ textAlign: "center", padding: "40px 0", color: "var(--ad-text-muted, #94a3b8)" }}>
                  Loading radar detection history...
                </td>
              </tr>
            ) : events.length === 0 ? (
              <tr>
                <td colSpan={13} style={{ textAlign: "center", padding: "40px 0", color: "var(--ad-text-muted, #94a3b8)" }}>
                  No detection events recorded for configured radars matching criteria.
                </td>
              </tr>
            ) : (
              events.map((ev, idx) => {
                const isOdd = idx % 2 === 1;
                return (
                  <tr
                    key={ev.event_id || idx}
                    onClick={() => onSelectTarget(ev.target_id)}
                    style={{
                      borderBottom: `1px solid ${isDark ? "rgba(51, 65, 85, 0.4)" : "#f1f5f9"}`,
                      background: isOdd
                        ? isDark
                          ? "rgba(15, 23, 42, 0.3)"
                          : "rgba(248, 250, 252, 0.5)"
                        : "transparent",
                      cursor: "pointer",
                      transition: "background 0.1s ease",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = isDark
                        ? "rgba(0, 229, 255, 0.08)"
                        : "rgba(2, 132, 199, 0.06)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = isOdd
                        ? isDark
                          ? "rgba(15, 23, 42, 0.3)"
                          : "rgba(248, 250, 252, 0.5)"
                        : "transparent";
                    }}
                  >
                    {/* 1. Event ID */}
                    <td style={{ padding: "6px 10px", whiteSpace: "nowrap" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        <span
                          title={ev.event_id}
                          style={{
                            fontFamily: "'Roboto Mono', monospace",
                            fontSize: 10,
                            color: "var(--ad-text-muted, #94a3b8)",
                            maxWidth: 80,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {ev.event_id}
                        </span>
                        <button
                          onClick={(e) => handleCopy(ev.event_id, e)}
                          title="Copy Event ID"
                          style={{
                            border: "none",
                            background: "transparent",
                            cursor: "pointer",
                            padding: 2,
                            color: copiedId === ev.event_id ? "#10b981" : "var(--ad-text-muted, #94a3b8)",
                          }}
                        >
                          {copiedId === ev.event_id ? <Check size={11} /> : <Copy size={11} />}
                        </button>
                      </div>
                    </td>

                    {/* 2. Timestamp */}
                    <td style={{ padding: "6px 10px", whiteSpace: "nowrap", fontFamily: "'Roboto Mono', monospace" }}>
                      {formatTimestamp(ev.source_timestamp)}
                    </td>

                    {/* 3. Radar Name */}
                    <td style={{ padding: "6px 10px", whiteSpace: "nowrap", fontWeight: 700, color: "var(--ad-text, #e2e8f0)" }}>
                      {ev.radar_name || ev.radar_id}
                    </td>

                    {/* 4. Radar ID */}
                    <td style={{ padding: "6px 10px", whiteSpace: "nowrap", fontFamily: "'Roboto Mono', monospace", fontSize: 10, color: "var(--ad-text-muted, #94a3b8)" }}>
                      {ev.radar_id}
                    </td>

                    {/* 5. Target ID */}
                    <td style={{ padding: "6px 10px", whiteSpace: "nowrap" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        <span
                          style={{
                            fontFamily: "'Roboto Mono', monospace",
                            fontWeight: 700,
                            color: "var(--ad-accent, #00e5ff)",
                          }}
                        >
                          {ev.target_id}
                        </span>
                        <ExternalLink size={10} color="var(--ad-accent, #00e5ff)" opacity={0.6} />
                      </div>
                    </td>

                    {/* 6. Classification */}
                    <td style={{ padding: "6px 10px", whiteSpace: "nowrap" }}>
                      {getClassificationBadge(ev.classification)}
                    </td>

                    {/* 7. Range */}
                    <td style={{ padding: "6px 10px", textAlign: "right", whiteSpace: "nowrap", fontFamily: "'Roboto Mono', monospace" }}>
                      <span>{ev.range_km.toFixed(2)} km</span>
                      <span style={{ fontSize: 9, color: "var(--ad-text-muted, #94a3b8)", marginLeft: 4 }}>
                        ({ev.range_m.toFixed(0)} m)
                      </span>
                    </td>

                    {/* 8. Speed */}
                    <td style={{ padding: "6px 10px", textAlign: "right", whiteSpace: "nowrap", fontFamily: "'Roboto Mono', monospace" }}>
                      <span>{ev.speed_kmh.toFixed(1)} km/h</span>
                      <span style={{ fontSize: 9, color: "var(--ad-text-muted, #94a3b8)", marginLeft: 4 }}>
                        ({ev.speed_mps.toFixed(1)} m/s)
                      </span>
                    </td>

                    {/* 9. Bearing */}
                    <td style={{ padding: "6px 10px", textAlign: "right", whiteSpace: "nowrap", fontFamily: "'Roboto Mono', monospace" }}>
                      {ev.bearing_deg.toFixed(1)}°
                    </td>

                    {/* 10. Elevation */}
                    <td style={{ padding: "6px 10px", textAlign: "right", whiteSpace: "nowrap", fontFamily: "'Roboto Mono', monospace", color: ev.elevation_deg !== null ? "inherit" : "var(--ad-text-muted, #94a3b8)" }}>
                      {ev.elevation_deg !== null ? `${ev.elevation_deg.toFixed(1)}°` : "N/A"}
                    </td>

                    {/* 11. Signal/Quality */}
                    <td style={{ padding: "6px 10px", textAlign: "center", whiteSpace: "nowrap" }}>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          fontFamily: "'Roboto Mono', monospace",
                          color: ev.confidence && ev.confidence > 0.8 ? "#10b981" : "#f59e0b",
                        }}
                      >
                        {ev.confidence !== null ? `${Math.round(ev.confidence * 100)}%` : "N/A"}
                      </span>
                    </td>

                    {/* 12. Track Status */}
                    <td style={{ padding: "6px 10px", textAlign: "center", whiteSpace: "nowrap" }}>
                      {getStatusBadge(ev.track_status)}
                    </td>

                    {/* 13. Last Seen */}
                    <td style={{ padding: "6px 10px", whiteSpace: "nowrap", fontFamily: "'Roboto Mono', monospace", fontSize: 10, color: "var(--ad-text-muted, #94a3b8)" }}>
                      {ev.last_seen ? formatTimestamp(ev.last_seen) : "N/A"}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* ── Stable Pagination Footer ── */}
      <div
        style={{
          height: 38,
          background: isDark ? "rgba(30, 41, 59, 0.8)" : "#f1f5f9",
          borderTop: `1px solid ${isDark ? "var(--ad-border, #334155)" : "#e2e8f0"}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 14px",
          fontSize: 10,
          color: "var(--ad-text-muted, #94a3b8)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span>
            SHOWING{" "}
            <strong style={{ color: "var(--ad-text, #ffffff)" }}>
              {total === 0 ? 0 : (page - 1) * pageSize + 1}
            </strong>{" "}
            TO{" "}
            <strong style={{ color: "var(--ad-text, #ffffff)" }}>
              {Math.min(page * pageSize, total)}
            </strong>{" "}
            OF <strong style={{ color: "var(--ad-text, #ffffff)" }}>{total.toLocaleString()}</strong> EVENTS
          </span>

          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <span>ROWS:</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(parseInt(e.target.value, 10))}
              style={{
                background: isDark ? "rgba(15, 23, 42, 0.6)" : "#ffffff",
                border: `1px solid ${isDark ? "rgba(51, 65, 85, 0.8)" : "#cbd5e1"}`,
                borderRadius: 3,
                color: isDark ? "#ffffff" : "#0f172a",
                padding: "2px 4px",
                fontSize: 10,
              }}
            >
              {[10, 25, 50, 100].map((sz) => (
                <option key={sz} value={sz}>
                  {sz}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span>
            PAGE <strong style={{ color: "var(--ad-text, #ffffff)" }}>{page}</strong> OF{" "}
            <strong style={{ color: "var(--ad-text, #ffffff)" }}>{Math.max(1, totalPages)}</strong>
          </span>

          <div style={{ display: "flex", gap: 2, marginLeft: 8 }}>
            <button
              onClick={() => onPageChange(1)}
              disabled={page <= 1 || loading}
              style={{
                padding: "3px 5px",
                borderRadius: 3,
                border: "none",
                background: "transparent",
                color: page <= 1 ? "rgba(148, 163, 184, 0.3)" : "var(--ad-text, #e2e8f0)",
                cursor: page <= 1 ? "default" : "pointer",
              }}
            >
              <ChevronsLeft size={13} />
            </button>
            <button
              onClick={() => onPageChange(page - 1)}
              disabled={page <= 1 || loading}
              style={{
                padding: "3px 5px",
                borderRadius: 3,
                border: "none",
                background: "transparent",
                color: page <= 1 ? "rgba(148, 163, 184, 0.3)" : "var(--ad-text, #e2e8f0)",
                cursor: page <= 1 ? "default" : "pointer",
              }}
            >
              <ChevronLeft size={13} />
            </button>
            <button
              onClick={() => onPageChange(page + 1)}
              disabled={page >= totalPages || loading}
              style={{
                padding: "3px 5px",
                borderRadius: 3,
                border: "none",
                background: "transparent",
                color: page >= totalPages ? "rgba(148, 163, 184, 0.3)" : "var(--ad-text, #e2e8f0)",
                cursor: page >= totalPages ? "default" : "pointer",
              }}
            >
              <ChevronRight size={13} />
            </button>
            <button
              onClick={() => onPageChange(totalPages)}
              disabled={page >= totalPages || loading}
              style={{
                padding: "3px 5px",
                borderRadius: 3,
                border: "none",
                background: "transparent",
                color: page >= totalPages ? "rgba(148, 163, 184, 0.3)" : "var(--ad-text, #e2e8f0)",
                cursor: page >= totalPages ? "default" : "pointer",
              }}
            >
              <ChevronsRight size={13} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
