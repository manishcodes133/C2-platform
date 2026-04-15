// import React, { useCallback, useEffect, useRef } from "react";
// import { useDFContext } from "../context/DFContext";
// import { systemColor } from "../utils/triangulation";

// const C = { bg: "#060d1a", border: "#0e2a45", muted: "#7a9ab8" };

// export default function SpectrumChart() {
//   const { rfData, systemIds, selectedSystems } = useDFContext();
//   const canvasRef = useRef<HTMLCanvasElement>(null);
//   const wrapRef   = useRef<HTMLDivElement>(null);

//   const activeIds = selectedSystems.length > 0 ? selectedSystems : systemIds;

//   const draw = useCallback(() => {
//     const canvas = canvasRef.current;
//     if (!canvas) return;
//     const ctx = canvas.getContext("2d");
//     if (!ctx) return;

//     const W = canvas.width, H = canvas.height;
//     const PAD = { top: 22, right: 18, bottom: 32, left: 48 };
//     const pW = W - PAD.left - PAD.right;
//     const pH = H - PAD.top - PAD.bottom;

//     ctx.clearRect(0, 0, W, H);
//     ctx.fillStyle = C.bg;
//     ctx.fillRect(0, 0, W, H);

//     const minD = -115, maxD = -50;
//     const fy = (d: number, localMinF: number, localMaxF: number, offsetX: number, plotW: number) =>
//       PAD.top + ((maxD - d) / (maxD - minD)) * pH;
//     const fyGlobal = (d: number) => PAD.top + ((maxD - d) / (maxD - minD)) * pH;

//     // Collect all points per system first (for dynamic range)
//     type SysPts = { freq: number; dbm: number }[];
//     const systemPts: Record<string, SysPts> = {};
//     activeIds.forEach((sid) => {
//       const records = rfData[sid] ?? [];
//       if (!records.length) return;
//       const buckets: Record<number, number> = {};
//       records.forEach((r) => {
//         const bucket = Math.round(r.freq * 2) / 2;
//         buckets[bucket] = Math.max(buckets[bucket] ?? -115, r.power);
//       });
//       systemPts[sid] = Object.entries(buckets)
//         .map(([f, p]) => ({ freq: parseFloat(f), dbm: p }))
//         .sort((a, b) => a.freq - b.freq);
//     });

//     // Compute global freq range across all active systems
//     const allFreqs = Object.values(systemPts).flat().map((p) => p.freq);
//     const rawMin = allFreqs.length ? Math.min(...allFreqs) : 400;
//     const rawMax = allFreqs.length ? Math.max(...allFreqs) : 500;
//     const freqPad = Math.max((rawMax - rawMin) * 0.05, 2);
//     const minF = rawMin - freqPad;
//     const maxF = rawMax + freqPad;
//     const fx = (f: number) => PAD.left + ((f - minF) / (maxF - minF)) * pW;

//     // Grid
//     ctx.strokeStyle = "rgba(0,229,255,0.07)"; ctx.lineWidth = 1;
//     for (let db = -110; db <= -55; db += 10) {
//       const y = fyGlobal(db);
//       ctx.beginPath(); ctx.moveTo(PAD.left, y); ctx.lineTo(PAD.left + pW, y); ctx.stroke();
//       ctx.fillStyle = C.muted; ctx.font = "9px monospace"; ctx.textAlign = "right";
//       ctx.fillText(`${db}`, PAD.left - 5, y + 3);
//     }
//     const freqSpan = maxF - minF;
//     const freqStep = freqSpan > 200 ? 50 : freqSpan > 80 ? 20 : freqSpan > 30 ? 10 : 5;
//     const freqStart = Math.ceil(minF / freqStep) * freqStep;
//     for (let f = freqStart; f <= maxF; f += freqStep) {
//       const x = fx(f);
//       ctx.beginPath(); ctx.moveTo(x, PAD.top); ctx.lineTo(x, PAD.top + pH); ctx.stroke();
//       ctx.fillStyle = C.muted; ctx.font = "9px monospace"; ctx.textAlign = "center";
//       ctx.fillText(`${f}`, x, PAD.top + pH + 16);
//     }
//     ctx.fillStyle = C.muted; ctx.font = "9px monospace"; ctx.textAlign = "center";
//     ctx.fillText("FREQUENCY (MHz)", PAD.left + pW / 2, H - 3);
//     ctx.save(); ctx.translate(12, PAD.top + pH / 2); ctx.rotate(-Math.PI / 2);
//     ctx.fillText("SIGNAL (dBm)", 0, 0); ctx.restore();

