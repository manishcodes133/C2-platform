import React, { useMemo, useState } from "react";

import {
  Search,
  Filter,
  Calendar,
  Clock,
  ChevronLeft,
  ChevronRight,
  MapPin,
  LocateFixed,
  RotateCcw,
  CheckCircle2,
} from "lucide-react";

export interface AlertRecord {
  alert_name: any;
  alert_type: any;
  latitude: null;
  longitude: null;
  distance: number;
  id: string;
  type?: string;
  severity?: string;
  status?: string;

  location?: {
    lat: number;
    lon: number;
  };

  description?: string;

  created_at?: string;
}

interface Props {
  alerts: AlertRecord[];
  isDark: boolean;

  searchText: string;
  setSearchText: React.Dispatch<React.SetStateAction<string>>;

  selectedTypes: string[];
  setSelectedTypes: React.Dispatch<React.SetStateAction<string[]>>;

  trackOnlyActive: boolean;
  setTrackOnlyActive: React.Dispatch<React.SetStateAction<boolean>>;

  trackAcknowledged: boolean;
  setTrackAcknowledged: React.Dispatch<React.SetStateAction<boolean>>;

  trackResolved: boolean;
  setTrackResolved: React.Dispatch<React.SetStateAction<boolean>>;

  radius: number;
  setRadius: React.Dispatch<React.SetStateAction<number>>;

  filteredCount: number;
  latitude: string;
  setLatitude: React.Dispatch<React.SetStateAction<string>>;

  longitude: string;
  setLongitude: React.Dispatch<React.SetStateAction<string>>;

  onlyLocatedAlerts: boolean;
  setOnlyLocatedAlerts: React.Dispatch<React.SetStateAction<boolean>>;

  
}


const ALERT_TYPES = [
  "HF",
  "VHF",
  "Radar",
  "Jammer",
  "Vehicle",
  "Incident",
  "Threat",
];

