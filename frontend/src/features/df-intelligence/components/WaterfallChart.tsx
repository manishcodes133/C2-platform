// import React, { useCallback, useEffect, useRef } from "react";
// import { useDFContext } from "../context/DFContext";

// const C = { bg: "#060d1a", border: "#0e2a45", muted: "#7a9ab8" };
// const BUCKETS = 100;
// const MAX_ROWS = 60;

// function intensityToRgb(v: number): [number, number, number] {
//   const t = Math.min(1, Math.max(0, v));
//   if (t < 0.18) return [2, 8, 30];
//   if (t < 0.42) return [0, Math.round(t * 210), Math.round(70 + t * 210)];
//   if (t < 0.72) return [0, Math.round(185 + t * 70), 255];
//   return [Math.round((t - 0.72) * 3.6 * 255), 255, 255];
// }

// export default function WaterfallChart() {
//   const { rfData, systemIds, selectedSystems } = useDFContext();
//   const canvasRef  = useRef<HTMLCanvasElement>(null);
//   const wrapRef    = useRef<HTMLDivElement>(null);
//   const historyRef = useRef<{ row: number[]; time: string; minF: number; maxF: number }[]>([]);

//   // Keep a stable ref to activeIds so interval always sees latest value
//   const activeIdsRef = useRef<string[]>([]);
//   const rfDataRef    = useRef(rfData);

//   const activeIds = selectedSystems.length > 0 ? selectedSystems : systemIds;
//   activeIdsRef.current = activeIds;
//   rfDataRef.current    = rfData;

//   // ── Sync canvas size from wrapper ────────────────────────────────────────
//   const syncSize = useCallback(() => {
//     const canvas = canvasRef.current;
//     const wrap   = wrapRef.current;
//     if (!canvas || !wrap) return false;
//     const w = wrap.clientWidth;
//     const h = wrap.clientHeight;
//     if (w < 10 || h < 10) return false;
//     if (canvas.width !== w || canvas.height !== h) {
//       canvas.width  = w;
//       canvas.height = h;
//     }
//     return true;
//   }, []);

//   // ── Build one waterfall row from current rfData ───────────────────────────
//   const buildRow = useCallback((): { row: number[]; time: string; minF: number; maxF: number } | null => {
//     const ids  = activeIdsRef.current;
//     const data = rfDataRef.current;

//     // Collect all freqs to compute dynamic range
//     const allFreqs: number[] = [];
//     ids.forEach((sid) => (data[sid] ?? []).slice(0, 50).forEach((r) => allFreqs.push(r.freq)));

//     if (!allFreqs.length) return null; // no data yet — skip row

//     const rawMin = Math.min(...allFreqs);
//     const rawMax = Math.max(...allFreqs);
//     const freqPad = Math.max((rawMax - rawMin) * 0.05, 2);
//     const minF = rawMin - freqPad;
//     const maxF = rawMax + freqPad;

//     const bins   = new Array(BUCKETS).fill(0);
//     const counts = new Array(BUCKETS).fill(0);

//     ids.forEach((sid) => {
//       (data[sid] ?? []).slice(0, 50).forEach((r) => {
//         const idx = Math.floor(((r.freq - minF) / (maxF - minF)) * BUCKETS);
//         if (idx >= 0 && idx < BUCKETS) {
//           // Normalise power -115…-50 dBm → 0…1
//           bins[idx]   += (r.power + 115) / 65;
//           counts[idx] += 1;
//         }
//       });
//     });

//     const row = bins.map((v, i) => (counts[i] > 0 ? Math.min(1, v / counts[i]) : 0));
//     console.log("WATERFALL ROW built — non-zero buckets:", row.filter((v) => v > 0).length, "minF:", minF, "maxF:", maxF);
//     return { row, time: new Date().toLocaleTimeString(), minF, maxF };
//   }, []);

//   // ── Draw the full waterfall from history ─────────────────────────────────
//   const draw = useCallback(() => {
//     if (!syncSize()) return;
//     const canvas  = canvasRef.current!;
//     const history = historyRef.current;
//     if (!history.length) return;

//     const ctx = canvas.getContext("2d");
//     if (!ctx) return;

//     // Force canvas reset to clear stale pixels
//     const W = canvas.width;
//     const H = canvas.height;
//     // eslint-disable-next-line no-self-assign
//     canvas.width = W; // resets pixel buffer

//     const PAD = { top: 4, right: 8, bottom: 22, left: 44 };
//     const pW  = W - PAD.left - PAD.right;
//     const pH  = H - PAD.top  - PAD.bottom;
//     if (pW <= 0 || pH <= 0) return;

