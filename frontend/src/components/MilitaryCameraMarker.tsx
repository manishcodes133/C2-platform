import React from "react";

export interface MilitaryCameraMarkerProps {
  status: string;
  zoom?: number;
  className?: string;
  style?: React.CSSProperties;
}

export function getMilitaryCameraSvg(status: string, zoom: number = 13): string {
  const candidate = String(status).toUpperCase();
  const normalizedStatus = ["ACTIVE", "ONLINE", "OFFLINE", "INACTIVE", "UNKNOWN", "ERROR", "FAILED"].includes(candidate)
    ? candidate : "UNKNOWN";
  // ACTIVE / ONLINE -> cyan/teal glow
  // OFFLINE / INACTIVE / UNKNOWN -> muted slate/grey glow and low opacity
  // ERROR / FAILED -> red glow
  const isOffline = normalizedStatus === "OFFLINE" || normalizedStatus === "INACTIVE" || normalizedStatus === "UNKNOWN";
  const isError = normalizedStatus === "ERROR" || normalizedStatus === "FAILED";
  
  // Opacity & colors
  const opacity = isOffline ? 0.45 : 1;
  const glowColor = isError ? "#ef4444" : (isOffline ? "#64748b" : "#00f5d4");
  const glowOpacity = isOffline ? "0.2" : "0.85";
  const circleGlowOpacity = isOffline ? "0.3" : "0.9";

  // Sizing responsive to zoom: ~40-60px wide, ~45-65px high at zoom 13.
  const scale = 0.75 + (zoom - 10) * 0.07;
  const zoomScale = Math.max(0.7, Math.min(1.35, scale));
  const width = Math.round(52 * zoomScale);
  const height = Math.round(56 * zoomScale);

  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 64 64" style="opacity: ${opacity}; overflow: visible;">
      <defs>
        <!-- Glow filter -->
        <filter id="cctv-glow-${normalizedStatus}" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.5" result="blur" />
          <feComposite in="SourceGraphic" in2="blur" operator="over" />
        </filter>
        <!-- Olive green body gradient -->
        <linearGradient id="olive-body-${normalizedStatus}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#73896b" />
          <stop offset="50%" stop-color="#4E5D4A" />
          <stop offset="100%" stop-color="#2D382A" />
        </linearGradient>
        <linearGradient id="olive-highlight-${normalizedStatus}" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#93a88b" />
          <stop offset="100%" stop-color="#5a6c56" />
        </linearGradient>
        <!-- Dark metallic gradient -->
        <linearGradient id="dark-metal-${normalizedStatus}" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#2e3530" />
          <stop offset="50%" stop-color="#474f49" />
          <stop offset="100%" stop-color="#1b201d" />
        </linearGradient>
        <!-- Base glow radial gradient -->
        <radialGradient id="base-glow-grad-${normalizedStatus}" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="${glowColor}" stop-opacity="${glowOpacity}" />
          <stop offset="100%" stop-color="${glowColor}" stop-opacity="0" />
        </radialGradient>
      </defs>

      <!-- 1. Tactical Glow Base -->
      <ellipse cx="32" cy="54" rx="22" ry="6" fill="url(#base-glow-grad-${normalizedStatus})" />
      <ellipse cx="32" cy="54" rx="17" ry="4.5" fill="none" stroke="${glowColor}" stroke-width="1.8" filter="url(#cctv-glow-${normalizedStatus})" opacity="${circleGlowOpacity}" />

      <!-- 2. Mounting Stem / Pedestal -->
      <!-- Base plate -->
      <ellipse cx="32" cy="54" rx="6" ry="2" fill="#1b201d" stroke="#373e39" stroke-width="0.5" />
      <!-- Stem -->
      <path d="M 32 54 L 32 38" stroke="url(#dark-metal-${normalizedStatus})" stroke-width="4.5" stroke-linecap="round" />
      <!-- Hinge / Joint -->
      <circle cx="32" cy="38" r="3.5" fill="#2d382a" stroke="#1b201d" stroke-width="1" />
      <!-- Connector bracket to camera body -->
      <path d="M 32 38 L 26 31" stroke="url(#dark-metal-${normalizedStatus})" stroke-width="3" stroke-linecap="round" />

      <!-- 3. Camera Body & Sunshield (Horizontal Capsule, tilted slightly down, facing left) -->
      <g transform="translate(32,34) rotate(-12) translate(-32,-34)">
        <!-- Back cylinder cap -->
        <path d="M 44 26 C 45.5 26, 46.5 27.5, 46.5 29 L 46.5 33 C 46.5 34.5, 45.5 36, 44 36 Z" fill="#20271e" />
        <!-- Main Camera Housing (olive green) -->
        <rect x="20" y="25" width="24" height="12" rx="2" fill="url(#olive-body-${normalizedStatus})" stroke="#20271e" stroke-width="0.8" />
        <!-- Sunshield / Visor (olive green, extends forward) -->
        <path d="M 12 21 L 45 22 L 44 25 L 16 24 Z" fill="url(#olive-highlight-${normalizedStatus})" stroke="#2d382a" stroke-width="0.5" />
        <!-- Front Bezel / Lens Ring (dark metal) -->
        <rect x="18" y="25" width="3" height="12" fill="url(#dark-metal-${normalizedStatus})" stroke="#1b201d" stroke-width="0.5" />
        <!-- Lens faceplate (pitch black) -->
        <path d="M 18 25 A 1.5 6 0 0 0 18 37 Z" fill="#0c0e0d" />
        <!-- Lens glass / aperture (dark blue/black) -->
        <ellipse cx="18" cy="31" rx="0.6" fill="#111c24" />
        <!-- Lens optical reflection (cyan) -->
        <circle cx="17.7" cy="30.2" r="0.4" fill="${glowColor}" />
      </g>
    </svg>
  `.trim();
}

export const MilitaryCameraMarker: React.FC<MilitaryCameraMarkerProps> = ({
  status,
  zoom = 13,
  className = "",
  style = {},
}) => {
  const svgHtml = getMilitaryCameraSvg(status, zoom);
  return (
    <div
      className={`military-camera-marker ${className}`}
      style={{
        display: "inline-block",
        lineHeight: 0,
        ...style,
      }}
      dangerouslySetInnerHTML={{ __html: svgHtml }}
    />
  );
};
