import { Alert } from "../types/alert.types";

export default function AlertItem({ alert }: { alert: Alert }) {
  const colors: any = {
    critical: "#ff3b3b",
    high: "#ff8c00",
    medium: "#ffd000",
    low: "#00e676",
  };

  const glow = `0 0 10px ${colors[alert.severity]}66`;

  return (
    <div
      style={{
        position: "relative",
        padding: 14,
        marginBottom: 12,
        borderRadius: 14,

        background: "rgba(255,255,255,0.03)",
        border: "1px solid rgba(255,255,255,0.06)",

        cursor: "pointer",
        transition: "all 0.25s ease",
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.transform = "translateX(6px)";
        e.currentTarget.style.boxShadow = glow;
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = "none";
        e.currentTarget.style.boxShadow = "none";
      }}
    >
      {/* LEFT GLOW BAR */}
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 10,
          bottom: 10,
          width: 4,
          borderRadius: 4,
          background: colors[alert.severity],
          boxShadow: glow,
        }}
      />

      <div style={{ marginLeft: 10 }}>
        <div style={{ fontSize: 10, color: colors[alert.severity] }}>
          {alert.severity.toUpperCase()}
        </div>

        <div style={{ color: "#fff", fontWeight: 600 }}>
          {alert.title}
        </div>

        <div style={{ fontSize: 12, color: "#aaa" }}>
          {alert.sourceDevice} • {alert.sector}
        </div>

        <div style={{ fontSize: 11, color: "#666" }}>
          {alert.timestamp}
        </div>
      </div>
    </div>
  );
}