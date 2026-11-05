import React, { useEffect, useState } from "react";
import {
  fetchTargetHistory,
  type RadarDetectionEvent,
  type TargetHistoryResponse,
} from "../../../../api/radarHistory";
import { X, Target, Clock, ArrowUpRight, ArrowDownRight, Compass, Activity, ShieldCheck, MapPin } from "lucide-react";

interface TargetDetailHistoryModalProps {
  targetId: string | null;
  onClose: () => void;
  isDark: boolean;
}

export const TargetDetailHistoryModal: React.FC<TargetDetailHistoryModalProps> = ({
  targetId,
  onClose,
  isDark,
}) => {
  const [data, setData] = useState<TargetHistoryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!targetId) {
      setData(null);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);

    fetchTargetHistory(targetId, 500)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err?.message || "Failed to load target trajectory");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [targetId]);

  if (!targetId) return null;

  const events = data?.events ?? [];
  const latest = events.length > 0 ? events[events.length - 1] : null;
  const initial = events.length > 0 ? events[0] : null;

  // Calculate trajectory changes
  const rangeDeltaKm = latest && initial ? latest.range_km - initial.range_km : 0;
  const speedDeltaKmh = latest && initial ? latest.speed_kmh - initial.speed_kmh : 0;
  const minRangeKm = events.length > 0 ? Math.min(...events.map((e) => e.range_km)) : 0;
  const maxRangeKm = events.length > 0 ? Math.max(...events.map((e) => e.range_km)) : 0;
  const avgSpeedKmh = events.length > 0 ? events.reduce((a, b) => a + b.speed_kmh, 0) / events.length : 0;

  const formatTimestamp = (ts: string) => {
    try {
      const d = new Date(ts);
      return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }) +
        " (" + d.toLocaleDateString([], { month: "short", day: "numeric" }) + ")";
    } catch {
      return ts;
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "rgba(0, 0, 0, 0.75)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "90%",
          maxWidth: 960,
          maxHeight: "88vh",
          background: isDark ? "rgba(15, 23, 42, 0.98)" : "#ffffff",
          border: `1px solid ${isDark ? "var(--ad-border, #334155)" : "#cbd5e1"}`,
          borderRadius: 8,
          boxShadow: isDark ? "0 20px 40px rgba(0,0,0,0.8)" : "0 10px 25px rgba(0,0,0,0.2)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          color: isDark ? "#ffffff" : "#0f172a",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "12px 18px",
            background: isDark ? "rgba(30, 41, 59, 0.8)" : "#f1f5f9",
            borderBottom: `1px solid ${isDark ? "var(--ad-border, #334155)" : "#e2e8f0"}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 6,
                background: "rgba(0, 229, 255, 0.15)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--ad-accent, #00e5ff)",
              }}
            >
              <Target size={18} />
            </div>
            <div>
              <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: "0.5px", display: "flex", alignItems: "center", gap: 8 }}>
                <span>TARGET TRAJECTORY & OBSERVATION LOG</span>
                <span
                  style={{
                    background: "rgba(0, 229, 255, 0.12)",
                    color: "var(--ad-accent, #00e5ff)",
                    padding: "2px 8px",
                    borderRadius: 4,
                    fontSize: 11,
                    fontFamily: "'Roboto Mono', monospace",
                  }}
                >
                  {targetId}
                </span>
                {latest && (
                  <span
                    style={{
                      background: latest.classification === "DRONE" ? "rgba(239, 68, 68, 0.2)" : "rgba(245, 158, 11, 0.2)",
                      color: latest.classification === "DRONE" ? "#ef4444" : "#f59e0b",
                      padding: "2px 6px",
                      borderRadius: 4,
                      fontSize: 10,
                      fontWeight: 700,
                    }}
                  >
                    {latest.classification}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 10, color: "var(--ad-text-muted, #94a3b8)", marginTop: 2 }}>
                Chronological sensor detections, kinematic progression, and radar source tracking
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              padding: 6,
              borderRadius: 4,
              border: "none",
              background: "transparent",
              cursor: "pointer",
              color: "var(--ad-text-muted, #94a3b8)",
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Kinematic Summary Cards */}
        {latest && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
              gap: 8,
              padding: "12px 18px",
              background: isDark ? "rgba(15, 23, 42, 0.6)" : "#f8fafc",
              borderBottom: `1px solid ${isDark ? "var(--ad-border, #334155)" : "#e2e8f0"}`,
            }}
          >
            <div>
              <div style={{ fontSize: 9, color: "var(--ad-text-muted, #94a3b8)", fontWeight: 700 }}>TOTAL OBSERVATIONS</div>
              <div style={{ fontSize: 16, fontWeight: 800, fontFamily: "'Roboto Mono', monospace", color: "var(--ad-accent, #00e5ff)" }}>
                {events.length}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 9, color: "var(--ad-text-muted, #94a3b8)", fontWeight: 700 }}>LATEST MEASURED RANGE</div>
              <div style={{ fontSize: 16, fontWeight: 800, fontFamily: "'Roboto Mono', monospace" }}>
                {latest.range_km.toFixed(2)} km
                <span style={{ fontSize: 10, color: "var(--ad-text-muted, #94a3b8)", marginLeft: 4 }}>
                  ({latest.range_m.toFixed(0)} m)
                </span>
              </div>
            </div>
            <div>
              <div style={{ fontSize: 9, color: "var(--ad-text-muted, #94a3b8)", fontWeight: 700 }}>REPORTED SPEED</div>
              <div style={{ fontSize: 16, fontWeight: 800, fontFamily: "'Roboto Mono', monospace" }}>
                {latest.speed_kmh.toFixed(1)} km/h
                <span style={{ fontSize: 10, color: "var(--ad-text-muted, #94a3b8)", marginLeft: 4 }}>
                  ({latest.speed_mps.toFixed(1)} m/s)
                </span>
              </div>
            </div>
            <div>
              <div style={{ fontSize: 9, color: "var(--ad-text-muted, #94a3b8)", fontWeight: 700 }}>RANGE DELTA</div>
              <div
                style={{
                  fontSize: 16,
                  fontWeight: 800,
                  fontFamily: "'Roboto Mono', monospace",
                  color: rangeDeltaKm < 0 ? "#ef4444" : "#10b981",
                  display: "flex",
                  alignItems: "center",
                  gap: 3,
                }}
              >
                {rangeDeltaKm < 0 ? <ArrowDownRight size={16} /> : <ArrowUpRight size={16} />}
                {Math.abs(rangeDeltaKm).toFixed(2)} km {rangeDeltaKm < 0 ? "(CLOSING)" : "(OPENING)"}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 9, color: "var(--ad-text-muted, #94a3b8)", fontWeight: 700 }}>LATEST BEARING</div>
              <div style={{ fontSize: 16, fontWeight: 800, fontFamily: "'Roboto Mono', monospace" }}>
                {latest.bearing_deg.toFixed(1)}°
              </div>
            </div>
            <div>
              <div style={{ fontSize: 9, color: "var(--ad-text-muted, #94a3b8)", fontWeight: 700 }}>REPORTING RADAR</div>
              <div style={{ fontSize: 14, fontWeight: 800, color: "#10b981" }}>
                {latest.radar_name || latest.radar_id}
              </div>
            </div>
          </div>
        )}

        {/* Content Body: Chronological Observations Table */}
        <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "12px 18px" }}>
          {loading ? (
            <div style={{ padding: "40px 0", textAlign: "center", color: "var(--ad-text-muted, #94a3b8)" }}>
              Retrieving chronological radar observations...
            </div>
          ) : error ? (
            <div style={{ padding: "40px 0", textAlign: "center", color: "#ef4444" }}>
              {error}
            </div>
          ) : events.length === 0 ? (
            <div style={{ padding: "40px 0", textAlign: "center", color: "var(--ad-text-muted, #94a3b8)" }}>
              No historical sensor observations found for target {targetId}.
            </div>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
              <thead>
                <tr style={{ borderBottom: `2px solid ${isDark ? "var(--ad-border, #334155)" : "#e2e8f0"}`, textAlign: "left", color: "var(--ad-text-muted, #94a3b8)" }}>
                  <th style={{ padding: "8px 6px", fontWeight: 700 }}>#</th>
                  <th style={{ padding: "8px 6px", fontWeight: 700 }}>Observation Time (UTC)</th>
                  <th style={{ padding: "8px 6px", fontWeight: 700 }}>Reporting Radar</th>
                  <th style={{ padding: "8px 6px", fontWeight: 700, textAlign: "right" }}>Range (km)</th>
                  <th style={{ padding: "8px 6px", fontWeight: 700, textAlign: "right" }}>Speed (km/h)</th>
                  <th style={{ padding: "8px 6px", fontWeight: 700, textAlign: "right" }}>Bearing</th>
                  <th style={{ padding: "8px 6px", fontWeight: 700, textAlign: "right" }}>Elevation</th>
                  <th style={{ padding: "8px 6px", fontWeight: 700, textAlign: "center" }}>Quality</th>
                  <th style={{ padding: "8px 6px", fontWeight: 700, textAlign: "center" }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev, idx) => {
                  const prev = idx > 0 ? events[idx - 1] : null;
                  const dR = prev ? ev.range_km - prev.range_km : 0;
                  const dS = prev ? ev.speed_kmh - prev.speed_kmh : 0;

                  return (
                    <tr
                      key={ev.event_id || idx}
                      style={{
                        borderBottom: `1px solid ${isDark ? "rgba(51, 65, 85, 0.4)" : "#f1f5f9"}`,
                        fontFamily: "'Roboto Mono', monospace",
                      }}
                    >
                      <td style={{ padding: "6px 6px", color: "var(--ad-text-muted, #94a3b8)" }}>
                        {idx + 1}
                      </td>
                      <td style={{ padding: "6px 6px", color: isDark ? "#ffffff" : "#0f172a" }}>
                        {formatTimestamp(ev.source_timestamp)}
                      </td>
                      <td style={{ padding: "6px 6px", fontWeight: 700, color: "var(--ad-accent, #00e5ff)", fontFamily: "'Inter', sans-serif" }}>
                        {ev.radar_name || ev.radar_id}
                      </td>
                      <td style={{ padding: "6px 6px", textAlign: "right" }}>
                        <span>{ev.range_km.toFixed(2)} km</span>
                        {prev && (
                          <span
                            style={{
                              marginLeft: 4,
                              fontSize: 9,
                              color: dR < 0 ? "#ef4444" : "#10b981",
                            }}
                          >
                            {dR < 0 ? `▼${Math.abs(dR).toFixed(2)}` : `▲${dR.toFixed(2)}`}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: "6px 6px", textAlign: "right" }}>
                        <span>{ev.speed_kmh.toFixed(1)} km/h</span>
                        {prev && Math.abs(dS) > 0.5 && (
                          <span
                            style={{
                              marginLeft: 4,
                              fontSize: 9,
                              color: dS > 0 ? "#ef4444" : "#10b981",
                            }}
                          >
                            {dS > 0 ? `▲${dS.toFixed(0)}` : `▼${Math.abs(dS).toFixed(0)}`}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: "6px 6px", textAlign: "right" }}>
                        {ev.bearing_deg.toFixed(1)}°
                      </td>
                      <td style={{ padding: "6px 6px", textAlign: "right", color: ev.elevation_deg !== null ? "inherit" : "var(--ad-text-muted, #94a3b8)" }}>
                        {ev.elevation_deg !== null ? `${ev.elevation_deg.toFixed(1)}°` : "N/A"}
                      </td>
                      <td style={{ padding: "6px 6px", textAlign: "center" }}>
                        {ev.confidence !== null ? `${Math.round(ev.confidence * 100)}%` : "N/A"}
                      </td>
                      <td style={{ padding: "6px 6px", textAlign: "center" }}>
                        <span
                          style={{
                            padding: "1px 5px",
                            borderRadius: 3,
                            fontSize: 9,
                            fontWeight: 700,
                            background: ev.track_status === "ACTIVE" ? "rgba(16, 185, 129, 0.2)" : "rgba(100, 116, 139, 0.2)",
                            color: ev.track_status === "ACTIVE" ? "#10b981" : "#94a3b8",
                          }}
                        >
                          {ev.track_status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
