import React, { useMemo } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useTheme } from "../../../context/ThemeContext";
import { useDFContext } from "../context/DFContext";
import { systemColor } from "../utils/triangulation";

const MAX_POINTS_PER_SYSTEM = 90;
const MIN_RSSI_DBM = -140;
const MAX_RSSI_DBM = 10;
const EWMA_ALPHA = 0.35;

type ChartRow = {
  timestampMs: number;
} & Record<string, number | undefined>;

type SeriesMeta = {
  key: string;
  systemId: string;
  color: string;
  latestPower: number;
  sampleCount: number;
  minPower: number;
  maxPower: number;
};

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function round1(value: number) {
  return Math.round(value * 10) / 10;
}

function formatTime(value: number, options?: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    ...options,
  }).format(value);
}

function computeIqrBounds(values: number[]) {
  if (values.length < 8) {
    return { lower: MIN_RSSI_DBM, upper: MAX_RSSI_DBM };
  }

  const sorted = [...values].sort((left, right) => left - right);
  const q1 = sorted[Math.floor((sorted.length - 1) * 0.25)];
  const q3 = sorted[Math.floor((sorted.length - 1) * 0.75)];
  const iqr = q3 - q1;

  if (!Number.isFinite(iqr) || iqr <= 0) {
    return { lower: MIN_RSSI_DBM, upper: MAX_RSSI_DBM };
  }

  return {
    lower: clamp(q1 - iqr * 1.5, MIN_RSSI_DBM, MAX_RSSI_DBM),
    upper: clamp(q3 + iqr * 1.5, MIN_RSSI_DBM, MAX_RSSI_DBM),
  };
}

