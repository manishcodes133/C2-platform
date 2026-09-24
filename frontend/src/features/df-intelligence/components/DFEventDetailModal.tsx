import React, { useState, useEffect, useCallback } from "react";
import {
  X,
  Radio,
  Clock,
  Layers,
  ArrowRightLeft,
  AlertTriangle,
  Lock,
  RefreshCw,
  FileText,
  Activity,
  User,
  History,
} from "lucide-react";
import {
  DFEventRecord,
  DFEventDetailResponse,
  DFEventObservationItem,
  getDFEventDetail,
  closeDFEvent,
  reassignDFEventObservation,
} from "../services/dfIntelligenceApi";
import {
  DFEventStatusBadge,
  DFCorrelationQualityBadge,
} from "./DFEventStatusBadge";

interface DFEventDetailModalProps {
  eventId: string;
  isOpen: boolean;
  onClose: () => void;
  onEventUpdated?: (updated: DFEventRecord) => void;
}

export const DFEventDetailModal: React.FC<DFEventDetailModalProps> = ({
  eventId,
  isOpen,
  onClose,
  onEventUpdated,
}) => {
  const [data, setData] = useState<DFEventDetailResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Reassignment Modal/Form state
  const [selectedObs, setSelectedObs] = useState<DFEventObservationItem | null>(null);
  const [targetEventId, setTargetEventId] = useState<string>("");
  const [reassignReason, setReassignReason] = useState<string>("");
  const [reassigning, setReassigning] = useState<boolean>(false);
  const [reassignSuccess, setReassignSuccess] = useState<string | null>(null);

  // Close Event state
  const [closing, setClosing] = useState<boolean>(false);
  const [closeReason, setCloseReason] = useState<string>("MANUAL_OPERATOR_CLOSE");

  const loadDetail = useCallback(async () => {
    if (!eventId) return;
    try {
      setLoading(true);
      setError(null);
      const res = await getDFEventDetail(eventId);
      setData(res);
    } catch (err: any) {
      console.error("Failed to load event detail", err);
      setError(err?.response?.data?.detail || "Failed to load event details");
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    if (isOpen && eventId) {
      loadDetail();
    }
  }, [isOpen, eventId, loadDetail]);

  const handleCloseEvent = async () => {
    if (!data?.event) return;
    try {
      setClosing(true);
      const updated = await closeDFEvent(data.event.event_id, closeReason);
      setData((prev) => (prev ? { ...prev, event: updated } : null));
      if (onEventUpdated) onEventUpdated(updated);
    } catch (err: any) {
      alert(err?.response?.data?.detail || "Failed to close event");
    } finally {
      setClosing(false);
    }
  };

  const handleReassignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedObs || !targetEventId.trim() || !reassignReason.trim()) return;

    try {
      setReassigning(true);
      setReassignSuccess(null);
      const updatedRes = await reassignDFEventObservation(targetEventId.trim(), {
        observation_id: selectedObs.id,
        target_event_id: targetEventId.trim(),
        reason: reassignReason.trim(),
        performed_by: "OPERATOR",
      });
      setReassignSuccess(`Observation reassigned to ${targetEventId}!`);
      setSelectedObs(null);
      setTargetEventId("");
      setReassignReason("");
      await loadDetail();
      if (onEventUpdated && updatedRes.event) {
        onEventUpdated(updatedRes.event);
      }
    } catch (err: any) {
      alert(err?.response?.data?.detail || "Failed to reassign observation");
    } finally {
      setReassigning(false);
    }
  };

  if (!isOpen) return null;

  const event = data?.event;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0, 0, 0, 0.75)",
        backdropFilter: "blur(6px)",
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 900,
          maxHeight: "90vh",
          backgroundColor: "#0b1329",
          border: "1px solid rgba(0, 229, 255, 0.3)",
          borderRadius: 8,
          boxShadow: "0 20px 50px rgba(0,0,0,0.8), 0 0 20px rgba(0, 229, 255, 0.15)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          color: "#e2e8f0",
          fontFamily: "'Inter', sans-serif",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "14px 20px",
            borderBottom: "1px solid rgba(255, 255, 255, 0.1)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "linear-gradient(180deg, rgba(14, 28, 54, 0.8) 0%, rgba(11, 19, 41, 0.8) 100%)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 6,
                background: "rgba(0, 229, 255, 0.15)",
                border: "1px solid rgba(0, 229, 255, 0.3)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#00e5ff",
              }}
            >
              <Radio size={16} />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 15, fontWeight: 700, fontFamily: "monospace", color: "#00e5ff" }}>
                  {eventId}
                </span>
                {event && <DFEventStatusBadge status={event.status} size="sm" />}
                {event && (
                  <DFCorrelationQualityBadge
                    quality={event.correlation_quality}
                    score={event.correlation_score}
                    size="sm"
                  />
                )}
              </div>
              <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>
                Canonical Multi-Receiver Common RF Observation Event
              </div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button
              onClick={loadDetail}
              title="Refresh"
              style={{
                background: "transparent",
                border: "none",
                color: "#94a3b8",
                cursor: "pointer",
                padding: 4,
                borderRadius: 4,
                display: "flex",
                alignItems: "center",
              }}
            >
              <RefreshCw size={15} />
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
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div style={{ flex: 1, overflowY: "auto", padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
          {loading && (
            <div style={{ padding: 40, textAlign: "center", color: "#94a3b8" }}>
              Loading canonical event details...
            </div>
          )}

          {error && (
            <div
              style={{
                padding: "10px 14px",
                background: "rgba(239, 68, 68, 0.15)",
                border: "1px solid rgba(239, 68, 68, 0.4)",
                borderRadius: 6,
                color: "#f87171",
                fontSize: 12,
              }}
            >
              {error}
            </div>
          )}

          {reassignSuccess && (
            <div
              style={{
                padding: "8px 12px",
                background: "rgba(34, 197, 94, 0.15)",
                border: "1px solid rgba(34, 197, 94, 0.4)",
                borderRadius: 6,
                color: "#4ade80",
                fontSize: 12,
              }}
            >
              {reassignSuccess}
            </div>
          )}

          {event && (
            <>
              {/* Event Attributes Grid */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                  gap: 12,
                  background: "rgba(15, 23, 42, 0.6)",
                  border: "1px solid rgba(255, 255, 255, 0.08)",
                  borderRadius: 6,
                  padding: 14,
                }}
              >
                <div>
                  <div style={{ fontSize: 10, color: "#64748b", textTransform: "uppercase", fontWeight: 700 }}>
                    Center Frequency
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "#f8fafc", marginTop: 2 }}>
                    {event.reference_frequency_mhz.toFixed(4)} MHz
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: 10, color: "#64748b", textTransform: "uppercase", fontWeight: 700 }}>
                    Bandwidth
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "#f8fafc", marginTop: 2 }}>
                    {event.bandwidth_khz ? `${event.bandwidth_khz.toFixed(1)} kHz` : "—"}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: 10, color: "#64748b", textTransform: "uppercase", fontWeight: 700 }}>
                    Signal / Emitter ID
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "#38bdf8", marginTop: 2, fontFamily: "monospace" }}>
                    {event.signal_id || "UNIDENTIFIED"}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: 10, color: "#64748b", textTransform: "uppercase", fontWeight: 700 }}>
                    Modulation
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "#f8fafc", marginTop: 2 }}>
                    {event.modulation_type || "UNKNOWN"}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: 10, color: "#64748b", textTransform: "uppercase", fontWeight: 700 }}>
                    First Arrival
                  </div>
                  <div style={{ fontSize: 11, color: "#cbd5e1", marginTop: 2, fontFamily: "monospace" }}>
                    {new Date(event.first_observation_time).toISOString().replace("T", " ").replace("Z", "")}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: 10, color: "#64748b", textTransform: "uppercase", fontWeight: 700 }}>
                    Burst Span (Duration)
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: "#cbd5e1", marginTop: 2 }}>
                    {event.event_duration_ns !== null && event.event_duration_ns !== undefined
                      ? event.event_duration_ns < 1000
                        ? `${event.event_duration_ns} ns`
                        : event.event_duration_ns < 1000000
                        ? `${(event.event_duration_ns / 1000).toFixed(1)} µs`
                        : `${(event.event_duration_ns / 1000000).toFixed(2)} ms`
                      : "—"}
                  </div>
                </div>
              </div>

              {/* Participating Receivers & Correlation Reasons */}
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase" }}>
                    Participating Receivers ({event.receiver_count})
                  </span>
                  <span style={{ fontSize: 11, color: "#64748b" }}>
                    Reassignment Count: {event.reassignment_count}
                  </span>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {event.participating_receivers.map((rx) => (
                    <span
                      key={rx}
                      style={{
                        padding: "3px 8px",
                        borderRadius: 4,
                        background: "rgba(0, 229, 255, 0.12)",
                        border: "1px solid rgba(0, 229, 255, 0.3)",
                        fontSize: 11,
                        fontFamily: "monospace",
                        color: "#00e5ff",
                        fontWeight: 600,
                      }}
                    >
                      {rx}
                    </span>
                  ))}
                </div>
              </div>

              {/* Correlation Reasons Chips */}
              {event.correlation_reasons && event.correlation_reasons.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                    Correlation Reasons & Diagnostics
                  </span>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {event.correlation_reasons.map((r, i) => {
                      const isWarn = r.includes("ONLY") || r.includes("MISMATCH") || r.includes("AMBIGUOUS");
                      return (
                        <span
                          key={i}
                          style={{
                            padding: "2px 7px",
                            borderRadius: 4,
                            background: isWarn ? "rgba(245, 158, 11, 0.12)" : "rgba(34, 197, 94, 0.1)",
                            border: `1px solid ${isWarn ? "rgba(245, 158, 11, 0.3)" : "rgba(34, 197, 94, 0.25)"}`,
                            fontSize: 10,
                            fontFamily: "monospace",
                            color: isWarn ? "#fbbf24" : "#4ade80",
                          }}
                        >
                          {r}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Associated Observations Table */}
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: "#e2e8f0" }}>
                  Associated Receiver Observations ({data?.observations?.length || 0})
                </span>
                <div
                  style={{
                    border: "1px solid rgba(255, 255, 255, 0.08)",
                    borderRadius: 6,
                    overflow: "hidden",
                  }}
                >
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                    <thead>
                      <tr style={{ background: "rgba(15, 23, 42, 0.9)", color: "#94a3b8", textAlign: "left" }}>
                        <th style={{ padding: "7px 10px" }}>Receiver</th>
                        <th style={{ padding: "7px 10px" }}>Timestamp</th>
                        <th style={{ padding: "7px 10px" }}>Freq (MHz)</th>
                        <th style={{ padding: "7px 10px" }}>DoA (deg)</th>
                        <th style={{ padding: "7px 10px" }}>SNR / Quality</th>
                        <th style={{ padding: "7px 10px", textAlign: "right" }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data?.observations && data.observations.length > 0 ? (
                        data.observations.map((obs) => (
                          <tr
                            key={obs.id}
                            style={{
                              borderTop: "1px solid rgba(255, 255, 255, 0.05)",
                              background: "rgba(11, 19, 41, 0.4)",
                            }}
                          >
                            <td style={{ padding: "7px 10px", fontFamily: "monospace", color: "#38bdf8", fontWeight: 600 }}>
                              {obs.receiver_id}
                            </td>
                            <td style={{ padding: "7px 10px", fontFamily: "monospace", color: "#cbd5e1" }}>
                              {new Date(obs.timestamp).toISOString().slice(11, 23)}
                            </td>
                            <td style={{ padding: "7px 10px", color: "#f8fafc" }}>
                              {obs.frequency_mhz?.toFixed(4) || "—"}
                            </td>
                            <td style={{ padding: "7px 10px", color: "#f8fafc" }}>
                              {obs.calibrated_doa !== undefined && obs.calibrated_doa !== null
                                ? `${obs.calibrated_doa.toFixed(1)}°`
                                : obs.doa_deg !== undefined && obs.doa_deg !== null
                                ? `${obs.doa_deg.toFixed(1)}° (raw)`
                                : "—"}
                            </td>
                            <td style={{ padding: "7px 10px" }}>
                              {obs.snr_db !== undefined && obs.snr_db !== null ? `${obs.snr_db.toFixed(1)} dB` : "—"}
                            </td>
                            <td style={{ padding: "7px 10px", textAlign: "right" }}>
                              <button
                                onClick={() => {
                                  setSelectedObs(obs);
                                  setTargetEventId("");
                                  setReassignReason("");
                                }}
                                style={{
                                  padding: "3px 7px",
                                  borderRadius: 4,
                                  border: "1px solid rgba(0, 229, 255, 0.3)",
                                  background: "rgba(0, 229, 255, 0.1)",
                                  color: "#00e5ff",
                                  fontSize: 10,
                                  fontWeight: 600,
                                  cursor: "pointer",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 4,
                                }}
                              >
                                <ArrowRightLeft size={10} />
                                Reassign
                              </button>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={6} style={{ padding: 14, textAlign: "center", color: "#64748b" }}>
                            No raw observations linked to this event.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Reassignment Modal/Form */}
              {selectedObs && (
                <form
                  onSubmit={handleReassignSubmit}
                  style={{
                    padding: 12,
                    background: "rgba(0, 229, 255, 0.05)",
                    border: "1px solid rgba(0, 229, 255, 0.25)",
                    borderRadius: 6,
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: "#00e5ff" }}>
                      Reassign Observation ({selectedObs.receiver_id} at {new Date(selectedObs.timestamp).toISOString().slice(11, 19)})
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedObs(null)}
                      style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer" }}
                    >
                      <X size={14} />
                    </button>
                  </div>
                  <div style={{ display: "flex", gap: 10 }}>
                    <input
                      type="text"
                      placeholder="Target Event ID (e.g. EVT-20260914-000042)"
                      value={targetEventId}
                      onChange={(e) => setTargetEventId(e.target.value)}
                      required
                      style={{
                        flex: 1,
                        padding: "6px 10px",
                        background: "#08101d",
                        border: "1px solid #334155",
                        borderRadius: 4,
                        color: "#f8fafc",
                        fontSize: 11,
                        fontFamily: "monospace",
                      }}
                    />
                    <input
                      type="text"
                      placeholder="Reason for reassignment"
                      value={reassignReason}
                      onChange={(e) => setReassignReason(e.target.value)}
                      required
                      style={{
                        flex: 1.5,
                        padding: "6px 10px",
                        background: "#08101d",
                        border: "1px solid #334155",
                        borderRadius: 4,
                        color: "#f8fafc",
                        fontSize: 11,
                      }}
                    />
                    <button
                      type="submit"
                      disabled={reassigning}
                      style={{
                        padding: "6px 14px",
                        background: "#00e5ff",
                        border: "none",
                        borderRadius: 4,
                        color: "#08101d",
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {reassigning ? "Reassigning..." : "Submit Reassignment"}
                    </button>
                  </div>
                </form>
              )}

              {/* Reassignment Audit History */}
              {data?.reassignments && data.reassignments.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase" }}>
                    Audit History ({data.reassignments.length})
                  </span>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {data.reassignments.map((log) => (
                      <div
                        key={log.id}
                        style={{
                          padding: "8px 12px",
                          background: "rgba(15, 23, 42, 0.5)",
                          border: "1px solid rgba(255, 255, 255, 0.06)",
                          borderRadius: 6,
                          fontSize: 11,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <div>
                          <span style={{ color: "#38bdf8", fontFamily: "monospace" }}>
                            {log.source_event_id || "SEEDED"}
                          </span>
                          {" -> "}
                          <span style={{ color: "#4ade80", fontFamily: "monospace", fontWeight: 700 }}>
                            {log.target_event_id}
                          </span>
                          <span style={{ marginLeft: 8, color: "#94a3b8" }}>
                            Reason: "{log.reason}"
                          </span>
                        </div>
                        <div style={{ fontSize: 10, color: "#64748b" }}>
                          by {log.performed_by} at {new Date(log.created_at).toLocaleTimeString()}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div
          style={{
            padding: "12px 20px",
            borderTop: "1px solid rgba(255, 255, 255, 0.1)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "#08101d",
          }}
        >
          {event && !event.is_closed ? (
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <input
                type="text"
                placeholder="Reason for closing"
                value={closeReason}
                onChange={(e) => setCloseReason(e.target.value)}
                style={{
                  padding: "5px 10px",
                  background: "#0b1329",
                  border: "1px solid #334155",
                  borderRadius: 4,
                  color: "#e2e8f0",
                  fontSize: 11,
                }}
              />
              <button
                onClick={handleCloseEvent}
                disabled={closing}
                style={{
                  padding: "6px 12px",
                  borderRadius: 4,
                  background: "rgba(239, 68, 68, 0.15)",
                  border: "1px solid rgba(239, 68, 68, 0.4)",
                  color: "#f87171",
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                <Lock size={12} />
                {closing ? "Closing..." : "Close Event Window"}
              </button>
            </div>
          ) : (
            <div style={{ fontSize: 11, color: "#64748b" }}>
              {event?.is_closed ? `Event is CLOSED (${event.close_reason || "Locked"})` : ""}
            </div>
          )}

          <button
            onClick={onClose}
            style={{
              padding: "6px 16px",
              borderRadius: 4,
              background: "#1e293b",
              border: "1px solid #334155",
              color: "#f8fafc",
              fontSize: 11,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
