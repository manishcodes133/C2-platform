interface Props {
  title: string;
  value: number;
}

export default function StatCard({
  title,
  value,
}: Props) {
  return (
    <div
      style={{
        background: "#111827",
        borderRadius: 12,
        padding: 16,
        border: "1px solid rgba(255,255,255,.08)",
      }}
    >
      <div
        style={{
          fontSize: 12,
          color: "#9CA3AF",
        }}
      >
        {title}
      </div>

      <div
        style={{
          fontSize: 28,
          fontWeight: 700,
          color: "#fff",
          marginTop: 8,
        }}
      >
        {value}
      </div>
    </div>
  );
}