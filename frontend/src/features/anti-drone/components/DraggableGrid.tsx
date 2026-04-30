/**
 * DraggableGrid — zero-dependency draggable/resizable panel grid.
 * Layout is persisted to localStorage so it survives page reloads.
 *
 * Each cell has:
 *  • Drag handle (panel header area)
 *  • Resize handle (bottom-right corner)
 *  • Pop-out button (opens panel in a new browser window)
 */
import React, {
  useCallback, useEffect, useRef, useState,
} from "react";

const STORAGE_KEY = "ad_grid_layout_v2";
const COLS = 12;
const ROW_H = 60; // px per row unit
const GAP   = 10;

export interface GridItem {
  id: string;
  title: string;
  x: number;   // column (0-based)
  y: number;   // row (0-based)
  w: number;   // width in columns
  h: number;   // height in rows
  minW?: number;
  minH?: number;
}

interface Props {
  items: GridItem[];
  containerWidth: number;
  children: (id: string) => React.ReactNode;
  onLayoutChange?: (items: GridItem[]) => void;
}

function loadLayout(defaults: GridItem[]): GridItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const saved: GridItem[] = JSON.parse(raw);
    // Merge: keep saved positions but fall back to defaults for new items
    return defaults.map((d) => saved.find((s) => s.id === d.id) ?? d);
  } catch { return defaults; }
}

function saveLayout(items: GridItem[]) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); } catch { /* ignore */ }
}

