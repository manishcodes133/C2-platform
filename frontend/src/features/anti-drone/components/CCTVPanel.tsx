import React, { useEffect, useRef, useState } from "react";
import type { DroneTarget } from "../useAntiDroneData";

// CCTV canvas always stays dark (night-vision / real camera feed)
// Only the surrounding UI panel adapts to theme via CSS variables

function cctvConfidence(t: DroneTarget): number {
  let score = t.confidence;
  if (t.sources.includes("vision")) score = Math.min(0.99, score + 0.08);
  if (t.classification?.signalType === "DRONE") score = Math.min(0.99, score + 0.05);
  return score;
}

interface BBox { x: number; y: number; w: number; h: number }

function animateBBox(prev: BBox, W: number, H: number, seed: number): BBox {
  const jitter = 4;
  return {
    x: Math.max(W * 0.15, Math.min(W * 0.65, prev.x + Math.sin(seed * 0.07) * jitter)),
    y: Math.max(H * 0.10, Math.min(H * 0.55, prev.y + Math.cos(seed * 0.05) * jitter)),
    w: prev.w, h: prev.h,
  };
}

interface Props { targets: DroneTarget[]; lockedTarget: string | null }

export default function CCTVPanel({ targets, lockedTarget }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [snapshot, setSnapshot] = useState<string | null>(null);
  const bboxRef   = useRef<BBox>({ x: 0, y: 0, w: 0, h: 0 });
  const frameRef  = useRef(0);
  const timerRef  = useRef<ReturnType<typeof setInterval> | null>(null);

  const locked = targets.find((t) => t.id === lockedTarget) ?? targets[0];

  if (locked) {
    console.log("[CCTV] Target:", locked.id, "| conf:", (cctvConfidence(locked) * 100).toFixed(0) + "%", "| class:", locked.classification?.signalType);
  }

  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const W = canvas.width, H = canvas.height;
    frameRef.current += 1;
    const frame = frameRef.current;

    ctx.clearRect(0, 0, W, H);

    // Night-vision background — ALWAYS DARK regardless of theme
    const grad = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2);
    grad.addColorStop(0, "#0a1a0a");
    grad.addColorStop(1, "#020802");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    for (let y = 0; y < H; y += 3) {
      ctx.fillStyle = "rgba(0,0,0,0.15)";
      ctx.fillRect(0, y, W, 1);
    }
    for (let i = 0; i < 180; i++) {
      ctx.fillStyle = "rgba(0,255,80," + (Math.random() * 0.05) + ")";
      ctx.fillRect(Math.random() * W, Math.random() * H, 1, 1);
    }

    ctx.strokeStyle = "rgba(0,255,80,0.12)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, H * 0.55); ctx.lineTo(W, H * 0.55); ctx.stroke();
    ctx.strokeStyle = "rgba(0,255,80,0.25)";
    ctx.beginPath(); ctx.moveTo(W / 2 - 14, H / 2); ctx.lineTo(W / 2 + 14, H / 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(W / 2, H / 2 - 14); ctx.lineTo(W / 2, H / 2 + 14); ctx.stroke();
    ctx.beginPath(); ctx.arc(W / 2, H / 2, 18, 0, 2 * Math.PI);
    ctx.strokeStyle = "rgba(0,255,80,0.18)"; ctx.stroke();

    if (locked) {
      const conf = cctvConfidence(locked);
      const boxColor = conf > 0.85 ? "#ef4444" : conf > 0.65 ? "#fbbf24" : "#4ade80";
      if (bboxRef.current.w === 0) bboxRef.current = { x: W * 0.32, y: H * 0.22, w: W * 0.32, h: H * 0.38 };
      bboxRef.current = animateBBox(bboxRef.current, W, H, frame);
      const { x: bx, y: by, w: bw, h: bh } = bboxRef.current;

      ctx.strokeStyle = boxColor; ctx.lineWidth = 2;
      ctx.strokeRect(bx, by, bw, bh);

      const cs = 10;
      [[bx, by, 1, 1], [bx + bw, by, -1, 1], [bx, by + bh, 1, -1], [bx + bw, by + bh, -1, -1]].forEach(([x, y, dx, dy]) => {
        ctx.strokeStyle = boxColor; ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(x as number, (y as number) + (dy as number) * cs);
        ctx.lineTo(x as number, y as number);
        ctx.lineTo((x as number) + (dx as number) * cs, y as number);
        ctx.stroke();
      });

      const labelW = 130;
      ctx.fillStyle = boxColor + "cc"; ctx.fillRect(bx, by - 18, labelW, 16);
      ctx.fillStyle = "#000"; ctx.font = "bold 9px monospace";
      ctx.fillText(locked.id + "  " + (conf * 100).toFixed(0) + "%  " + (locked.classification?.signalType ?? "?"), bx + 4, by - 5);

      const cx2 = bx + bw / 2, cy2 = by + bh / 2;
      ctx.strokeStyle = boxColor + "cc"; ctx.lineWidth = 1.5;
      [[-14, -14, 14, 14], [14, -14, -14, 14]].forEach(([x1, y1, x2, y2]) => {
        ctx.beginPath(); ctx.moveTo(cx2 + x1, cy2 + y1); ctx.lineTo(cx2 + x2, cy2 + y2); ctx.stroke();
      });
      [[-14, -14], [14, -14], [-14, 14], [14, 14]].forEach(([rx, ry]) => {
        ctx.beginPath(); ctx.arc(cx2 + rx, cy2 + ry, 5, 0, 2 * Math.PI);
        ctx.strokeStyle = boxColor; ctx.lineWidth = 1; ctx.stroke();
      });
      ctx.beginPath(); ctx.arc(cx2, cy2, 4, 0, 2 * Math.PI);
      ctx.fillStyle = boxColor; ctx.fill();

      if (locked.path.length > 1) {
        ctx.fillStyle = boxColor + "80";
        locked.path.slice(-5).forEach((_, i, arr) => {
          ctx.beginPath(); ctx.arc(bx + bw / 2 + (i - arr.length / 2) * 6, by + bh + 8, 2, 0, 2 * Math.PI); ctx.fill();
        });
      }
    } else {
      ctx.fillStyle = "rgba(0,255,80,0.3)"; ctx.font = "11px monospace"; ctx.textAlign = "center";
      ctx.fillText("NO TARGET DETECTED", W / 2, H / 2 - 8);
      ctx.font = "9px monospace"; ctx.fillStyle = "rgba(0,255,80,0.18)";
      ctx.fillText("SCANNING AREA...", W / 2, H / 2 + 8);
      ctx.textAlign = "left";
    }

    ctx.fillStyle = "rgba(0,255,80,0.65)"; ctx.font = "9px monospace"; ctx.textAlign = "left";
    ctx.fillText("CAM-01  LIVE", 8, 14);
    ctx.fillText(new Date().toLocaleTimeString(), W - 72, 14);
    ctx.fillText("ZOOM 4x", 8, H - 8);
    ctx.fillText(locked ? "TRACKING: " + locked.id : "SCANNING...", W / 2 - 45, H - 8);

    if (locked) {
      const missing = ["vision", "radar", "rf"].filter((s) => !locked.sources.includes(s)).map((s) => s.toUpperCase());
      if (missing.length) {
        ctx.fillStyle = "rgba(251,191,36,0.7)"; ctx.font = "8px monospace";
        ctx.fillText("MISSING: " + missing.join(", "), 8, H - 20);
      }
    }
  };

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(draw, 200);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [locked, targets]);

  const takeSnapshot = () => { const c = canvasRef.current; if (c) setSnapshot(c.toDataURL()); };
  const detectionStatus = locked ? (locked.classification?.signalType === "DRONE" ? "DRONE DETECTED" : "SIGNAL DETECTED") : "NO THREAT";
  const statusColor = locked ? "#ef4444" : "#4ade80";

  return (
    <div style={{ background: "var(--ad-panel)", border: "1px solid var(--ad-border)", borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column" }}>

      {/* Header — uses CSS variables, fully theme-aware */}
      <div style={{ padding: "8px 14px", borderBottom: "1px solid var(--ad-border)", background: "var(--ad-header-bg)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: statusColor, boxShadow: "0 0 6px " + statusColor, animation: locked ? "adBlink 0.8s ease-in-out infinite" : "none" }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "var(--ad-text)", letterSpacing: "1px", fontFamily: "'Inter', system-ui" }}>CCTV / AI DETECTION</span>
        <span style={{ marginLeft: "auto", fontSize: 9, color: statusColor, fontWeight: 700 }}>{detectionStatus}</span>
        {locked && <span style={{ fontSize: 9, color: "#fbbf24", fontFamily: "monospace" }}>{(cctvConfidence(locked) * 100).toFixed(0)}%</span>}
        <button onClick={takeSnapshot} style={{ padding: "2px 8px", borderRadius: 4, border: "1px solid var(--ad-border)", background: "transparent", color: "var(--ad-text-muted)", fontSize: 9, cursor: "pointer" }}>SNAPSHOT</button>
      </div>

      {/* Canvas — ALWAYS dark (night-vision camera feed) */}
      <div style={{ position: "relative", background: "#020802" }}>
        <canvas ref={canvasRef} width={400} height={220} style={{ width: "100%", display: "block" }} />
      </div>

      {/* Snapshot strip — theme-aware */}
      {snapshot && (
        <div style={{ padding: "6px 10px", borderTop: "1px solid var(--ad-border)", background: "var(--ad-panel)", display: "flex", alignItems: "center", gap: 8 }}>
          <img src={snapshot} alt="snapshot" style={{ height: 40, borderRadius: 4, border: "1px solid var(--ad-border)" }} />
          <span style={{ fontSize: 10, color: "var(--ad-text-muted)" }}>Snapshot captured</span>
          <button onClick={() => setSnapshot(null)} style={{ marginLeft: "auto", fontSize: 9, color: "var(--ad-text-muted)", background: "none", border: "none", cursor: "pointer" }}>x</button>
        </div>
      )}
    </div>
  );
}