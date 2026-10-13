/**
 * RadarDiagnosticsPopup.tsx
 *
 * Industrial-grade Radar Diagnostics HUD overlay for Radar C2 display cards.
 * Displays comprehensive diagnostic telemetry:
 * - Radar ID (with click-to-copy & full tooltip)
 * - Scope dimensions & device pixel ratio
 * - Operational Range
 * - Bearing & FOV coverage
 * - Tracked target count & critical threat alerts
 * - TCP / IP connection endpoint
 * - Real-time connection & health status
 *
 * Conforms to military C2 high-contrast visual standards across Dark & Light modes.
 */
import React, { useCallback, useEffect, useState } from "react";

export interface RadarDiagnosticsPopupProps {
  radarId: string;
  radarName: string;
  radarColor: string;
  canvasSide: number;
  dpr: number;
  effectiveRangeKm: number;
  bearingDeg?: number;
  fovDeg?: number;
  targetsCount: number;
  criticalCount: number;
  effectiveStatus: string;
  statusColor: string;
  ipAddress?: string;
  port?: number;
  isDark: boolean;
  onClose: () => void;
}

export const RadarDiagnosticsPopup: React.FC<RadarDiagnosticsPopupProps> = React.memo(
  function RadarDiagnosticsPopup({
    radarId,
    radarName,
    radarColor,
    canvasSide,
    dpr,
    effectiveRangeKm,
    bearingDeg,
    fovDeg,
    targetsCount,
    criticalCount,
    effectiveStatus,
    statusColor,
    ipAddress,
    port,
    isDark,
    onClose,
  }) {
    const [copied, setCopied] = useState<boolean>(false);

    // Close on Escape key press
    useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          onClose();
        }
      };
      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
    }, [onClose]);

    const handleCopyId = useCallback(
      (e: React.MouseEvent) => {
        e.stopPropagation();
        if (navigator?.clipboard?.writeText) {
          navigator.clipboard.writeText(radarId)
            .then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            })
            .catch(() => {});
        }
      },
      [radarId],
    );

    // Theme color tokens
    const bgSurface = isDark ? "rgba(6, 17, 30, 0.95)" : "rgba(255, 255, 255, 0.97)";
    const textPrimary = isDark ? "#f8fafc" : "#0f172a";
    const textSecondary = isDark ? "#94a3b8" : "#64748b";
    const borderDim = isDark ? "rgba(148, 163, 184, 0.14)" : "rgba(15, 23, 42, 0.10)";
    const badgeBg = isDark ? "rgba(255, 255, 255, 0.05)" : "rgba(0, 0, 0, 0.04)";

    const shortId =
      radarId.length > 16
        ? `${radarId.slice(0, 8)}...${radarId.slice(-6)}`
        : radarId;

    return (
      <div
        role="dialog"
        aria-label={`Diagnostics for ${radarName}`}
        onClick={(e) => e.stopPropagation()}
        style={{
          position: "absolute",
          top: 8,
          left: 8,
          width: 296,
          maxWidth: "calc(100% - 16px)",
          background: bgSurface,
          backdropFilter: "blur(12px)",
          WebkitBackdropFilter: "blur(12px)",
          border: `1px solid ${radarColor}70`,
          borderRadius: 8,
          boxShadow: isDark
            ? `0 12px 32px rgba(0, 0, 0, 0.7), 0 0 16px ${radarColor}22`
            : "0 8px 24px rgba(0, 40, 80, 0.18)",
          zIndex: 35,
          pointerEvents: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 0,
          overflow: "hidden",
          animation: "adRadarPopupFadeIn 0.18s ease-out",
        }}
      >
        {/* ── Header ──────────────────────────────────────────────────────── */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "8px 12px",
            borderBottom: `1px solid ${borderDim}`,
            background: isDark ? "rgba(255, 255, 255, 0.02)" : "rgba(0, 0, 0, 0.02)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                background: radarColor,
                boxShadow: `0 0 6px ${radarColor}`,
                flexShrink: 0,
              }}
            />
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: "0.6px",
                textTransform: "uppercase",
                color: textPrimary,
                fontFamily: "'Inter', sans-serif",
                whiteSpace: "nowrap",
              }}
            >
              RADAR DIAGNOSTICS
            </span>
            <span
              style={{
                fontSize: 9,
                fontWeight: 700,
                fontFamily: "'Roboto Mono', monospace",
                padding: "1px 6px",
                borderRadius: 3,
                background: `${radarColor}20`,
                color: radarColor,
                border: `1px solid ${radarColor}45`,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                maxWidth: 90,
              }}
              title={radarName}
            >
              {radarName}
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            title="Close Diagnostics (Esc)"
            aria-label="Close Diagnostics"
            style={{
              background: "transparent",
              border: "none",
              color: textSecondary,
              cursor: "pointer",
              padding: "2px 6px",
              borderRadius: 4,
              fontSize: 13,
              fontWeight: 700,
              lineHeight: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transition: "color 0.15s ease, background 0.15s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = isDark ? "#ffffff" : "#000000";
              e.currentTarget.style.background = isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.06)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = textSecondary;
              e.currentTarget.style.background = "transparent";
            }}
          >
            ✕
          </button>
        </div>

        {/* ── Body: Structured 2-column key/value telemetry ─────────────── */}
        <div style={{ padding: "8px 12px", display: "flex", flexDirection: "column", gap: 6 }}>
          {/* 1. Radar ID */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: textSecondary, textTransform: "uppercase", letterSpacing: "0.5px" }}>
              Radar ID
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <span
                style={{
                  fontSize: 11,
                  fontFamily: "'Roboto Mono', monospace",
                  fontWeight: 600,
                  color: isDark ? "#cbd5e1" : "#334155",
                  userSelect: "all",
                }}
                title={`Click to copy: ${radarId}`}
              >
                {shortId}
              </span>
              <button
                type="button"
                onClick={handleCopyId}
                title={copied ? "Copied to clipboard!" : `Copy full ID: ${radarId}`}
                aria-label="Copy Radar ID"
                style={{
                  fontSize: 9,
                  fontWeight: 700,
                  fontFamily: "'Roboto Mono', monospace",
                  padding: "1px 5px",
                  borderRadius: 3,
                  border: `1px solid ${copied ? "#10b981" : borderDim}`,
                  background: copied ? "rgba(16, 185, 129, 0.2)" : badgeBg,
                  color: copied ? "#10b981" : textSecondary,
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
              >
                {copied ? "COPIED" : "COPY"}
              </button>
            </div>
          </div>

          {/* 2. Scope Dimensions */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: textSecondary, textTransform: "uppercase", letterSpacing: "0.5px" }}>
              Scope
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <span style={{ fontSize: 11, fontFamily: "'Roboto Mono', monospace", fontWeight: 700, color: textPrimary }}>
                {canvasSide}×{canvasSide}px
              </span>
              <span
                style={{
                  fontSize: 9,
                  fontWeight: 600,
                  fontFamily: "'Roboto Mono', monospace",
                  padding: "1px 4px",
                  borderRadius: 3,
                  background: badgeBg,
                  color: textSecondary,
                  border: `1px solid ${borderDim}`,
                }}
              >
                DPR {typeof dpr === "number" ? dpr.toFixed(2).replace(/\.?0+$/, "") : "1"}
              </span>
            </div>
          </div>

          {/* 3. Range */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: textSecondary, textTransform: "uppercase", letterSpacing: "0.5px" }}>
              Range
            </span>
            <span
              style={{
                fontSize: 12,
                fontFamily: "'Roboto Mono', monospace",
                fontWeight: 800,
                color: radarColor,
              }}
            >
              {effectiveRangeKm < 10 ? `${effectiveRangeKm.toFixed(2)} km` : `${effectiveRangeKm.toFixed(1)} km`}
            </span>
          </div>

          {/* 4. Bearing / FOV */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: textSecondary, textTransform: "uppercase", letterSpacing: "0.5px" }}>
              Bearing / FOV
            </span>
            <span style={{ fontSize: 11, fontFamily: "'Roboto Mono', monospace", fontWeight: 700, color: textPrimary }}>
              {bearingDeg !== undefined && fovDeg !== undefined && fovDeg < 360
                ? `${bearingDeg}° / ${fovDeg}°`
                : `${bearingDeg ?? 0}° / 360° (OMNI)`}
            </span>
          </div>

          {/* 5. Targets */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: textSecondary, textTransform: "uppercase", letterSpacing: "0.5px" }}>
              Targets
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span
                style={{
                  fontSize: 11,
                  fontFamily: "'Roboto Mono', monospace",
                  fontWeight: 700,
                  color: targetsCount > 0 ? (isDark ? "#4ade80" : "#16a34a") : textSecondary,
                }}
              >
                {targetsCount} active
              </span>
              {criticalCount > 0 && (
                <span
                  style={{
                    fontSize: 9,
                    fontWeight: 800,
                    fontFamily: "'Roboto Mono', monospace",
                    color: "#f87171",
                    background: "rgba(239, 68, 68, 0.15)",
                    border: "1px solid rgba(239, 68, 68, 0.4)",
                    padding: "0 4px",
                    borderRadius: 3,
                  }}
                >
                  {criticalCount} CRIT
                </span>
              )}
            </div>
          </div>

          {/* 6. Connection Endpoint */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: textSecondary, textTransform: "uppercase", letterSpacing: "0.5px" }}>
              Connection
            </span>
            <span
              style={{
                fontSize: 11,
                fontFamily: "'Roboto Mono', monospace",
                fontWeight: 600,
                color: isDark ? "#cbd5e1" : "#334155",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                maxWidth: 160,
              }}
              title={ipAddress ? `${ipAddress}:${port ?? "N/A"}` : "TCP / AUTO"}
            >
              {ipAddress ? `${ipAddress}:${port ?? ""}` : "TCP / AUTO"}
            </span>
          </div>

          {/* 7. Status */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
              paddingTop: 4,
              borderTop: `1px solid ${borderDim}`,
              marginTop: 2,
            }}
          >
            <span style={{ fontSize: 10, fontWeight: 700, color: textSecondary, textTransform: "uppercase", letterSpacing: "0.5px" }}>
              Status
            </span>
            <span
              style={{
                fontSize: 10,
                fontWeight: 800,
                fontFamily: "'Roboto Mono', monospace",
                color: statusColor,
                background: `${statusColor}18`,
                border: `1px solid ${statusColor}50`,
                padding: "2px 8px",
                borderRadius: 4,
                letterSpacing: "0.6px",
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              <span
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: "50%",
                  background: statusColor,
                  boxShadow: `0 0 5px ${statusColor}`,
                }}
              />
              {effectiveStatus}
            </span>
          </div>
        </div>
      </div>
    );
  },
);

RadarDiagnosticsPopup.displayName = "RadarDiagnosticsPopup";
export default RadarDiagnosticsPopup;
