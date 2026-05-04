

// import { createContext, useContext, useEffect, useMemo, useState } from "react";
// import { themes, ThemeType } from "../theme";

// type ThemeMode = "light" | "dark";
// type ThemeSetting = ThemeMode | "system";

// const ThemeContext = createContext<{
//   theme: ThemeType;
//   mode: ThemeMode;
//   setting: ThemeSetting;
//   setThemeMode: (next: ThemeSetting) => void;
//   toggleTheme: () => void;
// }>({
//   theme: themes.dark,
//   mode: "dark",
//   setting: "dark",
//   setThemeMode: () => {},
//   toggleTheme: () => {},
// });

// export function ThemeProvider({ children }: { children: React.ReactNode }) {
//   const [setting, setSetting] = useState<ThemeSetting>(() => {
//     const stored = localStorage.getItem("theme-mode");
//     if (stored === "light" || stored === "dark" || stored === "system") {
//       return stored;
//     }
//     return "dark";
//   });

//   const [systemMode, setSystemMode] = useState<ThemeMode>(() => {
//     if (typeof window === "undefined" || !window.matchMedia) {
//       return "dark";
//     }
//     return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
//   });

//   useEffect(() => {
//     if (typeof window === "undefined" || !window.matchMedia) return;

//     const media = window.matchMedia("(prefers-color-scheme: dark)");

//     const handleChange = (event: MediaQueryListEvent) => {
//       setSystemMode(event.matches ? "dark" : "light");
//     };

//     media.addEventListener("change", handleChange);
//     return () => media.removeEventListener("change", handleChange);
//   }, []);

//   const mode: ThemeMode = setting === "system" ? systemMode : setting;

//   const setThemeMode = (next: ThemeSetting) => {
//     setSetting(next);
//     localStorage.setItem("theme-mode", next);
//   };

//   const toggleTheme = () => {
//     setThemeMode(mode === "light" ? "dark" : "light");
//   };

//   const theme = useMemo(() => themes[mode], [mode]);

//   /* APPLY THEME GLOBALLY (ROOT LEVEL) */
//   useEffect(() => {
//     const root = document.documentElement;

//     /* base */
//     root.style.setProperty("--bg", theme.colors.background);
//     root.style.setProperty("--surface", theme.colors.surface);
//     root.style.setProperty("--surface-alt", theme.colors.surfaceAlt);
//     root.style.setProperty("--border", theme.colors.border);

//     /* text */
//     root.style.setProperty("--text-primary", theme.colors.textPrimary);
//     root.style.setProperty("--text-secondary", theme.colors.textSecondary);
//     root.style.setProperty("--text-muted", theme.colors.textMuted);

//     /* primary (cyan system) */
//     root.style.setProperty("--cyan", theme.colors.primary);
//     root.style.setProperty(
//       "--cyan-glow",
//       theme.colors.primaryGlow || "rgba(0,229,255,0.4)"
//     );

//     /* status */
//     root.style.setProperty("--danger", theme.colors.danger);
//     root.style.setProperty(
//       "--danger-glow",
//       theme.colors.dangerGlow || "rgba(255,77,79,0.4)"
//     );
//     root.style.setProperty("--warning", theme.colors.warning);
//     root.style.setProperty("--success", theme.colors.success);

//     /*  NEW (for advanced UI styling) */
//     root.style.setProperty(
//       "--accent-soft",
//       (theme.colors as any).accentSoft || "rgba(0,229,255,0.06)"
//     );
//     root.style.setProperty(
//       "--accent-border",
//       (theme.colors as any).accentBorder || "rgba(0,229,255,0.25)"
//     );

//     /* smooth transitions */
//     root.style.transition = "background 0.3s ease, color 0.3s ease";

//     /* apply base */
//     document.body.style.background = theme.colors.background;
//     document.body.style.color = theme.colors.textPrimary;
//     document.body.style.fontFamily = theme.typography.fontFamily;

//   }, [theme]);

//   return (
//     <ThemeContext.Provider
//       value={{ theme, mode, setting, setThemeMode, toggleTheme }}
//     >
//       {children}
//     </ThemeContext.Provider>
//   );
// }

