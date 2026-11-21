import React from "react";
import { useTheme } from "../../../context/ThemeContext";

/**
 * Admin > Assets: the APU's field of view.
 *
 * The map draws the APU's coverage as a wedge this many degrees wide, centred on where the
 * APU is pointing and turning with it. 360 keeps the full circle.
 */

export const EMPTY_APU_FOV = "360";

/** Returns an error message, or null when the value is a valid FOV (1-360 degrees). */
export function validateApuFov(value: string): string | null {
  if (!String(value ?? "").trim()) return "Enter the field of view (1-360°).";
  const n = Number(value);
  if (!Number.isFinite(n) || n < 1 || n > 360) return "Field of view must be between 1° and 360°.";
  return null;
}

type Props = {
  value: string;
  onChange: (v: string) => void;
  error?: string;
  clearError?: () => void;
};

export default function ApuFovField({ value, onChange, error, clearError }: Props) {
  const { theme } = useTheme();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
      <label htmlFor="apu-fov" style={{ fontSize: 12, color: theme.colors.textSecondary }}>
        Field of view (°)*
      </label>
      <input
        id="apu-fov"
        type="number"
        min={1}
        max={360}
        step={1}
        value={value}
        placeholder="e.g. 60"
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
          onChange(e.target.value);
          clearError?.();
        }}
        style={{
          width: "100%",
          boxSizing: "border-box",
          padding: "9px 11px",
          fontSize: 13,
          borderRadius: theme.radius.md,
          border: `1px solid ${error ? "#ff4d6d" : theme.colors.border}`,
          background: theme.colors.surface,
          color: theme.colors.textPrimary,
          outline: "none",
        }}
      />
      {error ? (
        <span role="alert" style={{ color: "#ff4d6d", fontSize: 11 }}>
          {error}
        </span>
      ) : (
        <span style={{ fontSize: 11, color: theme.colors.textSecondary }}>
          Width of the APU's coverage wedge on the map. 360 = full circle.
        </span>
      )}
    </div>
  );
}
