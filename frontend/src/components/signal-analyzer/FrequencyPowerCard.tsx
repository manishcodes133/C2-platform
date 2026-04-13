import { useEffect, useRef, useState } from "react";
import Card from "../ui/Card";
import { useTheme } from "../../context/ThemeContext";
import type { SignalData } from "../../types/signalAnalyzer";

// -----------------------------------------------------------------------------
// BandwidthScale
// -----------------------------------------------------------------------------
function BandwidthScale({ width, height }: { width: number; height: number }) {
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
    ctx.fillText("0 Hz", 30, canvas.height - 5);
    ctx.fillText("Nyquist", canvas.width / 2, canvas.height - 5);
    ctx.fillText("Fs/2", canvas.width - 40, canvas.height - 5);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 10; i++) {
      const x = 30 + ((canvas.width - 40) / 10) * i;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 3);
      ctx.stroke();
    }
  }, [width, height]);

  return <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />;
}

// -----------------------------------------------------------------------------
// FrequencyPowerCard
// -----------------------------------------------------------------------------
export default function FrequencyPowerCard({
  spectrum,
  powerRange,
}: {
  spectrum: SignalData | null;
  powerRange: { min: number; max: number };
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
    if (!spectrum) return;
    if (dimensions.width === 0 || dimensions.height === 0) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.width = Math.max(1, Math.floor(dimensions.width));
    canvas.height = Math.max(1, Math.floor(dimensions.height));

    ctx.fillStyle = "#0a0a0a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = "#333333";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 8; i++) {
      const y = (canvas.height / 8) * i;
      ctx.beginPath();
      ctx.moveTo(40, y);
      ctx.lineTo(canvas.width - 10, y);
      ctx.stroke();
      if (i % 2 === 0) {
        ctx.fillStyle = "#ffffff";
        ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
        const p = powerRange.min + (powerRange.max - powerRange.min) * (1 - i / 8);
        ctx.fillText(`${p.toFixed(0)} dB`, 2, y + 3);
      }
    }
    for (let i = 0; i <= 10; i++) {
      const x = 40 + ((canvas.width - 50) / 10) * i;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }

    ctx.strokeStyle = "#ffff00";
    ctx.lineWidth = 2;
    ctx.beginPath();
    spectrum.power.forEach((p, idx) => {
      const x = 40 + (idx / (spectrum.power.length - 1)) * (canvas.width - 50);
      const y = ((p - powerRange.min) / (powerRange.max - powerRange.min)) * canvas.height;
      if (idx === 0) ctx.moveTo(x, canvas.height - y);
      else ctx.lineTo(x, canvas.height - y);
    });
    ctx.stroke();
  }, [dimensions, theme, spectrum, powerRange.min, powerRange.max]);

  return (
    <Card>
      <div style={{ display: "grid", gap: theme.spacing.md }}>
        <div style={{ fontWeight: 800, color: theme.colors.primary }}>Frequency vs Power</div>
        <div style={{ width: "100%", height: 400, position: "relative" }}>
          <div ref={containerRef} style={{ width: "100%", height: "calc(100% - 30px)" }}>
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
            <BandwidthScale width={dimensions.width} height={30} />
          </div>
        </div>
      </div>
    </Card>
  );
}