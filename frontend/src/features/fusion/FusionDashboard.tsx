import React, { useCallback, useEffect, useRef, useState } from "react";
import { useFusionData } from "./useFusionData";
import { exportAntiDronePDF } from "../anti-drone/exportAntiDronePDF";
import FullscreenPanel    from "../anti-drone/components/FullscreenPanel";
import DraggableGrid, { type GridItem } from "../anti-drone/components/DraggableGrid";
import FusionMap          from "./components/FusionMap";
import FusionTargetList   from "./components/FusionTargetList";
import FusionEventLog     from "./components/FusionEventLog";
import FusionStatusBar    from "./components/FusionStatusBar";
import AIAnalyticsPanel   from "./components/AIAnalyticsPanel";
import RadarPanel         from "../anti-drone/components/RadarPanel";
import FFTSpectrumPanel   from "../anti-drone/components/FFTSpectrumPanel";
import SpectrogramPanel   from "../anti-drone/components/SpectrogramPanel";
import SignalIntelPanel   from "../anti-drone/components/SignalIntelPanel";
import JammerPanel        from "../anti-drone/components/JammerPanel";
import CCTVPanel          from "../anti-drone/components/CCTVPanel";
import AssetPanel         from "../tracking/components/AssetPanel";
import VehiclePanel       from "../tracking/components/VehiclePanel";
import PersonnelPanel     from "../tracking/components/PersonnelPanel";
import TrackingAlerts     from "../tracking/components/TrackingAlerts";

const BG = "#04080f";

const DEFAULT_LAYOUT: GridItem[] = [
  { id: "map",        title: "Unified Map",          x: 0,  y: 0,  w: 8, h: 8, minW: 5, minH: 5 },
  { id: "targets",    title: "Fused Targets",        x: 8,  y: 0,  w: 4, h: 8, minW: 3, minH: 5 },
  { id: "radar",      title: "Radar Monitor",        x: 0,  y: 8,  w: 3, h: 5, minW: 2, minH: 4 },
  { id: "signal",     title: "Signal Intelligence",  x: 3,  y: 8,  w: 5, h: 5, minW: 3, minH: 4 },
  { id: "jammer",     title: "Jammer Control",       x: 8,  y: 8,  w: 4, h: 5, minW: 2, minH: 4 },
  { id: "fft",        title: "FFT Spectrum",         x: 0,  y: 13, w: 6, h: 5, minW: 4, minH: 4 },
  { id: "spectrogram",title: "Spectrogram",          x: 6,  y: 13, w: 6, h: 5, minW: 4, minH: 4 },
  { id: "cctv",       title: "CCTV AI",              x: 0,  y: 18, w: 4, h: 5, minW: 3, minH: 4 },
  { id: "assets",     title: "Assets",               x: 4,  y: 18, w: 4, h: 5, minW: 3, minH: 4 },
  { id: "vehicles",   title: "Vehicles",             x: 8,  y: 18, w: 4, h: 5, minW: 3, minH: 4 },
  { id: "personnel",  title: "Personnel",            x: 0,  y: 23, w: 4, h: 5, minW: 3, minH: 4 },
  { id: "tk-alerts",  title: "Tracking Alerts",      x: 4,  y: 23, w: 4, h: 5, minW: 3, minH: 4 },
  { id: "eventlog",   title: "Fusion Events",        x: 8,  y: 23, w: 4, h: 5, minW: 3, minH: 4 },
  { id: "ai-analytics", title: "AI Analytics",       x: 0,  y: 28, w: 12, h: 5, minW: 6, minH: 4 },
];