export default function MapFilterSidebar({
  alerts,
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
  radius,
  setRadius,
  filteredCount,
  latitude,
  setLatitude,

  longitude,
  setLongitude,

  onlyLocatedAlerts,
  setOnlyLocatedAlerts,
}: Props) {
  const [collapsed, setCollapsed] = useState(false);

  const [fromDate, setFromDate] = useState("");

  const [toDate, setToDate] = useState("");

  const [fromTime, setFromTime] = useState("00:00");

  const [toTime, setToTime] = useState("23:59");
  const colors = {
    background: isDark ? "rgba(7,11,20,.96)" : "#ffffff",

    border: isDark ? "rgba(56,189,248,.22)" : "#dbeafe",

    text: isDark ? "#F8FAFC" : "#0F172A",

    subtext: isDark ? "#94A3B8" : "#64748B",

    card: isDark ? "rgba(255,255,255,.03)" : "#F8FAFC",

    primary: "#0ea5e9",
  };

  const alertTypes = useMemo(() => {
    return [
      ...new Set(
        alerts
          .map((alert) => alert.type)
          .filter((type): type is string => Boolean(type)),
      ),
    ].sort();
  }, [alerts]);

    const resetFilters = () => {
    setSearchText("");

    setSelectedTypes([]);

    setTrackOnlyActive(false);

    setTrackAcknowledged(false);

    setTrackResolved(false);

    setRadius(250);

    setFromDate("");
    setToDate("");

    setFromTime("00:00");
    setToTime("23:59");
    setLatitude("");
    setLongitude("");
    setOnlyLocatedAlerts(false);
  };



const getDistanceKm = (
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
) => {
  const R = 6371;

  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
};

const filteredAlerts = (() => {
  let filtered = alerts.filter((alert) => {
    // -----------------------------
    // Search
    // -----------------------------
    const search = searchText.trim().toLowerCase();

    if (search) {
      const matches =
        alert.alert_name?.toLowerCase().includes(search) ||
        alert.alert_type?.toLowerCase().includes(search) ||
        alert.description?.toLowerCase().includes(search) ||
        alert.status?.toLowerCase().includes(search) ||
        alert.severity?.toLowerCase().includes(search);

      if (!matches) return false;
    }

    // -----------------------------
    // Type
    // -----------------------------
    if (
      selectedTypes.length > 0 &&
      !selectedTypes.includes(alert.alert_type ?? "")
    ) {
      return false;
    }

    // -----------------------------
    // Status
    // -----------------------------
    if (
      trackOnlyActive &&
      alert.status?.toUpperCase() !== "ACTIVE" &&
      alert.status?.toUpperCase() !== "NEW"
    ) {
      return false;
    }

    if (
      trackAcknowledged &&
      alert.status?.toUpperCase() !== "ACKNOWLEDGED"
    ) {
      return false;
    }

    if (
      trackResolved &&
      alert.status?.toUpperCase() !== "RESOLVED"
    ) {
      return false;
    }

    // -----------------------------
    // Has Coordinates
    // -----------------------------
    if (
      onlyLocatedAlerts &&
      (alert.latitude == null || alert.longitude == null)
    ) {
      return false;
    }

    return true;
  });

  // =====================================
  // LOCATION SEARCH
  // =====================================

  const hasLat = latitude.trim() !== "";
  const hasLon = longitude.trim() !== "";

  if (hasLat && hasLon) {
    const searchLat = Number(latitude);
    const searchLon = Number(longitude);

    filtered = filtered
      .map((alert) => {
        if (alert.latitude == null || alert.longitude == null) {
          return {
            ...alert,
            distance: Number.MAX_SAFE_INTEGER,
          };
        }

        return {
          ...alert,
          distance: getDistanceKm(
            searchLat,
            searchLon,
            Number(alert.latitude),
            Number(alert.longitude)
          ),
        };
      })
      .sort((a, b) => a.distance - b.distance);

    // Radius entered → return all alerts within radius
    if (radius > 0) {
      filtered = filtered.filter(
        (a) => a.distance <= radius
      );
    } else {
      // No radius → only nearest alert
      filtered = filtered.slice(0, 1);
    }
  }

  return filtered;
})();
  



  function setTrackCritical(arg0: boolean) {
    throw new Error("Function not implemented.");
  }

  return (
    <>
      {/* OPEN BUTTON */}
      {collapsed && (
        <button
          onClick={() => setCollapsed(false)}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: 48,
            height: 49,
            borderRadius: 14,
            border: `1px solid ${colors.border}`,
            background: colors.background,
            color: colors.primary,
            cursor: "pointer",
            zIndex: 1500,
            backdropFilter: "blur(16px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 10px 24px rgba(0,0,0,.30)",
            transition: "all .30s ease",
          }}
        >
          <ChevronRight size={22} />
        </button>
      )}

      {/* SIDEBAR */}
      <div
        style={{
          position: "absolute",
          left: collapsed ? -340 : 18,
          top: 0,
          bottom: 20,

          width: 320,
          height: "75vh",
          zIndex: 1400,

          transition: "left .35s ease",

          display: "flex",
          flexDirection: "column",

          borderRadius: 20,

          background: colors.background,

          backdropFilter: "blur(16px)",

          border: `1px solid ${colors.border}`,

          boxShadow: "0 18px 45px rgba(0,0,0,.35)",

          overflow: "hidden",
          scrollbarWidth: "thin",
          scrollbarColor: "#38bdf8 transparent",
        }}
      >
        <div
          style={{
            padding: "18px 20px",

            display: "flex",

            alignItems: "center",

            justifyContent: "space-between",

            borderBottom: `1px solid ${colors.border}`,
          }}
        >
          <div>
            <div
              style={{
                color: colors.text,
                fontWeight: 700,
                fontSize: 18,
              }}
            >
              Alert Filters
            </div>

            <div
              style={{
                color: colors.subtext,
                fontSize: 12,
                marginTop: 4,
              }}
            >
              Security Operations Center
            </div>
          </div>

          <button
            onClick={() => setCollapsed(true)}
            style={{
              width: 38,
              height: 38,

              borderRadius: 10,

              border: `1px solid ${colors.border}`,

              background: colors.card,

              color: colors.primary,

              cursor: "pointer",

              display: "flex",

              alignItems: "center",

              justifyContent: "center",

              transition: ".25s",
            }}
          >
            <ChevronLeft size={20} />
          </button>
        </div>
        <div
          style={{
            padding: "16px 20px",

            display: "flex",

            justifyContent: "space-between",

            alignItems: "center",

            borderBottom: `1px solid ${colors.border}`,
          }}
        >
          <div>
            <div
              style={{
                color: colors.subtext,
                fontSize: 12,
              }}
            >
              Matching Alerts
            </div>

            <div
              style={{
                color: colors.text,
                fontWeight: 700,
                fontSize: 28,
              }}
            >
              {filteredCount}
            </div>
          </div>

          <div
            style={{
              width: 54,
              height: 54,

              borderRadius: 14,

              background: "rgba(14,165,233,.15)",

              display: "flex",

              alignItems: "center",

              justifyContent: "center",
            }}
          >
            <Filter size={26} color="#0ea5e9" />
          </div>
        </div>
        <div
          style={{
            flex: 1,

            overflowY: "auto",

            padding: 18,

            display: "flex",

            flexDirection: "column",

            gap: 20,

            scrollbarWidth: "thin",
          }}
        >
          {/* ============================
      SEARCH
============================= */}

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                color: colors.text,
                fontWeight: 700,
                fontSize: 15,
              }}
            >
              <Search size={18} color="#0ea5e9" />
              Search Alerts
            </div>

            <div
              style={{
                position: "relative",
                width: "100%",
              }}
            >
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
                  border: `1px solid ${colors.border}`,
                  background: colors.card,
                  color: colors.text,
                  fontSize: 14,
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

            <div
              style={{
                color: colors.subtext,
                fontSize: 12,
                lineHeight: 1.6,
              }}
            >
              Search across alert type, description, severity, status and
              coordinates.
            </div>
          </div>
          <div
            style={{
              height: 1,
              background: colors.border,
            }}
          />


          {/* location search  */}

            <div
  style={{
    display: "flex",
    flexDirection: "column",
    gap: 16,
  }}
