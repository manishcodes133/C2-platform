import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Maximize, Minimize, PanelTopOpen, RotateCcw } from "lucide-react";
import { defaultDockZone, DOCK_ZONES, moveDockPanel, readDockLayout, readHiddenPanels, visibleDockZones, resizeDockPair, type DockItem, type DockZone } from "../dockLayout";
import { useTheme } from "../../../context/ThemeContext";

const KEY = "signal-analyzer-dock-layout-v1";
type DockApi = { register: (title: string, host: HTMLElement) => () => void; move: (title: string, zone: DockZone, before?: string) => void; drag: string | null; setDrag: (title: string | null) => void; zone: (title: string) => DockZone; hide: (title: string) => void; maximized: string | null; maximize: (title: string | null) => void };
const DockContext = createContext<DockApi | null>(null);
/** Smallest comfortable width per column; the bottom zone is a full-width row. */
const MIN_ZONE_WIDTH: Record<DockZone, number> = { left: 220, center: 400, right: 250, bottom: 0 };
export const useDockWorkspace = () => useContext(DockContext);

/** `status` is shown on the left of the workspace toolbar, on the same row as the Reset and Maximize buttons. */
export default function DockWorkspace({ children, status }: { children: ReactNode; status?: ReactNode }) {
  const { theme } = useTheme();
  const [layout, setLayout] = useState<DockItem[]>(() => { try { return readDockLayout(localStorage.getItem(KEY)); } catch { return []; } });
  const [hosts, setHosts] = useState(new Map<string, HTMLElement>());
  const [hiddenPanels, setHiddenPanels] = useState<Set<string>>(() => { try { return readHiddenPanels(localStorage.getItem(`${KEY}-hidden`)); } catch { return new Set(); } });
  useEffect(() => { try { localStorage.setItem(`${KEY}-hidden`, JSON.stringify([...hiddenPanels])); } catch { /* Storage may be unavailable. */ } }, [hiddenPanels]);
  const [maximized, setMaximized] = useState<string | null>(null);
  const hide = useCallback((title: string) => { setMaximized(current => current === title ? null : current); setHiddenPanels(prev => new Set(prev).add(title)); }, []);
  const restore = (title: string) => setHiddenPanels(prev => { const next = new Set(prev); next.delete(title); return next; });
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<DockZone | null>(null);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    // Escape closes an open child overlay first (menus mark themselves data-dismissible-overlay), then a maximized card, then the maximized workspace.
    const exit = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("[data-dismissible-overlay]")) return;
      if (maximized) setMaximized(null); else setFocused(false);
    };
    if (focused || maximized) window.addEventListener("keydown", exit);
    window.dispatchEvent(new Event("resize"));
    return () => window.removeEventListener("keydown", exit);
  }, [focused, maximized]);
  const [widths, setWidths] = useState<Record<string, number>>(() => {
    try { const saved = JSON.parse(localStorage.getItem(`${KEY}-widths`) ?? "null"); if (saved && ['left','center','right'].every(zone => Number.isFinite(saved[zone]) && saved[zone] > 0)) return saved; } catch { /* Use default proportions. */ }
    return { left: 1, center: 3, right: 1.3 };
  });
  const resizing = useRef<{ x: number; first: DockZone; second: DockZone; sizes: Record<string, number> } | null>(null);
  useEffect(() => { try { localStorage.setItem(`${KEY}-widths`, JSON.stringify(widths)); } catch { /* Storage may be unavailable. */ } window.dispatchEvent(new Event("resize")); }, [widths]);
  useEffect(() => { if (!drag) setOver(null); }, [drag]);
  const zones = useRef<Partial<Record<DockZone, HTMLDivElement | null>>>({});
  const visibleZones = visibleDockZones(layout, hiddenPanels, new Set(hosts.keys()));
  const columns = DOCK_ZONES.filter(zone => zone !== "bottom" && (drag || visibleZones.has(zone)));
  const resizeColumns = (first: DockZone, second: DockZone, delta: number, sizes: Record<string, number>) => {
    const [a, b] = resizeDockPair(sizes[first], sizes[second], delta);
    setWidths({ ...sizes, [first]: a, [second]: b });
  };
  const register = useCallback((title: string, host: HTMLElement) => {
    setHosts(prev => new Map(prev).set(title, host));
    setLayout(prev => prev.some(item => item.title === title) ? prev : [...prev, { title, zone: defaultDockZone(title) }]);
    return () => { host.remove(); setMaximized(current => current === title ? null : current); setHosts(prev => { const next = new Map(prev); next.delete(title); return next; }); };
  }, []);
  const move = useCallback((title: string, zone: DockZone, before?: string) => setLayout(prev => moveDockPanel(prev, title, zone, before)), []);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(layout)); } catch { /* Storage may be unavailable. */ } }, [layout]);
  useEffect(() => {
    for (const item of layout) {
      const host = hosts.get(item.title), target = zones.current[item.zone];
      if (host && target) {
        host.style.display = hiddenPanels.has(item.title) ? "none" : "";
        target.appendChild(host);
      }
    }
    // Moving DOM hosts preserves mounted React sources, file selection and filters.
    window.dispatchEvent(new Event("resize"));
  }, [layout, hosts, hiddenPanels]);
  // Same dimensions and look as the panel-header icon buttons.
  const toolButtonStyle = { display: "inline-flex", alignItems: "center", justifyContent: "center", width: 30, height: 30, flexShrink: 0, border: `1px solid ${theme.colors.border}`, borderRadius: 6, background: theme.colors.surfaceAlt, color: theme.colors.textPrimary, cursor: "pointer" } as const;
  return <DockContext.Provider value={{ register, move, drag, setDrag, hide, maximized, maximize: setMaximized, zone: title => layout.find(item => item.title === title)?.zone ?? defaultDockZone(title) }}>
    <div style={{ display: "flex", flexDirection: "column", gap: 4, ...(focused ? { position: "fixed" as const, inset: 0, zIndex: 1200, background: theme.colors.background, padding: 6, overflow: "auto" as const } : {}) }}>
    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
    {/* Status on the left (truncates, never wraps); the workspace buttons stay together on the right of the same row. */}
    <div style={{ flex: "1 1 0", minWidth: 0, display: "flex", alignItems: "center", gap: 12, overflow: "hidden" }}>{status}</div>
