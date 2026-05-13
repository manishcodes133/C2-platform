import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { HistoryRecord } from "../useAntiDroneData";

const C = { bg: "var(--ad-panel)", border: "var(--ad-border)", muted: "var(--ad-text-muted)" };
const TYPE_COLOR: Record<string, string> = { DRONE: "#ef4444", WIFI: "#4ade80", BLUETOOTH: "#60a5fa", UNKNOWN: "#8ba3c0" };
const STATUS_COLOR: Record<string, string> = { DETECTED: "#00e5ff", TRACKED: "#4ade80", LOCKED: "#ef4444", JAMMED: "#fbbf24", LOST: "#8ba3c0", NEUTRALIZED: "#a78bfa" };
const SOURCE_COLOR: Record<string, string> = { rf: "#fbbf24", radar: "#00e5ff", cctv: "#4ade80", fusion: "#f472b6", jammer: "#ef4444" };
const TIME_MS: Record<string, number | null> = { ALL: null, "1H": 3600000, "1D": 86400000, "1W": 604800000, "1M": 2592000000, "1Y": 31536000000 };

interface Props { history: HistoryRecord[] }

function TimelineChart({ data }: { data: HistoryRecord[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef   = useRef<HTMLDivElement>(null);

  const draw = useCallback(() => {
    const canvas = canvasRef.current; const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const W = wrap.clientWidth; const H = wrap.clientHeight;
    if (W < 10 || H < 10) return;
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d"); if (!ctx) return;
    const PAD = { top: 8, right: 12, bottom: 22, left: 36 };
    const pW = W - PAD.left - PAD.right; const pH = H - PAD.top - PAD.bottom;

    // Theme-aware palette
    const light = canvas.closest(".ad-light") !== null;
    const P = {
      bg:       light ? "#f5f9fc"              : "#020810",
      grid:     light ? "rgba(0,40,80,0.12)"   : "rgba(0,229,255,0.06)",
      axisText: light ? "#3a5a78"              : "#7a9ab8",
      noData:   light ? "rgba(0,80,160,0.4)"   : "rgba(0,229,255,0.2)",
      shadow:   light ? 0                      : 4,
      gradAlpha:light ? "28"                   : "40",
    };

    ctx.fillStyle = P.bg; ctx.fillRect(0, 0, W, H);
    if (!data.length) {
      ctx.fillStyle = P.noData; ctx.font = "11px monospace"; ctx.textAlign = "center";
      ctx.fillText("No data for selected filters", W / 2, H / 2); return;
    }
    const sorted = [...data].sort((a, b) => {
      const ta = a.timestamp ? new Date(a.timestamp).getTime() : 0;
      const tb = b.timestamp ? new Date(b.timestamp).getTime() : 0;
      return ta - tb;
    });
    const times = sorted.map((r) => r.timestamp ? new Date(r.timestamp).getTime() : 0);
    const tMin = Math.min(...times); const tMax = Math.max(...times);
    const tSpan = Math.max(tMax - tMin, 1);
    const tx = (t: number) => PAD.left + ((t - tMin) / tSpan) * pW;
    const cy = (conf: number) => PAD.top + (1 - conf) * pH;
    ctx.strokeStyle = P.grid; ctx.lineWidth = 1;
    for (let v = 0; v <= 1; v += 0.25) {
      const y = PAD.top + (1 - v) * pH;
      ctx.beginPath(); ctx.moveTo(PAD.left, y); ctx.lineTo(PAD.left + pW, y); ctx.stroke();
      ctx.fillStyle = P.axisText; ctx.font = "8px monospace"; ctx.textAlign = "right";
      ctx.fillText((v * 100).toFixed(0) + "%", PAD.left - 4, y + 3);
    }
    ctx.fillStyle = P.axisText; ctx.font = "8px monospace"; ctx.textAlign = "center";
    [0, 0.5, 1].forEach((f) => {
      ctx.fillText(new Date(tMin + f * tSpan).toLocaleTimeString(), PAD.left + f * pW, PAD.top + pH + 14);
    });
    ctx.fillText("TIME", PAD.left + pW / 2, H - 2);
    ctx.save(); ctx.translate(10, PAD.top + pH / 2); ctx.rotate(-Math.PI / 2);
    ctx.fillText("CONF", 0, 0); ctx.restore();
    const types = [...new Set(sorted.map((r) => r.signalType))];
    types.forEach((type) => {
      const pts = sorted.filter((r) => r.signalType === type); if (!pts.length) return;
      const color = TYPE_COLOR[type] ?? "#8ba3c0";
      const grad = ctx.createLinearGradient(0, PAD.top, 0, PAD.top + pH);
      grad.addColorStop(0, color + P.gradAlpha); grad.addColorStop(1, color + "00");
      ctx.beginPath();
      pts.forEach((r, i) => {
        const t = r.timestamp ? new Date(r.timestamp).getTime() : tMin;
        i === 0 ? ctx.moveTo(tx(t), cy(r.confidence)) : ctx.lineTo(tx(t), cy(r.confidence));
      });
      const lastT = pts[pts.length-1].timestamp ? new Date(pts[pts.length-1].timestamp).getTime() : tMin;
      const firstT = pts[0].timestamp ? new Date(pts[0].timestamp).getTime() : tMin;
      ctx.lineTo(tx(lastT), PAD.top + pH); ctx.lineTo(tx(firstT), PAD.top + pH);
      ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
      ctx.shadowColor = color; ctx.shadowBlur = P.shadow;
      ctx.strokeStyle = color; ctx.lineWidth = light ? 2 : 1.5;
      ctx.beginPath();
      pts.forEach((r, i) => {
        const t = r.timestamp ? new Date(r.timestamp).getTime() : tMin;
        i === 0 ? ctx.moveTo(tx(t), cy(r.confidence)) : ctx.lineTo(tx(t), cy(r.confidence));
      });
      ctx.stroke(); ctx.shadowBlur = 0;
      pts.forEach((r) => {
        if (r.status === "LOCKED" || r.status === "JAMMED") {
          const t = r.timestamp ? new Date(r.timestamp).getTime() : tMin;
          ctx.beginPath(); ctx.arc(tx(t), cy(r.confidence), 3, 0, 2 * Math.PI);
          ctx.fillStyle = STATUS_COLOR[r.status] ?? color;
          ctx.shadowColor = STATUS_COLOR[r.status] ?? color; ctx.shadowBlur = P.shadow + 2;
          ctx.fill(); ctx.shadowBlur = 0;
        }
      });
    });
    let lx = PAD.left;
    types.forEach((type) => {
      const color = TYPE_COLOR[type] ?? "#8ba3c0";
      ctx.fillStyle = color; ctx.fillRect(lx, PAD.top + 2, 10, 3);
      ctx.fillStyle = P.axisText; ctx.font = "8px monospace"; ctx.textAlign = "left";
      ctx.fillText(type, lx + 13, PAD.top + 7); lx += type.length * 5 + 22;
    });
  }, [data]);

  useEffect(() => { draw(); }, [draw]);
  useEffect(() => {
    const wrap = wrapRef.current; if (!wrap) return;
    const ro = new ResizeObserver(() => draw()); ro.observe(wrap);
    return () => ro.disconnect();
  }, [draw]);

  return (
    <div ref={wrapRef} style={{ width: "100%", height: "100%", position: "relative" }}>
      <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block" }} />
    </div>
  );
}

export default function DetectionHistory({ history }: Props) {
  const [typeFilter,   setTypeFilter]   = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [timeRange,    setTimeRange]    = useState("ALL");
  const [search,       setSearch]       = useState("");
  const [showGraph,    setShowGraph]    = useState(true);

  const filtered = useMemo(() => {
    const ms = TIME_MS[timeRange];
    const cutoff = ms ? new Date(Date.now() - ms) : null;
    const result = history.filter((r) => {
      if (typeFilter !== "ALL" && r.signalType !== typeFilter) return false;
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      if (search && !r.id.toLowerCase().includes(search.toLowerCase())) return false;
      if (cutoff && r.timestamp) { try { if (new Date(r.timestamp) < cutoff) return false; } catch {} }
      return true;
    });
    console.log("[DETECTION HISTORY] Filters:", { timeRange, typeFilter, statusFilter, search }, "| Matched:", result.length, "/", history.length);
    return result;
  }, [history, typeFilter, statusFilter, timeRange, search]);

  const analytics = useMemo(() => {
    const total = filtered.length;
    const drones = filtered.filter((r) => r.signalType === "DRONE").length;
    const lost   = filtered.filter((r) => r.status === "LOST").length;
    const jammed = filtered.filter((r) => r.status === "JAMMED" || r.status === "NEUTRALIZED").length;
    const locked = filtered.filter((r) => r.status === "LOCKED").length;
    const avgConf = total ? filtered.reduce((s, r) => s + r.confidence, 0) / total : 0;
    const freqMap: Record<string, number> = {};
    filtered.forEach((r) => { freqMap[r.frequency] = (freqMap[r.frequency] ?? 0) + 1; });
    const topFreq = Object.entries(freqMap).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "---";
    return { total, drones, lost, jammed, locked, avgConf, topFreq };
  }, [filtered]);

  const exportCSV = () => {
    const header = "ID,Timestamp,Frequency,Type,Confidence,DOA,Lat,Lon,Altitude,Speed,Source,Status";
    const rows = filtered.map((r) => [r.id, r.timestamp ?? r.time, r.frequency, r.signalType, (r.confidence * 100).toFixed(0) + "%", r.doa.toFixed(0), r.lat.toFixed(5), r.lon.toFixed(5), (r.altitude ?? 0).toFixed(0), (r.speed ?? 0).toFixed(0), r.source ?? "rf", r.status].join(","));
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    a.href = url; a.download = "detection_history_" + Date.now() + ".csv"; a.click(); URL.revokeObjectURL(url);
  };

  const TH: React.CSSProperties = { padding: "5px 10px", fontSize: 9, fontWeight: 700, color: "var(--ad-text-muted)", textAlign: "left", letterSpacing: "0.5px", borderBottom: "1px solid var(--ad-border)", background: "var(--ad-panel-alt)", whiteSpace: "nowrap", position: "sticky", top: 0, zIndex: 2 };
  const TD: React.CSSProperties = { padding: "5px 10px", fontSize: 11, color: "var(--ad-text)", borderBottom: "1px solid rgba(128,128,128,0.15)", whiteSpace: "nowrap" };

  return (
    <div style={{ background: C.bg, border: "1px solid " + C.border, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column" }}>
      <div style={{ padding: "8px 14px", borderBottom: "1px solid " + C.border, background: "var(--ad-panel-alt)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0, flexWrap: "wrap" }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: "#fbbf24", boxShadow: "0 0 6px #fbbf24" }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "var(--ad-text)", letterSpacing: "1px", fontFamily: "Inter, system-ui" }}>DETECTION HISTORY</span>
        <span style={{ fontSize: 9, color: C.muted }}>{filtered.length}/{history.length}</span>
        <div style={{ display: "flex", gap: 3 }}>
          {Object.keys(TIME_MS).map((t) => (
            <button key={t} onClick={() => setTimeRange(t)} style={{ padding: "2px 7px", borderRadius: 4, fontSize: 9, fontWeight: 700, cursor: "pointer", border: "1px solid " + (timeRange === t ? "#00e5ff80" : C.border), background: timeRange === t ? "rgba(0,229,255,0.15)" : "transparent", color: timeRange === t ? "#00e5ff" : C.muted }}>{t}</button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 3 }}>
          {["ALL", "DRONE", "WIFI", "BLUETOOTH"].map((f) => {
            const fc = TYPE_COLOR[f] ?? "#00e5ff"; const isA = typeFilter === f;
            return <button key={f} onClick={() => setTypeFilter(f)} style={{ padding: "2px 7px", borderRadius: 4, fontSize: 9, fontWeight: 700, cursor: "pointer", border: "1px solid " + (isA ? fc : C.border), background: isA ? fc + "20" : "transparent", color: isA ? fc : C.muted }}>{f}</button>;
          })}
        </div>
        <div style={{ display: "flex", gap: 3 }}>
          {["ALL", "DETECTED", "LOCKED", "JAMMED", "LOST"].map((s) => {
            const sc = STATUS_COLOR[s] ?? C.muted; const isA = statusFilter === s;
            return <button key={s} onClick={() => setStatusFilter(s)} style={{ padding: "2px 7px", borderRadius: 4, fontSize: 8, fontWeight: 700, cursor: "pointer", border: "1px solid " + (isA ? sc : C.border), background: isA ? sc + "20" : "transparent", color: isA ? sc : C.muted }}>{s}</button>;
          })}
        </div>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search ID..." style={{ padding: "3px 8px", borderRadius: 5, border: "1px solid " + C.border, background: "var(--ad-panel-alt)", color: "var(--ad-text)", fontSize: 10, width: 90, outline: "none" }} />
        <button onClick={() => setShowGraph((v) => !v)} style={{ padding: "2px 8px", borderRadius: 4, fontSize: 9, fontWeight: 700, cursor: "pointer", border: "1px solid " + (showGraph ? "#00e5ff60" : C.border), background: showGraph ? "rgba(0,229,255,0.1)" : "transparent", color: showGraph ? "#00e5ff" : C.muted }}>{showGraph ? "HIDE GRAPH" : "SHOW GRAPH"}</button>
        <button onClick={exportCSV} style={{ padding: "3px 10px", borderRadius: 5, border: "1px solid rgba(0,229,255,0.3)", background: "rgba(0,229,255,0.08)", color: "#00e5ff", fontSize: 9, fontWeight: 700, cursor: "pointer" }}>CSV</button>
      </div>
      <div style={{ padding: "6px 14px", borderBottom: "1px solid " + C.border, display: "flex", gap: 16, flexShrink: 0, flexWrap: "wrap" }}>
        {[{ label: "TOTAL", value: analytics.total, color: "#00e5ff" }, { label: "DRONES", value: analytics.drones, color: "#ef4444" }, { label: "LOCKED", value: analytics.locked, color: "#ef4444" }, { label: "JAMMED", value: analytics.jammed, color: "#fbbf24" }, { label: "LOST", value: analytics.lost, color: "#8ba3c0" }, { label: "AVG CONF", value: (analytics.avgConf * 100).toFixed(0) + "%", color: "#4ade80" }, { label: "TOP FREQ", value: analytics.topFreq, color: "#fbbf24" }].map(({ label, value, color }) => (
          <div key={label} style={{ textAlign: "center" }}>
            <div style={{ fontSize: 13, fontWeight: 700, color, lineHeight: 1 }}>{value}</div>
            <div style={{ fontSize: 8, color: C.muted, marginTop: 1 }}>{label}</div>
          </div>
        ))}
      </div>
      {showGraph && (
        <div style={{ height: 120, borderBottom: "1px solid " + C.border, flexShrink: 0 }}>
          <TimelineChart data={filtered} />
        </div>
      )}
      <div style={{ overflowY: "auto", maxHeight: 220 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 820 }}>
          <thead><tr>{["ID","TIME","FREQ","TYPE","CONF","DOA","LAT","LON","ALT","SPD","SRC","STATUS"].map((h) => <th key={h} style={TH}>{h}</th>)}</tr></thead>
          <tbody>
            {filtered.length === 0 && <tr><td colSpan={12} style={{ ...TD, textAlign: "center", color: C.muted, padding: 16 }}>No records for selected filters</td></tr>}
            {filtered.map((r, i) => {
              const tc = TYPE_COLOR[r.signalType] ?? "#d0e8f8";
              const sc = STATUS_COLOR[r.status] ?? "#d0e8f8";
              const src = r.source ?? "rf"; const srcColor = SOURCE_COLOR[src] ?? C.muted;
              return (
                <tr key={r.id + "-" + i} style={{ background: i % 2 === 0 ? "var(--ad-panel-alt)" : "transparent" }}>
                  <td style={{ ...TD, fontWeight: 700, color: tc, fontFamily: "monospace" }}>{r.id}</td>
                  <td style={{ ...TD, color: C.muted, fontFamily: "monospace", fontSize: 9 }}>{r.time}</td>
                  <td style={{ ...TD, fontWeight: 700, color: tc }}>{r.frequency}</td>
                  <td style={{ ...TD }}><span style={{ fontSize: 9, fontWeight: 700, color: tc, background: tc + "18", border: "1px solid " + tc + "30", padding: "1px 5px", borderRadius: 3 }}>{r.signalType}</span></td>
                  <td style={{ ...TD, fontWeight: 700, color: r.confidence > 0.85 ? "#ef4444" : r.confidence > 0.65 ? "#fbbf24" : "#4ade80" }}>{(r.confidence * 100).toFixed(0)}%</td>
                  <td style={{ ...TD }}>{r.doa.toFixed(0)}</td>
                  <td style={{ ...TD, color: C.muted, fontSize: 10 }}>{r.lat.toFixed(4)}</td>
                  <td style={{ ...TD, color: C.muted, fontSize: 10 }}>{r.lon.toFixed(4)}</td>
                  <td style={{ ...TD, color: C.muted }}>{(r.altitude ?? 0).toFixed(0)}m</td>
                  <td style={{ ...TD, color: C.muted }}>{(r.speed ?? 0).toFixed(0)}</td>
                  <td style={{ ...TD }}><span style={{ fontSize: 8, fontWeight: 700, color: srcColor, background: srcColor + "15", border: "1px solid " + srcColor + "25", padding: "0 4px", borderRadius: 3 }}>{src.toUpperCase()}</span></td>
                  <td style={{ ...TD }}><span style={{ fontSize: 9, fontWeight: 700, color: sc }}>{r.status}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
