import Card from "../../../components/ui/Card";
import { useTheme } from "../../../context/ThemeContext";
import { Activity, Helicopter, Radio, RadioTower, Signal, type LucideIcon } from "lucide-react";
import type { IncidentItem } from "../hooks/useSignalAnalytics";

/** Incident data carries an emoji marker; map it to a Lucide icon so it renders the same everywhere. */
const INCIDENT_ICONS: Record<string, LucideIcon> = {
  "🚁": Helicopter,
  "📻": Radio,
  "📡": RadioTower,
  "📶": Signal,
};

interface Props {
  data: IncidentItem[];
}

export default function IncidentsPanel({ data }: Props) {
  const { theme } = useTheme();

  return (
    <Card style={{ height: "100%" }}>
      {/* Incident rows */}
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {data.map((item) => (
          <div
            key={item.label}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
            }}
          >
            {/* Icon circle */}
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: "50%",
                background: `${item.color}22`,
                border: `1px solid ${item.color}55`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "0.95rem",
                flexShrink: 0,
              }}
            >
              {(() => { const Icon = INCIDENT_ICONS[item.icon] ?? Activity; return <Icon size={16} color={item.color} aria-hidden="true" />; })()}
            </div>

            {/* Label */}
            <span
              style={{
                flex: 1,
                fontSize: "11px",
                color: theme.colors.textSecondary,
                minWidth: 0,
                fontFamily: theme.typography.fontFamily,
              }}
            >
              {item.label}
            </span>

            {/* Count */}
            <span
              style={{
                fontSize: "15px",
                fontWeight: 700,
                color: item.color,
                flexShrink: 0,
                fontFamily: "monospace",
              }}
            >
              {item.count}
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}
