import React, { useState, useEffect, useCallback } from "react";
import {
  X,
  Compass,
  Clock,
  Activity,
  Layers,
  Shield,
  RefreshCw,
  Navigation,
  Lock,
  FileText,
  Radio,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import {
  DFTrackRecord,
  DFTrackHistoryRecord,
  getDFTrack,
  getDFTrackHistory,
  getDFTrackDiagnostics,
  closeDFTrack,
} from "../services/dfIntelligenceApi";
import {
  DFTrackStatusBadge,
  DFTrackQualityBadge,
} from "./DFTrackStatusBadge";

export interface DFTrackDetailModalProps {
  trackId?: string;
  track?: DFTrackRecord | null;
  isOpen?: boolean;
  onClose: () => void;
  onTrackUpdated?: (updated: DFTrackRecord) => void;
}

export const DFTrackDetailModal: React.FC<DFTrackDetailModalProps> = ({
  trackId,
  track: initialTrack,
  isOpen = true,
  onClose,
  onTrackUpdated,
}) => {
  const activeTrackId = trackId || initialTrack?.track_id || "";
  const [track, setTrack] = useState<DFTrackRecord | null>(initialTrack || null);
  const [history, setHistory] = useState<DFTrackHistoryRecord[]>([]);
  const [diagnostics, setDiagnostics] = useState<Record<string, any> | null>(null);
  const [loading, setLoading] = useState<boolean>(!initialTrack);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"kinematics" | "uncertainty" | "history" | "diagnostics">("kinematics");

  // Close track state
  const [closing, setClosing] = useState<boolean>(false);
  const [closeReason, setCloseReason] = useState<string>("OPERATOR_CLOSED");

  const loadData = useCallback(async () => {
    if (!activeTrackId) return;
    try {
      if (!track) setLoading(true);
      setError(null);
      const [trackData, historyData, diagData] = await Promise.all([
        getDFTrack(activeTrackId),
        getDFTrackHistory(activeTrackId, 100),
        getDFTrackDiagnostics(activeTrackId),
      ]);
      setTrack(trackData);
      setHistory(historyData.items || []);
      setDiagnostics(diagData);
    } catch (err: any) {
      console.error("Failed to load track details:", err);
      setError(err?.response?.data?.detail || err?.message || "Failed to load track details");
    } finally {
      setLoading(false);
    }
  }, [activeTrackId, track]);

  useEffect(() => {
    if (isOpen && activeTrackId) {
      loadData();
    }
  }, [isOpen, activeTrackId, loadData]);

  const handleCloseTrack = async () => {
    if (!activeTrackId) return;
    try {
      setClosing(true);
      const updated = await closeDFTrack(activeTrackId, closeReason);
      setTrack(updated);
      if (onTrackUpdated) {
        onTrackUpdated(updated);
      }
    } catch (err: any) {
      console.error("Failed to close track:", err);
      setError(err?.response?.data?.detail || err?.message || "Failed to close track");
    } finally {
      setClosing(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: "rgba(10, 15, 29, 0.82)",
        backdropFilter: "blur(6px)",
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "#0d1527",
          border: "1px solid rgba(56, 189, 248, 0.25)",
          borderRadius: 10,
          width: "100%",
          maxWidth: 960,
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 20px 50px rgba(0,0,0,0.6), 0 0 30px rgba(56, 189, 248, 0.15)",
          color: "#e2e8f0",
          fontFamily: "Inter, sans-serif",
          overflow: "hidden",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: "16px 20px",
            borderBottom: "1px solid rgba(56, 189, 248, 0.2)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "linear-gradient(90deg, rgba(15, 23, 42, 0.95), rgba(30, 41, 59, 0.8))",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                background: "rgba(56, 189, 248, 0.12)",
                border: "1px solid rgba(56, 189, 248, 0.4)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#38bdf8",
              }}
            >
              <Navigation size={20} />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 18, fontWeight: 700, letterSpacing: "0.03em" }}>
                  {track?.track_id || trackId}
                </span>
                {track && <DFTrackStatusBadge status={track.status} size="md" />}
                {track && (
                  <DFTrackQualityBadge
                    level={track.track_quality.level}
                    score={track.track_quality.score}
                    size="md"
                  />
                )}
              </div>
              <div style={{ fontSize: 11, color: "#94a3b8", display: "flex", gap: 12, marginTop: 2 }}>
                <span>Step 16 Kalman Track</span>
                <span>•</span>
                <span>Updates: {track?.update_count ?? "-"}</span>
                <span>•</span>
                <span>Missed: {track?.missed_update_count ?? "-"}</span>
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button
              onClick={loadData}
              disabled={loading}
              style={{
                background: "rgba(30, 41, 59, 0.6)",
                border: "1px solid rgba(148, 163, 184, 0.25)",
                color: "#cbd5e1",
                padding: "6px 10px",
                borderRadius: 6,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 5,
                fontSize: 12,
              }}
              title="Refresh track"
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            </button>
            <button
              onClick={onClose}
              style={{
                background: "transparent",
                border: "none",
                color: "#94a3b8",
                cursor: "pointer",
                padding: 4,
                borderRadius: 4,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div
          style={{
            display: "flex",
            borderBottom: "1px solid rgba(56, 189, 248, 0.15)",
            background: "rgba(15, 23, 42, 0.6)",
            padding: "0 16px",
          }}
        >
          {[
            { id: "kinematics", label: "Kinematics & State", icon: Compass },
            { id: "uncertainty", label: "Uncertainty & Ellipse", icon: Shield },
            { id: "history", label: `History Points (${history.length})`, icon: Clock },
            { id: "diagnostics", label: "Kalman Diagnostics", icon: Activity },
          ].map((tab) => {
            const IconComponent = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "10px 14px",
                  background: "transparent",
                  border: "none",
                  borderBottom: isActive ? "2px solid #38bdf8" : "2px solid transparent",
                  color: isActive ? "#38bdf8" : "#94a3b8",
                  fontSize: 12,
                  fontWeight: isActive ? 600 : 500,
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
              >
                <IconComponent size={14} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body Content */}
        <div style={{ flex: 1, overflowY: "auto", padding: 20 }}>
          {error && (
            <div
              style={{
                padding: "10px 14px",
                background: "rgba(239, 68, 68, 0.15)",
                border: "1px solid rgba(239, 68, 68, 0.4)",
                borderRadius: 6,
                color: "#f87171",
                fontSize: 12,
                marginBottom: 16,
              }}
            >
              {error}
            </div>
          )}

          {loading && !track ? (
            <div style={{ textAlign: "center", padding: "40px 0", color: "#64748b" }}>
              <RefreshCw size={24} className="animate-spin" style={{ margin: "0 auto 10px" }} />
              <div>Loading track kinematics...</div>
            </div>
          ) : !track ? (
            <div style={{ textAlign: "center", padding: "40px 0", color: "#64748b" }}>
              Track not found
            </div>
          ) : (
            <>
              {/* TAB 1: KINEMATICS & STATE */}
              {activeTab === "kinematics" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  {/* Grid Cards */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
                    <div
                      style={{
                        background: "rgba(15, 23, 42, 0.5)",
                        border: "1px solid rgba(56, 189, 248, 0.15)",
                        borderRadius: 8,
                        padding: 12,
                      }}
                    >
                      <div style={{ fontSize: 11, color: "#94a3b8" }}>ESTIMATED SPEED</div>
                      <div style={{ fontSize: 22, fontWeight: 700, color: "#38bdf8", marginTop: 4 }}>
                        {track.velocity.speed_mps !== null && track.velocity.speed_mps !== undefined
                          ? `${track.velocity.speed_mps.toFixed(1)} m/s`
                          : "0.0 m/s"}
                      </div>
                      <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>
                        {track.velocity.speed_mps
                          ? `${(track.velocity.speed_mps * 3.6).toFixed(1)} km/h`
                          : "Stationary / Idle"}
                      </div>
                    </div>

                    <div
                      style={{
                        background: "rgba(15, 23, 42, 0.5)",
                        border: "1px solid rgba(56, 189, 248, 0.15)",
                        borderRadius: 8,
                        padding: 12,
                      }}
                    >
                      <div style={{ fontSize: 11, color: "#94a3b8" }}>COURSE HEADING</div>
                      <div style={{ fontSize: 22, fontWeight: 700, color: "#4ade80", marginTop: 4 }}>
                        {track.velocity.course_deg !== null && track.velocity.course_deg !== undefined
                          ? `${track.velocity.course_deg.toFixed(1)}°`
                          : "—"}
                      </div>
                      <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>
                        {track.velocity.status || "VALID"}
                      </div>
                    </div>

                    <div
                      style={{
                        background: "rgba(15, 23, 42, 0.5)",
                        border: "1px solid rgba(56, 189, 248, 0.15)",
                        borderRadius: 8,
                        padding: 12,
                      }}
                    >
                      <div style={{ fontSize: 11, color: "#94a3b8" }}>UPDATE CONTINUITY</div>
                      <div style={{ fontSize: 22, fontWeight: 700, color: "#fbbf24", marginTop: 4 }}>
                        {track.consecutive_updates}
                      </div>
                      <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>
                        Total Updates: {track.update_count}
                      </div>
                    </div>

                    <div
                      style={{
                        background: "rgba(15, 23, 42, 0.5)",
                        border: "1px solid rgba(56, 189, 248, 0.15)",
                        borderRadius: 8,
                        padding: 12,
                      }}
                    >
                      <div style={{ fontSize: 11, color: "#94a3b8" }}>QUALITY SCORE</div>
                      <div style={{ fontSize: 22, fontWeight: 700, color: "#c084fc", marginTop: 4 }}>
                        {Math.round(track.track_quality.score)}%
                      </div>
                      <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>
                        Level: {track.track_quality.level}
                      </div>
                    </div>
                  </div>

                  {/* Position Summary Table */}
                  <div
                    style={{
                      background: "rgba(15, 23, 42, 0.5)",
                      border: "1px solid rgba(56, 189, 248, 0.15)",
                      borderRadius: 8,
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        padding: "10px 14px",
                        background: "rgba(30, 41, 59, 0.4)",
                        borderBottom: "1px solid rgba(56, 189, 248, 0.1)",
                        fontSize: 12,
                        fontWeight: 600,
                        color: "#94a3b8",
                      }}
                    >
                      COORDINATE & VELOCITY BREAKDOWN
                    </div>
                    <div style={{ padding: 14, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 600, color: "#38bdf8", marginBottom: 8 }}>
                          CURRENT POSITION (WGS84)
                        </div>
                        <div style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 6 }}>
                          <div style={{ display: "flex", justifyContent: "space-between" }}>
                            <span style={{ color: "#64748b" }}>Latitude:</span>
                            <span style={{ fontFamily: "monospace" }}>{track.current_position.latitude.toFixed(6)}°</span>
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between" }}>
                            <span style={{ color: "#64748b" }}>Longitude:</span>
                            <span style={{ fontFamily: "monospace" }}>{track.current_position.longitude.toFixed(6)}°</span>
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between" }}>
                            <span style={{ color: "#64748b" }}>Altitude:</span>
                            <span style={{ fontFamily: "monospace" }}>{track.current_position.altitude.toFixed(1)} m</span>
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between" }}>
                            <span style={{ color: "#64748b" }}>Local ENU (East / North):</span>
                            <span style={{ fontFamily: "monospace" }}>
                              {track.current_position.east_m?.toFixed(1) ?? "-"}m / {track.current_position.north_m?.toFixed(1) ?? "-"}m
                            </span>
                          </div>
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: 11, fontWeight: 600, color: "#38bdf8", marginBottom: 8 }}>
                          VELOCITY COMPONENTS (METRIC)
                        </div>
                        <div style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 6 }}>
                          <div style={{ display: "flex", justifyContent: "space-between" }}>
                            <span style={{ color: "#64748b" }}>East Velocity (V_E):</span>
                            <span style={{ fontFamily: "monospace" }}>
                              {track.velocity.east_mps !== null && track.velocity.east_mps !== undefined
                                ? `${track.velocity.east_mps.toFixed(2)} m/s`
                                : "—"}
                            </span>
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between" }}>
                            <span style={{ color: "#64748b" }}>North Velocity (V_N):</span>
                            <span style={{ fontFamily: "monospace" }}>
                              {track.velocity.north_mps !== null && track.velocity.north_mps !== undefined
                                ? `${track.velocity.north_mps.toFixed(2)} m/s`
                                : "—"}
                            </span>
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between" }}>
                            <span style={{ color: "#64748b" }}>Total 2D Speed:</span>
                            <span style={{ fontFamily: "monospace" }}>
                              {track.velocity.speed_mps !== null && track.velocity.speed_mps !== undefined
                                ? `${track.velocity.speed_mps.toFixed(2)} m/s`
                                : "—"}
                            </span>
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between" }}>
                            <span style={{ color: "#64748b" }}>Filter Model:</span>
                            <span style={{ fontFamily: "monospace" }}>
                              {track.filter_type} v{track.filter_version}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Quality Reasons */}
                  {track.track_quality.reasons && track.track_quality.reasons.length > 0 && (
                    <div
                      style={{
                        background: "rgba(15, 23, 42, 0.5)",
                        border: "1px solid rgba(56, 189, 248, 0.15)",
                        borderRadius: 8,
                        padding: 12,
                      }}
                    >
                      <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 8 }}>
                        TRACK QUALITY AUDIT REASONS
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {track.track_quality.reasons.map((r, i) => (
                          <span
                            key={i}
                            style={{
                              fontSize: 10,
                              fontFamily: "monospace",
                              padding: "2px 8px",
                              borderRadius: 4,
                              background: "rgba(56, 189, 248, 0.12)",
                              border: "1px solid rgba(56, 189, 248, 0.3)",
                              color: "#38bdf8",
                            }}
                          >
                            {r}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Close Track Control */}
                  {track.status !== "CLOSED" && (
                    <div
                      style={{
                        background: "rgba(15, 23, 42, 0.4)",
                        border: "1px solid rgba(239, 68, 68, 0.2)",
                        borderRadius: 8,
                        padding: 12,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 12, fontWeight: 600, color: "#f87171" }}>
                          MANUAL TRACK CLOSURE
                        </div>
                        <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
                          Transition track state to CLOSED. It will stop accepting new localization associations.
                        </div>
                      </div>
                      <button
                        onClick={handleCloseTrack}
                        disabled={closing}
                        style={{
                          background: "rgba(239, 68, 68, 0.15)",
                          border: "1px solid rgba(239, 68, 68, 0.4)",
                          color: "#f87171",
                          padding: "6px 14px",
                          borderRadius: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <Lock size={14} />
                        <span>{closing ? "Closing..." : "Close Track"}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: UNCERTAINTY & ELLIPSE */}
              {activeTab === "uncertainty" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
                    <div
                      style={{
                        background: "rgba(15, 23, 42, 0.5)",
                        border: "1px solid rgba(56, 189, 248, 0.15)",
                        borderRadius: 8,
                        padding: 12,
                      }}
                    >
                      <div style={{ fontSize: 11, color: "#94a3b8" }}>SEMI-MAJOR AXIS (a)</div>
                      <div style={{ fontSize: 20, fontWeight: 700, color: "#38bdf8", marginTop: 4 }}>
                        {track.position_uncertainty?.semi_major_m != null
                          ? `${track.position_uncertainty.semi_major_m.toFixed(1)} m`
                          : "—"}
                      </div>
                      <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>95% Confidence</div>
                    </div>

                    <div
                      style={{
                        background: "rgba(15, 23, 42, 0.5)",
                        border: "1px solid rgba(56, 189, 248, 0.15)",
                        borderRadius: 8,
                        padding: 12,
                      }}
                    >
                      <div style={{ fontSize: 11, color: "#94a3b8" }}>SEMI-MINOR AXIS (b)</div>
                      <div style={{ fontSize: 20, fontWeight: 700, color: "#38bdf8", marginTop: 4 }}>
                        {track.position_uncertainty?.semi_minor_m != null
                          ? `${track.position_uncertainty.semi_minor_m.toFixed(1)} m`
                          : "—"}
                      </div>
                      <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>95% Confidence</div>
                    </div>

                    <div
                      style={{
                        background: "rgba(15, 23, 42, 0.5)",
                        border: "1px solid rgba(56, 189, 248, 0.15)",
                        borderRadius: 8,
                        padding: 12,
                      }}
                    >
                      <div style={{ fontSize: 11, color: "#94a3b8" }}>CIRCULAR ERROR PROBABLE (CEP50)</div>
                      <div style={{ fontSize: 20, fontWeight: 700, color: "#4ade80", marginTop: 4 }}>
                        {track.position_uncertainty?.cep50_m
                          ? `${track.position_uncertainty.cep50_m.toFixed(1)} m`
                          : "—"}
                      </div>
                      <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>50% Radius Estimate</div>
                    </div>
                  </div>

                  {/* Velocity Uncertainty */}
                  <div
                    style={{
                      background: "rgba(15, 23, 42, 0.5)",
                      border: "1px solid rgba(56, 189, 248, 0.15)",
                      borderRadius: 8,
                      padding: 14,
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 600, color: "#38bdf8", marginBottom: 8 }}>
                      KINEMATIC VELOCITY UNCERTAINTY
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, fontSize: 12 }}>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span style={{ color: "#64748b" }}>Speed Standard Deviation:</span>
                        <span style={{ fontFamily: "monospace" }}>
                          {track.velocity_uncertainty?.speed_std_mps
                            ? `±${track.velocity_uncertainty.speed_std_mps.toFixed(2)} m/s`
                            : "—"}
                        </span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span style={{ color: "#64748b" }}>Course Standard Deviation:</span>
                        <span style={{ fontFamily: "monospace" }}>
                          {track.velocity_uncertainty?.course_std_deg
                            ? `±${track.velocity_uncertainty.course_std_deg.toFixed(1)}°`
                            : "—"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: HISTORY POINTS */}
              {activeTab === "history" && (
                <div style={{ overflowX: "auto" }}>
                  <table
                    style={{
                      width: "100%",
                      borderCollapse: "collapse",
                      fontSize: 11,
                      fontFamily: "monospace",
                    }}
                  >
                    <thead>
                      <tr
                        style={{
                          background: "rgba(30, 41, 59, 0.6)",
                          color: "#94a3b8",
                          borderBottom: "1px solid rgba(56, 189, 248, 0.2)",
                          textAlign: "left",
                        }}
                      >
                        <th style={{ padding: "8px 10px" }}>TIME</th>
                        <th style={{ padding: "8px 10px" }}>TYPE</th>
                        <th style={{ padding: "8px 10px" }}>FILTERED (LAT, LON)</th>
                        <th style={{ padding: "8px 10px" }}>SPEED / COURSE</th>
                        <th style={{ padding: "8px 10px" }}>INNOVATION (m)</th>
                        <th style={{ padding: "8px 10px" }}>MAHALANOBIS d_M²</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.map((h) => (
                        <tr
                          key={h.id}
                          style={{
                            borderBottom: "1px solid rgba(56, 189, 248, 0.08)",
                          }}
                        >
                          <td style={{ padding: "6px 10px", color: "#cbd5e1" }}>
                            {h.timestamp ? new Date(h.timestamp).toLocaleTimeString() : "-"}
                          </td>
                          <td style={{ padding: "6px 10px" }}>
                            <span
                              style={{
                                padding: "2px 6px",
                                borderRadius: 3,
                                background:
                                  h.measurement_type === "MEASURED"
                                    ? "rgba(34, 197, 94, 0.15)"
                                    : "rgba(245, 158, 11, 0.15)",
                                color: h.measurement_type === "MEASURED" ? "#4ade80" : "#fbbf24",
                                fontSize: 9,
                              }}
                            >
                              {h.measurement_type}
                            </span>
                          </td>
                          <td style={{ padding: "6px 10px", color: "#38bdf8" }}>
                            {h.filtered_position.latitude.toFixed(5)}°, {h.filtered_position.longitude.toFixed(5)}°
                          </td>
                          <td style={{ padding: "6px 10px" }}>
                            {h.velocity.speed_mps !== null && h.velocity.speed_mps !== undefined
                              ? `${h.velocity.speed_mps.toFixed(1)} m/s`
                              : "-"}{" "}
                            {h.velocity.course_deg !== null && h.velocity.course_deg !== undefined
                              ? `(${h.velocity.course_deg.toFixed(0)}°)`
                              : ""}
                          </td>
                          <td style={{ padding: "6px 10px", color: "#e2e8f0" }}>
                            {h.innovation_distance_m !== null && h.innovation_distance_m !== undefined
                              ? `${h.innovation_distance_m.toFixed(1)}m`
                              : "—"}
                          </td>
                          <td style={{ padding: "6px 10px", color: "#e2e8f0" }}>
                            {h.mahalanobis_distance !== null && h.mahalanobis_distance !== undefined
                              ? h.mahalanobis_distance.toFixed(2)
                              : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* TAB 4: DIAGNOSTICS */}
              {activeTab === "diagnostics" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div
                    style={{
                      background: "rgba(15, 23, 42, 0.6)",
                      border: "1px solid rgba(56, 189, 248, 0.15)",
                      borderRadius: 8,
                      padding: 12,
                    }}
                  >
                    <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 6 }}>
                      FILTER STATE VECTOR x = [E, N, V_E, V_N]^T
                    </div>
                    <pre
                      style={{
                        margin: 0,
                        fontSize: 11,
                        color: "#38bdf8",
                        fontFamily: "monospace",
                        background: "rgba(0,0,0,0.3)",
                        padding: 8,
                        borderRadius: 4,
                      }}
                    >
                      {JSON.stringify(diagnostics?.filter_state?.x || [], null, 2)}
                    </pre>
                  </div>

                  <div
                    style={{
                      background: "rgba(15, 23, 42, 0.6)",
                      border: "1px solid rgba(56, 189, 248, 0.15)",
                      borderRadius: 8,
                      padding: 12,
                    }}
                  >
                    <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 6 }}>
                      FILTER COVARIANCE MATRIX P (4x4)
                    </div>
                    <pre
                      style={{
                        margin: 0,
                        fontSize: 11,
                        color: "#4ade80",
                        fontFamily: "monospace",
                        background: "rgba(0,0,0,0.3)",
                        padding: 8,
                        borderRadius: 4,
                        maxHeight: 180,
                        overflowY: "auto",
                      }}
                    >
                      {JSON.stringify(diagnostics?.filter_state?.P || [], null, 2)}
                    </pre>
                  </div>

                  <div
                    style={{
                      background: "rgba(15, 23, 42, 0.6)",
                      border: "1px solid rgba(56, 189, 248, 0.15)",
                      borderRadius: 8,
                      padding: 12,
                    }}
                  >
                    <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 6 }}>
                      REFERENCE ORIGIN TANGENT PLANE
                    </div>
                    <pre
                      style={{
                        margin: 0,
                        fontSize: 11,
                        color: "#fbbf24",
                        fontFamily: "monospace",
                        background: "rgba(0,0,0,0.3)",
                        padding: 8,
                        borderRadius: 4,
                      }}
                    >
                      {JSON.stringify(diagnostics?.reference_origin || {}, null, 2)}
                    </pre>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