//     ctx.fillStyle = C.bg;
//     ctx.fillRect(0, 0, W, H);

//     const rows  = Math.min(history.length, 40);
//     const cellW = pW / BUCKETS;
//     const cellH = pH / rows;

//     // Draw heatmap rows (newest at top)
//     for (let r = 0; r < rows; r++) {
//       const { row } = history[r];
//       for (let c = 0; c < BUCKETS; c++) {
//         const [red, g, b] = intensityToRgb(row[c]);
//         ctx.fillStyle = `rgb(${red},${g},${b})`;
//         ctx.fillRect(
//           PAD.left + Math.round(c * cellW),
//           PAD.top  + Math.round(r * cellH),
//           Math.ceil(cellW) + 1,
//           Math.ceil(cellH) + 1,
//         );
//       }
//     }

//     // Scan-line glow at top
//     if (cellH > 0) {
//       const scanGrad = ctx.createLinearGradient(0, PAD.top, 0, PAD.top + cellH * 2.5);
//       scanGrad.addColorStop(0, "rgba(0,229,255,0.3)");
//       scanGrad.addColorStop(1, "rgba(0,229,255,0)");
//       ctx.fillStyle = scanGrad;
//       ctx.fillRect(PAD.left, PAD.top, pW, cellH * 2.5);
//     }

//     // Y-axis time labels
//     ctx.fillStyle = C.muted; ctx.font = "8px monospace"; ctx.textAlign = "right";
//     for (let r = 0; r < rows; r += 8) {
//       const label = history[r]?.time ?? "";
//       ctx.fillText(label, PAD.left - 4, PAD.top + r * cellH + cellH / 2 + 3);
//     }

//     // X-axis freq labels from latest row's range
//     const { minF, maxF } = history[0];
//     const freqSpan  = maxF - minF;
//     const freqStep  = freqSpan > 200 ? 50 : freqSpan > 80 ? 20 : freqSpan > 30 ? 10 : 5;
//     const freqStart = Math.ceil(minF / freqStep) * freqStep;
//     ctx.textAlign = "center";
//     for (let f = freqStart; f <= maxF; f += freqStep) {
//       const x = PAD.left + ((f - minF) / (maxF - minF)) * pW;
//       ctx.fillStyle = C.muted; ctx.font = "9px monospace";
//       ctx.fillText(`${f}`, x, PAD.top + pH + 15);
//       ctx.strokeStyle = "rgba(0,229,255,0.12)"; ctx.lineWidth = 1;
//       ctx.beginPath(); ctx.moveTo(x, PAD.top); ctx.lineTo(x, PAD.top + pH); ctx.stroke();
//     }

//     ctx.fillStyle = C.muted; ctx.font = "9px monospace"; ctx.textAlign = "center";
//     ctx.fillText("FREQUENCY (MHz)", PAD.left + pW / 2, H - 2);
//     ctx.save();
//     ctx.translate(10, PAD.top + pH / 2);
//     ctx.rotate(-Math.PI / 2);
//     ctx.fillText("TIME", 0, 0);
//     ctx.restore();
//   }, [syncSize]);

//   // ── Interval: push new row every 800ms ───────────────────────────────────
//   useEffect(() => {
//     const id = setInterval(() => {
//       const newRow = buildRow();
//       if (newRow) {
//         historyRef.current = [newRow, ...historyRef.current].slice(0, MAX_ROWS);
//       }
//       draw();
//     }, 800);
//     return () => clearInterval(id);
//   }, [buildRow, draw]);

//   // ── ResizeObserver: sync canvas size and redraw ───────────────────────────
//   useEffect(() => {
//     const wrap = wrapRef.current;
//     if (!wrap) return;
//     const ro = new ResizeObserver(() => {
//       syncSize();
//       draw();
//     });
//     ro.observe(wrap);
//     // Initial size sync
//     syncSize();
//     return () => ro.disconnect();
//   }, [syncSize, draw]);

//   // ── Redraw whenever rfData changes (new WS data arrived) ─────────────────
//   useEffect(() => {
//     draw();
//   }, [rfData, draw]);

//   return (
//     <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden", height: "100%", display: "flex", flexDirection: "column" }}>
//       <div style={{ padding: "8px 14px", borderBottom: `1px solid ${C.border}`, background: "rgba(0,229,255,0.04)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
//         <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#22c55e", boxShadow: "0 0 6px #22c55e" }} />
//         <span style={{ fontSize: 11, fontWeight: 600, color: "#e0f7ff", letterSpacing: "0.8px", fontFamily: "'Inter', system-ui, sans-serif" }}>WATERFALL DISPLAY</span>
//         <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 5, fontSize: 10, fontFamily: "'Inter', system-ui, sans-serif", color: C.muted }}>
//           <span>LOW</span>
//           <div style={{ width: 52, height: 7, borderRadius: 2, background: "linear-gradient(90deg,#02081e,#003060,#00c8e0,#00e5ff,#ffffff)", border: "1px solid rgba(0,229,255,0.2)" }} />
//           <span>HIGH</span>
//         </div>
//       </div>
//       <div ref={wrapRef} style={{ flex: 1, position: "relative", minHeight: 0 }}>
//         <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block" }} />
//       </div>
//     </div>
//   );
// }

