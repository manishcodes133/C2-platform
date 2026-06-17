import React from "react";

type ViewMode =
  | "week"
  | "month"
  | "year";

interface Props {
  view: ViewMode;
  setView: (view: ViewMode) => void;

  selectedMonth: number;
  selectedYear: number;

  setSelectedMonth: React.Dispatch<
    React.SetStateAction<number>
  >;

  setSelectedYear: React.Dispatch<
    React.SetStateAction<number>
  >;
}

export default function CalendarHeader({
  view,
  setView,
  selectedMonth,
  selectedYear,
  setSelectedMonth,
  setSelectedYear,
}: Props) {
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];

  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 12,
        marginBottom: 16,
        padding: "12px 16px",
        borderRadius: 12,
        background: "var(--surface)",
        border: "1px solid var(--border)",
      }}
    >
      <div>
        <h3
          style={{
            margin: 0,
            fontSize: 18,
            color: "var(--text-primary)",
          }}
        >
          Alert Calendar
        </h3>

        <div
          style={{
            fontSize: 12,
            color: "var(--text-secondary)",
          }}
        >
          Alert Analytics Overview
        </div>
      </div>

      <div
        style={{
          display: "flex",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        {/* View Selector */}
        <select
          value={view}
          onChange={(e) =>
            setView(
              e.target.value as ViewMode
            )
          }
          style={{
            height: 38,
            borderRadius: 8,
            border: "1px solid var(--border)",
            background: "var(--surface-alt)",
            color: "var(--text-primary)",
            padding: "0 12px",
            cursor: "pointer",
          }}
        >
          <option value="week">
            Week
          </option>

          <option value="month">
            Month
          </option>

          <option value="year">
            Year
          </option>
        </select>

        {view === "month" && (
          <>
            {/* Month */}
            <select
              value={selectedMonth}
              onChange={(e) =>
                setSelectedMonth(
                  Number(
                    e.target.value
                  )
                )
              }
              style={{
                height: 38,
                borderRadius: 8,
                border:
                  "1px solid var(--border)",
                background:
                  "var(--surface-alt)",
                color:
                  "var(--text-primary)",
                padding: "0 12px",
                cursor: "pointer",
              }}
            >
              {months.map(
                (month, index) => (
                  <option
                    key={month}
                    value={index}
                  >
                    {month}
                  </option>
                )
              )}
            </select>

            {/* Year */}
            <select
              value={selectedYear}
              onChange={(e) =>
                setSelectedYear(
                  Number(
                    e.target.value
                  )
                )
              }
              style={{
                height: 38,
                borderRadius: 8,
                border:
                  "1px solid var(--border)",
                background:
                  "var(--surface-alt)",
                color:
                  "var(--text-primary)",
                padding: "0 12px",
                cursor: "pointer",
              }}
            >
              {Array.from(
                { length: 10 },
                (_, i) =>
                  new Date().getFullYear() -
                  5 +
                  i
              ).map((year) => (
                <option
                  key={year}
                  value={year}
                >
                  {year}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
    </div>
  );
}