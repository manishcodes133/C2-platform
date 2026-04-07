import React, { useMemo } from "react";
import { useDFContext } from "../context/DFContext";
import { systemColor } from "../utils/triangulation";
import { useTheme } from "../../../context/ThemeContext";

const CHART_WIDTH = 420;
const CHART_HEIGHT = 210;
const PADDING = { top: 14, right: 10, bottom: 26, left: 40 };
const MIN_DBM = -120;
const MAX_DBM = -40;
const SAMPLE_COUNT = 30;

export default function RssiChartPanel() {
  const { rfData, systemIds, selectedSystems } = useDFContext();
  const { theme, mode } = useTheme();

  const activeIds = selectedSystems.length > 0 ? selectedSystems : systemIds;
  const series = useMemo(
    () => activeIds
      .map((systemId) => {
        const records = (rfData[systemId] ?? []).slice(0, SAMPLE_COUNT).reverse();
        if (records.length === 0) {
          return null;
        }

        return {
          systemId,
          color: systemColor(systemId, systemIds),
          latestPower: records[records.length - 1]?.power ?? null,
          points: records.map((record, index) => ({
            x: index,
            y: Math.min(MAX_DBM, Math.max(MIN_DBM, record.power)),
          })),
        };
      })
      .filter(Boolean) as Array<{
        systemId: string;
        color: string;
        latestPower: number | null;
        points: Array<{ x: number; y: number }>;
      }>,
    [activeIds, rfData, systemIds],
  );

  const plotWidth = CHART_WIDTH - PADDING.left - PADDING.right;
  const plotHeight = CHART_HEIGHT - PADDING.top - PADDING.bottom;
  const sampleDenominator = Math.max(SAMPLE_COUNT - 1, 1);
  const xFor = (index: number) => PADDING.left + (index / sampleDenominator) * plotWidth;
  const yFor = (value: number) => PADDING.top + ((MAX_DBM - value) / (MAX_DBM - MIN_DBM)) * plotHeight;

  return (
    <div style={{ background: theme.colors.surface, border: `1px solid ${theme.colors.border}`, borderRadius: 10, overflow: "hidden", minHeight: 320, display: "flex", flexDirection: "column", boxShadow: theme.shadows.sm }}>
      <div style={{ padding: "8px 14px", borderBottom: `1px solid ${theme.colors.border}`, background: mode === "dark" ? "rgba(0,229,255,0.04)" : "rgba(37,99,235,0.08)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 6, height: 6, borderRadius: "50%", background: theme.colors.success, boxShadow: `0 0 6px ${theme.colors.success}` }} />
        <span style={{ fontSize: 11, fontWeight: 600, color: theme.colors.textPrimary, letterSpacing: "0.8px", fontFamily: theme.typography.fontFamily }}>
          RSSI TREND
        </span>
        <span style={{ marginLeft: "auto", fontSize: 10, fontFamily: theme.typography.fontFamily, color: theme.colors.textSecondary }}>
          LAST {SAMPLE_COUNT} SAMPLES
        </span>
      </div>

      <div style={{ flex: 1, minHeight: 0, padding: 10, display: "grid", gridTemplateRows: "minmax(0, 1fr) auto", gap: 10 }}>
        {series.length === 0 ? (
          <div style={{ display: "grid", placeItems: "center", color: theme.colors.textSecondary, fontSize: 12, fontFamily: theme.typography.fontFamily }}>
            Waiting for signal power data.
          </div>
        ) : (
          <>
            <div style={{ minHeight: 0 }}>
              <svg viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`} style={{ width: "100%", height: "100%", display: "block" }}>
                <rect x="0" y="0" width={CHART_WIDTH} height={CHART_HEIGHT} fill={theme.colors.surface} />
                {[-110, -90, -70, -50].map((tick) => (
                  <g key={tick}>
                    <line x1={PADDING.left} y1={yFor(tick)} x2={CHART_WIDTH - PADDING.right} y2={yFor(tick)} stroke={mode === "dark" ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.10)"} strokeWidth="1" />
                    <text x={PADDING.left - 8} y={yFor(tick) + 4} textAnchor="end" fill={theme.colors.textSecondary} fontSize="10">{tick}</text>
                  </g>
                ))}
                {[0, 10, 20, 29].map((tick) => (
                  <g key={tick}>
                    <line x1={xFor(tick)} y1={PADDING.top} x2={xFor(tick)} y2={CHART_HEIGHT - PADDING.bottom} stroke={mode === "dark" ? "rgba(255,255,255,0.06)" : "rgba(15,23,42,0.08)"} strokeWidth="1" />
                    <text x={xFor(tick)} y={CHART_HEIGHT - 6} textAnchor="middle" fill={theme.colors.textSecondary} fontSize="10">-{SAMPLE_COUNT - 1 - tick}</text>
                  </g>
                ))}
                <text x={CHART_WIDTH / 2} y={CHART_HEIGHT - 2} textAnchor="middle" fill={theme.colors.textSecondary} fontSize="10">SAMPLES AGO</text>
                <text x="12" y={CHART_HEIGHT / 2} textAnchor="middle" fill={theme.colors.textSecondary} fontSize="10" transform={`rotate(-90 12 ${CHART_HEIGHT / 2})`}>
                  RSSI dBm
                </text>
                {series.map((entry) => {
                  const path = entry.points.map((point, index) => `${index === 0 ? "M" : "L"} ${xFor(point.x)} ${yFor(point.y)}`).join(" ");
                  return (
                    <g key={entry.systemId}>
                      <path d={path} fill="none" stroke={entry.color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
                      {entry.points.length > 0 && (
                        <circle cx={xFor(entry.points[entry.points.length - 1].x)} cy={yFor(entry.points[entry.points.length - 1].y)} r="3.5" fill={entry.color} />
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 8 }}>
              {series.map((entry) => (
                <div key={entry.systemId} style={{ padding: "6px 8px", borderRadius: 8, background: `${entry.color}10`, border: `1px solid ${entry.color}40`, display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ width: 10, height: 10, borderRadius: "50%", background: entry.color, flexShrink: 0 }} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 11, color: theme.colors.textPrimary, fontWeight: 700, fontFamily: "monospace" }}>{entry.systemId}</div>
                    <div style={{ fontSize: 10, color: theme.colors.textSecondary }}>
                      {entry.latestPower !== null ? `${entry.latestPower.toFixed(0)} dBm` : "No data"}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}