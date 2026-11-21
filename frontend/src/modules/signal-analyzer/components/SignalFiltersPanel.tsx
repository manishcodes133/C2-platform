import { useMemo, useState, useEffect } from "react";
import { useTheme } from "../../../context/ThemeContext";
import type { SignalFilters } from "../types/signalAnalyzer.types";
import FilterSection from "./FilterSection";
import { quickTimeWindow } from "../filterTime";
import { BAND_OPTIONS, MODULATION_OPTIONS, QUICK_TIME_OPTIONS, SIGNAL_TYPE_OPTIONS, PROTOCOL_OPTIONS, LOCATION_OPTIONS } from "../constants/filterOptions";

function DualRangeSlider({
  min,
  max,
  onChange,
  theme,
}: {
  min: number;
  max: number;
  onChange: (min: number, max: number) => void;
  theme: any;
}) {
  const minPercent = ((min - 3) / (3000 - 3)) * 100;
  const maxPercent = ((max - 3) / (3000 - 3)) * 100;

  return (
    <div style={{ padding: "0 8px", width: "100%", boxSizing: "border-box" }}>
      <div style={{ position: "relative", width: "100%", height: 20, display: "flex", alignItems: "center", margin: "10px 0" }}>
        {/* Background Track */}
        <div style={{
          position: "absolute",
          left: 0,
          right: 0,
          height: 6,
          borderRadius: 3,
          background: theme.colors.border,
          zIndex: 1,
        }} />
        {/* Active Selected Range Track */}
        <div style={{
          position: "absolute",
          left: `${minPercent}%`,
          right: `${100 - maxPercent}%`,
          height: 6,
          background: theme.colors.primary,
          zIndex: 2,
        }} />
        {/* Slider inputs overlay */}
        <input
          type="range"
          min={3}
          max={3000}
          step={1}
          value={min}
          onChange={(e) => {
            const val = Math.min(Number(e.target.value), max - 1);
            onChange(val, max);
          }}
          style={{
            position: "absolute",
            width: "100%",
            background: "none",
            pointerEvents: "none",
            WebkitAppearance: "none",
            appearance: "none",
            outline: "none",
            height: 20,
            margin: 0,
            zIndex: 3,
          }}
          className="dual-slider-input"
        />
        <input
          type="range"
          min={3}
          max={3000}
          step={1}
          value={max}
          onChange={(e) => {
            const val = Math.max(Number(e.target.value), min + 1);
            onChange(min, val);
          }}
          style={{
            position: "absolute",
            width: "100%",
            background: "none",
            pointerEvents: "none",
            WebkitAppearance: "none",
            appearance: "none",
            outline: "none",
            height: 20,
            margin: 0,
            zIndex: 4,
          }}
          className="dual-slider-input"
        />
        {/* Inject stylesheet to enable pointer-events on slider thumbs only */}
        <style>{`
          .dual-slider-input::-webkit-slider-thumb {
            pointer-events: auto;
            -webkit-appearance: none;
            appearance: none;
            width: 16px;
            height: 16px;
            border-radius: 50%;
            background: ${theme.colors.primary};
            cursor: pointer;
            box-shadow: 0 0 4px rgba(0,0,0,0.5);
            border: 2px solid #ffffff;
            transition: transform 0.1s ease;
          }
          .dual-slider-input::-webkit-slider-thumb:hover {
            transform: scale(1.2);
          }
          .dual-slider-input::-moz-range-thumb {
            pointer-events: auto;
            width: 16px;
            height: 16px;
            border-radius: 50%;
            background: ${theme.colors.primary};
            cursor: pointer;
            box-shadow: 0 0 4px rgba(0,0,0,0.5);
            border: 2px solid #ffffff;
            transition: transform 0.1s ease;
          }
          .dual-slider-input::-moz-range-thumb:hover {
            transform: scale(1.2);
          }
        `}</style>
      </div>
    </div>
  );
}

