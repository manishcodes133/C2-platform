import React, { useEffect, useRef } from "react";
import type { RadarState, DroneTarget } from "../useAntiDroneData";

const C = { bg: "var(--ad-panel)", border: "var(--ad-border)", cyan: "var(--ad-accent)", green: "var(--ad-radar-line)", red: "#ef4444" };

interface Props { radar: RadarState; targets: DroneTarget[]; lockedTarget: string | null }

export default function RadarPanel({ radar, targets, lockedTarget }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const W = canvas.width, H = canvas.height;
    const cx = W / 2, cy = H / 2;
    const R = Math.min(cx, cy) - 10;

    ctx.clearRect(0, 0, W, H);
    // Read radar bg from CSS variable at draw time
    const radarBg = getComputedStyle(canvas).getPropertyValue("--ad-radar-bg").trim() || "#020810";
    ctx.fillStyle = radarBg;
    ctx.fillRect(0, 0, W, H);

    // Range rings
    [0.25, 0.5, 0.75, 1].forEach((f) => {
      ctx.beginPath();
      ctx.arc(cx, cy, R * f, 0, 2 * Math.PI);
      ctx.strokeStyle = "rgba(0,229,255,0.12)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = "rgba(0,229,255,0.35)";
      ctx.font = "9px monospace";
      ctx.fillText(`${Math.round(radar.range * f)}km`, cx + R * f + 3, cy - 3);
    });

    // Cross-hairs
    ctx.strokeStyle = "rgba(0,229,255,0.1)";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.stroke();

    // Sweep gradient
    const sweepRad = (radar.sweepAngle * Math.PI) / 180;
    const grad = ctx.createConicalGradient ? undefined : null;
    // Fallback: draw sweep as a filled arc sector
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(sweepRad);
    const sweepGrad = ctx.createLinearGradient(0, 0, R, 0);
    sweepGrad.addColorStop(0, "rgba(0,229,255,0.0)");
    sweepGrad.addColorStop(1, "rgba(0,229,255,0.35)");
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, R, -0.4, 0);
    ctx.closePath();
    ctx.fillStyle = sweepGrad;
    ctx.fill();
    // Sweep line
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(R, 0);
    ctx.strokeStyle = "rgba(0,229,255,0.9)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // Drone blips — use radar.baseLat/baseLon for accurate positioning
    targets.forEach((t) => {
      const angle = Math.atan2(t.lon - radar.baseLon, t.lat - radar.baseLat);
      const dist  = Math.min(t.distance / radar.range, 0.95);
      const bx = cx + R * dist * Math.cos(angle);
      const by = cy - R * dist * Math.sin(angle);
      const isLocked = t.id === lockedTarget;
      const color = isLocked ? C.red : C.green;

      // Debug log (only first target to avoid spam)
      if (t === targets[0]) {
        console.log("[RADAR] Target:", t.id, "dist:", t.distance.toFixed(2), "km, angle:", (angle * 180 / Math.PI).toFixed(1), "deg, sources:", t.sources.join("+"));
      }

      // Blip glow
      ctx.beginPath();
      ctx.arc(bx, by, isLocked ? 7 : 5, 0, 2 * Math.PI);
      ctx.fillStyle = color + "33";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bx, by, isLocked ? 4 : 3, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.shadowBlur = 0;

      // Lock reticle
      if (isLocked) {
        const s = 10;
        ctx.strokeStyle = C.red;
        ctx.lineWidth = 1.5;
        [[bx - s, by - s, bx - s + 5, by - s], [bx + s - 5, by - s, bx + s, by - s],
         [bx - s, by + s, bx - s + 5, by + s], [bx + s - 5, by + s, bx + s, by + s],
         [bx - s, by - s, bx - s, by - s + 5], [bx + s, by - s, bx + s, by - s + 5],
         [bx - s, by + s - 5, bx - s, by + s], [bx + s, by + s - 5, bx + s, by + s]
        ].forEach(([x1, y1, x2, y2]) => {
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        });
      }

      // Label
      ctx.fillStyle = color;
      ctx.font = "8px monospace";
      ctx.fillText(t.id.replace("DRONE_", "D"), bx + 6, by - 4);
    });

    // Centre dot
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, 2 * Math.PI);
    ctx.fillStyle = C.cyan;
    ctx.shadowColor = C.cyan;
    ctx.shadowBlur = 10;
    ctx.fill();
    ctx.shadowBlur = 0;
  }, [radar, targets, lockedTarget]);

  const statusColor = radar.status === "ACTIVE" ? "#4ade80" : radar.status === "SCANNING" ? "#fbbf24" : "#ef4444";

  return (
    <div style={{ background: "var(--ad-panel)", border: `1px solid var(--ad-border)`, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ padding: "8px 14px", borderBottom: `1px solid var(--ad-border)`, background: "var(--ad-header-bg)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: statusColor, boxShadow: `0 0 6px ${statusColor}` }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "var(--ad-text)", letterSpacing: "1px", fontFamily: "'Inter', system-ui" }}>RADAR MONITORING</span>
        <span style={{ marginLeft: "auto", fontSize: 10, color: statusColor, fontWeight: 700 }}>{radar.status}</span>
      </div>
      <div style={{ display: "flex", gap: 12, padding: "6px 14px", borderBottom: `1px solid var(--ad-border)`, flexShrink: 0 }}>
        {[
          ["RANGE",   `${radar.range} km`],
          ["OBJECTS", String(targets.length)],
          ["SWEEP",   `${radar.sweepAngle}°`],
          ["LOCKED",  lockedTarget ? "1" : "0"],
        ].map(([l, v]) => (
          <div key={l} style={{ textAlign: "center" }}>
            <div style={{ fontSize: 9, color: "var(--ad-text-muted)", letterSpacing: "0.5px" }}>{l}</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: l === "LOCKED" && lockedTarget ? "#ef4444" : "var(--ad-accent)" }}>{v}</div>
          </div>
        ))}
      </div>
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 8 }}>
        <canvas ref={canvasRef} width={260} height={260} style={{ borderRadius: "50%", border: `1px solid ${C.border}` }} />
      </div>
    </div>
  );
}
