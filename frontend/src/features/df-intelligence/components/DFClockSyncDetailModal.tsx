import React from "react";
import {
  X,
  Clock,
  CheckCircle,
  AlertTriangle,
  XCircle,
  ShieldCheck,
  Calendar,
  Layers,
  Cpu,
  Hash,
} from "lucide-react";
import { ReceiverClockSyncInfo } from "../services/dfIntelligenceApi";
import { ClockSyncStatusBadge } from "./ClockSyncStatusBadge";

interface DFClockSyncDetailModalProps {
  syncInfo: ReceiverClockSyncInfo | null;
  isOpen: boolean;
  onClose: () => void;
}

export const DFClockSyncDetailModal: React.FC<DFClockSyncDetailModalProps> = ({
  syncInfo,
  isOpen,
  onClose,
}) => {
  if (!isOpen || !syncInfo) return null;

  const isFast = syncInfo.clock_offset_ns > 0;
  const isSlow = syncInfo.clock_offset_ns < 0;
  const isZero = syncInfo.clock_offset_ns === 0;

  const formatOffsetExplanation = () => {
    if (isZero) return "Receiver clock is aligned with the reference standard.";
    if (isFast) {
      return `Receiver clock is RUNNING AHEAD by +${syncInfo.clock_offset_ns.toFixed(
        1
      )} ns (+${(syncInfo.clock_offset_sec * 1e6).toFixed(
        3
      )} μs). Offset is subtracted to recover true arrival time.`;
    }
    return `Receiver clock is RUNNING BEHIND by ${syncInfo.clock_offset_ns.toFixed(
      1
    )} ns (${(syncInfo.clock_offset_sec * 1e6).toFixed(
      3
    )} μs). Offset is subtracted (adding time) to recover true arrival time.`;
  };

  const getEligibilityBadge = () => {
    switch (syncInfo.tdoa_eligibility) {
      case "ELIGIBLE":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            <CheckCircle className="w-3.5 h-3.5" />
            ELIGIBLE FOR TDOA
          </span>
        );
      case "DEGRADED":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30">
            <AlertTriangle className="w-3.5 h-3.5" />
            DEGRADED PARTICIPANT
          </span>
        );
      case "EXCLUDED":
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-rose-500/15 text-rose-400 border border-rose-500/30">
            <XCircle className="w-3.5 h-3.5" />
            EXCLUDED FROM TDOA
          </span>
        );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-slate-900 border border-slate-700/80 rounded-xl shadow-2xl text-slate-100 flex flex-col">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/60 sticky top-0 z-10">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-white tracking-wide">
                  Receiver Clock Synchronization Audit
                </h3>
                <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-cyan-300 font-bold">
                  {syncInfo.receiver_id}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Authoritative timing calibration, offset correction, and temporal validity
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
            title="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-6">
          {/* Top Status & Eligibility Banner */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-lg bg-slate-950/40 border border-slate-800">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold block mb-1">
                Sync Status
              </span>
              <ClockSyncStatusBadge status={syncInfo.sync_status} size="lg" />
            </div>
            <div>
              <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold block mb-1">
                Quality Class & Score
              </span>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-white font-mono">
                  {syncInfo.sync_quality}
                </span>
                <span className="text-xs text-cyan-400 font-mono bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/20">
                  {syncInfo.sync_quality_score.toFixed(1)} / 100
                </span>
              </div>
            </div>
            <div>
              <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold block mb-1">
                TDOA Eligibility
              </span>
              <div>{getEligibilityBadge()}</div>
            </div>
          </div>

          {/* Timestamp Comparison Card: Raw vs Corrected */}
          <div className="p-4 rounded-lg bg-slate-950/60 border border-slate-800/80 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" />
                Raw vs. Corrected Arrival Timestamps
              </span>
              <span className="text-[11px] font-mono text-slate-400">
                Rule: t_corrected = t_raw - clock_offset
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1 p-3 rounded bg-slate-900/80 border border-slate-800">
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                  Raw Hardware Timestamp (Immutable)
                </span>
                <div className="font-mono text-xs text-slate-200 break-all select-all">
                  {syncInfo.raw_arrival_timestamp || "N/A"}
                </div>
                {syncInfo.raw_arrival_timestamp_ns && (
                  <div className="font-mono text-[11px] text-slate-400 flex items-center gap-1">
                    <Hash className="w-3 h-3 text-slate-500" />
                    <span>Epoch (ns): {syncInfo.raw_arrival_timestamp_ns}</span>
                  </div>
                )}
              </div>

              <div className="space-y-1 p-3 rounded bg-cyan-950/20 border border-cyan-500/20">
                <span className="text-[11px] font-semibold text-cyan-400 uppercase tracking-wider block">
                  Corrected Arrival Timestamp
                </span>
                <div className="font-mono text-xs text-cyan-200 break-all select-all">
                  {syncInfo.corrected_arrival_timestamp || "N/A"}
                </div>
                {syncInfo.corrected_arrival_timestamp_ns && (
                  <div className="font-mono text-[11px] text-cyan-300/80 flex items-center gap-1">
                    <Hash className="w-3 h-3 text-cyan-500" />
                    <span>Epoch (ns): {syncInfo.corrected_arrival_timestamp_ns}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="text-xs text-slate-300 bg-slate-900/50 p-2.5 rounded border border-slate-800 flex items-start gap-2">
              <span className="text-cyan-400 font-bold font-mono">Δ</span>
              <span>{formatOffsetExplanation()}</span>
            </div>
          </div>

          {/* Clock Offset & Uncertainty Specifications */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-lg bg-slate-950/40 border border-slate-800 space-y-2">
              <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-cyan-400" />
                Clock Offset Correction
              </span>
              <div className="space-y-1">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-400">Offset (Nanoseconds):</span>
                  <span className="font-mono font-bold text-white">
                    {syncInfo.clock_offset_ns >= 0 ? "+" : ""}
                    {syncInfo.clock_offset_ns.toFixed(2)} ns
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-400">Offset (Microseconds):</span>
                  <span className="font-mono text-slate-300">
                    {syncInfo.clock_offset_sec >= 0 ? "+" : ""}
                    {(syncInfo.clock_offset_sec * 1e6).toFixed(4)} μs
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-400">Sign Convention:</span>
                  <span className="font-mono text-emerald-400 text-[11px]">
                    t_corr = t_raw - offset
                  </span>
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-950/40 border border-slate-800 space-y-2">
              <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                Clock Uncertainty (1-σ)
              </span>
              <div className="space-y-1">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-400">Uncertainty (ns):</span>
                  <span className="font-mono font-bold text-emerald-400">
                    ±{syncInfo.clock_uncertainty_ns !== null && syncInfo.clock_uncertainty_ns !== undefined
                      ? `${syncInfo.clock_uncertainty_ns.toFixed(1)} ns`
                      : "N/A"}
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-400">Uncertainty (μs):</span>
                  <span className="font-mono text-slate-300">
                    ±{syncInfo.clock_uncertainty_sec !== null && syncInfo.clock_uncertainty_sec !== undefined
                      ? `${(syncInfo.clock_uncertainty_sec * 1e6).toFixed(4)} μs`
                      : "N/A"}
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-400">Quality Boundary:</span>
                  <span className="text-slate-400 text-[11px]">
                    {syncInfo.clock_uncertainty_ns && syncInfo.clock_uncertainty_ns <= 50
                      ? "Nominal (< 50 ns)"
                      : "Elevated (> 50 ns)"}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Temporal Validity & Staleness */}
          <div className="p-3.5 rounded-lg bg-slate-950/40 border border-slate-800 space-y-2.5">
            <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-amber-400" />
              Temporal Validity & Staleness Window
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-2 rounded bg-slate-900 border border-slate-800">
                <span className="text-[10px] text-slate-400 uppercase tracking-wider block">
                  Valid From
                </span>
                <span className="font-mono text-slate-200">
                  {syncInfo.valid_from ? new Date(syncInfo.valid_from).toLocaleString() : "Unbounded"}
                </span>
              </div>
              <div className="p-2 rounded bg-slate-900 border border-slate-800">
                <span className="text-[10px] text-slate-400 uppercase tracking-wider block">
                  Valid Until
                </span>
                <span className="font-mono text-slate-200">
                  {syncInfo.valid_until ? new Date(syncInfo.valid_until).toLocaleString() : "Unbounded"}
                </span>
              </div>
              <div className="p-2 rounded bg-slate-900 border border-slate-800">
                <span className="text-[10px] text-slate-400 uppercase tracking-wider block">
                  Sync Age
                </span>
                <span className="font-mono text-slate-200">
                  {syncInfo.sync_age_sec !== null && syncInfo.sync_age_sec !== undefined
                    ? `${syncInfo.sync_age_sec.toFixed(1)} sec`
                    : "Live / Recent"}
                </span>
              </div>
            </div>
          </div>

          {/* Source, Reference & Hardware Characteristics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-2.5 rounded bg-slate-950/40 border border-slate-800">
              <span className="text-[10px] text-slate-400 uppercase tracking-wider block">
                Sync Source
              </span>
              <span className="font-mono font-semibold text-white">{syncInfo.sync_source}</span>
            </div>
            <div className="p-2.5 rounded bg-slate-950/40 border border-slate-800">
              <span className="text-[10px] text-slate-400 uppercase tracking-wider block">
                Time Reference
              </span>
              <span className="font-mono font-semibold text-white">{syncInfo.sync_reference}</span>
            </div>
            <div className="p-2.5 rounded bg-slate-950/40 border border-slate-800">
              <span className="text-[10px] text-slate-400 uppercase tracking-wider block">
                Timestamp Source
              </span>
              <span className="font-mono font-semibold text-white">{syncInfo.timestamp_source}</span>
            </div>
            <div className="p-2.5 rounded bg-slate-950/40 border border-slate-800">
              <span className="text-[10px] text-slate-400 uppercase tracking-wider block">
                Resolution
              </span>
              <span className="font-mono font-semibold text-cyan-300">{syncInfo.timestamp_resolution}</span>
            </div>
          </div>

          {/* Reason Codes & Exclusion Diagnostics */}
          {(syncInfo.reason_codes.length > 0 || syncInfo.exclusion_reason) && (
            <div className="p-3.5 rounded-lg bg-rose-950/20 border border-rose-500/30 space-y-2">
              <span className="text-xs font-semibold text-rose-400 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                Diagnostics & Machine-Readable Reason Codes
              </span>
              {syncInfo.exclusion_reason && (
                <div className="text-xs text-rose-200">
                  <span className="font-semibold text-rose-400">Exclusion Reason: </span>
                  {syncInfo.exclusion_reason}
                </div>
              )}
              {syncInfo.reason_codes.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {syncInfo.reason_codes.map((code, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded text-[11px] font-mono bg-rose-900/40 text-rose-300 border border-rose-500/40 font-semibold"
                    >
                      {code}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-6 py-3 border-t border-slate-800 bg-slate-950/60 sticky bottom-0">
          <span className="text-[11px] font-mono text-slate-500">
            Algorithm: CLOCK-SYNC-v1 | Config: 1.0
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-lg transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
