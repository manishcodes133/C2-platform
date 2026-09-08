// import { useEffect, useRef, useState, memo, useMemo } from "react";
// import Card from "../ui/Card";
// import { useTheme } from "../../context/ThemeContext";
// import type { SignalData } from "../../types/signalAnalyzer";
// import { DisplayScale, AXIS_STYLE, calculatePlotDimensions } from "../../modules/signal-analyzer/constants/powerScale";

// // -----------------------------------------------------------------------------
// // BandwidthScale
// // -----------------------------------------------------------------------------
// function BandwidthScale({
//   width,
//   height,
//   centerFrequency,
//   span,
// }: {
//   width: number;
//   height: number;
//   centerFrequency: number;
//   span: number;
// }) {
//   const canvasRef = useRef<HTMLCanvasElement>(null);

//   useEffect(() => {
//     const canvas = canvasRef.current;
//     if (!canvas) return;
//     const ctx = canvas.getContext("2d");
//     if (!ctx) return;

//     canvas.width = Math.max(1, Math.floor(width));
//     canvas.height = Math.max(1, Math.floor(height));

//     const { leftMargin, plotWidth } = calculatePlotDimensions(canvas.width, canvas.height);

//     ctx.fillStyle = AXIS_STYLE.PLOT_BACKGROUND;
//     ctx.fillRect(0, 0, canvas.width, canvas.height);
//     ctx.fillStyle = AXIS_STYLE.TEXT_COLOR;
//     ctx.font = `${AXIS_STYLE.FONT_SIZE} ${AXIS_STYLE.FONT_FAMILY}`;
//     ctx.textAlign = "center";

//     // Dynamic frequency calculation
//     const startFrequency = centerFrequency - span / 2;
//     const step = span / 8;

//     // Draw frequency labels aligned with plot bounds
//     ctx.fillText(`${startFrequency.toFixed(3).replace(/\.?0+$/, "")} MHz`, leftMargin, canvas.height - 5);
//     for (let i = 1; i <= 7; i++) {
//       const freq = startFrequency + step * i;
//       const x = leftMargin + (plotWidth / 8) * i;
//       ctx.fillText(`${freq.toFixed(3).replace(/\.?0+$/, "")} MHz`, x, canvas.height - 5);
//     }
//     const endFrequency = centerFrequency + span / 2;
//     ctx.fillText(`${endFrequency.toFixed(3).replace(/\.?0+$/, "")} MHz`, leftMargin + plotWidth, canvas.height - 5);

//     ctx.strokeStyle = AXIS_STYLE.TICK_COLOR;
//     ctx.lineWidth = 1;
//     for (let i = 0; i <= 8; i++) {
//       const x = leftMargin + (plotWidth / 8) * i;
//       ctx.beginPath();
//       ctx.moveTo(x, 0);
//       ctx.lineTo(x, 3);
//       ctx.stroke();
//     }
//   }, [width, height, centerFrequency, span]);

//   return <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />;
// }

// // -----------------------------------------------------------------------------
// // FrequencyPowerCard
// // -----------------------------------------------------------------------------
// function FrequencyPowerCard({
//   spectrum,
//   refLevel,
//   displayRange,
//   centerFrequency,
//   span,
// }: {
//   spectrum: SignalData | null;
//   refLevel: number;
//   displayRange: number;
//   centerFrequency: number;
//   span: number;
// }) {
//   const { theme } = useTheme();
//   const canvasRef = useRef<HTMLCanvasElement>(null);
//   const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
//   const containerRef = useRef<HTMLDivElement>(null);
//   const [dimensions, setDimensions] = useState({ width: 0, height: 0 });

//   const padding = 15;
//   const { leftMargin, plotWidth, plotHeight } = calculatePlotDimensions(dimensions.width, dimensions.height, padding);

//   const displayScale = useMemo(() => {
//     return new DisplayScale(
//       refLevel,
//       displayRange,
//       centerFrequency,
//       span,
//       leftMargin,
//       plotWidth,
//       padding,
//       plotHeight
//     );
//   }, [refLevel, displayRange, centerFrequency, span, leftMargin, plotWidth, padding, plotHeight]);

//   // Refs to allow the high-frequency mousemove event listener to access properties without React re-renders
//   const spectrumRef = useRef(spectrum);
//   const displayScaleRef = useRef(displayScale);

//   useEffect(() => {
//     spectrumRef.current = spectrum;
//     displayScaleRef.current = displayScale;
//   }, [spectrum, displayScale]);

//   const tooltipRef = useRef<HTMLDivElement>(null);

