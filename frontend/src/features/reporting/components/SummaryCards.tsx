import { useContext } from "react";
import { ThemeContext } from "../../../context/ThemeContext";
import { SummaryCardItem } from "../types/reporting.types";

import {
  FiAlertTriangle,
  FiShield,
  FiActivity,
  FiCpu,
  FiWifi,
  FiRadio,
  FiTool,
} from "react-icons/fi";

export default function SummaryCards({
  cards,
}: {
  cards: SummaryCardItem[];
}) {
  const { theme, mode } = useContext(ThemeContext);
  const isDark = mode === "dark";

  const getIcon = (title: string) => {
    switch (title.toLowerCase()) {
      case "total alerts":
        return <FiAlertTriangle />;

      case "critical alerts":
        return <FiAlertTriangle />;

      case "active incidents":
        return <FiShield />;

      case "active missions":
        return <FiActivity />;

      case "connected devices":
        return <FiWifi />;

      case "system health":
        return <FiCpu />;

      case "pids alerts":
        return <FiShield />;

      case "drone alerts":
        return <FiActivity />;

      case "thermal alerts":
        return <FiCpu />;

      case "broadband signals":
        return <FiWifi />;

      case "jammer activity":
        return <FiRadio />;

      case "system failures":
        return <FiTool />;

      default:
        return <FiAlertTriangle />;
    }
  };

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
        gap: 16,
        marginBottom: 16,
      }}
    >
      {cards.map((card) => (
        <div
          key={card.id}
          onMouseEnter={(e) => {
            e.currentTarget.style.transform = "translateY(-4px)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.transform = "translateY(0)";
          }}
          style={{
            borderRadius: 18,
            border: `1px solid ${theme.colors.border}`,
            background: isDark
              ? "linear-gradient(180deg, rgba(15,30,48,0.98), rgba(8,20,34,0.98))"
              : theme.colors.surface,
            boxShadow: isDark
              ? "0 18px 44px rgba(0,0,0,0.28)"
              : "0 12px 30px rgba(15,23,42,0.08)",
            padding: 18,
            minHeight: 155,
            transition: "all 0.25s ease",
            cursor: "pointer",
            overflow: "hidden",
            position: "relative",
          }}
        >
          {/* Top Row */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 14,
            }}
          >
            <div
              style={{
                width: 46,
                height: 46,
                borderRadius: "50%",
                background: `${card.color}22`,
                color: card.color,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 22,
                boxShadow: `0 0 20px ${card.color}55`,
              }}
            >
              {getIcon(card.title)}
            </div>

            <div
              style={{
                width: 10,
                height: 10,
                borderRadius: "50%",
                background: card.color,
                boxShadow: `0 0 12px ${card.color}`,
              }}
            />
          </div>

          {/* Title */}
          <div
            style={{
              color: theme.colors.textSecondary,
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: "1px",
              textTransform: "uppercase",
            }}
          >
            {card.title}
          </div>

          {/* Value */}
          <div
            style={{
              color: card.color,
              fontSize: 30,
              fontWeight: 900,
              marginTop: 6,
              textShadow: `0 0 18px ${card.color}66`,
            }}
          >
            {card.value}
          </div>

          {/* Change */}
          <div
            style={{
              color: "#22c55e",
              fontSize: 12,
              fontWeight: 700,
              marginTop: 8,
            }}
          >
            ▲ {card.change}
          </div>

          {/* Progress Bar */}
          <div
            style={{
              marginTop: 16,
              height: 5,
              borderRadius: 999,
              background: `${card.color}22`,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: "75%",
                height: "100%",
                background: card.color,
                boxShadow: `0 0 12px ${card.color}`,
                borderRadius: 999,
              }}
            />
          </div>

          {/* Glow Effect */}
          <div
            style={{
              position: "absolute",
              top: -40,
              right: -40,
              width: 120,
              height: 120,
              borderRadius: "50%",
              background: `${card.color}10`,
              filter: "blur(40px)",
              pointerEvents: "none",
            }}
          />
        </div>
      ))}
    </div>
  );
}