>
  <div
    style={{
      display: "flex",
      alignItems: "center",
      gap: 8,
      color: colors.text,
      fontWeight: 700,
      fontSize: 15,
    }}
  >
    <MapPin size={18} color="#0ea5e9" />
    Location Search
  </div>

  <input
    type="number"
    placeholder="Latitude"
    value={latitude}
    onChange={(e) => setLatitude(e.target.value)}
    style={{
      width: "100%",
      height: 42,
      borderRadius: 10,
      border: `1px solid ${colors.border}`,
      background: colors.card,
      color: colors.text,
      padding: "0 12px",
      outline: "none",
    }}
  />

  <input
    type="number"
    placeholder="Longitude"
    value={longitude}
    onChange={(e) => setLongitude(e.target.value)}
    style={{
      width: "100%",
      height: 42,
      borderRadius: 10,
      border: `1px solid ${colors.border}`,
      background: colors.card,
      color: colors.text,
      padding: "0 12px",
      outline: "none",
    }}
  />

  <input
    type="number"
    placeholder="Radius (km)"
    value={radius}
    onChange={(e) => setRadius(Number(e.target.value) || 0)}
    style={{
      width: "100%",
      height: 42,
      borderRadius: 10,
      border: `1px solid ${colors.border}`,
      background: colors.card,
      color: colors.text,
      padding: "0 12px",
      outline: "none",
    }}
  />

  <label
    style={{
      display: "flex",
      alignItems: "center",
      gap: 12,
      padding: "12px",
      borderRadius: 10,
      background: colors.card,
      border: `1px solid ${colors.border}`,
      cursor: "pointer",
    }}
  >
    <input
      type="checkbox"
      checked={onlyLocatedAlerts}
      onChange={(e) =>
        setOnlyLocatedAlerts(e.target.checked)
      }
    />

    <span
      style={{
        color: colors.text,
        fontSize: 14,
      }}
    >
      Only alerts with coordinates
    </span>
  </label>
</div>

<div
  style={{
    height: 1,
    background: colors.border,
  }}
