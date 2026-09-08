// import { memo, useMemo, useState, useEffect } from "react";
// import Card from "../../../components/ui/Card";
// import FrequencyPowerCard from "../../../components/signal-analyzer/FrequencyPowerCard";
// import WaterfallCard from "../../../components/signal-analyzer/WaterfallCard";
// import { useTheme } from "../../../context/ThemeContext";
// import type { DisplayMode } from "../hooks/useDisplayMode";
// import type { SignalData } from "../../../types/signalAnalyzer";

// const INTENSITY_STOPS = [
//   { color: "#3b82f6", label: "-120 dBm" },
//   { color: "#10b981", label: "-90 dBm" },
//   { color: "#eab308", label: "-60 dBm" },
//   { color: "#f97316", label: "-30 dBm" },
//   { color: "#ef4444", label: "0 dBm" },
// ];

// const buttonStyle = (active: boolean, theme: any) => ({
//   cursor: "pointer",
//   border: active ? "none" : `1px solid ${theme.colors.border}`,
//   background: active ? theme.colors.primary : theme.colors.surfaceAlt,
//   color: active ? "#ffffff" : theme.colors.textPrimary,
//   borderRadius: theme.radius.md,
//   padding: `6px 16px`,
//   fontWeight: 700,
//   minWidth: 96,
//   transition: "all 0.2s ease",
//   fontFamily: theme.typography.fontFamily,
//   fontSize: "12px",
// });

// const statusButtonStyle = (paused: boolean, theme: any) => ({
//   cursor: "pointer",
//   border: `1px solid ${paused ? theme.colors.warning : theme.colors.border}`,
//   background: theme.colors.surfaceAlt,
//   color: paused ? theme.colors.warning : theme.colors.textPrimary,
//   borderRadius: theme.radius.md,
//   padding: `6px 16px`,
//   fontWeight: 700,
//   minWidth: 120,
//   transition: "all 0.2s ease",
//   fontFamily: theme.typography.fontFamily,
//   fontSize: "12px",
// });

// function formatFrequencyText(minMhz: number, maxMhz: number) {
//   const center = (minMhz + maxMhz) / 2;
//   const span = maxMhz - minMhz;
//   return {
//     centerText: `${center.toFixed(3)} MHz`,
//     spanText: `${span.toFixed(0)} MHz`,
//   };
// }

// export interface LiveMetadata {
//   wsStatus: "disconnected" | "connecting" | "connected";
//   deviceId: number;
//   centerFrequencyHz: number;
//   visibleBandwidthHz: number;
//   fftSize: number;
//   lastTimestamp: string;
//   frameCount: number;
//   fps: number;
// }

// interface RealTimeSpectrumPanelProps {
//   spectrum: SignalData;
//   waterfallRows: number[][];
//   powerRange: { min: number; max: number };
//   displayMode: DisplayMode;
//   setDisplayMode: (mode: DisplayMode) => void;
//   paused: boolean;
//   setPaused: (paused: boolean) => void;
//   centerFrequency: number;
//   span: number;
//   onFrequencyChange?: (center: number, span: number) => void;
//   cardRef?: React.RefObject<HTMLDivElement>;
//   liveMetadata?: LiveMetadata | null;
// }

// function RealTimeSpectrumPanel({
//   spectrum,
//   waterfallRows,
//   powerRange,
//   displayMode,
//   setDisplayMode,
//   paused,
//   setPaused,
//   centerFrequency,
//   span,
//   onFrequencyChange,
//   cardRef,
//   liveMetadata,
// }: RealTimeSpectrumPanelProps) {
//   const { theme } = useTheme();

//   // Local editable inputs for center frequency and span
//   const [centerFreq, setCenterFreq] = useState<string>(() => centerFrequency.toFixed(3));
//   const [spanFreq, setSpanFreq] = useState<string>(() => span.toFixed(0));

//   // Configurable visualization parameters retained internally for future Advanced Settings exposure
//   const brightness = 0.0;
//   const contrast = 1.0;
//   const gamma = 1.3;

//   // Configurable power display settings matching professional spectrum analyzers
//   const [refLevel, setRefLevel] = useState<number>(0);
//   const [displayRange, setDisplayRange] = useState<number>(100);
//   const [refLevelInput, setRefLevelInput] = useState<string>("0");
//   const [displayRangeInput, setDisplayRangeInput] = useState<string>("100");
//   const [isAutoRef, setIsAutoRef] = useState<boolean>(false);
//   const [smoothedPeak, setSmoothedPeak] = useState<number | null>(null);

