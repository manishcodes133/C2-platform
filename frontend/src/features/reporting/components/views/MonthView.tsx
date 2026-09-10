import {
  getAlertColor,
  getAlertTextColor,
} from "../utils/calendarColors";

interface Props {
  year: number;
  month: number;
  monthData: Record<string, number>;
}

export default function MonthView({
  year,
  month,
  monthData,
}: Props) {
  const daysInMonth = new Date(
    year,
    month + 1,
    0
  ).getDate();

  const firstDay = new Date(
    year,
    month,
    1
  ).getDay();

  const getColor = (
    count: number
  ) => {
    if (count === 0)
      return "#334155";

    if (count <= 10)
      return "#22c55e";

    if (count <= 25)
      return "#eab308";

    if (count <= 50)
      return "#f97316";

    return "#ef4444";
  };

  return (
    <div>
      {/* Title */}
      <div
        style={{
          textAlign: "center",
          marginBottom: 6,
          fontSize: 16,
          fontWeight: 700,
          color:
            "var(--text-primary)",
        }}
      >
        {new Date(
          year,
          month
        ).toLocaleString("default", {
          month: "long",
          year: "numeric",
        })}
      </div>

      {/* Week Names */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(7,1fr)",
          gap: 3,
          marginBottom: 4,
        }}
      >
        {[
          "Sun",
          "Mon",
          "Tue",
          "Wed",
          "Thu",
          "Fri",
          "Sat",
        ].map((day) => (
          <div
            key={day}
            style={{
              textAlign: "center",
              fontWeight: 600,
              fontSize: 11,
              color:
                "var(--text-secondary)",
            }}
          >
            {day}
          </div>
        ))}
      </div>

      {/* Calendar */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(7,1fr)",
          gap: 3,
        }}
      >
        {Array.from({
          length: firstDay,
        }).map((_, i) => (
          <div key={i}></div>
        ))}

        {Array.from({
          length: daysInMonth,
        }).map((_, index) => {
          const day = index + 1;

          const dateString =
            `${year}-${String(
              month + 1
            ).padStart(2, "0")}-${String(
              day
            ).padStart(2, "0")}`;

          const count =
            monthData[
              dateString
            ] || 0;

          return (
            <div
              key={dateString}
              style={{
                height: 38,
                borderRadius: 6,
                background:
                  getColor(count),
                padding: "2px 4px",
                display: "flex",
                flexDirection:
                  "column",
                justifyContent:
                  "space-between",
                color: "#fff",
              }}
            >
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                }}
              >
                {day}
              </div>

              <div
                style={{
                  textAlign: "center",
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                {count}
              </div>
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div
        style={{
          display: "flex",
          justifyContent:
            "center",
          gap: 12,
          marginTop: 8,
          flexWrap: "wrap",
        }}
      >
        <Legend
          color="#334155"
          label="0"
        />

        <Legend
          color="#22c55e"
          label="1-10"
        />

        <Legend
          color="#eab308"
          label="11-25"
        />

        <Legend
          color="#f97316"
          label="26-50"
        />

        <Legend
          color="#ef4444"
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
          width: 12,
          height: 12,
          background: color,
          borderRadius: 3,
        }}
      />

      <span
        style={{
          fontSize: 11,
          color:
            "var(--text-secondary)",
        }}
      >
        {label}
      </span>
    </div>
  );
}