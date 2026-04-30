/**
 * FullscreenPanel — wraps any panel with single-source-of-truth fullscreen.
 * Uses FullscreenContext so only ONE panel can be fullscreen at a time.
 * All other panels are dimmed when one is active.
 *
 * Triggers:
 *  • Double-click panel header area
 *  • ⛶ button (top-right)
 *  • ESC key (global, handled by context)
 */
import React, { useCallback } from "react";
import { useFullscreen } from "../context/FullscreenContext";

const BORDER = "#0e2a45";

interface Props {
  id:       string;
  children: React.ReactNode;
  style?:   React.CSSProperties;
}

export default function FullscreenPanel({ id, children, style }: Props) {
  const { enter, exit, isActive, anyActive } = useFullscreen();
  const fs = isActive(id);

  const toggle = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    fs ? exit() : enter(id);
  }, [fs, id, enter, exit]);

  const handleDoubleClick = useCallback(() => {
    if (!fs) enter(id);
  }, [fs, id, enter]);

  // ── Styles ────────────────────────────────────────────────────────────────
  const normalStyle: React.CSSProperties = {
    position: "relative",
    height: "100%",
    // Dim when another panel is fullscreen
    opacity:    anyActive && !fs ? 0.12 : 1,
    transition: "opacity 0.2s ease",
    pointerEvents: anyActive && !fs ? "none" : "auto",
    ...style,
  };

  const fullscreenStyle: React.CSSProperties = {
    position:      "fixed",
    inset:         0,
    zIndex:        9999,
    background:    "#020810",
    border:        `1px solid ${BORDER}`,
    borderRadius:  0,
    display:       "flex",
    flexDirection: "column",
    overflow:      "hidden",
    animation:     "adFsIn 0.18s ease",
    opacity:       1,
    pointerEvents: "auto",
  };

  return (
    <>
      {/* Backdrop — click to exit */}
      {fs && (
        <div
          onClick={exit}
          style={{
            position: "fixed", inset: 0,
            zIndex: 9998,
            background: "rgba(2,8,16,0.75)",
            backdropFilter: "blur(2px)",
          }}
        />
      )}

      <div
        onDoubleClick={handleDoubleClick}
        style={fs ? fullscreenStyle : normalStyle}
      >
        {children}

        {/* Toggle button */}
        <button
          onClick={toggle}
          title={fs ? "Exit fullscreen (ESC)" : "Fullscreen"}
          style={{
            position:   "absolute",
            top:        7,
            right:      8,
            zIndex:     10000,
            width:      22,
            height:     22,
            borderRadius: 4,
            border:     `1px solid ${fs ? "#ef444460" : BORDER}`,
            background: "rgba(6,13,26,0.85)",
            color:      fs ? "#ef4444" : "#8ba3c0",
            fontSize:   12,
            cursor:     "pointer",
            display:    "flex",
            alignItems: "center",
            justifyContent: "center",
            padding:    0,
            transition: "color 0.15s, border-color 0.15s",
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLButtonElement).style.color = fs ? "#ef4444" : "#00e5ff";
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLButtonElement).style.color = fs ? "#ef4444" : "#8ba3c0";
          }}
        >
          {fs ? "✕" : "⛶"}
        </button>
      </div>

      <style>{`
        @keyframes adFsIn {
          from { opacity: 0; transform: scale(0.97); }
          to   { opacity: 1; transform: scale(1); }
        }
      `}</style>
    </>
  );
}
