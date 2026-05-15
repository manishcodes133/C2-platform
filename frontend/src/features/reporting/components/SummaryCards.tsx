import { useContext } from "react";
import { ThemeContext } from "../../../context/ThemeContext";
import { SummaryCardItem } from "../types/reporting.types";

export default function SummaryCards({ cards }: { cards: SummaryCardItem[] }) {
  const { theme, mode } = useContext(ThemeContext);
  const isDark = mode === "dark";

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
        gap: 14,
        marginBottom: 14,
      }}
    >
      {cards.map((card) => (
        <div
          key={card.id}
          style={{
            borderRadius: 16,
            border: `1px solid ${theme.colors.border}`,
            background: isDark
              ? "linear-gradient(180deg, rgba(15,30,48,0.96), rgba(8,20,34,0.96))"
              : theme.colors.surface,
            boxShadow: isDark
              ? "0 18px 44px rgba(0,0,0,0.22)"
              : "0 12px 30px rgba(15,23,42,0.08)",
            padding: 16,
            minHeight: 135,
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: "50%",
              background: `${card.color}22`,
              color: card.color,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 20,
              marginBottom: 10,
              boxShadow: `0 0 18px ${card.color}44`,
            }}
          >
            ▲
          </div>

          <div
            style={{
              color: theme.colors.textSecondary,
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            {card.title}
          </div>

          <div
            style={{
              color: theme.colors.textPrimary,
              fontSize: 26,
              fontWeight: 900,
              marginTop: 4,
            }}
          >
            {card.value}
          </div>

          <div style={{ color: "#22c55e", fontSize: 12, marginTop: 6 }}>
            {card.change}
          </div>

          <div
            style={{
              height: 26,
              marginTop: 12,
              borderRadius: 8,
              background: `linear-gradient(90deg, transparent, ${card.color}88, transparent)`,
            }}
          />
        </div>
      ))}
    </div>
  );
}