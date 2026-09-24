import React, { useEffect, useState } from "react";
import { RefreshCw, CheckCircle, AlertTriangle, XCircle, Eye, EyeOff, Radio } from "lucide-react";
import { getTargetSummary, DFTargetSummaryResponse, DFBearingItem } from "../services/dfIntelligenceApi";

interface DFBearingDiagnosticsPanelProps {
  eventId: string | null;
  onSelectEvent?: (id: string) => void;
}

export function DFBearingDiagnosticsPanel({ eventId }: DFBearingDiagnosticsPanelProps) {
  const [summary, setSummary] = useState<DFTargetSummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchSummary = async () => {
    if (!eventId) {
      setSummary(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await getTargetSummary(eventId);
      setSummary(data);
    } catch (err: any) {
      setError(err?.message || "Failed to fetch event summary");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSummary();
  }, [eventId]);

  const bearings = summary?.bearings || [];

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "#0b1329", color: "#f8fafc" }}>
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "10px 14px",
          borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
          background: "#08101d",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Radio size={14} color="#00e5ff" />
          <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.08em", color: "#00e5ff" }}>
            DF BEARING DIAGNOSTICS
          </span>
        </div>
        <button
          onClick={fetchSummary}
          disabled={loading}
          style={{
            background: "transparent",
            border: "1px solid rgba(255, 255, 255, 0.15)",
            color: "#94a3b8",
            padding: "3px 8px",
            borderRadius: 4,
            cursor: "pointer",
            fontSize: 10,
            display: "flex",
            alignItems: "center",
            gap: 4,
          }}
          title="Refresh Diagnostics"
        >
          <RefreshCw size={11} className={loading ? "animate-spin" : ""} />
          <span>REFRESH</span>
        </button>
      </div>

      {/* Event Context Header */}
      <div
        style={{
          padding: "10px 14px",
          background: "rgba(15, 23, 42, 0.6)",
          borderBottom: "1px solid rgba(255, 255, 255, 0.06)",
          fontSize: 11,
          fontFamily: "monospace",
          display: "flex",
          flexDirection: "column",
          gap: 4,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span style={{ color: "#94a3b8" }}>Event ID:</span>
          <span style={{ color: eventId ? "#38bdf8" : "#f87171", fontWeight: 700 }}>
            {eventId || "NO EVENT SELECTED"}
          </span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span style={{ color: "#94a3b8" }}>Localization Mode:</span>
          <span style={{ color: "#4ade80", fontWeight: 600 }}>
            {summary?.localization?.method || "INSUFFICIENT"} ({summary?.localization?.status || "PENDING"})
          </span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span style={{ color: "#94a3b8" }}>Contributing Sensors:</span>
          <span style={{ color: "#facc15", fontWeight: 700 }}>
            {bearings.length} sensor{bearings.length === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      {/* Diagnostics Content */}
      <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
        {!eventId ? (
          <div style={{ textAlign: "center", color: "#64748b", padding: "30px 10px", fontSize: 11 }}>
            Select an RF Event to view bearing diagnostics pipeline status.
          </div>
        ) : error ? (
          <div
            style={{
              padding: 12,
              borderRadius: 6,
              background: "rgba(220, 38, 38, 0.15)",
              border: "1px solid rgba(220, 38, 38, 0.4)",
              color: "#f87171",
              fontSize: 11,
            }}
          >
            <strong>Error:</strong> {error}
          </div>
        ) : bearings.length === 0 ? (
          <div style={{ textAlign: "center", color: "#64748b", padding: "30px 10px", fontSize: 11 }}>
            No DF measurements or bearings associated with this event.
          </div>
        ) : (
          bearings.map((b: DFBearingItem, idx: number) => {
            const hasCoords = b.latitude != null && b.longitude != null && !isNaN(b.latitude) && !isNaN(b.longitude);
            const hasDOA = b.bearing_deg != null && !isNaN(b.bearing_deg);
            const isReady = b.status === "READY" || b.status === "USED";
            const isExcluded = b.status === "EXCLUDED" || b.decision === "EXCLUDED" || b.decision === "REJECTED";
            const isVisibleOnMap = hasCoords && hasDOA && !isExcluded;

            return (
              <div
                key={`${b.system_id}-${idx}`}
                style={{
                  background: "rgba(15, 23, 42, 0.85)",
                  border: `1px solid ${isReady ? "rgba(0, 229, 255, 0.3)" : "rgba(248, 113, 113, 0.4)"}`,
                  borderRadius: 6,
                  padding: 10,
                  fontSize: 11,
                  fontFamily: "monospace",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                {/* Top Row: System ID & Status */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ fontWeight: 800, color: "#00e5ff", fontSize: 12 }}>
                      {b.system_id || b.sensor_id}
                    </span>
                    {b.sensor_id && b.sensor_id !== b.system_id && (
                      <span style={{ color: "#64748b", fontSize: 10 }}>({b.sensor_id})</span>
                    )}
                  </div>
                  <span
                    style={{
                      padding: "1px 6px",
                      borderRadius: 3,
                      fontSize: 9.5,
                      fontWeight: 700,
                      background: isReady ? "rgba(34, 197, 94, 0.2)" : "rgba(239, 68, 68, 0.2)",
                      color: isReady ? "#4ade80" : "#f87171",
                      border: `1px solid ${isReady ? "#22c55e" : "#ef4444"}`,
                    }}
                  >
                    {b.status}
                  </span>
                </div>

                {/* Details Grid */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 8px", fontSize: 10.5 }}>
                  <div>
                    <span style={{ color: "#64748b" }}>Coordinates: </span>
                    <span style={{ color: hasCoords ? "#4ade80" : "#f87171", fontWeight: 600 }}>
                      {hasCoords ? `${b.latitude!.toFixed(4)}°, ${b.longitude!.toFixed(4)}°` : "UNAVAILABLE"}
                    </span>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>Raw DOA: </span>
                    <span style={{ color: "#f8fafc" }}>
                      {b.raw_doa != null ? `${b.raw_doa.toFixed(1)}°` : "N/A"}
                    </span>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>Calibrated DOA: </span>
                    <span style={{ color: b.calibration_applied ? "#38bdf8" : "#94a3b8", fontWeight: 600 }}>
                      {b.calibrated_doa != null ? `${b.calibrated_doa.toFixed(1)}°` : "N/A"}
                    </span>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>Calibration: </span>
                    <span style={{ color: b.calibration_applied ? "#4ade80" : "#fbbf24" }}>
                      {b.calibration_applied ? "VALID" : "RAW / NONE"}
                    </span>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>Quality: </span>
                    <span style={{ color: "#facc15" }}>
                      {b.quality} ({b.quality_score?.toFixed(0) || "80"}/100)
                    </span>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>Map Layer: </span>
                    <span style={{ color: isVisibleOnMap ? "#4ade80" : "#f87171", display: "inline-flex", alignItems: "center", gap: 3 }}>
                      {isVisibleOnMap ? <Eye size={10} /> : <EyeOff size={10} />}
                      {isVisibleOnMap ? "VISIBLE" : "HIDDEN"}
                    </span>
                  </div>
                </div>

                {/* Diagnostic Reason if rejected or excluded */}
                {b.reason && (
                  <div
                    style={{
                      background: "rgba(239, 68, 68, 0.1)",
                      borderLeft: "2px solid #ef4444",
                      padding: "4px 8px",
                      fontSize: 10,
                      color: "#fca5a5",
                      marginTop: 2,
                    }}
                  >
                    <strong>Reason:</strong> {b.reason}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
