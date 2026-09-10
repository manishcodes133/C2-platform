console.log("🔥 NEW ALERT LIST LOADED");

import { useContext, useMemo, useState, useEffect } from "react";
import { Alert } from "../types/alert.types";
import { ThemeContext } from "../../../context/ThemeContext";
import { Clock, Check, ChevronDown } from "lucide-react";

// const tabs = ["ALL", "NEW", "ACK", "IN PROGRESS"] as const;
const tabs = ["ALL", "NEW", "ACK", "IN PROGRESS", "RESOLVED"] as const;
type TabType = (typeof tabs)[number];

const severityTabs = [
  "ALL",
  "CRITICAL",
  "HIGH",
  "MEDIUM",
  "LOW",
] as const;

type SeverityTabType = (typeof severityTabs)[number];

type SortType = "priority" | "time" | "severity";

type AlertListProps = {
  alerts: Alert[];
  selectedAlertId?: string;
  onSelectAlert: (alert: Alert) => void;
};

const statusRank: Record<string, number> = {
  new: 4,
  ack: 3,
  "in-progress": 2,
  resolved: 1,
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
  ack: "#f59e0b",
  // "in-progress": "#22c55e",
  "in-progress": "#2294c5",
  // in_progress: "#22c55e",
  in_progress: "#2294c5",
  resolved: "#22c55e",
  closed: "#64748b",
};

const normalize = (value?: string) =>
  value?.toLowerCase().replace("_", "-") || "";

