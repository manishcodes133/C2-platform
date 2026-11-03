/**
 * PTZ Control Panel
 * =================
 * Floating panel for PTZ camera control — direction pad, zoom,
 * presets, and patrol toggle.
 * Supports continuous movement on press-and-hold (pointerdown / pointerup /
 * pointerleave / pointercancel) with touch device support.
 */

import { useState, useEffect } from "react";
import {
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Save,
  Home,
} from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import type { VMSCamera } from "../api";
import { usePTZ, type PTZDirection } from "../hooks/usePTZ";

// Slider is 1–100 (%); the PTZ API takes pct / 100 (0.01–1.0).
const SPEED_STORAGE_KEY = "ptz.speedPct";
const DEFAULT_SPEED_PCT = 50;
// Reference labels (positions on the 1–100 track)
const SPEED_MARKS = [
  { label: "Slow", pct: 20 },
  { label: "Medium", pct: 50 },
  { label: "Fast", pct: 100 },
] as const;

function loadSpeedPct(): number {
  try {
    const saved = Number(localStorage.getItem(SPEED_STORAGE_KEY));
    if (Number.isFinite(saved) && saved >= 1 && saved <= 100) return Math.round(saved);
  } catch {
    // localStorage unavailable
  }
  return DEFAULT_SPEED_PCT;
}

