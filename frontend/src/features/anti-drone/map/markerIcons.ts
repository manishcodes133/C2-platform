/**
 * Tactical marker icon factory
 * Returns L.DivIcon SVG markers — no external image dependencies.
 * Supports: threat level colors, heading rotation, locked/pulsing state.
 */
import L from "leaflet";

export type ThreatLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

const THREAT_COLOR: Record<ThreatLevel, string> = {
  LOW:      "#4ade80",
  MEDIUM:   "#fbbf24",
  HIGH:     "#f97316",
  CRITICAL: "#ef4444",
};

/** Arrow-shaped drone marker with heading rotation */
export function makeDroneIcon(
  threat: ThreatLevel,
  heading: number,
  isLocked: boolean,
  isDimmed: boolean,
  isApproaching: boolean,
): L.DivIcon {
  const color   = THREAT_COLOR[threat];
  const opacity = isDimmed ? 0.35 : 1;
  const size    = isLocked ? 36 : 28;
  const half    = size / 2;

  // Arrow SVG pointing up (north), rotated by heading
  const pulse = (threat === "CRITICAL" || isLocked)
    ? `<circle cx="${half}" cy="${half}" r="${half - 2}" fill="none" stroke="${color}" stroke-width="1.5" opacity="0.5" class="tac-pulse"/>`
    : "";

  const lockRing = isLocked
    ? `<rect x="2" y="2" width="${size - 4}" height="${size - 4}" rx="3" fill="none" stroke="${color}" stroke-width="1.5" stroke-dasharray="4 3"/>`
    : "";

  const approachArrow = isApproaching
    ? `<polygon points="${half},4 ${half - 4},10 ${half + 4},10" fill="#ef4444" opacity="0.9"/>`
    : "";

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"
         style="transform:rotate(${heading}deg);transform-origin:center;opacity:${opacity}">
      ${pulse}
      ${lockRing}
      <!-- Drone body: diamond -->
      <polygon points="${half},${half - 10} ${half + 7},${half} ${half},${half + 10} ${half - 7},${half}"
               fill="${color}33" stroke="${color}" stroke-width="1.5"/>
      <!-- Center dot -->
      <circle cx="${half}" cy="${half}" r="3" fill="${color}"/>
      <!-- Heading tick -->
      <line x1="${half}" y1="${half - 10}" x2="${half}" y2="${half - 14}"
            stroke="${color}" stroke-width="2" stroke-linecap="round"/>
      ${approachArrow}
    </svg>`;

  return L.divIcon({
    html: svg,
    className: "",
    iconSize:   [size, size],
    iconAnchor: [half, half],
    tooltipAnchor: [half + 2, -half],
  });
}

/** Base station marker */
export function makeBaseIcon(): L.DivIcon {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
      <circle cx="16" cy="16" r="14" fill="rgba(167,139,250,0.15)" stroke="#a78bfa" stroke-width="2"/>
      <circle cx="16" cy="16" r="6"  fill="rgba(167,139,250,0.4)"  stroke="#a78bfa" stroke-width="1.5"/>
      <circle cx="16" cy="16" r="2"  fill="#a78bfa"/>
      <line x1="16" y1="2"  x2="16" y2="8"  stroke="#a78bfa" stroke-width="1.5"/>
      <line x1="16" y1="24" x2="16" y2="30" stroke="#a78bfa" stroke-width="1.5"/>
      <line x1="2"  y1="16" x2="8"  y2="16" stroke="#a78bfa" stroke-width="1.5"/>
      <line x1="24" y1="16" x2="30" y2="16" stroke="#a78bfa" stroke-width="1.5"/>
    </svg>`;
  return L.divIcon({ html: svg, className: "", iconSize: [32, 32], iconAnchor: [16, 16] });
}

/** Inject CSS for pulse animation once */
let _injected = false;
export function injectMapStyles(): void {
  if (_injected || typeof document === "undefined") return;
  _injected = true;
  const s = document.createElement("style");
  s.textContent = `
    @keyframes tacPulse {
      0%   { opacity: 0.6; r: 12; }
      50%  { opacity: 0.15; r: 18; }
      100% { opacity: 0.6; r: 12; }
    }
    .tac-pulse { animation: tacPulse 1.2s ease-in-out infinite; }
    .leaflet-container { font-family: 'Inter', monospace; }
    .tac-tooltip {
      background: rgba(5,11,20,0.92) !important;
      border: 1px solid #12344d !important;
      color: #d0e8f8 !important;
      font-size: 10px !important;
      font-family: monospace !important;
      border-radius: 5px !important;
      padding: 4px 8px !important;
      white-space: nowrap !important;
    }
    .tac-tooltip.leaflet-tooltip-top::before { border-top-color: #12344d !important; }
    .tac-popup .leaflet-popup-content-wrapper {
      background: rgba(5,11,20,0.95) !important;
      border: 1px solid #12344d !important;
      border-radius: 8px !important;
      color: #d0e8f8 !important;
      box-shadow: 0 4px 20px rgba(0,0,0,0.5) !important;
    }
    .tac-popup .leaflet-popup-tip { background: rgba(5,11,20,0.95) !important; }
    .tac-popup .leaflet-popup-close-button { color: #5a7a94 !important; }
  `;
  document.head.appendChild(s);
}
