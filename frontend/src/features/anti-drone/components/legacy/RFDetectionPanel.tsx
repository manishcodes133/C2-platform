import { getWsBaseUrl } from "../../../../api/endpoints";
/**
 * RF Detection Panel
 * Demo: derives RF records from DroneTarget simulation
 * Live: connects to /anti-drone/ws/rf for real SDR/RF sensor data
 */
import React, { useEffect, useRef, useState } from "react";
import type { DroneTarget, DataMode } from "../../useAntiDroneData";
import { rfFromDroneTarget, rfFromLiveMessage, type RFRecord } from "../../rfModel";

const C = { bg: "var(--ad-panel)", border: "var(--ad-border)", cyan: "var(--ad-accent)", muted: "var(--ad-text-muted)" };
const FREQ_COLOR: Record<string, string> = { "2.4GHz": "#fbbf24", "5.8GHz": "#f97316", "900MHz": "#a78bfa", "433MHz": "#34d399", "OTHER": "#8ba3c0" };
const TYPE_COLOR: Record<string, string> = { DRONE: "#ef4444", WIFI: "#4ade80", BLUETOOTH: "#60a5fa", UNKNOWN: "#8ba3c0" };

const WS_URL = (() => {
  const base = (typeof window !== "undefined" && window.location.hostname !== "localhost")
    ? getWsBaseUrl()
    : getWsBaseUrl();
  return `${base}/anti-drone/ws/rf`;
})();

interface Props {
  targets: DroneTarget[];
  mode: DataMode;
  jammerActive: boolean;
  jammerFreq: string;
  onJamFreq: (freq: string) => void;
}