//   useEffect(() => {
//     setRefLevelInput(refLevel.toString());
//   }, [refLevel]);

//   useEffect(() => {
//     setDisplayRangeInput(displayRange.toString());
//   }, [displayRange]);

//   const handleRefLevelSubmit = () => {
//     const val = parseFloat(refLevelInput);
//     if (!isNaN(val)) {
//       setRefLevel(val);
//     } else {
//       setRefLevelInput(refLevel.toString());
//     }
//   };

//   const handleDisplayRangeSubmit = () => {
//     const val = parseFloat(displayRangeInput);
//     if (!isNaN(val) && val > 0) {
//       setDisplayRange(val);
//     } else {
//       setDisplayRangeInput(displayRange.toString());
//     }
//   };



//   // Dynamic Peak tracking and auto-ref update logic (ready for UI engagement in future stages)
//   useEffect(() => {
//     if (!isAutoRef || !spectrum || !spectrum.power || spectrum.power.length === 0) return;
//     const framePeak = Math.max(...spectrum.power);
//     const alpha = 0.9; // Smooth smoothing factor
//     setSmoothedPeak((prev) => {
//       if (prev === null) return framePeak;
//       return prev * alpha + framePeak * (1 - alpha);
//     });
//   }, [spectrum, isAutoRef]);

//   useEffect(() => {
//     if (isAutoRef && smoothedPeak !== null) {
//       const targetRef = Math.ceil((smoothedPeak + 10) / 10) * 10;
//       setRefLevel(targetRef);
//     }
//   }, [smoothedPeak, isAutoRef]);

//   // Keep state synchronized when filters update
//   useEffect(() => {
//     setCenterFreq(centerFrequency.toFixed(3));
//     setSpanFreq(span.toFixed(0));
//   }, [centerFrequency, span]);

//   const handleCenterFreqSubmit = () => {
//     const parsedCenter = parseFloat(centerFreq);
//     const parsedSpan = parseFloat(spanFreq);
//     if (!isNaN(parsedCenter) && !isNaN(parsedSpan) && onFrequencyChange) {
//       onFrequencyChange(parsedCenter, parsedSpan);
//     }
//   };

//   const handleSpanFreqSubmit = () => {
//     const parsedCenter = parseFloat(centerFreq);
//     const parsedSpan = parseFloat(spanFreq);
//     if (!isNaN(parsedCenter) && !isNaN(parsedSpan) && onFrequencyChange) {
//       onFrequencyChange(parsedCenter, parsedSpan);
//     }
//   };

//   const intensityGradient = useMemo(
//     () => ({
//       background: `linear-gradient(90deg, ${INTENSITY_STOPS.map((stop) => stop.color).join(", ")})`,
//     }),
//     [],
//   );

//   return (
//     <div ref={cardRef} style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
//       <Card style={{ display: "flex", flexDirection: "column", gap: theme.spacing.lg, minHeight: 0 }}>
//         {/* Live Decodio Metadata Status Bar */}
//         {liveMetadata && (
//           <div style={{
//             display: "flex",
//             flexWrap: "wrap",
//             alignItems: "center",
//             gap: "16px",
//             padding: "8px 14px",
//             borderRadius: theme.radius.md,
//             background: theme.colors.surfaceAlt,
//             border: `1px solid ${theme.colors.border}`,
//             fontSize: "12px",
//             fontFamily: theme.typography.fontFamily,
//             color: theme.colors.textPrimary,
//           }}>
//             <div style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: 700 }}>
//               <span style={{
//                 width: "8px",
//                 height: "8px",
//                 borderRadius: "50%",
//                 backgroundColor:
//                   liveMetadata.wsStatus === "connected" ? "#22c55e" :
//                     liveMetadata.wsStatus === "connecting" ? "#eab308" : "#ef4444",
//                 boxShadow: liveMetadata.wsStatus === "connected" ? "0 0 8px #22c55e" : "none",
//               }} />
//               <span style={{
//                 color:
//                   liveMetadata.wsStatus === "connected" ? "#22c55e" :
//                     liveMetadata.wsStatus === "connecting" ? "#eab308" : "#ef4444",
//                 textTransform: "uppercase",
//                 letterSpacing: "0.5px",
//               }}>
//                 {liveMetadata.wsStatus === "connected" ? "CONNECTED" : liveMetadata.wsStatus === "connecting" ? "CONNECTING" : "DISCONNECTED"}
//               </span>
//             </div>

