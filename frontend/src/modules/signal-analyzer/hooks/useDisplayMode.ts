import { useCallback, useMemo, useState } from "react";

export type DisplayMode = "waterfall" | "spectrum" | "both";

export default function useDisplayMode(initialMode: DisplayMode = "waterfall") {
  const [displayMode, setDisplayMode] = useState<DisplayMode>(initialMode);

  const handleSetDisplayMode = useCallback((mode: DisplayMode) => {
    setDisplayMode(mode);
  }, []);

  const controls = useMemo(
    () => ({
      showSpectrum: displayMode !== "waterfall",
      showWaterfall: displayMode !== "spectrum",
    }),
    [displayMode],
  );

  return {
    displayMode,
    setDisplayMode: handleSetDisplayMode,
    ...controls,
  };
}