/>



          {/* =======================================================
                    ALERT TYPE FILTERS
======================================================= */}

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            {/* Section Title */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                color: colors.text,
                fontWeight: 700,
                fontSize: 15,
              }}
            >
              <Filter size={18} color="#0ea5e9" />
              Alert Types
            </div>

            {/* Filter Cards */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              {alertTypes.map((type) => {
                const checked = selectedTypes.includes(type);

                const total = alerts.filter((a) => a.type === type).length;

                return (
                  <label
                    key={type}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",

                      padding: "12px 14px",

                      borderRadius: 12,

                      cursor: "pointer",

                      background: checked
                        ? "rgba(14,165,233,.15)"
                        : colors.card,

                      border: checked
                        ? "1px solid rgba(14,165,233,.45)"
                        : `1px solid ${colors.border}`,

                      transition: ".25s",
                    }}
                  >
                    {/* Left */}
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedTypes((prev) => [...prev, type]);
                          } else {
                            setSelectedTypes((prev) =>
                              prev.filter((t) => t !== type),
                            );
                          }
                        }}
                        style={{
                          width: 18,
                          height: 18,
                          cursor: "pointer",
                          accentColor: "#0ea5e9",
                        }}
                      />

                      <span
                        style={{
                          color: colors.text,
                          fontSize: 14,
                          fontWeight: checked ? 700 : 500,
                        }}
                      >
                        {type}
                      </span>
                    </div>

                    {/* Count Badge */}
                    <div
                      style={{
                        minWidth: 34,
                        height: 26,

                        borderRadius: 999,

                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",

                        background: checked
                          ? "#0ea5e9"
                          : "rgba(255,255,255,.08)",

                        color: "#fff",

                        fontWeight: 700,

                        fontSize: 12,
                      }}
                    >
                      {total}
                    </div>
                  </label>
                );
              })}
            </div>

            {/* Buttons */}
            <div
              style={{
                display: "flex",
                gap: 10,
              }}
            >
              <button
                onClick={() => setSelectedTypes(alertTypes)}
                style={{
                  flex: 1,
                  height: 38,
                  border: "none",
                  borderRadius: 10,
                  background: "#0ea5e9",
                  color: "#fff",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Select All
              </button>

              <button
                onClick={() => setSelectedTypes([])}
                style={{
                  flex: 1,
                  height: 38,
                  borderRadius: 10,
                  cursor: "pointer",

                  border: `1px solid ${colors.border}`,

                  background: colors.card,

                  color: colors.text,
                }}
              >
                Clear
              </button>
            </div>
          </div>

          {/* Divider */}

          <div
            style={{
              height: 1,
              background: colors.border,
            }}
          />
          {/* ==========================================================
                    ALERT STATUS
========================================================== */}

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                color: colors.text,
                fontWeight: 700,
                fontSize: 15,
              }}
            >
              <CheckCircle2 size={18} color="#0ea5e9" />
              Alert Status
            </div>

            {[
              {
                label: "Track All Alerts",
                checked:
                  !trackOnlyActive &&
                  !setTrackCritical &&
                  !trackAcknowledged &&
                  !trackResolved,
                color: "#0ea5e9",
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
                count: alerts.filter(
                  (a) => a.status?.toLowerCase() === "active",
                ).length,
                onClick: () => {
                  setTrackOnlyActive(!trackOnlyActive);
                },
              },

              {
                label: "Critical",
                checked: setTrackCritical,
                color: "#ef4444",
                count: alerts.filter(
                  (a) => a.severity?.toLowerCase() === "critical",
                ).length,
                onClick: () => {
                  setTrackCritical(!setTrackCritical);
                },
              },

              {
                label: "Acknowledged",
                checked: trackAcknowledged,
                color: "#eab308",
                count: alerts.filter(
                  (a) => a.status?.toLowerCase() === "acknowledged",
                ).length,
                onClick: () => {
                  setTrackAcknowledged(!trackAcknowledged);
                },
              },

              {
                label: "Resolved",
                checked: trackResolved,
                color: "#64748B",
                count: alerts.filter(
                  (a) => a.status?.toLowerCase() === "resolved",
                ).length,
                onClick: () => {
                  setTrackResolved(!trackResolved);
                },
              },
            ].map((item) => (
              <div
                key={item.label}
                onClick={item.onClick}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",

                  padding: "12px 14px",

                  cursor: "pointer",

                  borderRadius: 12,

                  background: item.checked
                    ? "rgba(14,165,233,.15)"
                    : colors.card,

                  border: item.checked
                    ? "1px solid rgba(14,165,233,.35)"
                    : `1px solid ${colors.border}`,

                  transition: ".25s",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  <div
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: "50%",
                      background: item.color,
                      boxShadow: `0 0 12px ${item.color}`,
                    }}
                  />

                  <span
                    style={{
                      color: colors.text,
                      fontWeight: item.checked ? 700 : 500,
                      fontSize: 14,
                    }}
                  >
                    {item.label}
                  </span>
                </div>

                <div
                  style={{
                    minWidth: 34,
                    height: 26,

                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",

                    borderRadius: 999,

                    background: item.checked
                      ? "#0ea5e9"
                      : "rgba(255,255,255,.08)",

                    color: "#fff",

                    fontWeight: 700,

                    fontSize: 12,
                  }}
                >
                  {item.count}
                </div>
              </div>
            ))}
          </div>

          <div
            style={{
              height: 1,
              background: colors.border,
            }}
          />
        </div>
      </div>
    </>
  );
}

// function setTrackCritical(arg0: boolean) {
//     throw new Error("Function not implemented.");
// }
