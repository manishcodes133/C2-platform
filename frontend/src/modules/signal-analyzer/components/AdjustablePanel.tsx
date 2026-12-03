import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronUp, Eye, EyeOff, Maximize2, Minimize2, LayoutDashboard, PanelLeft, PanelRight, PanelBottom, PanelsTopLeft } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import { useDockWorkspace } from "./DockWorkspace";
import { PanelHeaderSlotContext } from "./PanelHeaderMeta";

import { DETECTED_SIGNALS_VARS } from "./detectedSignalsLayout";

type BodyBehavior = { height?: string; minHeight?: number; maxHeight?: string; column?: boolean; overflow: CSSProperties["overflow"]; resize: CSSProperties["resize"] };

/** Panels size to their content unless they own an internal scroll area (tables, long forms, lists). */
const NATURAL: BodyBehavior = { overflow: "visible", resize: "none" };
const BODY_BEHAVIOR: Record<string, BodyBehavior> = {
  // The docked layout stretches the last panel of each column, so these panels size to their content and
  // only the table keeps an internal scroll area (bounded so a long carrier list cannot stretch the page).
  "Detected Signals": { height: "var(--ds-body-h)", minHeight: 120, maxHeight: "max(var(--ds-body-h), 62vh)", column: true, overflow: "hidden", resize: "vertical" },
  // The right column's slack is shared between these two (see the dock CSS), so they flex between a minimum and what is left.
  "Location List": { minHeight: 160, column: true, overflow: "hidden", resize: "none" },
  "Receiver Locations": { minHeight: 160, column: true, overflow: "hidden", resize: "none" },
};

/** Only when the header content is narrower than this does Enlarge move into the dock menu; Dock, Enlarge and Hide otherwise fit beside a truncated title. */
const COMPACT_HEADER_WIDTH = 200;
// Presses on these never start a header drag, so header controls keep their normal click behavior.
const NO_HEADER_DRAG = 'button, a[href], input, select, textarea, label, [contenteditable="true"], [role="button"], [data-dismissible-overlay], [data-no-drag]';

