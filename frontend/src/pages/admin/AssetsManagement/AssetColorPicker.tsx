import React from "react";
import { useTheme } from "../../../context/ThemeContext";
import { DEFAULT_ASSET_COLOR } from "../../../components/mapViewConfig";

interface AssetColorPickerProps {
  value: string; // "" matlab Default
  onChange: (color: string) => void;
}

export default function AssetColorPicker({ value, onChange }: AssetColorPickerProps) {
  const { theme } = useTheme();

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <input
        type="color"
        value={value || DEFAULT_ASSET_COLOR}
        onChange={(e) => onChange(e.target.value)}
        style={{ width: 40, height: 32, padding: 2, cursor: "pointer", background: "transparent", border: `1px solid ${theme.colors.border}`, borderRadius: theme.radius.sm }}
      />
      <span style={{ fontSize: 12, color: theme.colors.textSecondary }}>{value || "Default"}</span>
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          style={{ fontSize: 11, padding: "4px 8px", cursor: "pointer", borderRadius: theme.radius.sm, border: `1px solid ${theme.colors.border}`, background: theme.colors.surface, color: theme.colors.textPrimary }}
        >
          Default
        </button>
      )}
    </div>
  );
}