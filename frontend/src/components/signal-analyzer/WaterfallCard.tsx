import { useEffect, useRef, useState } from "react";
import Card from "../ui/Card";
import { useTheme } from "../../context/ThemeContext";

// -----------------------------------------------------------------------------
// BandwidthScale (local — same as FrequencyPowerCard)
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

    const gap = 10; // Gap between waterfall and color scale
    const barWidth = 20; // Color scale bar width
    const labelWidth = 40; // Space for power labels
    const availableWidth = canvas.width - 40 - barWidth - gap - labelWidth; // Available width for frequency scale

    // Dynamic frequency calculation
    const startFrequency = centerFrequency - span / 2;
    const step = span / 8;

    // Draw frequency labels
    ctx.fillText(`${startFrequency.toFixed(3).replace(/\.?0+$/, "")} MHz`, 40, canvas.height - 5);
    for (let i = 1; i <= 7; i++) {
      const freq = startFrequency + step * i;
      const x = 40 + (availableWidth / 8) * i;
      ctx.fillText(`${freq.toFixed(3).replace(/\.?0+$/, "")} MHz`, x, canvas.height - 5);
    }
    const endFrequency = centerFrequency + span / 2;
    ctx.fillText(`${endFrequency.toFixed(3).replace(/\.?0+$/, "")} MHz`, 40 + availableWidth, canvas.height - 5);

    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 8; i++) {
      const x = 40 + (availableWidth / 8) * i;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 3);
      ctx.stroke();
    }
  }, [width, height, centerFrequency, span]);

  return <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />;
}

// -----------------------------------------------------------------------------
// Color mapping helper
// -----------------------------------------------------------------------------
const mapPowerToColor = (
  power: number,
  powerRange: { min: number; max: number },
): [number, number, number] => {
  const normalized = Math.max(0, Math.min(1, (power - powerRange.min) / (powerRange.max - powerRange.min)));
  let r = 0, g = 0, b = 0;
  if (normalized < 0.15) {
    const t = normalized / 0.15;
    b = Math.floor(10 + t * 40);
  } else if (normalized < 0.3) {
    const t = (normalized - 0.15) / 0.15;
    b = Math.floor(50 + t * 100);
  } else if (normalized < 0.5) {
    const t = (normalized - 0.3) / 0.2;
    g = Math.floor(t * 150);
    b = Math.floor(150 + t * 105);
  } else if (normalized < 0.7) {
    const t = (normalized - 0.5) / 0.2;
    r = Math.floor(t * 255);
    g = Math.floor(150 + t * 105);
    b = Math.floor(255 - t * 255);
  } else {
    const t = (normalized - 0.7) / 0.3;
    r = 255;
    g = Math.floor(255 - t * 200);
  }
  return [r, g, b];
};