export default function AlertList({
  alerts,
  selectedAlertId,
  onSelectAlert,
}: AlertListProps) {
  const themeCtx = useContext(ThemeContext);
  const isDark = themeCtx?.mode !== "light";
  const ui = getUI(isDark);

  const [activeTab, setActiveTab] = useState<TabType>("ALL");

  const [activeSeverityTab, setActiveSeverityTab] = useState<SeverityTabType>("ALL");

  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortType>("priority");
  const [visibleCount, setVisibleCount] = useState(6);

  const normalizedAlerts = useMemo(
    () =>
      alerts.map((a) => ({
        ...a,
        status: normalize(a.status),
        severity: normalize(a.severity),
      })),
    [alerts]
  );

  type TimeRange = "15s" | "30s" | "60s" | "All";
  const [timeRange, setTimeRange] = useState<TimeRange>("All");
  const [currentTime, setCurrentTime] = useState(Date.now());
  const [isAlertTimeDropdownOpen, setIsAlertTimeDropdownOpen] = useState(false);

  useEffect(() => {
    if (timeRange === "All") return;
    const interval = setInterval(() => {
      setCurrentTime(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, [timeRange]);

  const tabCounts = useMemo(() => {
    return {
      ALL: normalizedAlerts.length,
      NEW: normalizedAlerts.filter((a) => a.status === "new").length,
      ACK: normalizedAlerts.filter(
        (a) => a.status === "acknowledged" || a.status === "ack"
      ).length,
      "IN PROGRESS": normalizedAlerts.filter(
        (a) => a.status === "in-progress"
      ).length,
      RESOLVED: normalizedAlerts.filter((a) => a.status === "resolved").length, // New tab added
    };
  }, [normalizedAlerts]);

  const severityTabCounts = useMemo(() => {
    return {
      ALL: normalizedAlerts.length,
      CRITICAL: normalizedAlerts.filter((a) => a.severity === "critical").length,
      HIGH: normalizedAlerts.filter((a) => a.severity === "high").length,
      MEDIUM: normalizedAlerts.filter((a) => a.severity === "medium").length,
      LOW: normalizedAlerts.filter((a) => a.severity === "low").length,
    };
  }, [normalizedAlerts]);

  const filteredAlerts = useMemo(() => {
    let result = [...normalizedAlerts];

    if (timeRange !== "All") {
      const rangeMs = timeRange === "15s" ? 15000 : timeRange === "30s" ? 30000 : 60000;
      result = result.filter(a => {
        const alertTime = new Date(a.timestamp).getTime();
        return !isNaN(alertTime) && currentTime - alertTime <= rangeMs;
      });
    }

    if (activeTab === "NEW") result = result.filter((a) => a.status === "new");

    if (activeTab === "ACK") {
      result = result.filter(
        (a) => a.status === "acknowledged" || a.status === "ack"
      );
    }

    if (activeTab === "IN PROGRESS") {
      result = result.filter((a) => a.status === "in-progress");
    }

    if (activeTab === "RESOLVED") {
      result = result.filter((a) => a.status === "resolved");
    }

    if (activeSeverityTab === "CRITICAL") {
      result = result.filter((a) => a.severity === "critical");
    }

    if (activeSeverityTab === "HIGH") {
      result = result.filter((a) => a.severity === "high");
    }

    if (activeSeverityTab === "MEDIUM") {
      result = result.filter((a) => a.severity === "medium");
    }

    if (activeSeverityTab === "LOW") {
      result = result.filter((a) => a.severity === "low");
    }

    if (search.trim()) {
      const q = search.toLowerCase();

      result = result.filter(
        (a) =>
          a.title?.toLowerCase().includes(q) ||
          a.id?.toLowerCase().includes(q) ||
          a.sourceDevice?.toLowerCase().includes(q) ||
          a.sector?.toLowerCase().includes(q) ||
          a.severity?.toLowerCase().includes(q) ||
          a.type?.toLowerCase().includes(q)
      );
    }

    result.sort((a, b) => {
      if (sortBy === "priority") {
        return (
          (statusRank[b.status] || 0) - (statusRank[a.status] || 0) ||
          (severityRank[b.severity] || 0) - (severityRank[a.severity] || 0) ||
          new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
        );
      }

      if (sortBy === "severity") {
        // return a.severity.localeCompare(b.severity);
        return (
          (severityRank[b.severity] || 0) - (severityRank[a.severity] || 0) ||
          (statusRank[b.status] || 0) - (statusRank[a.status] || 0) ||
          new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
        );
      }

      return (
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      );
    });

    return result;
    // }, [normalizedAlerts, activeTab, search, sortBy]);
  }, [normalizedAlerts, activeTab, activeSeverityTab, search, sortBy, timeRange, currentTime]);

  const visibleAlerts = filteredAlerts.slice(0, visibleCount);

  useEffect(() => {
    setVisibleCount(6);
  }, [alerts, activeTab, activeSeverityTab, search, sortBy]);

  return (
    <aside style={container(ui)}>
      <div style={cardShell(ui)}>
        <Header 
          title="ALERT FEED" 
          ui={ui} 
          rightElement={
            <div style={{ position: "relative" }}>
              <div
                onClick={() => setIsAlertTimeDropdownOpen(!isAlertTimeDropdownOpen)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "4px 8px",
                  background: ui.isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.03)",
                  border: `1px solid ${ui.borderSoft}`,
                  borderRadius: 6,
                  cursor: "pointer",
                }}
              >
                <Clock size={12} color={ui.accent} />
                <span style={{ fontSize: 11, fontWeight: 600, color: ui.text }}>{timeRange}</span>
                <ChevronDown size={12} color={ui.muted} />
              </div>
              
              {isAlertTimeDropdownOpen && (
                <>
                  <div
                    onClick={() => setIsAlertTimeDropdownOpen(false)}
                    style={{ position: "fixed", inset: 0, zIndex: 99 }}
                  />
                  <div
                    style={{
                      position: "absolute",
                      top: "100%",
                      right: 0,
                      marginTop: 4,
                      width: 90,
                      background: ui.cardBg,
                      border: `1px solid ${ui.border}`,
                      borderRadius: 8,
                      boxShadow: ui.shadow,
                      padding: "4px",
                      zIndex: 100,
                      display: "flex",
                      flexDirection: "column",
                    }}
                  >
                    {["15s", "30s", "60s", "All"].map((option) => (
                      <div
                        key={option}
                        onClick={(e) => {
                          e.stopPropagation();
                          setTimeRange(option as TimeRange);
                          setIsAlertTimeDropdownOpen(false);
                        }}
                        style={{
                          padding: "6px 8px",
                          borderRadius: 4,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          background: timeRange === option 
                            ? (ui.isDark ? "rgba(255,255,255,.05)" : "rgba(14,165,233,.08)") 
                            : "transparent",
                        }}
                      >
                        <span style={{ fontSize: 11, fontWeight: 600, color: ui.text }}>{option}</span>
                        {timeRange === option && <Check size={12} color={ui.accent} />}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          }
        />

        <div style={topActionRow}>
          <div style={searchBox(ui)}>
            <span style={searchIcon(ui)}>⌕</span>

            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisibleCount(6);
              }}
              placeholder="Search alerts..."
              style={searchInput(ui)}
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortType)}
            style={selectBox(ui)}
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
                style={tabStyle(active, ui)}
              >
                {tab} ({tabCounts[tab]})
              </button>
            );
          })}
        </div>

        <div style={tabContainer}>
          {severityTabs.map((tab) => {
            const active =
              activeSeverityTab === tab;

            return (
              <button
                key={tab}
                onClick={() => {
                  setActiveSeverityTab(tab);
                  setVisibleCount(6);
                }}
                style={tabStyle(active, ui)}
              >
                {tab} ({severityTabCounts[tab]})
              </button>
            );
          })}
        </div>

        <div style={sortLabel(ui)}>Sort by: Priority (High → Low)</div>

        <div style={listArea}>
          {visibleAlerts.length === 0 && (
            <div style={emptyState(ui)}>No alerts found</div>
          )}

          {visibleAlerts.map((alert: Alert) => {
            const active = selectedAlertId === alert.id;
            const sColor = severityColor[normalize(alert.severity)] || "#38bdf8";
            const stColor = statusColor[normalize(alert.status)] || "#38bdf8";

            return (
              <div
                key={alert.id}
                onClick={() => onSelectAlert(alert)}
                style={alertCard(active, sColor, ui)}
              >
                <div style={{ ...severityBar, background: sColor }} />

                {/* Card Top Row: Title + Status Badge */}
                <div style={alertTopRow}>
                  <div style={alertTitle(ui)} title={alert.title}>
                    {alert.title}
                  </div>
                  <div style={statusBadge(stColor)}>
                    {normalize(alert.status) === "acknowledged"
                      ? "ACK"
                      : alert.status?.toUpperCase()}
                  </div>
                </div>

                {/* Card Sub Row: Device Info + Timestamp */}
                <div style={alertSubRow}>
                  <div style={deviceLine(ui)} title={`${alert.sourceDevice || "-"} • ${alert.sector || "-"}`}>
                    ⦿ {alert.sourceDevice || "-"} • {alert.sector || "-"}
                  </div>
                  <div style={timeText(ui)}>
                    {alert.timestamp ? new Date(alert.timestamp).toLocaleTimeString("en-IN", {
                      timeZone: "Asia/Kolkata",
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                      hour12: false,
                    }) : "--:--:--"}
                  </div>
                </div>

                {/* Card Bottom Meta Row: Type, Severity, ID */}
                <div style={alertBottom(ui)}>
                  <div style={metaBlock}>
                    <div style={metaLabel(ui)}>TYPE</div>
                    <div style={metaValue(ui)} title={alert.type || "-"}>{alert.type?.toUpperCase() || "-"}</div>
                  </div>

                  <div style={metaBlock}>
                    <div style={metaLabel(ui)}>SEVERITY</div>
                    <div style={{ ...metaValue(ui), color: sColor }}>
                      {alert.severity?.toUpperCase() || "-"}
                    </div>
                  </div>

                  <div style={metaBlock}>
                    <div style={metaLabel(ui)}>ID</div>
                    <div style={metaValue(ui)} title={alert.id}>{alert.id}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div style={loadMoreWrap}>
          {visibleCount < filteredAlerts.length ? (
            <button
              style={loadMoreBtn(ui)}
              onClick={() => setVisibleCount((prev) => prev + 5)}
            >
              LOAD MORE
            </button>
          ) : (
            filteredAlerts.length > 6 && (
              <button style={loadMoreBtn(ui)} onClick={() => setVisibleCount(6)}>
                SHOW LESS
              </button>
            )
          )}
        </div>
      </div>
    </aside>
  );
}

function Header({ title, ui, rightElement }: { title: string; ui: ReturnType<typeof getUI>; rightElement?: React.ReactNode }) {
  return (
    <div style={header(ui)}>
      <span style={headerIcon(ui)}>⌁</span>
      <span>{title}</span>
      <span style={headerSpacer} />
      {rightElement}
      <span style={headerAction(ui)}>⚱</span>
      <span style={headerAction(ui)}>☷</span>
    </div>
  );
}

function getUI(isDark: boolean) {
  return {
    isDark,

    bg: isDark ? "#020617" : "#f8fafc",

    shellBg: isDark
      ? "linear-gradient(180deg, rgba(2,12,27,0.98), rgba(3,18,36,0.96))"
      : "linear-gradient(180deg, #ffffff, #f1f5f9)",

    cardBg: isDark ? "rgba(15,23,42,0.72)" : "#ffffff",

    inputBg: isDark ? "rgba(15,23,42,0.72)" : "#ffffff",

    selectBg: isDark ? "rgba(15,23,42,0.86)" : "#ffffff",

    text: isDark ? "#e5eefc" : "#0f172a",

    muted: isDark ? "#94a3b8" : "#475569",

    soft: isDark ? "#7c8aa3" : "#64748b",

    border: isDark ? "rgba(14,165,233,0.25)" : "rgba(14,165,233,0.28)",

    borderSoft: isDark ? "rgba(148,163,184,0.14)" : "rgba(15,23,42,0.12)",

    accent: isDark ? "#38bdf8" : "#0284c7",

    shadow: isDark
      ? "0 0 24px rgba(14,165,233,0.08)"
      : "0 10px 28px rgba(15,23,42,0.08)",
  };
}

/* ================= STYLES ================= */

const container = (ui: ReturnType<typeof getUI>) => ({
  width: "100%",
  height: "100%",
  minHeight: 0,
  display: "flex",
  flexDirection: "column" as const,
  overflow: "hidden",
  background: ui.bg,
});

const cardShell = (ui: ReturnType<typeof getUI>) => ({
  height: "100%",
  minHeight: 0,
  display: "flex",
  flexDirection: "column" as const,
  overflow: "hidden",
  padding: 14,
  boxSizing: "border-box" as const,
  background: ui.shellBg,
  border: `1px solid ${ui.border}`,
  borderRadius: 12,
  boxShadow: ui.shadow,
});

const header = (ui: ReturnType<typeof getUI>) => ({
  display: "flex",
  alignItems: "center",
  gap: 8,
  color: ui.accent,
  fontSize: 13,
  fontWeight: 800,
  letterSpacing: "0.8px",
  lineHeight: 1.2,
  marginBottom: 12,
});

const headerIcon = (ui: ReturnType<typeof getUI>) => ({
  color: ui.accent,
  fontSize: 14,
});

const headerSpacer = { flex: 1 };

const headerAction = (ui: ReturnType<typeof getUI>) => ({
  color: ui.muted,
  fontSize: 13,
});

const topActionRow = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) 105px",
  gap: 8,
  marginBottom: 10,
  alignItems: "center",
};

const searchBox = (ui: ReturnType<typeof getUI>) => ({
  height: 38,
  display: "flex",
  alignItems: "center",
  gap: 8,
  padding: "0 10px",
  borderRadius: 8,
  border: `1px solid ${ui.border}`,
  background: ui.inputBg,
  boxSizing: "border-box" as const,
  width: "100%",
});

const searchIcon = (ui: ReturnType<typeof getUI>) => ({
  color: ui.accent,
  fontSize: 14,
  flexShrink: 0,
});

const searchInput = (ui: ReturnType<typeof getUI>) => ({
  width: "100%",
  minWidth: 0,
  background: "transparent",
  border: "none",
  outline: "none",
  color: ui.text,
  fontSize: 12,
  fontWeight: 500,
});

const selectBox = (ui: ReturnType<typeof getUI>) => ({
  height: 38,
  width: "100%",
  borderRadius: 8,
  border: `1px solid ${ui.border}`,
  background: ui.selectBg,
  color: ui.text,
  fontSize: 11.5,
  fontWeight: 600,
  outline: "none",
  padding: "0 8px",
  boxSizing: "border-box" as const,
  cursor: "pointer",
});

const tabContainer = {
  display: "flex",
  flexWrap: "nowrap" as const,
  gap: 5,
  marginBottom: 8,
  overflowX: "auto" as const,
  paddingBottom: 2,
  scrollbarWidth: "none" as const,
  msOverflowStyle: "none" as const,
  WebkitMaskImage:
    "linear-gradient(to right, black calc(100% - 20px), transparent 100%)",
  maskImage:
    "linear-gradient(to right, black calc(100% - 20px), transparent 100%)",
};

const tabStyle = (active: boolean, ui: ReturnType<typeof getUI>) => ({
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  flex: "0 0 auto",
  height: 26,
  padding: "0 9px",
  borderRadius: 6,
  border: active
    ? `1px solid ${ui.accent}`
    : `1px solid ${ui.borderSoft}`,
  background: active
    ? ui.isDark
      ? "rgba(56,189,248,0.18)"
      : "rgba(56,189,248,0.10)"
    : ui.isDark
      ? "rgba(15,23,42,0.55)"
      : "#fff",
  color: active ? ui.accent : ui.muted,
  fontSize: 10.5,
  fontWeight: 600,
  lineHeight: 1,
  cursor: "pointer",
  transition: "all .15s ease",
  whiteSpace: "nowrap" as const,
});

const sortLabel = (ui: ReturnType<typeof getUI>) => ({
  color: ui.muted,
  fontSize: 10.5,
  fontWeight: 600,
  marginBottom: 10,
  paddingLeft: 2,
});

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

const alertCard = (
  active: boolean,
  color: string,
  ui: ReturnType<typeof getUI>
) => ({
  position: "relative" as const,
  padding: "12px 14px 10px 14px",
  borderRadius: 10,
  cursor: "pointer",
  transition: "all 0.18s ease",
  display: "flex",
  flexDirection: "column" as const,
  gap: 8,
  background: active
    ? ui.isDark
      ? `linear-gradient(135deg, ${color}18, rgba(15,23,42,0.92))`
      : `linear-gradient(135deg, ${color}10, #ffffff)`
    : ui.cardBg,
  border: active ? `1px solid ${color}66` : `1px solid ${ui.borderSoft}`,
  boxShadow: active
    ? ui.isDark
      ? `0 0 20px ${color}16`
      : `0 8px 20px ${color}16`
    : ui.isDark
      ? "0 0 0 rgba(0,0,0,0)"
      : "0 2px 8px rgba(15,23,42,0.04)",
});

const severityBar = {
  position: "absolute" as const,
  left: 0,
  top: 8,
  bottom: 8,
  width: 3.5,
  borderRadius: "0 4px 4px 0",
};

const alertTopRow = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 8,
  width: "100%",
};