export default function PTZPanel({
  camera,
  onClose,
}: {
  camera: VMSCamera;
  onClose?: () => void;
}) {
  const { theme } = useTheme();
  const [selectedPreset, setSelectedPreset] = useState<string>("");
  const [patrol, setPatrol] = useState(false);
  const [speedPct, setSpeedPct] = useState<number>(loadSpeedPct);
  const speed = speedPct / 100;

  const selectSpeed = (pct: number) => {
    setSpeedPct(pct);
    try {
      localStorage.setItem(SPEED_STORAGE_KEY, String(pct));
    } catch {
      // ignore
    }
  };

  // PTZ hook with continuous press-and-hold movement
  const {
    startContinuousMove,
    stopContinuousMove,
    startContinuousZoom,
    stopContinuousZoom,
    home,
    goToPreset,
    presets,
    activeDirection,
    activeZoom,
    isMoving,
    loading,
    error,
  } = usePTZ(camera.id, camera.provider, speed);

  // Update selected preset when presets load
  useEffect(() => {
    if (presets.length > 0 && !selectedPreset) {
      setSelectedPreset(presets[0].id);
    }
  }, [presets, selectedPreset]);

  const handleHome = async () => {
    try {
      await home();
    } catch (err) {
      console.error("PTZ home failed:", err);
    }
  };

  const handleGoToPreset = async () => {
    if (!selectedPreset) return;
    try {
      await goToPreset(selectedPreset);
    } catch (err) {
      console.error("PTZ preset failed:", err);
    }
  };

  const dirBtn = (
    icon: React.ReactNode,
    direction: PTZDirection | "home",
    style?: React.CSSProperties
  ) => {
    const isHome = direction === "home";
    const isActive = !isHome && activeDirection === direction;

    return (
      <button
        type="button"
        onPointerDown={(e) => {
          if (e.button !== 0) return; // Only primary mouse button or touch
          e.preventDefault();
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // pointer capture may not be supported
          }
          if (isHome) {
            handleHome();
          } else {
            startContinuousMove(direction, "pointerdown");
          }
        }}
        onPointerUp={(e) => {
          if (!isHome) {
            stopContinuousMove("pointerup");
          }
          try {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          } catch {
            // ignore
          }
        }}
        onPointerLeave={(e) => {
          if (!isHome) {
            // If pointer capture is active on this element, the pointer is captured
            // and pointerup will fire even outside the button.
            // Only stop if pointer capture is NOT active.
            try {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                return;
              }
            } catch {
              // ignore
            }
            stopContinuousMove("pointerleave");
          }
        }}
        onPointerCancel={() => {
          if (!isHome) {
            stopContinuousMove("pointercancel");
          }
        }}
        onLostPointerCapture={() => {
          if (!isHome) {
            stopContinuousMove("lostpointercapture");
          }
        }}
        onContextMenu={(e) => e.preventDefault()}
        disabled={loading && !isMoving}
        style={{
          width: 42,
          height: 42,
          borderRadius: "50%",
          background: isActive
            ? "rgba(0,229,255,0.35)"
            : "rgba(255,255,255,0.08)",
          border: isActive
            ? "1px solid #00E5FF"
            : "1px solid rgba(255,255,255,.15)",
          backdropFilter: "blur(12px)",
          WebkitBackdropFilter: "blur(12px)",
          transition: "all .15s ease",
          boxShadow: isActive
            ? "0 0 18px rgba(0,229,255,.6), inset 0 0 10px rgba(0,229,255,.3)"
            : "0 4px 12px rgba(0,229,255,.15)",
          color: isActive ? "#FFFFFF" : "#00E5FF",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: loading && !isMoving ? "wait" : "pointer",
          touchAction: "none",
          userSelect: "none",
          WebkitUserSelect: "none",
          transform: isActive ? "scale(0.93)" : "scale(1)",
          ...style,
        }}
      >
        {icon}
      </button>
    );
  };

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        padding: 14,
        overflowY: "auto",
        boxSizing: "border-box",
        background: "transparent",
        userSelect: "none",
        WebkitUserSelect: "none",
      }}
    >
      {/* Header */}
      <div
        style={{
          marginBottom: 18,
        }}
      >
        <div
          style={{
            color: "#fff",
            fontSize: 14,
            fontWeight: 700,
          }}
        >
          PTZ Control
        </div>

        <div
          style={{
            color: "#9FA8B4",
            fontSize: 11,
          }}
        >
          {camera.name}
        </div>
      </div>

      {/* Camera selector */}
      <select
        value={camera.id}
        disabled
        style={{
          width: "100%",
          padding: "12px",
          borderRadius: 18,
          background: "rgba(255,255,255,.06)",
          border: "1px solid rgba(255,255,255,.12)",
          color: "#fff",
          marginTop: 10,
          marginBottom: 18,
        }}
      >
        <option value={camera.id}>{camera.name}</option>
      </select>

      {/* Direction Pad */}
      <div
        style={{
          position: "relative",
          width: "100%",
          maxWidth: 180,
          aspectRatio: "1",
          margin: "10px auto 20px auto",
          touchAction: "none",
        }}
      >
        {/* Up Left */}
        <div
          style={{
            position: "absolute",
            top: 15,
            left: 15,
          }}
        >
          {dirBtn(
            <ChevronUp size={16} style={{ transform: "rotate(-45deg)" }} />,
            "up-left"
          )}
        </div>

        {/* Up */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: "50%",
            transform: "translateX(-50%)",
          }}
        >
          {dirBtn(<ChevronUp size={22} />, "up")}
        </div>

        {/* Up Right */}
        <div
          style={{
            position: "absolute",
            top: 15,
            right: 15,
          }}
        >
          {dirBtn(
            <ChevronUp size={16} style={{ transform: "rotate(45deg)" }} />,
            "up-right"
          )}
        </div>

        {/* Left */}
        <div
          style={{
            position: "absolute",
            top: "50%",
            left: 0,
            transform: "translateY(-50%)",
          }}
        >
          {dirBtn(<ChevronLeft size={22} />, "left")}
        </div>

        {/* HOME */}
        <div
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
          }}
        >
          {dirBtn(<Home size={20} />, "home", {
            width: 58,
            height: 58,
            borderRadius: "50%",
            background: "rgba(0,229,255,.18)",
            border: "2px solid #00E5FF",
            boxShadow:
              "0 0 30px rgba(0,229,255,.45), inset 0 0 20px rgba(0,229,255,.15)",
          })}
        </div>

        {/* Right */}
        <div
          style={{
            position: "absolute",
            top: "50%",
            right: 0,
            transform: "translateY(-50%)",
          }}
        >
          {dirBtn(<ChevronRight size={18} />, "right")}
        </div>

        {/* Down Left */}
        <div
          style={{
            position: "absolute",
            bottom: 15,
            left: 15,
          }}
        >
          {dirBtn(
            <ChevronDown size={16} style={{ transform: "rotate(45deg)" }} />,
            "down-left"
          )}
        </div>

        {/* Down */}
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: "50%",
            transform: "translateX(-50%)",
          }}
        >
          {dirBtn(<ChevronDown size={22} />, "down")}
        </div>

        {/* Down Right */}
        <div
          style={{
            position: "absolute",
            bottom: 15,
            right: 15,
          }}
        >
          {dirBtn(
            <ChevronDown size={16} style={{ transform: "rotate(-45deg)" }} />,
            "down-right"
          )}
        </div>
      </div>

      {/* Zoom Controls */}
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          gap: 20,
          marginTop: 10,
          marginBottom: 20,
        }}
      >
        {/* Zoom Out */}
        <button
          type="button"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            startContinuousZoom("out", "pointerdown");
          }}
          onPointerUp={(e) => {
            stopContinuousZoom("pointerup");
            try {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            } catch {
              // ignore
            }
          }}
          onPointerLeave={(e) => {
            try {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                return;
              }
            } catch {
              // ignore
            }
            stopContinuousZoom("pointerleave");
          }}
          onPointerCancel={() => stopContinuousZoom("pointercancel")}
          onLostPointerCapture={() => stopContinuousZoom("lostpointercapture")}
          onContextMenu={(e) => e.preventDefault()}
          disabled={loading && !isMoving}
          title="Zoom Out (Hold to zoom continuously)"
          style={{
            width: 48,
            height: 48,
            borderRadius: "50%",
            background:
              activeZoom === "out"
                ? "rgba(0,229,255,0.35)"
                : "rgba(255,255,255,0.08)",
            backdropFilter: "blur(18px)",
            WebkitBackdropFilter: "blur(18px)",
            border:
              activeZoom === "out"
                ? "1px solid #00E5FF"
                : "1px solid rgba(255,255,255,0.15)",
            color: activeZoom === "out" ? "#FFFFFF" : "#00E5FF",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            cursor: loading && !isMoving ? "wait" : "pointer",
            fontSize: 11,
            fontWeight: 600,
            touchAction: "none",
            userSelect: "none",
            WebkitUserSelect: "none",
            boxShadow:
              activeZoom === "out"
                ? "0 0 18px rgba(0,229,255,.6)"
                : "0 8px 25px rgba(0,0,0,.30), 0 0 18px rgba(0,229,255,.15)",
            transition: "all .15s ease",
            transform: activeZoom === "out" ? "scale(0.93)" : "scale(1)",
          }}
        >
          <ZoomOut size={16} />
        </button>

        {/* Zoom In */}
        <button
          type="button"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            startContinuousZoom("in", "pointerdown");
          }}
          onPointerUp={(e) => {
            stopContinuousZoom("pointerup");
            try {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            } catch {
              // ignore
            }
          }}
          onPointerLeave={(e) => {
            try {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                return;
              }
            } catch {
              // ignore
            }
            stopContinuousZoom("pointerleave");
          }}
          onPointerCancel={() => stopContinuousZoom("pointercancel")}
          onLostPointerCapture={() => stopContinuousZoom("lostpointercapture")}
          onContextMenu={(e) => e.preventDefault()}
          disabled={loading && !isMoving}
          title="Zoom In (Hold to zoom continuously)"
          style={{
            width: 48,
            height: 48,
            borderRadius: "50%",
            background:
              activeZoom === "in"
                ? "rgba(0,229,255,0.35)"
                : "rgba(255,255,255,0.08)",
            backdropFilter: "blur(18px)",
            WebkitBackdropFilter: "blur(18px)",
            border:
              activeZoom === "in"
                ? "1px solid #00E5FF"
                : "1px solid rgba(255,255,255,0.15)",
            color: activeZoom === "in" ? "#FFFFFF" : "#00E5FF",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            cursor: loading && !isMoving ? "wait" : "pointer",
            fontSize: 11,
            fontWeight: 600,
            touchAction: "none",
            userSelect: "none",
            WebkitUserSelect: "none",
            boxShadow:
              activeZoom === "in"
                ? "0 0 18px rgba(0,229,255,.6)"
                : "0 8px 25px rgba(0,0,0,.30), 0 0 18px rgba(0,229,255,.15)",
            transition: "all .15s ease",
            transform: activeZoom === "in" ? "scale(0.93)" : "scale(1)",
          }}
        >
          <ZoomIn size={16} />
        </button>
      </div>

      {/* Speed selector */}
      <div style={{ marginBottom: 14, padding: "0 6px" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 6,
          }}
        >
          <span style={{ color: "#9FA8B4", fontSize: 11 }}>Speed</span>
          <span style={{ color: "#00E5FF", fontSize: 12, fontWeight: 700 }}>
            {speedPct}%
          </span>
        </div>
        <input
          type="range"
          min={1}
          max={100}
          step={1}
          value={speedPct}
          onChange={(e) => selectSpeed(Number(e.target.value))}
          aria-label="PTZ speed"
          style={{ width: "100%", accentColor: "#00E5FF", cursor: "pointer", margin: 0 }}
        />
        <div style={{ position: "relative", height: 14, marginTop: 2 }}>
          {SPEED_MARKS.map((m) => (
            <span
              key={m.label}
              style={{
                position: "absolute",
                top: 0,
                fontSize: 10,
                color: "#9FA8B4",
                ...(m.pct === 100
                  ? { right: 0 }
                  : {
                      left: `${((m.pct - 1) / 99) * 100}%`,
                      transform: "translateX(-50%)",
                    }),
              }}
            >
              {m.label}
            </span>
          ))}
        </div>
      </div>

      {/* Error display */}
      {error && (
        <div
          style={{
            padding: "6px 10px",
            marginBottom: 10,
            borderRadius: 6,
            background: "rgba(255,59,59,0.1)",
            border: "1px solid rgba(255,59,59,0.3)",
            color: "#FF6B6B",
            fontSize: 10,
          }}
        >
          {error}
        </div>
      )}

      {/* Presets */}
      <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
        <select
          value={selectedPreset}
          onChange={(e) => setSelectedPreset(e.target.value)}
          style={{
            flex: 1,
            padding: "6px 10px",
            borderRadius: 18,
            background: "rgba(255,255,255,.06)",
            border: `1px solid ${theme.colors.border}`,
            color: theme.colors.textPrimary,
            fontSize: 12,
          }}
        >
          {presets.length === 0 ? (
            <option value="">No presets available</option>
          ) : (
            presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} {p.is_home ? "(Home)" : ""}
              </option>
            ))
          )}
        </select>
        <button
          onClick={handleGoToPreset}
          disabled={loading || !selectedPreset}
          style={{
            padding: "10px 18px",
            borderRadius: 18,
            background: "rgba(0,229,255,0.12)",
            border: "1px solid #00E5FF",
            color: "#00E5FF",
            fontSize: 11,
            fontWeight: 600,
            cursor: loading || !selectedPreset ? "not-allowed" : "pointer",
            opacity: loading || !selectedPreset ? 0.6 : 1,
          }}
        >
          Go
        </button>
        <button
          title="Save current position as preset"
          disabled={true}
          style={{
            padding: "6px 8px",
            borderRadius: 6,
            background: "transparent",
            border: `1px solid ${theme.colors.border}`,
            color: theme.colors.textSecondary,
            cursor: "not-allowed",
            opacity: 0.5,
          }}
        >
          <Save size={14} />
        </button>
      </div>

      {/* Patrol Mode */}
      <div
        style={{
          marginTop: 18,
          padding: "14px 18px",
          borderRadius: 18,
          background: "rgba(255,255,255,0.06)",
          backdropFilter: "blur(18px)",
          WebkitBackdropFilter: "blur(18px)",
          border: "1px solid rgba(255,255,255,0.12)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          boxShadow:
            "0 8px 20px rgba(0,0,0,.25), inset 0 1px 0 rgba(255,255,255,.08)",
        }}
      >
        <div>
          <div
            style={{
              color: "#FFFFFF",
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            Patrol Mode
          </div>

          <div
            style={{
              color: "#9CA8B8",
              fontSize: 11,
              marginTop: 2,
            }}
          >
            Coming Soon
          </div>
        </div>

        <input
          type="checkbox"
          checked={patrol}
          onChange={(e) => {
            setPatrol(e.target.checked);
          }}
          style={{
            width: 20,
            height: 20,
            accentColor: "#00E5FF",
            cursor: "pointer",
          }}
        />
      </div>
    </div>
  );
}