<div style={{ display: "flex", gap: 6, flexShrink: 0, marginLeft: "auto" }}>
<button type="button" className="signal-dock-toolbtn" aria-label="Reset panel docking layout" title="Reset layout: restore default panel positions, widths and hidden panels" style={toolButtonStyle} onClick={() => { setMaximized(null); setHiddenPanels(new Set()); setWidths({left:1,center:3,right:1.3}); setLayout([...hosts.keys()].map(title => ({ title, zone: defaultDockZone(title) }))); }}><RotateCcw size={16} aria-hidden="true" /></button>
      <button type="button" aria-label={focused ? "Exit workspace focus mode" : "Maximize docking workspace"} title={focused ? "Exit focus mode (Esc)" : "Maximize docking workspace"} aria-pressed={focused} onClick={() => setFocused(value => !value)} className="signal-dock-toolbtn" style={toolButtonStyle}>{focused ? <Minimize size={16} aria-hidden="true" /> : <Maximize size={16} aria-hidden="true" />}</button>
    </div>
    </div>
    {/* Hidden-panel restore tabs get their own row, rendered only while a panel is hidden; the tabs scroll instead of wrapping. */}
    {hiddenPanels.size > 0 && <nav aria-label="Hidden panel tabs" style={{ display: "flex", flexWrap: "nowrap", gap: 3, minWidth: 0, overflowX: "auto", scrollbarWidth: "thin", borderBottom: `1px solid ${theme.colors.border}` }}>
      {layout.filter(item => hiddenPanels.has(item.title) && hosts.has(item.title)).map(item => <button key={item.title} type="button" title={`Restore ${item.title}`} aria-label={`Restore ${item.title}`} onClick={() => restore(item.title)} style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0, whiteSpace: "nowrap", padding: "4px 8px", cursor: "pointer", color: theme.colors.textPrimary, background: theme.colors.surfaceAlt, border: `1px solid ${theme.colors.border}`, borderBottom: `2px solid ${theme.colors.primary}`, borderRadius: "6px 6px 0 0" }}><PanelTopOpen size={16} aria-hidden="true" />{item.title}</button>)}
    </nav>}
    <div className="signal-dock-workspace" style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "stretch" }}>
      <style>{`.signal-dock-toolbtn:hover{border-color:${theme.colors.primary} !important;color:${theme.colors.primary} !important} .signal-dock-toolbtn:focus-visible{outline:2px solid ${theme.colors.primary};outline-offset:1px} .signal-dock-zone {display:flex;flex-direction:column;gap:12px;min-width:0} .signal-dock-bottom {flex-direction:row;flex-wrap:wrap;align-items:stretch} .signal-dock-bottom [data-dock-title] {flex:1 1 calc((100% - 48px) / 5);min-width:0} .signal-dock-bottom [data-dock-title="Signal Source"] {flex-basis:100% !important} .signal-dock-center {justify-content:space-between} .signal-dock-center [data-dock-title="Detected Signals"] {flex:1 0 auto;display:flex;flex-direction:column} .signal-dock-center [data-dock-title="Detected Signals"] > section {flex:1 1 auto;display:flex;flex-direction:column} .signal-dock-center [data-dock-title="Detected Signals"] > section > div[id] {flex:1 1 auto;max-height:none !important} .signal-dock-right :is([data-dock-title="Receiver Locations"],[data-dock-title="Location List"]) {flex:1 1 0;min-height:200px;display:flex;flex-direction:column} .signal-dock-right :is([data-dock-title="Receiver Locations"],[data-dock-title="Location List"]) > section {flex:1 1 auto;display:flex;flex-direction:column;min-height:0} .signal-dock-right :is([data-dock-title="Receiver Locations"],[data-dock-title="Location List"]) > section > div[id] {flex:1 1 auto} .signal-dock-bottom :is([data-dock-title="Band Utilization"],[data-dock-title="Top Active Frequencies"],[data-dock-title="Signal Classification"]) {min-height:300px} .signal-dock-bottom [data-dock-title], :is(.signal-dock-left,.signal-dock-center,.signal-dock-right) [data-dock-title]:not([data-dock-title="Detected Signals"]):not([data-dock-title="Signal Details"]):not([data-dock-title="Real-Time View"]):not([data-dock-title="Detection Summary"]):not([data-dock-title="Signal Waveform"]):not(:has(~ [data-dock-title]:not([data-dock-title="Detected Signals"]):not([data-dock-title="Signal Details"]):not([data-dock-title="Real-Time View"]):not([data-dock-title="Detection Summary"]):not([data-dock-title="Signal Waveform"]):not([style*="display: none"]))) {flex-grow:1;display:flex;flex-direction:column} .signal-dock-bottom [data-dock-title] > section, :is(.signal-dock-left,.signal-dock-center,.signal-dock-right) [data-dock-title]:not([data-dock-title="Detected Signals"]):not([data-dock-title="Signal Details"]):not([data-dock-title="Real-Time View"]):not([data-dock-title="Detection Summary"]):not([data-dock-title="Signal Waveform"]):not(:has(~ [data-dock-title]:not([data-dock-title="Detected Signals"]):not([data-dock-title="Signal Details"]):not([data-dock-title="Real-Time View"]):not([data-dock-title="Detection Summary"]):not([data-dock-title="Signal Waveform"]):not([style*="display: none"]))) > section {flex:1 1 auto;display:flex;flex-direction:column} .signal-dock-bottom [data-dock-title] > section > div[id], :is(.signal-dock-left,.signal-dock-center,.signal-dock-right) [data-dock-title]:not([data-dock-title="Detected Signals"]):not([data-dock-title="Signal Details"]):not([data-dock-title="Real-Time View"]):not([data-dock-title="Detection Summary"]):not([data-dock-title="Signal Waveform"]):not(:has(~ [data-dock-title]:not([data-dock-title="Detected Signals"]):not([data-dock-title="Signal Details"]):not([data-dock-title="Real-Time View"]):not([data-dock-title="Detection Summary"]):not([data-dock-title="Signal Waveform"]):not([style*="display: none"]))) > section > div[id] {flex:1 1 auto} @media(max-width:1499px){.signal-dock-bottom [data-dock-title] {flex-basis:calc((100% - 24px) / 3)}} @media(max-width:1099px){.signal-dock-bottom [data-dock-title] {flex-basis:calc((100% - 12px) / 2)}} @media(max-width:899px){.signal-dock-splitter {display:none !important}} @media(max-width:650px){.signal-dock-zone {flex-basis:100% !important} .signal-dock-bottom [data-dock-title] {flex-basis:100%}}`}</style>
      {DOCK_ZONES.map(zone => <div key={zone} className={`signal-dock-zone signal-dock-${zone}`} style={{ display: !drag && !visibleZones.has(zone) ? "none" : undefined, position: "relative", flex: zone === "bottom" ? "1 1 100%" : `${widths[zone]} 1 0px`, minWidth: zone === "bottom" ? 0 : `min(100%, ${MIN_ZONE_WIDTH[zone]}px)`, maxWidth: "100%", outline: over === zone ? `2px dashed ${theme.colors.primary}` : undefined, padding: drag ? 6 : 0, boxSizing: "border-box", background: over === zone ? theme.colors.surfaceAlt : undefined }} onDragOver={event => { if (!drag) return; event.preventDefault(); event.dataTransfer.dropEffect = "move"; setOver(zone); }} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(null); }} onDrop={event => { if (!drag) return; event.preventDefault(); move(drag, zone); setDrag(null); setOver(null); }}>
        {drag && <div style={{ fontSize: 12, color: theme.colors.textSecondary, padding: 6 }}>Dock {zone}</div>}
        <div ref={element => { zones.current[zone] = element; }} style={{ display: "contents" }} />
        {zone !== "bottom" && columns.indexOf(zone) >= 0 && columns.indexOf(zone) < columns.length - 1 && <div className="signal-dock-splitter" role="separator" aria-orientation="vertical" aria-label={`Resize ${zone} dock width`} aria-valuenow={Math.round(widths[zone] / columns.reduce((sum, key) => sum + widths[key], 0) * 100)} aria-valuemin={0} aria-valuemax={100} tabIndex={0} title="Drag to resize column; arrow keys adjust width" style={{position:"absolute",right:-9,top:0,bottom:0,width:6,minHeight:80,cursor:"col-resize",touchAction:"none",background:theme.colors.border,borderRadius:3,zIndex:10}} onPointerDown={event => {
          event.preventDefault(); event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId);
          const sizes = {...widths};
          for(const key of columns) sizes[key] = zones.current[key]?.parentElement?.getBoundingClientRect().width ?? widths[key];
          resizing.current = {x:event.clientX,first:zone,second:columns[columns.indexOf(zone)+1],sizes};
        }} onPointerMove={event => { const start=resizing.current; if(start) resizeColumns(start.first,start.second,event.clientX-start.x,start.sizes); }} onPointerUp={event => { resizing.current=null; event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={() => {resizing.current=null;}} onLostPointerCapture={() => {resizing.current=null;}} onKeyDown={event => {
          if(event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault(); const sizes={...widths}; for(const key of columns) sizes[key]=zones.current[key]?.parentElement?.getBoundingClientRect().width ?? widths[key];
          resizeColumns(zone,columns[columns.indexOf(zone)+1],event.key === "ArrowRight" ? 20 : -20,sizes);
        }} />}

      </div>)}
    </div>
    <div style={{ display: "none" }}>{children}</div>
    </div>
  </DockContext.Provider>;
}