//             <div style={{ width: "1px", height: "14px", background: theme.colors.border }} />

//             <div><span style={{ color: theme.colors.textSecondary }}>Device:</span> <strong style={{ color: theme.colors.primary }}>#{liveMetadata.deviceId}</strong></div>
//             <div><span style={{ color: theme.colors.textSecondary }}>FFT Bins:</span> <strong>{liveMetadata.fftSize.toLocaleString()}</strong></div>
//             <div><span style={{ color: theme.colors.textSecondary }}>FPS:</span> <strong>{liveMetadata.fps}</strong></div>
//             <div><span style={{ color: theme.colors.textSecondary }}>Frames:</span> <strong>{liveMetadata.frameCount.toLocaleString()}</strong></div>
//             <div><span style={{ color: theme.colors.textSecondary }}>Updated:</span> <strong>{liveMetadata.lastTimestamp ? new Date(liveMetadata.lastTimestamp).toLocaleTimeString() : "—"}</strong></div>
//           </div>
//         )}

//         <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: theme.spacing.lg, alignItems: "center" }}>
//           <div>
//             <div style={{
//               fontWeight: 600,
//               fontSize: "15px",
//               color: theme.colors.primary,
//               fontFamily: theme.typography.fontFamily,
//               letterSpacing: "0.8px",
//               textTransform: "uppercase" as const,
//               marginBottom: theme.spacing.xs
//             }}>
//               REAL-TIME VIEW
//             </div>
//           </div>

//           {/* Compact horizontal controls: Center Freq | Span | Ref Level | Range */}
//           <div style={{ display: "flex", alignItems: "center", gap: theme.spacing.md, flexWrap: "wrap", justifyContent: "flex-end" }}>
//             {/* Center Freq control */}
//             <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
//               <span style={{ color: theme.colors.textPrimary, fontSize: "13px", fontWeight: 600, fontFamily: theme.typography.fontFamily }}>Center Freq</span>
//               <input
//                 type="text"
//                 value={centerFreq}
//                 onChange={(e) => setCenterFreq(e.target.value)}
//                 onBlur={handleCenterFreqSubmit}
//                 onKeyDown={(e) => { if (e.key === "Enter") handleCenterFreqSubmit(); }}
//                 style={{ width: "90px", padding: "4px 8px", border: `1px solid ${theme.colors.border}`, borderRadius: theme.radius.sm, background: theme.colors.surface, color: theme.colors.textPrimary, fontSize: "13px", fontFamily: "monospace", textAlign: "center", outline: "none" }}
//               />
//               <span style={{ color: theme.colors.textSecondary, fontSize: "13px", fontWeight: 500, fontFamily: theme.typography.fontFamily }}>MHz</span>
//             </div>

//             {/* Span control */}
//             <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
//               <span style={{ color: theme.colors.textPrimary, fontSize: "13px", fontWeight: 600, fontFamily: theme.typography.fontFamily }}>Span</span>
//               <input
//                 type="text"
//                 value={spanFreq}
//                 onChange={(e) => setSpanFreq(e.target.value)}
//                 onBlur={handleSpanFreqSubmit}
//                 onKeyDown={(e) => { if (e.key === "Enter") handleSpanFreqSubmit(); }}
//                 style={{ width: "70px", padding: "4px 8px", border: `1px solid ${theme.colors.border}`, borderRadius: theme.radius.sm, background: theme.colors.surface, color: theme.colors.textPrimary, fontSize: "13px", fontFamily: "monospace", textAlign: "center", outline: "none" }}
//               />
//               <span style={{ color: theme.colors.textSecondary, fontSize: "13px", fontWeight: 500, fontFamily: theme.typography.fontFamily }}>MHz</span>
//             </div>

