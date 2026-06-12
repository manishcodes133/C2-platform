/**
 * PTZ Control Panel
 * =================
 * Floating panel for PTZ camera control — direction pad, zoom/focus/iris,
 * presets, patrol toggle. Positioned near the bottom of the live grid area.
 */

import { useState } from "react";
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
} from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import type { VMSCamera } from "../api";

const PRESETS = ["Preset 1", "Preset 2", "Preset 3", "Preset 4", "Preset 5"];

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
  const [preset, setPreset] = useState(PRESETS[0]);
  const [patrol, setPatrol] = useState(false);

  const sendPtz = (action: string) => {
    // Mock — would call POST /api/vms/cameras/{id}/ptz
    console.log(`PTZ: ${camera.id} → ${action}`);
  };

  const dirBtn = (icon: React.ReactNode, action: string, style?: React.CSSProperties) => (
    <button
      onClick={() => sendPtz(action)}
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
        cursor: "pointer",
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
        <div />
        {dirBtn(<ChevronUp size={18} />, "up")}
        <div />
        {dirBtn(<ChevronLeft size={18} />, "left")}
        {dirBtn(<RotateCw size={16} />, "home", { background: "rgba(255,255,255,0.05)" })}
        {dirBtn(<ChevronRight size={18} />, "right")}
        <div />
        {dirBtn(<ChevronDown size={18} />, "down")}
        <div />
      </div>

      {/* Zoom / Focus / Iris sliders */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 14 }}>
        <SliderRow
          icon={<ZoomIn size={14} />}
          label="Zoom"
          value={zoom}
          onChange={(v) => {
            setZoom(v);
            sendPtz(`zoom:${v}`);
          }}
          theme={theme}
        />
        <SliderRow
          icon={<Focus size={14} />}
          label="Focus"
          value={focus}
          onChange={(v) => {
            setFocus(v);
            sendPtz(`focus:${v}`);
          }}
          theme={theme}
        />
        <SliderRow
          icon={<Aperture size={14} />}
          label="Iris"
          value={iris}
          onChange={(v) => {
            setIris(v);
            sendPtz(`iris:${v}`);
          }}
          theme={theme}
        />
      </div>

      {/* Presets */}
      <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
        <select
          value={preset}
          onChange={(e) => setPreset(e.target.value)}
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
          {PRESETS.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <button
          onClick={() => sendPtz(`goto:${preset}`)}
          style={{
            padding: "6px 10px",
            borderRadius: 6,
            background: "rgba(0,229,255,0.12)",
            border: "1px solid #00E5FF",
            color: "#00E5FF",
            fontSize: 11,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Go
        </button>
        <button
          onClick={() => sendPtz(`save:${preset}`)}
          title="Save current position as preset"
          style={{
            padding: "6px 8px",
            borderRadius: 6,
            background: "transparent",
            border: `1px solid ${theme.colors.border}`,
            color: theme.colors.textSecondary,
            cursor: "pointer",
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
            sendPtz(e.target.checked ? "patrol:start" : "patrol:stop");
          }}
          style={{ accentColor: "#00E5FF" }}
        />
        Patrol Mode
      </label>
    </div>
  );
}

function SliderRow({
  icon,
  label,
  value,
  onChange,
  theme,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  onChange: (v: number) => void;
  theme: any;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <span style={{ color: "#00E5FF", display: "flex" }}>{icon}</span>
      <span style={{ fontSize: 11, color: theme.colors.textMuted, width: 40 }}>{label}</span>
      <input
        type="range"
        min={0}
        max={100}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ flex: 1, accentColor: "#00E5FF", height: 4 }}
      />
      <span style={{ fontSize: 10, color: theme.colors.textMuted, width: 24, textAlign: "right" }}>
        {value}
      </span>
    </div>
  );
}