const alertSubRow = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 8,
  width: "100%",
};

const alertTitle = (ui: ReturnType<typeof getUI>) => ({
  color: ui.text,
  fontSize: 13.5,
  fontWeight: 800,
  lineHeight: 1.3,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap" as const,
  flex: 1,
  minWidth: 0,
});

const deviceLine = (ui: ReturnType<typeof getUI>) => ({
  color: ui.muted,
  fontSize: 11,
  fontWeight: 500,
  lineHeight: 1.3,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap" as const,
  flex: 1,
  minWidth: 0,
});

const timeText = (ui: ReturnType<typeof getUI>) => ({
  color: ui.soft,
  fontSize: 10.5,
  fontWeight: 600,
  lineHeight: 1.2,
  whiteSpace: "nowrap" as const,
  flexShrink: 0,
});

const alertBottom = (ui: ReturnType<typeof getUI>) => ({
  display: "grid",
  gridTemplateColumns: "1fr 1fr 1fr",
  gap: 8,
  borderTop: `1px solid ${ui.borderSoft}`,
  paddingTop: 8,
  marginTop: 2,
  alignItems: "start",
});

const metaBlock = {
  minWidth: 0,
};

const metaLabel = (ui: ReturnType<typeof getUI>) => ({
  color: ui.soft,
  fontSize: 9.5,
  fontWeight: 800,
  letterSpacing: "0.4px",
  marginBottom: 2,
  lineHeight: 1.1,
});

