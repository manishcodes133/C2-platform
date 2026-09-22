import React, { useEffect } from "react";
import { X, ShieldCheck, AlertTriangle, AlertOctagon, CheckCircle2, Info, Compass, Radio, Activity, Clock } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import type { RFRecord } from "../context/DFContext";

interface Props {
  measurement: RFRecord | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function DFQualityDetailsModal({ measurement, isOpen, onClose }: Props) {
  const { theme } = useTheme();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !measurement) return null;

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

  const level = (measurement.measurement_quality || measurement.quality?.level || "UNKNOWN").toUpperCase();
  const score = measurement.quality_score ?? measurement.quality?.score ?? null;
  const version = measurement.quality_version || measurement.quality?.version || "DOA-QA-v1";
  const reasons = measurement.quality_reasons || measurement.quality?.reasons || [];
  const factors = measurement.quality_factors || measurement.quality?.factors || {};

  const levelColor =
    level === "HIGH"
      ? "#4ade80"
      : level === "MEDIUM"
      ? "#fbbf24"
      : level === "LOW"
      ? "#f87171"
      : level === "INVALID"
      ? "#ef4444"
      : "#94a3b8";

  const getFactorBadge = (val?: string) => {
    if (!val || val === "NOT_AVAILABLE" || val === "UNKNOWN") {
      return { text: val || "NOT_AVAILABLE", color: "#94a3b8", bg: "rgba(148, 163, 184, 0.12)" };
    }
    const norm = val.toUpperCase();
    if (["EXCELLENT", "STRONG", "OPTIMAL", "CONSISTENT", "HEALTHY", "VALID"].includes(norm)) {
      return { text: norm, color: "#4ade80", bg: "rgba(74, 222, 128, 0.15)" };
    }
    if (["GOOD", "SUFFICIENT", "ACCEPTABLE"].includes(norm)) {
      return { text: norm, color: "#38bdf8", bg: "rgba(56, 189, 248, 0.15)" };
    }
    if (["MODERATE", "MARGINAL", "DEGRADED", "NOT_CALIBRATED"].includes(norm)) {
      return { text: norm, color: "#fbbf24", bg: "rgba(251, 191, 36, 0.15)" };
    }
    return { text: norm, color: "#f87171", bg: "rgba(248, 113, 113, 0.15)" };
  };

  const factorItems = [
    {
      label: "DOA Stability",
      val: factors.doa_std,
      detail: measurement.doa_std !== undefined ? `STD: ${measurement.doa_std.toFixed(1)}°` : undefined,
      icon: <Compass size={13} color={colors.primary} />,
    },
    {
      label: "SNR (Signal Observability)",
      val: factors.snr,
      detail: measurement.snr !== undefined ? `${measurement.snr.toFixed(0)} dB` : undefined,
      icon: <Radio size={13} color={colors.primary} />,
    },
    {
      label: "Observation Duration",
      val: factors.duration,
      detail: measurement.duration !== undefined ? `${measurement.duration} ms` : undefined,
      icon: <Clock size={13} color={colors.primary} />,
    },
    {
      label: "Temporal Consistency",
      val: factors.consistency,
      detail: "Azimuth series stability",
      icon: <Activity size={13} color={colors.primary} />,
    },
    {
      label: "Sensor Health",
      val: factors.sensor_health,
      detail: measurement.status || "Operational state",
      icon: <CheckCircle2 size={13} color={colors.primary} />,
    },
    {
      label: "DOA Calibration",
      val: factors.calibration || measurement.calibration_status,
      detail: measurement.calibration_version ? `Baseline: ${measurement.calibration_version}` : undefined,
      icon: <ShieldCheck size={13} color={colors.primary} />,
    },
  ];

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 99999,
        background: "rgba(0, 0, 0, 0.75)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        id="df-quality-details-modal"
        style={{
          background: isDark ? "#081324" : "#ffffff",
          border: `1px solid ${isDark ? "#17375e" : "#cbd5e1"}`,
          borderRadius: 12,
          width: "100%",
          maxWidth: 520,
          boxShadow: "0 20px 50px rgba(0, 0, 0, 0.5)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* MODAL HEADER */}
        <div
          style={{
            padding: "12px 18px",
            borderBottom: `1px solid ${isDark ? "#17375e" : "#e2e8f0"}`,
            background: isDark ? "rgba(0, 229, 255, 0.04)" : "rgba(2, 132, 199, 0.04)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div
              style={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                background: levelColor,
                boxShadow: `0 0 8px ${levelColor}`,
              }}
            />
            <span
              style={{
                fontSize: 12,
                fontWeight: 800,
                color: colors.primary,
                letterSpacing: "0.8px",
                textTransform: "uppercase",
              }}
            >
              MEASUREMENT QUALITY ASSESSMENT
            </span>
            <span
              style={{
                fontSize: 9,
                fontWeight: 700,
                padding: "2px 6px",
                borderRadius: 4,
                fontFamily: "monospace",
                background: isDark ? "rgba(255, 255, 255, 0.06)" : "#f1f5f9",
                color: isDark ? "#94a3b8" : "#475569",
              }}
            >
              {version}
            </span>
          </div>

          <button
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              color: isDark ? "#94a3b8" : "#64748b",
              cursor: "pointer",
              padding: 4,
              borderRadius: 4,
              display: "flex",
              alignItems: "center",
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* MODAL CONTENT */}
        <div style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
          {/* OVERALL SCORE & LEVEL HERO CARD */}
          <div
            style={{
              background: isDark ? "rgba(11, 26, 46, 0.65)" : "#f8fafc",
              border: `1px solid ${levelColor}40`,
              borderRadius: 10,
              padding: "12px 16px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div>
              <div style={{ fontSize: 10, color: isDark ? "#94a3b8" : "#64748b", fontWeight: 600, letterSpacing: "0.5px" }}>
                OVERALL QUALITY CLASSIFICATION
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
                <span
                  style={{
                    fontSize: 18,
                    fontWeight: 900,
                    color: levelColor,
                    letterSpacing: "0.5px",
                  }}
                >
                  {level}
                </span>
                <span
                  style={{
                    fontSize: 11,
                    color: isDark ? "#cbd5e1" : "#334155",
                    fontFamily: "monospace",
                  }}
                >
                  • System: <b>{measurement.system_id}</b>
                </span>
              </div>
            </div>

            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: 10, color: isDark ? "#94a3b8" : "#64748b", fontWeight: 600 }}>
                NORMALIZED SCORE
              </div>
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "flex-end", gap: 3, marginTop: 2 }}>
                <span
                  style={{
                    fontSize: 22,
                    fontWeight: 900,
                    color: levelColor,
                    fontFamily: "monospace",
                  }}
                >
                  {score !== null ? score.toFixed(1) : "—"}
                </span>
                <span style={{ fontSize: 11, color: isDark ? "#64748b" : "#94a3b8", fontWeight: 700 }}>
                  / 100
                </span>
              </div>
            </div>
          </div>