export default function RssiChartPanel() {
  const { rfData, systemIds, selectedSystems } = useDFContext();
  const { theme, mode } = useTheme();

  const activeIds = selectedSystems.length > 0 ? selectedSystems : systemIds;

  const chartModel = useMemo(() => {
    const rowsByTimestamp = new Map<number, ChartRow>();
    const series: SeriesMeta[] = [];
    const yValues: number[] = [];
    const now = Date.now();

    activeIds.forEach((systemId, systemIndex) => {
      const records = (rfData[systemId] ?? []).slice(0, MAX_POINTS_PER_SYSTEM).reverse();
      if (records.length === 0) {
        return;
      }

      const parsed = records
        .map((record, recordIndex) => {
          const power = Number(record.power);
          if (!Number.isFinite(power) || power < MIN_RSSI_DBM || power > MAX_RSSI_DBM) {
            return null;
          }

          const parsedTimestamp = Date.parse(record.timestamp ?? "");
          const fallbackTimestamp = now - (records.length - recordIndex) * 1000;

          return {
            timestampMs: Number.isFinite(parsedTimestamp) ? parsedTimestamp : fallbackTimestamp,
            power,
          };
        })
        .filter((record): record is { timestampMs: number; power: number } => record !== null)
        .sort((left, right) => left.timestampMs - right.timestampMs);

      if (parsed.length === 0) {
        return;
      }

      const { lower, upper } = computeIqrBounds(parsed.map((record) => record.power));
      const cleaned = parsed.filter((record) => record.power >= lower && record.power <= upper);
      const usable = cleaned.length > 0 ? cleaned : parsed;
      const key = `series_${systemIndex}`;
      let smoothedPower = usable[0].power;

      usable.forEach((record, index) => {
        smoothedPower = index === 0
          ? record.power
          : smoothedPower + EWMA_ALPHA * (record.power - smoothedPower);

        const nextValue = round1(smoothedPower);
        const row = rowsByTimestamp.get(record.timestampMs) ?? { timestampMs: record.timestampMs };
        row[key] = nextValue;
        rowsByTimestamp.set(record.timestampMs, row);
        yValues.push(nextValue);
      });

      series.push({
        key,
        systemId,
        color: systemColor(systemId, systemIds),
        latestPower: round1(usable[usable.length - 1].power),
        sampleCount: usable.length,
        minPower: round1(Math.min(...usable.map((record) => record.power))),
        maxPower: round1(Math.max(...usable.map((record) => record.power))),
      });
    });

    const rows = Array.from(rowsByTimestamp.values())
      .sort((left, right) => left.timestampMs - right.timestampMs)
      .slice(-MAX_POINTS_PER_SYSTEM * Math.max(series.length, 1));

    if (yValues.length === 0 || rows.length === 0) {
      return {
        rows,
        series,
        yDomain: [MIN_RSSI_DBM, -40] as [number, number],
        windowLabel: "No valid signal samples",
      };
    }

    const minValue = Math.min(...yValues);
    const maxValue = Math.max(...yValues);
    const yDomain: [number, number] = [
      clamp(Math.floor((minValue - 6) / 10) * 10, MIN_RSSI_DBM, -20),
      clamp(Math.ceil((maxValue + 6) / 10) * 10, -120, MAX_RSSI_DBM),
    ];
    const firstTimestamp = rows[0].timestampMs;
    const lastTimestamp = rows[rows.length - 1].timestampMs;

    return {
      rows,
      series,
      yDomain,
      windowLabel: `${formatTime(firstTimestamp)} - ${formatTime(lastTimestamp)}`,
    };
  }, [activeIds, rfData, systemIds]);

  return (
    <div style={{ background: theme.colors.surface, border: `1px solid ${theme.colors.border}`, borderRadius: 10, overflow: "hidden", minHeight: 320, display: "flex", flexDirection: "column", boxShadow: theme.shadows.sm }}>
      <div style={{ padding: "8px 14px", borderBottom: `1px solid ${theme.colors.border}`, background: mode === "dark" ? "rgba(0,229,255,0.04)" : "rgba(37,99,235,0.08)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 6, height: 6, borderRadius: "50%", background: theme.colors.success, boxShadow: `0 0 6px ${theme.colors.success}` }} />
        <span style={{ fontSize: 11, fontWeight: 600, color: theme.colors.textPrimary, letterSpacing: "0.8px", fontFamily: theme.typography.fontFamily }}>
          RSSI TREND
        </span>
        <span style={{ marginLeft: "auto", fontSize: 10, fontFamily: theme.typography.fontFamily, color: theme.colors.textSecondary }}>
          {chartModel.windowLabel}
        </span>
      </div>

      <div style={{ flex: 1, minHeight: 0, padding: 10, display: "grid", gridTemplateRows: "minmax(0, 1fr) auto", gap: 10 }}>
        {chartModel.series.length === 0 || chartModel.rows.length === 0 ? (
          <div style={{ display: "grid", placeItems: "center", color: theme.colors.textSecondary, fontSize: 12, fontFamily: theme.typography.fontFamily }}>
            Waiting for valid RSSI samples.
          </div>
        ) : (
          <>
            <div style={{ minHeight: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartModel.rows} margin={{ top: 12, right: 16, bottom: 6, left: 0 }}>
                  <CartesianGrid stroke={mode === "dark" ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.10)"} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="timestampMs"
                    type="number"
                    domain={["dataMin", "dataMax"]}
                    scale="time"
                    minTickGap={28}
                    tickFormatter={(value) => formatTime(Number(value))}
                    tick={{ fill: theme.colors.textSecondary, fontSize: 10 }}
                    axisLine={{ stroke: theme.colors.border }}
                    tickLine={{ stroke: theme.colors.border }}
                  />
                  <YAxis
                    domain={chartModel.yDomain}
                    tickFormatter={(value) => `${value}`}
                    tick={{ fill: theme.colors.textSecondary, fontSize: 10 }}
                    axisLine={{ stroke: theme.colors.border }}
                    tickLine={{ stroke: theme.colors.border }}
                    width={48}
                  />
                    <Tooltip
                    labelFormatter={(value) => formatTime(Number(value), { month: "short", day: "2-digit" })}
                    formatter={((value: any, name: any) => [
                      typeof value === "number" ? `${value.toFixed(1)} dBm` : "--",
                      name,
                    ]) as any}
                    contentStyle={{
                      background: theme.colors.surface,
                      border: `1px solid ${theme.colors.border}`,
                      borderRadius: 8,
                      color: theme.colors.textPrimary,
                    }}
                  />
                  {chartModel.series.length > 1 && <Legend wrapperStyle={{ paddingTop: 6, fontSize: 11 }} />}
                  <ReferenceLine y={-70} stroke={theme.colors.warning} strokeDasharray="4 4" ifOverflow="extendDomain" />
                  <ReferenceLine y={-100} stroke={(theme.colors as any).error || "#ef4444"} strokeDasharray="4 4" ifOverflow="extendDomain" />
                  {chartModel.series.map((entry) => (
                    <Line
                      key={entry.key}
                      type="monotone"
                      dataKey={entry.key}
                      name={entry.systemId}
                      stroke={entry.color}
                      strokeWidth={2.2}
                      dot={false}
                      connectNulls
                      isAnimationActive={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(126px, 1fr))", gap: 8 }}>
              {chartModel.series.map((entry) => (
                <div key={entry.key} style={{ padding: "6px 8px", borderRadius: 8, background: `${entry.color}10`, border: `1px solid ${entry.color}40`, display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ width: 10, height: 10, borderRadius: "50%", background: entry.color, flexShrink: 0 }} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 11, color: theme.colors.textPrimary, fontWeight: 700, fontFamily: "monospace", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{entry.systemId}</div>
                    <div style={{ fontSize: 10, color: theme.colors.textSecondary }}>
                      {`${entry.latestPower.toFixed(1)} dBm • ${entry.sampleCount} pts`}
                    </div>
                    <div style={{ fontSize: 10, color: theme.colors.textSecondary }}>
                      {`${entry.minPower.toFixed(0)} to ${entry.maxPower.toFixed(0)} dBm`}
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
