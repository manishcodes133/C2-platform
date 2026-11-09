import { useTheme } from "../../../context/ThemeContext";

export default function FilterSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const { theme } = useTheme();

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px", flexShrink: 0 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontFamily: theme.typography.fontFamily,
          fontWeight: 600,
          color: theme.colors.textPrimary,
          fontSize: "13px",
          letterSpacing: "0.3px",
        }}
      >
        {title}
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "10px",
          paddingTop: "10px",
          borderTop: `1px solid ${theme.colors.border}`,
        }}
      >
        {children}
      </div>
    </div>
  );
}
