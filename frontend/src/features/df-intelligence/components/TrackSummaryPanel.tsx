import React, { useState, useEffect, useCallback } from "react";
import {
  Activity,
  Compass,
  TrendingUp,
  Clock,
  ShieldCheck,
  MapPin,
  ExternalLink,
  RefreshCw,
  AlertCircle,
  Radio,
} from "lucide-react";
import {
  DFTargetTrackSummary,
  getTargetSummary,
} from "../services/dfIntelligenceApi";

interface TrackSummaryPanelProps {
  eventId: string | null;
  onFocusCoordinates?: (lat: number, lon: number, zoom?: number) => void;
  onOpenTrackManager?: (trackId?: string | null) => void;
  className?: string;
}

export const TrackSummaryPanel: React.FC<TrackSummaryPanelProps> = ({
  eventId,
  onFocusCoordinates,
  onOpenTrackManager,
  className = "",
}) => {
  const [track, setTrack] = useState<DFTargetTrackSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchTrack = useCallback(async (id: string | null) => {
    try {
      setLoading(true);
      setError(null);
      const res = await getTargetSummary(id);
      setTrack(res.track || null);
    } catch (err: any) {
      if (err.response?.status === 404) {
        setTrack(null);
      } else {
        setError(err.response?.data?.detail || err.message || "Failed to load track summary");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTrack(eventId);
  }, [eventId, fetchTrack]);

  const getStatusBadge = (status?: string | null) => {
    switch (status?.toUpperCase()) {
      case "ACTIVE":
      case "CONFIRMED":
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-950/80 text-emerald-300 border border-emerald-500/50">
            ACTIVE
          </span>
        );
      case "COASTING":
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-950/80 text-amber-300 border border-amber-500/50">
            COASTING
          </span>
        );
      case "LOST":
      case "CLOSED":
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-950/80 text-rose-300 border border-rose-500/50">
            {status}
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-400 border border-slate-700">
            {status || "UNAVAILABLE"}
          </span>
        );
    }
  };

  return (
    <div className={`p-4 rounded-xl bg-slate-900/60 border border-slate-800 ${className}`}>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-emerald-400" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Associated Track (Filtered State)
          </h3>
        </div>
        <div className="flex items-center gap-1.5">
          {getStatusBadge(track?.status)}
          <button
            onClick={() => fetchTrack(eventId)}
            disabled={loading}
            title="Refresh Track"
            className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 transition"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="p-2 rounded bg-rose-950/40 border border-rose-800 text-rose-300 text-xs mb-3">
          {error}
        </div>
      )}

      {track && track.status !== "UNAVAILABLE" ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 bg-slate-950/80 p-3 rounded-lg border border-slate-850 font-mono text-xs">
            <div>
              <span className="text-[10px] text-slate-500 block">TRACK ID</span>
              <span className="font-bold text-slate-100">{track.track_id}</span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block">FILTERED SPEED</span>
              <span className="font-bold text-emerald-400">
                {track.speed_mps != null ? `${track.speed_mps.toFixed(1)} m/s` : "Stationary"}
              </span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block">COURSE</span>
              <span className="font-bold text-slate-200">
                {track.course_deg != null ? `${track.course_deg.toFixed(0)}°` : "—"}
              </span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block">HITS / QUALITY</span>
              <span className="font-bold text-slate-200">
                {track.consecutive_updates} updates ({track.quality_score?.toFixed(0) || 0}%)
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs font-mono pt-1">
            <div className="text-slate-400 text-[11px]">
              Pos: {track.filtered_latitude?.toFixed(5)}°, {track.filtered_longitude?.toFixed(5)}°
            </div>
            <div className="flex items-center gap-1.5">
              {track.filtered_latitude && track.filtered_longitude && onFocusCoordinates && (
                <button
                  onClick={() => onFocusCoordinates(track.filtered_latitude!, track.filtered_longitude!, 16)}
                  className="px-2 py-0.5 text-[11px] font-semibold rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 flex items-center gap-1 transition"
                >
                  <MapPin className="w-3 h-3" />
                  <span>Focus</span>
                </button>
              )}
              {onOpenTrackManager && (
                <button
                  onClick={() => onOpenTrackManager(track.track_id)}
                  className="px-2.5 py-0.5 text-[11px] font-semibold rounded bg-cyan-950 hover:bg-cyan-900 text-cyan-300 border border-cyan-700/50 flex items-center gap-1 transition"
                >
                  <span>Track Detail</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="py-4 text-center text-xs text-slate-500 font-mono">
          No track associated with this event.
        </div>
      )}
    </div>
  );
};
