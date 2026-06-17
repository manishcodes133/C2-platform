interface Props {
  color: string;
  label: string;
}

export default function Legend({
  color,
  label,
}: Props) {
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
          background: color,
          borderRadius: 4,
        }}
      />

      <span
        style={{
          fontSize: 11,
        }}
      >
        {label}
      </span>
    </div>
  );
}