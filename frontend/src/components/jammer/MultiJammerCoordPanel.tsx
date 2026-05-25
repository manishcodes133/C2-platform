/**
 * MultiJammerCoordPanel.tsx
 * Distributed Jammer Coordination — Alpha/Bravo/Charlie/Delta,
 * mesh network visualization, sync status, RF load, coverage overlap.
 */
import React, { useRef, useEffect, useState } from "react";
import { useJammerTheme } from "../../context/JammerThemeContext";
import type { JammerTelemetry } from "../../hooks/jammer/useJammerWebSocket";

interface JammerNode {
  id: string;
  name: string;
  status: "ONLINE" | "OFFLINE" | "DEGRADED";
  sync: "SYNCED" | "SYNCING" | "LOST";
  rfLoad: number;
  activeBands: string[];
  latency: number; // ms
  telemetryQuality: number; // %
  sharedTargets: number;
  coverageOverlap: number; // %
  x: number; // position for mesh viz
  y: number;
}

function genNodes(tick: number): JammerNode[] {
  return [
    {
      id: "JMR-A", name: "JAMMER ALPHA", status: "ONLINE", sync: "SYNCED",
      rfLoad: 78 + 5 * Math.sin(tick * 0.3), activeBands: ["2.4G", "5.8G", "UHF"],
      latency: 12 + 3 * Math.sin(tick * 0.5), telemetryQuality: 98,
      sharedTargets: 3, coverageOverlap: 35, x: 0.5, y: 0.2,
    },
    {
      id: "JMR-B", name: "JAMMER BRAVO", status: "ONLINE", sync: "SYNCED",
      rfLoad: 65 + 8 * Math.cos(tick * 0.4), activeBands: ["2.4G", "900M"],
      latency: 18 + 4 * Math.cos(tick * 0.3), telemetryQuality: 95,
      sharedTargets: 2, coverageOverlap: 28, x: 0.2, y: 0.7,
    },
    {
      id: "JMR-C", name: "JAMMER CHARLIE", status: "DEGRADED", sync: "SYNCING",
      rfLoad: 45 + 10 * Math.sin(tick * 0.6), activeBands: ["5.8G"],
      latency: 45 + 15 * Math.sin(tick * 0.2), telemetryQuality: 72,
      sharedTargets: 1, coverageOverlap: 15, x: 0.8, y: 0.7,
    },
    {
      id: "JMR-D", name: "JAMMER DELTA", status: "OFFLINE", sync: "LOST",
      rfLoad: 0, activeBands: [],
      latency: 999, telemetryQuality: 0,
      sharedTargets: 0, coverageOverlap: 0, x: 0.5, y: 0.85,
    },
  ];
}

const STATUS_COLOR: Record<string, string> = {
  ONLINE: "#00ff88", OFFLINE: "#ff3b3b", DEGRADED: "#ff8a00",
};
const SYNC_COLOR: Record<string, string> = {
  SYNCED: "#00ff88", SYNCING: "#ff8a00", LOST: "#ff3b3b",
};

