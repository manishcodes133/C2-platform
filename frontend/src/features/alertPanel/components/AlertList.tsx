console.log("🔥 NEW ALERT LIST LOADED");

import { useContext, useMemo, useState, useEffect, useCallback } from "react";
import { Alert } from "../types/alert.types";
import { ThemeContext } from "../../../context/ThemeContext";
import { Clock, Check, ChevronDown } from "lucide-react";
import { getAlerts } from "../services/alertService";
import { useAlertStore } from "../store/alertStore";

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
  alerts?: Alert[];
  selectedAlertId?: string;
  onSelectAlert: (alert: Alert) => void;
};

const PAGE_SIZE = 50;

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
  "in-progress": "#2294c5",
  in_progress: "#2294c5",
  resolved: "#22c55e",
  closed: "#64748b",
};

const normalize = (value?: string) =>
  value?.toLowerCase().replace("_", "-") || "";

export default function AlertList({
  alerts: _propAlerts,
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

  // Server-side paginated alerts state
  const [loadedAlerts, setLoadedAlerts] = useState<Alert[]>([]);
  const [totalAlerts, setTotalAlerts] = useState<number>(0);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);

  const [tabCounts, setTabCounts] = useState<Record<string, number>>({
    ALL: 0,
    NEW: 0,
    ACK: 0,
    "IN PROGRESS": 0,
    RESOLVED: 0,
  });

  const [severityTabCounts, setSeverityTabCounts] = useState<Record<string, number>>({
    ALL: 0,
    CRITICAL: 0,
    HIGH: 0,
    MEDIUM: 0,
    LOW: 0,
  });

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

  // Initial & Filter/Search/Sort change effect: resets to page 1 (first 50 alerts)
  useEffect(() => {
    let isCancelled = false;

    getAlerts({
      status: activeTab,
      severity: activeSeverityTab,
      search: search.trim() || undefined,
      sortBy,
      limit: PAGE_SIZE,
      offset: 0,
    })
      .then((res) => {
        if (isCancelled) return;
        setLoadedAlerts(res.items);
        setTotalAlerts(res.total);
        setHasMore(res.has_more);
        if (res.tab_counts) setTabCounts(res.tab_counts);
        if (res.severity_counts) setSeverityTabCounts(res.severity_counts);
      })
      .catch((err) => {
        console.error("Failed to fetch initial alerts batch:", err);
      });

    return () => {
      isCancelled = true;
    };
  }, [activeTab, activeSeverityTab, search, sortBy]);

  // LOAD MORE: request next 50 and append
  const handleLoadMore = useCallback(async () => {
    if (isLoadingMore || !hasMore || loadedAlerts.length >= totalAlerts) return;
    setIsLoadingMore(true);

    try {
      const res = await getAlerts({
        status: activeTab,
        severity: activeSeverityTab,
        search: search.trim() || undefined,
        sortBy,
        limit: PAGE_SIZE,
        offset: loadedAlerts.length,
      });

      setLoadedAlerts((prev) => {
        const existingIds = new Set(prev.map((a) => a.id));
        const incoming = res.items.filter((a) => !existingIds.has(a.id));
        return [...prev, ...incoming];
      });
      setTotalAlerts(res.total);
      setHasMore(res.has_more);
      if (res.tab_counts) setTabCounts(res.tab_counts);
      if (res.severity_counts) setSeverityTabCounts(res.severity_counts);
    } catch (err) {
      console.error("Failed to load more alerts:", err);
    } finally {
      setIsLoadingMore(false);
    }
  }, [isLoadingMore, hasMore, loadedAlerts.length, totalAlerts, activeTab, activeSeverityTab, search, sortBy]);

  // Real-time live alerts synchronization from WebSocket
  const liveAlertEvent = useAlertStore((s) => s.liveAlertEvent);

  useEffect(() => {
    if (!liveAlertEvent) return;
    const liveAlert = liveAlertEvent.alert;
    setLoadedAlerts((prev) => {
      const existingIndex = prev.findIndex((a) => a.id === liveAlert.id);
      if (existingIndex >= 0) {
        const updated = [...prev];
        updated[existingIndex] = { ...updated[existingIndex], ...liveAlert };
        return updated;
      }

      const matchStatus =
        activeTab === "ALL" ||
        normalize(liveAlert.status) === normalize(activeTab) ||
        (activeTab === "ACK" && (normalize(liveAlert.status) === "acknowledged" || normalize(liveAlert.status) === "ack"));
      const matchSeverity =
        activeSeverityTab === "ALL" ||
        normalize(liveAlert.severity) === normalize(activeSeverityTab);
      const matchSearch =
        !search.trim() ||
        liveAlert.title?.toLowerCase().includes(search.toLowerCase()) ||
        liveAlert.id?.toLowerCase().includes(search.toLowerCase()) ||
        liveAlert.sourceDevice?.toLowerCase().includes(search.toLowerCase());

      if (matchStatus && matchSeverity && matchSearch) {
        setTotalAlerts((t) => t + 1);
        return [liveAlert, ...prev];
      }
      return prev;
    });
  }, [liveAlertEvent, activeTab, activeSeverityTab, search]);

  const displayAlerts = useMemo(() => {
    if (timeRange === "All") return loadedAlerts;
    const rangeMs = timeRange === "15s" ? 15000 : timeRange === "30s" ? 30000 : 60000;
    return loadedAlerts.filter((a) => {
      const alertTime = new Date(a.timestamp).getTime();
      return !isNaN(alertTime) && currentTime - alertTime <= rangeMs;
    });
  }, [loadedAlerts, timeRange, currentTime]);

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
                }}
                style={tabStyle(active, ui)}
              >
                {tab} ({tabCounts[tab] ?? 0})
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
                }}
                style={tabStyle(active, ui)}
              >
                {tab} ({severityTabCounts[tab] ?? 0})
              </button>
            );
          })}
        </div>

        {/* Sort and Count Indicator */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "4px 8px" }}>
          <div style={sortLabel(ui)}>
            Sort by: {sortBy === "priority" ? "Priority (High → Low)" : sortBy === "severity" ? "Severity (High → Low)" : "Time (Newest First)"}
          </div>
          <div style={{ fontSize: 11, fontWeight: 700, color: ui.accent, letterSpacing: 0.5 }}>
            Showing {displayAlerts.length} of {totalAlerts}
          </div>
        </div>

        <div style={listArea}>
          {displayAlerts.length === 0 && (
            <div style={emptyState(ui)}>No alerts found</div>
          )}

          {displayAlerts.map((alert: Alert) => {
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
                    {(() => {
                      // Camera alerts carry the real event time in other.alert_time; the row's own
                      // timestamp is when C2 stored it (e.g. a backlog pulled from Milestone at once).
                      const raw = alert.other?.alert_time || alert.timestamp;
                      const d = raw ? new Date(raw) : null;
                      if (!d || isNaN(d.getTime())) return "--:--:--";
                      const ist = { timeZone: "Asia/Kolkata" } as const;
                      const time = d.toLocaleTimeString("en-IN", {
                        ...ist,
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                        hour12: false,
                      });
                      const sameDay =
                        d.toLocaleDateString("en-IN", ist) === new Date().toLocaleDateString("en-IN", ist);
                      return sameDay
                        ? time
                        : `${d.toLocaleDateString("en-IN", { ...ist, day: "numeric", month: "short" })} · ${time}`;
                    })()}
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
          {hasMore && displayAlerts.length < totalAlerts ? (
            <button
              style={{
                ...loadMoreBtn(ui),
                opacity: isLoadingMore ? 0.7 : 1,
                cursor: isLoadingMore ? "not-allowed" : "pointer",
              }}
              disabled={isLoadingMore}
              onClick={handleLoadMore}
            >
              {isLoadingMore ? "LOADING..." : "LOAD MORE"}
            </button>
          ) : (
            totalAlerts > 0 && (
              <div style={{ fontSize: 11, color: ui.muted, textAlign: "center", padding: "6px 0", letterSpacing: 0.4 }}>
                Showing {displayAlerts.length} of {totalAlerts}
              </div>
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