/**
 * Shared layout pieces for the interception maps (Caller ↔ Receiver, Tower View).
 *
 *  - MapFillContainer: grows to fill the remaining height of a flex column, with a
 *    minimum height. The map sits in an absolutely-positioned box so its
 *    `height: 100%` is always resolvable, whatever the parent flex chain does.
 *  - TelecomMapOverlay: layer toggles (left), summary + legend (right). On narrow or
 *    short maps they collapse into buttons along the bottom-left so nothing overlaps
 *    the toolbar, the scale bar, the compass or the attribution.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";

export function MapFillContainer({ children, minHeight = 450 }: { children: ReactNode; minHeight?: number }) {
  return (
    <div style={{ position: "relative", flex: `1 1 ${minHeight}px`, minHeight, minWidth: 0, width: "100%" }}>
      <div style={{ position: "absolute", inset: 0 }}>{children}</div>
    </div>
  );
}

export type MapToggle = {
  key: string;
  label: string;
  on: boolean;
  onClick: () => void;
  /** Visual group: "primary" (teal), "accent" (purple), "alt" (red). */
  tone?: "primary" | "accent" | "alt";
  /** Adds a small gap before this toggle (group separator). */
  gapBefore?: boolean;
};

const TONES = {
  primary: { dark: "#0e7490", light: "#0891b2", ring: "#22d3ee" },
  accent: { dark: "#7e22ce", light: "#9333ea", ring: "#c084fc" },
  alt: { dark: "#b91c1c", light: "#dc2626", ring: "#f87171" },
} as const;

function toggleStyle(t: MapToggle, isDark: boolean): React.CSSProperties {
  const tone = TONES[t.tone ?? "primary"];
  return t.on
    ? {
        background: isDark ? tone.dark : tone.light,
        color: "#ffffff",
        border: `1px solid ${tone.ring}`,
        fontWeight: 700,
      }
    : {
        background: isDark ? "#1e293b" : "#ffffff",
        color: isDark ? "#cbd5e1" : "#334155",
        border: `1px solid ${isDark ? "#475569" : "#94a3b8"}`,
        fontWeight: 600,
      };
}

type Props = {
  isDark: boolean;
  /** Layer toggles; hidden when empty. */
  toggles: MapToggle[];
  /** Summary card content. */
  summary: ReactNode;
  /** Legend body (without the heading). Hidden when null. */
  legend: ReactNode | null;
  /** Full-map empty state (pointer-events: none). */
  emptyState?: ReactNode;
};

const COMPACT_W = 720;
const COMPACT_H = 430;

export function TelecomMapOverlay({ isDark, toggles, summary, legend, emptyState }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 1000, h: 600 });
  const [open, setOpen] = useState<"layers" | "legend" | "summary" | null>(null);
  const [legendOpen, setLegendOpen] = useState(true);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const compact = size.w < COMPACT_W || size.h < COMPACT_H;

  const panelBg = isDark ? "rgba(15,23,42,0.96)" : "rgba(255,255,255,0.98)";
  const border = isDark ? "rgba(17,193,202,0.45)" : "rgba(8,145,178,0.5)";
  const text = isDark ? "#cbd5e1" : "#334155";
  const panel: React.CSSProperties = {
    background: panelBg, border: `1px solid ${border}`, borderRadius: 8, padding: "6px 12px",
    fontSize: 11, color: text, boxShadow: "0 4px 14px rgba(0,0,0,0.25)", pointerEvents: "auto",
  };

  const toggleButtons = (
    <>
      {toggles.map((t) => (
        <button
          key={t.key}
          type="button"
          aria-pressed={t.on}
          onClick={t.onClick}
          style={{
            ...toggleStyle(t, isDark),
            marginTop: t.gapBefore ? 6 : 0,
            padding: "4px 10px", fontSize: 11, borderRadius: 6, cursor: "pointer",
            textAlign: "left", whiteSpace: "nowrap", display: "flex", alignItems: "center", gap: 6,
          }}
        >
          <span aria-hidden style={{ width: 10, display: "inline-block" }}>{t.on ? "✓" : ""}</span>
          {t.label}
        </button>
      ))}
    </>
  );

  // Legend height cap so it never reaches the compass (bottom ~100px) or the summary above it.
  const legendMax = Math.max(120, size.h - 60 - 76 - 8 - 110);

  const pillBtn = (id: "layers" | "legend" | "summary", label: string, show: boolean) =>
    show ? (
      <button
        key={id}
        type="button"
        aria-expanded={open === id}
        onClick={() => setOpen((cur) => (cur === id ? null : id))}
        style={{
          pointerEvents: "auto", padding: "5px 11px", fontSize: 11, fontWeight: 700, borderRadius: 6, cursor: "pointer",
          background: open === id ? (isDark ? "#0e7490" : "#0891b2") : panelBg,
          color: open === id ? "#fff" : text, border: `1px solid ${border}`,
        }}
      >
        {label} {open === id ? "▾" : "▸"}
      </button>
    ) : null;

  return (
    <div ref={rootRef} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {emptyState}

      {!compact && (
        <>
          {toggles.length > 0 && (
            <div style={{ position: "absolute", top: 76, left: 16, zIndex: 1000, display: "flex", flexDirection: "column", gap: 3, pointerEvents: "auto" }}>
              {toggleButtons}
            </div>
          )}

          <div style={{ position: "absolute", top: 60, right: 16, zIndex: 1000, display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-end", maxWidth: 230 }}>
            <div style={{ ...panel, display: "flex", flexDirection: "column", gap: 2 }}>{summary}</div>
            {legend && (
              <div style={{ ...panel, display: "flex", flexDirection: "column", gap: 5, maxHeight: legendMax, overflowY: "auto" }}>
                <button
                  type="button" onClick={() => setLegendOpen((v) => !v)}
                  style={{ background: "transparent", border: "none", padding: 0, cursor: "pointer", color: text, fontSize: 11, fontWeight: 700, textAlign: "left" }}
                >
                  {legendOpen ? "▾" : "▸"} Legend
                </button>
                {legendOpen && legend}
              </div>
            )}
          </div>
        </>
      )}

      {compact && (
        <div style={{ position: "absolute", left: 12, bottom: 56, zIndex: 1000, display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-start", maxWidth: "calc(100% - 100px)" }}>
          {open === "layers" && toggles.length > 0 && (
            <div style={{ ...panel, display: "flex", flexDirection: "column", gap: 3, maxHeight: Math.max(100, size.h - 180), overflowY: "auto" }}>{toggleButtons}</div>
          )}
          {open === "legend" && legend && (
            <div style={{ ...panel, display: "flex", flexDirection: "column", gap: 5, maxHeight: Math.max(100, size.h - 180), overflowY: "auto" }}>{legend}</div>
          )}
          {open === "summary" && <div style={{ ...panel, display: "flex", flexDirection: "column", gap: 2 }}>{summary}</div>}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {pillBtn("layers", "Layers", toggles.length > 0)}
            {pillBtn("legend", "Legend", !!legend)}
            {pillBtn("summary", "Summary", true)}
          </div>
        </div>
      )}
    </div>
  );
}
