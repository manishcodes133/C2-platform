import React, { useState } from "react";
import {
  X,
  Layers,
  Crosshair,
  Compass,
  Radio,
  CheckCircle,
  AlertTriangle,
  HelpCircle,
  BarChart3,
  Cpu,
  Hash,
} from "lucide-react";
import { DFFusionLocalizationResponse } from "../services/dfIntelligenceApi";
import { LocalizationModeBadge } from "./LocalizationModeBadge";

interface DFFusionDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  fusionData: DFFusionLocalizationResponse | null;
}

export const DFFusionDetailsModal: React.FC<DFFusionDetailsModalProps> = ({
  isOpen,
  onClose,
  fusionData,
}) => {
  const [activeTab, setActiveTab] = useState<"aoa" | "tdoa" | "uncertainty" | "solver">("aoa");

  if (!isOpen || !fusionData) return null;

  const {
    event_id,
    mode,
    fusion_status,
    fused,
    aoa,
    tdoa,
    consistency,
    quality,
    diagnostics,
    contribution,
    algorithm_version,
    configuration_version,
  } = fusionData;

  const unc = fused.uncertainty;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-5xl max-h-[90vh] bg-gray-900 border border-gray-700/80 rounded-xl shadow-2xl flex flex-col overflow-hidden text-gray-100">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800 bg-gray-950/60">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-amber-500/10 rounded-lg border border-amber-500/20 text-amber-400">
              <Crosshair className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-white tracking-wide">
                  AOA + TDOA Fusion Diagnostics
                </h2>
                <LocalizationModeBadge mode={mode} />
                <span className="px-2 py-0.5 text-xs font-semibold rounded bg-gray-800 text-gray-300 border border-gray-700">
                  {event_id}
                </span>
              </div>
              <p className="text-xs text-gray-400 mt-0.5">
                Multi-Modal Joint Non-Linear Least Squares with Huber M-Estimator ({algorithm_version} v{configuration_version})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-white rounded-lg hover:bg-gray-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Top Summary KPI Bar */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 px-6 py-3 bg-gray-950/30 border-b border-gray-800/80 text-xs">
          <div className="p-2.5 rounded-lg bg-gray-800/40 border border-gray-800">
            <span className="text-gray-400 block mb-1">Fused Solution</span>
            <div className="font-mono text-emerald-400 font-semibold truncate">
              {fused.latitude != null && fused.longitude != null
                ? `${fused.latitude.toFixed(6)}°, ${fused.longitude.toFixed(6)}°`
                : "N/A"}
            </div>
            <span className="text-[10px] text-gray-400 font-mono">
              Status: {fusion_status}
            </span>
          </div>

          <div className="p-2.5 rounded-lg bg-gray-800/40 border border-gray-800">
            <span className="text-gray-400 block mb-1">Position Quality</span>
            <div className="flex items-center gap-1.5">
              <span
                className={`font-bold ${
                  quality.level === "HIGH"
                    ? "text-emerald-400"
                    : quality.level === "MEDIUM"
                    ? "text-amber-400"
                    : "text-red-400"
                }`}
              >
                {quality.level}
              </span>
              <span className="text-gray-300 font-mono">({quality.score}/100)</span>
            </div>
            <span className="text-[10px] text-gray-400 truncate block">
              {quality.reasons?.[0] || "Standard"}
            </span>
          </div>

          <div className="p-2.5 rounded-lg bg-gray-800/40 border border-gray-800">
            <span className="text-gray-400 block mb-1">Consistency (Δd)</span>
            <div className="font-semibold text-white">
              {consistency.difference_m != null
                ? `${consistency.difference_m.toFixed(1)} m`
                : "N/A"}
            </div>
            <span
              className={`text-[10px] font-medium ${
                consistency.status === "CONSISTENT"
                  ? "text-emerald-400"
                  : consistency.status === "SLIGHT_DISCREPANCY"
                  ? "text-blue-400"
                  : consistency.status === "DISCREPANCY_WARNING"
                  ? "text-amber-400"
                  : "text-red-400"
              }`}
            >
              {consistency.status}
            </span>
          </div>

          <div className="p-2.5 rounded-lg bg-gray-800/40 border border-gray-800">
            <span className="text-gray-400 block mb-1">Measurement Contribution</span>
            <div className="text-gray-200 font-mono">
              <span className="text-blue-400 font-semibold">{contribution.aoa_measurements_used}</span> AOA +{" "}
              <span className="text-cyan-400 font-semibold">{contribution.tdoa_measurements_used}</span> TDOA
            </div>
            <span className="text-[10px] text-gray-400">
              Down: {contribution.aoa_downweighted + contribution.tdoa_downweighted} | Rej:{" "}
              {contribution.aoa_rejected + contribution.tdoa_rejected}
            </span>
          </div>

          <div className="p-2.5 rounded-lg bg-gray-800/40 border border-gray-800">
            <span className="text-gray-400 block mb-1">Optimization (Gauss-Newton)</span>
            <div className="text-gray-200 font-mono">
              Iter: <span className="text-white font-semibold">{fused.iteration_count}</span>
            </div>
            <span className="text-[10px] text-gray-400 font-mono">
              Huber Cost: {fused.final_cost.toExponential(2)}
            </span>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-gray-800 bg-gray-950/40 px-6">
          <button
            onClick={() => setActiveTab("aoa")}
            className={`flex items-center gap-2 py-3 px-4 text-xs font-semibold border-b-2 transition-colors ${
              activeTab === "aoa"
                ? "border-blue-500 text-blue-400 bg-blue-500/5"
                : "border-transparent text-gray-400 hover:text-gray-300"
            }`}
          >
            <Compass className="w-4 h-4" />
            AOA Diagnostics ({diagnostics.aoa?.length || 0})
          </button>
          <button
            onClick={() => setActiveTab("tdoa")}
            className={`flex items-center gap-2 py-3 px-4 text-xs font-semibold border-b-2 transition-colors ${
              activeTab === "tdoa"
                ? "border-cyan-500 text-cyan-400 bg-cyan-500/5"
                : "border-transparent text-gray-400 hover:text-gray-300"
            }`}
          >
            <Radio className="w-4 h-4" />
            TDOA Diagnostics ({diagnostics.tdoa?.length || 0})
          </button>
          <button
            onClick={() => setActiveTab("uncertainty")}
            className={`flex items-center gap-2 py-3 px-4 text-xs font-semibold border-b-2 transition-colors ${
              activeTab === "uncertainty"
                ? "border-amber-500 text-amber-400 bg-amber-500/5"
                : "border-transparent text-gray-400 hover:text-gray-300"
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            Covariance & Uncertainty
          </button>
          <button
            onClick={() => setActiveTab("solver")}
            className={`flex items-center gap-2 py-3 px-4 text-xs font-semibold border-b-2 transition-colors ${
              activeTab === "solver"
                ? "border-purple-500 text-purple-400 bg-purple-500/5"
                : "border-transparent text-gray-400 hover:text-gray-300"
            }`}
          >
            <Cpu className="w-4 h-4" />
            Solver & Reference Origin
          </button>
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {/* TAB 1: AOA DIAGNOSTICS */}
          {activeTab === "aoa" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-gray-400 bg-gray-800/30 p-3 rounded-lg border border-gray-800">
                <span>
                  Stage A Independent AOA:{" "}
                  <strong className="text-white">
                    {aoa.latitude != null && aoa.longitude != null
                      ? `${aoa.latitude.toFixed(6)}°, ${aoa.longitude.toFixed(6)}°`
                      : "N/A"}
                  </strong>{" "}
                  (RMS: {aoa.residual_rms_deg != null ? `${aoa.residual_rms_deg.toFixed(2)}°` : "N/A"}, {aoa.used_sensors_count} sensors, Quality: {aoa.quality})
                </span>
                <span className="font-mono text-[11px] text-gray-300">
                  AOA Cost: {diagnostics.normalized_aoa_cost.toFixed(3)} (DOF: {diagnostics.aoa_dof})
                </span>
              </div>

              <div className="overflow-x-auto border border-gray-800 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-950/80 text-gray-400 uppercase tracking-wider font-semibold border-b border-gray-800">
                    <tr>
                      <th className="px-3 py-2.5">Sensor ID</th>
                      <th className="px-3 py-2.5">Measured (θ)</th>
                      <th className="px-3 py-2.5">Predicted (h)</th>
                      <th className="px-3 py-2.5">Residual (r)</th>
                      <th className="px-3 py-2.5">Norm Residual (z)</th>
                      <th className="px-3 py-2.5">Uncertainty (σ)</th>
                      <th className="px-3 py-2.5">Huber Weight (w)</th>
                      <th className="px-3 py-2.5">Decision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800/60 font-mono">
                    {diagnostics.aoa?.map((item, idx) => (
                      <tr key={idx} className="hover:bg-gray-800/30 transition-colors">
                        <td className="px-3 py-2 text-white font-semibold">{item.identifier}</td>
                        <td className="px-3 py-2 text-gray-300">{item.measured_value.toFixed(2)}°</td>
                        <td className="px-3 py-2 text-gray-400">{item.predicted_value.toFixed(2)}°</td>
                        <td
                          className={`px-3 py-2 ${
                            Math.abs(item.residual) > 5.0 ? "text-amber-400 font-bold" : "text-gray-300"
                          }`}
                        >
                          {item.residual.toFixed(2)}°
                        </td>
                        <td className="px-3 py-2 text-gray-300">{item.residual_normalized.toFixed(2)}σ</td>
                        <td className="px-3 py-2 text-gray-400">{item.uncertainty.toFixed(2)}°</td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1.5">
                            <div className="w-12 bg-gray-800 rounded-full h-1.5 overflow-hidden">
                              <div
                                className={`h-full ${
                                  item.robust_weight > 0.8
                                    ? "bg-emerald-400"
                                    : item.robust_weight > 0.2
                                    ? "bg-amber-400"
                                    : "bg-red-400"
                                }`}
                                style={{ width: `${Math.min(100, Math.max(0, item.robust_weight * 100))}%` }}
                              />
                            </div>
                            <span className="text-[11px] text-gray-300">
                              {item.robust_weight.toFixed(2)}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              item.decision === "USED"
                                ? "bg-emerald-950 text-emerald-400 border border-emerald-800"
                                : item.decision === "DOWN_WEIGHTED"
                                ? "bg-amber-950 text-amber-400 border border-amber-800"
                                : item.decision === "REJECTED"
                                ? "bg-red-950 text-red-400 border border-red-800"
                                : "bg-gray-800 text-gray-400 border border-gray-700"
                            }`}
                          >
                            {item.decision}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 2: TDOA DIAGNOSTICS */}
          {activeTab === "tdoa" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-gray-400 bg-gray-800/30 p-3 rounded-lg border border-gray-800">
                <span>
                  Stage A Independent TDOA:{" "}
                  <strong className="text-white">
                    {tdoa.latitude != null && tdoa.longitude != null
                      ? `${tdoa.latitude.toFixed(6)}°, ${tdoa.longitude.toFixed(6)}°`
                      : "N/A"}
                  </strong>{" "}
                  (RMS: {tdoa.residual_rms_sec != null ? `${(tdoa.residual_rms_sec * 1e9).toFixed(1)} ns` : "N/A"}, {tdoa.used_receivers_count} receivers, Quality: {tdoa.quality})
                </span>
                <span className="font-mono text-[11px] text-gray-300">
                  TDOA Cost: {diagnostics.normalized_tdoa_cost.toFixed(3)} (DOF: {diagnostics.tdoa_dof})
                </span>
              </div>

              <div className="overflow-x-auto border border-gray-800 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-950/80 text-gray-400 uppercase tracking-wider font-semibold border-b border-gray-800">
                    <tr>
                      <th className="px-3 py-2.5">Receiver Pair</th>
                      <th className="px-3 py-2.5">Measured (Δt)</th>
                      <th className="px-3 py-2.5">Predicted (h)</th>
                      <th className="px-3 py-2.5">Residual (r)</th>
                      <th className="px-3 py-2.5">Norm Residual (z)</th>
                      <th className="px-3 py-2.5">Uncertainty (σ)</th>
                      <th className="px-3 py-2.5">Huber Weight (w)</th>
                      <th className="px-3 py-2.5">Decision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800/60 font-mono">
                    {diagnostics.tdoa?.map((item, idx) => (
                      <tr key={idx} className="hover:bg-gray-800/30 transition-colors">
                        <td className="px-3 py-2 text-white font-semibold">{item.identifier}</td>
                        <td className="px-3 py-2 text-gray-300">{(item.measured_value * 1e6).toFixed(3)} µs</td>
                        <td className="px-3 py-2 text-gray-400">{(item.predicted_value * 1e6).toFixed(3)} µs</td>
                        <td
                          className={`px-3 py-2 ${
                            Math.abs(item.residual) > 1e-7 ? "text-amber-400 font-bold" : "text-gray-300"
                          }`}
                        >
                          {(item.residual * 1e9).toFixed(1)} ns
                        </td>
                        <td className="px-3 py-2 text-gray-300">{item.residual_normalized.toFixed(2)}σ</td>
                        <td className="px-3 py-2 text-gray-400">{(item.uncertainty * 1e9).toFixed(1)} ns</td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1.5">
                            <div className="w-12 bg-gray-800 rounded-full h-1.5 overflow-hidden">
                              <div
                                className={`h-full ${
                                  item.robust_weight > 0.8
                                    ? "bg-emerald-400"
                                    : item.robust_weight > 0.2
                                    ? "bg-amber-400"
                                    : "bg-red-400"
                                }`}
                                style={{ width: `${Math.min(100, Math.max(0, item.robust_weight * 100))}%` }}
                              />
                            </div>
                            <span className="text-[11px] text-gray-300">
                              {item.robust_weight.toFixed(2)}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              item.decision === "USED"
                                ? "bg-emerald-950 text-emerald-400 border border-emerald-800"
                                : item.decision === "DOWN_WEIGHTED"
                                ? "bg-amber-950 text-amber-400 border border-amber-800"
                                : item.decision === "REJECTED"
                                ? "bg-red-950 text-red-400 border border-red-800"
                                : "bg-gray-800 text-gray-400 border border-gray-700"
                            }`}
                          >
                            {item.decision}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: UNCERTAINTY & COVARIANCE */}
          {activeTab === "uncertainty" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 bg-gray-800/30 border border-gray-800 rounded-lg space-y-3">
                <h3 className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-2">
                  <BarChart3 className="w-4 h-4" />
                  Confidence Ellipse (95% Confidence)
                </h3>
                {unc ? (
                  <div className="space-y-2 text-xs font-mono">
                    <div className="flex justify-between py-1 border-b border-gray-800">
                      <span className="text-gray-400">Semi-Major Axis (a):</span>
                      <span className="text-white font-semibold">{unc.major_m?.toFixed(2)} m</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-800">
                      <span className="text-gray-400">Semi-Minor Axis (b):</span>
                      <span className="text-white font-semibold">{unc.minor_m?.toFixed(2)} m</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-800">
                      <span className="text-gray-400">Orientation (θ):</span>
                      <span className="text-white font-semibold">{unc.orientation_deg?.toFixed(1)}°</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-800">
                      <span className="text-gray-400">CEP50 (50% Radius):</span>
                      <span className="text-emerald-400 font-bold">{unc.cep50_m?.toFixed(2)} m</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-gray-400">Condition Number (κ):</span>
                      <span
                        className={`font-semibold ${
                          (unc.condition_number || 1) > 20
                            ? "text-amber-400"
                            : "text-emerald-400"
                        }`}
                      >
                        {unc.condition_number?.toFixed(2)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-gray-500 italic">Uncertainty metrics unavailable</p>
                )}
              </div>

              <div className="p-4 bg-gray-800/30 border border-gray-800 rounded-lg space-y-3">
                <h3 className="text-xs font-bold text-cyan-400 uppercase tracking-wider flex items-center gap-2">
                  <Hash className="w-4 h-4" />
                  Local ENU Covariance Matrix (m²)
                </h3>
                {unc?.covariance_matrix ? (
                  <div className="space-y-3">
                    <div className="p-3 bg-gray-950/80 rounded border border-gray-800 font-mono text-xs">
                      <div className="grid grid-cols-2 gap-2 text-center">
                        <div className="p-2 bg-gray-900 rounded">
                          <span className="text-[10px] text-gray-500 block">σ_EE</span>
                          <span className="text-emerald-400 font-bold">
                            {unc.covariance_matrix[0][0].toFixed(2)}
                          </span>
                        </div>
                        <div className="p-2 bg-gray-900 rounded">
                          <span className="text-[10px] text-gray-500 block">σ_EN</span>
                          <span className="text-gray-300">
                            {unc.covariance_matrix[0][1].toFixed(2)}
                          </span>
                        </div>
                        <div className="p-2 bg-gray-900 rounded">
                          <span className="text-[10px] text-gray-500 block">σ_NE</span>
                          <span className="text-gray-300">
                            {unc.covariance_matrix[1][0].toFixed(2)}
                          </span>
                        </div>
                        <div className="p-2 bg-gray-900 rounded">
                          <span className="text-[10px] text-gray-500 block">σ_NN</span>
                          <span className="text-emerald-400 font-bold">
                            {unc.covariance_matrix[1][1].toFixed(2)}
                          </span>
                        </div>
                      </div>
                    </div>
                    <p className="text-[11px] text-gray-400">
                      Derived directly from the Fisher Information Matrix inverse F⁻¹ = (Jᵀ W_eff J)⁻¹ in the local tangent plane.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-gray-500 italic">Covariance matrix not available</p>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: SOLVER & ORIGIN */}
          {activeTab === "solver" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 bg-gray-800/30 border border-gray-800 rounded-lg space-y-3">
                  <h3 className="text-xs font-bold text-purple-400 uppercase tracking-wider flex items-center gap-2">
                    <Cpu className="w-4 h-4" />
                    Local ENU Tangent Plane Origin
                  </h3>
                  <div className="space-y-2 text-xs font-mono">
                    <div className="flex justify-between py-1 border-b border-gray-800">
                      <span className="text-gray-400">Latitude:</span>
                      <span className="text-white">{diagnostics.origin.latitude.toFixed(6)}°</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-800">
                      <span className="text-gray-400">Longitude:</span>
                      <span className="text-white">{diagnostics.origin.longitude.toFixed(6)}°</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-800">
                      <span className="text-gray-400">Altitude:</span>
                      <span className="text-white">{diagnostics.origin.altitude.toFixed(1)} m</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-gray-400">Reference Strategy:</span>
                      <span className="text-purple-300 font-semibold">{diagnostics.origin.reference_strategy}</span>
                    </div>
                  </div>
                </div>

                <div className="p-4 bg-gray-800/30 border border-gray-800 rounded-lg space-y-3">
                  <h3 className="text-xs font-bold text-blue-400 uppercase tracking-wider flex items-center gap-2">
                    <Layers className="w-4 h-4" />
                    Objective Function & Degrees of Freedom
                  </h3>
                  <div className="space-y-2 text-xs font-mono">
                    <div className="flex justify-between py-1 border-b border-gray-800">
                      <span className="text-gray-400">Normalized AOA Huber Cost:</span>
                      <span className="text-blue-400 font-semibold">{diagnostics.normalized_aoa_cost.toFixed(3)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-800">
                      <span className="text-gray-400">Normalized TDOA Huber Cost:</span>
                      <span className="text-cyan-400 font-semibold">{diagnostics.normalized_tdoa_cost.toFixed(3)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-800">
                      <span className="text-gray-400">Total Joint Cost (J):</span>
                      <span className="text-white font-bold">{diagnostics.total_cost.toFixed(3)}</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-gray-400">Total Observations (N+M):</span>
                      <span className="text-gray-200">{diagnostics.total_dof} (AOA: {diagnostics.aoa_dof}, TDOA: {diagnostics.tdoa_dof})</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-3 bg-gray-950/60 border border-gray-800 rounded-lg text-xs text-gray-400 leading-relaxed">
                <strong className="text-gray-200 block mb-1">Architectural Invariance Confirmation:</strong>
                Stage A computes independent AOA and TDOA solutions. Stage B optimizes a joint dimensionless normalized cost function J(P) = Σ ρ(z_AOA) + Σ ρ(z_TDOA) using Levenberg-Marquardt trace damping and Huber loss (k₁=1.5). The fused solution is never computed as an arithmetic or coordinate average.
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-gray-800 bg-gray-950/60 flex items-center justify-between text-xs text-gray-400">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>Audit Trail Preserved in df_fusion_localization</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-gray-800 hover:bg-gray-700 text-white rounded-lg transition-colors font-medium"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default DFFusionDetailsModal;
