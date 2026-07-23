import { useEffect, useRef, useState, useMemo } from "react";
import Card from "../ui/Card";
import { useTheme } from "../../context/ThemeContext";
import { DisplayScale, AXIS_STYLE, calculatePlotDimensions } from "../../modules/signal-analyzer/constants/powerScale";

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

    const { leftMargin, plotWidth } = calculatePlotDimensions(canvas.width, canvas.height);

    ctx.fillStyle = AXIS_STYLE.PLOT_BACKGROUND;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = AXIS_STYLE.TEXT_COLOR;
    ctx.font = `${AXIS_STYLE.FONT_SIZE} ${AXIS_STYLE.FONT_FAMILY}`;
    ctx.textAlign = "center";

    // Dynamic frequency calculation
    const startFrequency = centerFrequency - span / 2;
    const step = span / 8;

    // Draw frequency labels
    ctx.fillText(`${startFrequency.toFixed(3).replace(/\.?0+$/, "")} MHz`, leftMargin, canvas.height - 5);
    for (let i = 1; i <= 7; i++) {
      const freq = startFrequency + step * i;
      const x = leftMargin + (plotWidth / 8) * i;
      ctx.fillText(`${freq.toFixed(3).replace(/\.?0+$/, "")} MHz`, x, canvas.height - 5);
    }
    const endFrequency = centerFrequency + span / 2;
    ctx.fillText(`${endFrequency.toFixed(3).replace(/\.?0+$/, "")} MHz`, leftMargin + plotWidth, canvas.height - 5);

    ctx.strokeStyle = AXIS_STYLE.TICK_COLOR;
    ctx.lineWidth = 1;
    for (let i = 0; i <= 8; i++) {
      const x = leftMargin + (plotWidth / 8) * i;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 3);
      ctx.stroke();
    }
  }, [width, height, centerFrequency, span]);

  return <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />;
}

