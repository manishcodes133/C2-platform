/**
 * FullscreenContext — single source of truth for which panel is fullscreen.
 * Only one panel can be fullscreen at a time.
 * All other panels are dimmed (opacity 0.15) when one is active.
 */
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

interface FullscreenCtx {
  activeId:   string | null;
  enter:      (id: string) => void;
  exit:       () => void;
  isActive:   (id: string) => boolean;
  anyActive:  boolean;
}

const Ctx = createContext<FullscreenCtx>({
  activeId:  null,
  enter:     () => {},
  exit:      () => {},
  isActive:  () => false,
  anyActive: false,
});

export function FullscreenProvider({ children }: { children: React.ReactNode }) {
  const [activeId, setActiveId] = useState<string | null>(null);

  const enter = useCallback((id: string) => setActiveId(id), []);
  const exit  = useCallback(() => setActiveId(null), []);
  const isActive  = useCallback((id: string) => activeId === id, [activeId]);

  // ESC exits globally
  useEffect(() => {
    if (!activeId) return;
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") exit(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [activeId, exit]);

  // Lock body scroll when any panel is fullscreen
  useEffect(() => {
    document.body.style.overflow = activeId ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [activeId]);

  return (
    <Ctx.Provider value={{ activeId, enter, exit, isActive, anyActive: activeId !== null }}>
      {children}
    </Ctx.Provider>
  );
}

export function useFullscreen() {
  return useContext(Ctx);
}
