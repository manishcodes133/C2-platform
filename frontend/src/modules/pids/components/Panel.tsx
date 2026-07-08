/**
 * Panel — surface used by every workspace tile.
 * Uniform header + border so the workspace looks like one system.
 */

import { ReactNode } from "react";
import { useTheme } from "../../../context/ThemeContext";

interface Props {
  title?: string;
  action?: ReactNode;
  padding?: number | string;
  children: ReactNode;
  style?: React.CSSProperties;
  bodyStyle?: React.CSSProperties;
}

export default function Panel({
  title,
  action,
  padding = 12,
  children,
  style,
  bodyStyle,
}: Props) {
  const { theme } = useTheme();
  return (
    <section
      style={{
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
        background: theme.colors.surface,
        border: `1px solid ${theme.colors.border}`,
        borderRadius: 8,
        overflow: "hidden",
        ...style,
      }}
    >
      {title && (
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "8px 12px",
            borderBottom: `1px solid ${theme.colors.border}`,
            background: theme.colors.surfaceAlt ?? theme.colors.surface,
          }}
        >
          <div
            style={{
              fontSize: 10,
              letterSpacing: 1.4,
              fontWeight: 600,
              color: theme.colors.textSecondary ?? "#8fa0b8",
              textTransform: "uppercase",
            }}
          >
            {title}
          </div>
          {action}
        </header>
      )}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          padding,
          overflow: "auto",
          ...bodyStyle,
        }}
      >
        {children}
      </div>
    </section>
  );
}
