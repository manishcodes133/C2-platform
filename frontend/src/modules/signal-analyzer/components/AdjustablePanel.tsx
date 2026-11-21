import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronUp, Eye, EyeOff, Maximize2, Minimize2, GripVertical, PanelLeft, PanelRight, PanelBottom, PanelsTopLeft } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import { useDockWorkspace } from "./DockWorkspace";

/** Keep children mounted so hiding a panel never stops a source or loses edits. */
export default function AdjustablePanel({ title, children }: { title: string; children: ReactNode }) {
  const { theme } = useTheme();
  const id = useId();
  const body = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [enlarged, setEnlarged] = useState(false);
  const dock = useDockWorkspace();
  const register = dock?.register;
  const [host] = useState(() => document.createElement("div"));
  const [dockMenu, setDockMenu] = useState(false);
  useLayoutEffect(() => {
    if (!register) return;
    host.dataset.dockTitle = title;
    host.style.minWidth = "0";
    return register(title, host);
  }, [register, title, host]);
  const buttonStyle = { display: "inline-flex", alignItems: "center", justifyContent: "center", width: 30, height: 30, border: `1px solid ${theme.colors.border}`, borderRadius: 6, background: theme.colors.surfaceAlt, color: theme.colors.textPrimary, cursor: "pointer" };
  const panel = <section className="osa-adjustable-panel" aria-label={title} onDragOver={event => { if (dock?.drag && dock.drag !== title) { event.preventDefault(); event.stopPropagation(); event.currentTarget.style.outline = `2px dashed ${theme.colors.primary}`; } }} onDragLeave={event => { event.currentTarget.style.outline = ""; }} onDrop={event => { if (dock?.drag && dock.drag !== title) { event.preventDefault(); event.stopPropagation(); dock.move(dock.drag, dock.zone(title), title); dock.setDrag(null); event.currentTarget.style.outline = ""; } }} style={{ minWidth: 0, alignSelf: "start", width: "100%" }}>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "4px 8px", background: theme.colors.surfaceAlt, borderRadius: "8px 8px 0 0", color: theme.colors.textPrimary }}>
      <span style={{ fontSize: 12, fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>{dock && <button type="button" draggable style={{ ...buttonStyle, cursor: "grab", flexShrink: 0 }} title={`Drag ${title} to dock`} aria-label={`Drag ${title} to dock`} onDragStart={event => { event.dataTransfer.setData("text/plain", title); event.dataTransfer.effectAllowed = "move"; dock.setDrag(title); }} onDragEnd={() => dock.setDrag(null)}><GripVertical size={16} /></button>}{title}</span>
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", justifyContent: "flex-end", position: "relative" }}>
        {dock && <>
          <button type="button" style={buttonStyle} title={`Dock ${title}`} aria-label={`Dock ${title}`} aria-expanded={dockMenu} onClick={() => setDockMenu(v => !v)}><PanelsTopLeft size={16} /></button>
          {dockMenu && <div role="group" aria-label={`Dock position for ${title}`} style={{ position: "absolute", right: 0, top: 34, display: "flex", gap: 4, padding: 6, zIndex: 50, background: theme.colors.surfaceAlt, border: `1px solid ${theme.colors.border}`, borderRadius: 6 }} onKeyDown={event => { if (event.key === "Escape") setDockMenu(false); }}>
            {([['left', PanelLeft], ['center', PanelsTopLeft], ['right', PanelRight], ['bottom', PanelBottom]] as const).map(([zone, Icon]) => <button key={zone} type="button" style={buttonStyle} title={`Dock ${zone}`} aria-label={`Dock ${title} ${zone}`} aria-pressed={dock.zone(title) === zone} onClick={() => { dock.move(title, zone); setDockMenu(false); }}><Icon size={16} /></button>)}
          </div>}
        </>}
        {!hidden && <>
          <button type="button" style={buttonStyle} title={dock ? `Collapse ${title} to tab bar` : `${collapsed ? "Expand" : "Collapse"} ${title}`} aria-label={`${collapsed ? "Expand" : "Collapse"} ${title}`} aria-expanded={!collapsed} aria-controls={id} onClick={() => { if (dock) { setCollapsed(false); setDockMenu(false); dock.hide(title); } else setCollapsed(v => !v); }}>{collapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}</button>
          <button type="button" style={{ ...buttonStyle, opacity: collapsed ? 0.45 : 1 }} disabled={collapsed} title={`${enlarged ? "Auto size" : "Enlarge"} ${title}; drag bottom-right corner to resize`} aria-label={`${enlarged ? "Auto size" : "Enlarge"} ${title}`} aria-pressed={enlarged} onClick={() => { if (body.current) body.current.style.height = ""; setEnlarged(v => !v); }}>{enlarged ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
        </>}
        <button type="button" style={buttonStyle} title={dock ? `Hide ${title} to tab bar` : `${hidden ? "Show" : "Hide"} ${title}`} aria-label={`${hidden ? "Show" : "Hide"} ${title}`} aria-controls={id} onClick={() => { if (dock) { setDockMenu(false); dock.hide(title); } else setHidden(v => !v); }}>{hidden ? <Eye size={16} /> : <EyeOff size={16} />}</button>
      </div>
    </div>
    <div id={id} ref={body} hidden={hidden || collapsed} style={{ display: hidden || collapsed ? "none" : "block", height: enlarged ? 480 : undefined, minHeight: 80, maxHeight: "80vh", overflow: "auto", resize: "vertical" }}>{children}</div>
  </section>;
  return dock ? createPortal(panel, host) : panel;
}
