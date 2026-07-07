/**
 * Horizontal tab bar used inside the PIDS workspace.
 * Purely presentational — the workspace owns the active-tab state.
 */

import { ReactNode } from "react";
import { useTheme } from "../../../context/ThemeContext";

export interface TabDef<Id extends string = string> {
  id: Id;
  label: string;
  icon?: ReactNode;
  badge?: number;
}

interface Props<Id extends string> {
  tabs: readonly TabDef<Id>[];
  activeId: Id;
  onChange: (id: Id) => void;
}

const ACCENT = "#11c1ca";

export default function TabBar<Id extends string>({
  tabs,
  activeId,
  onChange,
}: Props<Id>) {
  const { theme } = useTheme();
  return (
    <nav
      role="tablist"
      style={{
        display: "flex",
        gap: 4,
        padding: "0 4px",
        borderBottom: `1px solid ${theme.colors.border}`,
      }}
    >
      {tabs.map((t) => {
        const active = t.id === activeId;
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.id)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "10px 14px",
              background: "transparent",
              border: "none",
              borderBottom: `2px solid ${active ? ACCENT : "transparent"}`,
              color: active ? ACCENT : theme.colors.textSecondary ?? "#8fa0b8",
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: 0.6,
              textTransform: "uppercase",
              cursor: "pointer",
              position: "relative",
              transition: "color 120ms ease, border-color 120ms ease",
            }}
          >
            {t.icon}
            {t.label}
            {t.badge !== undefined && t.badge > 0 && (
              <span
                style={{
                  minWidth: 18,
                  padding: "1px 6px",
                  fontSize: 10,
                  fontFamily: "'IBM Plex Mono', monospace",
                  background: "rgba(255,90,90,0.15)",
                  color: "#ff5a5a",
                  border: "1px solid rgba(255,90,90,0.4)",
                  borderRadius: 999,
                }}
              >
                {t.badge}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
