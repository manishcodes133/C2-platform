import {
  getAlertColor,
  getAlertTextColor,
} from "../utils/calendarColors";

interface Props {
  yearData: {
    month: string;
    monthNo: number;
    count: number;
  }[];
}

export default function YearView({ yearData }: Props) {
  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];

  const allMonths = months.map((month, index) => {
    const monthNo = index + 1;

    return (
      yearData.find((m) => m.monthNo === monthNo) || {
        month,
        monthNo,
        count: 0,
      }
    );
  });

  return (
    <div
      style={{
        width: "100%",
        display: "flex",
        flexDirection: "column",
        gap: 20,
      }}
    >
      {/* Month Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))",
          gap: 16,
        }}
      >
        {allMonths.map((item) => (
          <div
            key={item.monthNo}
            style={{
              background: getAlertColor(item.count),
              color: getAlertTextColor(item.count),
              borderRadius: 14,
              padding: 16,
              minHeight: 110,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              border: "1px solid rgba(255,255,255,.08)",
              boxShadow: "0 2px 8px rgba(0,0,0,.15)",
            }}
          >
            <div
              style={{
                fontSize: 14,
                fontWeight: 600,
              }}
            >
              {item.month}
            </div>

            <div
              style={{
                fontSize: 34,
                fontWeight: 700,
                textAlign: "center",
              }}
            >
              {item.count}
            </div>

            <div
              style={{
                fontSize: 12,
                textAlign: "center",
                opacity: 0.85,
              }}
            >
              Alerts
            </div>
          </div>
        ))}
      </div>

      {/* Legend */}
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          gap: 16,
          flexWrap: "wrap",
          paddingTop: 8,
          borderTop: "1px solid var(--border)",
        }}
      >
        <Legend color="#1f2937" label="0" />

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
          color="rgba(239,68,68,.90)"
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
          fontSize: 12,
          color: "var(--text-secondary)",
        }}
      >
        {label}
      </span>
    </div>
  );
}