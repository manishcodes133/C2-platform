/**
 * Anti-Drone Theme Context
 * Provides dark/light mode toggle scoped to the Anti-Drone section.
 * Applies .ad-light class to the wrapper div — CSS variables do the rest.
 */
import React, { createContext, useCallback, useContext, useState } from "react";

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
  const [theme, setTheme] = useState<AdTheme>(() => {
    try { return (localStorage.getItem(STORAGE_KEY) as AdTheme) ?? "dark"; } catch { return "dark"; }
  });

  const toggle = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try { localStorage.setItem(STORAGE_KEY, next); } catch { /* ignore */ }
      return next;
    });
  }, []);

  const isDark = theme === "dark";
  const t = useCallback((dark: string, light: string) => isDark ? dark : light, [isDark]);

  return (
    <Ctx.Provider value={{ theme, toggle, isDark, t }}>
      <div
        className={theme === "light" ? "ad-light" : undefined}
        style={{ height: "100%", background: "var(--ad-bg)", color: "var(--ad-text)", transition: "background 0.25s, color 0.25s" }}
      >
        {children}
      </div>
    </Ctx.Provider>
  );
}

export function useAdTheme(): AdThemeCtx {
  return useContext(Ctx);
}