//             {/* Ref Level control */}
//             <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
//               <span style={{ color: theme.colors.textPrimary, fontSize: "13px", fontWeight: 600, fontFamily: theme.typography.fontFamily }}>Ref Level</span>
//               <input
//                 type="text"
//                 value={refLevelInput}
//                 onChange={(e) => setRefLevelInput(e.target.value)}
//                 onBlur={handleRefLevelSubmit}
//                 onKeyDown={(e) => { if (e.key === "Enter") handleRefLevelSubmit(); }}
//                 style={{ width: "70px", padding: "4px 8px", border: `1px solid ${theme.colors.border}`, borderRadius: theme.radius.sm, background: theme.colors.surface, color: theme.colors.textPrimary, fontSize: "13px", fontFamily: "monospace", textAlign: "center", outline: "none" }}
//               />
//               <span style={{ color: theme.colors.textSecondary, fontSize: "13px", fontWeight: 500, fontFamily: theme.typography.fontFamily }}>dBm</span>
//             </div>

//             {/* Range control */}
//             <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
//               <span style={{ color: theme.colors.textPrimary, fontSize: "13px", fontWeight: 600, fontFamily: theme.typography.fontFamily }}>Range</span>
//               <input
//                 type="text"
//                 value={displayRangeInput}
//                 onChange={(e) => setDisplayRangeInput(e.target.value)}
//                 onBlur={handleDisplayRangeSubmit}
//                 onKeyDown={(e) => { if (e.key === "Enter") handleDisplayRangeSubmit(); }}
//                 style={{ width: "70px", padding: "4px 8px", border: `1px solid ${theme.colors.border}`, borderRadius: theme.radius.sm, background: theme.colors.surface, color: theme.colors.textPrimary, fontSize: "13px", fontFamily: "monospace", textAlign: "center", outline: "none" }}
//               />
//               <span style={{ color: theme.colors.textSecondary, fontSize: "13px", fontWeight: 500, fontFamily: theme.typography.fontFamily }}>dB</span>
//             </div>
//           </div>
//         </div>

//         <div style={{ display: "grid", gap: theme.spacing.lg, minHeight: 0 }}>
//           {displayMode !== "waterfall" && (
//             <div style={{ minHeight: 320, position: "relative" }}>
//               <FrequencyPowerCard
//                 spectrum={spectrum}
//                 refLevel={refLevel}
//                 displayRange={displayRange}
//                 centerFrequency={centerFrequency}
//                 span={span}
//               />
//               {/* Paused overlay intentionally removed (visual-only change). */}
//             </div>
//           )}
//           {displayMode !== "spectrum" && (
//             <div style={{ minHeight: 320, position: "relative" }}>
//               <WaterfallCard
//                 rows={waterfallRows}
//                 refLevel={refLevel}
//                 displayRange={displayRange}
//                 centerFrequency={centerFrequency}
//                 span={span}
//                 brightnessDb={brightness}
//                 contrast={contrast}
//                 gamma={gamma}
//               />
//               {/* Paused overlay intentionally removed (visual-only change). */}
//             </div>
//           )}
//         </div>

//         <div style={{ display: "flex", flexDirection: "column", gap: theme.spacing.sm }}>
//           {/* <div style={{ fontWeight: 700, color: theme.colors.primary }}>Signal Intensity (dBm)</div>
//           <div style={{ display: "flex", alignItems: "center", gap: theme.spacing.sm }}>
//             <div style={{ flex: 1, height: 12, borderRadius: theme.radius.sm, ...intensityGradient }} />
//             <div style={{ display: "flex", gap: theme.spacing.sm, color: theme.colors.textSecondary, fontSize: 12 }}>
//               {INTENSITY_STOPS.map((stop) => (
//                 <span key={stop.label}>{stop.label}</span>
//               ))}
//             </div>
//           </div> */}

//           <div>
//             {/* <div style={{ fontWeight: 700, color: theme.colors.primary, marginBottom: theme.spacing.sm }}>Display Mode</div> */}
//             <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
//               <button type="button" onClick={() => setDisplayMode("waterfall")} style={buttonStyle(displayMode === "waterfall", theme)}>
//                 Waterfall
//               </button>
//               <button type="button" onClick={() => setDisplayMode("spectrum")} style={buttonStyle(displayMode === "spectrum", theme)}>
//                 Spectrum
//               </button>
//               <button type="button" onClick={() => setDisplayMode("both")} style={buttonStyle(displayMode === "both", theme)}>
//                 Both
//               </button>
//               <button
//                 type="button"
//                 onClick={() => setPaused(!paused)}
//                 style={statusButtonStyle(paused, theme)}
//               >
//                 {paused ? "▶ Resume" : "⏸ Pause"}
//               </button>
//             </div>
//           </div>
//         </div>
//       </Card>
//     </div>
//   );
// }

