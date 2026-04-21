import { useMemo, useState } from "react";
import { useTheme } from "../../context/ThemeContext";

export default function AdaptiveInput({
  value,
  defaultValue,
  placeholder,
  type = "text",
  minLength,
  maxLength,
  width = "100%",
  textAlign = "left",
  label,
  labelWidth = "120px",
  onChange,
}: {
  value?: string;
  defaultValue?: string;
  placeholder?: string;
  type?: string;
  minLength?: number;
  maxLength?: number;
  width?: string;
  textAlign?: "left" | "center" | "right";
  label?: string;
  labelWidth?: string;
  onChange?: (value: string) => void;
}) {
  const { theme } = useTheme();
  const [isFocused, setIsFocused] = useState(false);

  const inputStyle = useMemo(
    () => ({
      padding: theme.spacing.xs,
      border: `1px solid ${isFocused ? theme.colors.primary : theme.colors.border}`,
      borderRadius: theme.radius.sm,
      background: theme.colors.surface,
      color: theme.colors.textPrimary,
      width,
      textAlign,
      fontSize: "0.9em",
      outline: "none",
      transition: "all 0.2s ease",
      boxShadow: isFocused ? `0 0 0 2px ${theme.colors.primary}20` : "none",
      caretColor: theme.colors.textPrimary,
    }),
    [theme, isFocused, width, textAlign],
  );

  const labelStyle = useMemo(
    () => ({
      minWidth: labelWidth,
      fontSize: "0.9em",
      color: theme.colors.textPrimary,
      fontWeight: 600,
    }),
    [theme, labelWidth],
  );

  const input = (
    <input
      type={type}
      value={value}
      defaultValue={defaultValue}
      placeholder={placeholder}
      minLength={minLength}
      maxLength={maxLength}
      style={inputStyle}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
      onChange={(e) => onChange?.(e.target.value)}
    />
  );

  if (!label) return input;

  return (
    <div style={{ display: "flex", alignItems: "center", gap: theme.spacing.md }}>
      <label style={labelStyle}>{label}:</label>
      {input}
    </div>
  );
}