import React, {
  useCallback,
  useEffect,
  useRef,
  useMemo,
} from "react";
import { useDFContext } from "../context/DFContext";
import { useTheme  } from "../../../context/ThemeContext";

const BUCKETS = 100;
const MAX_ROWS = 60;

// function intensityToRgb(v: number): [number, number, number] {
//   const t = Math.min(1, Math.max(0, v));
//   if (t < 0.18) return [2, 8, 30];
//   if (t < 0.42) return [0, Math.round(t * 210), Math.round(70 + t * 210)];
//   if (t < 0.72) return [0, Math.round(185 + t * 70), 255];
//   return [
//     Math.round((t - 0.72) * 3.6 * 255),
//     255,
//     255,
//   ];
// }



function intensityToRgb(v: number, isDark: boolean): [number, number, number] {
  const t = Math.min(1, Math.max(0, v));
 
  if (isDark) {
    // DARK MODE 
    if (t < 0.18) return [2, 8, 30];
    if (t < 0.42) return [0, Math.round(t * 210), Math.round(70 + t * 210)];
    if (t < 0.72) return [0, Math.round(185 + t * 70), 255];
    return [Math.round((t - 0.72) * 3.6 * 255), 255, 255];
  }
 
  // LIGHT MODE 
  if (t < 0.18) return [240, 245, 255]; 
  if (t < 0.42) return [180, 220, 255];
  if (t < 0.72) return [80, 180, 255];
  return [0, 120, 255]; // strong signal = deep blue
}

