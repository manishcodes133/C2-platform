import React, { useMemo } from "react";
import { useDFContext } from "../context/DFContext";
import { systemColor } from "../utils/triangulation";
import { useTheme } from "../../../context/ThemeContext";

function normalizeBearing(value: number) {
  return ((value % 360) + 360) % 360;
}

function bearingToCardinal(bearing: number) {
  const directions = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return directions[Math.round(normalizeBearing(bearing) / 45) % directions.length];
}

export default function CompassPanel() {
  const { latestBySystem, systemIds, selectedSystems } = useDFContext();
  const { theme, mode } = useTheme();

  const activeIds = selectedSystems.length > 0 ? selectedSystems : systemIds;
  const bearings = useMemo(
    () => activeIds
      .map((systemId) => {
        const record = latestBySystem[systemId];
        if (!record || Number.isNaN(record.doa)) {
          return null;
        }

        return {
          systemId,
          doa: normalizeBearing(record.doa),
          color: systemColor(systemId, systemIds),
          power: record.power,
        };
      })
      .filter(Boolean) as Array<{ systemId: string; doa: number; color: string; power: number }>,
    [activeIds, latestBySystem, systemIds],
  );

  const averageBearing = bearings.length > 0
    ? bearings.reduce((sum, entry) => sum + entry.doa, 0) / bearings.length
    : null;

  return (
    <div style={{ background: theme.colors.surface, border: `1px solid ${theme.colors.border}`, borderRadius: 10, overflow: "hidden", minHeight: 320, display: "flex", flexDirection: "column", boxShadow: theme.shadows.sm }}>
      <div style={{ padding: "8px 14px", borderBottom: `1px solid ${theme.colors.border}`, background: mode === "dark" ? "rgba(0,229,255,0.04)" : "rgba(37,99,235,0.08)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 6, height: 6, borderRadius: "50%", background: theme.colors.primary, boxShadow: `0 0 6px ${theme.colors.primary}` }} />
        <span style={{ fontSize: 11, fontWeight: 600, color: theme.colors.textPrimary, letterSpacing: "0.8px", fontFamily: theme.typography.fontFamily }}>
          DF COMPASS
        </span>
        <span style={{ marginLeft: "auto", fontSize: 10, fontFamily: theme.typography.fontFamily, color: theme.colors.textSecondary }}>
          {bearings.length} BEARING{bearings.length !== 1 ? "S" : ""}
        </span>
      </div>

      <div style={{ flex: 1, minHeight: 0, padding: 14, display: "grid", gridTemplateColumns: "minmax(0, 1fr) 150px", gap: 14, alignItems: "center" }}>
        {bearings.length === 0 ? (
          <div style={{ gridColumn: "1 / -1", display: "grid", placeItems: "center", color: theme.colors.textSecondary, fontSize: 12, fontFamily: theme.typography.fontFamily }}>
            Waiting for valid DOA data.
          </div>
        ) : (
          <>
            <div style={{ display: "grid", placeItems: "center", minWidth: 0 }}>
              <svg viewBox="0 0 200 200" style={{ width: "100%", maxWidth: 220, aspectRatio: "1 / 1" }}>
                <circle cx="100" cy="100" r="88" fill="none" stroke={theme.colors.border} strokeWidth="1.5" />
                <circle cx="100" cy="100" r="70" fill="none" stroke={theme.colors.border} strokeWidth="0.7" strokeDasharray="3 5" />
                {Array.from({ length: 12 }, (_, index) => {
                  const angle = (index * 30 * Math.PI) / 180;
                  const inner = index % 3 === 0 ? 80 : 84;
                  return (
                    <line
                      key={`tick-${index}`}
                      x1={100 + inner * Math.sin(angle)}
                      y1={100 - inner * Math.cos(angle)}
                      x2={100 + 88 * Math.sin(angle)}
                      y2={100 - 88 * Math.cos(angle)}
                      stroke={theme.colors.border}
                      strokeWidth={index % 3 === 0 ? 1.2 : 0.8}
                    />
                  );
                })}
                {[
                  ["N", 100, 12],
                  ["S", 100, 194],
                  ["W", 14, 104],
                  ["E", 186, 104],
                ].map(([label, x, y]) => (
                  <text key={String(label)} x={Number(x)} y={Number(y)} textAnchor="middle" fill={theme.colors.textSecondary} fontSize="12" fontWeight="600">
                    {label}
                  </text>
                ))}
                {averageBearing !== null && (
                  <g transform={`rotate(${averageBearing} 100 100)`}>
                    <line x1="100" y1="100" x2="100" y2="28" stroke={theme.colors.primary} strokeWidth="1.5" strokeDasharray="5 4" opacity="0.55" />
                  </g>
                )}
                {bearings.map((entry) => (
                  <g key={entry.systemId} transform={`rotate(${entry.doa} 100 100)`}>
                    <line x1="100" y1="100" x2="100" y2="20" stroke={entry.color} strokeWidth="2.8" strokeOpacity="0.95" />
                    <polygon points="100,11 93,25 107,25" fill={entry.color} />
                  </g>
                ))}
                <circle cx="100" cy="100" r="4" fill={theme.colors.textPrimary} />
              </svg>
            </div>

            <div style={{ display: "grid", gap: 8, minHeight: 0, alignContent: "start" }}>
              <div style={{ padding: "8px 10px", borderRadius: 8, background: theme.colors.surfaceAlt, border: `1px solid ${theme.colors.border}` }}>
                <div style={{ fontSize: 10, color: theme.colors.textSecondary, marginBottom: 4 }}>AVERAGE AZIMUTH</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: theme.colors.primary, lineHeight: 1 }}>
                  {averageBearing !== null ? `${averageBearing.toFixed(1)}°` : "--"}
                </div>
                <div style={{ marginTop: 4, fontSize: 11, color: theme.colors.textSecondary }}>
                  {averageBearing !== null ? bearingToCardinal(averageBearing) : "NO FIX"}
                </div>
              </div>

              <div style={{ display: "grid", gap: 6, overflowY: "auto", minHeight: 0 }}>
                {bearings.map((entry) => (
                  <div key={entry.systemId} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 8px", borderRadius: 8, background: `${entry.color}10`, border: `1px solid ${entry.color}40` }}>
                    <div style={{ width: 10, height: 10, borderRadius: "50%", background: entry.color, flexShrink: 0 }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: theme.colors.textPrimary, fontFamily: "monospace" }}>{entry.systemId}</div>
                      <div style={{ fontSize: 10, color: theme.colors.textSecondary }}>{entry.doa.toFixed(1)}° · {bearingToCardinal(entry.doa)}</div>
                    </div>
                    <div style={{ fontSize: 10, color: entry.power > -75 ? "#4ade80" : entry.power > -90 ? "#fbbf24" : "#f87171", fontWeight: 700 }}>
                      {entry.power.toFixed(0)} dBm
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}