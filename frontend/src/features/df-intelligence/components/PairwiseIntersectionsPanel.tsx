import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Layers,
  AlertTriangle,
  Info,
  RefreshCw,
  Filter,
  CheckCircle2,
  XCircle,
  MapPin,
  HelpCircle,
  ExternalLink,
} from "lucide-react";
import {
  DFDiagnosticPairItem,
  DFDiagnosticConsistency,
  getTargetSummary,
} from "../services/dfIntelligenceApi";

interface PairwiseIntersectionsPanelProps {
  eventId: string | null;
  onFocusCoordinates?: (lat: number, lon: number, zoom?: number) => void;
  onSwitchToEstimate?: () => void;
  className?: string;
}

export const PairwiseIntersectionsPanel: React.FC<PairwiseIntersectionsPanelProps> = ({
  eventId,
  onFocusCoordinates,
  onSwitchToEstimate,
  className = "",
}) => {
  const [pairs, setPairs] = useState<DFDiagnosticPairItem[]>([]);
  const [consistency, setConsistency] = useState<DFDiagnosticConsistency | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<"ALL" | "VALID" | "OUTLIER">("ALL");

  const fetchPairs = useCallback(async (id: string | null) => {
    try {
      setLoading(true);
      setError(null);
      const res = await getTargetSummary(id);
      setPairs(res.pairwise_intersections || []);
      setConsistency(res.pairwise_consistency || null);
    } catch (err: any) {
      if (err.response?.status === 404) {
        setPairs([]);
        setConsistency(null);
      } else {
        setError(err.response?.data?.detail || err.message || "Failed to load pairwise diagnostics");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPairs(eventId);
  }, [eventId, fetchPairs]);

  const filteredPairs = useMemo(() => {
    if (filterMode === "VALID") {
      return pairs.filter((p) => p.status === "VALID" && !p.is_outlier);
    }
    if (filterMode === "OUTLIER") {
      return pairs.filter((p) => p.is_outlier || p.status === "OUTLIER");
    }
    return pairs;
  }, [pairs, filterMode]);

  const getStatusBadge = (status: string, isOutlier: boolean) => {
    if (isOutlier || status === "OUTLIER") {
      return (
        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-950/80 text-rose-300 border border-rose-500/50">
          OUTLIER
        </span>
      );
    }
    switch (status?.toUpperCase()) {
      case "VALID":
        return (
          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-950/80 text-emerald-300 border border-emerald-500/50">
            VALID
          </span>
        );
      case "DEGRADED":
        return (
          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-950/80 text-amber-300 border border-amber-500/50">
            DEGRADED
          </span>
        );
      case "NEAR_PARALLEL":
      case "PARALLEL":
        return (
          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-950/80 text-blue-300 border border-blue-500/50">
            PARALLEL
          </span>
        );
      case "NEAR_OPPOSITE":
      case "OPPOSITE":
        return (
          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-950/80 text-purple-300 border border-purple-500/50">
            OPPOSITE
          </span>
        );
      default:
        return (
          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-400 border border-slate-700">
            {status || "UNKNOWN"}
          </span>
        );
    }
  };

  return (
    <div className={`flex flex-col h-full bg-slate-950 text-slate-200 ${className}`}>
      {/* Top Header */}
      <div className="p-4 border-b border-slate-800 bg-slate-900/60 backdrop-blur">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-amber-950/50 border border-amber-500/30 text-amber-400">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold tracking-wide text-slate-100 uppercase">
                  Pairwise Intersections
                </h2>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-900/40 text-amber-300 border border-amber-700/40 font-mono">
                  DIAGNOSTIC BASELINE
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-mono">
                {eventId ? `EVENT: ${eventId}` : "ALL RECENT SENSOR PAIRS"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {onSwitchToEstimate && (
              <button
                onClick={onSwitchToEstimate}
                className="px-2.5 py-1 text-xs font-semibold rounded bg-cyan-950/80 hover:bg-cyan-900 border border-cyan-500/40 text-cyan-300 flex items-center gap-1 transition"
                title="Switch to Authoritative Estimate"
              >
                <span>Target Estimate</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            )}
            <button
              onClick={() => fetchPairs(eventId)}
              disabled={loading}
              title="Refresh Pairwise Diagnostics"
              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white transition disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-amber-400" : ""}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Mandatory Diagnostic Disclaimer Banner */}
      <div className="mx-4 mt-4 p-3 rounded-xl bg-amber-950/30 border border-amber-500/30 text-amber-300 text-xs flex items-start gap-2.5">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
        <div className="space-y-1">
          <div className="font-semibold text-amber-200">
            Diagnostic baseline — not the final localization
          </div>
          <div className="text-[11px] text-amber-300/80 leading-relaxed">
            These pairwise intersections represent unweighted geometric ray intersections used for sensor baseline diagnostics and outlier rejection.
            Do not mistake pairwise points for target position. The authoritative position estimate is available on the{" "}
            <button
              onClick={onSwitchToEstimate}
              className="underline font-semibold hover:text-white transition"
            >
              Target Estimate tab
            </button>.
          </div>
        </div>
      </div>

      {/* Consistency Summary Cards */}
      <div className="grid grid-cols-3 gap-2.5 px-4 pt-3">
        <div className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800">
          <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">Total Pairs</span>
          <span className="text-base font-bold font-mono text-slate-100">
            {pairs.length}
          </span>
          <span className="text-[10px] text-slate-500 block">
            {consistency?.valid_pairs_count ?? 0} valid
          </span>
        </div>

        <div className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800">
          <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">Dispersion</span>
          <span className="text-base font-bold font-mono text-slate-100">
            {consistency?.dispersion_m != null ? `${consistency.dispersion_m.toFixed(0)} m` : "—"}
          </span>
          <span className="text-[10px] text-slate-500 block">spread</span>
        </div>

        <div className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800">
          <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">Consistency</span>
          <span
            className={`text-xs font-bold font-mono block mt-1 ${
              consistency?.status === "GOOD"
                ? "text-emerald-400"
                : consistency?.status === "MODERATE"
                ? "text-amber-400"
                : "text-slate-400"
            }`}
          >
            {consistency?.status || "—"}
          </span>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center justify-between px-4 pt-3 pb-1">
        <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-lg border border-slate-800 text-xs">
          <button
            onClick={() => setFilterMode("ALL")}
            className={`px-2.5 py-1 rounded font-medium transition ${
              filterMode === "ALL" ? "bg-slate-800 text-white shadow-sm" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            All ({pairs.length})
          </button>
          <button
            onClick={() => setFilterMode("VALID")}
            className={`px-2.5 py-1 rounded font-medium transition ${
              filterMode === "VALID" ? "bg-emerald-950/80 text-emerald-300 border border-emerald-600/30" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Valid ({pairs.filter((p) => p.status === "VALID" && !p.is_outlier).length})
          </button>
          <button
            onClick={() => setFilterMode("OUTLIER")}
            className={`px-2.5 py-1 rounded font-medium transition ${
              filterMode === "OUTLIER" ? "bg-rose-950/80 text-rose-300 border border-rose-600/30" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Outliers ({pairs.filter((p) => p.is_outlier || p.status === "OUTLIER").length})
          </button>
        </div>
      </div>

      {/* Pairs List / Table */}
      <div className="flex-1 overflow-y-auto px-4 py-2 space-y-2 custom-scrollbar">
        {error && (
          <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-800/60 text-rose-300 text-xs">
            {error}
          </div>
        )}

        {filteredPairs.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 font-mono">
            No pairwise intersections found matching filter.
          </div>
        ) : (
          filteredPairs.map((pair) => {
            const hasCoords = pair.latitude != null && pair.longitude != null;
            return (
              <div
                key={pair.pair_id}
                className="p-3 rounded-xl bg-slate-900/50 hover:bg-slate-900/80 border border-slate-800/80 transition"
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold font-mono text-slate-100">
                      {pair.sensor_a} ↔ {pair.sensor_b}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {getStatusBadge(pair.status, pair.is_outlier)}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono mb-2 bg-slate-950/60 p-2 rounded border border-slate-850">
                  <div>
                    <span className="text-slate-500 block">BEARINGS</span>
                    <span className="text-slate-300">
                      {pair.bearing_a != null ? `${pair.bearing_a.toFixed(1)}°` : "—"} / {pair.bearing_b != null ? `${pair.bearing_b.toFixed(1)}°` : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">COORDINATES</span>
                    <span className={hasCoords ? "text-slate-300" : "text-slate-600"}>
                      {hasCoords
                        ? `${pair.latitude!.toFixed(4)}°, ${pair.longitude!.toFixed(4)}°`
                        : "No intersection"}
                    </span>
                  </div>
                </div>

                {pair.reason && (
                  <div className="text-[10px] text-rose-400/90 font-mono mb-2 bg-rose-950/30 px-2 py-1 rounded border border-rose-900/40">
                    Reason: {pair.reason}
                  </div>
                )}

                {hasCoords && onFocusCoordinates && (
                  <div className="flex justify-end pt-1">
                    <button
                      onClick={() => onFocusCoordinates(pair.latitude!, pair.longitude!, 16)}
                      className="px-2 py-0.5 text-[10px] font-semibold rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center gap-1 border border-slate-700 transition"
                    >
                      <MapPin className="w-2.5 h-2.5" />
                      <span>Focus on Map</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
