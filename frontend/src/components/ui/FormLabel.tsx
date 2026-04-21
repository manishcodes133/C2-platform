import { useMemo } from "react";
import { useTheme } from "../../context/ThemeContext";

export default function FormLabel({
  children,
  color,
  fontWeight = "normal",
}: {
  children: React.ReactNode;
  color?: string;
  fontWeight?: string;
}) {
  const { theme } = useTheme();
  const labelStyle = useMemo(
    () => ({
      color: color || theme.colors.textPrimary,
      fontWeight,
    }),
    [theme, color, fontWeight],
  );
  return <span style={labelStyle}>{children}</span>;
}