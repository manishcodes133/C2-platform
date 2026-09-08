import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useTheme } from "../../context/ThemeContext";

export type AdTheme = "dark" | "light";

interface AdThemeCtx {
  theme:  AdTheme;
  toggle: () => void;
  isDark: boolean;
  // Convenience token getter — returns dark value or light value
  t: (dark: string, light: string) => string;
}

const Ctx = createContext<AdThemeCtx>({
  theme: "dark", toggle: () => {}, isDark: true, t: (d) => d,
});

const STORAGE_KEY = "ad_theme";

export function AdThemeProvider({ children }: { children: React.ReactNode }) {
  const { mode: globalMode, setThemeMode } = useTheme();

  const [theme, setTheme] = useState<AdTheme>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY) as AdTheme | null;
      if (stored === "light" || stored === "dark") return stored;
      return (globalMode as AdTheme) ?? "dark";
    } catch {
      return (globalMode as AdTheme) ?? "dark";
    }
  });

  // Keep in sync with global theme changes (e.g. from topbar sun/moon button)
  useEffect(() => {
    if (globalMode && (globalMode === "light" || globalMode === "dark")) {
      setTheme(globalMode);
      try {
        localStorage.setItem(STORAGE_KEY, globalMode);
      } catch {}
    }
  }, [globalMode]);

  const toggle = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {}
      if (setThemeMode) {
        setThemeMode(next);
      }
      return next;
    });
  }, [setThemeMode]);

  const isDark = theme === "dark";
  const t = useCallback((dark: string, light: string) => isDark ? dark : light, [isDark]);

  return (
    <Ctx.Provider value={{ theme, toggle, isDark, t }}>
      <div
        className={theme === "light" ? "ad-light" : undefined}
        style={{
          height: "100%",
          width: "100%",
          background: "var(--ad-bg)",
          color: "var(--ad-text)",
          transition: "background 0.25s, color 0.25s",
          display: "flex",
          flexDirection: "column",
          flex: 1,
          minHeight: 0,
        }}
      >
        {children}
      </div>
    </Ctx.Provider>
  );
}

export function useAdTheme(): AdThemeCtx {
  return useContext(Ctx);
}

