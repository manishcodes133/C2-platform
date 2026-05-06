console.log("🔥 NEW ALERT LIST LOADED");
import { useContext, useMemo, useState } from "react";
import { Alert } from "../types/alert.types";
import { ThemeContext } from "../../../context/ThemeContext";

const tabs = ["ALL", "NEW", "ACK", "IN PROGRESS"] as const;
type TabType = (typeof tabs)[number];
type SortType = "priority" | "time" | "severity";

type AlertListProps = {
  alerts: Alert[];
  selectedAlertId?: string;
  onSelectAlert: (alert: Alert) => void;
};

const severityRank: Record<string, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const severityColor: Record<string, string> = {
  critical: "#ef4444",
  high: "#f59e0b",
  medium: "#eab308",
  low: "#22c55e",
};

const statusColor: Record<string, string> = {
  new: "#ef4444",
  acknowledged: "#f59e0b",
  "in-progress": "#22c55e",
  resolved: "#22c55e",
  closed: "#64748b",
};

export default function AlertList({
  alerts,
  selectedAlertId,
  onSelectAlert,
}: AlertListProps) {
  const theme = useContext(ThemeContext);
  const isDark = theme?.mode !== "light";

  const [activeTab, setActiveTab] = useState<TabType>("ALL");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortType>("priority");
  const [visibleCount, setVisibleCount] = useState(6);

  const tabCounts = useMemo(() => {
    return {
      ALL: alerts.length,
      NEW: alerts.filter((a) => a.status === "new").length,
      ACK: alerts.filter((a) => a.status === "acknowledged").length,
      "IN PROGRESS": alerts.filter((a) => a.status === "in-progress").length,
    };
  }, [alerts]);

  const filteredAlerts = useMemo(() => {
    let result = [...alerts];

    if (activeTab === "NEW") result = result.filter((a) => a.status === "new");
    if (activeTab === "ACK")
      result = result.filter((a) => a.status === "acknowledged");
    if (activeTab === "IN PROGRESS")
      result = result.filter((a) => a.status === "in-progress");

    if (search.trim()) {
      const q = search.toLowerCase();

      result = result.filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.id.toLowerCase().includes(q) ||
          a.sourceDevice.toLowerCase().includes(q) ||
          a.sector.toLowerCase().includes(q) ||
          a.severity.toLowerCase().includes(q) ||
          a.type.toLowerCase().includes(q)
      );
    }

    result.sort((a, b) => {
      if (sortBy === "priority") {
        return (severityRank[b.severity] || 0) - (severityRank[a.severity] || 0);
      }

      if (sortBy === "severity") {
        return a.severity.localeCompare(b.severity);
      }

      return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
    });

    return result;
  }, [alerts, activeTab, search, sortBy]);

  const visibleAlerts = filteredAlerts.slice(0, visibleCount);

  return (
    <aside style={container(isDark)}>
      <div style={cardShell}>
        <Header title="ALERT FEED" />

        <div style={topActionRow}>
          <div style={searchBox}>
            <span style={searchIcon}>⌕</span>
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisibleCount(6);
              }}
              placeholder="Search alerts..."
              style={searchInput}
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortType)}
            style={selectBox}
          >
            <option value="priority">Priority</option>
            <option value="time">Time</option>
            <option value="severity">Severity</option>
          </select>
        </div>

        <div style={tabContainer}>
          {tabs.map((tab) => {
            const active = activeTab === tab;

            return (
              <button
                key={tab}
                onClick={() => {
                  setActiveTab(tab);
                  setVisibleCount(6);
                }}
                style={tabStyle(active)}
              >
                {tab} ({tabCounts[tab]})
              </button>
            );
          })}
        </div>

        <div style={sortLabel}>Sort by: Priority (High → Low)</div>

        <div style={listArea}>
          {visibleAlerts.length === 0 && (
            <div style={emptyState}>No alerts found</div>
          )}

          {visibleAlerts.map((alert: Alert) => {
            const active = selectedAlertId === alert.id;
            const sColor = severityColor[alert.severity] || "#38bdf8";
            const stColor = statusColor[alert.status] || "#38bdf8";

            return (
              <div
                key={alert.id}
                onClick={() => onSelectAlert(alert)}
                style={alertCard(active, sColor)}
              >
                <div style={{ ...severityBar, background: sColor }} />

                <div style={alertTop}>
                  <div style={leftContent}>
                    <div style={alertTitle}>{alert.title}</div>
                    <div style={deviceLine}>
                      ⦿ {alert.sourceDevice} • {alert.sector}
                    </div>
                  </div>

                  <div style={timeText}>
                    {new Date(alert.timestamp).toLocaleTimeString("en-IN", {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                      hour12: false,
                    })}
                  </div>
                </div>

                <div style={alertBottom}>
                  <div>
                    <div style={metaLabel}>TYPE</div>
                    <div style={metaValue}>{alert.type.toUpperCase()}</div>
                  </div>

                  <div>
                    <div style={metaLabel}>SEVERITY</div>
                    <div style={{ ...metaValue, color: sColor }}>
                      {alert.severity.toUpperCase()}
                    </div>
                  </div>

                  <div>
                    <div style={metaLabel}>ID</div>
                    <div style={metaValue}>{alert.id}</div>
                  </div>
                </div>

                <div style={badgeRow}>
                  <div style={statusBadge(stColor)}>
                    {alert.status === "acknowledged"
                      ? "ACK"
                      : alert.status.toUpperCase()}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div style={loadMoreWrap}>
          {visibleCount < filteredAlerts.length ? (
            <button
              style={loadMoreBtn}
              onClick={() => setVisibleCount((prev) => prev + 5)}
            >
              LOAD MORE⌄
            </button>
          ) : (
            filteredAlerts.length > 6 && (
              <button style={loadMoreBtn} onClick={() => setVisibleCount(6)}>
                SHOW LESS⌃
              </button>
            )
          )}
        </div>
      </div>

      <style>{`
        div::-webkit-scrollbar {
          width: 4px;
        }

        div::-webkit-scrollbar-thumb {
          background: rgba(56,189,248,0.35);
          border-radius: 20px;
        }

        input::placeholder {
          color: #64748b;
        }
      `}</style>
    </aside>
  );
}

function Header({ title }: { title: string }) {
  return (
    <div style={header}>
      <span style={headerIcon}>⌁</span>
      <span>{title}</span>
      <span style={headerSpacer} />
      <span style={headerAction}>⚱</span>
      <span style={headerAction}>☷</span>
    </div>
  );
}

const container = (dark: boolean) => ({
  width: "100%",
  minWidth: 320,
  maxWidth: 360,
  height: "100%",
  minHeight: 0,
  display: "flex",
  flexDirection: "column" as const,
  overflow: "hidden",
  background: dark ? "#020617" : "#f8fafc",
});

const cardShell = {
  height: "100%",
  minHeight: 0,
  display: "flex",
  flexDirection: "column" as const,
  overflow: "hidden",
  padding: 14,
  boxSizing: "border-box" as const,
  background:
    "linear-gradient(180deg, rgba(2,12,27,0.98), rgba(3,18,36,0.96))",
  border: "1px solid rgba(14,165,233,0.25)",
  borderRadius: 10,
  boxShadow: "0 0 24px rgba(14,165,233,0.08)",
};

const header = {
  display: "flex",
  alignItems: "center",
  gap: 9,
  color: "#00c8ff",
  fontSize: 13,
  fontWeight: 900,
  letterSpacing: "1px",
  marginBottom: 14,
};

const headerIcon = { color: "#38bdf8", fontSize: 14 };
const headerSpacer = { flex: 1 };
const headerAction = { color: "#94a3b8", fontSize: 14 };

const topActionRow = {
  display: "grid",
  gridTemplateColumns: "1fr 92px",
  gap: 8,
  marginBottom: 12,
};

const searchBox = {
  height: 34,
  display: "flex",
  alignItems: "center",
  gap: 6,
  padding: "0 10px",
  borderRadius: 7,
  border: "1px solid rgba(14,165,233,0.22)",
  background: "rgba(15,23,42,0.65)",
};

const searchIcon = { color: "#38bdf8", fontSize: 13 };

const searchInput = {
  width: "100%",
  background: "transparent",
  border: "none",
  outline: "none",
  color: "#e5eefc",
  fontSize: 12,
};

const selectBox = {
  height: 34,
  borderRadius: 7,
  border: "1px solid rgba(14,165,233,0.22)",
  background: "rgba(15,23,42,0.85)",
  color: "#cbd5e1",
  fontSize: 11,
  outline: "none",
  padding: "0 6px",
};

const tabContainer = {
  display: "grid",
  gridTemplateColumns: "repeat(4, 1fr)",
  gap: 6,
  marginBottom: 10,
};

const tabStyle = (active: boolean) => ({
  height: 35,
  borderRadius: 6,
  fontSize: 11,
  fontWeight: 800,
  border: active
    ? "1px solid rgba(56,189,248,0.55)"
    : "1px solid rgba(56,189,248,0.16)",
  background: active
    ? "rgba(14,165,233,0.22)"
    : "rgba(15,23,42,0.55)",
  color: active ? "#dff7ff" : "#7c8aa3",
  cursor: "pointer",
});

const sortLabel = {
  color: "#94a3b8",
  fontSize: 11,
  marginBottom: 10,
};

const listArea = {
  flex: 1,
  minHeight: 0,
  overflowY: "auto" as const,
  overflowX: "hidden" as const,
  display: "flex",
  flexDirection: "column" as const,
  gap: 10,
  paddingRight: 4,
};

const alertCard = (active: boolean, color: string) => ({
  position: "relative" as const,
  padding: "12px 14px 12px 16px",
  borderRadius: 8,
  cursor: "pointer",
  background: active
    ? `linear-gradient(90deg, ${color}24, rgba(15,23,42,0.82))`
    : "rgba(15,23,42,0.72)",
  border: active
    ? `1px solid ${color}88`
    : "1px solid rgba(148,163,184,0.14)",
  boxShadow: active ? `0 0 22px ${color}20` : "none",
});

const severityBar = {
  position: "absolute" as const,
  left: 0,
  top: 12,
  bottom: 12,
  width: 4,
  borderRadius: 10,
};

const alertTop = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) auto",
  gap: 8,
  marginBottom: 12,
  alignItems: "start",
  paddingRight: 82,
};