// export default memo(RealTimeSpectrumPanel);


import { memo, useMemo, useState, useEffect } from "react";
import Card from "../../../components/ui/Card";
import FrequencyPowerCard from "../../../components/signal-analyzer/FrequencyPowerCard";
import WaterfallCard from "../../../components/signal-analyzer/WaterfallCard";
import { useTheme } from "../../../context/ThemeContext";
import type { DisplayMode } from "../hooks/useDisplayMode";
import type { SignalData } from "../../../types/signalAnalyzer";
import type { DetectedSignal, DecodioCarrier } from "../types/signalAnalyzer.types";

const INTENSITY_STOPS = [
  { color: "#3b82f6", label: "-120 dBm" },
  { color: "#10b981", label: "-90 dBm" },
  { color: "#eab308", label: "-60 dBm" },
  { color: "#f97316", label: "-30 dBm" },
  { color: "#ef4444", label: "0 dBm" },
];

const buttonStyle = (active: boolean, theme: any) => ({
  cursor: "pointer",
  border: active ? "none" : `1px solid ${theme.colors.border}`,
  background: active ? theme.colors.primary : theme.colors.surfaceAlt,
  color: active ? "#ffffff" : theme.colors.textPrimary,
  borderRadius: theme.radius.md,
  padding: `6px 16px`,
  fontWeight: 700,
  minWidth: 96,
  transition: "all 0.2s ease",
  fontFamily: theme.typography.fontFamily,
  fontSize: "12px",
});

const statusButtonStyle = (paused: boolean, theme: any) => ({
  cursor: "pointer",
  border: `1px solid ${paused ? theme.colors.warning : theme.colors.border}`,
  background: theme.colors.surfaceAlt,
  color: paused ? theme.colors.warning : theme.colors.textPrimary,
  borderRadius: theme.radius.md,
  padding: `6px 16px`,
  fontWeight: 700,
  minWidth: 120,
  transition: "all 0.2s ease",
  fontFamily: theme.typography.fontFamily,
  fontSize: "12px",
});

function formatFrequencyText(minMhz: number, maxMhz: number) {
  const center = (minMhz + maxMhz) / 2;
  const span = maxMhz - minMhz;
  return {
    centerText: `${center.toFixed(3)} MHz`,
    spanText: `${span.toFixed(0)} MHz`,
  };
}

export interface LiveMetadata {
  wsStatus: "disconnected" | "connecting" | "connected";
  deviceId: number;
  centerFrequencyHz: number;
  visibleBandwidthHz: number;
  fftSize: number;
  lastTimestamp: string;
  frameCount: number;
  fps: number;
}

interface RealTimeSpectrumPanelProps {
  spectrum: SignalData;
  waterfallRows: number[][];
  waterfallTimestamps?: string[];
  powerRange: { min: number; max: number };
  displayMode: DisplayMode;
  setDisplayMode: (mode: DisplayMode) => void;
  paused: boolean;
  setPaused: (paused: boolean) => void;
  centerFrequency: number;
  span: number;
  onFrequencyChange?: (center: number, span: number) => void;
  cardRef?: React.RefObject<HTMLDivElement>;
  liveMetadata?: LiveMetadata | null;
  signals?: DetectedSignal[];
  carriers?: DecodioCarrier[];
  selectedStreamId?: string | number | null;
  onSelectCarrier?: (carrier: DecodioCarrier) => void;
}

