/**
 * TargetList — sortable target table for the radar scope.
 * Columns: ID | Range | Speed | Alt | Heading | Threat | Signal | Status
 * Click row → select target (highlights on scope + calls onSelect)
 */
import React, { useMemo, useState } from "react";
import type { ScopeTarget } from "./RadarCanvas";

type SortKey = "distKm" | "speedKmh" | "threatLevel" | "altitude";

const THREAT_COLOR_DARK: Record<string, string> = {
  LOW: "#4ade80", MEDIUM: "#fbbf24", HIGH: "#f97316", CRITICAL: "#ef4444",
};
const THREAT_COLOR_LIGHT: Record<string, string> = {
  LOW: "#15803d", MEDIUM: "#b45309", HIGH: "#c2410c", CRITICAL: "#b91c1c",
};
const THREAT_ORDER: Record<string, number> = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 };

function signalBars(dbm: number): string {
  // -40 → 5 bars, -115 → 0 bars
  const bars = Math.round(Math.max(0, Math.min(5, (dbm + 115) / 15)));
  return "█".repeat(bars) + "░".repeat(5 - bars);
}

interface Props {
  targets:    ScopeTarget[];
  selectedId: string | null;
  onSelect:   (id: string) => void;
  isDark:     boolean;
}

export default function TargetList({ targets, selectedId, onSelect, isDark }: Props) {
  const [sortKey, setSortKey]   = useState<SortKey>("distKm");
  const [sortAsc, setSortAsc]   = useState(true);

  const sorted = useMemo(() => {
    return [...targets].sort((a, b) => {
      let va: number, vb: number;
      if (sortKey === "threatLevel") {
        va = THREAT_ORDER[a.threatLevel] ?? 0;
        vb = THREAT_ORDER[b.threatLevel] ?? 0;
      } else {
        va = a[sortKey] as number;
        vb = b[sortKey] as number;
      }
      return sortAsc ? va - vb : vb - va;
    });
  }, [targets, sortKey, sortAsc]);

  const border = isDark ? "var(--ad-border)" : "#c8d8e8";
  const muted  = isDark ? "var(--ad-text-muted)" : "#4a657a";
  const text   = isDark ? "var(--ad-text)" : "#0b1e2d";
  const panelAlt = isDark ? "var(--ad-panel-alt)" : "#e8f0f8";

  const TH: React.CSSProperties = {
    padding: "4px 8px", fontSize: 8, fontWeight: 700, color: muted,
    letterSpacing: "0.5px", borderBottom: `1px solid ${border}`,
    background: panelAlt, cursor: "pointer", whiteSpace: "nowrap",
    userSelect: "none",
  };
  const TD: React.CSSProperties = {
    padding: "4px 8px", fontSize: 10, color: text,
    borderBottom: `1px solid ${isDark ? "rgba(14,42,69,0.4)" : "rgba(200,216,232,0.5)"}`,
    whiteSpace: "nowrap", fontFamily: "monospace",
  };

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((v) => !v);
    else { setSortKey(key); setSortAsc(true); }
  };

  const sortIndicator = (key: SortKey) =>
    sortKey === key ? (sortAsc ? " ↑" : " ↓") : "";

  return (
    <div style={{ flex: 1, overflowY: "auto", minHeight: 0 }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>
            <th style={TH}>ID</th>
            <th style={{ ...TH }} onClick={() => handleSort("distKm")}>RANGE{sortIndicator("distKm")}</th>
            <th style={{ ...TH }} onClick={() => handleSort("speedKmh")}>SPEED{sortIndicator("speedKmh")}</th>
            <th style={{ ...TH }} onClick={() => handleSort("altitude")}>ALT{sortIndicator("altitude")}</th>
            <th style={TH}>HDG</th>
            <th style={{ ...TH }} onClick={() => handleSort("threatLevel")}>THREAT{sortIndicator("threatLevel")}</th>
            <th style={TH}>SIG</th>
            <th style={TH}>STATUS</th>
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 && (
            <tr><td colSpan={8} style={{ ...TD, textAlign: "center", color: muted, padding: 12 }}>No targets</td></tr>
          )}
          {sorted.map((t) => {
            const tc = (isDark ? THREAT_COLOR_DARK : THREAT_COLOR_LIGHT)[t.threatLevel] ?? (isDark ? "#4ade80" : "#15803d");
            const isSelected = t.id === selectedId;
            const rowBg = isSelected
              ? (isDark ? "rgba(0,229,255,0.08)" : "rgba(0,100,200,0.08)")
              : "transparent";
            return (
              <tr
                key={t.id}
                onClick={() => onSelect(t.id)}
                style={{ background: rowBg, cursor: "pointer", transition: "background 0.1s" }}
              >
                <td style={{ ...TD, fontWeight: 700, color: tc }}>{t.id}</td>
                <td style={TD}>{t.distKm.toFixed(1)} km</td>
                <td style={TD}>{t.speedKmh.toFixed(0)} km/h</td>
                <td style={TD}>{t.altitude.toFixed(0)} m</td>
                <td style={TD}>{t.azimuthDeg.toFixed(0)}°</td>
                <td style={{ ...TD }}>
                  <span style={{
                    fontSize: 8, fontWeight: 700, color: tc,
                    background: tc + "18", border: `1px solid ${tc}30`,
                    padding: "0 5px", borderRadius: 3,
                    animation: t.threatLevel === "CRITICAL" ? "adBlink 0.7s ease-in-out infinite" : undefined,
                  }}>
                    {t.threatLevel}
                  </span>
                </td>
                <td style={{ ...TD, fontSize: 9, color: t.signalDbm > -70 ? "#4ade80" : t.signalDbm > -85 ? "#fbbf24" : "#f87171", letterSpacing: "-1px" }}>
                  {signalBars(t.signalDbm)}
                </td>
                <td style={{ ...TD, fontSize: 9, color: t.jammed ? "#ef4444" : muted }}>
                  {t.jammed ? "JAMMED" : t.status}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