export default function WaterfallChart() {
  const { rfData, systemIds, selectedSystems } = useDFContext();
  const { theme } = useTheme();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const historyRef = useRef<
    { row: number[]; time: string; minF: number; maxF: number }[]
  >([]);

  const activeIdsRef = useRef<string[]>([]);
  const rfDataRef = useRef(rfData);

  const activeIds =
    selectedSystems.length > 0 ? selectedSystems : systemIds;

  activeIdsRef.current = activeIds;
  rfDataRef.current = rfData;

  /* ---------------- THEME (FIXED CONTRAST) ---------------- */
const isDark = theme.mode === "dark";
 
const colors = useMemo(() => {
  return {
    bg: isDark ? "#060d1a" : "#f7fafc",
 
    // border slightly stronger in light mode
    border: isDark ? "#0e2a45" : "#cbd5e1",
 
    // readable text in both themes
    muted: isDark ? "#94a3b8" : "#1f2937",
 
    text: isDark ? "#e2f0ff" : "#0b1220",
 
    accent: "#00e5ff",
  };
}, [isDark])

  const syncSize = useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return false;

    const w = wrap.clientWidth;
    const h = wrap.clientHeight;

    if (w < 10 || h < 10) return false;

    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    return true;
  }, []);

  const buildRow = useCallback(() => {
    const ids = activeIdsRef.current;
    const data = rfDataRef.current;

    const allFreqs: number[] = [];

    ids.forEach((sid) =>
      (data[sid] ?? [])
        .slice(0, 50)
        .forEach((r) => allFreqs.push(r.freq))
    );

    if (!allFreqs.length) return null;

    const rawMin = Math.min(...allFreqs);
    const rawMax = Math.max(...allFreqs);
    const pad = Math.max((rawMax - rawMin) * 0.05, 2);

    const minF = rawMin - pad;
    const maxF = rawMax + pad;

    const bins = new Array(BUCKETS).fill(0);
    const counts = new Array(BUCKETS).fill(0);

    ids.forEach((sid) => {
      (data[sid] ?? [])
        .slice(0, 50)
        .forEach((r) => {
          const idx = Math.floor(
            ((r.freq - minF) / (maxF - minF)) * BUCKETS
          );

          if (idx >= 0 && idx < BUCKETS) {
            bins[idx] += (r.power + 115) / 65;
            counts[idx] += 1;
          }
        });
    });

    const row = bins.map((v, i) =>
      counts[i] > 0 ? Math.min(1, v / counts[i]) : 0
    );

    return {
      row,
      time: new Date().toLocaleTimeString(),
      minF,
      maxF,
    };
  }, []);

  const draw = useCallback(() => {
    if (!syncSize()) return;

    const canvas = canvasRef.current!;
    const history = historyRef.current;

    if (!history.length) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;

    canvas.width = W;

    const PAD = { top: 4, right: 8, bottom: 22, left: 44 };
    const pW = W - PAD.left - PAD.right;
    const pH = H - PAD.top - PAD.bottom;

    if (pW <= 0 || pH <= 0) return;

    /* BACKGROUND */
    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, W, H);

    const rows = Math.min(history.length, 40);
    const cellW = pW / BUCKETS;
    const cellH = pH / rows;

    /* HEATMAP */
    for (let r = 0; r < rows; r++) {
      const { row } = history[r];

      for (let c = 0; c < BUCKETS; c++) {
        const [red, g, b] = intensityToRgb(row[c], isDark);

        ctx.fillStyle = `rgb(${red},${g},${b})`;

        ctx.fillRect(
          PAD.left + Math.round(c * cellW),
          PAD.top + Math.round(r * cellH),
          Math.ceil(cellW) + 1,
          Math.ceil(cellH) + 1
        );
      }
    }

    /* SCAN LINE */
    if (cellH > 0) {
      const scanGrad = ctx.createLinearGradient(
        0,
        PAD.top,
        0,
        PAD.top + cellH * 2.5
      );

      scanGrad.addColorStop(0, "rgba(0,229,255,0.25)");
      scanGrad.addColorStop(1, "rgba(0,229,255,0)");

      ctx.fillStyle = scanGrad;
      ctx.fillRect(PAD.left, PAD.top, pW, cellH * 2.5);
    }

    /* Y LABELS (TIME) */
    ctx.fillStyle = colors.muted; // 🔥 FIXED contrast
    ctx.font = "8px monospace";
    ctx.textAlign = "right";

    for (let r = 0; r < rows; r += 8) {
      const label = history[r]?.time ?? "";
      ctx.fillText(
        label,
        PAD.left - 4,
        PAD.top + r * cellH + cellH / 2 + 3
      );
    }

    /* X LABELS */
    const { minF, maxF } = history[0];
    const span = maxF - minF;

    const step =
      span > 200 ? 50 : span > 80 ? 20 : span > 30 ? 10 : 5;

    const start = Math.ceil(minF / step) * step;

    ctx.textAlign = "center";

    for (let f = start; f <= maxF; f += step) {
      const x =
        PAD.left + ((f - minF) / (maxF - minF)) * pW;

      ctx.fillStyle = colors.muted;
      ctx.font = "9px monospace";
      ctx.fillText(`${f}`, x, PAD.top + pH + 15);

      ctx.strokeStyle = "rgba(0,229,255,0.12)";
      ctx.lineWidth = 1;

      ctx.beginPath();
      ctx.moveTo(x, PAD.top);
      ctx.lineTo(x, PAD.top + pH);
      ctx.stroke();
    }

    ctx.fillStyle = colors.muted;
    ctx.font = "9px monospace";
    ctx.textAlign = "center";

    ctx.fillText(
      "FREQUENCY (MHz)",
      PAD.left + pW / 2,
      H - 2
    );

    ctx.save();
    ctx.translate(10, PAD.top + pH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("TIME", 0, 0);
    ctx.restore();
  }, [syncSize, colors]);

  /* LOOP */
  useEffect(() => {
    const id = setInterval(() => {
      const newRow = buildRow();

      if (newRow) {
        historyRef.current = [
          newRow,
          ...historyRef.current,
        ].slice(0, MAX_ROWS);
      }

      draw();
    }, 800);

    return () => clearInterval(id);
  }, [buildRow, draw]);

  /* RESIZE */
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    const ro = new ResizeObserver(() => {
      syncSize();
      draw();
    });

    ro.observe(wrap);
    syncSize();

    return () => ro.disconnect();
  }, [syncSize, draw]);

  /* REDRAW */
  useEffect(() => {
    draw();
  }, [rfData, draw]);

  return (
    <div
      style={{
        background: colors.bg,
        border: `1px solid ${colors.border}`,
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
          borderBottom: `1px solid ${colors.border}`,
          background: "rgba(0,229,255,0.04)",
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
            background: "#22c55e",
            boxShadow: "0 0 6px #22c55e",
          }}
        />

        <span
          style={{
            fontSize: 11,
            fontWeight: 600,
            color: colors.text, // 🔥 FIXED visibility
          }}
        >
          WATERFALL DISPLAY
        </span>
      </div>

      <div
        ref={wrapRef}
        style={{ flex: 1, position: "relative", minHeight: 0 }}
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