function RealTimeSpectrumPanel({
  spectrum,
  waterfallRows,
  waterfallTimestamps,
  powerRange,
  displayMode,
  setDisplayMode,
  paused,
  setPaused,
  centerFrequency,
  span,
  onFrequencyChange,
  cardRef,
  liveMetadata,
  signals,
  carriers,
  selectedStreamId,
  onSelectCarrier,
}: RealTimeSpectrumPanelProps) {
  const { theme } = useTheme();

  // Local editable inputs for center frequency and span
  const [centerFreq, setCenterFreq] = useState<string>(() => centerFrequency.toFixed(3));
  const [spanFreq, setSpanFreq] = useState<string>(() => span.toFixed(0));

  // Configurable visualization parameters retained internally for future Advanced Settings exposure
  const brightness = 0.0;
  const contrast = 1.0;
  const gamma = 1.3;

  // Configurable power display settings matching professional spectrum analyzers
  const [refLevel, setRefLevel] = useState<number>(0);
  const [displayRange, setDisplayRange] = useState<number>(100);
  const [refLevelInput, setRefLevelInput] = useState<string>("0");
  const [displayRangeInput, setDisplayRangeInput] = useState<string>("100");
  const [isAutoRef, setIsAutoRef] = useState<boolean>(false);
  const [smoothedPeak, setSmoothedPeak] = useState<number | null>(null);

  useEffect(() => {
    setRefLevelInput(refLevel.toString());
  }, [refLevel]);

  useEffect(() => {
    setDisplayRangeInput(displayRange.toString());
  }, [displayRange]);

  const handleRefLevelSubmit = () => {
    const val = parseFloat(refLevelInput);
    if (!isNaN(val)) {
      setRefLevel(val);
    } else {
      setRefLevelInput(refLevel.toString());
    }
  };

  const handleDisplayRangeSubmit = () => {
    const val = parseFloat(displayRangeInput);
    if (!isNaN(val) && val > 0) {
      setDisplayRange(val);
    } else {
      setDisplayRangeInput(displayRange.toString());
    }
  };



  // Dynamic Peak tracking and auto-ref update logic (ready for UI engagement in future stages)
  useEffect(() => {
    if (!isAutoRef || !spectrum || !spectrum.power || spectrum.power.length === 0) return;
    const framePeak = Math.max(...spectrum.power);
    const alpha = 0.9; // Smooth smoothing factor
    setSmoothedPeak((prev) => {
      if (prev === null) return framePeak;
      return prev * alpha + framePeak * (1 - alpha);
    });
  }, [spectrum, isAutoRef]);

  useEffect(() => {
    if (isAutoRef && smoothedPeak !== null) {
      const targetRef = Math.ceil((smoothedPeak + 10) / 10) * 10;
      setRefLevel(targetRef);
    }
  }, [smoothedPeak, isAutoRef]);

  // Keep state synchronized when filters update
  useEffect(() => {
    setCenterFreq(centerFrequency.toFixed(3));
    setSpanFreq(span.toFixed(0));
  }, [centerFrequency, span]);

  const handleCenterFreqSubmit = () => {
    const parsedCenter = parseFloat(centerFreq);
    const parsedSpan = parseFloat(spanFreq);
    if (!isNaN(parsedCenter) && !isNaN(parsedSpan) && onFrequencyChange) {
      onFrequencyChange(parsedCenter, parsedSpan);
    }
  };

  const handleSpanFreqSubmit = () => {
    const parsedCenter = parseFloat(centerFreq);
    const parsedSpan = parseFloat(spanFreq);
    if (!isNaN(parsedCenter) && !isNaN(parsedSpan) && onFrequencyChange) {
      onFrequencyChange(parsedCenter, parsedSpan);
    }
  };

  const intensityGradient = useMemo(
    () => ({
      background: `linear-gradient(90deg, ${INTENSITY_STOPS.map((stop) => stop.color).join(", ")})`,
    }),
    [],
  );

  return (
    <div ref={cardRef} style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
      <Card style={{ display: "flex", flexDirection: "column", gap: theme.spacing.lg, minHeight: 0 }}>
        {/* Live Decodio Metadata Status Bar */}
        {liveMetadata && (
          <div style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "16px",
            padding: "8px 14px",
            borderRadius: theme.radius.md,
            background: theme.colors.surfaceAlt,
            border: `1px solid ${theme.colors.border}`,
            fontSize: "12px",
            fontFamily: theme.typography.fontFamily,
            color: theme.colors.textPrimary,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: 700 }}>
              <span style={{
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                backgroundColor:
                  liveMetadata.wsStatus === "connected" ? "#22c55e" :
                    liveMetadata.wsStatus === "connecting" ? "#eab308" : "#ef4444",
                boxShadow: liveMetadata.wsStatus === "connected" ? "0 0 8px #22c55e" : "none",
              }} />
              <span style={{
                color:
                  liveMetadata.wsStatus === "connected" ? "#22c55e" :
                    liveMetadata.wsStatus === "connecting" ? "#eab308" : "#ef4444",
                textTransform: "uppercase",
                letterSpacing: "0.5px",
              }}>
                {liveMetadata.wsStatus === "connected" ? "CONNECTED" : liveMetadata.wsStatus === "connecting" ? "CONNECTING" : "DISCONNECTED"}
              </span>
            </div>

            <div style={{ width: "1px", height: "14px", background: theme.colors.border }} />

            <div><span style={{ color: theme.colors.textSecondary }}>Device:</span> <strong style={{ color: theme.colors.primary }}>#{liveMetadata.deviceId}</strong></div>
            <div><span style={{ color: theme.colors.textSecondary }}>FFT Bins:</span> <strong>{liveMetadata.fftSize.toLocaleString()}</strong></div>
            <div><span style={{ color: theme.colors.textSecondary }}>FPS:</span> <strong>{liveMetadata.fps}</strong></div>
            <div><span style={{ color: theme.colors.textSecondary }}>Frames:</span> <strong>{liveMetadata.frameCount.toLocaleString()}</strong></div>
            <div><span style={{ color: theme.colors.textSecondary }}>Updated:</span> <strong>{liveMetadata.lastTimestamp ? new Date(liveMetadata.lastTimestamp).toLocaleTimeString() : "—"}</strong></div>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: theme.spacing.lg, alignItems: "center" }}>
          <div>
            <div style={{
              fontWeight: 600,
              fontSize: "15px",
              color: theme.colors.primary,
              fontFamily: theme.typography.fontFamily,
              letterSpacing: "0.8px",
              textTransform: "uppercase" as const,
              marginBottom: theme.spacing.xs
            }}>
              REAL-TIME VIEW
            </div>
          </div>

          {/* Compact horizontal controls: Center Freq | Span | Ref Level | Range */}
          <div style={{ display: "flex", alignItems: "center", gap: theme.spacing.md, flexWrap: "wrap", justifyContent: "flex-end" }}>
            {/* Center Freq control */}
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ color: theme.colors.textPrimary, fontSize: "13px", fontWeight: 600, fontFamily: theme.typography.fontFamily }}>Center Freq</span>
              <input
                type="text"
                value={centerFreq}
                onChange={(e) => setCenterFreq(e.target.value)}
                onBlur={handleCenterFreqSubmit}
                onKeyDown={(e) => { if (e.key === "Enter") handleCenterFreqSubmit(); }}
                style={{ width: "90px", padding: "4px 8px", border: `1px solid ${theme.colors.border}`, borderRadius: theme.radius.sm, background: theme.colors.surface, color: theme.colors.textPrimary, fontSize: "13px", fontFamily: "monospace", textAlign: "center", outline: "none" }}
              />
              <span style={{ color: theme.colors.textSecondary, fontSize: "13px", fontWeight: 500, fontFamily: theme.typography.fontFamily }}>MHz</span>
            </div>

            {/* Span control */}
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ color: theme.colors.textPrimary, fontSize: "13px", fontWeight: 600, fontFamily: theme.typography.fontFamily }}>Span</span>
              <input
                type="text"
                value={spanFreq}
                onChange={(e) => setSpanFreq(e.target.value)}
                onBlur={handleSpanFreqSubmit}
                onKeyDown={(e) => { if (e.key === "Enter") handleSpanFreqSubmit(); }}
                style={{ width: "70px", padding: "4px 8px", border: `1px solid ${theme.colors.border}`, borderRadius: theme.radius.sm, background: theme.colors.surface, color: theme.colors.textPrimary, fontSize: "13px", fontFamily: "monospace", textAlign: "center", outline: "none" }}
              />
              <span style={{ color: theme.colors.textSecondary, fontSize: "13px", fontWeight: 500, fontFamily: theme.typography.fontFamily }}>MHz</span>
            </div>

            {/* Ref Level control */}
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ color: theme.colors.textPrimary, fontSize: "13px", fontWeight: 600, fontFamily: theme.typography.fontFamily }}>Ref Level</span>
              <input
                type="text"
                value={refLevelInput}
                onChange={(e) => setRefLevelInput(e.target.value)}
                onBlur={handleRefLevelSubmit}
                onKeyDown={(e) => { if (e.key === "Enter") handleRefLevelSubmit(); }}
                style={{ width: "70px", padding: "4px 8px", border: `1px solid ${theme.colors.border}`, borderRadius: theme.radius.sm, background: theme.colors.surface, color: theme.colors.textPrimary, fontSize: "13px", fontFamily: "monospace", textAlign: "center", outline: "none" }}
              />
              <span style={{ color: theme.colors.textSecondary, fontSize: "13px", fontWeight: 500, fontFamily: theme.typography.fontFamily }}>dBm</span>
            </div>

            {/* Range control */}
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ color: theme.colors.textPrimary, fontSize: "13px", fontWeight: 600, fontFamily: theme.typography.fontFamily }}>Range</span>
              <input
                type="text"
                value={displayRangeInput}
                onChange={(e) => setDisplayRangeInput(e.target.value)}
                onBlur={handleDisplayRangeSubmit}
                onKeyDown={(e) => { if (e.key === "Enter") handleDisplayRangeSubmit(); }}
                style={{ width: "70px", padding: "4px 8px", border: `1px solid ${theme.colors.border}`, borderRadius: theme.radius.sm, background: theme.colors.surface, color: theme.colors.textPrimary, fontSize: "13px", fontFamily: "monospace", textAlign: "center", outline: "none" }}
              />
              <span style={{ color: theme.colors.textSecondary, fontSize: "13px", fontWeight: 500, fontFamily: theme.typography.fontFamily }}>dB</span>
            </div>
          </div>
        </div>

        <div style={{ display: "grid", gap: theme.spacing.lg, minHeight: 0 }}>
          {displayMode !== "waterfall" && (
            <div style={{ minHeight: 320, position: "relative" }}>
              <FrequencyPowerCard
                spectrum={spectrum}
                refLevel={refLevel}
                displayRange={displayRange}
                centerFrequency={centerFrequency}
                span={span}
                signals={signals}
                carriers={carriers}
                selectedStreamId={selectedStreamId}
                onSelectCarrier={onSelectCarrier}
              />
              {/* Paused overlay intentionally removed (visual-only change). */}
            </div>
          )}
          {displayMode !== "spectrum" && (
            <div style={{ minHeight: 320, position: "relative" }}>
              <WaterfallCard
                rows={waterfallRows}
                timestamps={waterfallTimestamps}
                refLevel={refLevel}
                displayRange={displayRange}
                centerFrequency={centerFrequency}
                span={span}
                brightnessDb={brightness}
                contrast={contrast}
                gamma={gamma}
              />
              {/* Paused overlay intentionally removed (visual-only change). */}
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: theme.spacing.sm }}>
          {/* <div style={{ fontWeight: 700, color: theme.colors.primary }}>Signal Intensity (dBm)</div>
          <div style={{ display: "flex", alignItems: "center", gap: theme.spacing.sm }}>
            <div style={{ flex: 1, height: 12, borderRadius: theme.radius.sm, ...intensityGradient }} />
            <div style={{ display: "flex", gap: theme.spacing.sm, color: theme.colors.textSecondary, fontSize: 12 }}>
              {INTENSITY_STOPS.map((stop) => (
                <span key={stop.label}>{stop.label}</span>
              ))}
            </div>
          </div> */}

          <div>
            {/* <div style={{ fontWeight: 700, color: theme.colors.primary, marginBottom: theme.spacing.sm }}>Display Mode</div> */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
              <button type="button" onClick={() => setDisplayMode("waterfall")} style={buttonStyle(displayMode === "waterfall", theme)}>
                Waterfall
              </button>
              <button type="button" onClick={() => setDisplayMode("spectrum")} style={buttonStyle(displayMode === "spectrum", theme)}>
                Spectrum
              </button>
              <button type="button" onClick={() => setDisplayMode("both")} style={buttonStyle(displayMode === "both", theme)}>
                Both
              </button>
              <button
                type="button"
                onClick={() => setPaused(!paused)}
                style={statusButtonStyle(paused, theme)}
              >
                {paused ? "▶ Resume" : "⏸ Pause"}
              </button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

export default memo(RealTimeSpectrumPanel);
