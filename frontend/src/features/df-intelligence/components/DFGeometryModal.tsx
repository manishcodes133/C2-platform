import React from "react";
import { X, Activity, Compass, Layers, CheckCircle2, AlertTriangle, ShieldAlert } from "lucide-react";
import { GeometryResult } from "../services/dfIntelligenceApi";
import { getGeometryBadgeTheme } from "./GeometryQualityBadge";

export interface DFGeometryModalProps {
  isOpen: boolean;
  onClose: () => void;
  geometry?: GeometryResult | null;
  sensorCount?: number;
}

export const DFGeometryModal: React.FC<DFGeometryModalProps> = ({
  isOpen,
  onClose,
  geometry,
  sensorCount = 0,
}) => {
  if (!isOpen) return null;

  const quality = geometry?.quality ?? "UNKNOWN";
  const score = geometry?.score ?? 0;
  const theme = getGeometryBadgeTheme(quality);

  const netGeom = geometry?.network_geometry;
  const locGeom = geometry?.localization_geometry;

  const getDiversityLabel = (scoreVal?: number) => {
    if (scoreVal == null) return "N/A";
    if (scoreVal >= 0.75) return "Good";
    if (scoreVal >= 0.4) return "Fair";
    return "Poor";
  };

  const diagnostics = geometry?.diagnostics ?? [];
  const reasons = geometry?.reasons ?? [];

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0, 0, 0, 0.75)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 9999,
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 620,
          maxHeight: "90vh",
          backgroundColor: "#0b1329",
          border: `1px solid ${theme.border}`,
          borderRadius: 12,
          boxShadow: `0 8px 32px rgba(0, 0, 0, 0.6), 0 0 16px ${theme.glow}`,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          color: "#e2e8f0",
          fontFamily: "inherit",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── MODAL HEADER ── */}
        <div
          style={{
            padding: "14px 18px",
            borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "rgba(15, 23, 42, 0.7)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Activity size={18} color={theme.text} />
            <div>
              <span style={{ fontWeight: 800, fontSize: 13, letterSpacing: "0.5px" }}>
                SENSOR GEOMETRY ANALYSIS
              </span>
              <span style={{ fontSize: 11, color: "#94a3b8", marginLeft: 8 }}>
                (STEP 11 ENGINE)
              </span>
            </div>
          </div>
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
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* ── MODAL BODY ── */}
        <div style={{ padding: 18, overflowY: "auto", display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Top Metric Summary Banner */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "12px 16px",
              borderRadius: 8,
              background: theme.bg,
              border: `1px solid ${theme.border}`,
            }}
          >
            <div>
              <div style={{ fontSize: 10.5, color: "#94a3b8", fontWeight: 700, letterSpacing: "0.5px" }}>
                GEOMETRY CLASSIFICATION
              </div>
              <div style={{ fontSize: 20, fontWeight: 900, color: theme.text, letterSpacing: "0.5px", marginTop: 2 }}>
                {quality.toUpperCase()}
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: 10.5, color: "#94a3b8", fontWeight: 700, letterSpacing: "0.5px" }}>
                GEOMETRY SCORE
              </div>
              <div style={{ fontSize: 22, fontWeight: 900, color: "#f8fafc", marginTop: 2 }}>
                {score.toFixed(0)}
                <span style={{ fontSize: 13, color: "#64748b", fontWeight: 600 }}>/100</span>
              </div>
            </div>
          </div>

          {/* Key Metrics Grid */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 10,
              fontSize: 11.5,
            }}
          >
            {/* Left Column: Sensors & Diversity */}
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 8,
                background: "rgba(15, 23, 42, 0.5)",
                border: "1px solid rgba(255, 255, 255, 0.06)",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: "#38bdf8", display: "flex", alignItems: "center", gap: 6 }}>
                <Layers size={13} /> SENSOR PARTICIPATION
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#94a3b8" }}>Total Sensors:</span>
                <strong style={{ color: "#f8fafc" }}>{geometry?.sensor_count ?? sensorCount}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#94a3b8" }}>Usable Sensors:</span>
                <strong style={{ color: (geometry?.usable_sensor_count ?? 0) >= 3 ? "#10b981" : "#fbbf24" }}>
                  {geometry?.usable_sensor_count ?? 0}
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#94a3b8" }}>Unique Positions:</span>
                <strong style={{ color: "#f8fafc" }}>
                  {netGeom?.unique_sensor_count ?? "N/A"}
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#94a3b8" }}>Spatial Diversity:</span>
                <strong style={{ color: (geometry?.spatial_diversity ?? 0) >= 0.5 ? "#10b981" : "#fbbf24" }}>
                  {getDiversityLabel(geometry?.spatial_diversity)} ({((geometry?.spatial_diversity ?? 0) * 100).toFixed(0)}%)
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#94a3b8" }}>Angular Diversity:</span>
                <strong style={{ color: (geometry?.angular_diversity ?? 0) >= 0.5 ? "#10b981" : "#fbbf24" }}>
                  {getDiversityLabel(geometry?.angular_diversity)} ({((geometry?.angular_diversity ?? 0) * 100).toFixed(0)}%)
                </strong>
              </div>
            </div>

            {/* Right Column: Conditioning & Observability */}
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 8,
                background: "rgba(15, 23, 42, 0.5)",
                border: "1px solid rgba(255, 255, 255, 0.06)",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: "#38bdf8", display: "flex", alignItems: "center", gap: 6 }}>
                <Compass size={13} /> GEOMETRIC OBSERVABILITY
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#94a3b8" }}>Condition Number (κ):</span>
                <strong
                  style={{
                    color:
                      (geometry?.condition_number ?? 999) <= 30
                        ? "#10b981"
                        : (geometry?.condition_number ?? 999) <= 80
                          ? "#38bdf8"
                          : "#ef4444",
                  }}
                >
                  {geometry?.condition_number != null && !isNaN(geometry.condition_number)
                    ? geometry.condition_number < 1000
                      ? geometry.condition_number.toFixed(1)
                      : ">1000"
                    : "N/A"}
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#94a3b8" }}>Angular Aperture:</span>
                <strong style={{ color: (locGeom?.angular_spread_deg ?? 0) >= 60 ? "#10b981" : "#fbbf24" }}>
                  {locGeom?.angular_spread_deg != null ? `${locGeom.angular_spread_deg.toFixed(1)}°` : "N/A"}
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#94a3b8" }}>Mean Baseline:</span>
                <strong style={{ color: "#f8fafc" }}>
                  {netGeom?.mean_baseline_m != null ? `${(netGeom.mean_baseline_m / 1000).toFixed(2)} km` : "N/A"}
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#94a3b8" }}>Collinear Check:</span>
                <strong style={{ color: netGeom?.is_collinear ? "#ef4444" : "#10b981" }}>
                  {netGeom?.is_collinear ? "⚠ NEAR COLLINEAR" : "✓ Non-collinear"}
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#94a3b8" }}>Min Eigenvalue (λ_min):</span>
                <strong style={{ color: "#94a3b8", fontFamily: "monospace", fontSize: 10.5 }}>
                  {geometry?.minimum_eigenvalue != null ? geometry.minimum_eigenvalue.toExponential(2) : "N/A"}
                </strong>
              </div>
            </div>
          </div>

          {/* Diagnostics Section */}
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 8,
              background: "rgba(15, 23, 42, 0.6)",
              border: "1px solid rgba(255, 255, 255, 0.08)",
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, color: "#e2e8f0", marginBottom: 8 }}>
              DIAGNOSTIC AUDIT TRAIL
            </div>
            {diagnostics.length === 0 && reasons.length === 0 ? (
              <div style={{ fontSize: 11, color: "#64748b", fontStyle: "italic" }}>
                No specific diagnostic flags recorded.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 11 }}>
                {diagnostics.map((diag, i) => {
                  const isGood = diag.includes("GOOD") || diag.includes("WELL_CONDITIONED");
                  const isWarn = diag.includes("NEAR_COLLINEAR") || diag.includes("POOR") || diag.includes("LOW") || diag.includes("DOWN_WEIGHTED");
                  const isFail = diag.includes("SINGULAR") || diag.includes("INSUFFICIENT") || diag.includes("INVALID") || diag.includes("DUPLICATE");
                  const color = isGood ? "#10b981" : isWarn ? "#fbbf24" : isFail ? "#ef4444" : "#94a3b8";

                  return (
                    <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 6 }}>
                      {isGood ? (
                        <CheckCircle2 size={13} color="#10b981" style={{ marginTop: 2, flexShrink: 0 }} />
                      ) : isWarn ? (
                        <AlertTriangle size={13} color="#fbbf24" style={{ marginTop: 2, flexShrink: 0 }} />
                      ) : (
                        <ShieldAlert size={13} color="#ef4444" style={{ marginTop: 2, flexShrink: 0 }} />
                      )}
                      <span style={{ color }}>{diag.replace(/_/g, " ")}</span>
                    </div>
                  );
                })}
                {reasons.map((r, i) => (
                  <div key={`r-${i}`} style={{ fontSize: 10.5, color: "#94a3b8", paddingLeft: 18 }}>
                    • {r}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Audit Footer */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: 9.5,
              color: "#64748b",
              borderTop: "1px solid rgba(255, 255, 255, 0.06)",
              paddingTop: 8,
            }}
          >
            <span>Engine Version: {geometry?.geometry_algorithm_version ?? "GEOM-EVAL-v1"}</span>
            <span>Config Version: {geometry?.geometry_configuration_version ?? "1.0"}</span>
            {geometry?.evaluated_at && (
              <span>Evaluated: {new Date(geometry.evaluated_at).toLocaleTimeString()}</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
