import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  fetchRadarHistory,
  fetchRadarHistorySummary,
  getRadarHistoryExportUrl,
  type RadarDetectionEvent,
  type RadarHistorySummary,
  type RadarHistoryFilterParams,
} from "../../../../api/radarHistory";
import { RadarHistorySummaryCards } from "./RadarHistorySummaryCards";
import { RadarHistoryFilters, type TimeRangePreset } from "./RadarHistoryFilters";
import { RadarHistoryTable } from "./RadarHistoryTable";
import { TargetDetailHistoryModal } from "./TargetDetailHistoryModal";
import {
  History,
  Download,
  RotateCw,
  X,
  Maximize2,
  Minimize2,
  Radio,
  Clock,
  Layers,
  Activity,
  AlertTriangle,
} from "lucide-react";

interface RadarDetectionHistoryPanelProps {
  onClose: () => void;
  isDark: boolean;
  radars?: Array<{ id: string; name: string }>;
  viewMode: "split" | "full";
  onToggleViewMode: () => void;
}

export const RadarDetectionHistoryPanel: React.FC<RadarDetectionHistoryPanelProps> = ({
  onClose,
  isDark,
  radars = [],
  viewMode,
  onToggleViewMode,
}) => {
  // ── Filters & State ──
  const [timePreset, setTimePreset] = useState<TimeRangePreset>("1h");
  const [filters, setFilters] = useState<RadarHistoryFilterParams>(() => {
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    return {
      start_time: oneHourAgo.toISOString(),
      end_time: now.toISOString(),
      sort_by: "timestamp",
      sort_dir: "desc",
      page: 1,
      page_size: 25,
    };
  });

  const [events, setEvents] = useState<RadarDetectionEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [summary, setSummary] = useState<RadarHistorySummary | null>(null);

  const [loading, setLoading] = useState(true);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date>(new Date());
  const [liveEventsCount, setLiveEventsCount] = useState(0);

  // ── Load History Records ──
  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchRadarHistory(filters);
      setEvents(res.items);
      setTotal(res.total);
      setTotalPages(res.total_pages);
      setLastRefreshedAt(new Date());
    } catch (err: any) {
      console.error("[RADAR_HISTORY] Load failed:", err);
      setError(err?.message || "Failed to load detection events from database");
    } finally {
      setLoading(false);
    }
  }, [filters]);

  // ── Load Summary Aggregates ──
  const loadSummary = useCallback(async () => {
    setSummaryLoading(true);
    try {
      const res = await fetchRadarHistorySummary({
        start_time: filters.start_time,
        end_time: filters.end_time,
        radar_id: filters.radar_id,
      });
      setSummary(res);
    } catch (err) {
      console.error("[RADAR_HISTORY] Summary failed:", err);
    } finally {
      setSummaryLoading(false);
    }
  }, [filters.start_time, filters.end_time, filters.radar_id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  // ── Periodic soft refresh (keeps newest events fresh every 5 seconds) ──
  useEffect(() => {
    const timer = setInterval(() => {
      // Only soft-refresh if on first page
      if (filters.page === 1) {
        fetchRadarHistory(filters)
          .then((res) => {
            setEvents(res.items);
            setTotal(res.total);
            setTotalPages(res.total_pages);
            setLiveEventsCount((c) => c + 1);
          })
          .catch(() => {});
        fetchRadarHistorySummary({
          start_time: filters.start_time,
          end_time: filters.end_time,
          radar_id: filters.radar_id,
        })
          .then((s) => setSummary(s))
          .catch(() => {});
      }
    }, 5000);

    return () => clearInterval(timer);
  }, [filters]);

  // ── Time Preset Change Handler ──
  const handleTimePresetChange = (preset: TimeRangePreset, startIso?: string, endIso?: string) => {
    setTimePreset(preset);
    setFilters((prev) => ({
      ...prev,
      start_time: startIso,
      end_time: endIso,
      page: 1,
    }));
  };

  // ── Filter Update Handler ──
  const handleFilterChange = (newFilters: Partial<RadarHistoryFilterParams>) => {
    setFilters((prev) => ({
      ...prev,
      ...newFilters,
    }));
  };

  // ── Reset Filters ──
  const handleClearFilters = () => {
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    setTimePreset("1h");
    setFilters({
      start_time: oneHourAgo.toISOString(),
      end_time: now.toISOString(),
      sort_by: "timestamp",
      sort_dir: "desc",
      page: 1,
      page_size: 25,
    });
  };

  // ── Sorting ──
  const handleSortChange = (colKey: string) => {
    setFilters((prev) => {
      if (prev.sort_by === colKey) {
        return {
          ...prev,
          sort_dir: prev.sort_dir === "asc" ? "desc" : "asc",
          page: 1,
        };
      }
      return {
        ...prev,
        sort_by: colKey,
        sort_dir: "desc",
        page: 1,
      };
    });
  };

  // ── CSV Export ──
  const handleExportCsv = () => {
    const url = getRadarHistoryExportUrl(filters);
    window.open(url, "_blank");
  };

  const availableRadarsList = useMemo(() => {
    if (radars.length > 0) return radars;
    if (summary?.per_radar) {
      return summary.per_radar.map((r) => ({ id: r.radar_id, name: r.radar_name }));
    }
    return [];
  }, [radars, summary]);

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        width: "100%",
        minHeight: 0,
        minWidth: 0,
        background: isDark ? "var(--ad-bg, #0b0f19)" : "#f8fafc",
        border: `1px solid ${isDark ? "var(--ad-border, #1e293b)" : "#cbd5e1"}`,
        borderRadius: 8,
        overflow: "hidden",
        boxSizing: "border-box",
      }}
    >
      {/* ── Top Panel Header ── */}
      <div
        style={{
          height: 48,
          background: isDark ? "rgba(15, 23, 42, 0.95)" : "#f1f5f9",
          borderBottom: `1px solid ${isDark ? "var(--ad-border, #334155)" : "#cbd5e1"}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 16px",
          gap: 12,
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: 5,
              background: "rgba(0, 229, 255, 0.15)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--ad-accent, #00e5ff)",
            }}
          >
            <History size={16} />
          </div>
          <div>
            <div
              style={{
                fontSize: 12,
                fontWeight: 900,
                letterSpacing: "1px",
                color: "var(--ad-accent, #00e5ff)",
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span>RADAR DETECTION HISTORY</span>
              <span
                style={{
                  background: isDark ? "rgba(16, 185, 129, 0.15)" : "rgba(16, 185, 129, 0.2)",
                  color: "#10b981",
                  fontSize: 9,
                  fontWeight: 800,
                  padding: "2px 6px",
                  borderRadius: 4,
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <span
                  style={{
                    width: 5,
                    height: 5,
                    borderRadius: "50%",
                    background: "#10b981",
                    display: "inline-block",
                  }}
                />
                LIVE DB FEED
              </span>
            </div>
            <div style={{ fontSize: 9, color: "var(--ad-text-muted, #94a3b8)", fontFamily: "'Roboto Mono', monospace" }}>
              PERSISTENT TARGET EVENT LOG & MULTI-RADAR SENSOR ARCHIVE
            </div>
          </div>
        </div>

        {/* Header Right Actions */}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {/* Export CSV */}
          <button
            onClick={handleExportCsv}
            title="Export filtered records to CSV"
            style={{
              padding: "5px 10px",
              borderRadius: 4,
              fontSize: 10,
              fontWeight: 700,
              cursor: "pointer",
              border: `1px solid ${isDark ? "rgba(51, 65, 85, 0.8)" : "#cbd5e1"}`,
              background: isDark ? "rgba(30, 41, 59, 0.6)" : "#ffffff",
              color: "var(--ad-text, #e2e8f0)",
              display: "flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <Download size={12} />
            EXPORT CSV
          </button>

          {/* Refresh */}
          <button
            onClick={() => {
              loadData();
              loadSummary();
            }}
            title="Refresh records"
            style={{
              padding: "5px 10px",
              borderRadius: 4,
              fontSize: 10,
              fontWeight: 700,
              cursor: "pointer",
              border: `1px solid ${isDark ? "rgba(51, 65, 85, 0.8)" : "#cbd5e1"}`,
              background: isDark ? "rgba(30, 41, 59, 0.6)" : "#ffffff",
              color: "var(--ad-text, #e2e8f0)",
              display: "flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <RotateCw size={12} className={loading ? "animate-spin" : ""} />
            REFRESH
          </button>

          {/* View Mode Toggle (Split vs Full) */}
          <button
            onClick={onToggleViewMode}
            title={viewMode === "split" ? "Expand to Full Center Area" : "Switch to Split Grid View"}
            style={{
              padding: "5px 10px",
              borderRadius: 4,
              fontSize: 10,
              fontWeight: 700,
              cursor: "pointer",
              border: `1px solid ${isDark ? "rgba(0, 229, 255, 0.4)" : "#0284c7"}`,
              background: isDark ? "rgba(0, 229, 255, 0.1)" : "rgba(2, 132, 199, 0.1)",
              color: "var(--ad-accent, #00e5ff)",
              display: "flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            {viewMode === "split" ? <Maximize2 size={12} /> : <Minimize2 size={12} />}
            {viewMode === "split" ? "FULL VIEW" : "SPLIT VIEW"}
          </button>

          {/* Close Panel */}
          <button
            onClick={onClose}
            title="Close Detection History"
            style={{
              padding: 5,
              borderRadius: 4,
              border: "none",
              background: "transparent",
              cursor: "pointer",
              color: "var(--ad-text-muted, #94a3b8)",
            }}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* ── Main Content Area ── */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          padding: 14,
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        {/* Error Alert if any */}
        {error && (
          <div
            style={{
              padding: "8px 14px",
              borderRadius: 4,
              background: "rgba(239, 68, 68, 0.15)",
              border: "1px solid rgba(239, 68, 68, 0.4)",
              color: "#ef4444",
              fontSize: 11,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <AlertTriangle size={14} />
            <span>{error}</span>
          </div>
        )}

        {/* 1. Summary Cards & Per-Radar Breakdown */}
        <RadarHistorySummaryCards
          summary={summary}
          loading={summaryLoading}
          error={null}
          selectedRadarId={filters.radar_id}
          onSelectRadar={(rid) => handleFilterChange({ radar_id: rid === "ALL" ? undefined : rid, page: 1 })}
          isDark={isDark}
        />

        {/* 2. Filters & Search Bar */}
        <RadarHistoryFilters
          filters={filters}
          onFilterChange={handleFilterChange}
          onClearFilters={handleClearFilters}
          availableRadars={availableRadarsList}
          isDark={isDark}
          timePreset={timePreset}
          onTimePresetChange={handleTimePresetChange}
        />

        {/* 3. Main 13-Column Detection History Table */}
        <div style={{ flex: 1, minHeight: 320, display: "flex", flexDirection: "column" }}>
          <RadarHistoryTable
            events={events}
            total={total}
            page={filters.page || 1}
            pageSize={filters.page_size || 25}
            totalPages={totalPages}
            loading={loading}
            sortBy={filters.sort_by || "timestamp"}
            sortDir={filters.sort_dir || "desc"}
            onSortChange={handleSortChange}
            onPageChange={(p) => handleFilterChange({ page: p })}
            onPageSizeChange={(s) => handleFilterChange({ page_size: s, page: 1 })}
            onSelectTarget={(tid) => setSelectedTargetId(tid)}
            isDark={isDark}
          />
        </div>
      </div>

      {/* ── Chronological Target Detail Trajectory Modal ── */}
      <TargetDetailHistoryModal
        targetId={selectedTargetId}
        onClose={() => setSelectedTargetId(null)}
        isDark={isDark}
      />
    </div>
  );
};
