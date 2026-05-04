export default function MetricsBar() {
  const box = (label: string, value: string, color: string) => (
    <div
      style={{
        flex: 1,
        background: "rgba(255,255,255,0.04)",
        padding: 12,
        borderRadius: 12,
        border: "1px solid rgba(255,255,255,0.05)",
      }}
    >
      <div style={{ fontSize: 12, color: "#aaa" }}>{label}</div>
      <div style={{ fontSize: 18, color }}>{value}</div>
    </div>
  );

  return (
    <div style={{ display: "flex", gap: 12 }}>
      {box("TOTAL", "1248", "#0af")}
      {box("CRITICAL", "32", "red")}
      {box("HIGH", "85", "orange")}
      {box("MEDIUM", "231", "yellow")}
      {box("LOW", "900", "green")}
    </div>
  );
}