import React, { useState, useEffect, useCallback } from "react";
import {
  Crosshair,
  Compass,
  Radio,
  Layers,
  RefreshCw,
  Info,
  ShieldCheck,
  AlertTriangle,
  MapPin,
  CheckCircle2,
  AlertCircle,
  Activity,
} from "lucide-react";
import {
  DFFusionLocalizationResponse,
  getEventLocalization,
  solveEventLocalization,
} from "../services/dfIntelligenceApi";
import { LocalizationModeBadge } from "./LocalizationModeBadge";
import { DFFusionDetailsModal } from "./DFFusionDetailsModal";

interface DFFusionPanelProps {
  eventId: string | null;
  onFocusCoordinates?: (lat: number, lon: number, zoom?: number) => void;
  className?: string;
}

export const DFFusionPanel: React.FC<DFFusionPanelProps> = ({
  eventId,
  onFocusCoordinates,
  className = "",
}) => {
  const [data, setData] = useState<DFFusionLocalizationResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [solving, setSolving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState<boolean>(false);

  const fetchFusion = useCallback(async (id: string) => {
    try {
      setLoading(true);
      setError(null);
      const res = await getEventLocalization(id);
      setData(res);
    } catch (err: any) {
      // 404 is normal if fusion hasn't been solved yet
      if (err.response?.status === 404) {
        setData(null);
      } else {
        setError(err.response?.data?.detail || err.message || "Failed to load fusion data");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (eventId) {
      fetchFusion(eventId);
    } else {
      setData(null);
      setError(null);
    }
  }, [eventId, fetchFusion]);

  const handleSolve = async () => {
    if (!eventId) return;
    try {
      setSolving(true);
      setError(null);
      const res = await solveEventLocalization(eventId);
      setData(res);
    } catch (err: any) {
      setError(err.response?.data?.detail || err.message || "Fusion solve failed");
    } finally {
      setSolving(false);
    }
  };

  if (!eventId) {
    return (
      <div className={`p-6 text-center text-gray-500 bg-gray-900/40 rounded-xl border border-gray-800 ${className}`}>
        <Crosshair className="w-10 h-10 mx-auto mb-2 text-gray-600 opacity-60" />
        <p className="text-sm">Select an RF Event to view AOA + TDOA Fusion localization.</p>
      </div>
    );
  }

  return (
    <div className={`space-y-4 ${className}`}>
      {/* Header card with mode and re-solve */}
      <div className="p-4 rounded-xl bg-gray-900/80 border border-gray-800 shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400">
              <Crosshair className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-400">Event Fusion</span>
                <span className="font-mono text-xs text-amber-400 font-semibold">{eventId}</span>
              </div>
              <div className="mt-1 flex items-center gap-2">
                {data ? (
                  <LocalizationModeBadge mode={data.mode} />
                ) : (
                  <span className="text-xs text-gray-500">Unsolved</span>
                )}
                {data && (
                  <span
                    className={`text-xs px-2 py-0.5 rounded font-medium ${
                      data.quality.level === "HIGH"
                        ? "bg-emerald-950/80 text-emerald-400 border border-emerald-800"
                        : data.quality.level === "MEDIUM"
                        ? "bg-amber-950/80 text-amber-400 border border-amber-800"
                        : "bg-red-950/80 text-red-400 border border-red-800"
                    }`}
                  >
                    {data.quality.level} ({data.quality.score})
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleSolve}
              disabled={solving}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-500 disabled:opacity-50 rounded-lg shadow transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${solving ? "animate-spin" : ""}`} />
              {solving ? "Solving..." : "Solve Fusion"}
            </button>
            {data && (
              <button
                onClick={() => setIsDetailsOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-gray-300 bg-gray-800 hover:bg-gray-700 rounded-lg border border-gray-700 transition-colors"
              >
                <Info className="w-3.5 h-3.5 text-blue-400" />
                Diagnostics
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="mt-3 p-2.5 rounded-lg bg-red-950/60 border border-red-800 text-red-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {loading && !data && (
        <div className="p-8 text-center text-gray-400">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-amber-500" />
          <p className="text-xs">Computing joint AOA+TDOA localization...</p>
        </div>
      )}

      {!loading && !data && (
        <div className="p-8 text-center text-gray-400 bg-gray-900/40 rounded-xl border border-gray-800">
          <Crosshair className="w-8 h-8 mx-auto mb-2 text-amber-500/80" />
          <p className="text-sm text-gray-200 font-medium">Fusion has not been solved for this event.</p>
          <p className="text-xs text-gray-400 mt-1">Click the "Solve Fusion" button above to compute joint AOA+TDOA localization.</p>
        </div>
      )}

      {data && (
        <>
          {/* 3-Result Architecture Cards: AOA Independent, TDOA Independent, Joint FUSED */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* AOA Independent Result Card */}
            <div className="p-3.5 rounded-xl bg-gray-900/60 border border-blue-900/40 hover:border-blue-700/60 transition-colors">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5 text-blue-400 text-xs font-bold tracking-wide">
                  <Compass className="w-4 h-4" />
                  <span>AOA ESTIMATE</span>
                </div>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${
                    data.aoa.status === "VALID"
                      ? "bg-blue-950 text-blue-300 border border-blue-800"
                      : "bg-gray-800 text-gray-400"
                  }`}
                >
                  {data.aoa.status}
                </span>
              </div>

              <div className="space-y-1.5 text-xs font-mono">
                <div>
                  <span className="text-gray-400 text-[10px] block">Coordinates:</span>
                  <span className="text-gray-200 font-semibold">
                    {data.aoa.latitude != null && data.aoa.longitude != null
                      ? `${data.aoa.latitude.toFixed(5)}°, ${data.aoa.longitude.toFixed(5)}°`
                      : "No Solution"}
                  </span>
                </div>
                <div className="flex justify-between text-[11px] text-gray-400 pt-1 border-t border-gray-800">
                  <span>RMS Residual:</span>
                  <span className="text-gray-300">
                    {data.aoa.residual_rms_deg != null
                      ? `${data.aoa.residual_rms_deg.toFixed(2)}°`
                      : "N/A"}
                  </span>
                </div>
                <div className="flex justify-between text-[11px] text-gray-400">
                  <span>Sensors:</span>
                  <span className="text-gray-300">{data.aoa.used_sensors_count}</span>
                </div>
              </div>

              {data.aoa.latitude != null && data.aoa.longitude != null && onFocusCoordinates && (
                <button
                  onClick={() => onFocusCoordinates(data.aoa.latitude!, data.aoa.longitude!)}
                  className="mt-3 w-full py-1 text-[11px] font-medium text-blue-400 hover:text-blue-300 bg-blue-950/40 hover:bg-blue-900/40 rounded border border-blue-900/50 flex items-center justify-center gap-1 transition-colors"
                >
                  <MapPin className="w-3 h-3" /> Focus AOA
                </button>
              )}
            </div>

            {/* TDOA Independent Result Card */}
            <div className="p-3.5 rounded-xl bg-gray-900/60 border border-cyan-900/40 hover:border-cyan-700/60 transition-colors">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5 text-cyan-400 text-xs font-bold tracking-wide">
                  <Radio className="w-4 h-4" />
                  <span>TDOA ESTIMATE</span>
                </div>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${
                    data.tdoa.status === "VALID"
                      ? "bg-cyan-950 text-cyan-300 border border-cyan-800"
                      : "bg-gray-800 text-gray-400"
                  }`}
                >
                  {data.tdoa.status}
                </span>
              </div>

              <div className="space-y-1.5 text-xs font-mono">
                <div>
                  <span className="text-gray-400 text-[10px] block">Coordinates:</span>
                  <span className="text-gray-200 font-semibold">
                    {data.tdoa.latitude != null && data.tdoa.longitude != null
                      ? `${data.tdoa.latitude.toFixed(5)}°, ${data.tdoa.longitude.toFixed(5)}°`
                      : "No Solution"}
                  </span>
                </div>
                <div className="flex justify-between text-[11px] text-gray-400 pt-1 border-t border-gray-800">
                  <span>RMS Residual:</span>
                  <span className="text-gray-300">
                    {data.tdoa.residual_rms_sec != null
                      ? `${(data.tdoa.residual_rms_sec * 1e9).toFixed(1)} ns`
                      : "N/A"}
                  </span>
                </div>
                <div className="flex justify-between text-[11px] text-gray-400">
                  <span>Receivers:</span>
                  <span className="text-gray-300">{data.tdoa.used_receivers_count}</span>
                </div>
              </div>

              {data.tdoa.latitude != null && data.tdoa.longitude != null && onFocusCoordinates && (
                <button
                  onClick={() => onFocusCoordinates(data.tdoa.latitude!, data.tdoa.longitude!)}
                  className="mt-3 w-full py-1 text-[11px] font-medium text-cyan-400 hover:text-cyan-300 bg-cyan-950/40 hover:bg-cyan-900/40 rounded border border-cyan-900/50 flex items-center justify-center gap-1 transition-colors"
                >
                  <MapPin className="w-3 h-3" /> Focus TDOA
                </button>
              )}
            </div>

            {/* FUSED Joint Result Card (Highlighted) */}
            <div className="p-3.5 rounded-xl bg-gradient-to-b from-amber-950/40 to-gray-900/80 border border-amber-500/50 shadow-lg ring-1 ring-amber-500/20">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5 text-amber-400 text-xs font-bold tracking-wide">
                  <Crosshair className="w-4 h-4" />
                  <span>JOINT FUSED</span>
                </div>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-mono font-bold ${
                    data.fused.status === "CONVERGED"
                      ? "bg-emerald-950 text-emerald-400 border border-emerald-800"
                      : "bg-amber-950 text-amber-400 border border-amber-800"
                  }`}
                >
                  {data.fused.status}
                </span>
              </div>

              <div className="space-y-1.5 text-xs font-mono">
                <div>
                  <span className="text-gray-400 text-[10px] block">Fused Location:</span>
                  <span className="text-amber-300 font-bold text-sm">
                    {data.fused.latitude != null && data.fused.longitude != null
                      ? `${data.fused.latitude.toFixed(5)}°, ${data.fused.longitude.toFixed(5)}°`
                      : "No Solution"}
                  </span>
                </div>
                <div className="flex justify-between text-[11px] text-gray-400 pt-1 border-t border-gray-800">
                  <span>CEP50 (Uncertainty):</span>
                  <span className="text-emerald-400 font-bold">
                    {data.fused.uncertainty?.cep50_m != null
                      ? `${data.fused.uncertainty.cep50_m.toFixed(1)} m`
                      : "N/A"}
                  </span>
                </div>
                <div className="flex justify-between text-[11px] text-gray-400">
                  <span>Iterations / Cost:</span>
                  <span className="text-gray-300">
                    {data.fused.iteration_count} iter ({data.fused.final_cost.toExponential(1)})
                  </span>
                </div>
              </div>

              {data.fused.latitude != null && data.fused.longitude != null && onFocusCoordinates && (
                <button
                  onClick={() => onFocusCoordinates(data.fused.latitude!, data.fused.longitude!)}
                  className="mt-3 w-full py-1 text-[11px] font-semibold text-amber-300 hover:text-amber-200 bg-amber-900/40 hover:bg-amber-800/40 rounded border border-amber-600/50 flex items-center justify-center gap-1 transition-colors"
                >
                  <MapPin className="w-3 h-3 text-amber-400" /> Focus Fused
                </button>
              )}
            </div>
          </div>

          {/* Consistency & Measurement Support Card */}
          <div className="p-4 rounded-xl bg-gray-900/60 border border-gray-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-300 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                Cross-Modal Consistency
              </span>
              <span
                className={`text-xs px-2 py-0.5 rounded font-bold ${
                  data.consistency.status === "CONSISTENT"
                    ? "bg-emerald-950 text-emerald-400 border border-emerald-800"
                    : data.consistency.status === "SLIGHT_DISCREPANCY"
                    ? "bg-blue-950 text-blue-400 border border-blue-800"
                    : data.consistency.status === "DISCREPANCY_WARNING"
                    ? "bg-amber-950 text-amber-400 border border-amber-800"
                    : "bg-red-950 text-red-400 border border-red-800"
                }`}
              >
                {data.consistency.status}
              </span>
            </div>

            <div className="flex items-center justify-between text-xs text-gray-400 font-mono bg-gray-950/40 p-2.5 rounded border border-gray-800/80">
              <span>Distance Between AOA & TDOA Solves:</span>
              <span className="text-white font-bold text-sm">
                {data.consistency.difference_m != null
                  ? `${data.consistency.difference_m.toFixed(1)} m`
                  : "N/A"}
              </span>
            </div>

            {/* Contribution Breakdown */}
            <div className="pt-2 border-t border-gray-800">
              <span className="text-[11px] font-semibold text-gray-400 block mb-2">
                Measurement Participation & Outlier Weighting
              </span>
              <div className="grid grid-cols-2 gap-3 text-xs">
                {/* AOA Breakdown */}
                <div className="p-2.5 bg-gray-950/40 rounded border border-gray-800 font-mono">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-blue-400 font-bold">AOA Sensors</span>
                    <span className="text-gray-300 font-semibold">{data.contribution.aoa_measurements_used} Used</span>
                  </div>
                  <div className="flex justify-between text-[11px] text-gray-400">
                    <span>Downweighted: {data.contribution.aoa_downweighted}</span>
                    <span>Rejected: {data.contribution.aoa_rejected}</span>
                  </div>
                </div>

                {/* TDOA Breakdown */}
                <div className="p-2.5 bg-gray-950/40 rounded border border-gray-800 font-mono">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-cyan-400 font-bold">TDOA Pairs</span>
                    <span className="text-gray-300 font-semibold">{data.contribution.tdoa_measurements_used} Used</span>
                  </div>
                  <div className="flex justify-between text-[11px] text-gray-400">
                    <span>Downweighted: {data.contribution.tdoa_downweighted}</span>
                    <span>Rejected: {data.contribution.tdoa_rejected}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Diagnostics Modal */}
      <DFFusionDetailsModal
        isOpen={isDetailsOpen}
        onClose={() => setIsDetailsOpen(false)}
        fusionData={data}
      />
    </div>
  );
};

export default DFFusionPanel;
