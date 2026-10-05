import React from "react";
import { X, Clock, ShieldCheck, AlertTriangle, Activity, Ruler, Info, CheckCircle2, ShieldAlert } from "lucide-react";
import type { TDOAPairwiseItem } from "../services/dfIntelligenceApi";

interface DFTimingDetailModalProps {
  pair: TDOAPairwiseItem | null;
  onClose: () => void;
}

export const DFTimingDetailModal: React.FC<DFTimingDetailModalProps> = ({ pair, onClose }) => {
  if (!pair) return null;

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "VALID":
        return { bg: "rgba(16, 185, 129, 0.15)", border: "#10b981", text: "#34d399", label: "VALID" };
      case "DEGRADED":
        return { bg: "rgba(245, 158, 11, 0.15)", border: "#f59e0b", text: "#fbbf24", label: "DEGRADED" };
      case "INVALID":
        return { bg: "rgba(239, 68, 68, 0.15)", border: "#ef4444", text: "#f87171", label: "INVALID" };
      default:
        return { bg: "rgba(100, 116, 139, 0.15)", border: "#64748b", text: "#94a3b8", label: status };
    }
  };

  const getQualityBadge = (qClass: string) => {
    switch (qClass) {
      case "EXCELLENT":
        return { bg: "rgba(16, 185, 129, 0.2)", border: "#10b981", text: "#34d399" };
      case "GOOD":
        return { bg: "rgba(6, 182, 212, 0.2)", border: "#06b6d4", text: "#22d3ee" };
      case "FAIR":
        return { bg: "rgba(245, 158, 11, 0.2)", border: "#f59e0b", text: "#fbbf24" };
      case "WEAK":
        return { bg: "rgba(249, 115, 22, 0.2)", border: "#f97316", text: "#fb923c" };
      case "INVALID":
      default:
        return { bg: "rgba(239, 68, 68, 0.2)", border: "#ef4444", text: "#f87171" };
    }
  };

  const statusStyle = getStatusBadge(pair.validation_status);
  const qualityStyle = getQualityBadge(pair.quality_class);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "rgba(3, 7, 18, 0.82)",
        backdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 680,
          background: "#080f1e",
          border: "1px solid #142a45",
          borderRadius: 10,
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.75)",
          color: "#e2e8f0",
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
          overflow: "hidden",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: "16px 20px",
            borderBottom: "1px solid #142a45",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "linear-gradient(90deg, #0b172a, #080f1e)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                background: "rgba(0, 229, 255, 0.12)",
                border: "1px solid rgba(0, 229, 255, 0.3)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#00e5ff",
              }}
            >
              <Clock size={18} />
            </div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, letterSpacing: "0.05em", color: "#f8fafc" }}>
                TDOA PAIRWISE AUDIT DETAIL
              </div>
              <div style={{ fontSize: 11, color: "#64748b" }}>
                {pair.receiver_id} <span style={{ color: "#00e5ff" }}>→</span> {pair.reference_receiver_id} (Ref)
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                padding: "3px 8px",
                borderRadius: 4,
                background: statusStyle.bg,
                border: `1px solid ${statusStyle.border}`,
                color: statusStyle.text,
              }}
            >
              {statusStyle.label}
            </span>
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                padding: "3px 8px",
                borderRadius: 4,
                background: qualityStyle.bg,
                border: `1px solid ${qualityStyle.border}`,
                color: qualityStyle.text,
              }}
            >
              {pair.quality_class} ({pair.quality_score.toFixed(0)}/100)
            </span>
            <button
              onClick={onClose}
              style={{
                background: "transparent",
                border: "none",
                color: "#94a3b8",
                cursor: "pointer",
                padding: 4,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div style={{ padding: 20, maxHeight: "75vh", overflowY: "auto", display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Main Δt Hero Callout */}
          <div
            style={{
              background: "rgba(14, 34, 61, 0.6)",
              border: "1px solid #1a3f6a",
              borderRadius: 8,
              padding: 16,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div>
              <div style={{ fontSize: 11, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                Time Difference of Arrival (Δt = t_rx - t_ref)
              </div>
              <div style={{ fontSize: 24, fontWeight: 800, color: "#00e5ff", marginTop: 4 }}>
                {pair.formatted_tdoa}
              </div>
              <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
                {pair.tdoa_nanoseconds >= 0 ? "+" : ""}{pair.tdoa_nanoseconds.toFixed(1)} ns ({pair.tdoa_seconds.toExponential(6)} s)
              </div>
            </div>

            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: 11, color: "#94a3b8", textTransform: "uppercase" }}>Combined Uncertainty</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: "#e2e8f0", marginTop: 4 }}>
                ±{(pair.measurement_uncertainty_seconds * 1e9).toFixed(1)} ns
              </div>
              <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>1-sigma (68.3% confidence)</div>
            </div>
          </div>

          {/* Section: Physical Bound Feasibility */}
          <div style={{ background: "#0c1729", border: "1px solid #142a45", borderRadius: 8, padding: 14 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}>
              <Ruler size={13} color="#00e5ff" />
              PHYSICAL BOUND VALIDATION (|Δt| ≤ d/c + tol)
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, fontSize: 11 }}>
              <div>
                <span style={{ color: "#64748b" }}>Baseline Distance:</span>
                <div style={{ fontWeight: 600, color: "#f8fafc", marginTop: 2 }}>
                  {pair.baseline_distance_m != null ? `${pair.baseline_distance_m.toLocaleString()} m` : "—"}
                </div>
              </div>
              <div>
                <span style={{ color: "#64748b" }}>Max Propagation (d/c):</span>
                <div style={{ fontWeight: 600, color: "#f8fafc", marginTop: 2 }}>
                  {pair.physical_bound_seconds != null ? `${(pair.physical_bound_seconds * 1e6).toFixed(3)} µs` : "—"}
                </div>
              </div>
              <div>
                <span style={{ color: "#64748b" }}>Bound Feasibility:</span>
                <div
                  style={{
                    fontWeight: 700,
                    color: pair.physical_bound_exceeded ? "#ef4444" : "#10b981",
                    marginTop: 2,
                  }}
                >
                  {pair.physical_bound_exceeded ? "VIOLATED (> d/c)" : "SATISFIED"}
                </div>
              </div>
            </div>
          </div>

          {/* Section: Timestamp Audit Trail */}
          <div style={{ background: "#0c1729", border: "1px solid #142a45", borderRadius: 8, padding: 14 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}>
              <Clock size={13} color="#00e5ff" />
              TIMESTAMP & CLOCK CORRECTION AUDIT TRAIL
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 11 }}>
              <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #142a45", paddingBottom: 6 }}>
                <span style={{ color: "#64748b" }}>Receiver Raw Timestamp ({pair.receiver_id}):</span>
                <span style={{ color: "#f1f5f9", fontFamily: "monospace" }}>{pair.raw_receiver_timestamp || "—"}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #142a45", paddingBottom: 6 }}>
                <span style={{ color: "#64748b" }}>Receiver Corrected Timestamp:</span>
                <span style={{ color: "#00e5ff", fontFamily: "monospace" }}>{pair.corrected_receiver_timestamp || "—"}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #142a45", paddingBottom: 6 }}>
                <span style={{ color: "#64748b" }}>Reference Raw Timestamp ({pair.reference_receiver_id}):</span>
                <span style={{ color: "#f1f5f9", fontFamily: "monospace" }}>{pair.raw_reference_timestamp || "—"}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #142a45", paddingBottom: 6 }}>
                <span style={{ color: "#64748b" }}>Reference Corrected Timestamp:</span>
                <span style={{ color: "#00e5ff", fontFamily: "monospace" }}>{pair.corrected_reference_timestamp || "—"}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 2 }}>
                <span style={{ color: "#64748b" }}>Clock Uncertainty Component (1-sigma):</span>
                <span style={{ color: "#fbbf24" }}>±{(pair.clock_uncertainty_seconds * 1e9).toFixed(1)} ns</span>
              </div>
            </div>
          </div>

          {/* Section: Diagnostic Reason Codes */}
          <div style={{ background: "#0c1729", border: "1px solid #142a45", borderRadius: 8, padding: 14 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}>
              <ShieldAlert size={13} color="#f59e0b" />
              MACHINE-READABLE REASON CODES & ASSESSMENTS
            </div>

            {pair.reason_codes && pair.reason_codes.length > 0 ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {pair.reason_codes.map((code, idx) => (
                  <span
                    key={idx}
                    style={{
                      fontSize: 10,
                      fontWeight: 600,
                      padding: "4px 8px",
                      borderRadius: 4,
                      background: "rgba(245, 158, 11, 0.12)",
                      border: "1px solid rgba(245, 158, 11, 0.3)",
                      color: "#fbbf24",
                    }}
                  >
                    {code}
                  </span>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: 11, color: "#10b981", display: "flex", alignItems: "center", gap: 6 }}>
                <CheckCircle2 size={13} /> All physical bounds, clock synchronization, and timing consistency requirements verified.
              </div>
            )}
          </div>

          {/* Compliance & Separation Notice */}
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 6,
              background: "rgba(6, 182, 212, 0.05)",
              border: "1px solid rgba(6, 182, 212, 0.2)",
              fontSize: 10,
              color: "#94a3b8",
              lineHeight: 1.5,
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
            }}
          >
            <Info size={14} color="#00e5ff" style={{ marginTop: 2, flexShrink: 0 }} />
            <div>
              <strong style={{ color: "#e2e8f0" }}>TDOA Timing Layer Notice (Step 12):</strong> This panel provides auditable,
              reference-relative Time Difference of Arrival (Δt) diagnostics. AOA and TDOA pipelines operate independently; no hybrid
              AOA+TDOA spatial localization or military certification is performed.
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div
          style={{
            padding: "12px 20px",
            borderTop: "1px solid #142a45",
            background: "#080f1e",
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
          }}
        >
          <button
            onClick={onClose}
            style={{
              padding: "6px 16px",
              background: "rgba(14, 42, 69, 0.8)",
              border: "1px solid #1a3f6a",
              borderRadius: 6,
              color: "#e2e8f0",
              fontSize: 12,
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
