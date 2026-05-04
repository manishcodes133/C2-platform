import { lightTheme } from "./light";
import { darkTheme } from "./dark";
import { spacing, radius, shadows, typography } from "./tokens";

/* BASE TYPE (shared by both themes) */
export type ThemeType = {
  mode: "light" | "dark";

  colors: {
    background: string;
    surface: string;
    surfaceAlt: string;
    border: string;

    textPrimary: string;
    textSecondary: string;
    textMuted: string;

    primary: string;
    primaryHover: string;
    primaryGlow: string;

    success: string;
    warning: string;
    danger: string;
    dangerGlow: string;

    info: string;
  };

  spacing: typeof spacing;
  radius: typeof radius;
  shadows: typeof shadows;
  typography: typeof typography;
};

/* ✅ THEMES (STRICT + SAFE) */
export const themes: Record<"light" | "dark", ThemeType> = {
  light: {
    ...lightTheme,
    spacing,
    radius,
    shadows,
    typography,
  },

  dark: {
    ...darkTheme,
    spacing,
    radius,
    shadows,
    typography,
  },
};