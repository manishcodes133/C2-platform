/**
 * ThreatRadarPanel.tsx
 * Military tactical radar with continuous 60fps sweep animation.
 * Uses requestAnimationFrame — sweep never freezes between WS frames.
 * Fully theme-aware: dark = tactical HUD, light = aerospace console.
 * Canvas colors come from JammerThemeContext (CSS vars not accessible in canvas).
 */

import React, { useRef, useEffect } from "react";
import type { JammerTelemetry } from "../../hooks/jammer/useJammerWebSocket";
import { useJammerTheme } from "../../context/JammerThemeContext";
import "./ThreatRadarPanel.css";

interface Props { telemetry: JammerTelemetry | null; }

export default function ThreatRadarPanel({ telemetry }: Props) {
  const { t, mode } = useJammerTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef    = useRef<number>(0);
  const elapsedRef = useRef(0);

  // Destructure theme tokens for use in canvas and JSX
  const GREEN  = t.green;
  const ORANGE = t.orange;
  const RED    = t.red;
  const MUTED  = t.muted;
  const ACCENT = t.accent;

  const threatColors: Record<string, string> = {
    LOW:    GREEN,
    MEDIUM: ORANGE,
    HIGH:   RED,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const draw = () => {
      rafRef.current = requestAnimationFrame(draw);
      elapsedRef.current += 0.016;
      const elapsed = elapsedRef.current;

      const W  = canvas.width;
      const H  = canvas.height;
      const cx = W / 2;
      const cy = H / 2;
      const r  = Math.min(W, H) * 0.44;

      // Background radial gradient
      const bgGradient = ctx.createRadialGradient(cx, cy, r * 0.12, cx, cy, r);
      bgGradient.addColorStop(0,    t.radarBg0);
      bgGradient.addColorStop(0.65, t.radarBg65);
      bgGradient.addColorStop(1,    t.radarBg100);
      ctx.fillStyle = bgGradient;
      ctx.fillRect(0, 0, W, H);

      // Range rings
      [0.25, 0.5, 0.75, 1].forEach((fraction, index) => {
        ctx.beginPath();
        ctx.arc(cx, cy, r * fraction, 0, Math.PI * 2);
        ctx.strokeStyle = index === 3 ? t.radarRingStrong : t.radarRing;
        ctx.lineWidth   = index === 3 ? 1.5 : 1;
        ctx.stroke();
      });

      // Crosshair
      ctx.strokeStyle = t.radarCrosshair;
      ctx.lineWidth   = 1;
      ctx.setLineDash([3, 6]);
      ctx.beginPath(); ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r); ctx.stroke();
      ctx.setLineDash([]);

      // Diagonal lines
      ctx.strokeStyle = t.radarDiag;
      const d = r * 0.707;
      ctx.beginPath(); ctx.moveTo(cx - d, cy - d); ctx.lineTo(cx + d, cy + d); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + d, cy - d); ctx.lineTo(cx - d, cy + d); ctx.stroke();

      // Sweep trail
      const sweep   = (elapsed * 0.785) % (Math.PI * 2);
      const arcSpan = 0.75;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(sweep);
      for (let i = 0; i < 10; i++) {
        const alpha = (1 - i / 10) * 0.08;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, r, -(arcSpan * i / 10), -(arcSpan * (i + 1) / 10));
        ctx.closePath();
        ctx.fillStyle = `rgba(${t.radarSweepRgb}, ${alpha})`;
        ctx.fill();
      }
      ctx.restore();

      // Sweep line
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(sweep);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(r, 0);
      ctx.strokeStyle  = t.radarSweep;
      ctx.lineWidth    = 2;
      ctx.shadowBlur   = 10;
      ctx.shadowColor  = t.radarSweepShadow;
      ctx.stroke();
      ctx.shadowBlur   = 0;
      ctx.restore();

      // Center dot
      ctx.beginPath();
      ctx.arc(cx, cy, 3, 0, Math.PI * 2);
      ctx.fillStyle   = t.radarCenter;
      ctx.shadowBlur  = 8;
      ctx.shadowColor = t.radarCenterShadow;
      ctx.fill();
      ctx.shadowBlur  = 0;

      // Range labels
      ctx.fillStyle   = t.radarLabel;
      ctx.font        = "8px monospace";
      ctx.textAlign   = "center";
      ["5km", "10km", "15km", "20km"].forEach((label, index) => {
        const ry = cy - r * (index + 1) * 0.25;
        ctx.fillText(label, cx + 4, ry - 3);
      });

      // Threat blips
      const threats = telemetry?.threats ?? [];
      threats.forEach((threat) => {
        const angle    = (threat.angle * Math.PI) / 180;
        const distance = threat.distance * r;
        const bx       = cx + Math.cos(angle) * distance;
        const by       = cy + Math.sin(angle) * distance;
        const col      = threatColors[threat.threat_level] ?? ORANGE;
        const pulseRing =
          threat.threat_level === "LOW"    ? t.threatPulseLow :
          threat.threat_level === "MEDIUM" ? t.threatPulseMedium :
                                             t.threatPulseHigh;

        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 4 + threat.angle);
        ctx.beginPath();
        ctx.arc(bx, by, 6 + pulse * 3, 0, Math.PI * 2);
        ctx.strokeStyle = pulseRing;
        ctx.lineWidth   = 1.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(bx, by, 4, 0, Math.PI * 2);
        ctx.fillStyle   = col;
        ctx.shadowBlur  = 14;
        ctx.shadowColor = col;
        ctx.fill();
        ctx.shadowBlur  = 0;
      });

      // Outer border
      ctx.strokeStyle = t.radarBorder;
      ctx.lineWidth   = 1;
      ctx.strokeRect(0, 0, W, H);
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafRef.current);
  }, [telemetry, t]);

  // Threat counts
  const threats = telemetry?.threats ?? [];
  const threatCounts = { LOW: 0, MEDIUM: 0, HIGH: 0 };
  threats.forEach((current) => {
    if (current.threat_level in threatCounts) {
      threatCounts[current.threat_level as keyof typeof threatCounts]++;
    }
  });

  // Inject CSS custom properties for the CSS file.
  // These override the :root defaults so the canvas-wrap and legend
  // always reflect the active theme without relying on fallback values.
  const radarWrapShadow = mode === "light"
    ? "inset 0 0 16px rgba(0, 140, 255, 0.06), 0 0 0 1px rgba(0, 140, 255, 0.08)"
    : "inset 0 0 20px rgba(0, 0, 0, 0.28)";

  const panelShadow = mode === "light"
    ? "0 4px 14px rgba(15, 35, 55, 0.06), 0 0 0 1px rgba(15,35,55,0.06)"
    : t.cardShadow;

  const cssVars = {
    "--jammer-radar-panel":         mode === "light" ? "#ffffff" : t.panel,
    "--jammer-radar-panel-border":  t.panelBorder,
    "--jammer-radar-panel-shadow":  panelShadow,
    "--jammer-radar-legend-bg":     t.radarLegendBg,
    "--jammer-radar-legend-border": t.radarLegendBorder,
    "--jammer-radar-icon-bg":       t.radarIconBg,
    "--jammer-radar-icon-border":   t.radarIconBorder,
    "--jammer-radar-title":         t.radarTitle,
    "--jammer-radar-scanning":      t.radarScanning,
    "--jammer-radar-canvas-bg":     t.radarCanvasBg,
    "--j-radar-wrap-shadow":        radarWrapShadow,
    "--jammer-radar-muted":         t.muted,
    "--accent-cyan":                t.accent,
  } as React.CSSProperties;

  return (
    <div className="jammer-threat-radar-panel" style={cssVars}>
      {/* Header */}
      <div className="jammer-threat-radar-header">
        <div className="jammer-threat-radar-title-group">
          <div className="jammer-threat-radar-icon">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke={ACCENT} strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <circle cx="12" cy="12" r="5" />
              <circle cx="12" cy="12" r="1" fill={ACCENT} />
              <line x1="12" y1="12" x2="20" y2="5" />
            </svg>
          </div>
          <span className="jammer-threat-radar-title">Threat Radar</span>
        </div>
        <div className="jammer-threat-radar-scanning">
          <span className="jammer-threat-radar-scanning-led" />
          <span className="jammer-threat-radar-scanning-label">SCANNING</span>
        </div>
      </div>

      {/* Canvas */}
      <div className="jammer-threat-radar-canvas-wrap">
        <canvas
          ref={canvasRef}
          width={220}
          height={220}
          className="jammer-threat-radar-canvas"
        />
      </div>

      {/* Threat count legend */}
      <div
        className="jammer-threat-radar-legend"
        style={{
          background: t.radarLegendBg,
          border: `1px solid ${t.radarLegendBorder}`,
        }}
      >
        {([
          ["LOW",  GREEN,  threatCounts.LOW],
          ["MED",  ORANGE, threatCounts.MEDIUM],
          ["HIGH", RED,    threatCounts.HIGH],
        ] as [string, string, number][]).map(([label, col, count]) => (
          <div key={label} style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <span style={{
              width: 6, height: 6, borderRadius: "50%",
              background: col, display: "inline-block",
              boxShadow: mode === "light" ? `0 0 4px ${col}60` : `0 0 6px ${col}`,
            }} />
            <span style={{ fontSize: 8, color: col, fontWeight: 700 }}>{label}</span>
            <span style={{ fontSize: 9, color: t.text, fontWeight: 800 }}>{count}</span>
          </div>
        ))}
        <div style={{ fontSize: 8, color: MUTED }}>
          TOTAL: <span style={{ color: ACCENT, fontWeight: 700 }}>{threats.length}</span>
        </div>
      </div>
    </div>
  );
}