//     // Plot each system independently
//     activeIds.forEach((sid) => {
//       const pts = systemPts[sid];
//       if (!pts || pts.length < 1) return;
//       const color = systemColor(sid, systemIds);

//       // Gradient fill
//       const grad = ctx.createLinearGradient(0, PAD.top, 0, PAD.top + pH);
//       grad.addColorStop(0, color + "30");
//       grad.addColorStop(1, color + "00");
//       ctx.beginPath();
//       ctx.moveTo(fx(pts[0].freq), fyGlobal(pts[0].dbm));
//       pts.forEach((p) => ctx.lineTo(fx(p.freq), fyGlobal(p.dbm)));
//       ctx.lineTo(fx(pts[pts.length - 1].freq), PAD.top + pH);
//       ctx.lineTo(fx(pts[0].freq), PAD.top + pH);
//       ctx.closePath();
//       ctx.fillStyle = grad; ctx.fill();

//       // Line
//       ctx.shadowColor = color; ctx.shadowBlur = 5;
//       ctx.strokeStyle = color; ctx.lineWidth = 1.8;
//       ctx.beginPath();
//       pts.forEach((p, i) => i === 0 ? ctx.moveTo(fx(p.freq), fyGlobal(p.dbm)) : ctx.lineTo(fx(p.freq), fyGlobal(p.dbm)));
//       ctx.stroke();
//       ctx.shadowBlur = 0;
//     });

//     // Legend
//     if (activeIds.length > 1) {
//       activeIds.forEach((sid, i) => {
//         const color = systemColor(sid, systemIds);
//         const x = PAD.left + 8 + i * 70;
//         ctx.fillStyle = color; ctx.fillRect(x, PAD.top + 4, 14, 3);
//         ctx.fillStyle = "#d0e8f8"; ctx.font = "9px monospace"; ctx.textAlign = "left";
//         ctx.fillText(sid, x + 18, PAD.top + 8);
//       });
//     }
//   }, [rfData, activeIds, systemIds]);

//   useEffect(() => {
//     const wrap = wrapRef.current;
//     if (!wrap) return;
//     const ro = new ResizeObserver(() => {
//       const canvas = canvasRef.current;
//       if (!canvas) return;
//       canvas.width  = wrap.clientWidth;
//       canvas.height = wrap.clientHeight;
//       draw();
//     });
//     ro.observe(wrap);
//     return () => ro.disconnect();
//   }, [draw]);

//   useEffect(() => { draw(); }, [draw]);

//   return (
//     <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden", height: "100%", display: "flex", flexDirection: "column" }}>
//       <div style={{ padding: "8px 14px", borderBottom: `1px solid ${C.border}`, background: "rgba(0,229,255,0.04)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
//         <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#00e5ff", boxShadow: "0 0 6px #00e5ff" }} />
//         <span style={{ fontSize: 11, fontWeight: 600, color: "#e0f7ff", letterSpacing: "0.8px", fontFamily: "'Inter', system-ui, sans-serif" }}>RF SPECTRUM ANALYZER</span>
//         <span style={{ marginLeft: "auto", fontSize: 10, fontFamily: "'Inter', system-ui, sans-serif", color: C.muted }}>
//           {activeIds.length} SYSTEM{activeIds.length !== 1 ? "S" : ""} · LIVE
//         </span>
//       </div>
//       <div ref={wrapRef} style={{ flex: 1, position: "relative", minHeight: 0 }}>
//         <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block" }} />
//       </div>
//     </div>
//   );
// }

