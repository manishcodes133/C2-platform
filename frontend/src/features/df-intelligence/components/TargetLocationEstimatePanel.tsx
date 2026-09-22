import React, { useState, useEffect, useCallback } from "react";
import {
  Target,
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
  ArrowUpRight,
  TrendingUp,
  Sliders,
  Copy,
  Check,
} from "lucide-react";
import {
  DFTargetSummaryResponse,
  getTargetSummary,
} from "../services/dfIntelligenceApi";

interface TargetLocationEstimatePanelProps {
  eventId: string | null;
  onFocusCoordinates?: (lat: number, lon: number, zoom?: number) => void;
  onSelectTrack?: (trackId: string) => void;
  onSwitchTab?: (tab: string) => void;
  className?: string;
}

export const TargetLocationEstimatePanel: React.FC<TargetLocationEstimatePanelProps> = ({
  eventId,
  onFocusCoordinates,
  onSelectTrack,
  onSwitchTab,
  className = "",
}) => {
  const [data, setData] = useState<DFTargetSummaryResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const fetchSummary = useCallback(async (id: string | null) => {
    try {
      setLoading(true);
      setError(null);
      const res = await getTargetSummary(id);
      setData(res);
    } catch (err: any) {
      if (err.response?.status === 404) {
        setData(null);
      } else {
        setError(err.response?.data?.detail || err.message || "Failed to load target summary");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSummary(eventId);
    const interval = setInterval(() => {
      fetchSummary(eventId);
    }, 5000);
    return () => clearInterval(interval);
  }, [eventId, fetchSummary]);

  const handleCopyCoords = (lat?: number | null, lon?: number | null) => {
    if (lat == null || lon == null) return;
    navigator.clipboard.writeText(`${lat.toFixed(6)}, ${lon.toFixed(6)}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const getMethodBadgeClass = (method: string) => {
    switch (method) {
      case "AOA + TDOA FUSION":
        return "bg-cyan-950/80 text-cyan-300 border-cyan-500/50 shadow-cyan-900/30";
      case "AOA ONLY":
        return "bg-amber-950/80 text-amber-300 border-amber-500/50 shadow-amber-900/30";
      case "TDOA ONLY":
        return "bg-purple-950/80 text-purple-300 border-purple-500/50 shadow-purple-900/30";
      case "INSUFFICIENT":
      case "INVALID":
        return "bg-rose-950/80 text-rose-300 border-rose-500/50 shadow-rose-900/30";
      default:
        return "bg-slate-800 text-slate-300 border-slate-700";
    }
  };

  const getQualityBadgeClass = (quality: string) => {
    switch (quality?.toUpperCase()) {
      case "EXCELLENT":
      case "HIGH":
      case "GOOD":
        return "bg-emerald-950/80 text-emerald-300 border-emerald-500/40";
      case "MEDIUM":
      case "FAIR":
      case "MODERATE":
        return "bg-amber-950/80 text-amber-300 border-amber-500/40";
      case "LOW":
      case "POOR":
      case "DEGRADED":
        return "bg-rose-950/80 text-rose-300 border-rose-500/40";
      default:
        return "bg-slate-800 text-slate-400 border-slate-700";
    }
  };

  const getTrackStatusClass = (status: string) => {
    switch (status?.toUpperCase()) {
      case "ACTIVE":
      case "CONFIRMED":
        return "bg-emerald-950/70 text-emerald-300 border-emerald-500/40";
      case "COASTING":
        return "bg-amber-950/70 text-amber-300 border-amber-500/40";
      case "LOST":
      case "CLOSED":
        return "bg-rose-950/70 text-rose-300 border-rose-500/40";
      default:
        return "bg-slate-800 text-slate-400 border-slate-700";
    }
  };

  const formatLat = (lat?: number | null) => {
    if (lat == null) return "—";
    const dir = lat >= 0 ? "N" : "S";
    return `${Math.abs(lat).toFixed(6)}° ${dir}`;
  };

  const formatLon = (lon?: number | null) => {
    if (lon == null) return "—";
    const dir = lon >= 0 ? "E" : "W";
    return `${Math.abs(lon).toFixed(6)}° ${dir}`;
  };

  return (
    <div className={`flex flex-col h-full bg-slate-950 text-slate-200 ${className}`}>
      {/* Top Banner & Control Bar */}
      <div className="p-4 border-b border-slate-800 bg-slate-900/60 backdrop-blur">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-cyan-950/60 border border-cyan-500/30 text-cyan-400">
              <Target className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold tracking-wide text-slate-100 uppercase">
                  Target Location Estimate
                </h2>
                {data?.is_stale && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-900/50 text-amber-300 border border-amber-600/40 font-mono">
                    STALE
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 font-mono">
                {data?.event_id ? `EVENT: ${data.event_id}` : "GLOBAL SENSOR CONSENSUS"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => fetchSummary(eventId)}
              disabled={loading}
              title="Refresh Estimate"
              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white transition disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-cyan-400" : ""}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
        {error && (
          <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-800/60 text-rose-300 flex items-start gap-2.5 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {/* 1. Authoritative Target Position Card */}
        {data?.localization && data.localization.status !== "UNAVAILABLE" ? (
          <div className="relative p-4 rounded-xl bg-gradient-to-b from-slate-900 to-slate-950 border border-cyan-500/30 shadow-lg shadow-cyan-950/20 overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-cyan-500/5 rounded-full blur-3xl pointer-events-none" />

            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                <Crosshair className="w-3.5 h-3.5" /> Authoritative Location
              </span>
              <div className="flex items-center gap-1.5">
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-full border shadow-sm ${getMethodBadgeClass(
                    data.localization.method
                  )}`}
                >
                  {data.localization.method}
                </span>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                    data.localization.status === "VALID"
                      ? "bg-emerald-950/80 text-emerald-300 border-emerald-500/40"
                      : "bg-amber-950/80 text-amber-300 border-amber-500/40"
                  }`}
                >
                  {data.localization.status}
                </span>
              </div>
            </div>

            {/* Coordinates Display */}
            <div className="grid grid-cols-2 gap-3 mb-3 bg-slate-950/60 p-3 rounded-lg border border-slate-800">
              <div>
                <span className="text-[10px] uppercase font-mono text-slate-400 block mb-0.5">Latitude</span>
                <span className="text-base font-bold font-mono text-slate-100 tracking-tight">
                  {formatLat(data.localization.latitude)}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-mono text-slate-400 block mb-0.5">Longitude</span>
                <span className="text-base font-bold font-mono text-slate-100 tracking-tight">
                  {formatLon(data.localization.longitude)}
                </span>
              </div>
            </div>

            {/* Actions: Map Focus & Copy */}
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
              <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1.5">
                <span>Alt: {data.localization.altitude ? `${data.localization.altitude.toFixed(1)} m AGL` : "Surface"}</span>
                <span>•</span>
                <span className="text-slate-500">
                  {data.localization.algorithm_version || "FUSION-v1"}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => handleCopyCoords(data.localization.latitude, data.localization.longitude)}
                  title="Copy Lat/Lon to clipboard"
                  className="px-2 py-1 text-[11px] font-mono rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center gap-1 border border-slate-700 transition"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copied ? "Copied" : "Copy"}</span>
                </button>
                {data.localization.latitude && data.localization.longitude && onFocusCoordinates && (
                  <button
                    onClick={() =>
                      onFocusCoordinates(data.localization.latitude!, data.localization.longitude!, 16)
                    }
                    className="px-2.5 py-1 text-[11px] font-semibold rounded bg-cyan-600 hover:bg-cyan-500 text-white flex items-center gap-1 shadow-sm transition"
                  >
                    <MapPin className="w-3 h-3" />
                    <span>Focus Map</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="p-6 rounded-xl bg-slate-900/40 border border-slate-800/80 text-center">
            <AlertTriangle className="w-8 h-8 text-amber-500/80 mx-auto mb-2" />
            <h3 className="text-sm font-semibold text-slate-200 mb-1">Target Location Unavailable</h3>
            <p className="text-xs text-slate-400 max-w-xs mx-auto">
              {data?.localization?.status_reason || "Insufficient participating sensors to compute an authoritative target estimate."}
            </p>
          </div>
        )}

        {/* 2. Key Metrics Grid */}
        <div className="grid grid-cols-2 gap-2.5">
          {/* Sensors Card */}
          <div className="p-3 rounded-lg bg-slate-900/60 border border-slate-800">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                <Radio className="w-3 h-3 text-cyan-400" /> Sensors Support
              </span>
              <span className="text-xs font-mono font-bold text-cyan-300">
                {data?.localization?.sensors_used ?? 0} / {data?.localization?.sensors_available ?? 0}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-mono">
              AOA: {data?.localization?.aoa_sensors_used ?? 0} • TDOA: {data?.localization?.tdoa_receivers_used ?? 0}
            </p>
          </div>

          {/* Geometry Quality Card */}
          <div className="p-3 rounded-lg bg-slate-900/60 border border-slate-800">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                <Sliders className="w-3 h-3 text-emerald-400" /> Geometry Quality
              </span>
              <span
                className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${getQualityBadgeClass(
                  data?.localization?.geometry_quality || "UNKNOWN"
                )}`}
              >
                {data?.localization?.geometry_quality || "UNKNOWN"}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-mono">
              GDOP: {data?.localization?.geometry_details?.gdop ? data.localization.geometry_details.gdop.toFixed(2) : "—"} • Div: {data?.localization?.geometry_details?.spatial_diversity || "—"}
            </p>
          </div>

          {/* DOA Quality Card */}
          <div className="p-3 rounded-lg bg-slate-900/60 border border-slate-800">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                <Compass className="w-3 h-3 text-amber-400" /> DOA Quality
              </span>
              <span
                className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${getQualityBadgeClass(
                  data?.localization?.doa_quality || "UNKNOWN"
                )}`}
              >
                {data?.localization?.doa_quality || "UNKNOWN"}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-mono">
              Score: {data?.localization?.doa_quality_score != null ? `${data.localization.doa_quality_score.toFixed(0)}%` : "—"}
            </p>
          </div>

          {/* Position Uncertainty Card */}
          <div className="p-3 rounded-lg bg-slate-900/60 border border-slate-800">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-purple-400" /> Uncertainty (1σ)
              </span>
              <span
                className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                  data?.localization?.position_uncertainty?.status === "VALID"
                    ? "bg-purple-950/80 text-purple-300 border-purple-500/40"
                    : "bg-slate-800 text-slate-400 border-slate-700"
                }`}
              >
                {data?.localization?.position_uncertainty?.status || "—"}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-mono truncate">
              {data?.localization?.position_uncertainty?.major_axis_m
                ? `${data.localization.position_uncertainty.major_axis_m.toFixed(0)}m × ${data.localization.position_uncertainty.minor_axis_m?.toFixed(0)}m`
                : "—"}
            </p>
          </div>
        </div>

        {/* 3. Distinct Track State Section */}
        <div className="p-3.5 rounded-xl bg-slate-900/50 border border-slate-800">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-emerald-400" />
              <span className="text-xs font-semibold text-slate-200 uppercase tracking-wide">
                Kinematic Track State
              </span>
            </div>
            {data?.track && (
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getTrackStatusClass(
                  data.track.status
                )}`}
              >
                {data.track.status}
              </span>
            )}
          </div>

          <p className="text-[11px] text-slate-400 mb-2.5">
            Filtered kinematic state from Step 16 Kalman tracking filter. Distinguishes sequential movement from instantaneous RF localization.
          </p>

          {data?.track && data.track.status !== "UNAVAILABLE" ? (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2 bg-slate-950/80 p-2.5 rounded-lg border border-slate-850 font-mono text-xs">
                <div>
                  <span className="text-[10px] text-slate-500 block">TRACK ID</span>
                  <span className="font-bold text-slate-200">{data.track.track_id}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">UPDATES</span>
                  <span className="font-bold text-slate-200">{data.track.consecutive_updates} consecutive</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">SPEED</span>
                  <span className="font-bold text-emerald-400">
                    {data.track.speed_mps != null ? `${data.track.speed_mps.toFixed(1)} m/s` : "Stationary"}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">COURSE</span>
                  <span className="font-bold text-slate-200">
                    {data.track.course_deg != null ? `${data.track.course_deg.toFixed(0)}°` : "—"}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[10px] text-slate-500 font-mono">
                  Quality: {data.track.quality} ({data.track.quality_score?.toFixed(0) || 0}%)
                </span>
                <button
                  onClick={() => {
                    if (data.track?.track_id && onSelectTrack) {
                      onSelectTrack(data.track.track_id);
                    }
                    if (onSwitchTab) {
                      onSwitchTab("TRACKS");
                    }
                  }}
                  className="text-[11px] text-cyan-400 hover:text-cyan-300 font-semibold flex items-center gap-1 transition"
                >
                  <span>Open Track Manager</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="py-2 text-center text-xs text-slate-500 font-mono">
              No active track currently associated with this event.
            </div>
          )}
        </div>

        {/* 4. Diagnostic Baseline Preview */}
        <div className="p-3.5 rounded-xl bg-slate-900/40 border border-slate-800">
          <div className="flex items-center justify-between mb-1.5">
            <div className="flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-slate-400" />
              <span className="text-xs font-semibold text-slate-300 uppercase tracking-wide">
                Pairwise Baseline (Diagnostic)
              </span>
            </div>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700 font-mono">
              DIAGNOSTIC ONLY
            </span>
          </div>

          <div className="p-2.5 rounded-lg bg-amber-950/20 border border-amber-800/30 text-amber-400/90 text-[11px] mb-2.5 flex items-start gap-2">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
            <span>
              <strong>Diagnostic baseline — not the final localization.</strong> Raw pairwise intersections represent legacy unweighted baselines and are preserved for sensor health diagnostics.
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/80 font-mono text-xs mb-2">
            <div>
              <span className="text-[10px] text-slate-500 block">EVALUATED PAIRS</span>
              <span className="font-bold text-slate-200">
                {data?.pairwise_intersections?.length ?? 0} ({data?.pairwise_consistency?.valid_pairs_count ?? 0} valid)
              </span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block">SPREAD / DISPERSION</span>
              <span className="font-bold text-slate-200">
                {data?.pairwise_consistency?.dispersion_m != null
                  ? `${data.pairwise_consistency.dispersion_m.toFixed(0)} m`
                  : "—"}
              </span>
            </div>
          </div>

          <button
            onClick={() => onSwitchTab?.("PAIRWISE")}
            className="w-full py-1.5 text-xs font-semibold rounded bg-slate-800 hover:bg-slate-750 text-slate-200 hover:text-white border border-slate-700 flex items-center justify-center gap-1.5 transition"
          >
            <span>Inspect All Pairwise Intersections ({data?.pairwise_intersections?.length ?? 0})</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
          </button>
        </div>
      </div>
    </div>
  );
};
