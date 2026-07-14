import { useEffect, useRef, useState, memo } from "react";
import Card from "../ui/Card";
import { useTheme } from "../../context/ThemeContext";
import type { SignalData } from "../../types/signalAnalyzer";

// -----------------------------------------------------------------------------
// BandwidthScale
// -----------------------------------------------------------------------------
function BandwidthScale({
  width,
  height,
  centerFrequency,
  span,
}: {
  width: number;
  height: number;
  centerFrequency: number;
  span: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.width = Math.max(1, Math.floor(width));
    canvas.height = Math.max(1, Math.floor(height));

    ctx.fillStyle = "#1a1a1a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#ffffff";
    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.textAlign = "center";
    
    // Dynamic frequency calculation
    const startFrequency = centerFrequency - span / 2;
    const step = span / 8;
    
    // Draw frequency labels
    ctx.fillText(`${startFrequency.toFixed(3).replace(/\.?0+$/, "")} MHz`, 40, canvas.height - 5);
    for (let i = 1; i <= 7; i++) {
      const freq = startFrequency + step * i;
      const x = 40 + ((canvas.width - 50) / 8) * i;
      ctx.fillText(`${freq.toFixed(3).replace(/\.?0+$/, "")} MHz`, x, canvas.height - 5);
    }
    const endFrequency = centerFrequency + span / 2;
    ctx.fillText(`${endFrequency.toFixed(3).replace(/\.?0+$/, "")} MHz`, canvas.width - 10, canvas.height - 5);
    
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 8; i++) {
      const x = 40 + ((canvas.width - 50) / 8) * i;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 3);
      ctx.stroke();
    }
  }, [width, height, centerFrequency, span]);

  return <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />;
}

// -----------------------------------------------------------------------------
// FrequencyPowerCard
// -----------------------------------------------------------------------------
function FrequencyPowerCard({
  spectrum,
  powerRange,
  centerFrequency,
  span,
}: {
  spectrum: SignalData | null;
  powerRange: { min: number; max: number };
  centerFrequency: number;
  span: number;
}) {
  const { theme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      setDimensions({
        width: entry.contentRect.width,
        height: entry.contentRect.height - 30,
      });
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (dimensions.width === 0 || dimensions.height === 0) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.width = Math.max(1, Math.floor(dimensions.width));
    canvas.height = Math.max(1, Math.floor(dimensions.height));

    ctx.fillStyle = "#0a0a0a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Always draw vertical scale labels
    ctx.strokeStyle = "#333333";
    ctx.lineWidth = 1;
    const padding = 15; // Add padding for labels
    const plotHeight = canvas.height - (padding * 2);
    for (let i = 0; i <= 6; i++) {
      const y = padding + (plotHeight / 6) * i;
      ctx.beginPath();
      ctx.moveTo(40, y);
      ctx.lineTo(canvas.width - 10, y);
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
      const p = powerRange.min + (powerRange.max - powerRange.min) * (1 - i / 6);
      ctx.fillText(`${p.toFixed(0)} dB`, 2, y + 3);
    }
    for (let i = 0; i <= 8; i++) {
      const x = 40 + ((canvas.width - 50) / 8) * i;
      ctx.beginPath();
      ctx.moveTo(x, padding);
      ctx.lineTo(x, canvas.height - padding);
      ctx.stroke();
    }

    // Draw spectrum data only if it exists
    if (spectrum) {
      ctx.strokeStyle = "#ffff00";
      ctx.lineWidth = 2;
      ctx.beginPath();
      spectrum.power.forEach((p, idx) => {
        const x = 40 + (idx / (spectrum.power.length - 1)) * (canvas.width - 50);
        const y = padding + ((p - powerRange.min) / (powerRange.max - powerRange.min)) * plotHeight;
        if (idx === 0) ctx.moveTo(x, canvas.height - y);
        else ctx.lineTo(x, canvas.height - y);
      });
      ctx.stroke();
    }
  }, [dimensions, theme, spectrum, powerRange.min, powerRange.max]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: theme.spacing.sm, height: "100%", minHeight: 0 }}>
      <div style={{ fontWeight: 800, color: theme.colors.primary, fontSize: "0.95em" }}>Power vs Frequency</div>
      <div style={{ width: "100%", height: 340, display: "flex", flexDirection: "column", minHeight: 0 }}>
        <div ref={containerRef} style={{ width: "100%", flex: 1, minHeight: 0 }}>
          <canvas
            ref={canvasRef}
            style={{
              width: "100%",
              height: "100%",
              background: "#0a0a0a",
              borderRadius: theme.radius.sm,
              border: `1px solid ${theme.colors.border}`,
              display: "block",
            }}
          />
        </div>
        <div style={{ height: 30, width: "100%" }}>
          <BandwidthScale width={dimensions.width} height={30} centerFrequency={centerFrequency} span={span} />
        </div>
      </div>
    </div>
  );
}

export default memo(FrequencyPowerCard);