import React, { useCallback, useEffect, useRef } from "react";
import { useDFContext } from "../context/DFContext";
import { systemColor } from "../utils/triangulation";
import { useTheme } from "../../../context/ThemeContext";
// import { useTheme } from "../../../context/ThemeContext";

export default function SpectrumChart() {
  const { rfData, systemIds, selectedSystems } = useDFContext();
  // const { theme, mode } = useTheme();
  const { theme } = useTheme();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const activeIds =
    selectedSystems.length > 0 ? selectedSystems : systemIds;

  /* ---------------- THEME (FORCED DARK TEXT) ---------------- */
  const colors = theme?.colors || {
    background: "#ffffff",
    surface: "#f3f4f6",
    border: "#d1d5db",

    // 🔥 FIX: strong readable dark text
    textPrimary: "#111827",
    textSecondary: "#374151",
    textMuted: "#4b5563",

    primary: "#00e5ff",
  };

  const C = {
    bg: colors.background,
    border: colors.border,
    muted: colors.textMuted,
    text: colors.textPrimary,
    accent: colors.primary,
  };
  const accentColor = theme.colors.primary;

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;

    const PAD = { top: 22, right: 18, bottom: 32, left: 48 };
    const pW = W - PAD.left - PAD.right;
    const pH = H - PAD.top - PAD.bottom;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = theme.colors.surface;
    ctx.fillRect(0, 0, W, H);

    const minD = -115;
    const maxD = -50;

    const fyGlobal = (d: number) =>
      PAD.top + ((maxD - d) / (maxD - minD)) * pH;

    /* ---------------- DATA ---------------- */
    type SysPts = { freq: number; dbm: number }[];
    const systemPts: Record<string, SysPts> = {};

    activeIds.forEach((sid) => {
      const records = rfData[sid] ?? [];
      if (!records.length) return;

      const buckets: Record<number, number> = {};
      records.forEach((r) => {
        const bucket = Math.round(r.freq * 2) / 2;
        buckets[bucket] = Math.max(
          buckets[bucket] ?? -115,
          r.power
        );
      });

      systemPts[sid] = Object.entries(buckets)
        .map(([f, p]) => ({
          freq: parseFloat(f),
          dbm: p,
        }))
        .sort((a, b) => a.freq - b.freq);
    });

    const allFreqs = Object.values(systemPts)
      .flat()
      .map((p) => p.freq);

    const rawMin = allFreqs.length ? Math.min(...allFreqs) : 400;
    const rawMax = allFreqs.length ? Math.max(...allFreqs) : 500;

    const freqPad = Math.max((rawMax - rawMin) * 0.05, 2);
    const minF = rawMin - freqPad;
    const maxF = rawMax + freqPad;

    const fx = (f: number) =>
      PAD.left + ((f - minF) / (maxF - minF)) * pW;

    /* ---------------- GRID ---------------- */
    ctx.strokeStyle = "rgba(0,0,0,0.08)"; // darker grid for light bg
    ctx.lineWidth = 1;

    for (let db = -110; db <= -55; db += 10) {
      const y = fyGlobal(db);

      ctx.beginPath();
      ctx.moveTo(PAD.left, y);
      ctx.lineTo(PAD.left + pW, y);
      ctx.stroke();

      ctx.fillStyle = C.muted; // darker label
      ctx.font = "9px monospace";
      ctx.textAlign = "right";
      ctx.fillText(`${db}`, PAD.left - 5, y + 3);
    }

    const freqSpan = maxF - minF;
    const freqStep =
      freqSpan > 200
        ? 50
        : freqSpan > 80
        ? 20
        : freqSpan > 30
        ? 10
        : 5;

    const freqStart =
      Math.ceil(minF / freqStep) * freqStep;

    for (let f = freqStart; f <= maxF; f += freqStep) {
      const x = fx(f);

      ctx.beginPath();
      ctx.moveTo(x, PAD.top);
      ctx.lineTo(x, PAD.top + pH);
      ctx.stroke();

      ctx.fillStyle = C.muted;
      ctx.font = "9px monospace";
      ctx.textAlign = "center";
      ctx.fillText(`${f}`, x, PAD.top + pH + 16);
    }

    /* AXIS LABELS */
    ctx.fillStyle = C.text; // now DARK BLACK/GREY
    ctx.font = "9px monospace";
    ctx.textAlign = "center";
    ctx.fillText(
      "FREQUENCY (MHz)",
      PAD.left + pW / 2,
      H - 3
    );

    ctx.save();
    ctx.translate(12, PAD.top + pH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("SIGNAL (dBm)", 0, 0);
    ctx.restore();

    /* ---------------- PLOT ---------------- */
    activeIds.forEach((sid) => {
      const pts = systemPts[sid];
      if (!pts || pts.length < 1) return;

      const color = systemColor(sid, systemIds);

      const grad = ctx.createLinearGradient(
        0,
        PAD.top,
        0,
        PAD.top + pH
      );

      grad.addColorStop(0, color + "30");
      grad.addColorStop(1, color + "00");

      ctx.beginPath();
      ctx.moveTo(fx(pts[0].freq), fyGlobal(pts[0].dbm));

      pts.forEach((p) =>
        ctx.lineTo(fx(p.freq), fyGlobal(p.dbm))
      );

      ctx.lineTo(
        fx(pts[pts.length - 1].freq),
        PAD.top + pH
      );

      ctx.lineTo(fx(pts[0].freq), PAD.top + pH);
      ctx.closePath();

      ctx.fillStyle = grad;
      ctx.fill();

      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();

      pts.forEach((p, i) =>
        i === 0
          ? ctx.moveTo(fx(p.freq), fyGlobal(p.dbm))
          : ctx.lineTo(fx(p.freq), fyGlobal(p.dbm))
      );

      ctx.stroke();
    });

    /* LEGEND */
    if (activeIds.length > 1) {
      activeIds.forEach((sid, i) => {
        const color = systemColor(sid, systemIds);
        const x = PAD.left + 8 + i * 70;

        ctx.fillStyle = color;
        ctx.fillRect(x, PAD.top + 4, 14, 3);

        ctx.fillStyle = C.text; // DARK TEXT FIX
        ctx.font = "9px monospace";
        ctx.textAlign = "left";
        ctx.fillText(sid, x + 18, PAD.top + 8);
      });
    }
  }, [rfData, activeIds, systemIds, C.bg, C.muted, C.text]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    const ro = new ResizeObserver(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      canvas.width = wrap.clientWidth;
      canvas.height = wrap.clientHeight;

      draw();
    });

    ro.observe(wrap);
    return () => ro.disconnect();
  }, [draw]);

  useEffect(() => {
    draw();
  }, [draw]);

  return (
    <div
      style={{
        background: C.bg,
        border: `1px solid ${C.border}`,
        borderRadius: 10,
        overflow: "hidden",
        height: "100%",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div
        style={{
          padding: "8px 14px",
          borderBottom: `1px solid ${C.border}`,
          background: "rgba(0,0,0,0.03)",
          display: "flex",
          alignItems: "center",
          gap: 8,
        }}
      >
        <div
          style={{
            width: 6,
            height: 6,
            borderRadius: "50%",
            background: C.accent,
            boxShadow: `0 0 6px ${C.accent}`,
          }}
        />

        <span
          style={{
            fontSize: 11,
            fontWeight: 600,
            color: C.text, // FIXED
          }}
        >
          RF SPECTRUM ANALYZER
        </span>

        <span
          style={{
            marginLeft: "auto",
            fontSize: 10,
            color: C.muted,
          }}
        >
          {activeIds.length} SYSTEM
        </span>
      </div>

      <div
        ref={wrapRef}
        style={{ flex: 1, position: "relative" }}
      >
        <canvas
          ref={canvasRef}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
          }}
        />
      </div>
    </div>
  );
}