//   const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
//     const overlay = overlayCanvasRef.current;
//     if (!overlay) return;
//     const ctx = overlay.getContext("2d");
//     const tooltip = tooltipRef.current;
//     if (!ctx) return;

//     const rect = overlay.getBoundingClientRect();
//     const x = ((e.clientX - rect.left) / rect.width) * overlay.width;
//     const y = ((e.clientY - rect.top) / rect.height) * overlay.height;

//     // Clear previous cursor overlay
//     ctx.clearRect(0, 0, overlay.width, overlay.height);

//     const ds = displayScaleRef.current;
//     if (
//       x >= ds.frequencyScale.leftMargin &&
//       x <= ds.frequencyScale.leftMargin + ds.frequencyScale.plotWidth &&
//       y >= ds.powerScale.padding &&
//       y <= ds.powerScale.padding + ds.powerScale.plotHeight
//     ) {
//       const spec = spectrumRef.current;

//       if (!spec || !spec.power || spec.power.length === 0) {
//         if (tooltip) tooltip.style.display = "none";
//         return;
//       }

//       // Snap to nearest FFT bin using frequency scale mapping
//       const cursorFreq = ds.frequencyScale.xToFrequency(x);
//       const binCount = spec.power.length;
//       const binIndex = Math.max(
//         0,
//         Math.min(
//           binCount - 1,
//           Math.round(
//             ((cursorFreq - ds.frequencyScale.minFrequency) / ds.frequencyScale.span) * (binCount - 1)
//           )
//         )
//       );
//       const snappedFreq = ds.frequencyScale.minFrequency + (binIndex / (binCount - 1)) * ds.frequencyScale.span;
//       const cursorPower = spec.power[binIndex];

//       // 1. Draw vertical crosshair guide line
//       ctx.strokeStyle = "rgba(200, 200, 200, 0.4)";
//       ctx.lineWidth = 1;
//       ctx.setLineDash([4, 4]);
//       ctx.beginPath();
//       ctx.moveTo(x, ds.powerScale.padding);
//       ctx.lineTo(x, ds.powerScale.padding + ds.powerScale.plotHeight);
//       ctx.stroke();

//       // 2. Draw horizontal crosshair guide line
//       ctx.beginPath();
//       ctx.moveTo(ds.frequencyScale.leftMargin, y);
//       ctx.lineTo(ds.frequencyScale.leftMargin + ds.frequencyScale.plotWidth, y);
//       ctx.stroke();
//       ctx.setLineDash([]);

//       // 3. Update HTML Tooltip element directly without React re-renders
//       if (tooltip) {
//         tooltip.innerHTML = `
//           <div style="font-weight: 500; font-size: 14px; color: #ffffff; white-space: nowrap;">${snappedFreq.toFixed(6)} MHz</div>
//           <div style="font-weight: 500; font-size: 13px; color: #a3a3a3; white-space: nowrap; margin-top: 2px;">${cursorPower.toFixed(1)} dBm</div>
//         `;
//         tooltip.style.display = "block";

//         // Coordinates in client element space (container space)
//         const containerX = e.clientX - rect.left;
//         const containerY = e.clientY - rect.top;

//         // Position offset: 16px away from cursor
//         const offset = 16;
//         const boxWidth = 160;
//         const boxHeight = 48;

//         let boxX = containerX + offset;
//         let boxY = containerY - boxHeight - offset;

//         if (boxX + boxWidth > rect.width) {
//           boxX = containerX - boxWidth - offset;
//         }
//         if (boxY < 0) {
//           boxY = containerY + offset;
//         }
//         if (boxX < 0) {
//           boxX = 0;
//         }
//         if (boxY + boxHeight > rect.height) {
//           boxY = rect.height - boxHeight;
//         }

//         tooltip.style.transform = `translate3d(${boxX}px, ${boxY}px, 0)`;
//       }
//     } else {
//       if (tooltip) tooltip.style.display = "none";
//     }
//   };

//   const handleMouseEnter = (e: React.MouseEvent<HTMLCanvasElement>) => {
//     handleMouseMove(e);
//   };

//   const handleMouseLeave = () => {
//     const overlay = overlayCanvasRef.current;
//     if (!overlay) return;
//     const ctx = overlay.getContext("2d");
//     if (!ctx) return;
//     ctx.clearRect(0, 0, overlay.width, overlay.height);

//     const tooltip = tooltipRef.current;
//     if (tooltip) {
//       tooltip.style.display = "none";
//     }
//   };

