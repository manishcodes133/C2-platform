/**
 * History tab — chronological timeline, summary charts, CSV export.
 * Data source: /api/pids/events (communication + alarm-lifecycle log).
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Search } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import { pidsEvents } from "../api";
import type { PIDSEventItem } from "../api";
import Panel from "../components/Panel";

const PAGE_SIZE = 100;
const EVENT_TYPES = [
  "ALL",
  "NM_CONNECTED",
  "NM_DISCONNECTED",
  "NM_VERSION",
  "DEVICE_CONNECTED",
  "DEVICE_DISCONNECTED",
];

const ACCENT: Record<string, string> = {
  NM_CONNECTED: "#4dd884",
  NM_DISCONNECTED: "#ff5a5a",
  DEVICE_CONNECTED: "#4dd884",
  DEVICE_DISCONNECTED: "#ffb03a",
  NM_VERSION: "#8fc7ff",
};

function fmt(ts: string): string {
  return new Date(ts).toLocaleString();
}

export default function HistoryTab() {
  const { theme } = useTheme();
  const [rows, setRows] = useState<PIDSEventItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [type, setType] = useState<string>("ALL");
  const [search, setSearch] = useState("");

  const load = useCallback(
    async (nextOffset: number) => {
      setLoading(true);
      try {
        const { data } = await pidsEvents({
          limit: PAGE_SIZE,
          offset: nextOffset,
          event_type: type === "ALL" ? undefined : type,
        });
        setRows(data.items);
        setTotal(data.meta.total);
        setOffset(data.meta.offset);
      } finally {
        setLoading(false);
      }
    },
    [type],
  );

  useEffect(() => {
    load(0);
  }, [load]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        (r.message ?? "").toLowerCase().includes(q) ||
        (r.device_name ?? "").toLowerCase().includes(q) ||
        r.event_type.toLowerCase().includes(q),
    );
  }, [rows, search]);

  const byHour = useMemo(() => {
    // 24 buckets, last 24h. Rows outside the window are ignored — the chart
    // is meant as a quick shape, not a full report.
    const now = new Date();
    const buckets: number[] = new Array(24).fill(0);
    const oldest = now.getTime() - 24 * 3600 * 1000;
    for (const r of rows) {
      const t = new Date(r.at).getTime();
      if (t < oldest) continue;
      const hoursAgo = Math.floor((now.getTime() - t) / (3600 * 1000));
      const idx = 23 - Math.min(23, Math.max(0, hoursAgo));
      buckets[idx] += 1;
    }
    return buckets;
  }, [rows]);

  const maxBucket = Math.max(1, ...byHour);

  const exportCsv = () => {
    const header = ["Timestamp", "Event", "Device", "Message"];
    const body = rows.map((r) => [
      r.at,
      r.event_type,
      r.device_name ?? "",
      r.message ?? "",
    ]);
    const csv = [header, ...body]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pids-events-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "1fr",
        gridTemplateRows: "auto 1fr",
        gap: 12,
        height: "100%",
        minHeight: 0,
      }}
    >
      <Panel title="Events per hour (last 24h)">
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(24, 1fr)",
            gap: 4,
            alignItems: "end",
            height: 80,
          }}
        >
          {byHour.map((count, i) => (
            <div
              key={i}
              title={`${count} events`}
              style={{
                background:
                  count === 0
                    ? theme.colors.surfaceAlt ?? theme.colors.surface
                    : "#11c1ca",
                borderRadius: 2,
                height: `${(count / maxBucket) * 100}%`,
                minHeight: 3,
                opacity: count === 0 ? 0.35 : 1,
              }}
            />
          ))}
        </div>
      </Panel>

      <Panel
        title={`Events · ${total}`}
        action={
          <div style={{ display: "flex", gap: 6 }}>
            <button onClick={() => load(offset)} style={btn(theme)}>
              <RefreshCw size={12} /> Refresh
            </button>
            <button onClick={exportCsv} style={btn(theme)}>
              Export CSV
            </button>
          </div>
        }
        padding={0}
        bodyStyle={{ padding: 0, display: "flex", flexDirection: "column" }}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
            alignItems: "center",
            padding: "10px 12px",
            borderBottom: `1px solid ${theme.colors.border}`,
          }}
        >
          <div style={{ position: "relative", flex: "0 0 260px" }}>
            <Search
              size={14}
              style={{
                position: "absolute",
                left: 10,
                top: "50%",
                transform: "translateY(-50%)",
                opacity: 0.5,
              }}
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search event / device / message"
              style={{
                width: "100%",
                padding: "6px 10px 6px 30px",
                background: theme.colors.background,
                border: `1px solid ${theme.colors.border}`,
                borderRadius: 6,
                color: "inherit",
                fontSize: 12,
              }}
            />
          </div>

          {EVENT_TYPES.map((et) => {
            const active = type === et;
            return (
              <button
                key={et}
                onClick={() => setType(et)}
                style={{
                  padding: "4px 10px",
                  fontSize: 11,
                  letterSpacing: 0.5,
                  borderRadius: 999,
                  cursor: "pointer",
                  background: active
                    ? "rgba(17,193,202,0.12)"
                    : "transparent",
                  border: `1px solid ${
                    active ? "rgba(17,193,202,0.45)" : theme.colors.border
                  }`,
                  color: active ? "#11c1ca" : "inherit",
                }}
              >
                {et.replace(/_/g, " ")}
              </button>
            );
          })}
        </div>

        <div style={{ flex: 1, overflow: "auto" }}>
          <table
            style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}
          >
            <thead>
              <tr>
                {["Timestamp", "Event", "Device", "Message"].map((h) => (
                  <th
                    key={h}
                    style={{
                      textAlign: "left",
                      padding: "8px 12px",
                      borderBottom: `1px solid ${theme.colors.border}`,
                      fontSize: 10,
                      letterSpacing: 1,
                      color: theme.colors.textSecondary ?? "#8fa0b8",
                      textTransform: "uppercase",
                      fontWeight: 600,
                      background: theme.colors.surfaceAlt ?? theme.colors.surface,
                      position: "sticky",
                      top: 0,
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan={4} style={{ padding: 12, opacity: 0.6 }}>
                    Loading …
                  </td>
                </tr>
              )}
              {!loading && visible.length === 0 && (
                <tr>
                  <td
                    colSpan={4}
                    style={{
                      padding: 24,
                      textAlign: "center",
                      color: theme.colors.textSecondary ?? "#8fa0b8",
                    }}
                  >
                    No events yet.
                  </td>
                </tr>
              )}
              {visible.map((r) => (
                <tr
                  key={r.id}
                  style={{ borderBottom: `1px solid ${theme.colors.border}` }}
                >
                  <td
                    style={{
                      padding: "6px 12px",
                      fontFamily: "'IBM Plex Mono', monospace",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {fmt(r.at)}
                  </td>
                  <td style={{ padding: "6px 12px" }}>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <span
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: 999,
                          background: ACCENT[r.event_type] ?? "#8fc7ff",
                        }}
                      />
                      <span style={{ fontWeight: 500 }}>{r.event_type}</span>
                    </span>
                  </td>
                  <td style={{ padding: "6px 12px" }}>{r.device_name ?? "—"}</td>
                  <td
                    style={{
                      padding: "6px 12px",
                      color: theme.colors.textSecondary ?? "#8fa0b8",
                    }}
                  >
                    {r.message ?? ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            padding: "8px 12px",
            borderTop: `1px solid ${theme.colors.border}`,
            fontSize: 11,
            color: theme.colors.textSecondary ?? "#8fa0b8",
          }}
        >
          <div>
            Showing {visible.length} of {total}
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              disabled={offset === 0}
              onClick={() => load(Math.max(0, offset - PAGE_SIZE))}
              style={btn(theme, offset === 0)}
            >
              Previous
            </button>
            <button
              disabled={offset + PAGE_SIZE >= total}
              onClick={() => load(offset + PAGE_SIZE)}
              style={btn(theme, offset + PAGE_SIZE >= total)}
            >
              Next
            </button>
          </div>
        </div>
      </Panel>
    </div>
  );
}

function btn(theme: any, disabled = false): React.CSSProperties {
  return {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "6px 12px",
    fontSize: 11,
    letterSpacing: 0.5,
    background: theme.colors.surface,
    border: `1px solid ${theme.colors.border}`,
    borderRadius: 6,
    color: "inherit",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.5 : 1,
  };
}