export default function FusionDashboard() {
  const {
    fusionState, adState, tkState,
    lockTarget, triggerSOS, clearSOS,
    toggleAutoJammer, manualJammer, stopJammer,
  } = useFusionData();

  const { fused, events, jammerActive, jammerFreq, autoJammer } = fusionState;
  const { radar, targets: adTargets } = adState;
  const { assets, vehicles, people, fences, alerts: tkAlerts } = tkState;

  const fftCanvasRef     = useRef<HTMLCanvasElement>(null);
  const spectroCanvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef     = useRef<HTMLDivElement>(null);
  const [containerW, setContainerW] = useState(1200);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setContainerW(el.clientWidth));
    ro.observe(el);
    setContainerW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const handleExportPDF = useCallback(() => {
    exportAntiDronePDF(adState, fftCanvasRef.current, spectroCanvasRef.current);
  }, [adState]);

  const renderPanel = useCallback((id: string) => {
    switch (id) {
      case "map":         return <FullscreenPanel id={id}><FusionMap fused={fused} assets={assets} vehicles={vehicles} people={people} fences={fences} radar={radar} systemIds={[]} /></FullscreenPanel>;
      case "targets":     return <FullscreenPanel id={id}><FusionTargetList targets={fused} onLock={lockTarget} /></FullscreenPanel>;
      case "radar":       return <FullscreenPanel id={id}><RadarPanel radar={radar} targets={adTargets} lockedTarget={adState.lockedTarget} /></FullscreenPanel>;
      case "signal":      return <FullscreenPanel id={id}><SignalIntelPanel targets={adTargets} /></FullscreenPanel>;
      case "jammer":      return <FullscreenPanel id={id}><JammerPanel jammerActive={jammerActive} jammerFreq={jammerFreq} onActivate={manualJammer} onStop={stopJammer} /></FullscreenPanel>;
      case "fft":         return <FullscreenPanel id={id}><FFTSpectrumPanel targets={adTargets} active={adTargets.length > 0} canvasRef={fftCanvasRef} /></FullscreenPanel>;
      case "spectrogram": return <FullscreenPanel id={id}><SpectrogramPanel targets={adTargets} active={adTargets.length > 0} canvasRef={spectroCanvasRef} /></FullscreenPanel>;
      case "cctv":        return <FullscreenPanel id={id}><CCTVPanel targets={adTargets} lockedTarget={adState.lockedTarget} /></FullscreenPanel>;
      case "assets":      return <FullscreenPanel id={id}><AssetPanel assets={assets} /></FullscreenPanel>;
      case "vehicles":    return <FullscreenPanel id={id}><VehiclePanel vehicles={vehicles} /></FullscreenPanel>;
      case "personnel":   return <FullscreenPanel id={id}><PersonnelPanel people={people} onSOS={triggerSOS} onClearSOS={clearSOS} /></FullscreenPanel>;
      case "tk-alerts":   return <FullscreenPanel id={id}><TrackingAlerts alerts={tkAlerts} /></FullscreenPanel>;
      case "eventlog":    return <FullscreenPanel id={id}><FusionEventLog events={events} /></FullscreenPanel>;
      case "ai-analytics": return <FullscreenPanel id={id}><AIAnalyticsPanel targets={fused} /></FullscreenPanel>;
      default: return null;
    }
  }, [fused, assets, vehicles, people, fences, radar, adTargets, adState, tkAlerts, events, jammerActive, jammerFreq, lockTarget, manualJammer, stopJammer, triggerSOS, clearSOS]);

  return (
    <div style={{ background: BG, display: "flex", flexDirection: "column", minHeight: "100%", gap: 12, padding: 14, fontFamily: "'Inter', system-ui, sans-serif", boxSizing: "border-box", overflowY: "auto" }}>

      <FusionStatusBar
        fused={fused} vehicles={vehicles} people={people}
        jammerActive={jammerActive} autoJammer={autoJammer}
        onToggleAutoJammer={toggleAutoJammer}
        onExportPDF={handleExportPDF}
      />

      <div ref={containerRef} style={{ flex: 1, position: "relative", minHeight: 2100 }}>
        <DraggableGrid items={DEFAULT_LAYOUT} containerWidth={containerW}>
          {renderPanel}
        </DraggableGrid>
      </div>

      <style>{`
        @keyframes adBlink { 0%,100%{opacity:1} 50%{opacity:0.2} }
      `}</style>
    </div>
  );
}
