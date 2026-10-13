import React from "react";
import type { RadarHistorySummary } from "../../../../api/radarHistory";
import { Activity, Radio, Target, ShieldAlert, Clock, Layers } from "lucide-react";

interface RadarHistorySummaryCardsProps {
  summary: RadarHistorySummary | null;
  loading: boolean;
  error: string | null;
  selectedRadarId?: string;
  onSelectRadar?: (radarId: string) => void;
  isDark: boolean;
}

export const RadarHistorySummaryCards: React.FC<RadarHistorySummaryCardsProps> = ({
  summary,
  loading,
  error,
  selectedRadarId,
  onSelectRadar,
  isDark,
}) => {
  const formatTime = (ts: string | null) => {
    if (!ts) return "N/A";
    try {
      const d = new Date(ts);
      return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) +
        " " + d.toLocaleDateString([], { month: "short", day: "numeric" });
    } catch {
      return ts;
    }
  };

  const totalEvents = summary?.total_events ?? 0;
  const uniqueTargets = summary?.unique_targets ?? 0;
  const activeTracks = summary?.active_tracks ?? 0;
  const reportingRadars = summary?.reporting_radars ?? 0;
  const perRadar = summary?.per_radar ?? [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* ── Metric KPI Cards ── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: 10,
        }}
      >
        {/* Card 1: Total Events */}
        <div
          style={{
            background: isDark ? "rgba(15, 23, 42, 0.75)" : "rgba(241, 245, 249, 0.95)",
            border: `1px solid ${isDark ? "rgba(0, 229, 255, 0.25)" : "rgba(2, 132, 199, 0.3)"}`,
            borderRadius: 6,
            padding: "10px 14px",
            display: "flex",
            alignItems: "center",
            gap: 12,
            boxShadow: isDark ? "0 2px 8px rgba(0,0,0,0.4)" : "0 2px 4px rgba(0,0,0,0.05)",
          }}
        >
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 6,
              background: "rgba(0, 229, 255, 0.12)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--ad-accent, #00e5ff)",
            }}
          >
            <Activity size={20} />
          </div>
          <div>
            <div
              style={{
                fontSize: 10,
                color: "var(--ad-text-muted, #94a3b8)",
                letterSpacing: "0.8px",
                fontWeight: 700,
                textTransform: "uppercase",
              }}
            >
              TOTAL DETECTION EVENTS
            </div>
            <div
              style={{
                fontSize: 20,
                fontWeight: 800,
                color: isDark ? "#ffffff" : "#0f172a",
                fontFamily: "'Roboto Mono', monospace",
              }}
            >
              {loading ? "--" : totalEvents.toLocaleString()}
            </div>
          </div>
        </div>

        {/* Card 2: Unique Targets */}
        <div
          style={{
            background: isDark ? "rgba(15, 23, 42, 0.75)" : "rgba(241, 245, 249, 0.95)",
            border: `1px solid ${isDark ? "rgba(16, 185, 129, 0.25)" : "rgba(16, 185, 129, 0.3)"}`,
            borderRadius: 6,
            padding: "10px 14px",
            display: "flex",
            alignItems: "center",
            gap: 12,
            boxShadow: isDark ? "0 2px 8px rgba(0,0,0,0.4)" : "0 2px 4px rgba(0,0,0,0.05)",
          }}
        >
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 6,
              background: "rgba(16, 185, 129, 0.12)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#10b981",
            }}
          >
            <Target size={20} />
          </div>
          <div>
            <div
              style={{
                fontSize: 10,
                color: "var(--ad-text-muted, #94a3b8)",
                letterSpacing: "0.8px",
                fontWeight: 700,
                textTransform: "uppercase",
              }}
            >
              UNIQUE TARGETS OBSERVED
            </div>
            <div
              style={{
                fontSize: 20,
                fontWeight: 800,
                color: isDark ? "#ffffff" : "#0f172a",
                fontFamily: "'Roboto Mono', monospace",
              }}
            >
              {loading ? "--" : uniqueTargets.toLocaleString()}
            </div>
          </div>
        </div>

        {/* Card 3: Active Tracks */}
        <div
          style={{
            background: isDark ? "rgba(15, 23, 42, 0.75)" : "rgba(241, 245, 249, 0.95)",
            border: `1px solid ${isDark ? "rgba(245, 158, 11, 0.25)" : "rgba(245, 158, 11, 0.3)"}`,
            borderRadius: 6,
            padding: "10px 14px",
            display: "flex",
            alignItems: "center",
            gap: 12,
            boxShadow: isDark ? "0 2px 8px rgba(0,0,0,0.4)" : "0 2px 4px rgba(0,0,0,0.05)",
          }}
        >
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 6,
              background: "rgba(245, 158, 11, 0.12)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#f59e0b",
            }}
          >
            <ShieldAlert size={20} />
          </div>
          <div>
            <div
              style={{
                fontSize: 10,
                color: "var(--ad-text-muted, #94a3b8)",
                letterSpacing: "0.8px",
                fontWeight: 700,
                textTransform: "uppercase",
              }}
            >
              ACTIVE TRACKS
            </div>
            <div
              style={{
                fontSize: 20,
                fontWeight: 800,
                color: isDark ? "#ffffff" : "#0f172a",
                fontFamily: "'Roboto Mono', monospace",
              }}
            >
              {loading ? "--" : activeTracks.toLocaleString()}
            </div>
          </div>
        </div>

        {/* Card 4: Reporting Radars */}
        <div
          style={{
            background: isDark ? "rgba(15, 23, 42, 0.75)" : "rgba(241, 245, 249, 0.95)",
            border: `1px solid ${isDark ? "rgba(147, 51, 234, 0.25)" : "rgba(147, 51, 234, 0.3)"}`,
            borderRadius: 6,
            padding: "10px 14px",
            display: "flex",
            alignItems: "center",
            gap: 12,
            boxShadow: isDark ? "0 2px 8px rgba(0,0,0,0.4)" : "0 2px 4px rgba(0,0,0,0.05)",
          }}
        >
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 6,
              background: "rgba(147, 51, 234, 0.12)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#a855f7",
            }}
          >
            <Radio size={20} />
          </div>
          <div>
            <div
              style={{
                fontSize: 10,
                color: "var(--ad-text-muted, #94a3b8)",
                letterSpacing: "0.8px",
                fontWeight: 700,
                textTransform: "uppercase",
              }}
            >
              REPORTING RADARS
            </div>
            <div
              style={{
                fontSize: 20,
                fontWeight: 800,
                color: isDark ? "#ffffff" : "#0f172a",
                fontFamily: "'Roboto Mono', monospace",
              }}
            >
              {loading ? "--" : reportingRadars.toLocaleString()}
            </div>
          </div>
        </div>
      </div>

      {/* ── Per-Radar Detection Breakdown Table ── */}
      <div
        style={{
          background: isDark ? "rgba(15, 23, 42, 0.6)" : "rgba(248, 250, 252, 0.95)",
          border: `1px solid ${isDark ? "var(--ad-border, #334155)" : "#e2e8f0"}`,
          borderRadius: 6,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            padding: "7px 12px",
            background: isDark ? "rgba(30, 41, 59, 0.6)" : "#f1f5f9",
            borderBottom: `1px solid ${isDark ? "rgba(51, 65, 85, 0.6)" : "#e2e8f0"}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span
            style={{
              fontSize: 10,
              fontWeight: 800,
              letterSpacing: "0.8px",
              color: "var(--ad-accent, #00e5ff)",
              textTransform: "uppercase",
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <Layers size={13} />
            PER-RADAR OBSERVATION BREAKDOWN
          </span>
          <span style={{ fontSize: 10, color: "var(--ad-text-muted, #94a3b8)", fontFamily: "'Roboto Mono', monospace" }}>
            {perRadar.length} CONFIGURED SYSTEMS REPORTING
          </span>
        </div>

        {error ? (
          <div style={{ padding: "12px 16px", color: "#ef4444", fontSize: 11 }}>
            Telemetry breakdown unavailable: {error}
          </div>
        ) : perRadar.length === 0 ? (
          <div style={{ padding: "12px 16px", color: "var(--ad-text-muted, #94a3b8)", fontSize: 11 }}>
            {loading ? "Aggregating radar detection logs..." : "No detection events recorded for configured radars in selected time window."}
          </div>
        ) : (
          <div style={{ overflowX: "auto", maxHeight: 150 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
              <thead>
                <tr style={{ background: isDark ? "rgba(15, 23, 42, 0.4)" : "#f8fafc", color: "var(--ad-text-muted, #94a3b8)", textAlign: "left" }}>
                  <th style={{ padding: "6px 12px", fontWeight: 700 }}>Radar Name</th>
                  <th style={{ padding: "6px 12px", fontWeight: 700, textAlign: "right" }}>Detection Events</th>
                  <th style={{ padding: "6px 12px", fontWeight: 700, textAlign: "right" }}>Unique Targets</th>
                  <th style={{ padding: "6px 12px", fontWeight: 700, textAlign: "right" }}>Active Tracks</th>
                  <th style={{ padding: "6px 12px", fontWeight: 700 }}>Last Detection</th>
                </tr>
              </thead>
              <tbody>
                {perRadar.map((r) => {
                  const isSelected = selectedRadarId === r.radar_id;
                  return (
                    <tr
                      key={r.radar_id}
                      onClick={() => onSelectRadar?.(isSelected ? "ALL" : r.radar_id)}
                      style={{
                        borderTop: `1px solid ${isDark ? "rgba(51, 65, 85, 0.3)" : "#f1f5f9"}`,
                        background: isSelected
                          ? isDark
                            ? "rgba(0, 229, 255, 0.12)"
                            : "rgba(2, 132, 199, 0.1)"
                          : "transparent",
                        cursor: onSelectRadar ? "pointer" : "default",
                        transition: "background 0.15s ease",
                      }}
                    >
                      <td style={{ padding: "6px 12px", fontWeight: 700, color: "var(--ad-text, #e2e8f0)" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#10b981" }} />
                          <span>{r.radar_name || r.radar_id}</span>
                        </div>
                      </td>
                      <td style={{ padding: "6px 12px", textAlign: "right", fontFamily: "'Roboto Mono', monospace", fontWeight: 700, color: "var(--ad-accent, #00e5ff)" }}>
                        {r.detection_events.toLocaleString()}
                      </td>
                      <td style={{ padding: "6px 12px", textAlign: "right", fontFamily: "'Roboto Mono', monospace" }}>
                        {r.unique_targets.toLocaleString()}
                      </td>
                      <td style={{ padding: "6px 12px", textAlign: "right", fontFamily: "'Roboto Mono', monospace", color: r.active_tracks > 0 ? "#10b981" : "inherit" }}>
                        {r.active_tracks.toLocaleString()}
                      </td>
                      <td style={{ padding: "6px 12px", fontFamily: "'Roboto Mono', monospace", color: "var(--ad-text-muted, #94a3b8)", fontSize: 10 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <Clock size={11} />
                          {formatTime(r.last_detection)}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
