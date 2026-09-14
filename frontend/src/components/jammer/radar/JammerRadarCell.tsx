/**
 * JammerRadarCell — Individual radar scope within the multi-radar grid
 * 
 * ✓ Independent canvas rendering per radar
 * ✓ Self-contained RAF animation loop
 * ✓ Range ring configuration
 * ✓ Target blip rendering
 * ✓ Header with radar metadata
 * ✓ Performance: React.memo to prevent grid re-renders
 * ✓ Jammer theme integration
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { JammerTelemetry } from "../../../hooks/jammer/useJammerWebSocket";
import { useJammerTheme } from "../../../context/JammerThemeContext";

interface JammerRadarCellProps {
  radarId: string;
  radarName: string;
  radarColor: string;
  telemetry: JammerTelemetry | null;
  isDark: boolean;
  style?: React.CSSProperties;
}

const SWEEP_DEG_PER_MS = 360 / 4000; // 4 second full rotation

const JammerRadarCellInner = React.forwardRef<HTMLDivElement, JammerRadarCellProps>(
  function JammerRadarCellInner(
    { radarId, radarName, radarColor, telemetry, isDark, style },
    ref
  ) {
    const { t, mode } = useJammerTheme();
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const wrapRef = useRef<HTMLDivElement>(null);
    const rafRef = useRef<number | null>(null);
    const sweepRef = useRef(0);
    const lastTsRef = useRef<number | null>(null);
    const threatsRef = useRef<any[]>([]);

    const [canvasSize, setCanvasSize] = useState({ w: 200, h: 200 });

    // Theme colors
    const GREEN = t.green;
    const ORANGE = t.orange;
    const RED = t.red;
    const MUTED = t.muted;
    const ACCENT = t.accent;

    const threatColors: Record<string, string> = {
      LOW: GREEN,
      MEDIUM: ORANGE,
      HIGH: RED,
    };

    // Update threats ref when telemetry changes
    useEffect(() => {
      threatsRef.current = telemetry?.threats ?? [];
    }, [telemetry]);

    // ResizeObserver for responsive sizing
    useEffect(() => {
      const wrap = wrapRef.current;
      if (!wrap) return;

      const ro = new ResizeObserver(() => {
        const s = Math.min(wrap.clientWidth, wrap.clientHeight);
        if (s > 0) setCanvasSize({ w: s, h: s });
      });

      ro.observe(wrap);
      const s = Math.min(wrap.clientWidth, wrap.clientHeight);
      if (s > 0) setCanvasSize({ w: s, h: s });

      return () => ro.disconnect();
    }, []);

    // Main rAF animation loop
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const loop = (ts: number) => {
        if (lastTsRef.current === null) lastTsRef.current = ts;
        const dt = ts - lastTsRef.current;
        lastTsRef.current = ts;

        sweepRef.current = (sweepRef.current + SWEEP_DEG_PER_MS * dt) % 360;

        const ctx = canvas.getContext("2d");
        if (ctx) {
          drawRadarScope(ctx, canvas.width, canvas.height, sweepRef.current, threatsRef.current, t, threatColors);
        }

        rafRef.current = requestAnimationFrame(loop);
      };

      rafRef.current = requestAnimationFrame(loop);
      return () => {
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
      };
    }, [t, threatColors]);

    // Compute header stats
    const stats = useMemo(() => {
      const threats = telemetry?.threats ?? [];
      const critCount = threats.filter((t) => t.threat_level === "HIGH").length;
      const medCount = threats.filter((t) => t.threat_level === "MEDIUM").length;
      const lowCount = threats.filter((t) => t.threat_level === "LOW").length;

      return {
        total: threats.length,
        critical: critCount,
        medium: medCount,
        low: lowCount,
      };
    }, [telemetry]);

    const containerStyle: React.CSSProperties = {
      display: "flex",
      flexDirection: "column",
      background: t.panel,
      border: `2px solid ${radarColor}60`,
      borderRadius: 8,
      overflow: "hidden",
      boxShadow: `inset 0 0 12px ${radarColor}15, 0 0 16px ${radarColor}08`,
      height: "100%",
      ...style,
    };

    const headerStyle: React.CSSProperties = {
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      padding: "6px 10px",
      borderBottom: `1px solid ${radarColor}40`,
      background: `linear-gradient(90deg, ${radarColor}08 0%, transparent 100%)`,
      flexShrink: 0,
    };

    const titleStyle: React.CSSProperties = {
      display: "flex",
      alignItems: "center",
      gap: 6,
    };

    const dotStyle: React.CSSProperties = {
      width: 5,
      height: 5,
      borderRadius: "50%",
      background: radarColor,
      boxShadow: `0 0 6px ${radarColor}`,
      flexShrink: 0,
    };

    const titleTextStyle: React.CSSProperties = {
      fontSize: 10,
      fontWeight: 700,
      color: t.text,
      letterSpacing: "0.6px",
    };

    const statsStyle: React.CSSProperties = {
      display: "flex",
      gap: 8,
      marginLeft: "auto",
      fontSize: 8,
      fontFamily: "monospace",
    };

    const statItemStyle = (color: string): React.CSSProperties => ({
      display: "flex",
      alignItems: "center",
      gap: 3,
      color,
    });

    const canvasContainerStyle: React.CSSProperties = {
      flex: 1,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      minHeight: 0,
      overflow: "hidden",
      padding: 4,
    };

    const canvasStyle: React.CSSProperties = {
      width: "100%",
      height: "100%",
      cursor: "crosshair",
      display: "block",
      borderRadius: "50%",
    };

    return (
      <div ref={ref} style={containerStyle}>
        {/* Header */}
        <div style={headerStyle}>
          <div style={titleStyle}>
            <div style={dotStyle} />
            <span style={titleTextStyle}>{radarName}</span>
          </div>

          {/* Stats */}
          <div style={statsStyle}>
            <div style={statItemStyle(ACCENT)}>
              <span>T:</span>
              <span>{stats.total}</span>
            </div>
            {stats.critical > 0 && (
              <div style={statItemStyle(RED)}>
                <span>H:</span>
                <span>{stats.critical}</span>
              </div>
            )}
            {stats.medium > 0 && (
              <div style={statItemStyle(ORANGE)}>
                <span>M:</span>
                <span>{stats.medium}</span>
              </div>
            )}
            <div style={statItemStyle(MUTED)}>
              <span>{radarId}</span>
            </div>
          </div>
        </div>

        {/* Canvas wrapper */}
        <div ref={wrapRef} style={canvasContainerStyle}>
          <canvas
            ref={canvasRef}
            width={canvasSize.w}
            height={canvasSize.h}
            style={canvasStyle}
          />
        </div>
      </div>
    );
  }
);