          {/* 6 QUALITY FACTORS BREAKDOWN */}
          <div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: isDark ? "#cbd5e1" : "#1e293b",
                marginBottom: 8,
                letterSpacing: "0.4px",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <Info size={13} color={colors.primary} />
              FACTOR EVALUATION BREAKDOWN
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 8,
              }}
            >
              {factorItems.map((item) => {
                const badge = getFactorBadge(item.val);
                return (
                  <div
                    key={item.label}
                    style={{
                      background: isDark ? "rgba(15, 33, 58, 0.5)" : "#f8fafc",
                      border: `1px solid ${isDark ? "rgba(23, 55, 94, 0.6)" : "#e2e8f0"}`,
                      borderRadius: 8,
                      padding: "8px 10px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      gap: 4,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 10, color: isDark ? "#94a3b8" : "#475569", fontWeight: 600 }}>
                        {item.icon}
                        {item.label}
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 2 }}>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 800,
                          padding: "1px 6px",
                          borderRadius: 4,
                          background: badge.bg,
                          color: badge.color,
                          fontFamily: "monospace",
                        }}
                      >
                        {badge.text}
                      </span>
                      {item.detail && (
                        <span style={{ fontSize: 10, color: isDark ? "#cbd5e1" : "#64748b", fontFamily: "monospace" }}>
                          {item.detail}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* OPERATOR REASONS LIST */}
          <div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: isDark ? "#cbd5e1" : "#1e293b",
                marginBottom: 6,
                letterSpacing: "0.4px",
              }}
            >
              OPERATOR ASSESSMENT REASONS
            </div>

            <div
              style={{
                background: isDark ? "rgba(11, 26, 46, 0.45)" : "#f1f5f9",
                border: `1px solid ${isDark ? "rgba(23, 55, 94, 0.5)" : "#e2e8f0"}`,
                borderRadius: 8,
                padding: "8px 12px",
                maxHeight: 90,
                overflowY: "auto",
              }}
            >
              {reasons.length === 0 ? (
                <div style={{ fontSize: 11, color: isDark ? "#64748b" : "#94a3b8", fontStyle: "italic" }}>
                  Standard evaluation parameters applied.
                </div>
              ) : (
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 11, color: isDark ? "#cbd5e1" : "#334155" }}>
                  {reasons.map((r: string, idx: number) => (
                    <li key={idx} style={{ marginBottom: 2 }}>
                      {r}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* MEASUREMENT METADATA FOOTER */}
          <div
            style={{
              padding: "6px 10px",
              background: isDark ? "rgba(0,0,0,0.25)" : "#f8fafc",
              border: `1px solid ${isDark ? "rgba(255,255,255,0.05)" : "#e2e8f0"}`,
              borderRadius: 6,
              fontSize: 10,
              fontFamily: "monospace",
              color: isDark ? "#94a3b8" : "#64748b",
              display: "grid",
              gridTemplateColumns: "1fr 1fr 1fr",
              gap: 4,
            }}
          >
            <div>FREQ: {measurement.freq.toFixed(1)} MHz</div>
            <div>RAW DOA: {measurement.raw_doa !== undefined && measurement.raw_doa !== null ? `${measurement.raw_doa.toFixed(1)}°` : "—"}</div>
            <div>CAL DOA: {measurement.calibrated_doa !== undefined && measurement.calibrated_doa !== null ? `${measurement.calibrated_doa.toFixed(1)}°` : "—"}</div>
            <div>POWER: {measurement.power.toFixed(0)} dBm</div>
            <div>TIME: {measurement.timestamp ? new Date(measurement.timestamp).toLocaleTimeString() : "—"}</div>
            <div>VERSION: {version}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