// -----------------------------------------------------------------------------
// WaterfallCard
// -----------------------------------------------------------------------------
export default function WaterfallCard({
  rows,
  powerRange,
  centerFrequency,
  span,
}: {
  rows: number[][];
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
        width: entry.contentRect.width - 60, // Subtract space for vertical labels and power scale values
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

    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw time axis labels (vertical - 0s to 60s from bottom to top)
    ctx.fillStyle = "#ffffff";
    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    const padding = 15; // Add padding for labels
    const plotHeight = canvas.height - (padding * 2);
    for (let i = 0; i <= 6; i++) {
      const y = padding + (plotHeight / 6) * i;
      const time = 60 - (i * 10); // 0s at bottom, 60s at top
      ctx.fillText(`${time}s`, 2, y + 3);
    }

    if (rows.length === 0) return;

    const image = ctx.createImageData(canvas.width, canvas.height);
    const rowCount = rows.length;
    const barWidth = 20;
    const gap = 10; // Gap between waterfall and color scale
    const labelWidth = 40; // Space for power labels
    const plotWidth = canvas.width - 40 - barWidth - gap - labelWidth; // Account for color scale bar, gap, and labels
    for (let y = 0; y < canvas.height; y++) {
      const rowIndex = Math.min(rowCount - 1, Math.floor((y / canvas.height) * rowCount));
      const row = rows[rowIndex] ?? rows[rowCount - 1] ?? [];
      for (let x = 40; x < canvas.width - barWidth - gap - labelWidth; x++) { // Stop before gap, color scale bar, and labels
        const idx = Math.min(row.length - 1, Math.floor(((x - 40) / plotWidth) * row.length));
        const intensity = row[idx] ?? powerRange.min;
        const [r, g, b] = mapPowerToColor(intensity, powerRange);
        const off = (y * canvas.width + x) * 4;
        image.data[off] = r;
        image.data[off + 1] = g;
        image.data[off + 2] = b;
        image.data[off + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);

    // Redraw time axis labels on top of waterfall data to ensure visibility
    ctx.fillStyle = "#ffffff";
    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    // Redraw time axis labels on left side
    for (let i = 0; i <= 6; i++) {
      const y = padding + (plotHeight / 6) * i;
      const time = 60 - (i * 10); // 0s at bottom, 60s at top
      ctx.fillText(`${time}s`, 2, y + 3);
    }

    // Draw continuous vertical color bar on right side
    const barHeight = canvas.height; // Full canvas height
    const barX = canvas.width - barWidth - labelWidth; // Position to account for labels
    const barY = 0; // Start from top

    // Draw continuous vertical gradient bar
    const gradient = ctx.createLinearGradient(0, barY, 0, barY + barHeight);

    // Add color stops for the gradient
    gradient.addColorStop(0, `rgb(${mapPowerToColor(powerRange.max, powerRange).join(',')})`); // Top (max power)
    gradient.addColorStop(0.15, `rgb(${mapPowerToColor(powerRange.max - (powerRange.max - powerRange.min) * 0.15, powerRange).join(',')})`);
    gradient.addColorStop(0.3, `rgb(${mapPowerToColor(powerRange.max - (powerRange.max - powerRange.min) * 0.3, powerRange).join(',')})`);
    gradient.addColorStop(0.5, `rgb(${mapPowerToColor(powerRange.max - (powerRange.max - powerRange.min) * 0.5, powerRange).join(',')})`);
    gradient.addColorStop(0.7, `rgb(${mapPowerToColor(powerRange.max - (powerRange.max - powerRange.min) * 0.7, powerRange).join(',')})`);
    gradient.addColorStop(0.85, `rgb(${mapPowerToColor(powerRange.max - (powerRange.max - powerRange.min) * 0.85, powerRange).join(',')})`);
    gradient.addColorStop(1, `rgb(${mapPowerToColor(powerRange.min, powerRange).join(',')})`); // Bottom (min power)

    // Fill the bar with gradient
    ctx.fillStyle = gradient;
    ctx.fillRect(barX, barY, barWidth, barHeight);

    // Draw border around the bar
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1;
    ctx.strokeRect(barX, barY, barWidth, barHeight);

    // Draw power labels to the right of the bar
    ctx.fillStyle = "#ffffff";
    ctx.font = "9px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.textAlign = "left";

    for (let i = 0; i <= 6; i++) {
      const y = padding + (plotHeight / 6) * i; // Use plotHeight for label positioning
      const p = powerRange.min + (powerRange.max - powerRange.min) * (1 - i / 6);
      ctx.fillText(`${p.toFixed(0)} dB`, barX + barWidth + 3, y + 3); // Add 'dB' text at the end
    }
  }, [dimensions, theme, rows, powerRange]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: theme.spacing.sm, height: "100%", minHeight: 0 }}>
      <div style={{ fontWeight: 800, color: theme.colors.primary, fontSize: "0.95em" }}>Waterfall</div>
      <div style={{ width: "100%", height: 340, display: "flex", flexDirection: "column", minHeight: 0 }}>
        <div ref={containerRef} style={{ width: "100%", flex: 1, minHeight: 0 }}>
          <canvas
            ref={canvasRef}
            style={{
              width: "100%",
              height: "100%",
              background: "#000000",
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