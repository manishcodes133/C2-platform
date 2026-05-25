import { useContext, useState } from "react";

import {
  CalendarDays,
  ChevronDown,
  Filter,
  RefreshCcw,
  X,
} from "lucide-react";

import { ThemeContext } from "../../../context/ThemeContext";

import {
  DashboardFilters,
  Severity,
  AlertStatus,
} from "../types/reporting.types";

type Props = {
  filters: DashboardFilters;

  onApplyFilters: (
    filters: DashboardFilters
  ) => void;

  onRefresh: () => void;
};

export default function FilterBar({
  filters,
  onApplyFilters,
  onRefresh,
}: Props) {
  const { theme, mode } =
    useContext(ThemeContext);

  const isDark = mode === "dark";

  const [isOpen, setIsOpen] =
    useState(false);

  const [localFilters, setLocalFilters] =
    useState<DashboardFilters>(filters);

  const updateFilter = (
    key: keyof DashboardFilters,
    value: string
  ) => {
    setLocalFilters((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleClearFilters = () => {
    const cleared = {};

    setLocalFilters(cleared);

    onApplyFilters(cleared);
  };

  return (
    <div style={{ marginBottom: 22 }}>
      {/* TOP BAR */}

      <div
        style={{
          display: "flex",
          justifyContent:
            "space-between",

          alignItems: "center",

          gap: 12,
        }}
      >
        <div>
          <div
            style={{
              color:
                theme.colors
                  .textPrimary,

              fontSize: 18,

              fontWeight: 800,
            }}
          >
            Reporting Filters
          </div>

          <div
            style={{
              color:
                theme.colors
                  .textSecondary,

              fontSize: 12,

              marginTop: 4,
            }}
          >
            Filter dashboard
            operational data
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: 10,
          }}
        >
          <button
            onClick={onRefresh}
            style={secondaryButton(
              theme,
              isDark
            )}
          >
            <RefreshCcw size={16} />
            Refresh
          </button>

          <button
            onClick={() =>
              setIsOpen(!isOpen)
            }
            style={primaryButton(
              theme
            )}
          >
            {isOpen ? (
              <X size={16} />
            ) : (
              <Filter size={16} />
            )}

            {isOpen
              ? "Close Filters"
              : "Open Filters"}

            <ChevronDown
              size={16}
            />
          </button>
        </div>
      </div>

      {/* FILTER PANEL */}

      {isOpen && (
        <div
          style={{
            marginTop: 18,

            borderRadius: 20,

            padding: 18,

            border: `1px solid ${theme.colors.border}`,

            background: isDark
              ? "linear-gradient(180deg, rgba(15,30,48,0.90), rgba(8,20,34,0.95))"
              : "rgba(255,255,255,0.92)",

            backdropFilter:
              "blur(18px)",

            WebkitBackdropFilter:
              "blur(18px)",

            boxShadow: isDark
              ? "0 20px 50px rgba(0,0,0,0.30)"
              : "0 18px 40px rgba(15,23,42,0.08)",
          }}
        >
          <div
            style={{
              display: "grid",

              gridTemplateColumns:
                "repeat(auto-fit, minmax(220px, 1fr))",

              gap: 16,
            }}
          >
            {/* MODULE */}

            <div>
              <Label
                theme={theme}
                text="Module"
              />

              <select
                value={
                  localFilters.module ||
                  ""
                }
                onChange={(e) =>
                  updateFilter(
                    "module",
                    e.target.value
                  )
                }
                style={selectStyle(
                  theme,
                  isDark
                )}
              >
                <option value="">
                  Select Module
                </option>

                <option value="Radar">
                  Radar
                </option>

                <option value="RF">
                  RF
                </option>

                <option value="DF">
                  DF
                </option>

                <option value="Jammer">
                  Jammer
                </option>

                <option value="Vehicle">
                  Vehicle
                </option>

                <option value="Geofence">
                  Geofence
                </option>
              </select>
            </div>

            {/* SEVERITY */}

            <div>
              <Label
                theme={theme}
                text="Severity"
              />

              <select
                value={
                  localFilters.severity ||
                  ""
                }
                onChange={(e) =>
                  updateFilter(
                    "severity",
                    e.target.value as Severity
                  )
                }
                style={selectStyle(
                  theme,
                  isDark
                )}
              >
                <option value="">
                  Select Severity
                </option>

                <option value="critical">
                  Critical
                </option>

                <option value="high">
                  High
                </option>

                <option value="medium">
                  Medium
                </option>

                <option value="low">
                  Low
                </option>
              </select>
            </div>

            {/* STATUS */}

            <div>
              <Label
                theme={theme}
                text="Status"
              />

              <select
                value={
                  localFilters.status ||
                  ""
                }
                onChange={(e) =>
                  updateFilter(
                    "status",
                    e.target.value as AlertStatus
                  )
                }
                style={selectStyle(
                  theme,
                  isDark
                )}
              >
                <option value="">
                  Select Status
                </option>

                <option value="NEW">
                  NEW
                </option>

                <option value="ACKNOWLEDGED">
                  ACKNOWLEDGED
                </option>

                <option value="IN_PROGRESS">
                  IN_PROGRESS
                </option>

                <option value="RESOLVED">
                  RESOLVED
                </option>

                <option value="CLOSED">
                  CLOSED
                </option>
              </select>
            </div>

            {/* FROM DATE */}

            <div>
              <Label
                theme={theme}
                text="From Date & Time"
              />

              <div
                style={dateWrapper(
                  theme,
                  isDark
                )}
              >
                <CalendarDays
                  size={16}
                  color={
                    theme.colors
                      .primary
                  }
                />

                <input
                  type="datetime-local"
                  value={
                    localFilters.fromDate ||
                    ""
                  }
                  onChange={(e) =>
                    updateFilter(
                      "fromDate",
                      e.target.value
                    )
                  }
                  style={dateInput(
                    theme,
                    isDark
                  )}
                />
              </div>
            </div>

            {/* TO DATE */}

            <div>
              <Label
                theme={theme}
                text="To Date & Time"
              />

              <div
                style={dateWrapper(
                  theme,
                  isDark
                )}
              >
                <CalendarDays
                  size={16}
                  color={
                    theme.colors
                      .primary
                  }
                />

                <input
                  type="datetime-local"
                  value={
                    localFilters.toDate ||
                    ""
                  }
                  onChange={(e) =>
                    updateFilter(
                      "toDate",
                      e.target.value
                    )
                  }
                  style={dateInput(
                    theme,
                    isDark
                  )}
                />
              </div>
            </div>

            {/* ACTIONS */}

            <div
              style={{
                display: "flex",
                alignItems: "end",
                gap: 12,
              }}
            >
              <button
                onClick={() =>
                  onApplyFilters(
                    localFilters
                  )
                }
                style={applyButton(
                  theme
                )}
              >
                Apply Filters
              </button>

              <button
                onClick={
                  handleClearFilters
                }
                style={clearButton(
                  theme,
                  isDark
                )}
              >
                Clear
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ========================================================= */

function Label({
  theme,
  text,
}: any) {
  return (
    <div
      style={{
        fontSize: 12,
        fontWeight: 700,
        color:
          theme.colors
            .textSecondary,
        marginBottom: 8,
      }}
    >
      {text}
    </div>
  );
}

/* ========================================================= */

function selectStyle(
  theme: any,
  isDark: boolean
): React.CSSProperties {
  return {
    width: "100%",
    height: 46,
    borderRadius: 14,
    border: `1px solid ${theme.colors.border}`,
    background: isDark
      ? "rgba(2,6,23,0.65)"
      : "rgba(255,255,255,0.92)",
    color:
      theme.colors.textPrimary,
    padding: "0 14px",
    outline: "none",
    fontSize: 13,
    fontWeight: 700,
  };
}

/* ========================================================= */

function dateWrapper(
  theme: any,
  isDark: boolean
): React.CSSProperties {
  return {
    height: 46,
    borderRadius: 14,
    border: `1px solid ${theme.colors.border}`,
    background: isDark
      ? "rgba(2,6,23,0.65)"
      : "rgba(255,255,255,0.92)",
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "0 14px",
  };
}

/* ========================================================= */

function dateInput(
  theme: any,
  isDark: boolean
): React.CSSProperties {
  return {
    width: "100%",
    border: "none",
    outline: "none",
    background: "transparent",
    color:
      theme.colors.textPrimary,
    fontSize: 13,
    fontWeight: 700,
    colorScheme: isDark
      ? "dark"
      : "light",
  };
}

/* ========================================================= */

function primaryButton(
  theme: any
): React.CSSProperties {
  return {
    height: 44,
    padding: "0 18px",
    borderRadius: 14,
    border: `1px solid ${theme.colors.primary}`,
    background:
      theme.colors.primary,
    color: "#fff",
    fontWeight: 800,
    display: "flex",
    alignItems: "center",
    gap: 10,
    cursor: "pointer",
  };
}

/* ========================================================= */

function secondaryButton(
  theme: any,
  isDark: boolean
): React.CSSProperties {
  return {
    height: 44,
    padding: "0 18px",
    borderRadius: 14,
    border: `1px solid ${theme.colors.primary}`,
    background: isDark
      ? "rgba(17,193,202,0.10)"
      : "rgba(37,99,235,0.08)",
    color:
      theme.colors.primary,
    fontWeight: 800,
    display: "flex",
    alignItems: "center",
    gap: 10,
    cursor: "pointer",
  };
}

/* ========================================================= */

function applyButton(
  theme: any
): React.CSSProperties {
  return {
    flex: 1,
    height: 46,
    borderRadius: 14,
    border: `1px solid ${theme.colors.primary}`,
    background: `linear-gradient(135deg, ${theme.colors.primary}, rgba(17,193,202,0.82))`,
    color: "#ffffff",
    fontWeight: 900,
    fontSize: 13,
    cursor: "pointer",
    boxShadow: `0 0 22px ${
      theme.colors.primaryGlow ||
      "rgba(17,193,202,0.35)"
    }`,
  };
}

/* ========================================================= */

function clearButton(
  theme: any,
  isDark: boolean
): React.CSSProperties {
  return {
    height: 46,
    padding: "0 18px",
    borderRadius: 14,
    border: `1px solid ${theme.colors.border}`,
    background: isDark
      ? "rgba(255,255,255,0.04)"
      : "rgba(255,255,255,0.80)",
    color:
      theme.colors.textPrimary,
    fontWeight: 800,
    cursor: "pointer",
  };
}