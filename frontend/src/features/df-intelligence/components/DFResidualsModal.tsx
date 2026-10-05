import React, { useEffect, useState } from "react";
import {
  X,
  Target,
  Activity,
  Compass,
  AlertTriangle,
  CheckCircle2,
  AlertOctagon,
  ShieldCheck,
  Maximize2,
  CircleDot,
  Radio,
  Sliders,
  Filter,
} from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import type { AOALocalizationResult } from "../services/dfIntelligenceApi";

interface Props {
  aoaResult: AOALocalizationResult | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function DFResidualsModal({ aoaResult, isOpen, onClose }: Props) {
  const { theme } = useTheme();
  const [filterDecision, setFilterDecision] = useState<"ALL" | "USED" | "DOWN_WEIGHTED" | "REJECTED">("ALL");

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !aoaResult) return null;

  const isDark = theme?.mode !== "light";
  const colors = theme?.colors || {
    background: "#060d1a",
    surface: "#0b1a2e",
    border: "#0e2a45",
    primary: "#00e5ff",
    textPrimary: "#e8f3ff",
    textSecondary: "#b8c7d9",
    textMuted: "#7f93aa",
  };

  const geoQuality = (aoaResult.geometry_quality || "UNKNOWN").toUpperCase();
  const geoColor =
    geoQuality === "GOOD"
      ? "#34d399"
      : geoQuality === "MODERATE"
      ? "#38bdf8"
      : geoQuality === "POOR"
      ? "#fbbf24"
      : "#f87171";

  const statusColor =
    aoaResult.status === "VALID"
      ? "#34d399"
      : aoaResult.status === "INSUFFICIENT_DATA"
      ? "#fbbf24"
      : "#f87171";

  const u = aoaResult.uncertainty;