//   useEffect(() => {
//     const container = containerRef.current;
//     if (!container) return;
//     const ro = new ResizeObserver((entries) => {
//       const entry = entries[0];
//       if (!entry) return;
//       setDimensions({
//         width: entry.contentRect.width,
//         height: entry.contentRect.height - 30,
//       });
//     });
//     ro.observe(container);
//     return () => ro.disconnect();
//   }, []);

//   useEffect(() => {
//     if (dimensions.width === 0 || dimensions.height === 0) return;

//     const canvas = canvasRef.current;
//     const overlay = overlayCanvasRef.current;
//     if (!canvas) return;
//     const ctx = canvas.getContext("2d");
//     if (!ctx) return;

//     canvas.width = Math.max(1, Math.floor(dimensions.width));
//     canvas.height = Math.max(1, Math.floor(dimensions.height));

//     if (overlay) {
//       overlay.width = canvas.width;
//       overlay.height = canvas.height;
//     }

//     ctx.fillStyle = AXIS_STYLE.PLOT_BACKGROUND;
//     ctx.fillRect(0, 0, canvas.width, canvas.height);

//     // 1. Draw major horizontal and vertical grid lines with dotted pattern
//     ctx.strokeStyle = AXIS_STYLE.GRID_COLOR;
//     ctx.lineWidth = 1;
//     ctx.setLineDash(AXIS_STYLE.GRID_DASH_PATTERN);

//     const gridTicks = displayScale.powerScale.ticks;
//     gridTicks.forEach((tickPower) => {
//       const y = displayScale.powerScale.powerToY(tickPower);
//       ctx.beginPath();
//       ctx.moveTo(displayScale.frequencyScale.leftMargin, y);
//       ctx.lineTo(displayScale.frequencyScale.leftMargin + displayScale.frequencyScale.plotWidth, y);
//       ctx.stroke();
//     });

//     // 2. Draw major vertical frequency grid lines
//     for (let i = 0; i <= 8; i++) {
//       const x = displayScale.frequencyScale.leftMargin + (displayScale.frequencyScale.plotWidth / 8) * i;
//       ctx.beginPath();
//       ctx.moveTo(x, displayScale.powerScale.padding);
//       ctx.lineTo(x, displayScale.powerScale.padding + displayScale.powerScale.plotHeight);
//       ctx.stroke();
//     }

//     // Reset dash pattern to solid
//     ctx.setLineDash([]);

//     // 3. Draw text labels symmetrically next to the major power ticks on both left and right sides
//     const drawPowerAxis = (xPosition: number, textAlign: "right" | "left", textOffset: number) => {
//       gridTicks.forEach((tickPower) => {
//         const y = displayScale.powerScale.powerToY(tickPower);
//         ctx.fillStyle = AXIS_STYLE.TEXT_COLOR;
//         ctx.font = `${AXIS_STYLE.FONT_SIZE} ${AXIS_STYLE.FONT_FAMILY}`;
//         ctx.textAlign = textAlign;
//         ctx.fillText(`${tickPower} dBm`, xPosition + textOffset, y + 3);
//       });
//     };

//     // Draw left axis
//     drawPowerAxis(displayScale.frequencyScale.leftMargin, "right", -5);

//     // Draw right axis
//     drawPowerAxis(displayScale.frequencyScale.leftMargin + displayScale.frequencyScale.plotWidth, "left", 5);

//     // Draw spectrum FFT line
//     if (spectrum && spectrum.power.length > 0) {
//       ctx.strokeStyle = AXIS_STYLE.FFT_TRACE_COLOR;
//       ctx.lineWidth = AXIS_STYLE.FFT_TRACE_WIDTH;
//       ctx.beginPath();
//       const binCount = spectrum.power.length;
//       spectrum.power.forEach((p, idx) => {
//         const x = displayScale.frequencyScale.leftMargin + (idx / (binCount - 1)) * displayScale.frequencyScale.plotWidth;
//         const y = displayScale.powerScale.powerToY(p);
//         if (idx === 0) ctx.moveTo(x, y);
//         else ctx.lineTo(x, y);
//       });
//       ctx.stroke();
//     }
//   }, [dimensions, theme, spectrum, displayScale]);

