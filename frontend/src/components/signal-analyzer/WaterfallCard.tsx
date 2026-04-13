import { useEffect, useRef, useState } from "react";
import Card from "../ui/Card";
import { useTheme } from "../../context/ThemeContext";

// -----------------------------------------------------------------------------
// BandwidthScale (local — same as FrequencyPowerCard)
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
}: {
  rows: number[][];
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
    if (dimensions.width === 0 || dimensions.height === 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.width = Math.max(1, Math.floor(dimensions.width));
    canvas.height = Math.max(1, Math.floor(dimensions.height));

    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (rows.length === 0) return;

    const image = ctx.createImageData(canvas.width, canvas.height);
    const rowCount = rows.length;
    for (let y = 0; y < canvas.height; y++) {
      const rowIndex = Math.min(rowCount - 1, Math.floor((y / canvas.height) * rowCount));
      const row = rows[rowIndex] ?? rows[rowCount - 1] ?? [];
      for (let x = 0; x < canvas.width; x++) {
        const idx = Math.min(row.length - 1, Math.floor((x / canvas.width) * row.length));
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
  }, [dimensions, theme, rows, powerRange]);

  return (
    <Card>
      <div style={{ display: "grid", gap: theme.spacing.md }}>
        <div style={{ fontWeight: 800, color: theme.colors.primary }}>Waterfall</div>
        <div style={{ width: "100%", height: 400, position: "relative" }}>
          <div ref={containerRef} style={{ width: "100%", height: "calc(100% - 30px)" }}>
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
            <BandwidthScale width={dimensions.width} height={30} />
          </div>
        </div>
      </div>
    </Card>
  );
}