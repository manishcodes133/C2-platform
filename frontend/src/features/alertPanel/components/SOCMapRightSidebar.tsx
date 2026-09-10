import React, { useMemo, useState } from "react";
import { Search, Filter, CheckCircle2, MapPin, LocateFixed, Wifi, AlertTriangle, ChevronUp, ChevronDown, Clock, Check } from "lucide-react";



export interface AlertRecord {
  id: string;
  type?: string;
  severity?: string;
  status?: string;
  location?: { lat: number | null; lon: number | null };
  description?: string;
  created_at?: string;
  timestamp?: string;
  cameraId?: string;
  providerCameraId?: string;
  resolvedLat?: number;
  resolvedLon?: number;
}

interface SOCMapRightSidebarProps {
  alerts: AlertRecord[];
  filteredAlerts: AlertRecord[];
  isDark: boolean;

  searchText: string;
  setSearchText: React.Dispatch<React.SetStateAction<string>>;

  selectedTypes: string[] | null;
  setSelectedTypes: React.Dispatch<React.SetStateAction<string[] | null>>;

  trackOnlyActive: boolean;
  setTrackOnlyActive: React.Dispatch<React.SetStateAction<boolean>>;
  trackAcknowledged: boolean;
  setTrackAcknowledged: React.Dispatch<React.SetStateAction<boolean>>;
  trackResolved: boolean;
  setTrackResolved: React.Dispatch<React.SetStateAction<boolean>>;
  trackCritical: boolean;
  setTrackCritical: React.Dispatch<React.SetStateAction<boolean>>;

  radius: number;
  setRadius: React.Dispatch<React.SetStateAction<number>>;

  latitude: string;
  setLatitude: React.Dispatch<React.SetStateAction<string>>;
  longitude: string;
  setLongitude: React.Dispatch<React.SetStateAction<string>>;

  onlyLocatedAlerts: boolean;
  setOnlyLocatedAlerts: React.Dispatch<React.SetStateAction<boolean>>;

  selectedAlertId: string | null;
  handleAlertSelect: (alert: AlertRecord, source: "list" | "map") => void;
  getSeverityColor: (severity?: string) => string;

  timeRange: "15s" | "30s" | "60s" | "All";
  setTimeRange: React.Dispatch<React.SetStateAction<"15s" | "30s" | "60s" | "All">>;
}

const TABS = ["SEARCH", "TYPES", "STATUS", "LOC"] as const;
type TabId = typeof TABS[number];

