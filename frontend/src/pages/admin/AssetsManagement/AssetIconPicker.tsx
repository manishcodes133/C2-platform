import React from "react";
import { useTheme } from "../../../context/ThemeContext";
import { ASSET_ICON_FILES, getRawIconSvg } from "../../../components/assetIconRegistry";

interface AssetIconPickerProps {
  value: string;
  onChange: (iconKey: string) => void;
  showLabels?: boolean; // Manual-B: false (default), Manual-A: true
}

export default function AssetIconPicker({
  value,
  onChange,
  showLabels = false,
}: AssetIconPickerProps) {
  const { theme } = useTheme();

  const iconKeys = Object.keys(ASSET_ICON_FILES);

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(64px, 1fr))",
        gap: 10,
        padding: 10,
        border: `1px solid ${theme.colors.border}`,
        borderRadius: theme.radius.md,
        background: theme.colors.surface,
        maxHeight: 260,
        overflowY: "auto",
      }}
    >
      {iconKeys.map((key) => {
        const raw = getRawIconSvg(key);
        const isSelected = value === key;

        return (
          <button
            key={key}
            type="button"
            onClick={() => onChange(key)}
            // title={showLabels ? undefined : key}
            title={undefined}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 4,
              padding: "8px 4px",
              borderRadius: theme.radius.sm,
              border: isSelected
                ? `2px solid ${theme.colors.primary}`
                : `1px solid ${theme.colors.border}`,
              background: isSelected
                ? `${theme.colors.primary}15`
                : theme.colors.surfaceAlt,
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}
          >
            <div
              style={{
                width: 32,
                height: 32,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
              dangerouslySetInnerHTML={{
                __html: raw
                  ? raw.replace(/\{\{COLOR\}\}/g, theme.colors.textPrimary).replace(/\{\{GLOW_COLOR\}\}/g, "#00f5d4").replace(/\{\{OPACITY\}\}/g, "1")
                  : "",
              }}
            />
            {showLabels && (
              <span
                style={{
                  fontSize: 9,
                  fontWeight: 700,
                  color: theme.colors.textSecondary,
                  textAlign: "center",
                  lineHeight: 1.2,
                }}
              >
                {key.replace(/_/g, " ")}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}