/** Keep children mounted so hiding a panel never stops a source or loses edits. */
export default function AdjustablePanel({ title, children }: { title: string; children: ReactNode }) {
  const { theme } = useTheme();
  const id = useId();
  const body = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [enlarged, setEnlarged] = useState(false);
  const dock = useDockWorkspace();
  const maximized = !!dock && dock.maximized === title;
  const section = useRef<HTMLElement>(null);
  const enlargeRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const register = dock?.register;
  const [host] = useState(() => document.createElement("div"));
  const [dockMenu, setDockMenu] = useState(false);
  const [headerSlot, setHeaderSlot] = useState<HTMLDivElement | null>(null);
  const [hasMeta, setHasMeta] = useState(false);
  const headerSlotValue = useMemo(() => ({ element: headerSlot, setActive: setHasMeta, maximized }), [headerSlot, maximized]);
  const header = useRef<HTMLDivElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const dragOrigin = useRef<Element | null>(null);
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    if (!register) return;
    host.dataset.dockTitle = title;
    host.style.minWidth = "0";
    return register(title, host);
  }, [register, title, host]);
  useEffect(() => {
    const element = header.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < COMPACT_HEADER_WIDTH));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    // dragstart always targets the draggable header, so remember what the press actually landed on.
    // A native listener also sees presses on status content portaled into the header slot.
    const element = header.current;
    if (!element) return;
    const remember = (event: PointerEvent) => { dragOrigin.current = event.target instanceof Element ? event.target : null; };
    element.addEventListener("pointerdown", remember, true);
    return () => element.removeEventListener("pointerdown", remember, true);
  }, []);
  useEffect(() => {
    if (!dockMenu) return;
    const closeOutside = (event: PointerEvent) => { if (!actions.current?.contains(event.target as Node)) setDockMenu(false); };
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") { event.stopPropagation(); setDockMenu(false); } };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => { document.removeEventListener("pointerdown", closeOutside); document.removeEventListener("keydown", closeOnEscape); };
  }, [dockMenu]);
  useEffect(() => {
    if (maximized) return;
    host.style.minHeight = "";
  }, [maximized, host]);
  useEffect(() => {
    // While a card is maximized, freeze background scrolling and restore the previous overflow values afterwards.
    if (!maximized) return;
    const locked: Array<[HTMLElement, string, string, string]> = [];
    const lock = (element: HTMLElement, scrollbarWidth: number) => {
      locked.push([element, element.style.overflowX, element.style.overflowY, element.style.scrollbarGutter]);
      element.style.overflowX = "hidden";
      element.style.overflowY = "hidden";
      // Hiding a visible scrollbar would widen the layout; a stable gutter keeps the width unchanged.
      if (scrollbarWidth > 0) element.style.scrollbarGutter = "stable";
    };
    const scrollbarOf = (element: HTMLElement) => { const style = getComputedStyle(element); return element.offsetWidth - element.clientWidth - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth); };
    lock(document.body, scrollbarOf(document.body));
    lock(document.documentElement, window.innerWidth - document.documentElement.clientWidth);
    for (let element = host.parentElement; element; element = element.parentElement) {
      const overflowY = getComputedStyle(element).overflowY;
      if (overflowY === "auto" || overflowY === "scroll") lock(element, scrollbarOf(element));
    }
    return () => { locked.forEach(([element, overflowX, overflowY, gutter]) => { element.style.overflowX = overflowX; element.style.overflowY = overflowY; element.style.scrollbarGutter = gutter; }); };
  }, [maximized, host]);
  useEffect(() => {
    // Modal behavior while maximized: move focus in, keep Tab inside the card, and hand focus back on restore.
    if (!maximized) return;
    const root = section.current;
    if (!root) return;
    const appRoot = document.getElementById("root") ?? document.body;
    const entry = () => enlargeRef.current?.isConnected ? enlargeRef.current : root;
    const focusables = () => Array.from(root.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),audio[controls],[tabindex]:not([tabindex="-1"])')).filter(element => element.getClientRects().length > 0);
    entry().focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || event.defaultPrevented) return;
      const target = event.target as Node | null;
      if (target && target !== document.body && !appRoot.contains(target)) return; // popups rendered outside the app handle their own Tab
      const items = focusables();
      if (items.length === 0) { event.preventDefault(); root.focus(); return; }
      const active = document.activeElement;
      const inside = !!active && root.contains(active);
      if (event.shiftKey && (!inside || active === items[0] || active === root)) { event.preventDefault(); items[items.length - 1].focus(); }
      else if (!event.shiftKey && (!inside || active === items[items.length - 1])) { event.preventDefault(); items[0].focus(); }
    };
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as Node | null;
      if (target && appRoot.contains(target) && !root.contains(target)) entry().focus();
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("focusin", onFocusIn);
      // Wait for the header to settle (it may switch to compact mode again), and never steal focus from another maximized panel.
      window.setTimeout(() => {
        if (document.querySelector('section[aria-modal="true"]')) return;
        const back = [opener.current, enlargeRef.current, triggerRef.current].find(element => element?.isConnected && element.getClientRects().length > 0);
        back?.focus({ preventScroll: true });
      }, 120);
    };
  }, [maximized]);
  const compact = narrow && !!dock;
  const behavior = BODY_BEHAVIOR[title] ?? NATURAL;
  const buttonStyle = { display: "inline-flex", alignItems: "center", justifyContent: "center", width: 30, height: 30, flexShrink: 0, border: `1px solid ${theme.colors.border}`, borderRadius: 6, background: theme.colors.surfaceAlt, color: theme.colors.textPrimary, cursor: "pointer" };
  const collapseButton = <button type="button" style={buttonStyle} title={`${collapsed ? "Expand" : "Collapse"} ${title}`} aria-label={`${collapsed ? "Expand" : "Collapse"} ${title}`} aria-expanded={!collapsed} aria-controls={id} onClick={() => setCollapsed(v => !v)}>{collapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}</button>;
  const toggleExpand = () => {
    setDockMenu(false);
    if (!dock) { if (body.current) body.current.style.height = ""; setEnlarged(v => !v); return; }
    if (maximized) { dock.maximize(null); return; }
    // Keep the card's slot in the dashboard so nothing reflows underneath while it is maximized.
    const height = section.current?.getBoundingClientRect().height;
    if (height) host.style.minHeight = `${Math.round(height)}px`;
    opener.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    dock.maximize(title);
  };
  const enlargeButton = <button type="button" ref={enlargeRef} style={{ ...buttonStyle, opacity: collapsed ? 0.45 : 1 }} disabled={collapsed} title={dock ? `${maximized ? "Restore" : "Maximize"} ${title}${maximized ? " to the dashboard (Esc)" : " to full screen"}` : `${enlarged ? "Auto size" : "Enlarge"} ${title}${behavior.resize === "none" && !enlarged ? "" : "; drag bottom-right corner to resize"}`} aria-label={dock ? `${maximized ? "Restore" : "Maximize"} ${title}` : `${enlarged ? "Auto size" : "Enlarge"} ${title}`} aria-pressed={dock ? maximized : enlarged} onClick={toggleExpand}>{(dock ? maximized : enlarged) ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>;
  const panel = <section ref={section} className="osa-adjustable-panel" aria-label={title} role={maximized ? "dialog" : undefined} aria-modal={maximized || undefined} tabIndex={maximized ? -1 : undefined} onDragOver={event => { if (dock?.drag && dock.drag !== title) { event.preventDefault(); event.stopPropagation(); event.currentTarget.style.outline = `2px dashed ${theme.colors.primary}`; } }} onDragLeave={event => { event.currentTarget.style.outline = ""; }} onDrop={event => { if (dock?.drag && dock.drag !== title) { event.preventDefault(); event.stopPropagation(); dock.move(dock.drag, dock.zone(title), title); dock.setDrag(null); event.currentTarget.style.outline = ""; } }} style={maximized ? { position: "fixed", inset: 0, zIndex: 1300, outline: "none", display: "flex", flexDirection: "column", minWidth: 0, background: theme.colors.background } : { minWidth: 0, alignSelf: "start", width: "100%" }}>
    {/* The whole header is the drag handle; presses on header controls are ignored. */}
    <div ref={header} draggable={!!dock && !maximized} onDragStart={event => { if (!dock || event.target !== event.currentTarget) return; if (maximized || dragOrigin.current?.closest(NO_HEADER_DRAG)) { event.preventDefault(); return; } event.dataTransfer.setData("text/plain", title); event.dataTransfer.effectAllowed = "move"; dock.setDrag(title); }} onDragEnd={event => { if (dock && event.target === event.currentTarget) dock.setDrag(null); }} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "4px 8px", background: theme.colors.surfaceAlt, borderRadius: maximized ? 0 : "8px 8px 0 0", flexShrink: 0, color: theme.colors.textPrimary, ...(dock && !maximized ? { cursor: "grab", userSelect: "none" as const, WebkitUserSelect: "none" as const } : null) }}>
      <span style={{ fontSize: 12, fontWeight: 600, display: "flex", alignItems: "center", gap: 4, minWidth: 0 }}><span title={title} style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</span></span>
      <div ref={setHeaderSlot} tabIndex={hasMeta ? 0 : -1} role="group" aria-label={`${title} status`} onMouseEnter={event => { event.currentTarget.title = event.currentTarget.textContent ?? ""; }} style={{ flex: "1 1 0", minWidth: 36, display: hasMeta ? "flex" : "none", alignItems: "center", gap: 10, whiteSpace: "nowrap", overflowX: "auto", scrollbarWidth: "none", fontSize: 12, fontWeight: 400 }} />
      <div ref={actions} style={{ display: "flex", gap: 4, flexWrap: "nowrap", flexShrink: 0, justifyContent: "flex-end", position: "relative" }}>
        {dock && <>
          <button type="button" ref={triggerRef} style={buttonStyle} title={`Dock ${title}: choose a position`} aria-label={`Dock ${title}`} aria-expanded={dockMenu} onClick={() => setDockMenu(v => !v)}><LayoutDashboard size={16} /></button>
          {dockMenu && <div role="group" data-dismissible-overlay="" aria-label={`Dock position for ${title}`} style={{ position: "absolute", right: 0, top: 34, display: "flex", gap: 4, padding: 6, zIndex: 50, background: theme.colors.surfaceAlt, border: `1px solid ${theme.colors.border}`, borderRadius: 6 }} onKeyDown={event => { if (event.key === "Escape") setDockMenu(false); }}>
            {([['left', PanelLeft], ['center', PanelsTopLeft], ['right', PanelRight], ['bottom', PanelBottom]] as const).map(([zone, Icon]) => <button key={zone} type="button" style={buttonStyle} title={`Dock ${zone}`} aria-label={`Dock ${title} ${zone}`} aria-pressed={dock.zone(title) === zone} onClick={() => { dock.move(title, zone); setDockMenu(false); }}><Icon size={16} /></button>)}
            {compact && !hidden && enlargeButton}
          </div>}
        </>}
        {!dock && !hidden && collapseButton}
        {!compact && !hidden && enlargeButton}
        <button type="button" style={buttonStyle} title={dock ? `Hide ${title} to tab bar` : `${hidden ? "Show" : "Hide"} ${title}`} aria-label={`${hidden ? "Show" : "Hide"} ${title}`} aria-controls={id} onClick={() => { if (dock) { setDockMenu(false); dock.hide(title); } else setHidden(v => !v); }}>{hidden ? <Eye size={16} /> : <EyeOff size={16} />}</button>
      </div>
    </div>
    <div id={id} ref={body} hidden={hidden || collapsed} style={maximized ? { display: "block", flex: "1 1 0", minHeight: 0, overflow: "auto" } : { display: hidden || collapsed ? "none" : behavior.column ? "flex" : "block", flexDirection: behavior.column ? "column" : undefined, ...(title === "Detected Signals" ? DETECTED_SIGNALS_VARS : null), height: enlarged ? 480 : behavior.height, minHeight: behavior.minHeight ?? 80, maxHeight: enlarged ? undefined : behavior.maxHeight, overflow: enlarged ? "auto" : behavior.overflow, resize: enlarged ? "vertical" : behavior.resize }}><PanelHeaderSlotContext.Provider value={headerSlotValue}>{children}</PanelHeaderSlotContext.Provider></div>
  </section>;
  return dock ? createPortal(panel, host) : panel;
}
