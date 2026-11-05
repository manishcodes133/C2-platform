import React, { useState } from "react";
import type { RadarHistoryFilterParams } from "../../../../api/radarHistory";
import { Filter, RotateCcw, Search, Calendar, ChevronDown, Check } from "lucide-react";

export type TimeRangePreset = "15m" | "1h" | "24h" | "7d" | "all" | "custom";

interface RadarHistoryFiltersProps {
  filters: RadarHistoryFilterParams;
  onFilterChange: (newFilters: Partial<RadarHistoryFilterParams>) => void;
  onClearFilters: () => void;
  availableRadars: Array<{ id: string; name: string }>;
  isDark: boolean;
  timePreset: TimeRangePreset;
  onTimePresetChange: (preset: TimeRangePreset, startIso?: string, endIso?: string) => void;
}

export const RadarHistoryFilters: React.FC<RadarHistoryFiltersProps> = ({
  filters,
  onFilterChange,
  onClearFilters,
  availableRadars,
  isDark,
  timePreset,
  onTimePresetChange,
}) => {
  const [customStart, setCustomStart] = useState<string>("");
  const [customEnd, setCustomEnd] = useState<string>("");
  const [showAdvanced, setShowAdvanced] = useState(false);

  const applyCustomRange = () => {
    if (customStart && customEnd) {
      const startIso = new Date(customStart).toISOString();
      const endIso = new Date(customEnd).toISOString();
      onTimePresetChange("custom", startIso, endIso);
    }
  };

  const PRESETS: { key: TimeRangePreset; label: string }[] = [
    { key: "15m", label: "LAST 15M" },
    { key: "1h", label: "LAST 1H" },
    { key: "24h", label: "LAST 24H" },
    { key: "7d", label: "LAST 7D" },
    { key: "all", label: "ALL TIME" },
    { key: "custom", label: "CUSTOM" },
  ];

  const CLASSIFICATIONS = ["ALL", "DRONE", "BIRD", "AIRCRAFT", "UNKNOWN"];
  const STATUSES = ["ALL", "ACTIVE", "TRACKED", "LOST", "ENDED"];

  const inputBg = isDark ? "rgba(15, 23, 42, 0.6)" : "#ffffff";
  const inputBorder = isDark ? "rgba(51, 65, 85, 0.8)" : "#cbd5e1";
  const textColor = isDark ? "#ffffff" : "#0f172a";

  return (
    <div
      style={{
        background: isDark ? "rgba(15, 23, 42, 0.75)" : "#f8fafc",
        border: `1px solid ${isDark ? "var(--ad-border, #334155)" : "#e2e8f0"}`,
        borderRadius: 6,
        padding: "10px 14px",
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      {/* ── Row 1: Time Range Presets + Target Search + Clear ── */}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, justifyContent: "space-between" }}>
        {/* Time Presets */}
        <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
          <span style={{ fontSize: 10, fontWeight: 800, color: "var(--ad-text-muted, #94a3b8)", letterSpacing: "0.5px", marginRight: 4 }}>
            TIME RANGE:
          </span>
          {PRESETS.map(({ key, label }) => {
            const active = timePreset === key;
            return (
              <button
                key={key}
                onClick={() => {
                  if (key === "custom") {
                    onTimePresetChange("custom");
                  } else {
                    const now = new Date();
                    let start = new Date();
                    if (key === "15m") start = new Date(now.getTime() - 15 * 60 * 1000);
                    else if (key === "1h") start = new Date(now.getTime() - 60 * 60 * 1000);
                    else if (key === "24h") start = new Date(now.getTime() - 24 * 60 * 60 * 1000);
                    else if (key === "7d") start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
                    else if (key === "all") {
                      onTimePresetChange("all", undefined, undefined);
                      return;
                    }
                    onTimePresetChange(key, start.toISOString(), now.toISOString());
                  }
                }}
                style={{
                  padding: "4px 8px",
                  borderRadius: 4,
                  fontSize: 10,
                  fontWeight: 700,
                  cursor: "pointer",
                  letterSpacing: "0.4px",
                  border: `1px solid ${active ? "var(--ad-accent, #00e5ff)" : inputBorder}`,
                  background: active ? (isDark ? "rgba(0, 229, 255, 0.15)" : "rgba(2, 132, 199, 0.15)") : "transparent",
                  color: active ? "var(--ad-accent, #00e5ff)" : "var(--ad-text-muted, #94a3b8)",
                  transition: "all 0.15s ease",
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Action Buttons: Toggle Advanced + Clear */}
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button
            onClick={() => setShowAdvanced((v) => !v)}
            style={{
              padding: "4px 10px",
              borderRadius: 4,
              fontSize: 10,
              fontWeight: 700,
              cursor: "pointer",
              border: `1px solid ${inputBorder}`,
              background: showAdvanced ? (isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)") : "transparent",
              color: "var(--ad-text, #cbd5e1)",
              display: "flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            <Filter size={11} />
            {showAdvanced ? "LESS FILTERS" : "MORE FILTERS"}
          </button>
          <button
            onClick={onClearFilters}
            title="Reset all filters"
            style={{
              padding: "4px 10px",
              borderRadius: 4,
              fontSize: 10,
              fontWeight: 700,
              cursor: "pointer",
              border: `1px solid ${inputBorder}`,
              background: "transparent",
              color: "var(--ad-text-muted, #94a3b8)",
              display: "flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            <RotateCcw size={11} />
            RESET
          </button>
        </div>
      </div>

      {/* ── Custom Range Inputs (if timePreset === 'custom') ── */}
      {timePreset === "custom" && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "8px 10px",
            background: isDark ? "rgba(30, 41, 59, 0.5)" : "#f1f5f9",
            borderRadius: 4,
            flexWrap: "wrap",
          }}
        >
          <Calendar size={13} color="var(--ad-accent, #00e5ff)" />
          <span style={{ fontSize: 10, fontWeight: 700, color: "var(--ad-text-muted, #94a3b8)" }}>FROM:</span>
          <input
            type="datetime-local"
            value={customStart}
            onChange={(e) => setCustomStart(e.target.value)}
            style={{
              padding: "3px 6px",
              fontSize: 10,
              borderRadius: 3,
              border: `1px solid ${inputBorder}`,
              background: inputBg,
              color: textColor,
              fontFamily: "'Roboto Mono', monospace",
            }}
          />
          <span style={{ fontSize: 10, fontWeight: 700, color: "var(--ad-text-muted, #94a3b8)" }}>TO:</span>
          <input
            type="datetime-local"
            value={customEnd}
            onChange={(e) => setCustomEnd(e.target.value)}
            style={{
              padding: "3px 6px",
              fontSize: 10,
              borderRadius: 3,
              border: `1px solid ${inputBorder}`,
              background: inputBg,
              color: textColor,
              fontFamily: "'Roboto Mono', monospace",
            }}
          />
          <button
            onClick={applyCustomRange}
            style={{
              padding: "3px 8px",
              borderRadius: 3,
              fontSize: 10,
              fontWeight: 700,
              cursor: "pointer",
              background: "var(--ad-accent, #00e5ff)",
              color: "#0f172a",
              border: "none",
            }}
          >
            APPLY RANGE
          </button>
        </div>
      )}

      {/* ── Row 2: Radar Filter + Target ID Search + Classification + Status ── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 }}>
        {/* Radar Selection */}
        <div>
          <label style={{ fontSize: 9, fontWeight: 700, color: "var(--ad-text-muted, #94a3b8)", display: "block", marginBottom: 3 }}>
            RADAR SYSTEM
          </label>
          <select
            value={filters.radar_id || "ALL"}
            onChange={(e) => onFilterChange({ radar_id: e.target.value === "ALL" ? undefined : e.target.value, page: 1 })}
            style={{
              width: "100%",
              padding: "4px 8px",
              fontSize: 10,
              borderRadius: 4,
              border: `1px solid ${inputBorder}`,
              background: inputBg,
              color: textColor,
              fontWeight: 600,
            }}
          >
            <option value="ALL">ALL RADARS</option>
            {availableRadars.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name || r.id}
              </option>
            ))}
          </select>
        </div>

        {/* Target ID Search */}
        <div>
          <label style={{ fontSize: 9, fontWeight: 700, color: "var(--ad-text-muted, #94a3b8)", display: "block", marginBottom: 3 }}>
            TARGET / TRACK ID
          </label>
          <div style={{ position: "relative" }}>
            <input
              type="text"
              placeholder="e.g. TGT-01, SIM..."
              value={filters.target_id || ""}
              onChange={(e) => onFilterChange({ target_id: e.target.value, page: 1 })}
              style={{
                width: "100%",
                padding: "4px 8px 4px 22px",
                fontSize: 10,
                borderRadius: 4,
                border: `1px solid ${inputBorder}`,
                background: inputBg,
                color: textColor,
                fontFamily: "'Roboto Mono', monospace",
              }}
            />
            <Search size={11} style={{ position: "absolute", left: 6, top: 7, color: "var(--ad-text-muted, #94a3b8)" }} />
          </div>
        </div>

        {/* Classification */}
        <div>
          <label style={{ fontSize: 9, fontWeight: 700, color: "var(--ad-text-muted, #94a3b8)", display: "block", marginBottom: 3 }}>
            CLASSIFICATION
          </label>
          <select
            value={filters.classification || "ALL"}
            onChange={(e) => onFilterChange({ classification: e.target.value === "ALL" ? undefined : e.target.value, page: 1 })}
            style={{
              width: "100%",
              padding: "4px 8px",
              fontSize: 10,
              borderRadius: 4,
              border: `1px solid ${inputBorder}`,
              background: inputBg,
              color: textColor,
              fontWeight: 600,
            }}
          >
            {CLASSIFICATIONS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {/* Track Status */}
        <div>
          <label style={{ fontSize: 9, fontWeight: 700, color: "var(--ad-text-muted, #94a3b8)", display: "block", marginBottom: 3 }}>
            TRACK STATUS
          </label>
          <select
            value={filters.track_status || "ALL"}
            onChange={(e) => onFilterChange({ track_status: e.target.value === "ALL" ? undefined : e.target.value, page: 1 })}
            style={{
              width: "100%",
              padding: "4px 8px",
              fontSize: 10,
              borderRadius: 4,
              border: `1px solid ${inputBorder}`,
              background: inputBg,
              color: textColor,
              fontWeight: 600,
            }}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ── Row 3: Advanced Numeric Range & Speed (Collapsible) ── */}
      {showAdvanced && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
            gap: 8,
            paddingTop: 8,
            borderTop: `1px dashed ${inputBorder}`,
          }}
        >
          <div>
            <label style={{ fontSize: 9, fontWeight: 700, color: "var(--ad-text-muted, #94a3b8)", display: "block", marginBottom: 3 }}>
              MIN RANGE (KM)
            </label>
            <input
              type="number"
              min="0"
              step="0.5"
              placeholder="0"
              value={filters.min_range_km ?? ""}
              onChange={(e) =>
                onFilterChange({
                  min_range_km: e.target.value ? parseFloat(e.target.value) : undefined,
                  page: 1,
                })
              }
              style={{
                width: "100%",
                padding: "4px 8px",
                fontSize: 10,
                borderRadius: 4,
                border: `1px solid ${inputBorder}`,
                background: inputBg,
                color: textColor,
                fontFamily: "'Roboto Mono', monospace",
              }}
            />
          </div>
          <div>
            <label style={{ fontSize: 9, fontWeight: 700, color: "var(--ad-text-muted, #94a3b8)", display: "block", marginBottom: 3 }}>
              MAX RANGE (KM)
            </label>
            <input
              type="number"
              min="0"
              step="0.5"
              placeholder="250"
              value={filters.max_range_km ?? ""}
              onChange={(e) =>
                onFilterChange({
                  max_range_km: e.target.value ? parseFloat(e.target.value) : undefined,
                  page: 1,
                })
              }
              style={{
                width: "100%",
                padding: "4px 8px",
                fontSize: 10,
                borderRadius: 4,
                border: `1px solid ${inputBorder}`,
                background: inputBg,
                color: textColor,
                fontFamily: "'Roboto Mono', monospace",
              }}
            />
          </div>
          <div>
            <label style={{ fontSize: 9, fontWeight: 700, color: "var(--ad-text-muted, #94a3b8)", display: "block", marginBottom: 3 }}>
              MIN SPEED (KM/H)
            </label>
            <input
              type="number"
              min="0"
              step="5"
              placeholder="0"
              value={filters.min_speed_kmh ?? ""}
              onChange={(e) =>
                onFilterChange({
                  min_speed_kmh: e.target.value ? parseFloat(e.target.value) : undefined,
                  page: 1,
                })
              }
              style={{
                width: "100%",
                padding: "4px 8px",
                fontSize: 10,
                borderRadius: 4,
                border: `1px solid ${inputBorder}`,
                background: inputBg,
                color: textColor,
                fontFamily: "'Roboto Mono', monospace",
              }}
            />
          </div>
          <div>
            <label style={{ fontSize: 9, fontWeight: 700, color: "var(--ad-text-muted, #94a3b8)", display: "block", marginBottom: 3 }}>
              MAX SPEED (KM/H)
            </label>
            <input
              type="number"
              min="0"
              step="5"
              placeholder="500"
              value={filters.max_speed_kmh ?? ""}
              onChange={(e) =>
                onFilterChange({
                  max_speed_kmh: e.target.value ? parseFloat(e.target.value) : undefined,
                  page: 1,
                })
              }
              style={{
                width: "100%",
                padding: "4px 8px",
                fontSize: 10,
                borderRadius: 4,
                border: `1px solid ${inputBorder}`,
                background: inputBg,
                color: textColor,
                fontFamily: "'Roboto Mono', monospace",
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
