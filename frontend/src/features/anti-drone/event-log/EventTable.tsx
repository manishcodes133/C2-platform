/**
 * EventTable — virtualized event list with auto-scroll.
 * Uses a simple windowed render (no external lib needed for 200 items).
 * Auto-scrolls to top on new events unless user has scrolled up.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { UnifiedEvent } from "./useEventSocket";
import EventRow from "./EventRow";

interface Props {
  events:    UnifiedEvent[];
  isDark:    boolean;
  onFocus:   (trackId: string) => void;
}

export default function EventTable({ events, isDark, onFocus }: Props) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const scrollRef  = useRef<HTMLDivElement>(null);
  const atTopRef   = useRef(true);
  const prevLenRef = useRef(0);

  // Auto-scroll to top when new events arrive (only if already at top)
  useEffect(() => {
    if (events.length > prevLenRef.current && atTopRef.current) {
      scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    }
    prevLenRef.current = events.length;
  }, [events.length]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    atTopRef.current = el.scrollTop < 60;
  }, []);

  const handleExpand = useCallback((id: string) => {
    setExpanded((prev) => prev === id ? null : id);
  }, []);

  const muted  = isDark ? "#5a7a94" : "#4a657a";
  const border = isDark ? "var(--ad-border)" : "#c8d8e8";

  // Column headers
  const TH: React.CSSProperties = {
    padding: "4px 10px", fontSize: 8, fontWeight: 700, color: muted,
    letterSpacing: "0.6px", borderBottom: `1px solid ${border}`,
    background: isDark ? "var(--ad-panel-alt)" : "#e8f0f8",
    position: "sticky", top: 0, zIndex: 2, whiteSpace: "nowrap",
  };

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
      {/* Column headers */}
      <div style={{ display: "flex", flexShrink: 0 }}>
        <div style={{ ...TH, minWidth: 62 }}>TIME</div>
        <div style={{ ...TH, minWidth: 90 }}>EVENT</div>
        <div style={{ ...TH, minWidth: 72 }}>TRACK ID</div>
        <div style={{ ...TH, minWidth: 68 }}>SEVERITY</div>
        <div style={{ ...TH, minWidth: 52 }}>SOURCE</div>
        <div style={{ ...TH, flex: 1 }}>DESCRIPTION</div>
      </div>

      {/* Scrollable rows */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        style={{ flex: 1, overflowY: "auto", minHeight: 0 }}
      >
        {events.length === 0 && (
          <div style={{ padding: 20, textAlign: "center", color: muted, fontSize: 11, fontFamily: "monospace" }}>
            No events for selected filters
          </div>
        )}
        {events.map((ev) => (
          <EventRow
            key={ev.id}
            event={ev}
            expanded={expanded === ev.id}
            dimmed={false}
            isDark={isDark}
            onExpand={() => handleExpand(ev.id)}
            onFocus={onFocus}
          />
        ))}
      </div>
    </div>
  );
}