export default function RFDetectionPanel({ targets, mode, jammerActive, jammerFreq, onJamFreq }: Props) {
  const [liveSignals, setLiveSignals] = useState<RFRecord[]>([]);
  const [wsStatus, setWsStatus]       = useState<"connecting" | "live" | "offline">("offline");
  const wsRef    = useRef<WebSocket | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (mode !== "LIVE") {
      wsRef.current?.close();
      setWsStatus("offline");
      setLiveSignals([]);
      return;
    }

    const connect = () => {
      setWsStatus("connecting");
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen  = () => setWsStatus("live");
      ws.onerror = () => setWsStatus("offline");
      ws.onclose = () => {
        setWsStatus("offline");
        retryRef.current = setTimeout(connect, 3000);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data as string);
          // New format: { type: "rf_update", signals: [...] }
          if (msg.type === "rf_update" && Array.isArray(msg.signals)) {
            const recs: RFRecord[] = msg.signals
              .map((s: Record<string, unknown>) => rfFromLiveMessage(s))
              .filter(Boolean) as RFRecord[];
            setLiveSignals(recs);
            return;
          }
          // Legacy single-signal format
          const payload = (msg.data ?? msg) as Record<string, unknown>;
          const rec = rfFromLiveMessage(payload);
          if (!rec) return;
          setLiveSignals((prev) => {
            const idx = prev.findIndex((r) => r.id === rec.id);
            if (idx !== -1) { const n = [...prev]; n[idx] = rec; return n; }
            return [rec, ...prev].slice(0, 50);
          });
        } catch { /* ignore */ }
      };
    };

    connect();
    return () => {
      wsRef.current?.close();
      if (retryRef.current) clearTimeout(retryRef.current);
    };
  }, [mode]);

  // Build records from demo targets or live signals
  const baseRecords: RFRecord[] = mode === "LIVE" ? liveSignals : targets.map(rfFromDroneTarget);

  // Apply jammer suppression
  const records = baseRecords.map((r) => {
    if (!jammerActive || (r.frequency !== jammerFreq && jammerFreq !== "ALL BANDS")) return r;
    return { ...r, powerDbm: r.powerDbm - 20, confidence: Math.max(0.05, r.confidence - 0.3), jammed: true };
  }) as (RFRecord & { jammed?: boolean })[];

  const freqCounts: Record<string, number> = {};
  records.forEach((r) => { freqCounts[r.frequency] = (freqCounts[r.frequency] ?? 0) + 1; });

  const TH: React.CSSProperties = {
    padding: "5px 10px", fontSize: 9, fontWeight: 700, color: "var(--ad-text-muted)",
    textAlign: "left", letterSpacing: "0.5px", borderBottom: "1px solid var(--ad-border)",
    whiteSpace: "nowrap", background: "var(--ad-panel-alt)", position: "sticky", top: 0, zIndex: 2,
  };
  const TD: React.CSSProperties = {
    padding: "5px 10px", fontSize: 11, color: "var(--ad-text)",
    borderBottom: "1px solid rgba(128,128,128,0.15)", whiteSpace: "nowrap",
  };

  return (
    <div style={{ background: C.bg, border: "1px solid " + C.border, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column" }}>

      {/* Header */}
      <div style={{ padding: "8px 14px", borderBottom: "1px solid " + C.border, background: "var(--ad-panel-alt)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0, flexWrap: "wrap" }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: C.cyan, boxShadow: "0 0 6px " + C.cyan }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "var(--ad-text)", letterSpacing: "1px" }}>RF DETECTION</span>
        <span style={{ fontSize: 9, color: C.muted }}>{records.length} SIGNALS</span>
        {mode === "LIVE" && (
          <span style={{ fontSize: 9, fontWeight: 700, color: wsStatus === "live" ? "#4ade80" : wsStatus === "connecting" ? "#fbbf24" : "#ef4444" }}>
            WS: {wsStatus.toUpperCase()}
          </span>
        )}
        {jammerActive && (
          <span style={{ fontSize: 9, fontWeight: 700, color: "#ef4444", background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.4)", padding: "1px 7px", borderRadius: 4, animation: "adBlink 0.6s ease-in-out infinite" }}>
            JAMMING {jammerFreq}
          </span>
        )}
        <span style={{ marginLeft: "auto", fontSize: 9, color: C.cyan, fontWeight: 700 }}>{mode}</span>
      </div>

      {/* Frequency band buttons */}
      <div style={{ padding: "6px 14px", borderBottom: "1px solid " + C.border, display: "flex", gap: 7, flexWrap: "wrap", flexShrink: 0 }}>
        {Object.entries(freqCounts).map(([freq, count]) => {
          const fc = FREQ_COLOR[freq] ?? C.muted;
          const isJammed = jammerActive && (freq === jammerFreq || jammerFreq === "ALL BANDS");
          return (
            <button key={freq} onClick={() => onJamFreq(freq)} title={`Click to jam ${freq}`}
              style={{ padding: "3px 10px", borderRadius: 5, border: "1px solid " + (isJammed ? "#ef444460" : fc + "40"), background: isJammed ? "rgba(239,68,68,0.15)" : fc + "12", display: "flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
              <div style={{ width: 5, height: 5, borderRadius: "50%", background: isJammed ? "#ef4444" : fc, boxShadow: "0 0 4px " + (isJammed ? "#ef4444" : fc) }} />
              <span style={{ fontSize: 10, fontWeight: 700, color: isJammed ? "#ef4444" : fc }}>{freq}</span>
              <span style={{ fontSize: 9, color: C.muted }}>×{count}</span>
              {isJammed && <span style={{ fontSize: 8, color: "#ef4444" }}>JAM</span>}
            </button>
          );
        })}
        {!records.length && <span style={{ fontSize: 11, color: C.muted }}>No RF signals detected</span>}
      </div>

      {/* Signal table */}
      <div style={{ overflowY: "auto", maxHeight: 220 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 580 }}>
          <thead>
            <tr>{["ID", "FREQUENCY", "POWER", "SNR", "DOA", "CLASS", "CONF", "SOURCES"].map((h) => <th key={h} style={TH}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {records.length === 0 && (
              <tr><td colSpan={8} style={{ ...TD, textAlign: "center", color: C.muted, padding: 16 }}>
                {mode === "LIVE" ? "Waiting for live RF data..." : "No demo targets active"}
              </td></tr>
            )}
            {records.map((r, i) => {
              const fc = FREQ_COLOR[r.frequency] ?? C.muted;
              const tc = TYPE_COLOR[r.classification.signalType] ?? C.muted;
              const pwr = r.powerDbm;
              const pwrColor = pwr > -70 ? "#4ade80" : pwr > -85 ? "#fbbf24" : "#f87171";
              const isJammed = (r as RFRecord & { jammed?: boolean }).jammed === true;
              const snr = (r as RFRecord & { snrDb?: number }).snrDb;
              return (
                <tr key={r.id + i} style={{ background: isJammed ? "rgba(239,68,68,0.06)" : i % 2 === 0 ? "var(--ad-panel-alt)" : "transparent" }}>
                  <td style={{ ...TD, fontWeight: 700, color: isJammed ? "#ef4444" : "var(--ad-text)", fontFamily: "monospace" }}>
                    {r.id}{isJammed && <span style={{ fontSize: 8, color: "#ef4444", marginLeft: 4 }}>JAMMED</span>}
                  </td>
                  <td style={{ ...TD, fontWeight: 700, color: isJammed ? "#ef4444" : fc }}>{r.frequency}</td>
                  <td style={{ ...TD, fontWeight: 600, color: isJammed ? "#ef4444" : pwrColor }}>{pwr.toFixed(0)} dBm</td>
                  <td style={{ ...TD, color: C.muted }}>{snr != null ? snr.toFixed(0) + " dB" : "—"}</td>
                  <td style={{ ...TD, color: r.doaDelta > 5 ? "#ef4444" : "var(--ad-text)" }}>
                    {r.doa.toFixed(0)}°
                    {r.doaDelta > 0 && <span style={{ fontSize: 8, color: C.muted, marginLeft: 2 }}>(+{r.doaDelta.toFixed(1)})</span>}
                  </td>
                  <td style={{ ...TD }}>
                    <span style={{ fontSize: 9, fontWeight: 700, color: tc, background: tc + "18", border: "1px solid " + tc + "30", padding: "1px 5px", borderRadius: 3 }}>
                      {r.classification.signalType}
                    </span>
                  </td>
                  <td style={{ ...TD, fontWeight: 700, color: isJammed ? "#ef4444" : tc }}>{(r.confidence * 100).toFixed(0)}%</td>
                  <td style={{ ...TD, fontSize: 9, color: C.muted }}>{r.sources?.join("+") ?? r.source}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Footer stats */}
      <div style={{ padding: "5px 14px", borderTop: "1px solid " + C.border, display: "flex", gap: 12, flexShrink: 0, flexWrap: "wrap" }}>
        {[
          { label: "DRONE",   count: records.filter((r) => r.classification.signalType === "DRONE").length,   color: "#ef4444" },
          { label: "WIFI",    count: records.filter((r) => r.classification.signalType === "WIFI").length,    color: "#4ade80" },
          { label: "BT",      count: records.filter((r) => r.classification.signalType === "BLUETOOTH").length, color: "#60a5fa" },
          { label: "JAMMED",  count: records.filter((r) => (r as RFRecord & { jammed?: boolean }).jammed).length, color: "#ef4444" },
          { label: "THREATS", count: records.filter((r) => r.classification.isThreat && !(r as RFRecord & { jammed?: boolean }).jammed).length, color: "#fbbf24" },
        ].map(({ label, count, color }) => (
          <div key={label} style={{ textAlign: "center" }}>
            <div style={{ fontSize: 13, fontWeight: 700, color, lineHeight: 1 }}>{count}</div>
            <div style={{ fontSize: 8, color: C.muted, marginTop: 1 }}>{label}</div>
          </div>
        ))}
        <div style={{ marginLeft: "auto", fontSize: 9, color: C.muted, alignSelf: "center" }}>Click band to jam</div>
      </div>
    </div>
  );
}
