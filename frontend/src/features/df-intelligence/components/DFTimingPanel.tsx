import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Clock,
  ShieldCheck,
  AlertTriangle,
  Activity,
  Ruler,
  RefreshCw,
  Info,
  CheckCircle2,
  ExternalLink,
  ShieldAlert,
  HelpCircle,
  Sliders,
  Cpu,
  Layers,
  CheckCircle,
  XCircle,
  AlertCircle,
  Radio,
} from "lucide-react";
import { useDFContext } from "../context/DFContext";
import { useTheme } from "../../../context/ThemeContext";
import {
  getLiveTDOA,
  getEventTDOA,
  type TDOAResponse,
  type TDOAPairwiseItem,
  type ReceiverClockSyncInfo,
} from "../services/dfIntelligenceApi";
import { DFTimingDetailModal } from "./DFTimingDetailModal";
import { ClockSyncStatusBadge } from "./ClockSyncStatusBadge";
import { DFClockSyncDetailModal } from "./DFClockSyncDetailModal";
import { DFEventStatusBadge } from "./DFEventStatusBadge";
import { DFEventDetailModal } from "./DFEventDetailModal";

interface DFTimingPanelProps {
  eventId?: string | null;
  onSelectPair?: (pair: TDOAPairwiseItem | null) => void;
}