// -----------------------------------------------------------------------------
// WaterfallCard
// -----------------------------------------------------------------------------
export default function WaterfallCard({
  rows,
  refLevel,
  displayRange,
  centerFrequency,
  span,
  brightnessDb = 0.0,
  contrast = 1.0,
  gamma = 1.3,
}: {
  rows: number[][];
  refLevel: number;
  displayRange: number;
  centerFrequency: number;
  span: number;
  brightnessDb?: number;
  contrast?: number;
  gamma?: number;
}) {
  const { theme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });

  const padding = 15;
  const { leftMargin, plotWidth, plotHeight, leftColorBarX, rightColorBarX, colorBarWidth } = calculatePlotDimensions(dimensions.width, dimensions.height, padding);

  const displayScale = useMemo(() => {
    return new DisplayScale(
      refLevel,
      displayRange,
      centerFrequency,
      span,
      leftMargin,
      plotWidth,
      padding,
      plotHeight
    );
  }, [refLevel, displayRange, centerFrequency, span, leftMargin, plotWidth, padding, plotHeight]);

  // Refs to allow the high-frequency mousemove event listener to access properties without React re-renders
  const rowsRef = useRef(rows);
  const displayScaleRef = useRef(displayScale);

  useEffect(() => {
    rowsRef.current = rows;
    displayScaleRef.current = displayScale;
  }, [rows, displayScale]);

  const tooltipRef = useRef<HTMLDivElement>(null);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const overlay = overlayCanvasRef.current;
    if (!overlay) return;
    const ctx = overlay.getContext("2d");
    const tooltip = tooltipRef.current;
    if (!ctx) return;

    const rect = overlay.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * overlay.width;
    const y = ((e.clientY - rect.top) / rect.height) * overlay.height;

    ctx.clearRect(0, 0, overlay.width, overlay.height);

    const ds = displayScaleRef.current;
    if (
      x >= ds.frequencyScale.leftMargin &&
      x <= ds.frequencyScale.leftMargin + ds.frequencyScale.plotWidth &&
      y >= ds.powerScale.padding &&
      y <= ds.powerScale.padding + ds.powerScale.plotHeight
    ) {
      const activeRows = rowsRef.current;

      if (activeRows.length === 0) {
        if (tooltip) tooltip.style.display = "none";
        return;
      }

      // Snapping frequency from X position
      const cursorFreq = ds.frequencyScale.xToFrequency(x);

      // Map mouse Y coordinate to the corresponding historical row index (1:1 direct pixel mapping)
      const yRelative = y - ds.powerScale.padding;
      const rowIndex = Math.floor(yRelative);
      const rowCount = activeRows.length;

      if (rowIndex >= rowCount) {
        if (tooltip) tooltip.style.display = "none";
        return;
      }
      const row = activeRows[rowIndex] ?? [];

      // Look up the exact power stored in this row's corresponding bin
      let cursorPower = ds.powerScale.minPower;
      if (row.length > 0) {
        const binIdx = Math.min(row.length - 1, Math.floor(((x - ds.frequencyScale.leftMargin) / ds.frequencyScale.plotWidth) * (row.length - 1)));
        cursorPower = row[binIdx];
      }

      // Draw vertical crosshair guide line
      ctx.strokeStyle = "rgba(200, 200, 200, 0.4)";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(x, ds.powerScale.padding);
      ctx.lineTo(x, ds.powerScale.padding + ds.powerScale.plotHeight);
      ctx.stroke();

      // Draw horizontal guide line
      ctx.beginPath();
      ctx.moveTo(ds.frequencyScale.leftMargin, y);
      ctx.lineTo(ds.frequencyScale.leftMargin + ds.frequencyScale.plotWidth, y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Tooltip drawing
      if (tooltip) {
        tooltip.innerHTML = `
          <div style="font-weight: 500; font-size: 14px; color: #ffffff; white-space: nowrap;">${cursorFreq.toFixed(6)} MHz</div>
          <div style="font-weight: 500; font-size: 13px; color: #a3a3a3; white-space: nowrap; margin-top: 2px;">${cursorPower.toFixed(1)} dBm</div>
        `;
        tooltip.style.display = "block";

        const containerX = e.clientX - rect.left;
        const containerY = e.clientY - rect.top;

        // Position offset: 16px away from cursor
        const offset = 16;
        const boxWidth = 160;
        const boxHeight = 48;

        let boxX = containerX + offset;
        let boxY = containerY - boxHeight - offset;

        if (boxX + boxWidth > rect.width) {
          boxX = containerX - boxWidth - offset;
        }
        if (boxY < 0) {
          boxY = containerY + offset;
        }
        if (boxX < 0) {
          boxX = 0;
        }
        if (boxY + boxHeight > rect.height) {
          boxY = rect.height - boxHeight;
        }

        tooltip.style.transform = `translate3d(${boxX}px, ${boxY}px, 0)`;
      }
    } else {
      if (tooltip) tooltip.style.display = "none";
    }
  };

  const handleMouseEnter = (e: React.MouseEvent<HTMLCanvasElement>) => {
    handleMouseMove(e);
  };

  const handleMouseLeave = () => {
    const overlay = overlayCanvasRef.current;
    if (!overlay) return;
    const ctx = overlay.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, overlay.width, overlay.height);

    const tooltip = tooltipRef.current;
    if (tooltip) {
      tooltip.style.display = "none";
    }
  };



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

    const overlay = overlayCanvasRef.current;
    if (overlay) {
      overlay.width = canvas.width;
      overlay.height = canvas.height;
    }

    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);



    if (rows.length > 0) {
      console.log("[WaterfallDebug]", {
        rowsLength: rows.length,
        fftFrameLength: rows[0] ? rows[0].length : 0,
        minPower: displayScale.powerScale.minPower,
        maxPower: displayScale.powerScale.maxPower,
        first10FFTValues: rows[0] ? rows[0].slice(0, 10) : []
      });
    }

    if (rows.length > 0) {
      const plotWidth = Math.floor(displayScale.frequencyScale.plotWidth);
      const plotHeight = Math.floor(displayScale.powerScale.plotHeight);
      const leftMargin = Math.floor(displayScale.frequencyScale.leftMargin);
      const paddingVal = Math.floor(displayScale.powerScale.padding);

      const image = ctx.createImageData(plotWidth, plotHeight);
      const rowCount = rows.length;
      const drawHeight = Math.min(plotHeight, rowCount);

      // Loop up to drawHeight; remaining bottom area of image remains unwritten (transparent/black)
      for (let y = 0; y < drawHeight; y++) {
        // rows[0] is the newest frame, drawn at y = 0
        // rows[y] is drawn at y, scrolling older rows downwards
        const row = rows[y] ?? [];
        for (let x = 0; x < plotWidth; x++) {
          const idx = Math.min(row.length - 1, Math.floor((x / plotWidth) * row.length));
          const intensity = row[idx] ?? displayScale.powerScale.minPower;

          // Resolve visual color directly from DisplayScale refined waterfall mapper
          const [r, g, b] = displayScale.powerScale.waterfallPowerToColor(
            intensity,
            brightnessDb,
            contrast,
            gamma
          );

          const off = (y * plotWidth + x) * 4;
          image.data[off] = r;
          image.data[off + 1] = g;
          image.data[off + 2] = b;
          image.data[off + 3] = 255;
        }
      }
      ctx.putImageData(image, leftMargin, paddingVal);
    }

    // Shared color scale drawing function for rendering symmetrical scales
    const drawColorScale = (barX: number, alignLeft: boolean) => {
      const barY = displayScale.powerScale.padding;
      const barHeight = displayScale.powerScale.plotHeight;

      // Draw the color bar
      for (let yOffset = 0; yOffset < barHeight; yOffset++) {
        const normY = yOffset / Math.max(1, barHeight - 1);
        const dbm = displayScale.powerScale.maxPower - normY * displayScale.powerScale.displayRange;

        const [r, g, b] = displayScale.powerScale.waterfallPowerToColor(
          dbm,
          brightnessDb,
          contrast,
          gamma
        );
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(barX, barY + yOffset, colorBarWidth, 1);
      }

      // Draw color bar border
      ctx.strokeStyle = "#444444";
      ctx.lineWidth = 1;
      ctx.strokeRect(barX, barY, colorBarWidth, barHeight);

      // Draw dBm labels aligned with normalization
      ctx.fillStyle = AXIS_STYLE.TEXT_COLOR;
      ctx.font = `${AXIS_STYLE.FONT_SIZE} ${AXIS_STYLE.FONT_FAMILY}`;

      const gridTicks = displayScale.powerScale.ticks;

      if (alignLeft) {
        // Draw to the left of the left color bar
        ctx.textAlign = "right";
        gridTicks.forEach((tickPower) => {
          const y = displayScale.powerScale.powerToY(tickPower);
          ctx.fillText(`${tickPower} dBm`, barX - 8, y + 3);
        });
      } else {
        // Draw to the right of the right color bar
        ctx.textAlign = "left";
        gridTicks.forEach((tickPower) => {
          const y = displayScale.powerScale.powerToY(tickPower);
          ctx.fillText(`${tickPower} dBm`, barX + colorBarWidth + 8, y + 3);
        });
      }
    };

    // Draw Left Color Scale
    drawColorScale(leftColorBarX, true);

    // Draw Right Color Scale
    drawColorScale(rightColorBarX, false);
  }, [dimensions, theme, rows, displayScale, brightnessDb, contrast, gamma]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: theme.spacing.sm, height: "100%", minHeight: 0 }}>
      <div style={{ fontWeight: 800, color: theme.colors.primary, fontSize: "0.95em" }}>Waterfall</div>
      <div style={{ width: "100%", height: 340, display: "flex", flexDirection: "column", minHeight: 0 }}>
        <div ref={containerRef} style={{ width: "100%", flex: 1, minHeight: 0, position: "relative" }}>
          <canvas
            ref={canvasRef}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              height: "100%",
              background: "#000000",
              borderRadius: theme.radius.sm,
              border: `1px solid ${theme.colors.border}`,
              display: "block",
            }}
          />
          <canvas
            ref={overlayCanvasRef}
            onMouseEnter={handleMouseEnter}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              height: "100%",
              display: "block",
              cursor: "crosshair",
              zIndex: 5,
            }}
          />
          <div
            ref={tooltipRef}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              background: "rgba(20, 20, 20, 0.92)",
              border: "1px solid rgba(255, 255, 255, 0.18)",
              borderRadius: "6px",
              padding: "8px 12px",
              pointerEvents: "none",
              display: "none",
              zIndex: 10,
              fontFamily: "monospace",
              minWidth: "150px",
              maxWidth: "220px",
              boxShadow: "0 3px 10px rgba(0, 0, 0, 0.45)",
              lineHeight: 1.4,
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