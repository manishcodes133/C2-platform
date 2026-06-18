import { Dispatch, SetStateAction } from "react";
import { getAlertColor } from "../utils/calendarColors";

interface Props {
  weekData: number[][];
  weekLabels: string[];
  dayLabels: string[];
  selectedWeekDate: Date;
  setSelectedWeekDate: Dispatch<SetStateAction<Date>>;
}

export default function WeekView({
  weekData,
  weekLabels,
  dayLabels,
  selectedWeekDate,
  setSelectedWeekDate,
}: Props) {
  return (
    <div
      style={{
        width: "100%",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "10px 14px",
          borderRadius: 12,
          background: "var(--surface-alt)",
          border: "1px solid var(--border)",
        }}
      >
        <button
          onClick={() =>
            setSelectedWeekDate(
              new Date(
                selectedWeekDate.getTime() -
                  7 * 24 * 60 * 60 * 1000
              )
            )
          }
          style={{
            border: "none",
            borderRadius: 8,
            padding: "6px 10px",
            cursor: "pointer",
            background: "var(--cyan)",
            color: "#fff",
            fontWeight: 700,
          }}
        >
          ◀
        </button>

        <div
          style={{
            fontWeight: 700,
            color: "var(--text-primary)",
          }}
        >
          Week Of{" "}
          {selectedWeekDate.toLocaleDateString()}
        </div>

        <button
          onClick={() =>
            setSelectedWeekDate(
              new Date(
                selectedWeekDate.getTime() +
                  7 * 24 * 60 * 60 * 1000
              )
            )
          }
          style={{
            border: "none",
            borderRadius: 8,
            padding: "6px 10px",
            cursor: "pointer",
            background: "var(--cyan)",
            color: "#fff",
            fontWeight: 700,
          }}
        >
          ▶
        </button>
      </div>

      {/* Heatmap */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "80px repeat(7,minmax(0,1fr))",
          gap: 4,
        }}
      >
        <div />

        {weekLabels.map((day) => (
          <div
            key={day}
            style={{
              textAlign: "center",
              fontSize: 12,
              fontWeight: 700,
              color: "var(--text-primary)",
            }}
          >
            {day}
          </div>
        ))}

        {weekData.map((row, rowIndex) => (
          <div
            key={rowIndex}
            style={{
              display: "contents",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                fontSize: 11,
                fontWeight: 600,
                color: "var(--text-secondary)",
              }}
            >
              {dayLabels[rowIndex]}
            </div>

            {row.map((value, colIndex) => (
              <div
                key={`${rowIndex}-${colIndex}`}
                style={{
                  minHeight: 36,
                  borderRadius: 6,
                  background:
                    getAlertColor(value),
                  display: "flex",
                  justifyContent:
                    "center",
                  alignItems: "center",
                  color: "#fff",
                  fontWeight: 700,
                  fontSize: 12,
                }}
              >
                {value}
              </div>
            ))}
          </div>
        ))}
      </div>

      {/* Legend */}
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          gap: 12,
          flexWrap: "wrap",
          marginTop: 8,
          paddingTop: 10,
          borderTop:
            "1px solid var(--border)",
        }}
      >
        <Legend
          color="#1f2937"
          label="0"
        />

        <Legend
          color="rgba(34,197,94,.75)"
          label="1-10"
        />

        <Legend
          color="rgba(234,179,8,.85)"
          label="11-25"
        />

        <Legend
          color="rgba(249,115,22,.85)"
          label="26-50"
        />

        <Legend
          color="rgba(239,68,68,.9)"
          label="50+"
        />
      </div>
    </div>
  );
}

function Legend({
  color,
  label,
}: {
  color: string;
  label: string;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
      }}
    >
      <div
        style={{
          width: 14,
          height: 14,
          borderRadius: 4,
          background: color,
        }}
      />

      <span
        style={{
          color:
            "var(--text-secondary)",
          fontSize: 12,
        }}
      >
        {label}
      </span>
    </div>
  );
}