export default function SOCMapRightSidebar({
  alerts,
  filteredAlerts,
  isDark,

  searchText,
  setSearchText,

  selectedTypes,
  setSelectedTypes,

  trackOnlyActive,
  setTrackOnlyActive,
  trackAcknowledged,
  setTrackAcknowledged,
  trackResolved,
  setTrackResolved,
  trackCritical,
  setTrackCritical,

  radius,
  setRadius,

  latitude,
  setLatitude,
  longitude,
  setLongitude,
  onlyLocatedAlerts,
  setOnlyLocatedAlerts,

  selectedAlertId,
  handleAlertSelect,
  getSeverityColor,
  timeRange,
  setTimeRange,
}: SOCMapRightSidebarProps) {
  const [activeTab, setActiveTab] = useState<TabId>("SEARCH");
  const [isMatchingAlertsExpanded, setIsMatchingAlertsExpanded] = useState(true);
  const [isTimeDropdownOpen, setIsTimeDropdownOpen] = useState(false);

  const colors = {
    background: isDark ? "rgba(8,12,22,.95)" : "rgba(255,255,255,.96)",
    border: isDark ? "rgba(0,229,255,.12)" : "rgba(15,23,42,.08)",
    text: isDark ? "#F8FAFC" : "#0F172A",
    subtext: isDark ? "#94A3B8" : "#64748B",
    card: isDark ? "rgba(255,255,255,.03)" : "#F8FAFC",
    primary: "#0ea5e9",
    activeCyan: "#00e5ff",
  };

  const alertTypes = useMemo(() => {
    return [
      ...new Set(
        alerts.map((alert) => alert.type).filter((type): type is string => Boolean(type)),
      ),
    ].sort();
  }, [alerts]);

  return (
    <div
      style={{
        width: 340,
        flexShrink: 0,
        height: "100%",
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        borderRadius: 18,
        overflow: "hidden",
        backdropFilter: "blur(18px)",
        background: colors.background,
        border: colors.border,
        boxShadow: "0 14px 32px rgba(0,0,0,.28)",
        zIndex: 1200,
      }}
    >


      {/* 1. ALERT SEVERITY HEADER */}
      <div style={{ padding: "16px 20px", borderBottom: "1px solid rgba(255,255,255,.06)", flexShrink: 0 }}>
        <div style={{ color: colors.subtext, fontSize: 14, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.5px" }}>
          Alert Severity
        </div>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", scrollbarWidth: "thin", scrollbarColor: `${colors.activeCyan} transparent` }}>
        {/* 2. MATCHING ALERTS */}
        <div
          onClick={() => setIsMatchingAlertsExpanded(!isMatchingAlertsExpanded)}
          style={{
            padding: "16px 20px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderBottom: isMatchingAlertsExpanded ? "1px solid rgba(255,255,255,.06)" : "none",
            flexShrink: 0,
            cursor: "pointer",
            transition: "border-bottom 0.3s ease",
          }}
        >
          <div>
            <div
              style={{
                color: colors.subtext,
                fontSize: 11,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.5px",
              }}
            >
              Matching Alerts
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "baseline",
                gap: 8,
                marginTop: 4,
              }}
            >
              <div
                style={{
                  color: colors.text,
                  fontWeight: 800,
                  fontSize: 24,
                  lineHeight: 1,
                }}
              >
                {filteredAlerts.length}
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  color: "#22c55e",
                  fontWeight: 700,
                  fontSize: 12,
                }}
              >
                <div
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: "#22c55e",
                    boxShadow: "0 0 8px #22c55e",
                  }}
                />
                LIVE
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 12,
                background: "rgba(239, 68, 68, 0.1)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                border: "1px solid rgba(239, 68, 68, 0.2)",
              }}
            >
              <AlertTriangle size={24} color="#ef4444" />
            </div>
            {isMatchingAlertsExpanded ? (
              <ChevronUp size={18} color={isDark ? "#94A3B8" : "#64748B"} />
            ) : (
              <ChevronDown size={18} color={isDark ? "#94A3B8" : "#64748B"} />
            )}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            maxHeight: isMatchingAlertsExpanded ? 1000 : 0,
            opacity: isMatchingAlertsExpanded ? 1 : 0,
            overflow: "hidden",
            transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
            flexShrink: 0,
          }}
        >
          {/* 3. FILTER SELECTION TABS */}
          <div
            style={{
              display: "flex",
              alignItems: "stretch",
              padding: "12px 16px",
              gap: 8,
              borderBottom: "1px solid rgba(255,255,255,.06)",
              flexShrink: 0,
            }}
          >
            {TABS.map((tab) => {
              const isActive = activeTab === tab;
              let icon = null;
              let subtext = "";

              if (tab === "SEARCH") {
                icon = <Search size={18} />;
                subtext = "READY";
              } else if (tab === "TYPES") {
                icon = <Filter size={18} />;
                subtext = `${selectedTypes?.length ?? alertTypes.length}/${alertTypes.length}`;
              } else if (tab === "STATUS") {
                icon = <CheckCircle2 size={18} />;
                subtext = "ACTIVE"; // Simplified
              } else if (tab === "LOC") {
                icon = <MapPin size={18} />;
                subtext = latitude && longitude ? "READY" : "READY";
              }

              return (
                <div
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  style={{
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: "8px 4px",
                    borderRadius: 8,
                    cursor: "pointer",
                    background: isActive ? "rgba(0, 229, 255, 0.1)" : "transparent",
                    border: isActive
                      ? `1px solid ${colors.activeCyan}`
                      : "1px solid transparent",
                    color: isActive ? colors.activeCyan : colors.subtext,
                    transition: "all 0.2s ease",
                  }}
                >
                  <div style={{ marginBottom: 4 }}>{icon}</div>
                  <div style={{ fontSize: 10, fontWeight: 700 }}>{tab}</div>
                  <div style={{ fontSize: 9, opacity: 0.8, marginTop: 2 }}>{subtext}</div>
                </div>
              );
            })}
          </div>

          {/* 4. FILTER TAB CONTENT */}
          <div
            style={{
              padding: "16px",
              borderBottom: "1px solid rgba(255,255,255,.06)",
              flexShrink: 0,
              background: "rgba(255,255,255,0.01)",
            }}
          >
            {activeTab === "SEARCH" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    color: colors.text,
                    fontWeight: 700,
                    fontSize: 13,
                  }}
                >
                  <Search size={18} color={colors.activeCyan} />
                  Search Alerts
                </div>
                <div style={{ color: colors.subtext, fontSize: 11, marginBottom: 8, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>
                  Live Alert Search
                </div>
                <div style={{ position: "relative", width: "100%" }}>
                  <Search
                    size={18}
                    color={colors.subtext}
                    style={{
                      position: "absolute",
                      left: 12,
                      top: "50%",
                      transform: "translateY(-50%)",
                    }}
                  />
                  <input
                    type="text"
                    placeholder="Search by type, severity, status..."
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    style={{
                      width: "100%",
                      height: 44,
                      paddingLeft: 40,
                      paddingRight: searchText ? 40 : 14,
                      borderRadius: 12,
                      outline: "none",
                      border: `1px solid rgba(255,255,255,0.1)`,
                      background: colors.card,
                      color: colors.text,
                      fontSize: 12,
                      transition: ".25s",
                    }}
                  />
                  {searchText.length > 0 && (
                    <button
                      onClick={() => setSearchText("")}
                      style={{
                        position: "absolute",
                        right: 10,
                        top: "50%",
                        transform: "translateY(-50%)",
                        width: 24,
                        height: 24,
                        border: "none",
                        borderRadius: "50%",
                        background: "#ef4444",
                        color: "#fff",
                        cursor: "pointer",
                        fontWeight: 700,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>
            )}

            {activeTab === "LOC" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      color: colors.text,
                      fontWeight: 700,
                      fontSize: 13,
                    }}
                  >
                    <MapPin size={18} color={colors.activeCyan} />
                    Location Search
                  </div>
                  <div style={{ padding: "4px 10px", borderRadius: 12, background: "rgba(0, 229, 255, 0.15)", color: colors.activeCyan, fontSize: 10, fontWeight: 700, border: `1px solid ${colors.activeCyan}` }}>
                    READY
                  </div>
                </div>
                <div style={{ color: colors.subtext, fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>
                  Geo-Spatial Filter
                </div>

                <div style={{ display: "flex", gap: 12 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: colors.subtext, marginBottom: 4 }}>LATITUDE</div>
                    <input
                      type="number"
                      placeholder="e.g. 18.5204"
                      value={latitude}
                      onChange={(e) => setLatitude(e.target.value)}
                      style={{
                        width: "100%",
                        height: 42,
                        borderRadius: 10,
                        border: `1px solid rgba(255,255,255,0.1)`,
                        background: colors.card,
                        color: colors.text,
                        padding: "0 12px",
                        outline: "none",
                      }}
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: colors.subtext, marginBottom: 4 }}>LONGITUDE</div>
                    <input
                      type="number"
                      placeholder="e.g. 73.8567"
                      value={longitude}
                      onChange={(e) => setLongitude(e.target.value)}
                      style={{
                        width: "100%",
                        height: 42,
                        borderRadius: 10,
                        border: `1px solid rgba(255,255,255,0.1)`,
                        background: colors.card,
                        color: colors.text,
                        padding: "0 12px",
                        outline: "none",
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: colors.subtext, marginBottom: 4 }}>RADIUS</div>
                  <div style={{ position: "relative" }}>
                    <input
                      type="number"
                      placeholder="Search radius in km"
                      value={radius}
                      onChange={(e) => setRadius(Number(e.target.value) || 0)}
                      style={{
                        width: "100%",
                        height: 42,
                        borderRadius: 10,
                        border: `1px solid rgba(255,255,255,0.1)`,
                        background: colors.card,
                        color: colors.text,
                        padding: "0 12px",
                        outline: "none",
                      }}
                    />
                    <span style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", color: colors.subtext, fontSize: 11, fontWeight: 700 }}>KM</span>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", background: "rgba(255,255,255,0.02)", borderRadius: 10, border: "1px solid rgba(255,255,255,0.05)" }}>
                  <div style={{ width: 8, height: 8, borderRadius: "50%", background: colors.subtext }} />
                  <span style={{ fontSize: 11, fontWeight: 700, color: colors.subtext }}>LOCATION SEARCH READY</span>
                </div>

                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    padding: "12px",
                    borderRadius: 10,
                    background: colors.card,
                    border: `1px solid rgba(255,255,255,0.1)`,
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={onlyLocatedAlerts}
                    onChange={(e) => setOnlyLocatedAlerts(e.target.checked)}
                    style={{ accentColor: colors.activeCyan, width: 16, height: 16 }}
                  />
                  <div style={{ display: "flex", flexDirection: "column" }}>
                    <span style={{ color: colors.text, fontSize: 11, fontWeight: 700 }}>Only alerts with coordinates</span>
                    <span style={{ color: colors.subtext, fontSize: 10 }}>Hide alerts without GPS position</span>
                  </div>
                  <LocateFixed size={16} color={colors.subtext} style={{ marginLeft: "auto" }} />
                </label>
              </div>
            )}

            {activeTab === "TYPES" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    color: colors.text,
                    fontWeight: 700,
                    fontSize: 13,
                  }}
                >
                  <Filter size={18} color={colors.activeCyan} />
                  Alert Types
                </div>
                <div style={{ color: colors.subtext, fontSize: 11, marginBottom: 8, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>
                  Filter By Alert Class
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 200, overflowY: "auto", paddingRight: 4 }}>
                  {alertTypes.map((type) => {
                    const checked = selectedTypes === null || selectedTypes.includes(type);
                    const total = alerts.filter((a) => a.type === type).length;
                    return (
                      <label
                        key={type}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "10px 12px",
                          borderRadius: 10,
                          cursor: "pointer",
                          background: checked ? "rgba(0, 229, 255, 0.1)" : colors.card,
                          border: checked ? `1px solid ${colors.activeCyan}` : `1px solid rgba(255,255,255,0.05)`,
                          transition: ".25s",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedTypes((prev) => prev === null ? [type] : [...prev, type]);
                              } else {
                                setSelectedTypes((prev) => prev === null ? alertTypes.filter((t) => t !== type) : prev.filter((t) => t !== type));
                              }
                            }}
                            style={{ width: 16, height: 16, cursor: "pointer", accentColor: colors.activeCyan }}
                          />
                          <span style={{ color: colors.text, fontSize: 11, fontWeight: checked ? 700 : 600 }}>{type}</span>
                        </div>
                        <div
                          style={{
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: "rgba(255,255,255,.08)",
                            color: "#fff",
                            fontWeight: 700,
                            fontSize: 10,
                          }}
                        >
                          {total}
                        </div>
                      </label>
                    );
                  })}
                </div>
                {(() => {
                  const isSelectAllActive = selectedTypes === null;
                  const isClearActive = selectedTypes !== null && selectedTypes.length === 0;
                  return (
                    <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                      <button
                        onClick={() => setSelectedTypes(null)}
                        style={{
                          flex: 1, height: 36, borderRadius: 8, cursor: "pointer", fontWeight: 700,
                          background: isSelectAllActive ? colors.activeCyan : colors.card,
                          color: isSelectAllActive ? "#000" : colors.text,
                          border: isSelectAllActive ? "none" : `1px solid rgba(255,255,255,0.1)`,
                        }}
                      >
                        Select All
                      </button>
                      <button
                        onClick={() => setSelectedTypes([])}
                        style={{
                          flex: 1, height: 36, borderRadius: 8, cursor: "pointer", fontWeight: 700,
                          background: isClearActive ? colors.activeCyan : colors.card,
                          color: isClearActive ? "#000" : colors.text,
                          border: isClearActive ? "none" : `1px solid rgba(255,255,255,0.1)`,
                        }}
                      >
                        Clear
                      </button>
                    </div>
                  );
                })()}
              </div>
            )}

            {activeTab === "STATUS" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    color: colors.text,
                    fontWeight: 700,
                    fontSize: 13,
                  }}
                >
                  <CheckCircle2 size={18} color={colors.activeCyan} />
                  Alert Status
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {[
                    {
                      label: "Track All Alerts",
                      checked: !trackOnlyActive && !trackCritical && !trackAcknowledged && !trackResolved,
                      color: colors.activeCyan,
                      count: alerts.length,
                      onClick: () => {
                        setTrackOnlyActive(false);
                        setTrackCritical(false);
                        setTrackAcknowledged(false);
                        setTrackResolved(false);
                      },
                    },
                    {
                      label: "Active",
                      checked: trackOnlyActive,
                      color: "#22c55e",
                      count: alerts.filter((a) => a.status?.toLowerCase() === "active").length,
                      onClick: () => { setTrackOnlyActive(!trackOnlyActive); },
                    },
                    {
                      label: "Critical",
                      checked: trackCritical,
                      color: "#ef4444",
                      count: alerts.filter((a) => a.severity?.toLowerCase() === "critical").length,
                      onClick: () => { setTrackCritical(!trackCritical); },
                    },
                    {
                      label: "Acknowledged",
                      checked: trackAcknowledged,
                      color: "#eab308",
                      count: alerts.filter((a) => a.status?.toLowerCase() === "acknowledged").length,
                      onClick: () => { setTrackAcknowledged(!trackAcknowledged); },
                    },
                    {
                      label: "Resolved",
                      checked: trackResolved,
                      color: "#64748B",
                      count: alerts.filter((a) => a.status?.toLowerCase() === "resolved").length,
                      onClick: () => { setTrackResolved(!trackResolved); },
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      onClick={item.onClick}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "10px 12px",
                        cursor: "pointer",
                        borderRadius: 10,
                        background: item.checked ? "rgba(0, 229, 255, 0.08)" : colors.card,
                        border: item.checked ? `1px solid rgba(0, 229, 255, 0.3)` : `1px solid rgba(255,255,255,0.05)`,
                        transition: ".25s",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <div
                          style={{
                            width: 12, height: 12, borderRadius: "50%",
                            background: item.color, boxShadow: `0 0 10px ${item.color}`,
                          }}
                        />
                        <span style={{ color: colors.text, fontWeight: item.checked ? 700 : 600, fontSize: 11 }}>
                          {item.label}
                        </span>
                      </div>
                      <div
                        style={{
                          padding: "2px 8px", borderRadius: 999,
                          background: item.checked ? colors.activeCyan : "rgba(255,255,255,.08)",
                          color: item.checked ? "#000" : "#fff",
                          fontWeight: 700, fontSize: 10,
                        }}
                      >
                        {item.count}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 5. LIVE ALERTS LIST */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            flexShrink: 0,
          }}
        >
          <div
            style={{
              padding: "12px 16px",
              background: "rgba(255,255,255,.02)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              borderBottom: "1px solid rgba(255,255,255,.06)",
              flexShrink: 0,
              position: "relative",
            }}
          >
            <span style={{ fontWeight: 700, fontSize: 12, color: colors.text, textTransform: "uppercase", letterSpacing: "0.5px" }}>
              Live Alerts Feed
            </span>

            <div style={{ position: "relative" }}>
              <div
                onClick={() => setIsTimeDropdownOpen(!isTimeDropdownOpen)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 10px",
                  borderRadius: 8,
                  background: isTimeDropdownOpen ? "rgba(0, 229, 255, 0.1)" : "rgba(255,255,255,.05)",
                  border: isTimeDropdownOpen ? "1px solid rgba(0, 229, 255, 0.3)" : "1px solid rgba(255,255,255,0.08)",
                  cursor: "pointer",
                  transition: "all 0.2s",
                }}
              >
                <Clock size={14} color={isDark ? "#94A3B8" : "#64748B"} />
                <span style={{ fontSize: 11, fontWeight: 700, color: colors.text }}>{timeRange}</span>
                <ChevronDown size={14} color={isDark ? "#94A3B8" : "#64748B"} style={{ transform: isTimeDropdownOpen ? "rotate(180deg)" : "rotate(0deg)", transition: "transform 0.2s" }} />
              </div>

              {isTimeDropdownOpen && (
                <div
                  style={{
                    position: "absolute",
                    top: "100%",
                    right: 0,
                    marginTop: 6,
                    width: 120,
                    background: isDark ? "rgba(15,23,42,.98)" : "#fff",
                    border: isDark ? "1px solid rgba(255,255,255,.1)" : "1px solid rgba(15,23,42,.1)",
                    borderRadius: 10,
                    boxShadow: "0 10px 25px rgba(0,0,0,0.5)",
                    padding: "4px",
                    zIndex: 2000,
                    display: "flex",
                    flexDirection: "column",
                  }}
                >
                  {["15s", "30s", "60s", "All"].map((option) => (
                    <div
                      key={option}
                      onClick={() => {
                        setTimeRange(option as any);
                        setIsTimeDropdownOpen(false);
                      }}
                      style={{
                        padding: "8px 12px",
                        borderRadius: 6,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        background: timeRange === option ? (isDark ? "rgba(255,255,255,.05)" : "rgba(15,23,42,.04)") : "transparent",
                      }}
                    >
                      <span style={{ fontSize: 11, fontWeight: 600, color: colors.text }}>{option}</span>
                      {timeRange === option && <Check size={14} color={colors.activeCyan} />}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div
            style={{
              padding: "12px",
              overflowX: "hidden",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            {filteredAlerts.map((alert) => (
              <div
                key={alert.id}
                onClick={() => handleAlertSelect(alert, "list")}
                style={{
                  padding: "12px",
                  borderRadius: 12,
                  borderLeft: `4px solid ${getSeverityColor(alert.severity)}`,
                  background: selectedAlertId === alert.id
                    ? (isDark ? "rgba(0,229,255,0.15)" : "rgba(14,165,233,0.15)")
                    : (isDark ? "rgba(255,255,255,.04)" : "#F8FAFC"),
                  cursor: "pointer",
                  borderTop: selectedAlertId === alert.id ? `1px solid rgba(0,229,255,0.3)` : `1px solid rgba(255,255,255,0.03)`,
                  borderRight: selectedAlertId === alert.id ? `1px solid rgba(0,229,255,0.3)` : `1px solid rgba(255,255,255,0.03)`,
                  borderBottom: selectedAlertId === alert.id ? `1px solid rgba(0,229,255,0.3)` : `1px solid rgba(255,255,255,0.03)`,
                  transition: "all 0.2s ease",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <strong style={{ fontSize: 11, color: colors.text }}>{alert.type}</strong>
                  <span style={{ color: getSeverityColor(alert.severity), fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 10, background: `${getSeverityColor(alert.severity)}20` }}>
                    {alert.severity}
                  </span>
                </div>
                <div style={{ color: colors.subtext, fontSize: 10, marginBottom: 6, display: "flex", alignItems: "center", gap: 4 }}>
                  <MapPin size={12} />
                  {alert.location?.lat?.toFixed(5) ?? "N/A"}, {alert.location?.lon?.toFixed(5) ?? "N/A"}
                </div>
                <div style={{ fontSize: 10, color: alert.status === "active" ? "#22c55e" : colors.subtext, fontWeight: 600, textTransform: "uppercase" }}>
                  {alert.status}
                </div>
              </div>
            ))}
            {filteredAlerts.length === 0 && (
              <div style={{ padding: 30, textAlign: "center", color: colors.subtext, fontSize: 11 }}>
                No alerts found matching filters.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