// export const useTheme = () => useContext(ThemeContext);

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { themes, ThemeType } from "../theme";

type ThemeMode = "light" | "dark";
type ThemeSetting = ThemeMode | "system";

type ThemeContextType = {
  theme: ThemeType;
  mode: ThemeMode;
  setting: ThemeSetting;
  setThemeMode: (next: ThemeSetting) => void;
  toggleTheme: () => void;
};

/* ================= CONTEXT ================= */

export const ThemeContext = createContext<ThemeContextType>({
  theme: themes.dark,
  mode: "dark",
  setting: "dark",
  setThemeMode: () => {},
  toggleTheme: () => {},
});

/* ================= PROVIDER ================= */

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [setting, setSetting] = useState<ThemeSetting>(() => {
    const stored = localStorage.getItem("theme-mode");
    if (stored === "light" || stored === "dark" || stored === "system") {
      return stored;
    }
    return "dark";
  });

  const [systemMode, setSystemMode] = useState<ThemeMode>(() => {
    if (typeof window === "undefined" || !window.matchMedia) return "dark";

    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  });

  /* system listener */
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;

    const media = window.matchMedia("(prefers-color-scheme: dark)");

    const handleChange = (event: MediaQueryListEvent) => {
      setSystemMode(event.matches ? "dark" : "light");
    };

    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, []);

  const mode: ThemeMode = setting === "system" ? systemMode : setting;

  const setThemeMode = (next: ThemeSetting) => {
    setSetting(next);
    localStorage.setItem("theme-mode", next);
  };

  const toggleTheme = () => {
    setThemeMode(mode === "light" ? "dark" : "light");
  };

  const theme = useMemo(() => themes[mode], [mode]);

  /* ================= FIXED CONTRAST SYSTEM ================= */

  const isDark = mode === "dark";

  const safeTheme = {
    ...theme,
    colors: {
      ...theme.colors,

      /* 🔥 FORCE READABLE TEXT COLORS */
      textPrimary: isDark ? "#e2e8f0" : "#0f172a",   // FIXED
      textSecondary: isDark ? "#94a3b8" : "#334155", // FIXED
      textMuted: isDark ? "#64748b" : "#475569",     // FIXED
    },
  };

  /* ================= APPLY GLOBAL THEME ================= */

  useEffect(() => {
    const root = document.documentElement;

    root.style.setProperty("--bg", safeTheme.colors.background);
    root.style.setProperty("--surface", safeTheme.colors.surface);
    root.style.setProperty("--surface-alt", safeTheme.colors.surfaceAlt);
    root.style.setProperty("--border", safeTheme.colors.border);

    root.style.setProperty("--text-primary", safeTheme.colors.textPrimary);
    root.style.setProperty("--text-secondary", safeTheme.colors.textSecondary);
    root.style.setProperty("--text-muted", safeTheme.colors.textMuted);

    root.style.setProperty("--cyan", safeTheme.colors.primary);
    root.style.setProperty("--cyan-glow", safeTheme.colors.primaryGlow || "rgba(0,229,255,0.4)");

    root.style.setProperty("--danger", safeTheme.colors.danger);
    root.style.setProperty("--warning", safeTheme.colors.warning);
    root.style.setProperty("--success", safeTheme.colors.success);

    root.style.setProperty(
      "--accent-soft",
      (safeTheme.colors as any).accentSoft || "rgba(0,229,255,0.06)"
    );

    root.style.setProperty(
      "--accent-border",
      (safeTheme.colors as any).accentBorder || "rgba(0,229,255,0.25)"
    );

    document.body.style.background = safeTheme.colors.background;
    document.body.style.color = safeTheme.colors.textPrimary;
    document.body.style.fontFamily = safeTheme.typography.fontFamily;

    document.body.style.transition = "all 0.25s ease";
  }, [safeTheme]);

  return (
    <ThemeContext.Provider
      value={{
        theme: safeTheme,
        mode,
        setting,
        setThemeMode,
        toggleTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

/* ================= HOOK ================= */

export const useTheme = () => useContext(ThemeContext);