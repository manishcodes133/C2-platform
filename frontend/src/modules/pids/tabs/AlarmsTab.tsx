/**
 * Alarms tab — SOC-style alarm console with filters, sorting, bulk ack.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, RefreshCw, Search } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import { pidsAckAlarm, pidsAlarms } from "../api";
import type {
  PIDSAlarm,
  PIDSAlarmCategory,
  PIDSAlarmSeverity,
  PIDSAlarmStatus,
} from "../api";
import { usePIDSStore } from "../store/pidsStore";
import AlarmTable from "../components/AlarmTable";
import Panel from "../components/Panel";

const PAGE_SIZE = 50;

const STATUSES: (PIDSAlarmStatus | "ALL")[] = [
  "ACTIVE",
  "ACKNOWLEDGED",
  "CLEARED",
  "ALL",
];
const SEVERITIES: (PIDSAlarmSeverity | "ALL")[] = [
  "CRITICAL",
  "MAJOR",
  "WARNING",
  "ALL",
];
const CATEGORIES: (PIDSAlarmCategory | "ALL")[] = [
  "SENSOR",
  "TAMPER",
  "DIAGNOSTIC",
  "COMMUNICATION",
  "ALL",
];

interface Props {
  onOpenDevice: (deviceId: string) => void;
}

export default function AlarmsTab({ onOpenDevice }: Props) {
  const { theme } = useTheme();
  const filters = usePIDSStore((s) => s.alarmFilters);
  const setFilters = usePIDSStore((s) => s.setAlarmFilters);
  const live = usePIDSStore((s) => s.liveAlarms);
  const selectedAlarmId = usePIDSStore((s: any) => s.selectedAlarmId);
  const setSelectedAlarmId = usePIDSStore((s: any) => s.setSelectedAlarmId);
  const markAlarmAcknowledged = usePIDSStore((s: any) => s.markAlarmAcknowledged);

  const [rows, setRows] = useState<PIDSAlarm[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const load = useCallback(
    async (nextOffset: number) => {
      setLoading(true);
      try {
      const { data } = await pidsAlarms({
  limit: PAGE_SIZE,
  offset: nextOffset,
  status:
    filters.status && filters.status !== "ALL"
      ? (filters.status as PIDSAlarmStatus)
      : undefined,
  severity:
    filters.severity && filters.severity !== "ALL"
      ? (filters.severity as PIDSAlarmSeverity)
      : undefined,
  category:
    filters.category && filters.category !== "ALL"
      ? (filters.category as PIDSAlarmCategory)
      : undefined,
  search: filters.search?.trim() || undefined,
});
        setRows(data.items);
        setTotal(data.meta.total);
        setOffset(data.meta.offset);
        setSelectedIds(new Set());
      } finally {
        setLoading(false);
      }
    },
    [filters],
  );

  useEffect(() => {
    load(0);
  }, [load]);

  const merged = useMemo(() => {
    const activeFilters = filters;
    const filteredLive = live.filter((a) => {
      if (activeFilters.status !== "ALL" && a.status !== activeFilters.status) return false;
      if (activeFilters.severity !== "ALL" && a.severity !== activeFilters.severity) return false;
      if (activeFilters.category !== "ALL" && a.category !== activeFilters.category) return false;
    if (activeFilters.category !== "ALL" && a.category !== activeFilters.category) {
  return false;
}

const search = activeFilters.search?.trim() ?? "";

if (search) {
  const q = search.toLowerCase();
  const matchType = a.alarm_type.toLowerCase().includes(q);
  const matchDevice = a.device_name?.toLowerCase().includes(q);

  if (!matchType && !matchDevice) return false;
}

return true;
      return true;
    });

    const ids = new Set(rows.map((r) => r.id));
    const additions = filteredLive.filter((a) => !ids.has(a.id));
    
    return [...additions, ...rows];
  }, [rows, live, filters]);

  const handleAck = async (alarm: PIDSAlarm) => {
    try {
      await pidsAckAlarm(alarm.id);
      markAlarmAcknowledged(alarm.id);
    } finally {
      load(offset);
    }
  };

  const handleBulkAck = async () => {
    const acking = merged.filter(
      (a) => selectedIds.has(a.id) && a.status === "ACTIVE",
    );
    if (acking.length === 0) return;
    try {
      await Promise.all(
        acking.map((a) =>
          pidsAckAlarm(a.id)
            .then(() => markAlarmAcknowledged(a.id))
            .catch(() => null)
        )
      );
    } finally {
      load(offset);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    const activeIds = merged
      .filter((a) => a.status === "ACTIVE")
      .map((a) => a.id);
    setSelectedIds((prev) =>
      prev.size === activeIds.length ? new Set() : new Set(activeIds),
    );
  };

  return (
    <Panel
      title={`Alarms · ${total}`}
      action={
        <div style={{ display: "flex", gap: 6 }}>
          {selectedIds.size > 0 && (
            <button onClick={handleBulkAck} style={ackBtn(theme)}>
              <CheckCircle2 size={12} /> Acknowledge {selectedIds.size}
            </button>
          )}
          <button onClick={() => load(offset)} style={btn(theme)}>
            <RefreshCw size={12} /> Refresh
          </button>
        </div>
      }
      padding={0}
      bodyStyle={{ padding: 0, display: "flex", flexDirection: "column" }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
          alignItems: "center",
          padding: "10px 12px",
          borderBottom: `1px solid ${theme.colors.border}`,
        }}
      >
        <div style={{ position: "relative", flex: "0 0 260px" }}>
          <Search
            size={14}
            style={{
              position: "absolute",
              left: 10,
              top: "50%",
              transform: "translateY(-50%)",
              opacity: 0.5,
            }}
          />
          <input
            value={filters.search}
            onChange={(e) => setFilters({ search: e.target.value })}
            placeholder="Search alarm type"
            style={{
              width: "100%",
              padding: "6px 10px 6px 30px",
              background: theme.colors.background,
              border: `1px solid ${theme.colors.border}`,
              borderRadius: 6,
              color: "inherit",
              fontSize: 12,
            }}
          />
        </div>

      <ChipGroup
  label="Status"
  options={STATUSES}
  value={filters.status ?? "ALL"}
  onChange={(v) => setFilters({ status: v as PIDSAlarmStatus | "ALL" })}
/>
      <ChipGroup
  label="Severity"
  options={SEVERITIES}
  value={filters.severity ?? "ALL"}
  onChange={(v) => setFilters({ severity: v as PIDSAlarmSeverity | "ALL" })}
/>
       <ChipGroup
  label="Category"
  options={CATEGORIES}
  value={filters.category ?? "ALL"}
  onChange={(v) => setFilters({ category: v as PIDSAlarmCategory | "ALL" })}
/>
      </div>

      <div style={{ flex: 1, overflow: "auto", padding: 12 }}>
        {loading && <div style={{ opacity: 0.6, fontSize: 12, marginBottom: 6 }}>Loading …</div>}
        <AlarmTable
          alarms={merged}
          selectedId={selectedAlarmId}
          selectedIds={selectedIds}
          onToggleSelect={toggleSelect}
          onToggleSelectAll={toggleSelectAll}
          onSelect={(a) => {
            setSelectedAlarmId(a.id);
            onOpenDevice(a.device_id);
          }}
          onAcknowledge={handleAck}
        />
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "8px 12px",
          borderTop: `1px solid ${theme.colors.border}`,
          fontSize: 11,
          color: theme.colors.textSecondary ?? "#8fa0b8",
        }}
      >
        <div>Showing {merged.length} of {total}</div>
        <div style={{ display: "flex", gap: 6 }}>
          <button
            disabled={offset === 0}
            onClick={() => load(Math.max(0, offset - PAGE_SIZE))}
            style={btn(theme, offset === 0)}
          >
            Previous
          </button>
          <button
            disabled={offset + PAGE_SIZE >= total}
            onClick={() => load(offset + PAGE_SIZE)}
            style={btn(theme, offset + PAGE_SIZE >= total)}
          >
            Next
          </button>
        </div>
      </div>
    </Panel>
  );
}

function ChipGroup({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly string[];
  value: string;
  onChange: (v: string) => void;
}) {
  const { theme } = useTheme();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
      <div
        style={{
          fontSize: 10,
          letterSpacing: 1,
          color: theme.colors.textSecondary ?? "#8fa0b8",
          textTransform: "uppercase",
          marginRight: 4,
        }}
      >
        {label}
      </div>
      {options.map((opt) => {
        const active = value === opt;
        return (
          <button
            key={opt}
            onClick={() => onChange(opt)}
            style={{
              padding: "3px 10px",
              fontSize: 11,
              letterSpacing: 0.5,
              borderRadius: 999,
              cursor: "pointer",
              background: active ? "rgba(17,193,202,0.12)" : "transparent",
              border: `1px solid ${
                active ? "rgba(17,193,202,0.45)" : theme.colors.border
              }`,
              color: active ? "#11c1ca" : "inherit",
              textTransform: "capitalize",
            }}
          >
            {opt.toLowerCase()}
          </button>
        );
      })}
    </div>
  );
}

function btn(theme: any, disabled = false): React.CSSProperties {
  return {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "6px 12px",
    fontSize: 11,
    letterSpacing: 0.5,
    background: theme.colors.surface,
    border: `1px solid ${theme.colors.border}`,
    borderRadius: 6,
    color: "inherit",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.4 : 1,
  };
}

function ackBtn(theme: any): React.CSSProperties {
  return {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "6px 12px",
    fontSize: 11,
    letterSpacing: 0.5,
    background: "rgba(17,193,202,0.14)",
    border: "1px solid rgba(17,193,202,0.4)",
    color: "#11c1ca",
    borderRadius: 6,
    cursor: "pointer",
  };
}