const leftContent = {
  minWidth: 0,
  display: "flex",
  flexDirection: "column" as const,
};

const alertTitle = {
  color: "#e5eefc",
  fontSize: 13,
  fontWeight: 900,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap" as const,
};

const deviceLine = {
  color: "#94a3b8",
  fontSize: 11,
  marginTop: 4,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap" as const,
};

const timeText = {
  color: "#cbd5e1",
  fontSize: 11,
  whiteSpace: "nowrap" as const,
  flexShrink: 0,
};

const alertBottom = {
  display: "grid",
  gridTemplateColumns: "1fr 1fr 1fr",
  gap: 10,
  borderTop: "1px solid rgba(148,163,184,0.12)",
  paddingTop: 10,
};

const metaLabel = {
  color: "#7c8aa3",
  fontSize: 10,
  fontWeight: 700,
};

const metaValue = {
  color: "#e5eefc",
  fontSize: 11,
  fontWeight: 900,
  marginTop: 4,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap" as const,
};

const badgeRow = {
  position: "absolute" as const,
  top: 12,
  right: 12,
  display: "flex",
  gap: 6,
  alignItems: "center",
};

const statusBadge = (color: string) => ({
  color,
  border: `1px solid ${color}99`,
  background: `${color}18`,
  borderRadius: 5,
  padding: "3px 8px",
  fontSize: 10,
  fontWeight: 900,
});

const loadMoreWrap = {
  display: "flex",
  justifyContent: "center",
  paddingTop: 12,
};

const loadMoreBtn = {
  width: 190,
  height: 36,
  borderRadius: 7,
  border: "1px solid rgba(56,189,248,0.25)",
  background: "rgba(15,23,42,0.85)",
  color: "#cbd5e1",
  fontSize: 11,
  fontWeight: 900,
  cursor: "pointer",
};

const emptyState = {
  color: "#94a3b8",
  fontSize: 12,
  textAlign: "center" as const,
  padding: "30px 0",
};