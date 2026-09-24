import React, { useState, useEffect, useCallback } from "react";
import {
  Navigation,
  Filter,
  RefreshCw,
  Search,
  ChevronRight,
  Compass,
  Clock,
  Radio,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Layers,
  Activity,
  Play,
} from "lucide-react";
import {
  DFTrackRecord,
  getDFTracks,
  runDFTrackMaintenance,
} from "../services/dfIntelligenceApi";
import {
  DFTrackStatusBadge,
  DFTrackQualityBadge,
} from "./DFTrackStatusBadge";
import { DFTrackDetailModal } from "./DFTrackDetailModal";

interface DFTrackTableProps {
  onSelectTrack?: (track: DFTrackRecord) => void;
}

export const DFTrackTable: React.FC<DFTrackTableProps> = ({ onSelectTrack }) => {
  const [tracks, setTracks] = useState<DFTrackRecord[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedStatus, setSelectedStatus] = useState<string>("ALL");
  const [selectedQuality, setSelectedQuality] = useState<string>("ALL");
  const [searchTrackId, setSearchTrackId] = useState<string>("");
  const [selectedModalTrackId, setSelectedModalTrackId] = useState<string | null>(null);
  const [maintaining, setMaintaining] = useState<boolean>(false);

  const loadTracks = useCallback(async () => {
    try {
      setLoading(true);
      const params: any = { limit: 100 };
      if (selectedStatus !== "ALL") {
        params.status = selectedStatus;
      }
      if (selectedQuality !== "ALL") {
        params.quality_level = selectedQuality;
      }
      const res = await getDFTracks(params);
      let items = res.items || [];
      if (searchTrackId.trim()) {
        const query = searchTrackId.trim().toLowerCase();
        items = items.filter((t) => t.track_id.toLowerCase().includes(query));
      }
      setTracks(items);
      setTotal(res.total || items.length);
    } catch (err) {
      console.error("Failed to load tracks", err);
    } finally {
      setLoading(false);
    }
  }, [selectedStatus, selectedQuality, searchTrackId]);

  useEffect(() => {
    loadTracks();
    const interval = setInterval(loadTracks, 6000);
    return () => clearInterval(interval);
  }, [loadTracks]);

  const handleMaintenanceTick = async () => {
    try {
      setMaintaining(true);
      await runDFTrackMaintenance();
      await loadTracks();
    } catch (err) {
      console.error("Maintenance tick failed:", err);
    } finally {
      setMaintaining(false);
    }
  };

  // Aggregate stats
  const confirmedCount = tracks.filter((t) => t.status === "CONFIRMED").length;
  const tentativeCount = tracks.filter((t) => t.status === "TENTATIVE").length;
  const coastingCount = tracks.filter((t) => t.status === "COASTING").length;
  const lostCount = tracks.filter((t) => t.status === "LOST").length;
  const closedCount = tracks.filter((t) => t.status === "CLOSED").length;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        backgroundColor: "#070d18",
        color: "#e2e8f0",
        fontFamily: "'Inter', sans-serif",
        fontSize: 11,
      }}
    >
      {/* Top Banner Stats */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(5, 1fr)",
          gap: 8,
          padding: "10px 14px",
          backgroundColor: "#0a1324",
          borderBottom: "1px solid rgba(56, 189, 248, 0.15)",
        }}
      >
        <div
          style={{
            padding: "8px 10px",
            background: "rgba(34, 197, 94, 0.1)",
            border: "1px solid rgba(34, 197, 94, 0.3)",
            borderRadius: 6,
          }}
        >
          <div style={{ fontSize: 9, color: "#4ade80", fontWeight: 700, letterSpacing: "0.05em" }}>
            CONFIRMED TRACKS
          </div>
          <div style={{ fontSize: 18, fontWeight: 700, color: "#4ade80", marginTop: 2 }}>
            {confirmedCount}
          </div>
        </div>

        <div
          style={{
            padding: "8px 10px",
            background: "rgba(56, 189, 248, 0.1)",
            border: "1px solid rgba(56, 189, 248, 0.3)",
            borderRadius: 6,
          }}
        >
          <div style={{ fontSize: 9, color: "#38bdf8", fontWeight: 700, letterSpacing: "0.05em" }}>
            TENTATIVE TRACKS
          </div>
          <div style={{ fontSize: 18, fontWeight: 700, color: "#38bdf8", marginTop: 2 }}>
            {tentativeCount}
          </div>
        </div>

        <div
          style={{
            padding: "8px 10px",
            background: "rgba(245, 158, 11, 0.1)",
            border: "1px solid rgba(245, 158, 11, 0.3)",
            borderRadius: 6,
          }}
        >
          <div style={{ fontSize: 9, color: "#fbbf24", fontWeight: 700, letterSpacing: "0.05em" }}>
            COASTING (GAP &gt; 15s)
          </div>
          <div style={{ fontSize: 18, fontWeight: 700, color: "#fbbf24", marginTop: 2 }}>
            {coastingCount}
          </div>
        </div>

        <div
          style={{
            padding: "8px 10px",
            background: "rgba(239, 68, 68, 0.1)",
            border: "1px solid rgba(239, 68, 68, 0.3)",
            borderRadius: 6,
          }}
        >
          <div style={{ fontSize: 9, color: "#f87171", fontWeight: 700, letterSpacing: "0.05em" }}>
            LOST (GAP &gt; 45s)
          </div>
          <div style={{ fontSize: 18, fontWeight: 700, color: "#f87171", marginTop: 2 }}>
            {lostCount}
          </div>
        </div>

        <div
          style={{
            padding: "8px 10px",
            background: "rgba(148, 163, 184, 0.08)",
            border: "1px solid rgba(148, 163, 184, 0.25)",
            borderRadius: 6,
          }}
        >
          <div style={{ fontSize: 9, color: "#94a3b8", fontWeight: 700, letterSpacing: "0.05em" }}>
            CLOSED TRACKS
          </div>
          <div style={{ fontSize: 18, fontWeight: 700, color: "#cbd5e1", marginTop: 2 }}>
            {closedCount}
          </div>
        </div>
      </div>

      {/* Filter and Action Bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "8px 14px",
          background: "#0c172e",
          borderBottom: "1px solid rgba(56, 189, 248, 0.12)",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1 }}>
          <div style={{ position: "relative", width: 180 }}>
            <Search
              size={13}
              style={{ position: "absolute", left: 8, top: "50%", transform: "translateY(-50%)", color: "#64748b" }}
            />
            <input
              type="text"
              placeholder="Search Track ID..."
              value={searchTrackId}
              onChange={(e) => setSearchTrackId(e.target.value)}
              style={{
                width: "100%",
                padding: "4px 8px 4px 26px",
                background: "rgba(15, 23, 42, 0.7)",
                border: "1px solid rgba(56, 189, 248, 0.2)",
                borderRadius: 4,
                color: "#e2e8f0",
                fontSize: 11,
                outline: "none",
              }}
            />
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <Filter size={13} style={{ color: "#64748b" }} />
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              style={{
                padding: "4px 8px",
                background: "rgba(15, 23, 42, 0.7)",
                border: "1px solid rgba(56, 189, 248, 0.2)",
                borderRadius: 4,
                color: "#cbd5e1",
                fontSize: 11,
                outline: "none",
              }}
            >
              <option value="ALL">All Statuses</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="TENTATIVE">Tentative</option>
              <option value="COASTING">Coasting</option>
              <option value="LOST">Lost</option>
              <option value="CLOSED">Closed</option>
            </select>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <select
              value={selectedQuality}
              onChange={(e) => setSelectedQuality(e.target.value)}
              style={{
                padding: "4px 8px",
                background: "rgba(15, 23, 42, 0.7)",
                border: "1px solid rgba(56, 189, 248, 0.2)",
                borderRadius: 4,
                color: "#cbd5e1",
                fontSize: 11,
                outline: "none",
              }}
            >
              <option value="ALL">All Quality Levels</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
              <option value="DEGRADED">Degraded</option>
            </select>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            onClick={handleMaintenanceTick}
            disabled={maintaining}
            style={{
              padding: "4px 10px",
              background: "rgba(56, 189, 248, 0.12)",
              border: "1px solid rgba(56, 189, 248, 0.35)",
              color: "#38bdf8",
              borderRadius: 4,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 5,
              fontSize: 11,
              fontWeight: 600,
            }}
            title="Trigger background lifecycle tick to coast / lost inactive tracks"
          >
            <Clock size={12} className={maintaining ? "animate-spin" : ""} />
            <span>{maintaining ? "Coasting..." : "Run Coasting Tick"}</span>
          </button>

          <button
            onClick={loadTracks}
            disabled={loading}
            style={{
              padding: "4px 8px",
              background: "rgba(30, 41, 59, 0.6)",
              border: "1px solid rgba(148, 163, 184, 0.25)",
              color: "#cbd5e1",
              borderRadius: 4,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 5,
              fontSize: 11,
            }}
            title="Refresh tracks"
          >
            <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* Table Body */}
      <div style={{ flex: 1, overflowY: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
          <thead>
            <tr
              style={{
                background: "#0a1324",
                borderBottom: "1px solid rgba(56, 189, 248, 0.15)",
                color: "#94a3b8",
                fontSize: 10,
                fontFamily: "monospace",
                letterSpacing: "0.05em",
                textTransform: "uppercase",
                position: "sticky",
                top: 0,
                zIndex: 1,
              }}
            >
              <th style={{ padding: "8px 12px" }}>TRACK ID</th>
              <th style={{ padding: "8px 10px" }}>STATUS</th>
              <th style={{ padding: "8px 10px" }}>QUALITY</th>
              <th style={{ padding: "8px 10px" }}>SPEED / COURSE</th>
              <th style={{ padding: "8px 10px" }}>FILTERED POSITION</th>
              <th style={{ padding: "8px 10px" }}>UPDATES</th>
              <th style={{ padding: "8px 10px" }}>LAST UPDATE</th>
              <th style={{ padding: "8px 12px", textAlign: "right" }}>ACTIONS</th>
            </tr>
          </thead>
          <tbody>
            {tracks.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: "center", padding: 32, color: "#64748b" }}>
                  {loading ? "Loading active tracks..." : "No tracking entities found matching filters"}
                </td>
              </tr>
            ) : (
              tracks.map((trk) => (
                <tr
                  key={trk.id}
                  style={{
                    borderBottom: "1px solid rgba(56, 189, 248, 0.08)",
                    transition: "background 0.15s ease",
                    cursor: "pointer",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(56, 189, 248, 0.05)")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                  onClick={() => setSelectedModalTrackId(trk.track_id)}
                >
                  <td style={{ padding: "8px 12px", fontFamily: "monospace", fontWeight: 700, color: "#38bdf8" }}>
                    {trk.track_id}
                  </td>
                  <td style={{ padding: "8px 10px" }}>
                    <DFTrackStatusBadge status={trk.status} size="sm" />
                  </td>
                  <td style={{ padding: "8px 10px" }}>
                    <DFTrackQualityBadge
                      level={trk.track_quality.level}
                      score={trk.track_quality.score}
                      size="sm"
                    />
                  </td>
                  <td style={{ padding: "8px 10px", fontFamily: "monospace" }}>
                    <span style={{ color: "#4ade80", fontWeight: 600 }}>
                      {trk.velocity.speed_mps !== null && trk.velocity.speed_mps !== undefined
                        ? `${trk.velocity.speed_mps.toFixed(1)} m/s`
                        : "0.0 m/s"}
                    </span>{" "}
                    <span style={{ color: "#94a3b8" }}>
                      {trk.velocity.course_deg !== null && trk.velocity.course_deg !== undefined
                        ? `(${trk.velocity.course_deg.toFixed(0)}°)`
                        : ""}
                    </span>
                  </td>
                  <td style={{ padding: "8px 10px", fontFamily: "monospace", color: "#cbd5e1" }}>
                    {trk.current_position.latitude.toFixed(5)}°, {trk.current_position.longitude.toFixed(5)}°
                  </td>
                  <td style={{ padding: "8px 10px", fontFamily: "monospace" }}>
                    <span style={{ color: "#fbbf24" }}>{trk.consecutive_updates}</span>
                    <span style={{ color: "#64748b" }}> / {trk.update_count}</span>
                  </td>
                  <td style={{ padding: "8px 10px", color: "#94a3b8", fontSize: 10 }}>
                    {trk.last_update_at ? new Date(trk.last_update_at).toLocaleTimeString() : "-"}
                  </td>
                  <td style={{ padding: "8px 12px", textAlign: "right" }}>
                    <div style={{ display: "inline-flex", gap: 6 }}>
                      {onSelectTrack && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectTrack(trk);
                          }}
                          style={{
                            background: "rgba(56, 189, 248, 0.15)",
                            border: "1px solid rgba(56, 189, 248, 0.4)",
                            color: "#38bdf8",
                            padding: "3px 8px",
                            borderRadius: 4,
                            fontSize: 10,
                            fontWeight: 600,
                            cursor: "pointer",
                          }}
                        >
                          Focus Map
                        </button>
                      )}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedModalTrackId(trk.track_id);
                        }}
                        style={{
                          background: "rgba(30, 41, 59, 0.6)",
                          border: "1px solid rgba(148, 163, 184, 0.25)",
                          color: "#cbd5e1",
                          padding: "3px 8px",
                          borderRadius: 4,
                          fontSize: 10,
                          cursor: "pointer",
                        }}
                      >
                        Inspect
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Details Modal */}
      {selectedModalTrackId && (
        <DFTrackDetailModal
          trackId={selectedModalTrackId}
          isOpen={!!selectedModalTrackId}
          onClose={() => setSelectedModalTrackId(null)}
          onTrackUpdated={() => loadTracks()}
        />
      )}
    </div>
  );
};
