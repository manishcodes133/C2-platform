import { useMemo, useState } from "react";
import { useTheme } from "../../context/ThemeContext";

export default function SidebarItem({
  label,
  isActive = false,
  onClick,
}: {
  label: string;
  isActive?: boolean;
  onClick?: () => void;
}) {
  const { theme } = useTheme();
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  const buttonStyle = useMemo(
    () => ({
      padding: theme.spacing.sm,
      backgroundColor: isActive || isHovered || isFocused ? theme.colors.surface : "transparent",
      color: isActive || isHovered || isFocused ? theme.colors.primary : theme.colors.textPrimary,
      border: "none",
      borderRadius: theme.radius.sm,
      cursor: "pointer",
      textAlign: "left" as const,
      fontSize: "0.9em",
      fontWeight: 600,
      transition: "all 0.2s ease",
      outline: isFocused ? `2px solid ${theme.colors.primary}` : "none",
      outlineOffset: "2px",
      transform: isHovered ? "translateX(2px)" : "translateX(0)",
    }),
    [theme, isHovered, isFocused, isActive],
  );

  return (
    <button
      type="button"
      onClick={onClick}
      style={buttonStyle}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
    >
      {label}
    </button>
  );
}