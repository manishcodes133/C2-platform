/**
 * PTZ Control Panel
 * =================
 * Floating panel for PTZ camera control — direction pad, zoom/focus/iris,
 * presets, patrol toggle. Positioned near the bottom of the live grid area.
 * Now uses usePTZ hook for real API calls.
 */

import { useState, useEffect } from "react";
import {
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Focus,
  Aperture,
  RotateCw,
  Save,
  X,
  Home,
} from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import type { VMSCamera } from "../api";
import { usePTZ, type PTZDirection } from "../hooks/usePTZ";

export default function PTZPanel({
  camera,
  onClose,
}: {
  camera: VMSCamera;
  onClose: () => void;
}) {
  const { theme } = useTheme();
  const [zoom, setZoom] = useState(50);
  const [focus, setFocus] = useState(50);
  const [iris, setIris] = useState(50);
  const [selectedPreset, setSelectedPreset] = useState<string>("");
  const [patrol, setPatrol] = useState(false);

  // Use the PTZ hook for real API calls
  const {
    move,
    stop,
    zoom: ptzZoom,
    zoomStop,
    home,
    goToPreset,
    presets,
    loading,
    error,
  } = usePTZ(camera.id);

  // Update selected preset when presets load
  useEffect(() => {
    if (presets.length > 0 && !selectedPreset) {
      setSelectedPreset(presets[0].id);
    }
  }, [presets, selectedPreset]);

  const handleMove = async (direction: PTZDirection) => {
    console.log(`PTZ move ${direction} requested`);
    try {
      await move(direction);
    } catch (err) {
      console.error(`PTZ ${direction} failed:`, err);
    }
  };

  const handleStop = async () => {
    try {
      await stop();
    } catch (err) {
      console.error("PTZ stop failed:", err);
    }
  };

  const handleZoom = async (direction: 'in' | 'out') => {
    try {
      await ptzZoom(direction);
    } catch (err) {
      console.error(`PTZ zoom ${direction} failed:`, err);
    }
  };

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

  const dirBtn = (icon: React.ReactNode, direction: PTZDirection | 'home' | 'stop', style?: React.CSSProperties) => (
    <button
      // onClick={() => {
      //    alert("clicked2");
      //   console.log(`PTZ button clicked: ${direction}`);
      //   if (direction === 'home') {
      //     handleHome();
      //   } else if (direction === 'stop') {
      //     handleStop();
      //   } else {
      //     handleMove(direction as PTZDirection);
      //   }
      // }}
      onMouseDown={() => {
        // alert("MOUSEDOWN " + direction);

        if (direction === "home") {
          handleHome();
        } else if (direction !== "stop") {
          handleMove(direction as PTZDirection);
        }
      }}
      onMouseUp={handleStop}
      disabled={loading}
      style={{
        width: 36,
        height: 36,
        borderRadius: 8,
        background: "rgba(0,229,255,0.08)",
        border: `1px solid ${theme.colors.border}`,
        color: "#00E5FF",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: loading ? "wait" : "pointer",
        opacity: loading ? 0.6 : 1,
        ...style,
      }}
    >
      {icon}
    </button>
  );

  return (
    <div
      style={{
        background: theme.colors.surface,
        border: `1px solid ${theme.colors.border}`,
        borderRadius: 12,
        padding: 14,
        width: 260,
        boxShadow: "0 8px 32px rgba(0,0,0,0.4)",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 12,
        }}
      >
        <span style={{ fontSize: 12, fontWeight: 700, color: theme.colors.textPrimary }}>
          PTZ CONTROL
        </span>
        <button
          onClick={onClose}
          style={{
            background: "transparent",
            border: "none",
            color: theme.colors.textMuted,
            cursor: "pointer",
            padding: 2,
          }}
        >
          <X size={16} />
        </button>
      </div>

      {/* Camera selector */}
      <select
        value={camera.id}
        disabled
        style={{
          width: "100%",
          padding: "6px 10px",
          borderRadius: 6,
          background: theme.colors.background,
          border: `1px solid ${theme.colors.border}`,
          color: theme.colors.textPrimary,
          fontSize: 12,
          marginBottom: 14,
        }}
      >
        <option value={camera.id}>{camera.name}</option>
      </select>

      {/* Direction pad */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "36px 36px 36px",
          gridTemplateRows: "36px 36px 36px",
          gap: 4,
          justifyContent: "center",
          marginBottom: 14,
        }}
      >
        {dirBtn(<ChevronUp size={12} style={{ transform: "rotate(-45deg)" }} />, "up-left")}
        {dirBtn(<ChevronUp size={18} />, "up")}
        {dirBtn(<ChevronUp size={12} style={{ transform: "rotate(45deg)" }} />, "up-right")}
        {dirBtn(<ChevronLeft size={18} />, "left")}
        {dirBtn(<Home size={16} />, "home", { background: "rgba(255,255,255,0.05)" })}
        {dirBtn(<ChevronRight size={18} />, "right")}
        {dirBtn(<ChevronDown size={12} style={{ transform: "rotate(45deg)" }} />, "down-left")}
        {dirBtn(<ChevronDown size={18} />, "down")}
        {dirBtn(<ChevronDown size={12} style={{ transform: "rotate(-45deg)" }} />, "down-right")}
      </div>

      {/* Zoom buttons */}
      <div style={{ display: "flex", gap: 8, marginBottom: 14, justifyContent: "center" }}>
        <button
          // onClick={() => handleZoom('out')}
          // onMouseUp={zoomStop}
          // disabled={loading}
          onMouseDown={() => handleZoom("out")}
          onMouseUp={zoomStop}
          onMouseLeave={zoomStop}
          disabled={loading}
          style={{
            flex: 1,
            padding: "8px 12px",
            borderRadius: 6,
            background: "rgba(0,229,255,0.08)",
            border: `1px solid ${theme.colors.border}`,
            color: "#00E5FF",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            cursor: loading ? "wait" : "pointer",
            fontSize: 11,
            fontWeight: 600,
          }}
        >
          <ZoomOut size={14} />
          Zoom Out
        </button>
        <button
          onMouseDown={() => handleZoom("in")}
          onMouseUp={zoomStop}
          onMouseLeave={zoomStop}
          disabled={loading}
          style={{
            flex: 1,
            padding: "8px 12px",
            borderRadius: 6,
            background: "rgba(0,229,255,0.08)",
            border: `1px solid ${theme.colors.border}`,
            color: "#00E5FF",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            cursor: loading ? "wait" : "pointer",
            fontSize: 11,
            fontWeight: 600,
          }}
        >
          <ZoomIn size={14} />
          Zoom In
        </button>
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
            borderRadius: 6,
            background: theme.colors.background,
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
            padding: "6px 10px",
            borderRadius: 6,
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
          disabled={true} // TODO: Implement save preset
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

      {/* Patrol toggle */}
      <label
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          cursor: "pointer",
          fontSize: 12,
          color: theme.colors.textSecondary,
        }}
      >
        <input
          type="checkbox"
          checked={patrol}
          onChange={(e) => {
            setPatrol(e.target.checked);
            // TODO: Implement patrol start/stop when API supports it
          }}
          style={{ accentColor: "#00E5FF" }}
        />
        Patrol Mode (Coming Soon)
      </label>
    </div>
  );
}
