import React from "react";
import { useTheme } from "../../../context/ThemeContext";

/**
 * Admin > Assets: the APU's range Factor.
 *
 * The DF only measures a bearing, so the target is placed at the DF range along that bearing and
 * the APU is aimed at that point. This number multiplies the DF range first (2 = twice as far,
 * 0.5 = half). 1 leaves the range unchanged.
 */

export const DEFAULT_APU_FACTOR = "1";

/** Returns an error message, or null when the value is a valid factor (above 0, up to 100). */
export function validateApuFactor(value: string): string | null {
  if (!String(value ?? "").trim()) return "Enter the factor (e.g. 1).";
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0 || n > 100) return "Factor must be greater than 0 and at most 100.";
  return null;
}

type Props = {
  value: string;
  onChange: (v: string) => void;
  error?: string;
  clearError?: () => void;
};

export default function ApuFactorField({ value, onChange, error, clearError }: Props) {
  const { theme } = useTheme();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
      <label htmlFor="apu-factor" style={{ fontSize: 12, color: theme.colors.textSecondary }}>
        Factor*
      </label>
      <input
        id="apu-factor"
        type="number"
        min={0.01}
        max={100}
        step="any"
        value={value}
        placeholder="e.g. 1"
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
          Multiplies the DF range when working out the target position. 1 = no change.
        </span>
      )}
    </div>
  );
}