  const filteredSensors = aoaResult.sensors.filter((s) => {
    if (filterDecision === "ALL") return true;
    const dec = s.decision ?? (s.is_outlier ? "DOWN_WEIGHTED" : "USED");
    return dec === filterDecision;
  });

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(3, 7, 18, 0.75)",
        backdropFilter: "blur(6px)",
        padding: "16px",
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "960px",
          maxHeight: "92vh",
          backgroundColor: isDark ? "#0b1928" : "#ffffff",
          border: `1px solid ${isDark ? "rgba(0, 229, 255, 0.25)" : "#cbd5e1"}`,
          borderRadius: "12px",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.6)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          color: colors.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: "16px 20px",
            borderBottom: `1px solid ${colors.border}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            backgroundColor: isDark ? "rgba(0, 229, 255, 0.04)" : "#f8fafc",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "8px",
                backgroundColor: "rgba(52, 211, 153, 0.15)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#34d399",
              }}
            >
              <Target size={20} />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <h3
                  style={{
                    fontSize: "15px",
                    fontWeight: 700,
                    letterSpacing: "0.05em",
                    margin: 0,
                    textTransform: "uppercase",
                  }}
                >
                  Step 9 Robust AOA Diagnostics & Residuals
                </h3>
                <span
                  style={{
                    fontSize: "11px",
                    fontFamily: "monospace",
                    fontWeight: 700,
                    padding: "2px 6px",
                    borderRadius: "4px",
                    backgroundColor: "rgba(0, 229, 255, 0.15)",
                    color: "#00e5ff",
                    border: "1px solid rgba(0, 229, 255, 0.3)",
                  }}
                >
                  {aoaResult.algorithm_version}
                </span>
                <span
                  style={{
                    fontSize: "10px",
                    fontWeight: 700,
                    padding: "2px 6px",
                    borderRadius: "4px",
                    backgroundColor: `${statusColor}22`,
                    color: statusColor,
                    border: `1px solid ${statusColor}55`,
                  }}
                >
                  {aoaResult.status}
                </span>
              </div>
              <p
                style={{
                  fontSize: "12px",
                  color: colors.textMuted,
                  margin: "2px 0 0 0",
                }}
              >
                Direct non-linear IRLS optimization • Outlier down-weighting & rejection • Huber loss
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              color: colors.textMuted,
              padding: "6px",
              borderRadius: "6px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div style={{ padding: "20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "16px" }}>
          {/* Step 9 IRLS Robust Optimization Summary Card */}
          <div
            style={{
              backgroundColor: isDark ? "rgba(14, 42, 69, 0.45)" : "#f0f9ff",
              border: `1px solid ${isDark ? "rgba(56, 189, 248, 0.3)" : "#bae6fd"}`,
              borderRadius: "8px",
              padding: "14px 16px",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <ShieldCheck size={16} color="#38bdf8" />
                <span style={{ fontSize: "12px", fontWeight: 700, color: "#38bdf8", letterSpacing: "0.04em" }}>
                  IRLS ROBUST ESTIMATION & OUTLIER CONTROL
                </span>
                <span
                  style={{
                    fontSize: "10px",
                    fontFamily: "monospace",
                    fontWeight: 700,
                    padding: "2px 6px",
                    borderRadius: "4px",
                    backgroundColor: "rgba(56, 189, 248, 0.15)",
                    color: "#38bdf8",
                  }}
                >
                  {aoaResult.outlier_policy_version ?? "OUTLIER-POLICY-v1"}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px" }}>
                <span style={{ color: "#34d399", fontWeight: 700 }}>{aoaResult.used_sensor_count} Used</span>
                <span style={{ color: colors.textMuted }}>•</span>
                <span style={{ color: (aoaResult.down_weighted_sensor_count ?? 0) > 0 ? "#fbbf24" : colors.textMuted, fontWeight: 700 }}>
                  {aoaResult.down_weighted_sensor_count ?? 0} Down-Weighted
                </span>
                <span style={{ color: colors.textMuted }}>•</span>
                <span style={{ color: (aoaResult.rejected_sensor_count ?? 0) > 0 ? "#f87171" : colors.textMuted, fontWeight: 700 }}>
                  {aoaResult.rejected_sensor_count ?? 0} Rejected
                </span>
                <span style={{ color: colors.textMuted }}>•</span>
                <span style={{ color: colors.textMuted, fontWeight: 600 }}>
                  {aoaResult.excluded_sensors?.length ?? 0} Excluded
                </span>
              </div>
            </div>

            {/* Before vs After Optimization Comparison Strip */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                gap: "10px",
                padding: "10px 12px",
                backgroundColor: isDark ? "rgba(6, 13, 26, 0.6)" : "#ffffff",
                borderRadius: "6px",
                border: `1px solid ${colors.border}`,
                fontSize: "11px",
              }}
            >
              <div>
                <span style={{ color: colors.textMuted, textTransform: "uppercase", fontSize: "10px", fontWeight: 600 }}>
                  Pass 0 Initial Solution
                </span>
                <div style={{ fontFamily: "monospace", color: colors.textSecondary, marginTop: "2px" }}>
                  {aoaResult.initial_lat != null && aoaResult.initial_lon != null
                    ? `${aoaResult.initial_lat.toFixed(5)}°, ${aoaResult.initial_lon.toFixed(5)}°`
                    : "N/A"}
                </div>
                <div style={{ color: colors.textMuted, marginTop: "1px" }}>
                  RMS: {aoaResult.initial_residual_rms_deg != null ? `${aoaResult.initial_residual_rms_deg}°` : "N/A"} • Cost: {aoaResult.initial_cost?.toFixed(2) ?? "N/A"}
                </div>
              </div>

              <div>
                <span style={{ color: colors.textMuted, textTransform: "uppercase", fontSize: "10px", fontWeight: 600 }}>
                  Final Robust Solution
                </span>
                <div style={{ fontFamily: "monospace", color: "#34d399", fontWeight: 700, marginTop: "2px" }}>
                  {aoaResult.estimated_lat != null && aoaResult.estimated_lon != null
                    ? `${aoaResult.estimated_lat.toFixed(5)}°, ${aoaResult.estimated_lon.toFixed(5)}°`
                    : "N/A"}
                </div>
                <div style={{ color: "#34d399", marginTop: "1px" }}>
                  RMS: {aoaResult.residual_rms_deg != null ? `${aoaResult.residual_rms_deg}°` : "N/A"} • Cost: {aoaResult.cost?.toFixed(2) ?? "N/A"}
                </div>
              </div>

              <div>
                <span style={{ color: colors.textMuted, textTransform: "uppercase", fontSize: "10px", fontWeight: 600 }}>
                  Optimization Delta
                </span>
                <div style={{ fontWeight: 700, color: "#38bdf8", marginTop: "2px" }}>
                  {aoaResult.initial_residual_rms_deg != null && aoaResult.residual_rms_deg != null
                    ? aoaResult.initial_residual_rms_deg > aoaResult.residual_rms_deg
                      ? `RMS Improved: ${(aoaResult.initial_residual_rms_deg - aoaResult.residual_rms_deg).toFixed(2)}° (${(
                          ((aoaResult.initial_residual_rms_deg - aoaResult.residual_rms_deg) /
                            aoaResult.initial_residual_rms_deg) *
                          100
                        ).toFixed(0)}%)`
                      : "Stable Optimization"
                    : "Robust Converged"}
                </div>
                <div style={{ color: colors.textMuted, marginTop: "1px" }}>
                  Solver Passes: {aoaResult.sensors[0]?.iteration ?? 1} • Huber Loss Active
                </div>
              </div>
            </div>
          </div>

          {/* KPI Cards */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: "12px",
            }}
          >
            {/* Position Estimate */}
            <div
              style={{
                backgroundColor: isDark ? "rgba(11, 26, 46, 0.8)" : "#f1f5f9",
                border: `1px solid ${colors.border}`,
                borderRadius: "8px",
                padding: "12px",
              }}
            >
              <span style={{ fontSize: "11px", color: colors.textMuted, textTransform: "uppercase", fontWeight: 600 }}>
                AOA Position (WGS84 / ENU)
              </span>
              <div style={{ fontSize: "13px", fontFamily: "monospace", fontWeight: 700, marginTop: "4px", color: "#34d399" }}>
                {aoaResult.estimated_lat != null && aoaResult.estimated_lon != null
                  ? `${aoaResult.estimated_lat.toFixed(6)}°, ${aoaResult.estimated_lon.toFixed(6)}°`
                  : "NOT_CONVERGED"}
              </div>
              <div style={{ fontSize: "11px", fontFamily: "monospace", color: "#38bdf8", marginTop: "2px" }}>
                {aoaResult.estimated_east_m != null && aoaResult.estimated_north_m != null
                  ? `ENU: ${aoaResult.estimated_east_m >= 0 ? "+" : ""}${aoaResult.estimated_east_m.toFixed(1)}m E, ${aoaResult.estimated_north_m >= 0 ? "+" : ""}${aoaResult.estimated_north_m.toFixed(1)}m N`
                  : `Sensors: ${aoaResult.used_sensor_count} / ${aoaResult.sensor_count} used`}
              </div>
            </div>

            {/* Geometry Quality */}
            <div
              style={{
                backgroundColor: isDark ? "rgba(11, 26, 46, 0.8)" : "#f1f5f9",
                border: `1px solid ${colors.border}`,
                borderRadius: "8px",
                padding: "12px",
              }}
            >
              <span style={{ fontSize: "11px", color: colors.textMuted, textTransform: "uppercase", fontWeight: 600 }}>
                Geometry Quality / GDOP
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "4px" }}>
                <span
                  style={{
                    fontSize: "12px",
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: "4px",
                    backgroundColor: `${geoColor}22`,
                    color: geoColor,
                    border: `1px solid ${geoColor}44`,
                  }}
                >
                  {geoQuality}
                </span>
                {u?.condition_number != null && (
                  <span style={{ fontSize: "12px", fontFamily: "monospace", color: colors.textSecondary }}>
                    κ = {u.condition_number.toFixed(1)}
                  </span>
                )}
              </div>
              <div style={{ fontSize: "11px", color: colors.textMuted, marginTop: "4px" }}>
                {u?.gdop != null ? `GDOP: ${u.gdop.toFixed(1)}m` : "GDOP: N/A"} • Huber Cost: {aoaResult.cost?.toFixed(3) ?? "N/A"}
              </div>
            </div>

            {/* Residual RMS */}
            <div
              style={{
                backgroundColor: isDark ? "rgba(11, 26, 46, 0.8)" : "#f1f5f9",
                border: `1px solid ${colors.border}`,
                borderRadius: "8px",
                padding: "12px",
              }}
            >
              <span style={{ fontSize: "11px", color: colors.textMuted, textTransform: "uppercase", fontWeight: 600 }}>
                Residual RMS Error
              </span>
              <div
                style={{
                  fontSize: "15px",
                  fontWeight: 700,
                  marginTop: "4px",
                  color:
                    aoaResult.residual_rms_deg != null && aoaResult.residual_rms_deg <= 2.5
                      ? "#34d399"
                      : aoaResult.residual_rms_deg != null && aoaResult.residual_rms_deg <= 6.0
                      ? "#fbbf24"
                      : "#f87171",
                }}
              >
                {aoaResult.residual_rms_deg != null ? `${aoaResult.residual_rms_deg.toFixed(2)}°` : "N/A"}
              </div>
              <div style={{ fontSize: "11px", color: colors.textMuted, marginTop: "2px" }}>
                Root-mean-square angular error
              </div>
            </div>

            {/* Uncertainty Ellipse & CEP50 */}
            <div
              style={{
                backgroundColor: isDark ? "rgba(11, 26, 46, 0.8)" : "#f1f5f9",
                border: `1px solid ${colors.border}`,
                borderRadius: "8px",
                padding: "12px",
              }}
            >
              <span style={{ fontSize: "11px", color: colors.textMuted, textTransform: "uppercase", fontWeight: 600 }}>
                95% Error Ellipse / CEP50
              </span>
              <div style={{ fontSize: "13px", fontWeight: 700, marginTop: "4px", color: "#00e5ff" }}>
                {u ? `${u.semi_major_m.toFixed(0)}m × ${u.semi_minor_m.toFixed(0)}m` : "N/A"}
              </div>
              <div style={{ fontSize: "11px", color: colors.textMuted, marginTop: "2px" }}>
                {u ? `CEP₅₀: ${u.cep50_m.toFixed(0)}m • θ: ${u.orientation_deg.toFixed(0)}°` : "Covariance N/A"}
              </div>
            </div>
          </div>

          {/* Per-Sensor Residuals Table */}
          <div
            style={{
              backgroundColor: isDark ? "rgba(11, 26, 46, 0.5)" : "#ffffff",
              border: `1px solid ${colors.border}`,
              borderRadius: "8px",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                padding: "12px 16px",
                backgroundColor: isDark ? "rgba(255, 255, 255, 0.02)" : "#f8fafc",
                borderBottom: `1px solid ${colors.border}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "8px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <Activity size={15} color="#00e5ff" />
                <span style={{ fontSize: "13px", fontWeight: 700, letterSpacing: "0.03em" }}>
                  Per-Sensor Residual Analysis & Outlier Diagnostics
                </span>
              </div>

              {/* Decision Filters */}
              <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                {(["ALL", "USED", "DOWN_WEIGHTED", "REJECTED"] as const).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => setFilterDecision(mode)}
                    style={{
                      padding: "3px 8px",
                      borderRadius: "4px",
                      border: "none",
                      fontSize: "10px",
                      fontWeight: 700,
                      cursor: "pointer",
                      backgroundColor:
                        filterDecision === mode
                          ? mode === "REJECTED"
                            ? "#ef4444"
                            : mode === "DOWN_WEIGHTED"
                            ? "#f59e0b"
                            : mode === "USED"
                            ? "#10b981"
                            : "#0284c7"
                          : isDark
                          ? "rgba(148, 163, 184, 0.15)"
                          : "#e2e8f0",
                      color: filterDecision === mode ? "#ffffff" : colors.textSecondary,
                    }}
                  >
                    {mode.replace("_", " ")}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px", textAlign: "left" }}>
                <thead>
                  <tr
                    style={{
                      borderBottom: `1px solid ${colors.border}`,
                      color: colors.textMuted,
                      textTransform: "uppercase",
                      fontSize: "10.5px",
                    }}
                  >
                    <th style={{ padding: "10px 12px" }}>Sensor ID</th>
                    <th style={{ padding: "10px 12px" }}>Decision</th>
                    <th style={{ padding: "10px 12px" }}>Reason Code</th>
                    <th style={{ padding: "10px 12px" }}>Measured DOA</th>
                    <th style={{ padding: "10px 12px" }}>Predicted DOA</th>
                    <th style={{ padding: "10px 12px" }}>Residual (r)</th>
                    <th style={{ padding: "10px 12px" }}>Norm Res (u)</th>
                    <th style={{ padding: "10px 12px" }}>DOA STD (σ)</th>
                    <th style={{ padding: "10px 12px" }}>w_orig</th>
                    <th style={{ padding: "10px 12px" }}>w_robust</th>
                    <th style={{ padding: "10px 12px" }}>w_eff</th>
                    <th style={{ padding: "10px 12px" }}>Distance</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSensors.length === 0 ? (
                    <tr>
                      <td colSpan={12} style={{ padding: "20px", textAlign: "center", color: colors.textMuted }}>
                        No sensors matching decision filter &quot;{filterDecision}&quot;.
                      </td>
                    </tr>
                  ) : (
                    filteredSensors.map((s, idx) => {
                      const resAbs = Math.abs(s.residual_deg);
                      const normRes = s.normalized_residual ?? (s.doa_std > 0 ? resAbs / s.doa_std : 0);
                      const dec = s.decision ?? (s.is_outlier ? "DOWN_WEIGHTED" : "USED");

                      const decColor =
                        dec === "USED"
                          ? "#34d399"
                          : dec === "DOWN_WEIGHTED"
                          ? "#fbbf24"
                          : dec === "REJECTED"
                          ? "#f87171"
                          : "#94a3b8";

                      const resColor =
                        resAbs <= 2.0 ? "#34d399" : resAbs <= 5.0 ? "#fbbf24" : "#f87171";

                      return (
                        <tr
                          key={idx}
                          style={{
                            borderBottom: `1px solid ${colors.border}44`,
                            backgroundColor:
                              dec === "REJECTED"
                                ? "rgba(239, 68, 68, 0.12)"
                                : dec === "DOWN_WEIGHTED"
                                ? "rgba(251, 191, 36, 0.08)"
                                : idx % 2 === 0
                                ? "transparent"
                                : "rgba(255, 255, 255, 0.01)",
                          }}
                        >
                          <td style={{ padding: "10px 12px", fontWeight: 700, fontFamily: "monospace" }}>
                            {s.sensor_id}
                          </td>
                          <td style={{ padding: "10px 12px" }}>
                            <span
                              style={{
                                fontSize: "10px",
                                fontWeight: 700,
                                padding: "2px 6px",
                                borderRadius: "4px",
                                backgroundColor: `${decColor}20`,
                                color: decColor,
                                border: `1px solid ${decColor}40`,
                              }}
                            >
                              {dec}
                            </span>
                          </td>
                          <td style={{ padding: "10px 12px", fontSize: "10.5px", fontFamily: "monospace", color: colors.textSecondary }}>
                            {s.reason ?? s.outlier_reason ?? "NORMAL_RESIDUAL"}
                          </td>
                          <td style={{ padding: "10px 12px", fontFamily: "monospace" }}>
                            {s.measured_doa.toFixed(1)}°
                          </td>
                          <td style={{ padding: "10px 12px", fontFamily: "monospace", color: "#38bdf8" }}>
                            {s.predicted_doa.toFixed(1)}°
                          </td>
                          <td style={{ padding: "10px 12px", fontFamily: "monospace", fontWeight: 700, color: resColor }}>
                            {s.residual_deg > 0 ? `+${s.residual_deg.toFixed(2)}°` : `${s.residual_deg.toFixed(2)}°`}
                          </td>
                          <td
                            style={{
                              padding: "10px 12px",
                              fontFamily: "monospace",
                              fontWeight: normRes > 2.5 ? 700 : 400,
                              color: normRes >= 6.0 ? "#f87171" : normRes >= 2.5 ? "#fbbf24" : colors.textSecondary,
                            }}
                          >
                            {normRes.toFixed(2)}
                          </td>
                          <td style={{ padding: "10px 12px", fontFamily: "monospace", color: colors.textSecondary }}>
                            ±{s.doa_std.toFixed(1)}°
                          </td>
                          <td style={{ padding: "10px 12px", fontFamily: "monospace", color: colors.textSecondary }}>
                            {s.original_weight != null ? s.original_weight.toFixed(2) : s.weight.toFixed(2)}
                          </td>
                          <td
                            style={{
                              padding: "10px 12px",
                              fontFamily: "monospace",
                              color: s.robust_weight != null && s.robust_weight < 1.0 ? "#fbbf24" : colors.textSecondary,
                            }}
                          >
                            {s.robust_weight != null ? s.robust_weight.toFixed(3) : "1.000"}
                          </td>
                          <td style={{ padding: "10px 12px", fontFamily: "monospace", fontWeight: 700, color: "#38bdf8" }}>
                            {s.effective_weight != null ? s.effective_weight.toFixed(2) : s.weight.toFixed(2)}
                          </td>
                          <td style={{ padding: "10px 12px", fontFamily: "monospace", color: colors.textMuted }}>
                            {s.distance_m != null
                              ? s.distance_m >= 1000
                                ? `${(s.distance_m / 1000).toFixed(2)} km`
                                : `${s.distance_m.toFixed(0)} m`
                              : "N/A"}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Excluded Observations Section */}
          {aoaResult.excluded_sensors && aoaResult.excluded_sensors.length > 0 && (
            <div
              style={{
                backgroundColor: isDark ? "rgba(239, 68, 68, 0.05)" : "#fef2f2",
                border: "1px solid rgba(239, 68, 68, 0.25)",
                borderRadius: "8px",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  padding: "10px 16px",
                  backgroundColor: isDark ? "rgba(239, 68, 68, 0.1)" : "#fee2e2",
                  borderBottom: "1px solid rgba(239, 68, 68, 0.2)",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <AlertTriangle size={14} color="#f87171" />
                <span style={{ fontSize: "12px", fontWeight: 700, color: "#f87171" }}>
                  Excluded Observations ({aoaResult.excluded_sensors.length})
                </span>
              </div>
              <div style={{ padding: "10px 16px", display: "flex", flexDirection: "column", gap: "6px" }}>
                {aoaResult.excluded_sensors.map((ex, idx) => (
                  <div key={idx} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "11.5px", fontFamily: "monospace" }}>
                    <span style={{ fontWeight: 600, color: colors.textPrimary }}>Sensor: {ex.sensor_id}</span>
                    <span style={{ color: "#f87171", backgroundColor: "rgba(239, 68, 68, 0.12)", padding: "2px 8px", borderRadius: "4px" }}>
                      Used: NO • Reason: {ex.reason ?? "EXCLUDED"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Step 7 Geodetic Coordinate Frame Card */}
          <div
            style={{
              padding: "12px 16px",
              borderRadius: "8px",
              backgroundColor: isDark ? "rgba(14, 165, 233, 0.05)" : "#f0f9ff",
              border: `1px solid ${isDark ? "rgba(14, 165, 233, 0.25)" : "#bae6fd"}`,
              fontSize: "12px",
              color: colors.textSecondary,
              display: "flex",
              flexDirection: "column",
              gap: "6px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ fontWeight: 600, color: colors.textPrimary, display: "flex", alignItems: "center", gap: 6 }}>
                <Compass size={15} color="#38bdf8" />
                <span>Geographic Coordinate Reference Frame (Step 7)</span>
              </div>
              <span
                style={{
                  fontSize: "10px",
                  fontFamily: "monospace",
                  fontWeight: 700,
                  padding: "2px 6px",
                  borderRadius: "4px",
                  backgroundColor: "rgba(56, 189, 248, 0.15)",
                  color: "#38bdf8",
                  border: "1px solid rgba(56, 189, 248, 0.3)",
                }}
              >
                {aoaResult.coordinate_reference ?? "LOCAL_ENU"} • {aoaResult.coordinate_version ?? "ENU-WGS84-v1"}
              </span>
            </div>
            <div style={{ fontSize: "11.5px", color: colors.textSecondary }}>
              Calculations performed in tangential metric Local ENU frame (East = +X, North = +Y, Up = +Z) rotated from WGS84 ECEF coordinates via Bowring (1985) geodesy. Database persistence strictly preserved in authoritative WGS84 geodetic latitude/longitude.
            </div>
            {aoaResult.reference_origin && (
              <div style={{ fontSize: "11px", fontFamily: "monospace", color: colors.textMuted, marginTop: "2px" }}>
                Deterministic Reference Origin: {aoaResult.reference_origin.latitude.toFixed(6)}° N, {aoaResult.reference_origin.longitude.toFixed(6)}° E (Sensor Centroid)
              </div>
            )}
          </div>

          {/* Consensus vs Baseline Diagnostic Info */}
          <div
            style={{
              padding: "12px 16px",
              borderRadius: "8px",
              backgroundColor: isDark ? "rgba(0, 229, 255, 0.03)" : "#f0f9ff",
              border: `1px solid ${isDark ? "rgba(0, 229, 255, 0.15)" : "#bae6fd"}`,
              fontSize: "12px",
              color: colors.textSecondary,
              display: "flex",
              alignItems: "flex-start",
              gap: "10px",
            }}
          >
            <ShieldCheck size={16} color="#00e5ff" style={{ flexShrink: 0, marginTop: "2px" }} />
            <div>
              <div style={{ fontWeight: 600, color: colors.textPrimary, marginBottom: "2px" }}>
                Step 8 Compliance Guarantee: Direct Multi-Sensor Weighted Non-Linear Optimization
              </div>
              <div>
                This estimate was derived from all validated sensors simultaneously using Levenberg-Marquardt
                optimization over local ENU coordinates with Huber loss mitigation. Pair-wise intersection points are
                strictly preserved for baseline diagnostics and are never averaged to produce this location.
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: "12px 20px",
            borderTop: `1px solid ${colors.border}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            backgroundColor: isDark ? "rgba(0, 0, 0, 0.2)" : "#f8fafc",
          }}
        >
          <button
            onClick={onClose}
            style={{
              padding: "8px 18px",
              backgroundColor: colors.primary,
              color: "#030712",
              border: "none",
              borderRadius: "6px",
              fontSize: "12px",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Close Diagnostics
          </button>
        </div>
      </div>
    </div>
  );
}
