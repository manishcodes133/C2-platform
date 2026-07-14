import { useMemo } from "react";
import { useTheme } from "../../../context/ThemeContext";
import type { SignalFilters } from "../types/signalAnalyzer.types";
import FilterSection from "./FilterSection";
import { BAND_OPTIONS, MODULATION_OPTIONS, QUICK_TIME_OPTIONS, SIGNAL_TYPE_OPTIONS, LOCATION_OPTIONS } from "../constants/filterOptions";

function SliderInput({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  const { theme } = useTheme();

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", color: theme.colors.textSecondary }}>
        <span>{label}</span>
        <span>{value}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        style={{
          width: "100%",
          accentColor: theme.colors.primary,
          cursor: "pointer",
        }}
      />
    </div>
  );
}

export default function SignalFiltersPanel({
  filters,
  onApply,
  onReset,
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

  return (
    <aside
      style={{
        width: "100%",
        minWidth: "auto",
        maxWidth: "none",
        position: "sticky",
        top: 24,
        alignSelf: "flex-start",
        display: "flex",
        flexDirection: "column",
        gap: theme.spacing.lg,
        padding: theme.spacing.lg,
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
        transition: "all 0.25s ease",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <div style={{
            fontSize: "15px",
            fontWeight: 600,
            color: theme.colors.primary,
            fontFamily: theme.typography.fontFamily,
            letterSpacing: "0.8px",
            textTransform: "uppercase"
          }}>Signal Filters</div>
        </div>
        <button
          type="button"
          onClick={onReset}
          style={{
            border: "none",
            background: "transparent",
            color: theme.colors.primary,
            fontWeight: 700,
            cursor: "pointer",
            padding: 0,
            fontSize: "0.85rem",
          }}
        >
          Clear All
        </button>
      </div>

      <div style={{ display: "grid", gap: theme.spacing.lg }}>
        <FilterSection title="Frequency Range">
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
            {/* <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
              <label style={{ fontSize: "0.75rem", color: theme.colors.textSecondary }}>Min</label>
              <input
                type="number"
                value={filters.minFrequencyMhz}
                min={0.1}
                max={filters.maxFrequencyMhz}
                step={0.1}
                onChange={(event) => onRangeChange(Number(event.target.value), filters.maxFrequencyMhz)}
                style={{
                  width: "100%",
                  padding: theme.spacing.sm,
                  borderRadius: theme.radius.sm,
                  border: `1px solid ${theme.colors.border}`,
                  background: theme.colors.surface,
                  color: theme.colors.textPrimary,
                }}
              />
            </div> */}
            {/* <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
              <label style={{ fontSize: "0.75rem", color: theme.colors.textSecondary }}>Max</label>
              <input
                type="number"
                value={filters.maxFrequencyMhz}
                min={filters.minFrequencyMhz}
                max={3000}
                step={0.1}
                onChange={(event) => onRangeChange(filters.minFrequencyMhz, Number(event.target.value))}
                style={{
                  width: "100%",
                  padding: theme.spacing.sm,
                  borderRadius: theme.radius.sm,
                  border: `1px solid ${theme.colors.border}`,
                  background: theme.colors.surface,
                  color: theme.colors.textPrimary,
                }}
              />
            </div> */}
          </div>
          <div style={{ display: "grid", gap: 12 }}>
            {/* <SliderInput
              label={`Min ${filters.minFrequencyMhz.toFixed(1)} MHz`}
              min={0.1}
              max={3000}
              step={0.1}
              value={filters.minFrequencyMhz}
              onChange={(value) => onRangeChange(value, filters.maxFrequencyMhz)}
            /> */}

            <SliderInput
              label={` ${filters.maxFrequencyMhz.toFixed(1)} MHz`}
              min={0.1}
              max={3.0}
              step={0.1}
              value={filters.maxFrequencyMhz}
              onChange={(value) => onRangeChange(filters.minFrequencyMhz, value)}
            />
          </div>
        </FilterSection>

        <FilterSection title="Band Select">
          <div style={{ display: "grid", gap: theme.spacing.sm }}>
            {BAND_OPTIONS.map((option) => (
              <label
                key={option.value}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  cursor: "pointer",
                  color: selectedBands.has(option.value) ? theme.colors.textPrimary : theme.colors.textSecondary,
                }}
              >
                <input
                  type="checkbox"
                  checked={selectedBands.has(option.value)}
                  onChange={() => onToggleBand(option.value)}
                  style={{ accentColor: theme.colors.primary }}
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
        </FilterSection>

        <FilterSection title="Signal Type">
          <div style={{ display: "grid", gap: theme.spacing.xs }}>
            {SIGNAL_TYPE_OPTIONS.map((option) => (
              <label
                key={option.value}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  cursor: "pointer",
                  color: selectedSignalTypes.has(option.value) ? theme.colors.textPrimary : theme.colors.textSecondary,
                }}
              >
                <input
                  type="checkbox"
                  checked={selectedSignalTypes.has(option.value)}
                  onChange={() => onToggleSignalType(option.value)}
                  style={{ accentColor: theme.colors.primary }}
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
        </FilterSection>

        <FilterSection title="Date / Time">
          <div style={{ display: "grid", gap: theme.spacing.sm }}>
            <div style={{ display: "flex", gap: theme.spacing.sm, flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <label style={{ display: "block", fontSize: "0.78rem", color: theme.colors.textSecondary, marginBottom: 6 }}>From</label>
                <input
                  type="datetime-local"
                  value={filters.startTime}
                  onChange={(event) => onStartTimeChange(event.target.value)}
                  style={{
                    width: "100%",
                    padding: theme.spacing.sm,
                    borderRadius: theme.radius.sm,
                    border: `1px solid ${theme.colors.border}`,
                    background: theme.colors.surfaceAlt,
                    color: theme.colors.textPrimary,
                    outline: "none",
                  }}
                />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <label style={{ display: "block", fontSize: "0.78rem", color: theme.colors.textSecondary, marginBottom: 6 }}>To</label>
                <input
                  type="datetime-local"
                  value={filters.endTime}
                  onChange={(event) => onEndTimeChange(event.target.value)}
                  style={{
                    width: "100%",
                    padding: theme.spacing.sm,
                    borderRadius: theme.radius.sm,
                    border: `1px solid ${theme.colors.border}`,
                    background: theme.colors.surfaceAlt,
                    color: theme.colors.textPrimary,
                    outline: "none",
                  }}
                />
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}>
              {QUICK_TIME_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    const start = new Date(now.getTime() - option.value * 60 * 60 * 1000);
                    onStartTimeChange(start.toISOString().slice(0, 16));
                    onEndTimeChange(now.toISOString().slice(0, 16));
                  }}
                  style={{
                    borderRadius: theme.radius.sm,
                    border: `1px solid ${theme.colors.border}`,
                    background: theme.colors.surfaceAlt,
                    color: theme.colors.textPrimary,
                    padding: `${theme.spacing.sm} 0`,
                    fontSize: "0.78rem",
                    cursor: "pointer",
                  }}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </FilterSection>

        <FilterSection title="Signal Strength">
          <SliderInput
            label={`${filters.signalStrength} dBm`}
            min={-120}
            max={0}
            step={1}
            value={filters.signalStrength}
            onChange={onSignalStrengthChange}
          />
        </FilterSection>

        <FilterSection title="Modulation Type">
          <select
            value={filters.modulation}
            onChange={(event) => onModulationChange(event.target.value)}
            style={{
              width: "100%",
              padding: theme.spacing.sm,
              borderRadius: theme.radius.sm,
              border: `1px solid ${theme.colors.border}`,
              background: theme.colors.surfaceAlt,
              color: theme.colors.textPrimary,
              outline: "none",
            }}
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
              padding: theme.spacing.sm,
              borderRadius: theme.radius.sm,
              border: `1px solid ${theme.colors.border}`,
              background: theme.colors.surfaceAlt,
              color: theme.colors.textPrimary,
              outline: "none",
            }}
          >
            {LOCATION_OPTIONS.map((location) => (
              <option key={location} value={location}>
                {location}
              </option>
            ))}
          </select>
        </FilterSection>
      </div>

      <div style={{ display: "flex", gap: theme.spacing.sm, marginTop: theme.spacing.lg }}>
        <button
          type="button"
          onClick={onApply}
          style={{
            flex: 1,
            borderRadius: theme.radius.md,
            border: "none",
            background: theme.colors.primary,
            color: "#ffffff",
            padding: `${theme.spacing.sm} ${theme.spacing.md}`,
            fontWeight: 700,
            cursor: "pointer",
            transition: "all 0.2s ease",
          }}
        >
          Apply Filters
        </button>
        <button
          type="button"
          onClick={onReset}
          style={{
            flex: 1,
            borderRadius: theme.radius.md,
            border: `1px solid ${theme.colors.border}`,
            background: theme.colors.surfaceAlt,
            color: theme.colors.textPrimary,
            padding: `${theme.spacing.sm} ${theme.spacing.md}`,
            fontWeight: 700,
            cursor: "pointer",
            transition: "all 0.2s ease",
          }}
        >
          Reset
        </button>
      </div>
    </aside>
  );
}