//   return (
//     <div style={{ display: "flex", flexDirection: "column", gap: theme.spacing.sm, height: "100%", minHeight: 0 }}>
//       <div style={{ fontWeight: 800, color: theme.colors.primary, fontSize: "0.95em" }}>Spectrum</div>
//       <div style={{ width: "100%", height: 340, display: "flex", flexDirection: "column", minHeight: 0 }}>
//         <div ref={containerRef} style={{ width: "100%", flex: 1, minHeight: 0, position: "relative" }}>
//           <canvas
//             ref={canvasRef}
//             style={{
//               position: "absolute",
//               top: 0,
//               left: 0,
//               width: "100%",
//               height: "100%",
//               background: AXIS_STYLE.PLOT_BACKGROUND,
//               borderRadius: theme.radius.sm,
//               border: `1px solid ${theme.colors.border}`,
//               display: "block",
//             }}
//           />
//           <canvas
//             ref={overlayCanvasRef}
//             onMouseEnter={handleMouseEnter}
//             onMouseMove={handleMouseMove}
//             onMouseLeave={handleMouseLeave}
//             style={{
//               position: "absolute",
//               top: 0,
//               left: 0,
//               width: "100%",
//               height: "100%",
//               display: "block",
//               cursor: "crosshair",
//               zIndex: 5,
//             }}
//           />
//           <div
//             ref={tooltipRef}
//             style={{
//               position: "absolute",
//               top: 0,
//               left: 0,
//               background: "rgba(20, 20, 20, 0.92)",
//               border: "1px solid rgba(255, 255, 255, 0.18)",
//               borderRadius: "6px",
//               padding: "8px 12px",
//               pointerEvents: "none",
//               display: "none",
//               zIndex: 10,
//               fontFamily: "monospace",
//               minWidth: "150px",
//               maxWidth: "220px",
//               boxShadow: "0 3px 10px rgba(0, 0, 0, 0.45)",
//               lineHeight: 1.4,
//             }}
//           />
//         </div>
//         <div style={{ height: 30, width: "100%" }}>
//           <BandwidthScale width={dimensions.width} height={30} centerFrequency={centerFrequency} span={span} />
//         </div>
//       </div>
//     </div>
//   );
// }

// export default memo(FrequencyPowerCard);