export const DFTimingPanel: React.FC<DFTimingPanelProps> = ({
  eventId = null,
  onSelectPair,
}) => {
  const { latestBySystem, systemIds, selectedSystems } = useDFContext();
  const { theme } = useTheme();
  const colors = theme?.colors || {
    background: "#060d1a",
    surface: "#0b1220",
    border: "#0e2a45",
    primary: "#00e5ff",
    textMuted: "#64748b",
  };

  const [tdoaData, setTdoaData] = useState<TDOAResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [selectedPair, setSelectedPair] = useState<TDOAPairwiseItem | null>(null);
  const [selectedSyncReceiver, setSelectedSyncReceiver] = useState<ReceiverClockSyncInfo | null>(null);
  const [overrideReference, setOverrideReference] = useState<string>("");
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [inspectEventId, setInspectEventId] = useState<string | null>(null);
  const [targetEventFilter, setTargetEventFilter] = useState<string>(eventId || "");

  // Active receiver system IDs
  const activeIds = selectedSystems.length > 0 ? selectedSystems : systemIds;

  const activeEvtId = targetEventFilter.trim() || eventId || undefined;
  const fetchTDOA = useCallback(async () => {
    try {
      setLoading(true);
      const res = activeEvtId
        ? await getEventTDOA(activeEvtId, {
            reference_receiver_id: overrideReference || undefined,
            time_window_sec: 15.0,
          })
        : await getLiveTDOA({
            reference_receiver_id: overrideReference || undefined,
            time_window_sec: 15.0,
          });
      setTdoaData(res);
    } catch (err) {
      console.warn("TDOA fetch notice:", err);
    } finally {
      setLoading(false);
    }
  }, [activeEvtId, overrideReference]);

  useEffect(() => {
    fetchTDOA();
  }, [fetchTDOA]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      fetchTDOA();
    }, 4000);
    return () => clearInterval(interval);
  }, [autoRefresh, fetchTDOA]);

  // Handle pair selection
  const handleInspectPair = (pair: TDOAPairwiseItem) => {
    setSelectedPair(pair);
    onSelectPair?.(pair);
  };

  const statusColor = useMemo(() => {
    if (!tdoaData) return "#64748b";
    switch (tdoaData.status) {
      case "VALID":
        return "#10b981";
      case "PARTIAL":
        return "#f59e0b";
      case "INSUFFICIENT_RECEIVERS":
      case "INVALID":
      default:
        return "#ef4444";
    }
  }, [tdoaData]);

  // Excluded or unsynchronized receivers detection
  const excludedReceivers = useMemo(() => {
    if (!tdoaData?.receivers) return [];
    return tdoaData.receivers.filter(
      (r) =>
        r.tdoa_eligibility === "EXCLUDED" ||
        r.sync_status === "UNSYNCED" ||
        r.sync_status === "STALE" ||
        r.sync_status === "INVALID"
    );
  }, [tdoaData]);

  // High clock uncertainty dominance detection (Section 44)
  const hasClockUncertaintyDominance = useMemo(() => {
    if (!tdoaData?.tdoa) return false;
    return tdoaData.tdoa.some((m) =>
      m.reason_codes.includes("CLOCK_UNCERTAINTY_HIGH")
    );
  }, [tdoaData]);

  // Relative timeline offsets for visualization (normalized to ns)
  const timelinePoints = useMemo(() => {
    if (!tdoaData || !tdoaData.tdoa.length) return [];
    const refId = tdoaData.reference_receiver_id || "REF";
    const pts = [{ id: refId, offset_ns: 0, isRef: true, qClass: "EXCELLENT" }];

    tdoaData.tdoa.forEach((m) => {
      pts.push({
        id: m.receiver_id,
        offset_ns: m.tdoa_nanoseconds,
        isRef: false,
        qClass: m.quality_class,
      });
    });

    const offsets = pts.map((p) => p.offset_ns);
    const minOff = Math.min(...offsets);
    const maxOff = Math.max(...offsets);
    const span = maxOff - minOff || 1;

    return pts.map((p) => ({
      ...p,
      pct: ((p.offset_ns - minOff) / span) * 80 + 10, // 10% to 90%
    }));
  }, [tdoaData]);

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        minHeight: 0,
        background: colors.surface || "#0b1220",
        border: `1px solid ${colors.border || "#0e2a45"}`,
        borderRadius: 8,
        overflow: "hidden",
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
      }}
    >
      {/* PANEL HEADER */}
      <div
        style={{
          padding: "12px 16px",
          borderBottom: `1px solid ${colors.border || "#0e2a45"}`,
          background: "linear-gradient(90deg, #091322, #0c1a2e)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            style={{
              width: 30,
              height: 30,
              borderRadius: 6,
              background: "rgba(0, 229, 255, 0.12)",
              border: "1px solid rgba(0, 229, 255, 0.3)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#00e5ff",
            }}
          >
            <Clock size={16} />
          </div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#f8fafc", letterSpacing: "0.04em" }}>
              TDOA TIMING & RF EVENT CORRELATION (STEP 14)
            </div>
            <div style={{ fontSize: 10, color: colors.textMuted || "#64748b" }}>
              Common RF Event Identity, Clock Calibration & Precision TDOA Pipeline
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {/* Reference Selector */}
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11 }}>
            <span style={{ color: "#94a3b8" }}>Ref:</span>
            <select
              value={overrideReference}
              onChange={(e) => setOverrideReference(e.target.value)}
              style={{
                background: "#08101d",
                color: "#00e5ff",
                border: "1px solid #142a45",
                borderRadius: 4,
                padding: "3px 8px",
                fontSize: 11,
                fontFamily: "inherit",
              }}
            >
              <option value="">AUTO (Deterministic)</option>
              {activeIds.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={() => setAutoRefresh(!autoRefresh)}
            title={autoRefresh ? "Pause live polling" : "Resume live polling"}
            style={{
              background: autoRefresh ? "rgba(16, 185, 129, 0.15)" : "rgba(100, 116, 139, 0.2)",
              border: `1px solid ${autoRefresh ? "#10b981" : "#64748b"}`,
              color: autoRefresh ? "#34d399" : "#94a3b8",
              padding: "4px 8px",
              borderRadius: 4,
              fontSize: 10,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {autoRefresh ? "LIVE" : "PAUSED"}
          </button>

          <button
            onClick={fetchTDOA}
            disabled={loading}
            title="Refresh timing calculation"
            style={{
              background: "rgba(14, 42, 69, 0.8)",
              border: "1px solid #1a3f6a",
              color: "#e2e8f0",
              padding: "4px 8px",
              borderRadius: 4,
              fontSize: 11,
              display: "flex",
              alignItems: "center",
              gap: 4,
              cursor: loading ? "not-allowed" : "pointer",
            }}
          >
            <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* Step 14 Active RF Event Identity & Integrity Banner */}
      <div
        style={{
          background: "linear-gradient(90deg, rgba(14, 28, 54, 0.9) 0%, rgba(8, 16, 29, 0.9) 100%)",
          border: "1px solid rgba(0, 229, 255, 0.25)",
          borderRadius: 6,
          padding: "7px 12px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Radio size={13} style={{ color: "#00e5ff" }} />
          <span style={{ fontSize: 10, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase" }}>
            RF Event:
          </span>
          <input
            type="text"
            placeholder="Live (or enter EVT-...)"
            value={targetEventFilter}
            onChange={(e) => setTargetEventFilter(e.target.value)}
            style={{
              padding: "2px 8px",
              borderRadius: 4,
              border: "1px solid #334155",
              background: "#08101d",
              color: "#00e5ff",
              fontSize: 10,
              fontFamily: "monospace",
              width: 170,
            }}
          />
          {tdoaData?.event_id && (
            <button
              onClick={() => setInspectEventId(tdoaData.event_id || null)}
              style={{
                padding: "2px 6px",
                borderRadius: 4,
                border: "1px solid rgba(0, 229, 255, 0.3)",
                background: "rgba(0, 229, 255, 0.1)",
                color: "#00e5ff",
                fontSize: 10,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Inspect Event
            </button>
          )}
        </div>

        {tdoaData?.status === "AMBIGUOUS" && (
          <div style={{ display: "flex", alignItems: "center", gap: 5, color: "#f87171", fontSize: 10, fontWeight: 700 }}>
            <AlertTriangle size={12} />
            AMBIGUOUS EVENT IDENTITY
          </div>
        )}
      </div>

      {/* METRIC CARDS HEADER */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(6, 1fr)",
          gap: 1,
          background: colors.border || "#0e2a45",
          borderBottom: `1px solid ${colors.border || "#0e2a45"}`,
        }}
      >
        <div style={{ background: colors.surface || "#0b1220", padding: "10px 14px" }}>
          <div style={{ fontSize: 10, color: "#64748b", textTransform: "uppercase" }}>TDOA Status</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: statusColor, marginTop: 2 }}>
            {tdoaData?.status || "INITIALIZING"}
          </div>
        </div>

        <div style={{ background: colors.surface || "#0b1220", padding: "10px 14px" }}>
          <div style={{ fontSize: 10, color: "#64748b", textTransform: "uppercase" }}>Reference Rx</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#00e5ff", marginTop: 2 }}>
            {tdoaData?.reference_receiver_id || "—"}
          </div>
        </div>

        <div style={{ background: colors.surface || "#0b1220", padding: "10px 14px" }}>
          <div style={{ fontSize: 10, color: "#64748b", textTransform: "uppercase" }}>Synchronized Rx</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#34d399", marginTop: 2 }}>
            {tdoaData?.synchronized_receivers_count ?? tdoaData?.valid_receivers ?? 0}
          </div>
        </div>

        <div style={{ background: colors.surface || "#0b1220", padding: "10px 14px" }}>
          <div style={{ fontSize: 10, color: "#64748b", textTransform: "uppercase" }}>Excluded Rx</div>
          <div
            style={{
              fontSize: 13,
              fontWeight: 700,
              color: (tdoaData?.excluded_receivers_count ?? tdoaData?.excluded_receivers ?? 0) > 0 ? "#f87171" : "#94a3b8",
              marginTop: 2,
            }}
          >
            {tdoaData?.excluded_receivers_count ?? tdoaData?.excluded_receivers ?? 0}
          </div>
        </div>

        <div style={{ background: colors.surface || "#0b1220", padding: "10px 14px" }}>
          <div style={{ fontSize: 10, color: "#64748b", textTransform: "uppercase" }}>TDOA Pairs (N-1)</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#f8fafc", marginTop: 2 }}>
            {tdoaData?.tdoa.length ?? 0}
          </div>
        </div>

        <div style={{ background: colors.surface || "#0b1220", padding: "10px 14px" }}>
          <div style={{ fontSize: 10, color: "#64748b", textTransform: "uppercase" }}>Avg Sync Score</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#34d399", marginTop: 2 }}>
            {tdoaData?.timing?.average_quality_score ? `${tdoaData.timing.average_quality_score.toFixed(0)}/100` : "—"}
          </div>
        </div>
      </div>

      {/* BODY SCROLL CONTAINER */}
      <div style={{ flex: 1, overflowY: "auto", padding: 14, display: "flex", flexDirection: "column", gap: 14 }}>
        {/* EXPLICIT WARNING BANNERS */}
        {excludedReceivers.length > 0 && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: 6,
              background: "rgba(239, 68, 68, 0.1)",
              border: "1px solid rgba(239, 68, 68, 0.3)",
              display: "flex",
              alignItems: "flex-start",
              gap: 10,
            }}
          >
            <AlertCircle size={18} color="#f87171" style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#fca5a5" }}>
                Clock Synchronization Warning: {excludedReceivers.length} Receiver(s) Excluded from TDOA Pairs
              </div>
              <div style={{ fontSize: 11, color: "#e2e8f0", marginTop: 2 }}>
                Receivers [
                {excludedReceivers.map((r) => `${r.receiver_id} (${r.sync_status})`).join(", ")}
                ] have untrusted, stale, or unsynchronized timing. To preserve mathematical integrity, they are excluded from TDOA difference pairs. Raw arrival timestamps are retained in the audit history.
              </div>
            </div>
          </div>
        )}

        {hasClockUncertaintyDominance && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: 6,
              background: "rgba(245, 158, 11, 0.1)",
              border: "1px solid rgba(245, 158, 11, 0.3)",
              display: "flex",
              alignItems: "flex-start",
              gap: 10,
            }}
          >
            <AlertTriangle size={18} color="#fbbf24" style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#fcd34d" }}>
                Timing Uncertainty Dominance: Clock Error Exceeds True Arrival Delta
              </div>
              <div style={{ fontSize: 11, color: "#e2e8f0", marginTop: 2 }}>
                Pairwise measurements flagged with <code style={{ color: "#fbbf24" }}>CLOCK_UNCERTAINTY_HIGH</code> indicate clock uncertainty substantially exceeds the arrival time difference (e.g. true diff = 100 ns, clock uncertainty = 500 ns). The engine has automatically downgraded quality to WEAK to prevent false operational confidence.
              </div>
            </div>
          </div>
        )}

        {/* RECEIVER CLOCK SYNCHRONIZATION & STATUS TABLE (STEP 13) */}
        {tdoaData?.receivers && tdoaData.receivers.length > 0 && (
          <div style={{ background: "#08101d", border: "1px solid #142a45", borderRadius: 6, overflow: "hidden" }}>
            <div
              style={{
                padding: "10px 14px",
                borderBottom: "1px solid #142a45",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                background: "linear-gradient(90deg, rgba(8, 16, 29, 0.9), rgba(12, 26, 46, 0.9))",
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", display: "flex", alignItems: "center", gap: 6 }}>
                <Cpu size={13} color="#00e5ff" />
                RECEIVER CLOCK SYNCHRONIZATION STATUS & TIMING CALIBRATION
              </div>
              <div style={{ fontSize: 10, color: "#64748b" }}>
                Sign: t_corr = t_raw - offset
              </div>
            </div>

            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, textAlign: "left" }}>
              <thead>
                <tr style={{ background: "#0c1729", borderBottom: "1px solid #142a45", color: "#64748b", fontSize: 10 }}>
                  <th style={{ padding: "8px 12px" }}>Receiver ID</th>
                  <th style={{ padding: "8px 12px" }}>Sync Status</th>
                  <th style={{ padding: "8px 12px" }}>Quality</th>
                  <th style={{ padding: "8px 12px" }}>Clock Offset (ns)</th>
                  <th style={{ padding: "8px 12px" }}>Uncertainty (1-σ)</th>
                  <th style={{ padding: "8px 12px" }}>Sync Age</th>
                  <th style={{ padding: "8px 12px" }}>TDOA Eligibility</th>
                  <th style={{ padding: "8px 12px", textAlign: "right" }}>Inspect</th>
                </tr>
              </thead>
              <tbody>
                {tdoaData.receivers.map((rx, idx) => (
                  <tr
                    key={rx.receiver_id || idx}
                    style={{
                      borderBottom: "1px solid #142a45",
                      cursor: "pointer",
                      background:
                        selectedSyncReceiver?.receiver_id === rx.receiver_id
                          ? "rgba(0, 229, 255, 0.08)"
                          : rx.tdoa_eligibility === "EXCLUDED"
                          ? "rgba(239, 68, 68, 0.05)"
                          : "transparent",
                    }}
                    onClick={() => setSelectedSyncReceiver(rx)}
                    className="hover:bg-slate-900/60"
                  >
                    <td style={{ padding: "8px 12px", fontWeight: 700, color: rx.receiver_id === tdoaData.reference_receiver_id ? "#00e5ff" : "#f8fafc" }}>
                      {rx.receiver_id} {rx.receiver_id === tdoaData.reference_receiver_id ? "(Ref)" : ""}
                    </td>
                    <td style={{ padding: "8px 12px" }}>
                      <ClockSyncStatusBadge status={rx.sync_status} size="sm" />
                    </td>
                    <td style={{ padding: "8px 12px" }}>
                      <span
                        style={{
                          color:
                            rx.sync_quality === "EXCELLENT"
                              ? "#34d399"
                              : rx.sync_quality === "GOOD"
                              ? "#22d3ee"
                              : rx.sync_quality === "FAIR"
                              ? "#fbbf24"
                              : "#f87171",
                          fontWeight: 600,
                        }}
                      >
                        {rx.sync_quality} ({rx.sync_quality_score.toFixed(0)})
                      </span>
                    </td>
                    <td style={{ padding: "8px 12px", fontFamily: "inherit" }}>
                      <span style={{ color: rx.clock_offset_ns === 0 ? "#94a3b8" : rx.clock_offset_ns > 0 ? "#38bdf8" : "#f59e0b" }}>
                        {rx.clock_offset_ns >= 0 ? "+" : ""}
                        {rx.clock_offset_ns.toFixed(1)} ns
                      </span>
                    </td>
                    <td style={{ padding: "8px 12px", color: "#34d399" }}>
                      ±{rx.clock_uncertainty_ns !== null && rx.clock_uncertainty_ns !== undefined
                        ? `${rx.clock_uncertainty_ns.toFixed(1)} ns`
                        : "—"}
                    </td>
                    <td style={{ padding: "8px 12px", color: "#94a3b8" }}>
                      {rx.sync_age_sec !== null && rx.sync_age_sec !== undefined
                        ? `${rx.sync_age_sec.toFixed(1)} s`
                        : "Recent"}
                    </td>
                    <td style={{ padding: "8px 12px" }}>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color:
                            rx.tdoa_eligibility === "ELIGIBLE"
                              ? "#34d399"
                              : rx.tdoa_eligibility === "DEGRADED"
                              ? "#fbbf24"
                              : "#f87171",
                        }}
                      >
                        {rx.tdoa_eligibility}
                      </span>
                    </td>
                    <td style={{ padding: "8px 12px", textAlign: "right" }}>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedSyncReceiver(rx);
                        }}
                        style={{
                          background: "rgba(0, 229, 255, 0.12)",
                          border: "1px solid rgba(0, 229, 255, 0.3)",
                          color: "#00e5ff",
                          borderRadius: 4,
                          padding: "3px 7px",
                          fontSize: 10,
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 3,
                        }}
                      >
                        Details <ExternalLink size={10} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* RELATIVE ARRIVAL OFFSET TIMELINE */}
        <div
          style={{
            background: "#08101d",
            border: "1px solid #142a45",
            borderRadius: 6,
            padding: "12px 14px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", display: "flex", alignItems: "center", gap: 6 }}>
              <Clock size={12} color="#00e5ff" />
              CORRECTED ARRIVAL TIMELINE (Time Domain Only — Relative to Reference)
            </div>
            <div style={{ fontSize: 10, color: "#64748b" }}>
              Reference = 0.0 ns
            </div>
          </div>

          {timelinePoints.length > 0 ? (
            <div style={{ position: "relative", height: 54, marginTop: 8, marginBottom: 4 }}>
              {/* Central axis line */}
              <div
                style={{
                  position: "absolute",
                  top: 24,
                  left: 0,
                  right: 0,
                  height: 2,
                  background: "#1e3a5f",
                  borderRadius: 1,
                }}
              />

              {timelinePoints.map((pt, idx) => (
                <div
                  key={idx}
                  style={{
                    position: "absolute",
                    left: `${pt.pct}%`,
                    top: 0,
                    transform: "translateX(-50%)",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                  }}
                >
                  <span
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      color: pt.isRef ? "#00e5ff" : "#f1f5f9",
                      background: "rgba(11, 18, 32, 0.9)",
                      padding: "1px 4px",
                      borderRadius: 3,
                      border: pt.isRef ? "1px solid #00e5ff" : "1px solid #1e3a5f",
                    }}
                  >
                    {pt.id} {pt.isRef ? "(Ref)" : ""}
                  </span>
                  <div
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      background: pt.isRef ? "#00e5ff" : "#38bdf8",
                      border: "2px solid #08101d",
                      boxShadow: pt.isRef ? "0 0 8px #00e5ff" : "none",
                      marginTop: 4,
                    }}
                  />
                  <span style={{ fontSize: 9, color: "#94a3b8", marginTop: 2 }}>
                    {pt.offset_ns >= 0 ? "+" : ""}{pt.offset_ns.toFixed(0)} ns
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 11, color: "#64748b", textAlign: "center", padding: "10px 0" }}>
              Insufficient synchronized receivers to render relative arrival timeline.
            </div>
          )}

          <div style={{ fontSize: 9, color: "#64748b", marginTop: 8, borderTop: "1px solid #142a45", paddingTop: 6 }}>
            * Note: Visualization represents relative time offsets (Δt = t_i - t_1) in nanoseconds using calibrated timestamps. It does not depict geometric coordinates or physical target locations.
          </div>
        </div>

        {/* MULTI-RECEIVER TRIANGLE CLOSURE CONSISTENCY */}
        {tdoaData && tdoaData.consistency_checks && tdoaData.consistency_checks.length > 0 && (
          <div
            style={{
              background: "#08101d",
              border: "1px solid #142a45",
              borderRadius: 6,
              padding: "10px 14px",
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
              <ShieldCheck size={13} color="#10b981" />
              TRIANGLE CLOSURE CONSISTENCY CHECKS (Section 18)
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {tdoaData.consistency_checks.map((chk, idx) => (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "6px 10px",
                    borderRadius: 4,
                    background: chk.is_consistent ? "rgba(16, 185, 129, 0.08)" : "rgba(239, 68, 68, 0.08)",
                    border: `1px solid ${chk.is_consistent ? "rgba(16, 185, 129, 0.25)" : "rgba(239, 68, 68, 0.25)"}`,
                    fontSize: 11,
                  }}
                >
                  <div>
                    <span style={{ color: "#f8fafc", fontWeight: 600 }}>
                      Loop {chk.receiver_b} ↔ {chk.receiver_a} ↔ {chk.reference_receiver}
                    </span>
                    <span style={{ color: "#64748b", marginLeft: 8 }}>
                      Closure Residual: {(chk.closure_residual_sec * 1e9).toFixed(1)} ns
                    </span>
                  </div>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: chk.is_consistent ? "#34d399" : "#f87171",
                    }}
                  >
                    {chk.is_consistent ? "CONSISTENT" : "DISCREPANCY"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* PAIRWISE TDOA MEASUREMENTS TABLE */}
        <div style={{ background: "#08101d", border: "1px solid #142a45", borderRadius: 6, overflow: "hidden" }}>
          <div
            style={{
              padding: "10px 14px",
              borderBottom: "1px solid #142a45",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8" }}>
              REFERENCE-RELATIVE TDOA MEASUREMENTS (Calibrated Timing Differences)
            </div>
            <div style={{ fontSize: 10, color: "#64748b" }}>
              Algorithm: {tdoaData?.algorithm_version || "TDOA-v1"}
            </div>
          </div>

          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, textAlign: "left" }}>
            <thead>
              <tr style={{ background: "#0c1729", borderBottom: "1px solid #142a45", color: "#64748b", fontSize: 10 }}>
                <th style={{ padding: "8px 12px" }}>Receiver</th>
                <th style={{ padding: "8px 12px" }}>Reference</th>
                <th style={{ padding: "8px 12px" }}>Baseline (m)</th>
                <th style={{ padding: "8px 12px" }}>Δt (Time Diff)</th>
                <th style={{ padding: "8px 12px" }}>Uncertainty</th>
                <th style={{ padding: "8px 12px" }}>Physical Bound</th>
                <th style={{ padding: "8px 12px" }}>Quality</th>
                <th style={{ padding: "8px 12px", textAlign: "right" }}>Audit</th>
              </tr>
            </thead>
            <tbody>
              {tdoaData && tdoaData.tdoa.length > 0 ? (
                tdoaData.tdoa.map((m, idx) => (
                  <tr
                    key={m.pair_id || idx}
                    style={{
                      borderBottom: "1px solid #142a45",
                      cursor: "pointer",
                      background: selectedPair?.pair_id === m.pair_id ? "rgba(0, 229, 255, 0.08)" : "transparent",
                    }}
                    onClick={() => handleInspectPair(m)}
                    className="hover:bg-slate-900/60"
                  >
                    <td style={{ padding: "8px 12px", fontWeight: 600, color: "#f8fafc" }}>{m.receiver_id}</td>
                    <td style={{ padding: "8px 12px", color: "#00e5ff" }}>{m.reference_receiver_id}</td>
                    <td style={{ padding: "8px 12px", color: "#94a3b8" }}>
                      {m.baseline_distance_m != null ? `${m.baseline_distance_m.toLocaleString()} m` : "—"}
                    </td>
                    <td style={{ padding: "8px 12px", fontWeight: 700, color: "#00e5ff" }}>
                      {m.formatted_tdoa}
                    </td>
                    <td style={{ padding: "8px 12px", color: "#94a3b8" }}>
                      ±{(m.measurement_uncertainty_seconds * 1e9).toFixed(1)} ns
                    </td>
                    <td style={{ padding: "8px 12px" }}>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: m.physical_bound_exceeded ? "#f87171" : "#34d399",
                        }}
                      >
                        {m.physical_bound_exceeded ? "EXCEEDED" : "OK"}
                      </span>
                    </td>
                    <td style={{ padding: "8px 12px" }}>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: "2px 6px",
                          borderRadius: 3,
                          background:
                            m.quality_class === "EXCELLENT"
                              ? "rgba(16, 185, 129, 0.2)"
                              : m.quality_class === "GOOD"
                              ? "rgba(6, 182, 212, 0.2)"
                              : m.quality_class === "FAIR"
                              ? "rgba(245, 158, 11, 0.2)"
                              : "rgba(239, 68, 68, 0.2)",
                          color:
                            m.quality_class === "EXCELLENT"
                              ? "#34d399"
                              : m.quality_class === "GOOD"
                              ? "#22d3ee"
                              : m.quality_class === "FAIR"
                              ? "#fbbf24"
                              : "#f87171",
                        }}
                      >
                        {m.quality_class} ({m.quality_score.toFixed(0)})
                      </span>
                    </td>
                    <td style={{ padding: "8px 12px", textAlign: "right" }}>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleInspectPair(m);
                        }}
                        style={{
                          background: "rgba(0, 229, 255, 0.12)",
                          border: "1px solid rgba(0, 229, 255, 0.3)",
                          color: "#00e5ff",
                          borderRadius: 4,
                          padding: "3px 7px",
                          fontSize: 10,
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 3,
                        }}
                      >
                        Audit <ExternalLink size={10} />
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={8} style={{ padding: 24, textAlign: "center", color: "#64748b" }}>
                    {tdoaData?.status_reason || "No TDOA measurements available for this event."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* PAIRWISE MEASUREMENT AUDIT MODAL */}
      {selectedPair && (
        <DFTimingDetailModal
          pair={selectedPair}
          onClose={() => setSelectedPair(null)}
        />
      )}

      {/* RECEIVER CLOCK SYNCHRONIZATION AUDIT MODAL (STEP 13) */}
      {selectedSyncReceiver && (
        <DFClockSyncDetailModal
          syncInfo={selectedSyncReceiver}
          isOpen={selectedSyncReceiver !== null}
          onClose={() => setSelectedSyncReceiver(null)}
        />
      )}

      {/* CANONICAL RF EVENT DETAIL MODAL (STEP 14) */}
      {inspectEventId && (
        <DFEventDetailModal
          eventId={inspectEventId}
          isOpen={Boolean(inspectEventId)}
          onClose={() => setInspectEventId(null)}
        />
      )}
    </div>
  );
};
