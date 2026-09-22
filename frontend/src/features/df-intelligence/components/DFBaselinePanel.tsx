import React, { useState, useMemo } from "react";
import { useDFContext } from "../context/DFContext";
import {
  calculateBaselinePairs,
  solveWeightedAOA,
  type Station,
  type DiagnosticPairResult,
} from "../utils/triangulation";
import { useTheme } from "../../../context/ThemeContext";
import { Activity, AlertTriangle, CheckCircle2, Compass, Layers, ShieldAlert, Target } from "lucide-react";
import DFResidualsModal from "./DFResidualsModal";
import { formatOrientationAzimuth, getQualityBadgeStyles } from "../utils/uncertainty";
import { GeometryQualityBadge } from "./GeometryQualityBadge";
import { DFGeometryModal } from "./DFGeometryModal";

export default function DFBaselinePanel({
  onSelectPair,
  selectedPairId,
}: {
  onSelectPair?: (pair: DiagnosticPairResult | null) => void;
  selectedPairId?: string | null;
}) {
  const { latestBySystem, systemIds, selectedSystems } = useDFContext();
  const { theme } = useTheme();
  const colors = theme?.colors || {
    background: "#060d1a",
    surface: "#0b1220",
    border: "#0e2a45",
    primary: "#00e5ff",
    textMuted: "#64748b",
  };

  const [filterMode, setFilterMode] = useState<"ALL" | "VALID" | "OUTLIERS">("ALL");
  const [showResidualsModal, setShowResidualsModal] = useState(false);
  const [showGeometryModal, setShowGeometryModal] = useState(false);

  const activeIds = selectedSystems.length > 0 ? selectedSystems : systemIds;

  const stations: Station[] = useMemo(() => {
    return activeIds
      .map((sid) => {
        const r = latestBySystem[sid];
        if (!r) return null;
        const lat = Number(r.lat);
        const lon = Number(r.lon);
        if (isNaN(lat) || isNaN(lon)) return null;

        const bearingVal =
          r.calibrated_doa !== null && r.calibrated_doa !== undefined && r.calibration_applied
            ? r.calibrated_doa
            : r.doa;

        return {
          system_id: sid,
          lat,
          lon,
          bearing: bearingVal,
          raw_bearing: r.raw_doa ?? r.doa,
          calibrated_bearing: r.calibrated_doa,
          calibration_version: r.calibration_version,
          calibration_applied: r.calibration_applied,
          calibration_status: r.calibration_status,
          quality_score: r.quality_score,
          measurement_quality: r.measurement_quality,
          quality_reasons: r.quality_reasons,
          doa_std: r.doa_std,
        };
      })
      .filter(Boolean) as Station[];
  }, [activeIds, latestBySystem]);

  const { pairs, consistency } = useMemo(() => {
    return calculateBaselinePairs(stations);
  }, [stations]);

  const aoaResult = useMemo(() => {
    return solveWeightedAOA(stations);
  }, [stations]);

  const filteredPairs = useMemo(() => {
    if (filterMode === "VALID") {
      return pairs.filter((p: DiagnosticPairResult) => p.valid && !p.is_outlier);
    }
    if (filterMode === "OUTLIERS") {
      return pairs.filter((p: DiagnosticPairResult) => p.is_outlier);
    }
    return pairs;
  }, [pairs, filterMode]);

  const validCount = pairs.filter((p: DiagnosticPairResult) => p.valid).length;
  const outlierCount = pairs.filter((p: DiagnosticPairResult) => p.is_outlier).length;

  const consistencyColor =
    consistency.status === "GOOD"
      ? "#10b981"
      : consistency.status === "MODERATE"
        ? "#0284c7"
        : consistency.status === "POOR"
          ? "#ef4444"
          : "#f59e0b";

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        background: colors.surface,
        border: `1px solid ${colors.border}`,
        borderRadius: 10,
        overflow: "hidden",
        fontSize: 12,
        color: "#e2e8f0",
      }}
    >
      {/* ── HEADER ── */}
      <div
        style={{
          padding: "10px 14px",
          background: "rgba(15, 23, 42, 0.6)",
          borderBottom: `1px solid ${colors.border}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Layers size={15} color={colors.primary} />
          <span style={{ fontWeight: 700, letterSpacing: "0.5px", color: colors.primary }}>
            DF LOCALIZATION & DIAGNOSTICS
          </span>
        </div>
        <span
          style={{
            fontSize: 9.5,
            fontWeight: 700,
            padding: "2px 6px",
            borderRadius: 4,
            background: "rgba(6, 182, 212, 0.2)",
            color: "#06b6d4",
            border: "1px solid rgba(6, 182, 212, 0.4)",
          }}
        >
          STEP 11 GEOMETRY & QUALITY
        </span>
      </div>

      {/* ── STEP 11: LOCALIZATION QUALITY SUMMARY STRIP ── */}
      {(() => {
        const qualityStyles = getQualityBadgeStyles(aoaResult.quality);
        const activeSensorCount = aoaResult.used_sensor_count || aoaResult.sensor_count;
        const measQuality = aoaResult.measurement_quality || "HIGH";
        const geomQuality = aoaResult.geometry?.quality || aoaResult.geometry_quality;

        return (
          <div
            style={{
              padding: "8px 12px",
              margin: "8px 12px 2px 12px",
              borderRadius: 8,
              background: "rgba(15, 23, 42, 0.7)",
              border: "1px solid rgba(56, 189, 248, 0.25)",
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.6px", color: "#38bdf8" }}>
                LOCALIZATION ASSESSMENT
              </span>
              <span style={{ fontSize: 9.5, color: "#94a3b8" }}>
                Sensors: <strong style={{ color: "#f8fafc" }}>{activeSensorCount}</strong>
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 1fr", gap: 6, alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 8.5, color: "#64748b", fontWeight: 700, marginBottom: 2 }}>GEOMETRY</div>
                <GeometryQualityBadge
                  quality={geomQuality}
                  score={aoaResult.geometry?.score}
                  onClick={() => setShowGeometryModal(true)}
                  prefix=""
                  size="sm"
                />
              </div>
              <div>
                <div style={{ fontSize: 8.5, color: "#64748b", fontWeight: 700, marginBottom: 2 }}>MEASUREMENT QA</div>
                <span
                  style={{
                    display: "inline-flex",
                    padding: "2px 6px",
                    borderRadius: 4,
                    fontSize: 9.5,
                    fontWeight: 700,
                    background:
                      measQuality === "HIGH"
                        ? "rgba(16, 185, 129, 0.2)"
                        : measQuality === "LOW"
                          ? "rgba(239, 68, 68, 0.2)"
                          : "rgba(245, 158, 11, 0.2)",
                    color:
                      measQuality === "HIGH"
                        ? "#10b981"
                        : measQuality === "LOW"
                          ? "#ef4444"
                          : "#f59e0b",
                    border: `1px solid ${
                      measQuality === "HIGH"
                        ? "rgba(16, 185, 129, 0.4)"
                        : measQuality === "LOW"
                          ? "rgba(239, 68, 68, 0.4)"
                          : "rgba(245, 158, 11, 0.4)"
                    }`,
                  }}
                >
                  {measQuality}
                </span>
              </div>
              <div>
                <div style={{ fontSize: 8.5, color: "#64748b", fontWeight: 700, marginBottom: 2 }}>POSITION QA</div>
                <span
                  style={{
                    display: "inline-flex",
                    padding: "2px 6px",
                    borderRadius: 4,
                    fontSize: 9.5,
                    fontWeight: 700,
                    background: qualityStyles.bg,
                    color: qualityStyles.text,
                    border: `1px solid ${qualityStyles.border}`,
                  }}
                >
                  {aoaResult.quality ?? "UNKNOWN"}
                </span>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── STEP 10: ROBUST WEIGHTED AOA & UNCERTAINTY ESTIMATE CARD ── */}
      {(() => {
        const qualityStyles = getQualityBadgeStyles(aoaResult.quality);
        const u = aoaResult.uncertainty;
        const majorM = aoaResult.uncertainty_major_m ?? u?.major_m ?? u?.semi_major_m ?? 0;
        const minorM = aoaResult.uncertainty_minor_m ?? u?.minor_m ?? u?.semi_minor_m ?? 0;
        const orientDeg = aoaResult.uncertainty_orientation_deg ?? u?.orientation_deg ?? u?.angle_deg ?? 0;
        const estLat = aoaResult.latitude ?? aoaResult.estimated_lat;
        const estLon = aoaResult.longitude ?? aoaResult.estimated_lon;

        return (
          <div
            style={{
              padding: "12px",
              margin: "10px 12px 6px 12px",
              borderRadius: 8,
              background: "rgba(6, 78, 59, 0.25)",
              border: "1px solid rgba(52, 211, 153, 0.4)",
              boxShadow: "0 4px 12px rgba(0, 0, 0, 0.2)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Target size={14} color="#34d399" />
                <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.5px", color: "#34d399" }}>
                  ROBUST WEIGHTED AOA ESTIMATE
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <span
                  style={{
                    fontSize: 9,
                    fontWeight: 700,
                    padding: "1px 6px",
                    borderRadius: 3,
                    background: qualityStyles.bg,
                    color: qualityStyles.text,
                    border: `1px solid ${qualityStyles.border}`,
                  }}
                >
                  {aoaResult.quality ?? "UNKNOWN"}{aoaResult.quality_score != null ? ` (${aoaResult.quality_score.toFixed(0)}/100)` : ""}
                </span>
                <span
                  style={{
                    fontSize: 9,
                    fontWeight: 700,
                    padding: "1px 5px",
                    borderRadius: 3,
                    background: aoaResult.status === "VALID" ? "rgba(52, 211, 153, 0.2)" : "rgba(251, 191, 36, 0.2)",
                    color: aoaResult.status === "VALID" ? "#34d399" : "#fbbf24",
                  }}
                >
                  {aoaResult.status}
                </span>
              </div>
            </div>

            {aoaResult.status === "VALID" && estLat != null && estLon != null ? (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, fontSize: 11, marginTop: 4 }}>
                  <div>
                    <div style={{ color: "#94a3b8", fontSize: 9.5 }}>ESTIMATED LOCATION</div>
                    <div style={{ fontWeight: 700, color: "#f8fafc", fontFamily: "monospace", fontSize: 11 }}>
                      {estLat.toFixed(5)}°, {estLon.toFixed(5)}°
                    </div>
                  </div>
                  <div>
                    <div style={{ color: "#94a3b8", fontSize: 9.5 }}>GEOMETRY QUALITY</div>
                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <span
                        style={{
                          fontWeight: 700,
                          fontSize: 10,
                          color:
                            aoaResult.geometry_quality === "GOOD"
                              ? "#34d399"
                              : aoaResult.geometry_quality === "MODERATE"
                                ? "#38bdf8"
                                : "#fbbf24",
                        }}
                      >
                        {aoaResult.geometry_quality}
                      </span>
                      {(u?.condition_number != null || aoaResult.condition_number != null) && (
                        <span style={{ fontSize: 9.5, color: "#64748b" }}>
                          (κ={(u?.condition_number ?? aoaResult.condition_number)?.toFixed(0)})
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Step 10 Position Uncertainty Grid */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, fontSize: 11, marginTop: 6, padding: "6px 8px", background: "rgba(15, 23, 42, 0.5)", borderRadius: 6, border: "1px solid rgba(148, 163, 184, 0.15)" }}>
                  <div>
                    <div style={{ color: "#94a3b8", fontSize: 9 }}>95% MAJOR AXIS</div>
                    <div style={{ fontWeight: 700, color: "#00e5ff", fontSize: 10 }}>
                      {majorM > 0 ? `${majorM.toFixed(1)} m` : "N/A"}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: "#94a3b8", fontSize: 9 }}>95% MINOR AXIS</div>
                    <div style={{ fontWeight: 700, color: "#00e5ff", fontSize: 10 }}>
                      {minorM > 0 ? `${minorM.toFixed(1)} m` : "N/A"}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: "#94a3b8", fontSize: 9 }}>ORIENTATION (TN)</div>
                    <div style={{ fontWeight: 700, color: "#e2e8f0", fontSize: 10 }}>
                      {formatOrientationAzimuth(orientDeg)}
                    </div>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, fontSize: 11, marginTop: 6 }}>
                  <div>
                    <div style={{ color: "#94a3b8", fontSize: 9.5 }}>RESIDUAL RMS</div>
                    <div style={{ fontWeight: 700, color: "#f8fafc" }}>
                      {aoaResult.residual_rms_deg != null ? `${aoaResult.residual_rms_deg}°` : "N/A"}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: "#94a3b8", fontSize: 9.5 }}>CEP₅₀</div>
                    <div style={{ fontWeight: 700, color: "#38bdf8" }}>
                      {u?.cep50_m != null ? `${u.cep50_m.toFixed(1)} m` : "N/A"}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: "#94a3b8", fontSize: 9.5 }}>GDOP</div>
                    <div style={{ fontWeight: 700, color: "#f8fafc" }}>
                      {(u?.gdop ?? aoaResult.gdop_m) != null ? `${(u?.gdop ?? aoaResult.gdop_m)!.toFixed(1)} m` : "N/A"}
                    </div>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, fontSize: 11, marginTop: 6, paddingTop: 6, borderTop: "1px dashed rgba(52, 211, 153, 0.25)" }}>
                  <div>
                    <div style={{ color: "#94a3b8", fontSize: 9.5 }}>COORDINATE FRAME</div>
                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <span style={{ fontWeight: 700, color: "#38bdf8", fontSize: 10 }}>
                        {aoaResult.coordinate_reference ?? "LOCAL_ENU"}
                      </span>
                      <span style={{ fontSize: 9, color: "#64748b" }}>
                        ({aoaResult.coordinate_version ?? "ENU-WGS84-v1"})
                      </span>
                    </div>
                  </div>
                  <div>
                    <div style={{ color: "#94a3b8", fontSize: 9.5 }}>LOCAL ENU (E, N)</div>
                    <div style={{ fontWeight: 600, color: "#e2e8f0", fontFamily: "monospace", fontSize: 10 }}>
                      {aoaResult.estimated_east_m != null && aoaResult.estimated_north_m != null
                        ? `${aoaResult.estimated_east_m >= 0 ? "+" : ""}${aoaResult.estimated_east_m.toFixed(1)}m, ${aoaResult.estimated_north_m >= 0 ? "+" : ""}${aoaResult.estimated_north_m.toFixed(1)}m`
                        : "N/A"}
                    </div>
                  </div>
                </div>

            {/* Before vs After IRLS Optimization Strip */}
            {(aoaResult.initial_residual_rms_deg != null || (aoaResult.down_weighted_sensor_count ?? 0) > 0 || (aoaResult.rejected_sensor_count ?? 0) > 0) && (
              <div style={{ marginTop: 8, padding: "6px 8px", background: "rgba(15, 23, 42, 0.6)", borderRadius: 6, border: "1px solid rgba(148, 163, 184, 0.2)" }}>
                <div style={{ fontSize: 9.5, fontWeight: 700, color: "#38bdf8", marginBottom: 3, display: "flex", justifyContent: "space-between" }}>
                  <span>ROBUST IRLS OPTIMIZATION</span>
                  <span style={{ color: "#64748b", fontSize: 8.5 }}>PASS 0 &rarr; FINAL</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1.2fr", gap: 4, fontSize: 10 }}>
                  <div>
                    <span style={{ color: "#94a3b8" }}>RMS: </span>
                    <span style={{ color: "#cbd5e1", textDecoration: aoaResult.initial_residual_rms_deg !== aoaResult.residual_rms_deg ? "line-through" : "none" }}>
                      {aoaResult.initial_residual_rms_deg != null ? `${aoaResult.initial_residual_rms_deg}°` : "N/A"}
                    </span>
                    {aoaResult.initial_residual_rms_deg !== aoaResult.residual_rms_deg && (
                      <span style={{ color: "#34d399", fontWeight: 700, marginLeft: 3 }}>
                        &rarr; {aoaResult.residual_rms_deg}°
                      </span>
                    )}
                  </div>
                  <div>
                    <span style={{ color: "#94a3b8" }}>Cost: </span>
                    <span style={{ color: "#cbd5e1" }}>
                      {aoaResult.initial_cost != null ? aoaResult.initial_cost.toFixed(1) : "N/A"} &rarr; {aoaResult.final_cost != null ? aoaResult.final_cost.toFixed(1) : aoaResult.cost?.toFixed(1) ?? "N/A"}
                    </span>
                  </div>
                  <div>
                    <span style={{ color: "#94a3b8" }}>Decisions: </span>
                    <span style={{ color: "#34d399", fontWeight: 700 }}>{aoaResult.used_sensor_count}U</span>
                    {(aoaResult.down_weighted_sensor_count ?? 0) > 0 && (
                      <span style={{ color: "#fbbf24", fontWeight: 700, marginLeft: 3 }}>{aoaResult.down_weighted_sensor_count}DW</span>
                    )}
                    {(aoaResult.rejected_sensor_count ?? 0) > 0 && (
                      <span style={{ color: "#ef4444", fontWeight: 700, marginLeft: 3 }}>{aoaResult.rejected_sensor_count}REJ</span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        ) : (
          <div style={{ fontSize: 11, color: "#94a3b8", fontStyle: "italic", marginTop: 4 }}>
            {aoaResult.status_reason || "Awaiting sufficient concurrent bearing telemetry (>= 2 sensors)..."}
          </div>
        )}

        <div style={{ marginTop: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 9.5 }}>
            <span style={{ color: "#94a3b8" }}>Sensors:</span>
            <span style={{ color: "#34d399", fontWeight: 600 }}>{aoaResult.used_sensor_count} used</span>
            {(aoaResult.down_weighted_sensor_count ?? 0) > 0 && (
              <span style={{ color: "#fbbf24", fontWeight: 600 }}>, {aoaResult.down_weighted_sensor_count} down-weighted</span>
            )}
            {(aoaResult.rejected_sensor_count ?? 0) > 0 && (
              <span style={{ color: "#ef4444", fontWeight: 600 }}>, {aoaResult.rejected_sensor_count} rejected</span>
            )}
          </div>
          <button
            onClick={() => setShowResidualsModal(true)}
            style={{
              padding: "3px 8px",
              borderRadius: 4,
              backgroundColor: "rgba(0, 229, 255, 0.15)",
              border: "1px solid rgba(0, 229, 255, 0.35)",
              color: "#00e5ff",
              fontSize: 10,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            DIAGNOSTICS & RESIDUALS &raquo;
          </button>
        </div>
      </div>
    );
  })()}

      {/* ── CONSISTENCY CARD ── */}
        <div
          style={{
            padding: "10px 12px",
            margin: "10px 12px 6px 12px",
            borderRadius: 8,
            background: "rgba(15, 23, 42, 0.8)",
            border: `1px solid ${consistencyColor}40`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: "#94a3b8" }}>
              PAIRWISE CONSISTENCY
            </span>
            <span
              style={{
                fontSize: 10,
                fontWeight: 800,
                padding: "1px 6px",
                borderRadius: 3,
                backgroundColor: `${consistencyColor}20`,
                color: consistencyColor,
                border: `1px solid ${consistencyColor}`,
              }}
            >
              {consistency.status}
            </span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, fontSize: 11 }}>
            <div>
              <div style={{ color: "#64748b", fontSize: 10 }}>SPATIAL SPREAD</div>
              <div style={{ fontWeight: 700, color: "#f8fafc" }}>
                {consistency.spread_m !== null ? `${consistency.spread_m} m` : "N/A"}
              </div>
            </div>
            <div>
              <div style={{ color: "#64748b", fontSize: 10 }}>VALID PAIRS</div>
              <div style={{ fontWeight: 700, color: "#f8fafc" }}>
                {consistency.valid_count} / {consistency.total_count}
              </div>
            </div>
          </div>

          {outlierCount > 0 && (
            <div
              style={{
                marginTop: 6,
                padding: "3px 6px",
                borderRadius: 4,
                backgroundColor: "rgba(239, 68, 68, 0.15)",
                border: "1px solid rgba(239, 68, 68, 0.3)",
                color: "#f87171",
                fontSize: 10,
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <AlertTriangle size={12} />
              <span>{outlierCount} spatial outlier intersection(s) flagged</span>
            </div>
          )}

          <div style={{ marginTop: 6, fontSize: 9.5, color: "#64748b", display: "flex", justifyContent: "space-between" }}>
            <span>Frame: LOCAL ENU (ENU-WGS84-v1)</span>
            {consistency.reference_origin ? (
              <span>Origin: {consistency.reference_origin.latitude.toFixed(4)}°, {consistency.reference_origin.longitude.toFixed(4)}°</span>
            ) : (
              <span>*Diagnostic only</span>
            )}
          </div>
        </div>

        {/* ── FILTER TABS ── */}
        <div
          style={{
            display: "flex",
            gap: 6,
            padding: "6px 12px",
            borderBottom: `1px solid ${colors.border}`,
          }}
        >
          <button
            onClick={() => setFilterMode("ALL")}
            style={{
              flex: 1,
              padding: "4px 0",
              fontSize: 10.5,
              fontWeight: filterMode === "ALL" ? 700 : 500,
              borderRadius: 4,
              border: filterMode === "ALL" ? `1px solid ${colors.primary}` : "1px solid transparent",
              background: filterMode === "ALL" ? "rgba(0, 229, 255, 0.15)" : "transparent",
              color: filterMode === "ALL" ? colors.primary : "#94a3b8",
              cursor: "pointer",
            }}
          >
            ALL ({pairs.length})
          </button>
          <button
            onClick={() => setFilterMode("VALID")}
            style={{
              flex: 1,
              padding: "4px 0",
              fontSize: 10.5,
              fontWeight: filterMode === "VALID" ? 700 : 500,
              borderRadius: 4,
              border: filterMode === "VALID" ? "1px solid #10b981" : "1px solid transparent",
              background: filterMode === "VALID" ? "rgba(16, 185, 129, 0.15)" : "transparent",
              color: filterMode === "VALID" ? "#10b981" : "#94a3b8",
              cursor: "pointer",
            }}
          >
            VALID ({validCount})
          </button>
          <button
            onClick={() => setFilterMode("OUTLIERS")}
            style={{
              flex: 1,
              padding: "4px 0",
              fontSize: 10.5,
              fontWeight: filterMode === "OUTLIERS" ? 700 : 500,
              borderRadius: 4,
              border: filterMode === "OUTLIERS" ? "1px solid #ef4444" : "1px solid transparent",
              background: filterMode === "OUTLIERS" ? "rgba(239, 68, 68, 0.15)" : "transparent",
              color: filterMode === "OUTLIERS" ? "#ef4444" : "#94a3b8",
              cursor: "pointer",
            }}
          >
            OUTLIERS ({outlierCount})
          </button>
        </div>

        {/* ── PAIRS LIST ── */}
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "8px 12px",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          {filteredPairs.length === 0 ? (
            <div style={{ textAlign: "center", padding: "20px 0", color: "#64748b" }}>
              No pairs available for selected filter
            </div>
          ) : (
            filteredPairs.map((pair: DiagnosticPairResult) => {
              const isSelected = selectedPairId === pair.pair_id;
              const qualityBg =
                pair.pair_quality === "GOOD"
                  ? "rgba(16, 185, 129, 0.2)"
                  : pair.pair_quality === "DEGRADED"
                    ? "rgba(245, 158, 11, 0.2)"
                    : "rgba(239, 68, 68, 0.2)";
              const qualityColor =
                pair.pair_quality === "GOOD"
                  ? "#34d399"
                  : pair.pair_quality === "DEGRADED"
                    ? "#fbbf24"
                    : "#f87171";

              return (
                <div
                  key={pair.pair_id}
                  onClick={() => onSelectPair?.(pair)}
                  style={{
                    padding: "8px 10px",
                    borderRadius: 6,
                    background: isSelected ? "rgba(0, 229, 255, 0.08)" : "rgba(15, 23, 42, 0.5)",
                    border: isSelected ? `1px solid ${colors.primary}` : `1px solid ${colors.border}`,
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                >
                  {/* Top line: Pair ID & Quality pill */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                    <div style={{ fontWeight: 700, color: "#f8fafc" }}>
                      {pair.sensor_a} + {pair.sensor_b}
                    </div>
                    <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                      {pair.is_outlier && (
                        <span
                          style={{
                            fontSize: 9,
                            fontWeight: 700,
                            padding: "1px 5px",
                            borderRadius: 3,
                            background: "rgba(239, 68, 68, 0.2)",
                            color: "#ef4444",
                            border: "1px solid rgba(239, 68, 68, 0.4)",
                          }}
                        >
                          OUTLIER
                        </span>
                      )}
                      <span
                        style={{
                          fontSize: 9.5,
                          fontWeight: 700,
                          padding: "1px 5px",
                          borderRadius: 3,
                          background: qualityBg,
                          color: qualityColor,
                          border: `1px solid ${qualityColor}40`,
                        }}
                      >
                        {pair.status}
                      </span>
                    </div>
                  </div>

                  {/* Coordinates or exclusion reason */}
                  {pair.valid && pair.lat != null && pair.lng != null ? (
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                      <div style={{ fontFamily: "monospace", fontSize: 11, color: "#38bdf8" }}>
                        📍 {pair.lat.toFixed(6)}, {pair.lng.toFixed(6)}
                      </div>
                      {pair.intersection_east_m != null && pair.intersection_north_m != null && (
                        <div style={{ fontFamily: "monospace", fontSize: 9.5, color: "#94a3b8" }}>
                          ENU: {pair.intersection_east_m >= 0 ? "+" : ""}{pair.intersection_east_m.toFixed(0)}m, {pair.intersection_north_m >= 0 ? "+" : ""}{pair.intersection_north_m.toFixed(0)}m
                        </div>
                      )}
                    </div>
                  ) : (
                    <div style={{ fontSize: 10.5, color: "#f87171", marginBottom: 4 }}>
                      ⚠️ {pair.reason || "Invalid geometry"}
                    </div>
                  )}

                  {/* Bearings info */}
                  <div style={{ fontSize: 10, color: "#94a3b8", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
                    <div>
                      <strong>{pair.sensor_a}:</strong> {pair.bearing_a.toFixed(1)}°
                      {pair.raw_bearing_a !== undefined && pair.raw_bearing_a !== pair.bearing_a && (
                        <span style={{ color: "#64748b" }}> (raw {pair.raw_bearing_a.toFixed(1)}°)</span>
                      )}
                    </div>
                    <div>
                      <strong>{pair.sensor_b}:</strong> {pair.bearing_b.toFixed(1)}°
                      {pair.raw_bearing_b !== undefined && pair.raw_bearing_b !== pair.bearing_b && (
                        <span style={{ color: "#64748b" }}> (raw {pair.raw_bearing_b.toFixed(1)}°)</span>
                      )}
                    </div>
                  </div>

                  {/* Quality & distance telemetry */}
                  {pair.valid && (
                    <div style={{ marginTop: 4, paddingTop: 4, borderTop: "1px solid rgba(255,255,255,0.06)", fontSize: 9.5, color: "#64748b", display: "flex", justifyContent: "space-between" }}>
                      <span>QA: {pair.quality_a || "?"} / {pair.quality_b || "?"}</span>
                      {pair.distance_a_m != null && pair.distance_b_m != null && (
                        <span>
                          Ranges: {(pair.distance_a_m / 1000).toFixed(1)}k / {(pair.distance_b_m / 1000).toFixed(1)}k m
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <DFResidualsModal
          isOpen={showResidualsModal}
          onClose={() => setShowResidualsModal(false)}
          aoaResult={aoaResult as any}
        />

        <DFGeometryModal
          isOpen={showGeometryModal}
          onClose={() => setShowGeometryModal(false)}
          geometry={aoaResult.geometry as any}
          sensorCount={aoaResult.sensor_count}
        />
      </div>
    );
};