const metaValue = (ui: ReturnType<typeof getUI>) => ({
  color: ui.text,
  fontSize: 11,
  fontWeight: 700,
  lineHeight: 1.2,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap" as const,
});

const statusBadge = (color: string) => ({
  color,
  border: `1px solid ${color}66`,
  background: `${color}14`,
  borderRadius: 999,
  padding: "3px 8px",
  fontSize: 9.5,
  fontWeight: 800,
  letterSpacing: "0.3px",
  textAlign: "center" as const,
  flexShrink: 0,
  lineHeight: 1,
  whiteSpace: "nowrap" as const,
});

const loadMoreWrap = {
  display: "flex",
  justifyContent: "center",
  paddingTop: 12,
};

const loadMoreBtn = (ui: ReturnType<typeof getUI>) => ({
  width: 180,
  height: 36,
  borderRadius: 8,
  border: `1px solid ${ui.border}`,
  background: ui.isDark ? "rgba(15,23,42,0.82)" : "#ffffff",
  color: ui.text,
  fontSize: 11,
  fontWeight: 800,
  letterSpacing: "0.4px",
  cursor: "pointer",
  transition: "all 0.2s ease",
});

const emptyState = (ui: ReturnType<typeof getUI>) => ({
  color: ui.muted,
  fontSize: 13,
  fontWeight: 600,
  textAlign: "center" as const,
  padding: "40px 0",
});