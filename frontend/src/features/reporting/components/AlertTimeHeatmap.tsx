import { getApiBaseUrl } from "../../../api/endpoints";
import { useEffect, useState } from "react";

import CalendarHeader from "./CalendarHeader";

import WeekView from "./views/WeekView";
import MonthView from "./views/MonthView";
import YearView from "./views/YearView";

type ViewMode =
  | "week"
  | "month"
  | "year";

const API_BASE =
  getApiBaseUrl();

export default function AlertTimeHeatmap() {
  const [view, setView] =
    useState<ViewMode>("month");

  const [loading, setLoading] =
    useState(false);

  const [selectedWeekDate, setSelectedWeekDate] =
    useState(new Date());

  const [selectedMonth, setSelectedMonth] =
    useState(new Date().getMonth());

  const [selectedYear, setSelectedYear] =
    useState(
      new Date().getFullYear()
    );

  const [weekData, setWeekData] =
    useState<number[][]>([]);

  const [weekLabels, setWeekLabels] =
    useState<string[]>([]);

  const [dayLabels, setDayLabels] =
    useState<string[]>([]);

  const [monthData, setMonthData] =
    useState<Record<string, number>>(
      {}
    );

  const [yearData, setYearData] = useState<
  {
    month: string;
    monthNo: number;
    count: number;
  }[]
>([]);
  useEffect(() => {
    void fetchCalendarData();
  }, [
    view,
    selectedWeekDate,
    selectedMonth,
    selectedYear,
  ]);

  const fetchCalendarData =
    async (): Promise<void> => {
      try {
        setLoading(true);

        if (view === "week") {
          const weekDate =
            selectedWeekDate
              .toISOString()
              .split("T")[0];

          const response =
            await fetch(
              `${API_BASE}/alerts/calendar?view=week&date=${weekDate}`, { credentials: "include" }
            );

          const data =
            await response.json();

          setWeekData(
            Array.isArray(
              data.matrix
            )
              ? data.matrix
              : []
          );

          setWeekLabels(
            Array.isArray(
              data.days
            )
              ? data.days
              : []
          );

          setDayLabels(
            Array.isArray(
              data.labels
            )
              ? data.labels
              : []
          );
        }

        if (view === "month") {
          const response =
            await fetch(
              `${API_BASE}/alerts/calendar?view=month&year=${selectedYear}&month=${
                selectedMonth + 1
              }`, { credentials: "include" }
            );

          const data =
            await response.json();

          const mapped: Record<
            string,
            number
          > = {};

          if (
            Array.isArray(data.data)
          ) {
            data.data.forEach(
              (item: any) => {
                mapped[item.day] =
                  item.count;
              }
            );
          }

          setMonthData(mapped);
        }

      if (view === "year") {
  const response = await fetch(
    `${API_BASE}/alerts/calendar?view=year&year=${selectedYear}`, { credentials: "include" }
  );

  const data = await response.json();

  console.log("YEAR DATA:", data);

  setYearData(
    Array.isArray(data.data)
      ? data.data
      : []
  );
}
      } catch (error) {
        console.error(
          "Calendar Error:",
          error
        );
      } finally {
        setLoading(false);
      }
    };

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        gap: 12,
        minHeight: 0,
        padding: 16,
        boxSizing: "border-box",
      }}
    >
      <CalendarHeader
        view={view}
        setView={setView}
        selectedMonth={
          selectedMonth
        }
        selectedYear={
          selectedYear
        }
        setSelectedMonth={
          setSelectedMonth
        }
        setSelectedYear={
          setSelectedYear
        }
      />

      <div
  style={{
    flex: 1,
    minHeight: 0,
    background: "var(--surface)",
    border: "1px solid var(--border)",
    borderRadius: 12,
    padding: 12,
    overflow: "hidden",
  }}
>
        {loading && (
          <div
            style={{
              display: "flex",
              justifyContent:
                "center",
              alignItems:
                "center",
              flex: 1,
              color:
                "var(--text-secondary)",
            }}
          >
            Loading Calendar...
          </div>
        )}

        {!loading &&
          view === "week" && (
            <WeekView
              weekData={
                weekData
              }
              weekLabels={
                weekLabels
              }
              dayLabels={
                dayLabels
              }
              selectedWeekDate={
                selectedWeekDate
              }
              setSelectedWeekDate={
                setSelectedWeekDate
              }
            />
          )}

        {!loading &&
          view === "month" && (
            <MonthView
              year={
                selectedYear
              }
              month={
                selectedMonth
              }
              monthData={
                monthData
              }
            />
          )}

        {!loading &&
          view === "year" && (
            <YearView
              yearData={
                yearData
              }
            />
          )}
      </div>
    </div>
  );
}