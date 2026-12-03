import { createContext, useContext, useLayoutEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** Header slot of the enclosing AdjustablePanel, plus a way to tell the panel that it is in use. */
export type PanelHeaderSlot = { element: HTMLElement | null; setActive: (active: boolean) => void; maximized: boolean };

export const PanelHeaderSlotContext = createContext<PanelHeaderSlot | null>(null);

/** True while the enclosing AdjustablePanel is maximized, so its content can fill the available space. */
export const usePanelMaximized = () => useContext(PanelHeaderSlotContext)?.maximized ?? false;

/**
 * Renders children into the enclosing AdjustablePanel's header, beside its title.
 * The content stays owned by the calling component, so it keeps using that component's live state.
 * While mounted, the panel switches its header to a single-row layout; other panels keep theirs.
 */
export default function PanelHeaderMeta({ children }: { children: ReactNode }) {
  const slot = useContext(PanelHeaderSlotContext);
  const setActive = slot?.setActive;
  useLayoutEffect(() => {
    if (!setActive) return;
    setActive(true);
    return () => setActive(false);
  }, [setActive]);
  return slot?.element ? createPortal(children, slot.element) : null;
}
