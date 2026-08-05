import { useState, memo } from "react";
import { VehicleWithTrail } from "../../hooks/useVehicleLiveData";
import { useTheme } from "../../context/ThemeContext";
import VehicleCard from "./VehicleCard";
import { FilterType, FILTER_OPTIONS, getTypeLabel } from "./utils";
import { Search } from "lucide-react";

type Props = {
  vehicles: VehicleWithTrail[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  search: string;
  onSearchChange: (v: string) => void;
  filter: FilterType;
  onFilterChange: (v: FilterType) => void;
};

const GROUP_ORDER = [
  "VEHICLE_ARMORED",
  "VEHICLE_PATROL",
  "VEHICLE_TRUCK",
  "VEHICLE_MEDICAL",
  "VEHICLE_CONVOY",
];

export default memo(function VehicleListPanel({
  vehicles, selectedId, onSelect,
  search, onSearchChange, filter, onFilterChange,
}: Props) {
  const { theme } = useTheme();

  const filtered = vehicles.filter((v) => {
    const matchSearch = v.name.toLowerCase().includes(search.toLowerCase());
    const matchFilter = filter === "ALL" || v.type === filter;
    return matchSearch && matchFilter;
  });

  // Group by type
  const groups: Record<string, VehicleWithTrail[]> = {};
  filtered.forEach((v) => {
    const key = v.type;
    if (!groups[key]) groups[key] = [];
    groups[key].push(v);
  });

  const orderedKeys = [
    ...GROUP_ORDER.filter((k) => groups[k]),
    ...Object.keys(groups).filter((k) => !GROUP_ORDER.includes(k)),
  ];

  return (
    <div style={{
      width: 260,
      flexShrink: 0,
      background: theme.colors.surface,
      borderRight: `1px solid ${theme.colors.border}`,
      display: "flex",
      flexDirection: "column",
      height: "100%",
    }}>
      {/* Search */}
      <div style={{ padding: "10px 12px", borderBottom: `1px solid ${theme.colors.border}` }}>
        <div style={{
          display: "flex", alignItems: "center", gap: 8,
          background: theme.colors.surfaceAlt,
          border: `1px solid ${theme.colors.border}`,
          borderRadius: theme.radius.md,
          padding: "6px 10px",
          marginBottom: 8,
        }}>
          <Search size={14} color={theme.colors.textMuted} />
          <input
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search vehicles..."
            style={{
              background: "transparent", border: "none", outline: "none",
              color: theme.colors.textPrimary, fontSize: 13, flex: 1,
            }}
          />
        </div>

        {/* Filter dropdown */}
        <select
          value={filter}
          onChange={(e) => onFilterChange(e.target.value as FilterType)}
          style={{
            width: "100%",
            background: theme.colors.surfaceAlt,
            border: `1px solid ${theme.colors.border}`,
            borderRadius: theme.radius.md,
            color: theme.colors.textPrimary,
            fontSize: 12,
            padding: "5px 8px",
            outline: "none",
            cursor: "pointer",
          }}
        >
          {FILTER_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </div>

      {/* Vehicle list */}
      <div style={{ flex: 1, overflowY: "auto", padding: "8px 10px" }}>
        {filtered.length === 0 ? (
          <div style={{ textAlign: "center", color: theme.colors.textMuted, fontSize: 12, marginTop: 32 }}>
            No vehicles found
          </div>
        ) : (
          orderedKeys.map((groupKey) => (
            <div key={groupKey} style={{ marginBottom: 12 }}>
              <div style={{
                fontSize: 10, fontWeight: 700, letterSpacing: 1,
                color: theme.colors.textMuted,
                textTransform: "uppercase",
                marginBottom: 6,
                paddingLeft: 4,
              }}>
                {getTypeLabel(groupKey)} Units
              </div>
              {groups[groupKey].map((v) => (
                <VehicleCard
                  key={v.asset_id}
                  vehicle={v}
                  selected={v.asset_id === selectedId}
                  onClick={() => onSelect(v.asset_id)}
                />
              ))}
            </div>
          ))
        )}
      </div>
    </div>
  );
});
