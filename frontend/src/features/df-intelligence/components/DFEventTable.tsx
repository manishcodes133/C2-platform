import React, { useState, useEffect, useCallback } from "react";
import {
  Radio,
  Filter,
  RefreshCw,
  Search,
  SlidersHorizontal,
  ChevronRight,
  Clock,
  Layers,
  ShieldAlert,
  Crosshair,
} from "lucide-react";
import {
  DFEventRecord,
  getDFEvents,
  DFEventStatus,
} from "../services/dfIntelligenceApi";
import {
  DFEventStatusBadge,
  DFCorrelationQualityBadge,
} from "./DFEventStatusBadge";
import { DFEventDetailModal } from "./DFEventDetailModal";

interface DFEventTableProps {
  onSelectFusionEvent?: (eventId: string) => void;
}

export const DFEventTable: React.FC<DFEventTableProps> = ({ onSelectFusionEvent }) => {
  const [events, setEvents] = useState<DFEventRecord[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedStatus, setSelectedStatus] = useState<string>("ALL");
  const [searchSignal, setSearchSignal] = useState<string>("");
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    try {
      setLoading(true);
      const params: any = { limit: 100 };
      if (selectedStatus !== "ALL") {
        params.status = selectedStatus;
      }
      if (searchSignal.trim()) {
        params.signal_id = searchSignal.trim();
      }
      const res = await getDFEvents(params);
      setEvents(res.items || []);
      setTotal(res.total || 0);
    } catch (err) {
      console.error("Failed to load canonical events", err);
    } finally {
      setLoading(false);
    }
  }, [selectedStatus, searchSignal]);

  useEffect(() => {
    loadEvents();
    const interval = setInterval(loadEvents, 10000);
    return () => clearInterval(interval);
  }, [loadEvents]);

  // Aggregate stats
  const confirmedCount = events.filter((e) => e.status === "CONFIRMED").length;
  const candidateCount = events.filter((e) => e.status === "CANDIDATE").length;
  const ambiguousCount = events.filter((e) => e.status === "AMBIGUOUS" || e.is_ambiguous).length;
  const partialCount = events.filter((e) => e.status === "PARTIAL").length;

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
      {/* Top Controls & Metrics Bar */}
      <div
        style={{
          padding: "10px 14px",
          background: "#0b1426",
          borderBottom: "1px solid #1e293b",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        {/* Metric Cards Row */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
          <div
            style={{
              padding: "6px 10px",
              borderRadius: 6,
              background: "rgba(15, 23, 42, 0.7)",
              border: "1px solid rgba(0, 229, 255, 0.2)",
            }}
          >
            <div style={{ fontSize: 9, color: "#94a3b8", textTransform: "uppercase", fontWeight: 700 }}>
              Total Events
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: "#00e5ff", marginTop: 2 }}>
              {total}
            </div>
          </div>

          <div
            style={{
              padding: "6px 10px",
              borderRadius: 6,
              background: "rgba(15, 23, 42, 0.7)",
              border: "1px solid rgba(34, 197, 94, 0.25)",
            }}
          >
            <div style={{ fontSize: 9, color: "#94a3b8", textTransform: "uppercase", fontWeight: 700 }}>
              Confirmed
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: "#4ade80", marginTop: 2 }}>
              {confirmedCount}
            </div>
          </div>

          <div
            style={{
              padding: "6px 10px",
              borderRadius: 6,
              background: "rgba(15, 23, 42, 0.7)",
              border: "1px solid rgba(56, 189, 248, 0.25)",
            }}
          >
            <div style={{ fontSize: 9, color: "#94a3b8", textTransform: "uppercase", fontWeight: 700 }}>
              Candidate / Partial
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: "#38bdf8", marginTop: 2 }}>
              {candidateCount + partialCount}
            </div>
          </div>

          <div
            style={{
              padding: "6px 10px",
              borderRadius: 6,
              background: "rgba(15, 23, 42, 0.7)",
              border: "1px solid rgba(239, 68, 68, 0.25)",
            }}
          >
            <div style={{ fontSize: 9, color: "#94a3b8", textTransform: "uppercase", fontWeight: 700 }}>
              Ambiguous
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: "#f87171", marginTop: 2 }}>
              {ambiguousCount}
            </div>
          </div>
        </div>

        {/* Filters and Search Row */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {["ALL", "CONFIRMED", "CANDIDATE", "PARTIAL", "AMBIGUOUS", "CLOSED"].map((st) => (
              <button
                key={st}
                onClick={() => setSelectedStatus(st)}
                style={{
                  padding: "4px 8px",
                  borderRadius: 4,
                  fontSize: 10,
                  fontWeight: 700,
                  fontFamily: "monospace",
                  cursor: "pointer",
                  border: `1px solid ${selectedStatus === st ? "#00e5ff" : "#1e293b"}`,
                  background: selectedStatus === st ? "rgba(0, 229, 255, 0.15)" : "#0e182e",
                  color: selectedStatus === st ? "#00e5ff" : "#94a3b8",
                }}
              >
                {st}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ position: "relative" }}>
              <input
                type="text"
                placeholder="Filter by Signal ID..."
                value={searchSignal}
                onChange={(e) => setSearchSignal(e.target.value)}
                style={{
                  padding: "4px 8px 4px 24px",
                  borderRadius: 4,
                  border: "1px solid #1e293b",
                  background: "#08101d",
                  color: "#f8fafc",
                  fontSize: 10,
                  width: 140,
                }}
              />
              <Search
                size={11}
                style={{ position: "absolute", left: 8, top: "50%", transform: "translateY(-50%)", color: "#64748b" }}
              />
            </div>
            <button
              onClick={loadEvents}
              title="Refresh events"
              style={{
                background: "#0e182e",
                border: "1px solid #1e293b",
                borderRadius: 4,
                padding: "4px 8px",
                color: "#94a3b8",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 4,
                fontSize: 10,
              }}
            >
              <RefreshCw size={11} />
              Sync
            </button>
          </div>
        </div>
      </div>

      {/* Events Table Body */}
      <div style={{ flex: 1, overflowY: "auto", minHeight: 0 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
          <thead>
            <tr
              style={{
                background: "#0a1222",
                borderBottom: "1px solid #1e293b",
                color: "#94a3b8",
                textAlign: "left",
                position: "sticky",
                top: 0,
                zIndex: 2,
              }}
            >
              <th style={{ padding: "8px 12px" }}>Canonical Event ID</th>
              <th style={{ padding: "8px 12px" }}>Lifecycle</th>
              <th style={{ padding: "8px 12px" }}>Freq (MHz)</th>
              <th style={{ padding: "8px 12px" }}>Receivers</th>
              <th style={{ padding: "8px 12px" }}>Quality</th>
              <th style={{ padding: "8px 12px" }}>Burst Span</th>
              <th style={{ padding: "8px 12px", textAlign: "right" }}>Inspect</th>
            </tr>
          </thead>
          <tbody>
            {loading && events.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ padding: 30, textAlign: "center", color: "#64748b" }}>
                  Loading canonical RF observation events...
                </td>
              </tr>
            ) : events.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ padding: 30, textAlign: "center", color: "#64748b" }}>
                  No correlated RF events match the active filter criteria.
                </td>
              </tr>
            ) : (
              events.map((evt) => (
                <tr
                  key={evt.id}
                  onClick={() => setSelectedEventId(evt.event_id)}
                  style={{
                    borderBottom: "1px solid rgba(255, 255, 255, 0.04)",
                    cursor: "pointer",
                    transition: "background 0.15s ease",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(0, 229, 255, 0.04)")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                >
                  <td style={{ padding: "8px 12px", fontFamily: "monospace", color: "#00e5ff", fontWeight: 700 }}>
                    {evt.event_id}
                  </td>
                  <td style={{ padding: "8px 12px" }}>
                    <DFEventStatusBadge status={evt.status} size="sm" />
                  </td>
                  <td style={{ padding: "8px 12px", color: "#f8fafc" }}>
                    {evt.reference_frequency_mhz.toFixed(4)}
                  </td>
                  <td style={{ padding: "8px 12px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <span
                        style={{
                          padding: "1px 5px",
                          borderRadius: 3,
                          background: evt.receiver_count >= 2 ? "rgba(34, 197, 94, 0.15)" : "rgba(100, 116, 139, 0.15)",
                          color: evt.receiver_count >= 2 ? "#4ade80" : "#94a3b8",
                          fontFamily: "monospace",
                          fontWeight: 700,
                          fontSize: 10,
                        }}
                      >
                        {evt.receiver_count} Rx
                      </span>
                      <span style={{ fontSize: 10, color: "#64748b", fontFamily: "monospace" }}>
                        {evt.participating_receivers.slice(0, 2).join(", ")}
                        {evt.participating_receivers.length > 2 ? ` +${evt.participating_receivers.length - 2}` : ""}
                      </span>
                    </div>
                  </td>
                  <td style={{ padding: "8px 12px" }}>
                    <DFCorrelationQualityBadge quality={evt.correlation_quality} score={evt.correlation_score} size="sm" />
                  </td>
                  <td style={{ padding: "8px 12px", color: "#cbd5e1", fontSize: 10 }}>
                    {evt.event_duration_ns !== null && evt.event_duration_ns !== undefined
                      ? evt.event_duration_ns < 1000
                        ? `${evt.event_duration_ns} ns`
                        : evt.event_duration_ns < 1000000
                        ? `${(evt.event_duration_ns / 1000).toFixed(1)} µs`
                        : `${(evt.event_duration_ns / 1000000).toFixed(1)} ms`
                      : "—"}
                  </td>
                  <td style={{ padding: "8px 12px", textAlign: "right" }}>
                    {onSelectFusionEvent && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectFusionEvent(evt.event_id);
                        }}
                        style={{
                          padding: "3px 8px",
                          borderRadius: 4,
                          border: "1px solid rgba(245, 158, 11, 0.4)",
                          background: "rgba(245, 158, 11, 0.12)",
                          color: "#fbbf24",
                          fontSize: 10,
                          fontWeight: 600,
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 3,
                          marginRight: 6,
                        }}
                        title="Open AOA+TDOA Fusion Engine for this event"
                      >
                        <Crosshair size={10} />
                        Fusion
                      </button>
                    )}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedEventId(evt.event_id);
                      }}
                      style={{
                        padding: "3px 8px",
                        borderRadius: 4,
                        border: "1px solid rgba(0, 229, 255, 0.3)",
                        background: "rgba(0, 229, 255, 0.1)",
                        color: "#00e5ff",
                        fontSize: 10,
                        fontWeight: 600,
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 2,
                      }}
                    >
                      Inspect
                      <ChevronRight size={11} />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Inspect Event Modal */}
      {selectedEventId && (
        <DFEventDetailModal
          eventId={selectedEventId}
          isOpen={Boolean(selectedEventId)}
          onClose={() => setSelectedEventId(null)}
          onEventUpdated={() => loadEvents()}
        />
      )}
    </div>
  );
};
