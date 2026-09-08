import React, { useState } from "react";
import { ChevronUp, ChevronDown } from "lucide-react";

interface AlertSeverityLegendProps {
  isDark?: boolean;
}

export default function AlertSeverityLegend({ isDark = true }: AlertSeverityLegendProps) {
  const [isExpanded, setIsExpanded] = useState(true);

  const colors = {
    text: isDark ? "#F8FAFC" : "#0F172A",
    border: isDark ? "rgba(255,255,255,.06)" : "rgba(15,23,42,.06)",
    card: isDark ? "rgba(255,255,255,.04)" : "rgba(15,23,42,.04)",
  };

  return (
    <div
      style={{
        paddingBottom: isExpanded ? 8 : 0,
        borderBottom: `1px solid ${colors.border}`,
        flexShrink: 0,
        transition: "padding-bottom 0.3s ease",
      }}
    >
      <div
        onClick={() => setIsExpanded(!isExpanded)}
        style={{
          padding: "14px 18px",
          fontWeight: 700,
          fontSize: 16,
          borderBottom: isExpanded ? `1px solid ${colors.border}` : "none",
          color: colors.text,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          cursor: "pointer",
          transition: "border-bottom 0.3s ease",
        }}
      >
        Alert Severity
        {isExpanded ? (
          <ChevronUp size={18} color={isDark ? "#94A3B8" : "#64748B"} />
        ) : (
          <ChevronDown size={18} color={isDark ? "#94A3B8" : "#64748B"} />
        )}
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 8,
          padding: isExpanded ? "12px 16px" : "0 16px",
          maxHeight: isExpanded ? 200 : 0,
          opacity: isExpanded ? 1 : 0,
          overflow: "hidden",
          transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
        }}
      >
        {[
          ["Critical", "#ef4444"],
          ["High", "#f97316"],
          ["Medium", "#eab308"],
          ["Low", "#22c55e"],
        ].map(([label, color]) => (
          <div
            key={label}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "10px 12px",
              borderRadius: 10,
              background: colors.card,
            }}
          >
            <div
              style={{
                width: 10,
                height: 10,
                borderRadius: "50%",
                background: color,
                boxShadow: `0 0 10px ${color}`,
              }}
            />
            <span
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: colors.text,
              }}
            >
              {label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
