import type { CSSProperties } from "react";
import type { ThemeType } from "../../../theme";

export function inputStyle(theme: ThemeType): CSSProperties {
  return {
    width: "100%",
    padding: "7px 9px",
    fontSize: 13,
    borderRadius: theme.radius.sm,
    border: `1px solid ${theme.colors.border}`,
    background: theme.colors.surfaceAlt,
    color: theme.colors.textPrimary,
    boxSizing: "border-box",
  };
}

export function selectStyle(theme: ThemeType): CSSProperties {
  return { ...inputStyle(theme), cursor: "pointer" };
}

export function labelStyle(theme: ThemeType): CSSProperties {
  return {
    display: "block",
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: "0.4px",
    textTransform: "uppercase",
    color: theme.colors.textSecondary,
    marginBottom: 4,
  };
}

export function fieldGroupStyle(theme: ThemeType): CSSProperties {
  return { marginBottom: theme.spacing.md };
}