import { useEffect, useRef, useState, memo, useMemo } from "react";
import Card from "../ui/Card";
import { useTheme } from "../../context/ThemeContext";
import type { SignalData } from "../../types/signalAnalyzer";
import { DisplayScale, AXIS_STYLE, calculatePlotDimensions } from "../../modules/signal-analyzer/constants/powerScale";
import type { DetectedSignal, DecodioCarrier } from "../../modules/signal-analyzer/types/signalAnalyzer.types";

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

    const { leftMargin, plotWidth } = calculatePlotDimensions(canvas.width, canvas.height);

    ctx.fillStyle = AXIS_STYLE.PLOT_BACKGROUND;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = AXIS_STYLE.TEXT_COLOR;
    ctx.font = `${AXIS_STYLE.FONT_SIZE} ${AXIS_STYLE.FONT_FAMILY}`;
    ctx.textAlign = "center";

    // Dynamic frequency calculation
    const startFrequency = centerFrequency - span / 2;
    const step = span / 8;

    // Draw frequency labels aligned with plot bounds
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
// FrequencyPowerCard
// -----------------------------------------------------------------------------
function FrequencyPowerCard({
  spectrum,
  refLevel,
  displayRange,
  centerFrequency,
  span,
  signals,
  carriers,
  selectedStreamId,
  onSelectCarrier,
}: {
  spectrum: SignalData | null;
  refLevel: number;
  displayRange: number;
  centerFrequency: number;
  span: number;
  signals?: DetectedSignal[];
  carriers?: DecodioCarrier[];
  selectedStreamId?: string | number | null;
  onSelectCarrier?: (carrier: DecodioCarrier) => void;
}) {
  const { theme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });

  const padding = 15;
  const { leftMargin, plotWidth, plotHeight } = calculatePlotDimensions(dimensions.width, dimensions.height, padding);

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

  // Refs to allow the high-frequency mousemove and click event listeners to access properties without React re-renders
  const spectrumRef = useRef(spectrum);
  const displayScaleRef = useRef(displayScale);
  const carriersRef = useRef(carriers);
  const onSelectCarrierRef = useRef(onSelectCarrier);

  useEffect(() => {
    spectrumRef.current = spectrum;
    displayScaleRef.current = displayScale;
    carriersRef.current = carriers;
    onSelectCarrierRef.current = onSelectCarrier;
  }, [spectrum, displayScale, carriers, onSelectCarrier]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const overlay = overlayCanvasRef.current;
    if (!overlay) return;
    const rect = overlay.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * overlay.width;
    const y = ((e.clientY - rect.top) / rect.height) * overlay.height;

    const ds = displayScaleRef.current;
    if (
      x < ds.frequencyScale.leftMargin ||
      x > ds.frequencyScale.leftMargin + ds.frequencyScale.plotWidth ||
      y < ds.powerScale.padding ||
      y > ds.powerScale.padding + ds.powerScale.plotHeight
    ) {
      return;
    }

    const clickedFreqMhz = ds.frequencyScale.xToFrequency(x);
    const activeCarriers = carriersRef.current;
    if (!activeCarriers || activeCarriers.length === 0) return;

    let bestCarrier: DecodioCarrier | null = null;
    let minDistanceMhz = Infinity;

    for (const c of activeCarriers) {
      let freqHz = c.Frequency ?? c.frequencyHz ?? c.frequency;
      if (freqHz == null) continue;
      if (typeof freqHz === "string") freqHz = parseFloat(freqHz);
      if (isNaN(freqHz)) continue;

      const freqMhz = freqHz > 100000 ? freqHz / 1e6 : freqHz;
      let bwHz = c["Filter BW"] ?? c.FilterBW ?? c.SR ?? c.bandwidthHz ?? 12500;
      if (typeof bwHz === "string") bwHz = parseFloat(bwHz) || 12500;
      const bwMhz = bwHz > 1000 ? bwHz / 1e6 : bwHz / 1000;

      const leftMhz = freqMhz - bwMhz / 2;
      const rightMhz = freqMhz + bwMhz / 2;

      // Direct column hit
      if (clickedFreqMhz >= leftMhz && clickedFreqMhz <= rightMhz) {
        bestCarrier = c;
        break;
      }

      const dist = Math.abs(clickedFreqMhz - freqMhz);
      if (dist < minDistanceMhz) {
        minDistanceMhz = dist;
        bestCarrier = c;
      }
    }

    if (bestCarrier && onSelectCarrierRef.current) {
      onSelectCarrierRef.current(bestCarrier);
    }
  };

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

    // Clear previous cursor overlay
    ctx.clearRect(0, 0, overlay.width, overlay.height);

    const ds = displayScaleRef.current;
    if (
      x >= ds.frequencyScale.leftMargin &&
      x <= ds.frequencyScale.leftMargin + ds.frequencyScale.plotWidth &&
      y >= ds.powerScale.padding &&
      y <= ds.powerScale.padding + ds.powerScale.plotHeight
    ) {
      const spec = spectrumRef.current;

      if (!spec || !spec.power || spec.power.length === 0) {
        if (tooltip) tooltip.style.display = "none";
        return;
      }

      // Snap to nearest FFT bin using frequency scale mapping
      const cursorFreq = ds.frequencyScale.xToFrequency(x);
      const binCount = spec.power.length;
      const binIndex = Math.max(
        0,
        Math.min(
          binCount - 1,
          Math.round(
            ((cursorFreq - ds.frequencyScale.minFrequency) / ds.frequencyScale.span) * (binCount - 1)
          )
        )
      );
      const snappedFreq = ds.frequencyScale.minFrequency + (binIndex / (binCount - 1)) * ds.frequencyScale.span;
      const cursorPower = spec.power[binIndex];

      // 1. Draw vertical crosshair guide line
      ctx.strokeStyle = "rgba(200, 200, 200, 0.4)";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(x, ds.powerScale.padding);
      ctx.lineTo(x, ds.powerScale.padding + ds.powerScale.plotHeight);
      ctx.stroke();

      // 2. Draw horizontal crosshair guide line
      ctx.beginPath();
      ctx.moveTo(ds.frequencyScale.leftMargin, y);
      ctx.lineTo(ds.frequencyScale.leftMargin + ds.frequencyScale.plotWidth, y);
      ctx.stroke();
      ctx.setLineDash([]);

      // 3. Update HTML Tooltip element directly without React re-renders
      if (tooltip) {
        tooltip.innerHTML = `
          <div style="font-weight: 500; font-size: 14px; color: #ffffff; white-space: nowrap;">${snappedFreq.toFixed(6)} MHz</div>
          <div style="font-weight: 500; font-size: 13px; color: #a3a3a3; white-space: nowrap; margin-top: 2px;">${cursorPower.toFixed(1)} dBm</div>
        `;
        tooltip.style.display = "block";

        // Coordinates in client element space (container space)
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
    const overlay = overlayCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.width = Math.max(1, Math.floor(dimensions.width));
    canvas.height = Math.max(1, Math.floor(dimensions.height));

    if (overlay) {
      overlay.width = canvas.width;
      overlay.height = canvas.height;
    }

    ctx.fillStyle = AXIS_STYLE.PLOT_BACKGROUND;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 1. Draw major horizontal and vertical grid lines with dotted pattern
    ctx.strokeStyle = AXIS_STYLE.GRID_COLOR;
    ctx.lineWidth = 1;
    ctx.setLineDash(AXIS_STYLE.GRID_DASH_PATTERN);

    const gridTicks = displayScale.powerScale.ticks;
    gridTicks.forEach((tickPower) => {
      const y = displayScale.powerScale.powerToY(tickPower);
      ctx.beginPath();
      ctx.moveTo(displayScale.frequencyScale.leftMargin, y);
      ctx.lineTo(displayScale.frequencyScale.leftMargin + displayScale.frequencyScale.plotWidth, y);
      ctx.stroke();
    });

    // 2. Draw major vertical frequency grid lines
    for (let i = 0; i <= 8; i++) {
      const x = displayScale.frequencyScale.leftMargin + (displayScale.frequencyScale.plotWidth / 8) * i;
      ctx.beginPath();
      ctx.moveTo(x, displayScale.powerScale.padding);
      ctx.lineTo(x, displayScale.powerScale.padding + displayScale.powerScale.plotHeight);
      ctx.stroke();
    }

    // Reset dash pattern to solid
    ctx.setLineDash([]);

    // 3. Draw text labels symmetrically next to the major power ticks on both left and right sides
    const drawPowerAxis = (xPosition: number, textAlign: "right" | "left", textOffset: number) => {
      gridTicks.forEach((tickPower) => {
        const y = displayScale.powerScale.powerToY(tickPower);
        ctx.fillStyle = AXIS_STYLE.TEXT_COLOR;
        ctx.font = `${AXIS_STYLE.FONT_SIZE} ${AXIS_STYLE.FONT_FAMILY}`;
        ctx.textAlign = textAlign;
        ctx.fillText(`${tickPower} dBm`, xPosition + textOffset, y + 3);
      });
    };

    // Draw left axis
    drawPowerAxis(displayScale.frequencyScale.leftMargin, "right", -5);

    // Draw right axis
    drawPowerAxis(displayScale.frequencyScale.leftMargin + displayScale.frequencyScale.plotWidth, "left", 5);

    // Draw spectrum FFT line
    if (spectrum && spectrum.power.length > 0) {
      ctx.strokeStyle = AXIS_STYLE.FFT_TRACE_COLOR;
      ctx.lineWidth = AXIS_STYLE.FFT_TRACE_WIDTH;
      ctx.beginPath();
      const binCount = spectrum.power.length;
      spectrum.power.forEach((p, idx) => {
        const x = displayScale.frequencyScale.leftMargin + (idx / (binCount - 1)) * displayScale.frequencyScale.plotWidth;
        const y = displayScale.powerScale.powerToY(p);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    // Draw Decodio Carrier Spectrum Classifier Overlays (Channel Bandwidths, Markers, & Labels)
    if (carriers && carriers.length > 0) {
      const minFreqMhz = displayScale.frequencyScale.minFrequency;
      const maxFreqMhz = displayScale.frequencyScale.maxFrequency;
      const plotTop = displayScale.powerScale.padding;
      const plotHeight = displayScale.powerScale.plotHeight;
      const plotBottom = plotTop + plotHeight;

      // 1. Draw top center Classifier Banner (Decodio style: "(Classifier) | Running HH:MM:SS")
      const timeStr = new Date().toLocaleTimeString();
      ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
      ctx.font = "bold 12px monospace";
      ctx.textAlign = "center";
      const bannerX = displayScale.frequencyScale.leftMargin + displayScale.frequencyScale.plotWidth / 2;
      ctx.fillText(`(Classifier) | Running ${timeStr}`, bannerX, plotTop + 18);

      // 2. Process and position each carrier with dynamic tier staggering to prevent label overlap
      const visibleCarriers = carriers
        .map((c) => {
          let freqHz = c.Frequency ?? c.frequencyHz ?? c.frequency;
          if (freqHz == null) return null;
          if (typeof freqHz === "string") freqHz = parseFloat(freqHz);
          if (isNaN(freqHz)) return null;

          const freqMhz = freqHz > 100000 ? freqHz / 1e6 : freqHz;
          if (freqMhz < minFreqMhz || freqMhz > maxFreqMhz) return null;

          let bwHz = c["Filter BW"] ?? c.FilterBW ?? c.SR ?? c.bandwidthHz ?? 12500;
          if (typeof bwHz === "string") bwHz = parseFloat(bwHz) || 12500;
          const bwMhz = bwHz > 1000 ? bwHz / 1e6 : bwHz / 1000;

          const x = displayScale.frequencyScale.frequencyToX(freqMhz);
          const leftX = displayScale.frequencyScale.frequencyToX(freqMhz - bwMhz / 2);
          const rightX = displayScale.frequencyScale.frequencyToX(freqMhz + bwMhz / 2);
          const colWidth = Math.max(2, rightX - leftX);

          let tracePower = c.Power != null ? (typeof c.Power === "number" ? c.Power : parseFloat(c.Power)) : -70;
          if (spectrum && spectrum.power && spectrum.power.length > 0) {
            const binCount = spectrum.power.length;
            const prop = (freqMhz - minFreqMhz) / displayScale.frequencyScale.span;
            const binIndex = Math.max(0, Math.min(binCount - 1, Math.round(prop * (binCount - 1))));
            const actualTraceDb = spectrum.power[binIndex];
            if (!isNaN(actualTraceDb)) {
              tracePower = actualTraceDb;
            }
          }

          const rawPowerNum = c.Power != null ? (typeof c.Power === "number" ? c.Power : parseFloat(c.Power)) : tracePower;
          const powerLabel = !isNaN(rawPowerNum) ? `${rawPowerNum > 0 ? "+" : ""}${rawPowerNum.toFixed(0)}` : "-70";

          let typeLabel = c.Label || c.Protocol || c.classification || c.signal_type;
          if ((!typeLabel || String(typeLabel).toUpperCase() === "UNKNOWN") && c.ModeId != null) {
            const modeMap: Record<number, string> = { 1: "TETRA", 2: "P25", 3: "FM", 4: "AM", 22: "CL FM" };
            typeLabel = modeMap[Number(c.ModeId)] || `MODE ${c.ModeId}`;
          }
          if (!typeLabel || String(typeLabel).toUpperCase() === "UNKNOWN") {
            typeLabel = c.Protocol || "CARRIER";
          }

          const isSelected = selectedStreamId != null && String(c.StreamId ?? c.streamId ?? "") === String(selectedStreamId);
          const streamId = String(c.StreamId ?? c.streamId ?? "");

          return {
            carrier: c,
            freqMhz,
            x,
            leftX,
            rightX,
            colWidth,
            powerLabel,
            typeLabel: String(typeLabel),
            isSelected,
            streamId,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
        .sort((a, b) => a.x - b.x);

      // Assign vertical tier levels (0, 1, or 2) so adjacent labels do not overlap horizontally
      const tierLastX: number[] = [-999, -999, -999];
      const minBoxSpacing = 28; // Minimum horizontal pixel spacing before stepping down a tier

      const positionedCarriers = visibleCarriers.map((item) => {
        let tier = 0;
        if (item.x - tierLastX[0] < minBoxSpacing) {
          if (item.x - tierLastX[1] < minBoxSpacing) {
            tier = 2;
          } else {
            tier = 1;
          }
        }
        tierLastX[tier] = item.x;
        return { ...item, tier };
      });

      // Render vertical channel highlight columns first
      positionedCarriers.forEach((item) => {
        // A. Fill vertical channel bandwidth column with highlight (green if selected, white/grey if unselected)
        ctx.fillStyle = item.isSelected ? "rgba(34, 197, 94, 0.25)" : "rgba(255, 255, 255, 0.08)";
        ctx.fillRect(item.leftX, plotTop, item.colWidth, plotHeight);

        // B. Draw dashed vertical border lines for channel boundaries
        ctx.strokeStyle = item.isSelected ? "#22c55e" : "rgba(255, 255, 255, 0.28)";
        ctx.lineWidth = item.isSelected ? 1.5 : 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(item.leftX, plotTop);
        ctx.lineTo(item.leftX, plotBottom);
        ctx.moveTo(item.rightX, plotTop);
        ctx.lineTo(item.rightX, plotBottom);
        ctx.stroke();
        ctx.setLineDash([]);
      });

      // Render classifier label boxes on staggered vertical tiers
      positionedCarriers.forEach((item) => {
        // Stagger Y position across 3 vertical tiers (plotTop + 24, plotTop + 46, plotTop + 68)
        const labelY = plotTop + 24 + item.tier * 22;

        ctx.font = "bold 9px monospace";
        ctx.textAlign = "center";

        const textWidth = Math.max(ctx.measureText(item.powerLabel).width, ctx.measureText(item.typeLabel).width);
        
        // Background box for classifier label
        ctx.fillStyle = item.isSelected ? "rgba(20, 83, 45, 0.92)" : "rgba(10, 10, 15, 0.85)";
        ctx.fillRect(item.x - textWidth / 2 - 3, labelY - 11, textWidth + 6, 22);
        ctx.strokeStyle = item.isSelected ? "#22c55e" : "rgba(255, 255, 255, 0.25)";
        ctx.strokeRect(item.x - textWidth / 2 - 3, labelY - 11, textWidth + 6, 22);

        // Power (top line e.g. -25)
        ctx.fillStyle = item.isSelected ? "#4ade80" : "#ffffff";
        ctx.fillText(item.powerLabel, item.x, labelY - 1);

        // Protocol / Label (bottom line e.g. CL AM)
        ctx.fillStyle = item.isSelected ? "#86efac" : "#d1d5db";
        ctx.fillText(item.typeLabel, item.x, labelY + 8);
      });

      // Render streamId numbers at bottom of plot with alternating vertical staggering
      let lastStreamX0 = -999;
      positionedCarriers.forEach((item) => {
        if (item.streamId) {
          ctx.font = item.isSelected ? "bold 11px monospace" : "10px monospace";
          let streamY = plotBottom - 5;
          if (item.x - lastStreamX0 < 14) {
            streamY = plotBottom - 16;
          } else {
            lastStreamX0 = item.x;
          }

          ctx.fillStyle = item.isSelected ? "#4ade80" : "#ffffff";
          ctx.textAlign = "center";
          ctx.fillText(item.streamId, item.x, streamY);
        }
      });
    }

    // Draw Legacy Detected Signals Modulation Overlay (only if no live Decodio Carriers exist)
    if ((!carriers || carriers.length === 0) && signals && signals.length > 0) {
      // 1. Group/deduplicate by exact frequencyHz to prevent duplicate labels on the exact same frequency peak
      const seenFrequencies = new Set<number>();
      const deduplicatedSignals = [];

      for (const sig of signals) {
        if (sig.frequencyHz == null || !sig.modulation) continue;
        if (!seenFrequencies.has(sig.frequencyHz)) {
          seenFrequencies.add(sig.frequencyHz);
          deduplicatedSignals.push(sig);
        }
      }

      // 2. Filter for visible signals in the current frequency range
      const visibleSignals = deduplicatedSignals
        .filter((sig) => {
          const freqMhz = sig.frequencyHz! / 1e6;
          return (
            freqMhz >= displayScale.frequencyScale.minFrequency &&
            freqMhz <= displayScale.frequencyScale.maxFrequency
          );
        })
        .map((sig) => {
          const freqMhz = sig.frequencyHz! / 1e6;
          const x = displayScale.frequencyScale.frequencyToX(freqMhz);

          // Get the actual spectrum trace power at this frequency to align exactly with the peak
          let tracePower = sig.strengthDbm;
          if (spectrum && spectrum.power && spectrum.power.length > 0) {
            const binCount = spectrum.power.length;
            const prop = (freqMhz - displayScale.frequencyScale.minFrequency) / displayScale.frequencyScale.span;
            const binIndex = Math.max(0, Math.min(binCount - 1, Math.round(prop * (binCount - 1))));
            tracePower = spectrum.power[binIndex];
          }
          const y = displayScale.powerScale.powerToY(tracePower);

          return {
            sig,
            x,
            y,
            label: sig.modulation,
          };
        })
        .sort((a, b) => a.x - b.x);

      // 3. Render labels close to peaks with a short vertical connector and minimal overlap offsets
      let prevX = -999;
      let prevGap = 15;

      visibleSignals.forEach(({ x, y, label }) => {
        // Label formatting style: bold 10px monospace
        ctx.font = "bold 10px monospace";
        ctx.textAlign = "center";
        const textWidth = ctx.measureText(label).width;

        // Dynamic overlap check: if horizontally close to previous label, alternate the gap height
        let labelGap = 15;
        if (x - prevX < textWidth + 10) {
          labelGap = prevGap === 15 ? 27 : 15;
        }
        prevX = x;
        prevGap = labelGap;

        const labelY = y - labelGap;

        // Draw a tiny semi-transparent black background behind text for readability
        ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
        ctx.fillRect(x - textWidth / 2 - 2, labelY - 8, textWidth + 4, 11);

        // Draw thin solid connector line from label bottom to peak
        ctx.strokeStyle = "rgba(220, 220, 220, 0.75)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, labelY + 4);
        ctx.lineTo(x, y - 2);
        ctx.stroke();

        // Draw annotation text
        ctx.fillStyle = "#ffffff";
        ctx.fillText(label, x, labelY + 1);
      });
    }
  }, [dimensions, theme, spectrum, displayScale, signals, carriers]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: theme.spacing.sm, height: "100%", minHeight: 0 }}>
      <div style={{ fontWeight: 800, color: theme.colors.primary, fontSize: "0.95em" }}>Spectrum</div>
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
              background: AXIS_STYLE.PLOT_BACKGROUND,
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
            onClick={handleCanvasClick}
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

export default memo(FrequencyPowerCard);