// ── Mesh Network Canvas ───────────────────────────────────────────────────────
function MeshCanvas({ nodes }: { nodes: JammerNode[] }) {
  const { t } = useJammerTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef   = useRef<HTMLDivElement>(null);
  const rafRef    = useRef<number>(0);
  const tickRef   = useRef(0);
  const sizeRef   = useRef({ w: 0, h: 0 });
  const nodesRef  = useRef(nodes);
  useEffect(() => { nodesRef.current = nodes; }, [nodes]);

  useEffect(() => {
    const wrap = wrapRef.current; if (!wrap) return;
    const ro = new ResizeObserver(() => {
      const r = wrap.getBoundingClientRect();
      sizeRef.current = { w: Math.round(r.width), h: Math.round(r.height) };
      const c = canvasRef.current;
      if (c) { c.width = sizeRef.current.w; c.height = sizeRef.current.h; }
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const loop = () => {
      rafRef.current = requestAnimationFrame(loop);
      tickRef.current += 0.02;
      const tick = tickRef.current;
      const c = canvasRef.current; if (!c) return;
      const ctx = c.getContext("2d"); if (!ctx) return;
      const { w, h } = sizeRef.current; if (!w || !h) return;
      const ns = nodesRef.current;

      ctx.fillStyle = "#030a14"; ctx.fillRect(0, 0, w, h);

      // ── Mesh links ────────────────────────────────────────────────────────
      for (let i = 0; i < ns.length; i++) {
        for (let j = i + 1; j < ns.length; j++) {
          const a = ns[i], b = ns[j];
          if (a.status === "OFFLINE" || b.status === "OFFLINE") continue;
          const ax = a.x * w, ay = a.y * h;
          const bx = b.x * w, by = b.y * h;

          // Animated data packet
          const progress = (tick * 0.5 + i * 0.3 + j * 0.2) % 1;
          const px = ax + (bx - ax) * progress;
          const py = ay + (by - ay) * progress;

          // Link line
          const linkColor = a.sync === "SYNCED" && b.sync === "SYNCED" ? t.green : t.orange;
          ctx.strokeStyle = `${linkColor}30`;
          ctx.lineWidth = 1; ctx.setLineDash([3, 5]);
          ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
          ctx.setLineDash([]);

          // Packet dot
          ctx.beginPath(); ctx.arc(px, py, 2.5, 0, Math.PI * 2);
          ctx.fillStyle = linkColor; ctx.shadowBlur = 6; ctx.shadowColor = linkColor;
          ctx.fill(); ctx.shadowBlur = 0;
        }
      }

      // ── Nodes ─────────────────────────────────────────────────────────────
      ns.forEach(node => {
        const nx = node.x * w, ny = node.y * h;
        const sc = STATUS_COLOR[node.status];
        const pulse = 0.5 + 0.5 * Math.sin(tick * 2 + node.x * 5);

        // Coverage ring
        if (node.status !== "OFFLINE") {
          const r = 28 + pulse * 4;
          ctx.beginPath(); ctx.arc(nx, ny, r, 0, Math.PI * 2);
          ctx.strokeStyle = `${sc}20`; ctx.lineWidth = 1; ctx.stroke();
        }

        // Node body
        ctx.beginPath(); ctx.arc(nx, ny, 14, 0, Math.PI * 2);
        ctx.fillStyle = `${sc}15`; ctx.strokeStyle = sc;
        ctx.lineWidth = 2; ctx.shadowBlur = 12; ctx.shadowColor = sc;
        ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;

        // Inner dot
        ctx.beginPath(); ctx.arc(nx, ny, 4, 0, Math.PI * 2);
        ctx.fillStyle = sc; ctx.fill();

        // Label
        ctx.fillStyle = sc; ctx.font = "8px monospace"; ctx.textAlign = "center";
        ctx.fillText(node.id, nx, ny + 24);
        ctx.fillStyle = "rgba(200,230,245,0.5)"; ctx.font = "7px monospace";
        ctx.fillText(`${node.latency.toFixed(0)}ms`, nx, ny + 33);
      });

      ctx.strokeStyle = "rgba(0,213,255,0.12)";
      ctx.lineWidth = 1; ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [t]);

  return (
    <div ref={wrapRef} style={{ width: "100%", height: 160, position: "relative", borderRadius: 8, overflow: "hidden", border: `1px solid ${t.border}` }}>
      <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
    </div>
  );
}

// ── RF Load Bar ───────────────────────────────────────────────────────────────
function RFLoadBar({ value, color }: { value: number; color: string }) {
  const { t } = useJammerTheme();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
      <div style={{ flex: 1, height: 4, background: `${t.accent}15`, borderRadius: 2, overflow: "hidden" }}>
        <div style={{
          height: "100%", width: `${value}%`,
          background: value > 80 ? t.red : value > 60 ? t.orange : color,
          borderRadius: 2, transition: "width 0.5s",
        }} />
      </div>
      <span style={{ fontSize: 8, color, fontFamily: "monospace", minWidth: 28 }}>{value.toFixed(0)}%</span>
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function MultiJammerCoordPanel({ telemetry }: { telemetry: JammerTelemetry | null }) {
  const { t } = useJammerTheme();
  const tickRef = useRef(0);
  const [nodes, setNodes] = useState<JammerNode[]>(() => genNodes(0));

  useEffect(() => {
    const id = setInterval(() => {
      tickRef.current += 0.1;
      setNodes(genNodes(tickRef.current));
    }, 200);
    return () => clearInterval(id);
  }, []);

  const onlineCount = nodes.filter(n => n.status === "ONLINE").length;
  const syncedCount = nodes.filter(n => n.sync === "SYNCED").length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0, height: "100%" }}>
      <style>{`@keyframes mjc-blink{0%,100%{opacity:1}50%{opacity:0.3}}`}</style>

      {/* Header */}
      <div style={{
        padding: "8px 12px", borderBottom: `1px solid ${t.border}`,
        display: "flex", alignItems: "center", gap: 8, flexShrink: 0,
        background: `${t.accent}06`,
      }}>
        <span style={{ fontSize: 10, color: t.accent, fontWeight: 800, letterSpacing: "2px" }}>⬡ MULTI-JAMMER COORDINATION</span>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 8, color: t.green, fontWeight: 700 }}>{onlineCount}/{nodes.length} ONLINE</span>
        <span style={{ fontSize: 8, color: t.accent, fontWeight: 700 }}>{syncedCount} SYNCED</span>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "8px 10px", display: "flex", flexDirection: "column", gap: 8 }}>

        {/* Mesh visualization */}
        <MeshCanvas nodes={nodes} />

        {/* Node cards */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {nodes.map(node => {
            const sc = STATUS_COLOR[node.status];
            const syc = SYNC_COLOR[node.sync];
            return (
              <div key={node.id} style={{
                padding: "8px 10px", borderRadius: 8,
                background: `${sc}06`, border: `1px solid ${sc}25`,
                display: "flex", flexDirection: "column", gap: 6,
              }}>
                {/* Row 1: Name + status badges */}
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <div style={{
                    width: 8, height: 8, borderRadius: "50%", background: sc,
                    boxShadow: `0 0 6px ${sc}`,
                    animation: node.status === "ONLINE" ? "mjc-blink 2s infinite" : "none",
                  }} />
                  <span style={{ fontSize: 10, fontWeight: 800, color: sc }}>{node.name}</span>
                  <span style={{ fontSize: 7, color: t.muted, fontFamily: "monospace" }}>{node.id}</span>
                  <div style={{ flex: 1 }} />
                  <span style={{
                    fontSize: 7, fontWeight: 700, padding: "1px 5px", borderRadius: 3,
                    color: sc, background: `${sc}18`, border: `1px solid ${sc}30`,
                  }}>{node.status}</span>
                  <span style={{
                    fontSize: 7, fontWeight: 700, padding: "1px 5px", borderRadius: 3,
                    color: syc, background: `${syc}18`, border: `1px solid ${syc}30`,
                  }}>{node.sync}</span>
                </div>

                {node.status !== "OFFLINE" && (
                  <>
                    {/* RF Load */}
                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
                        <span style={{ fontSize: 7, color: t.muted }}>RF LOAD</span>
                        <span style={{ fontSize: 7, color: t.muted }}>LATENCY: <span style={{ color: node.latency > 50 ? t.red : t.green, fontFamily: "monospace" }}>{node.latency.toFixed(0)}ms</span></span>
                      </div>
                      <RFLoadBar value={node.rfLoad} color={t.accent} />
                    </div>

                    {/* Metrics row */}
                    <div style={{ display: "flex", gap: 8 }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 7, color: t.muted, marginBottom: 2 }}>ACTIVE BANDS</div>
                        <div style={{ display: "flex", gap: 3, flexWrap: "wrap" }}>
                          {node.activeBands.map(b => (
                            <span key={b} style={{
                              fontSize: 7, padding: "1px 4px", borderRadius: 2,
                              color: t.accent, background: `${t.accent}15`,
                              border: `1px solid ${t.accent}25`,
                            }}>{b}</span>
                          ))}
                          {node.activeBands.length === 0 && <span style={{ fontSize: 7, color: t.muted }}>—</span>}
                        </div>
                      </div>
                      <div style={{ textAlign: "center" }}>
                        <div style={{ fontSize: 7, color: t.muted, marginBottom: 2 }}>SHARED TGT</div>
                        <div style={{ fontSize: 12, fontWeight: 800, color: t.orange }}>{node.sharedTargets}</div>
                      </div>
                      <div style={{ textAlign: "center" }}>
                        <div style={{ fontSize: 7, color: t.muted, marginBottom: 2 }}>OVERLAP</div>
                        <div style={{ fontSize: 12, fontWeight: 800, color: "#a78bfa" }}>{node.coverageOverlap}%</div>
                      </div>
                      <div style={{ textAlign: "center" }}>
                        <div style={{ fontSize: 7, color: t.muted, marginBottom: 2 }}>TLM QUAL</div>
                        <div style={{ fontSize: 12, fontWeight: 800, color: node.telemetryQuality > 80 ? t.green : t.orange }}>
                          {node.telemetryQuality}%
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>

        {/* Cluster control */}
        <div style={{
          padding: "8px 10px", borderRadius: 8,
          background: `${t.panel}`, border: `1px solid ${t.border}`,
        }}>
          <div style={{ fontSize: 8, color: t.accent, letterSpacing: "1px", fontWeight: 800, marginBottom: 6 }}>CLUSTER CONTROL</div>
          <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
            {[
              { label: "SYNC ALL",      color: t.green  },
              { label: "FULL POWER",    color: t.orange },
              { label: "SILENT ALL",    color: t.accent },
              { label: "RESET MESH",    color: "#a78bfa" },
              { label: "EMERGENCY ALL", color: t.red    },
            ].map(({ label, color }) => (
              <button key={label} style={{
                padding: "5px 10px", borderRadius: 5, fontSize: 8, fontWeight: 700,
                border: `1px solid ${color}50`, background: `${color}10`,
                color, cursor: "pointer",
              }}>{label}</button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