export default function DraggableGrid({ items: defaultItems, containerWidth, children, onLayoutChange }: Props) {
  const [layout, setLayout] = useState<GridItem[]>(() => loadLayout(defaultItems));
  const colW = (containerWidth - GAP * (COLS - 1)) / COLS;

  // Sync when defaults change (new panels added)
  useEffect(() => {
    setLayout((prev) => {
      const merged = defaultItems.map((d) => prev.find((p) => p.id === d.id) ?? d);
      return merged;
    });
  }, [defaultItems.length]); // eslint-disable-line

  const dragRef  = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number } | null>(null);
  const resizeRef = useRef<{ id: string; startX: number; startY: number; origW: number; origH: number } | null>(null);

  const updateItem = useCallback((id: string, patch: Partial<GridItem>) => {
    setLayout((prev) => {
      const next = prev.map((it) => it.id === id ? { ...it, ...patch } : it);
      saveLayout(next);
      onLayoutChange?.(next);
      return next;
    });
  }, [onLayoutChange]);

  // ── Drag ──────────────────────────────────────────────────────────────
  const onDragStart = useCallback((e: React.MouseEvent, id: string) => {
    e.preventDefault();
    const item = layout.find((it) => it.id === id)!;
    dragRef.current = { id, startX: e.clientX, startY: e.clientY, origX: item.x, origY: item.y };

    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current) return;
      const dx = ev.clientX - dragRef.current.startX;
      const dy = ev.clientY - dragRef.current.startY;
      const newX = Math.max(0, Math.min(COLS - 1, Math.round(dragRef.current.origX + dx / (colW + GAP))));
      const newY = Math.max(0, Math.round(dragRef.current.origY + dy / (ROW_H + GAP)));
      updateItem(dragRef.current.id, { x: newX, y: newY });
    };
    const onUp = () => { dragRef.current = null; window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, [layout, colW, updateItem]);

  // ── Resize ────────────────────────────────────────────────────────────
  const onResizeStart = useCallback((e: React.MouseEvent, id: string) => {
    e.preventDefault(); e.stopPropagation();
    const item = layout.find((it) => it.id === id)!;
    resizeRef.current = { id, startX: e.clientX, startY: e.clientY, origW: item.w, origH: item.h };

    const onMove = (ev: MouseEvent) => {
      if (!resizeRef.current) return;
      const dx = ev.clientX - resizeRef.current.startX;
      const dy = ev.clientY - resizeRef.current.startY;
      const it = layout.find((i) => i.id === resizeRef.current!.id)!;
      const newW = Math.max(it.minW ?? 2, Math.min(COLS - it.x, Math.round(resizeRef.current.origW + dx / (colW + GAP))));
      const newH = Math.max(it.minH ?? 2, Math.round(resizeRef.current.origH + dy / (ROW_H + GAP)));
      updateItem(resizeRef.current.id, { w: newW, h: newH });
    };
    const onUp = () => { resizeRef.current = null; window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, [layout, colW, updateItem]);

  // ── Pop-out ───────────────────────────────────────────────────────────
  const popOut = useCallback((id: string, title: string) => {
    const w = window.open("", `ad_panel_${id}`, "width=900,height=600,resizable=yes,scrollbars=yes");
    if (!w) return;
    w.document.title = title;
    w.document.body.style.cssText = "margin:0;background:#04080f;color:#e0f7ff;font-family:Inter,system-ui";
    const root = w.document.createElement("div");
    root.id = "root";
    root.style.cssText = "height:100vh;display:flex;flex-direction:column;padding:12px;box-sizing:border-box";
    w.document.body.appendChild(root);
    // Note: full React rendering in pop-out requires a portal; here we show a placeholder
    root.innerHTML = `<div style="display:flex;align-items:center;gap:8px;margin-bottom:12px"><div style="width:8px;height:8px;border-radius:50%;background:#00e5ff;box-shadow:0 0 8px #00e5ff"></div><span style="font-size:13px;font-weight:700;color:#00e5ff;letter-spacing:1px">${title.toUpperCase()}</span></div><div style="flex:1;display:flex;align-items:center;justify-content:center;border:1px solid #0e2a45;border-radius:10px;color:#8ba3c0;font-size:12px">Panel data streams via WebSocket — connect to ws://localhost:8000/ws/rf</div>`;
  }, []);

  // ── Reset layout ──────────────────────────────────────────────────────
  const resetLayout = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setLayout(defaultItems);
  }, [defaultItems]);

  // Compute total grid height
  const maxRow = Math.max(...layout.map((it) => it.y + it.h), 1);
  const totalH = maxRow * (ROW_H + GAP) + GAP;

  return (
    <div style={{ position: "relative", width: "100%", height: totalH }}>
      {/* Reset button */}
      <button
        onClick={resetLayout}
        style={{ position: "absolute", top: -28, right: 0, fontSize: 9, color: "#8ba3c0", background: "transparent", border: "1px solid #0e2a45", borderRadius: 4, padding: "2px 8px", cursor: "pointer", zIndex: 100 }}
      >
        Reset Layout
      </button>

      {layout.map((item) => {
        const left = item.x * (colW + GAP);
        const top  = item.y * (ROW_H + GAP);
        const w    = item.w * (colW + GAP) - GAP;
        const h    = item.h * (ROW_H + GAP) - GAP;

        return (
          <div
            key={item.id}
            style={{
              position: "absolute",
              left, top, width: w, height: h,
              transition: dragRef.current?.id === item.id || resizeRef.current?.id === item.id ? "none" : "left 0.12s, top 0.12s, width 0.12s, height 0.12s",
              boxSizing: "border-box",
            }}
          >
            {/* Drag handle overlay — covers the top 32px */}
            <div
              onMouseDown={(e) => onDragStart(e, item.id)}
              style={{ position: "absolute", top: 0, left: 0, right: 32, height: 32, cursor: "grab", zIndex: 10, borderRadius: "10px 0 0 0" }}
              title="Drag to move"
            />

            {/* Pop-out button */}
            <button
              onClick={() => popOut(item.id, item.title)}
              title="Open in new window"
              style={{ position: "absolute", top: 7, right: 32, zIndex: 20, width: 20, height: 20, borderRadius: 3, border: "1px solid #0e2a45", background: "rgba(6,13,26,0.85)", color: "#8ba3c0", fontSize: 10, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", padding: 0 }}
            >
              ⧉
            </button>

            {/* Panel content */}
            <div style={{ width: "100%", height: "100%", overflow: "hidden", isolation: "isolate" }}>
              {children(item.id)}
            </div>

            {/* Resize handle */}
            <div
              onMouseDown={(e) => onResizeStart(e, item.id)}
              style={{ position: "absolute", bottom: 0, right: 0, width: 14, height: 14, cursor: "se-resize", zIndex: 20, background: "linear-gradient(135deg, transparent 50%, #0e2a45 50%)", borderRadius: "0 0 10px 0" }}
            />
          </div>
        );
      })}
    </div>
  );
}
