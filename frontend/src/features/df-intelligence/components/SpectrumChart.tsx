import React, { useCallback, useEffect, useRef } from "react";
import { useDFContext } from "../context/DFContext";
import { systemColor } from "../utils/triangulation";
import { useTheme } from "../../../context/ThemeContext";

export default function SpectrumChart() {
  const { rfData, systemIds, selectedSystems } = useDFContext();
  const { theme, mode } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef   = useRef<HTMLDivElement>(null);

  const activeIds = selectedSystems.length > 0 ? selectedSystems : systemIds;
  const accentColor = theme.colors.primary;

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = canvas.width, H = canvas.height;
    const PAD = { top: 22, right: 18, bottom: 32, left: 48 };
    const pW = W - PAD.left - PAD.right;
    const pH = H - PAD.top - PAD.bottom;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = theme.colors.surface;
    ctx.fillRect(0, 0, W, H);

    const minD = -115, maxD = -50;
    const fy = (d: number, localMinF: number, localMaxF: number, offsetX: number, plotW: number) =>
      PAD.top + ((maxD - d) / (maxD - minD)) * pH;
    const fyGlobal = (d: number) => PAD.top + ((maxD - d) / (maxD - minD)) * pH;

    // Collect all points per system first (for dynamic range)
    type SysPts = { freq: number; dbm: number }[];
    const systemPts: Record<string, SysPts> = {};
    activeIds.forEach((sid) => {
      const records = rfData[sid] ?? [];
      if (!records.length) return;
      const buckets: Record<number, number> = {};
      records.forEach((r) => {
        const bucket = Math.round(r.freq * 2) / 2;
        buckets[bucket] = Math.max(buckets[bucket] ?? -115, r.power);
      });
      systemPts[sid] = Object.entries(buckets)
        .map(([f, p]) => ({ freq: parseFloat(f), dbm: p }))
        .sort((a, b) => a.freq - b.freq);
    });

    // Compute global freq range across all active systems
    const allFreqs = Object.values(systemPts).flat().map((p) => p.freq);
    const rawMin = allFreqs.length ? Math.min(...allFreqs) : 400;
    const rawMax = allFreqs.length ? Math.max(...allFreqs) : 500;
    const freqPad = Math.max((rawMax - rawMin) * 0.05, 2);
    const minF = rawMin - freqPad;
    const maxF = rawMax + freqPad;
    const fx = (f: number) => PAD.left + ((f - minF) / (maxF - minF)) * pW;

    // Grid
    ctx.strokeStyle = mode === "dark" ? "rgba(0,229,255,0.07)" : "rgba(37,99,235,0.10)"; ctx.lineWidth = 1;
    for (let db = -110; db <= -55; db += 10) {
      const y = fyGlobal(db);
      ctx.beginPath(); ctx.moveTo(PAD.left, y); ctx.lineTo(PAD.left + pW, y); ctx.stroke();
      ctx.fillStyle = theme.colors.textSecondary; ctx.font = "9px monospace"; ctx.textAlign = "right";
      ctx.fillText(`${db}`, PAD.left - 5, y + 3);
    }
    const freqSpan = maxF - minF;
    const freqStep = freqSpan > 200 ? 50 : freqSpan > 80 ? 20 : freqSpan > 30 ? 10 : 5;
    const freqStart = Math.ceil(minF / freqStep) * freqStep;
    for (let f = freqStart; f <= maxF; f += freqStep) {
      const x = fx(f);
      ctx.beginPath(); ctx.moveTo(x, PAD.top); ctx.lineTo(x, PAD.top + pH); ctx.stroke();
      ctx.fillStyle = theme.colors.textSecondary; ctx.font = "9px monospace"; ctx.textAlign = "center";
      ctx.fillText(`${f}`, x, PAD.top + pH + 16);
    }
    ctx.fillStyle = theme.colors.textSecondary; ctx.font = "9px monospace"; ctx.textAlign = "center";
    ctx.fillText("FREQUENCY (MHz)", PAD.left + pW / 2, H - 3);
    ctx.save(); ctx.translate(12, PAD.top + pH / 2); ctx.rotate(-Math.PI / 2);
    ctx.fillText("SIGNAL (dBm)", 0, 0); ctx.restore();

    // Plot each system independently
    activeIds.forEach((sid) => {
      const pts = systemPts[sid];
      if (!pts || pts.length < 1) return;
      const color = systemColor(sid, systemIds);

      // Gradient fill
      const grad = ctx.createLinearGradient(0, PAD.top, 0, PAD.top + pH);
      grad.addColorStop(0, color + "30");
      grad.addColorStop(1, color + "00");
      ctx.beginPath();
      ctx.moveTo(fx(pts[0].freq), fyGlobal(pts[0].dbm));
      pts.forEach((p) => ctx.lineTo(fx(p.freq), fyGlobal(p.dbm)));
      ctx.lineTo(fx(pts[pts.length - 1].freq), PAD.top + pH);
      ctx.lineTo(fx(pts[0].freq), PAD.top + pH);
      ctx.closePath();
      ctx.fillStyle = grad; ctx.fill();

      // Line
      ctx.shadowColor = color; ctx.shadowBlur = 5;
      ctx.strokeStyle = color; ctx.lineWidth = 1.8;
      ctx.beginPath();
      pts.forEach((p, i) => i === 0 ? ctx.moveTo(fx(p.freq), fyGlobal(p.dbm)) : ctx.lineTo(fx(p.freq), fyGlobal(p.dbm)));
      ctx.stroke();
      ctx.shadowBlur = 0;
    });

    // Legend
    if (activeIds.length > 1) {
      activeIds.forEach((sid, i) => {
        const color = systemColor(sid, systemIds);
        const x = PAD.left + 8 + i * 70;
        ctx.fillStyle = color; ctx.fillRect(x, PAD.top + 4, 14, 3);
        ctx.fillStyle = theme.colors.textPrimary; ctx.font = "9px monospace"; ctx.textAlign = "left";
        ctx.fillText(sid, x + 18, PAD.top + 8);
      });
    }
  }, [rfData, activeIds, systemIds, theme, mode]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width  = wrap.clientWidth;
      canvas.height = wrap.clientHeight;
      draw();
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [draw]);

  useEffect(() => { draw(); }, [draw]);

  return (
    <div style={{ background: theme.colors.surface, border: `1px solid ${theme.colors.border}`, borderRadius: 10, overflow: "hidden", height: "100%", display: "flex", flexDirection: "column", boxShadow: theme.shadows.sm }}>
      <div style={{ padding: "8px 14px", borderBottom: `1px solid ${theme.colors.border}`, background: mode === "dark" ? "rgba(0,229,255,0.04)" : "rgba(37,99,235,0.08)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 6, height: 6, borderRadius: "50%", background: accentColor, boxShadow: `0 0 6px ${accentColor}` }} />
        <span style={{ fontSize: 11, fontWeight: 600, color: theme.colors.textPrimary, letterSpacing: "0.8px", fontFamily: theme.typography.fontFamily }}>RF SPECTRUM ANALYZER</span>
        <span style={{ marginLeft: "auto", fontSize: 10, fontFamily: theme.typography.fontFamily, color: theme.colors.textSecondary }}>
          {activeIds.length} SYSTEM{activeIds.length !== 1 ? "S" : ""} · LIVE
        </span>
      </div>
      <div ref={wrapRef} style={{ flex: 1, position: "relative", minHeight: 0 }}>
        <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block" }} />
      </div>
    </div>
  );
}