JammerRadarCellInner.displayName = "JammerRadarCell";

export default React.memo(JammerRadarCellInner);

// Canvas drawing function
function drawRadarScope(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  sweepDeg: number,
  threats: any[],
  t: any,
  threatColors: Record<string, string>
) {
  const W = width;
  const H = height;
  const cx = W / 2;
  const cy = H / 2;
  const r = Math.min(W, H) * 0.44;

  // Background radial gradient
  const bgGradient = ctx.createRadialGradient(cx, cy, r * 0.12, cx, cy, r);
  bgGradient.addColorStop(0, t.radarBg0);
  bgGradient.addColorStop(0.65, t.radarBg65);
  bgGradient.addColorStop(1, t.radarBg100);
  ctx.fillStyle = bgGradient;
  ctx.fillRect(0, 0, W, H);

  // Range rings
  [0.25, 0.5, 0.75, 1].forEach((fraction, index) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r * fraction, 0, Math.PI * 2);
    ctx.strokeStyle = index === 3 ? t.radarRingStrong : t.radarRing;
    ctx.lineWidth = index === 3 ? 1.5 : 1;
    ctx.stroke();
  });

  // Crosshair
  ctx.strokeStyle = t.radarCrosshair;
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 6]);
  ctx.beginPath();
  ctx.moveTo(cx - r, cy);
  ctx.lineTo(cx + r, cy);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx, cy + r);
  ctx.stroke();
  ctx.setLineDash([]);

  // Diagonal lines
  ctx.strokeStyle = t.radarDiag;
  const d = r * 0.707;
  ctx.beginPath();
  ctx.moveTo(cx - d, cy - d);
  ctx.lineTo(cx + d, cy + d);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + d, cy - d);
  ctx.lineTo(cx - d, cy + d);
  ctx.stroke();

  // Sweep trail
  const sweep = (sweepDeg * Math.PI) / 180;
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
  ctx.strokeStyle = t.radarSweep;
  ctx.lineWidth = 2;
  ctx.shadowBlur = 10;
  ctx.shadowColor = t.radarSweepShadow;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.restore();

  // Center dot
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fillStyle = t.radarCenter;
  ctx.shadowBlur = 8;
  ctx.shadowColor = t.radarCenterShadow;
  ctx.fill();
  ctx.shadowBlur = 0;

  // Range labels
  ctx.fillStyle = t.radarLabel;
  ctx.font = "7px monospace";
  ctx.textAlign = "center";
  ["5km", "10km", "15km", "20km"].forEach((label, index) => {
    const ry = cy - r * (index + 1) * 0.25;
    ctx.fillText(label, cx + 4, ry - 3);
  });

  // Threat blips
  threats.forEach((threat) => {
    const angle = (threat.angle * Math.PI) / 180;
    const distance = threat.distance * r;
    const bx = cx + Math.cos(angle) * distance;
    const by = cy + Math.sin(angle) * distance;
    const col = threatColors[threat.threat_level] ?? ORANGE;
    const pulseRing =
      threat.threat_level === "LOW"
        ? t.threatPulseLow
        : threat.threat_level === "MEDIUM"
        ? t.threatPulseMedium
        : t.threatPulseHigh;

    const pulse = 0.5 + 0.5 * Math.sin(Date.now() / 250 + threat.angle);
    ctx.beginPath();
    ctx.arc(bx, by, 5 + pulse * 2, 0, Math.PI * 2);
    ctx.strokeStyle = pulseRing;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(bx, by, 3, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.shadowBlur = 12;
    ctx.shadowColor = col;
    ctx.fill();
    ctx.shadowBlur = 0;
  });

  // Outer border
  ctx.strokeStyle = t.radarBorder;
  ctx.lineWidth = 1;
  ctx.strokeRect(0, 0, W, H);
}
