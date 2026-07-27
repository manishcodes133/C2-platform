/**
 * SimulatorPanel — External Radar Simulator Status Panel
 * Military-grade C4I interface for monitoring the external simulator (TCP :9100).
 *
 * Features:
 *   - Connection status (CONNECTED / DISCONNECTED)
 *   - Packet rate (pkt/sec)
 *   - Active targets count
 *   - Last update time
 *   - Live feed indicator (blinking dot)
 *   - Real-time status via WebSocket /ws/simulator
 *
 * Note: This panel monitors the EXTERNAL simulator client, not the internal one.
 * The external simulator runs as a TCP server on port 9100.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";

const WS_BASE = (typeof window !== "undefined" && window.location.hostname !== "localhost")
  ? `ws://${window.location.host}`
  : "ws://localhost:8000";

const API_BASE = (typeof window !== "undefined" && window.location.hostname !== "localhost")
  ? ""
  : "http://localhost:8000";

interface SimClientStatus {
  connected:         boolean;
  enabled:           boolean;
  running:           boolean;
  host:              string;
  port:              number;
  packets_received:  number;
  packets_queued:    number;
  packets_dropped:   number;
  parse_errors:      number;
  reconnect_count:   number;
  connected_at:      string | null;
  last_packet_at:    string | null;
  last_error:        string | null;
}

export default function SimulatorPanel() {
  const [status, setStatus]     = useState<SimClientStatus | null>(null);
  const [loading, setLoading]   = useState(false);

  // Packets/sec rate
  const prevPacketsRef = useRef(0);
  const [pktRate, setPktRate] = useState(0);

  // Poll status every 1s
  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const res = await fetch(`${API_BASE}/system/sim-client`);
        const data = await res.json() as SimClientStatus;
        setStatus(data);
        
        // Compute pkt/s
        const delta = data.packets_received - prevPacketsRef.current;
        prevPacketsRef.current = data.packets_received;
        setPktRate(delta);
      } catch (err) {
        console.error("Failed to fetch sim client status:", err);
      }
    };

    fetchStatus();
    const id = setInterval(fetchStatus, 1000);
    return () => clearInterval(id);
  }, []);

  // ── Theme ─────────────────────────────────────────────────────────────────
  const connected = status?.connected ?? false;
  const bg      = "var(--ad-panel)";
  const border  = "var(--ad-border)";
  const muted   = "var(--ad-text-muted)";
  const text    = "var(--ad-text)";
  const accent  = "var(--ad-accent)";
  const panelAlt = "var(--ad-panel-alt)";

  const statusColor = connected ? "#4ade80" : "#ef4444";

  return (
    <div style={{ background: bg, border: `1px solid ${border}`, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>

      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div style={{ padding: "8px 14px", borderBottom: `1px solid ${border}`, background: panelAlt, display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        {/* Live indicator */}
        <div style={{
          width: 8, height: 8, borderRadius: "50%",
          background: statusColor,
          boxShadow: `0 0 6px ${statusColor}`,
          animation: connected ? "adBlink 1.2s ease-in-out infinite" : "none",
        }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: text, letterSpacing: "1px" }}>EXTERNAL SIMULATOR</span>
        <span style={{ fontSize: 9, fontWeight: 700, color: statusColor, marginLeft: 4 }}>
          {connected ? "CONNECTED" : "DISCONNECTED"}
        </span>
        <span style={{ marginLeft: "auto", fontSize: 8, color: muted, fontWeight: 700 }}>
          TCP :{status?.port ?? 9100}
        </span>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "10px 14px", display: "flex", flexDirection: "column", gap: 10 }}>

        {/* ── Status display ──────────────────────────────────────────── */}
        <div style={{ background: panelAlt, border: `1px solid ${border}`, borderRadius: 6, padding: "8px 10px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 12px" }}>
          {[
            { label: "CONNECTION",  value: connected ? "LIVE" : "OFFLINE",   color: statusColor },
            { label: "PKT/SEC",     value: pktRate,                          color: "#4ade80" },
            { label: "TOTAL RX",    value: status?.packets_received ?? 0,   color: accent },
            { label: "QUEUED",      value: status?.packets_queued ?? 0,     color: "#fbbf24" },
            { label: "DROPPED",     value: status?.packets_dropped ?? 0,    color: "#ef4444" },
            { label: "PARSE ERR",   value: status?.parse_errors ?? 0,       color: "#f97316" },
          ].map(({ label, value, color }) => (
            <div key={label}>
              <div style={{ fontSize: 8, color: muted, letterSpacing: "0.5px" }}>{label}</div>
              <div style={{ fontSize: 12, fontWeight: 700, color, fontFamily: "monospace" }}>{value}</div>
            </div>
          ))}
        </div>

        {/* ── Connection info ──────────────────────────────────────────── */}
        <div style={{ background: panelAlt, border: `1px solid ${border}`, borderRadius: 6, padding: "8px 10px" }}>
          <div style={{ fontSize: 8, color: muted, fontWeight: 700, letterSpacing: "0.8px", marginBottom: 6 }}>CONNECTION INFO</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 9, fontFamily: "monospace", color: text }}>
            <div><span style={{ color: muted }}>HOST:</span> {status?.host ?? "—"}</div>
            <div><span style={{ color: muted }}>PORT:</span> {status?.port ?? "—"}</div>
            <div><span style={{ color: muted }}>ENABLED:</span> {status?.enabled ? "YES" : "NO"}</div>
            <div><span style={{ color: muted }}>RECONNECTS:</span> {status?.reconnect_count ?? 0}</div>
          </div>
        </div>

        {/* ── Timestamps ───────────────────────────────────────────────── */}
        {status?.connected_at && (
          <div style={{ background: panelAlt, border: `1px solid ${border}`, borderRadius: 6, padding: "8px 10px" }}>
            <div style={{ fontSize: 8, color: muted, fontWeight: 700, letterSpacing: "0.8px", marginBottom: 6 }}>TIMESTAMPS</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 9, fontFamily: "monospace", color: text }}>
              <div>
                <span style={{ color: muted }}>CONNECTED:</span>{" "}
                {new Date(status.connected_at).toLocaleTimeString()}
              </div>
              {status.last_packet_at && (
                <div>
                  <span style={{ color: muted }}>LAST PKT:</span>{" "}
                  {new Date(status.last_packet_at).toLocaleTimeString()}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Error display ────────────────────────────────────────────── */}
        {status?.last_error && (
          <div style={{ background: "#ef444415", border: "1px solid #ef444440", borderRadius: 6, padding: "8px 10px" }}>
            <div style={{ fontSize: 8, color: "#ef4444", fontWeight: 700, letterSpacing: "0.8px", marginBottom: 4 }}>⚠ ERROR</div>
            <div style={{ fontSize: 9, color: "#ef4444", fontFamily: "monospace", wordBreak: "break-word" }}>
              {status.last_error}
            </div>
          </div>
        )}

        {/* ── Instructions ──────────────────────────────────────────────── */}
        <div style={{ background: panelAlt, border: `1px solid ${border}`, borderRadius: 6, padding: "8px 10px" }}>
          <div style={{ fontSize: 8, color: muted, fontWeight: 700, letterSpacing: "0.8px", marginBottom: 6 }}>INSTRUCTIONS</div>
          <div style={{ fontSize: 9, color: muted, lineHeight: 1.5 }}>
            1. Start external simulator on port {status?.port ?? 9100}<br />
            2. Click SIMULATOR mode button<br />
            3. Monitor connection status here<br />
            4. Data flows into radar pipeline
          </div>
        </div>

      </div>
    </div>
  );
}