export default function SignalFiltersPanel({
  filters,
  onApply,
  onReset,
  onClear,
  onRangeChange,
  onSignalStrengthChange,
  onStartTimeChange,
  onEndTimeChange,
  onModulationChange,
  onLocationChange,
  onToggleBand,
  onToggleSignalType,
}: {
  filters: SignalFilters;
  onApply: () => void;
  onReset: () => void;
  onClear: () => void;
  onRangeChange: (minFrequencyMhz: number, maxFrequencyMhz: number) => void;
  onSignalStrengthChange: (signalStrength: number) => void;
  onStartTimeChange: (startTime: string) => void;
  onEndTimeChange: (endTime: string) => void;
  onModulationChange: (modulation: string) => void;
  onLocationChange: (location: string) => void;
  onToggleBand: (band: string) => void;
  onToggleSignalType: (signalType: string) => void;
}) {
  const { theme } = useTheme();

  const selectedBands = useMemo(() => new Set(filters.bands), [filters.bands]);
  const selectedSignalTypes = useMemo(() => new Set(filters.signalTypes), [filters.signalTypes]);

  const isDark = theme.mode === "dark";

  const [fromValTemp, setFromValTemp] = useState(filters.minFrequencyMhz.toFixed(3));
  const [toValTemp, setToValTemp] = useState(filters.maxFrequencyMhz.toFixed(3));

  useEffect(() => {
    setFromValTemp(filters.minFrequencyMhz.toFixed(3));
  }, [filters.minFrequencyMhz]);

  useEffect(() => {
    setToValTemp(filters.maxFrequencyMhz.toFixed(3));
  }, [filters.maxFrequencyMhz]);

  const handleFromChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setFromValTemp(val);
    const parsed = parseFloat(val);
    if (!isNaN(parsed) && parsed >= 3 && parsed < filters.maxFrequencyMhz) {
      onRangeChange(parsed, filters.maxFrequencyMhz);
    }
  };

  const handleFromBlur = () => {
    let parsed = parseFloat(fromValTemp);
    if (isNaN(parsed) || parsed < 3) {
      parsed = 3;
    }
    if (parsed >= filters.maxFrequencyMhz) {
      parsed = filters.maxFrequencyMhz - 0.001;
    }
    setFromValTemp(parsed.toFixed(3));
    onRangeChange(parsed, filters.maxFrequencyMhz);
  };

  const handleToChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setToValTemp(val);
    const parsed = parseFloat(val);
    if (!isNaN(parsed) && parsed <= 3000 && parsed > filters.minFrequencyMhz) {
      onRangeChange(filters.minFrequencyMhz, parsed);
    }
  };

  const handleToBlur = () => {
    let parsed = parseFloat(toValTemp);
    if (isNaN(parsed) || parsed > 3000) {
      parsed = 3000;
    }
    if (parsed <= filters.minFrequencyMhz) {
      parsed = filters.minFrequencyMhz + 0.001;
    }
    setToValTemp(parsed.toFixed(3));
    onRangeChange(filters.minFrequencyMhz, parsed);
  };

  return (
    <aside
      className="filters-scroll-area"
      style={{
        width: "100%",
        minWidth: "auto",
        maxWidth: "none",
        height: "auto",
        minHeight: "100%",
        flex: 1,
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        gap: theme.spacing.md,
        padding: "16px",
        borderRadius: 10,
        background: isDark
          ? "rgba(255, 255, 255, 0.05)"
          : "rgba(255, 255, 255, 0.65)",
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        border: "1px solid rgba(17, 193, 202, 0.6)",
        boxShadow: isDark
          ? "0 4px 20px rgba(0,0,0,0.4), 0 0 0 1px rgba(17,193,202,0.2)"
          : "0 4px 20px rgba(0,0,0,0.08), 0 0 0 1px rgba(17,193,202,0.15)",
        transition: "box-shadow 0.25s ease, border-color 0.25s ease, background 0.25s ease",
        overflow: "visible",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
        <div style={{
          fontSize: "15px",
          fontWeight: 600,
          color: theme.colors.primary,
          fontFamily: theme.typography.fontFamily,
          letterSpacing: "0.8px",
          textTransform: "uppercase"
        }}>Signal Filters</div>
      </div >

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          flex: 1,
          gap: theme.spacing.md,
          minHeight: "min-content",
          flexShrink: 0,
        }}
      >
        <FilterSection title="Frequency Range">
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", alignItems: "center" }}>
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={{ fontSize: "11px", fontWeight: 600, color: theme.colors.textSecondary, letterSpacing: "0.5px" }}>FROM</span>
              <div style={{
                display: "flex",
                alignItems: "center",
                background: theme.colors.surfaceAlt,
                border: `1px solid ${theme.colors.border}`,
                borderRadius: theme.radius.sm,
                padding: "6px 8px",
              }}>
                <input
                  type="text"
                  value={fromValTemp}
                  onChange={handleFromChange}
                  onBlur={handleFromBlur}
                  onKeyDown={(e) => { if (e.key === "Enter") handleFromBlur(); }}
                  style={{
                    width: "100%",
                    border: "none",
                    background: "transparent",
                    color: theme.colors.textPrimary,
                    fontFamily: "monospace",
                    fontSize: "13px",
                    outline: "none",
                    textAlign: "right",
                    paddingRight: 4,
                  }}
                />
                <span style={{ fontSize: "11px", color: theme.colors.textSecondary, fontWeight: 500 }}>MHz</span>
              </div>
            </div>
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={{ fontSize: "11px", fontWeight: 600, color: theme.colors.textSecondary, letterSpacing: "0.5px" }}>TO</span>
              <div style={{
                display: "flex",
                alignItems: "center",
                background: theme.colors.surfaceAlt,
                border: `1px solid ${theme.colors.border}`,
                borderRadius: theme.radius.sm,
                padding: "6px 8px",
              }}>
                <input
                  type="text"
                  value={toValTemp}
                  onChange={handleToChange}
                  onBlur={handleToBlur}
                  onKeyDown={(e) => { if (e.key === "Enter") handleToBlur(); }}
                  style={{
                    width: "100%",
                    border: "none",
                    background: "transparent",
                    color: theme.colors.textPrimary,
                    fontFamily: "monospace",
                    fontSize: "13px",
                    outline: "none",
                    textAlign: "right",
                    paddingRight: 4,
                  }}
                />
                <span style={{ fontSize: "11px", color: theme.colors.textSecondary, fontWeight: 500 }}>MHz</span>
              </div>
            </div>
          </div>

          <DualRangeSlider
            min={filters.minFrequencyMhz}
            max={filters.maxFrequencyMhz}
            onChange={onRangeChange}
            theme={theme}
          />

          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", color: theme.colors.textSecondary, fontWeight: 500, marginTop: 6 }}>
            <span>3 MHz</span>
            <span>3000 MHz</span>
          </div>
        </FilterSection>

        <FilterSection title="Band Select">
          <div style={{ display: "grid", gap: "10px" }}>
            {BAND_OPTIONS.map((option) => (
              <label
                key={option.value}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  cursor: "pointer",
                  color: selectedBands.has(option.value) ? theme.colors.textPrimary : theme.colors.textSecondary,
                  fontSize: "13px",
                  fontWeight: selectedBands.has(option.value) ? 600 : 500,
                  fontFamily: theme.typography.fontFamily,
                  padding: "3px 0",
                  transition: "color 0.2s",
                }}
              >
                <input
                  type="checkbox"
                  checked={selectedBands.has(option.value)}
                  onChange={() => onToggleBand(option.value)}
                  style={{
                    accentColor: theme.colors.primary,
                    width: "16px",
                    height: "16px",
                    cursor: "pointer",
                  }}
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
        </FilterSection>

        <FilterSection title="Protocol Type">
          <div style={{ display: "grid", gap: "8px" }}>
            {PROTOCOL_OPTIONS.map((option) => (
              <label
                key={option.value}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  cursor: "pointer",
                  color: selectedSignalTypes.has(option.value) ? theme.colors.textPrimary : theme.colors.textSecondary,
                  fontSize: "13px",
                  fontWeight: selectedSignalTypes.has(option.value) ? 600 : 500,
                  fontFamily: theme.typography.fontFamily,
                  padding: "3px 0",
                  transition: "color 0.2s",
                }}
              >
                <input
                  type="checkbox"
                  checked={selectedSignalTypes.has(option.value)}
                  onChange={() => onToggleSignalType(option.value)}
                  style={{
                    accentColor: theme.colors.primary,
                    width: "16px",
                    height: "16px",
                    cursor: "pointer",
                  }}
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
        </FilterSection>

        <FilterSection title="Date / Time">
          <button type="button" onClick={() => onEndTimeChange("")}>Live (no end time)</button>
          <div style={{ display: "grid", gap: "12px" }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
              <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                <span style={{ fontSize: "11px", fontWeight: 600, color: theme.colors.textSecondary, letterSpacing: "0.5px" }}>FROM</span>
                <input
                  type="datetime-local"
                  value={filters.startTime}
                  onChange={(event) => onStartTimeChange(event.target.value)}
                  style={{
                    width: "100%",
                    minWidth: 0,
                    padding: "6px 8px",
                    borderRadius: theme.radius.sm,
                    border: `1px solid ${theme.colors.border}`,
                    background: theme.colors.surfaceAlt,
                    color: theme.colors.textPrimary,
                    fontSize: "11px",
                    fontFamily: theme.typography.fontFamily,
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
              </div>
              <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                <span style={{ fontSize: "11px", fontWeight: 600, color: theme.colors.textSecondary, letterSpacing: "0.5px" }}>TO</span>
                <input
                  type="datetime-local"
                  value={filters.endTime}
                  onChange={(event) => onEndTimeChange(event.target.value)}
                  style={{
                    width: "100%",
                    minWidth: 0,
                    padding: "6px 8px",
                    borderRadius: theme.radius.sm,
                    border: `1px solid ${theme.colors.border}`,
                    background: theme.colors.surfaceAlt,
                    color: theme.colors.textPrimary,
                    fontSize: "11px",
                    fontFamily: theme.typography.fontFamily,
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "8px", width: "100%" }}>
              {QUICK_TIME_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    const range = quickTimeWindow(option.value);
                    onStartTimeChange(range.startTime);
                    onEndTimeChange(range.endTime);
                  }}
                  style={{
                    width: "100%",
                    borderRadius: theme.radius.sm,
                    border: `1px solid ${theme.colors.border}`,
                    background: theme.colors.surfaceAlt,
                    color: theme.colors.textPrimary,
                    padding: "7px 0",
                    fontSize: "10.5px",
                    fontWeight: 600,
                    cursor: "pointer",
                    textAlign: "center",
                    transition: "all 0.2s ease",
                    boxSizing: "border-box",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = theme.colors.primary;
                    e.currentTarget.style.color = theme.colors.primary;
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = theme.colors.border;
                    e.currentTarget.style.color = theme.colors.textPrimary;
                  }}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </FilterSection>

        <FilterSection title="Signal Strength">
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
              <span style={{ fontSize: "12px", color: theme.colors.textSecondary, fontWeight: 500 }}>Gain Threshold</span>
              <span style={{ fontSize: "13px", color: theme.colors.primary, fontWeight: 700, fontFamily: "monospace" }}>
                {filters.signalStrength} dBm
              </span>
            </div>
            <div style={{ position: "relative", width: "100%", padding: "6px 0" }}>
              <input
                type="range"
                min={-120}
                max={-20}
                step={1}
                value={filters.signalStrength}
                onChange={(e) => onSignalStrengthChange(Number(e.target.value))}
                style={{
                  width: "100%",
                  accentColor: theme.colors.primary,
                  cursor: "pointer",
                  height: 6,
                  borderRadius: 3,
                  background: theme.colors.border,
                  outline: "none",
                }}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", color: theme.colors.textSecondary, fontWeight: 500, marginTop: 2 }}>
              <span>-120 dBm</span>
              <span>-20 dBm</span>
            </div>
          </div>
        </FilterSection>

        <FilterSection title="Modulation Type">
          <select
            value={filters.modulation}
            onChange={(event) => onModulationChange(event.target.value)}
            style={{
              width: "100%",
              height: "38px",
              padding: "0 10px",
              borderRadius: theme.radius.sm,
              border: `1px solid ${theme.colors.border}`,
              background: theme.colors.surfaceAlt,
              color: theme.colors.textPrimary,
              fontSize: "13px",
              fontFamily: theme.typography.fontFamily,
              outline: "none",
              cursor: "pointer",
              transition: "border-color 0.2s",
            }}
            onFocus={(e) => e.target.style.borderColor = theme.colors.primary}
            onBlur={(e) => e.target.style.borderColor = theme.colors.border}
          >
            {MODULATION_OPTIONS.map((modulation) => (
              <option key={modulation} value={modulation}>
                {modulation}
              </option>
            ))}
          </select>
        </FilterSection>

        <FilterSection title="Location Receiver">
          <select
            value={filters.location}
            onChange={(event) => onLocationChange(event.target.value)}
            style={{
              width: "100%",
              height: "38px",
              padding: "0 10px",
              borderRadius: theme.radius.sm,
              border: `1px solid ${theme.colors.border}`,
              background: theme.colors.surfaceAlt,
              color: theme.colors.textPrimary,
              fontSize: "13px",
              fontFamily: theme.typography.fontFamily,
              outline: "none",
              cursor: "pointer",
              transition: "border-color 0.2s",
            }}
            onFocus={(e) => e.target.style.borderColor = theme.colors.primary}
            onBlur={(e) => e.target.style.borderColor = theme.colors.border}
          >
            {LOCATION_OPTIONS.map((location) => (
              <option key={location} value={location}>
                {location}
              </option>
            ))}
          </select>
        </FilterSection>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingTop: 14, borderTop: `1px solid ${theme.colors.border}`, marginTop: 6, flexShrink: 0 }}>
        <button
          type="button"
          onClick={onApply}
          style={{
            width: "100%",
            height: "40px",
            borderRadius: theme.radius.md,
            border: "none",
            background: theme.colors.primary,
            color: "#ffffff",
            fontWeight: 700,
            cursor: "pointer",
            transition: "all 0.2s ease",
            fontSize: "14px",
            letterSpacing: "0.5px",
          }}
          onMouseEnter={(e) => e.currentTarget.style.filter = "brightness(1.15)"}
          onMouseLeave={(e) => e.currentTarget.style.filter = "none"}
        >
          Apply Filters
        </button>
        <div style={{ display: "flex", gap: 10 }}>
          <button
            type="button"
            onClick={onReset}
            style={{
              flex: 1,
              height: "38px",
              borderRadius: theme.radius.md,
              border: `1px solid ${theme.colors.border}`,
              background: theme.colors.surfaceAlt,
              color: theme.colors.textPrimary,
              fontWeight: 700,
              cursor: "pointer",
              transition: "all 0.2s ease",
              fontSize: "13px",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = theme.colors.primary;
              e.currentTarget.style.color = theme.colors.primary;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = theme.colors.border;
              e.currentTarget.style.color = theme.colors.textPrimary;
            }}
          >
            Reset
          </button>
          <button
            type="button"
            onClick={onClear}
            style={{
              flex: 1,
              height: "38px",
              borderRadius: theme.radius.md,
              border: `1px solid ${theme.colors.border}`,
              background: theme.colors.surfaceAlt,
              color: theme.colors.textPrimary,
              fontWeight: 700,
              cursor: "pointer",
              transition: "all 0.2s ease",
              fontSize: "13px",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = theme.colors.primary;
              e.currentTarget.style.color = theme.colors.primary;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = theme.colors.border;
              e.currentTarget.style.color = theme.colors.textPrimary;
            }}
          >
            Clear All
          </button>
        </div>
      </div>
    </aside >
  );
}
