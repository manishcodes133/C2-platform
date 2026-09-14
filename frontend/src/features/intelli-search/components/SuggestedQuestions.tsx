import React, { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import { getIntelliSearchStats } from "../services/intelliSearchApi";

interface SuggestedQuestionsProps {
  onSelect: (question: string) => void;
  disabled?: boolean;
}

export const SuggestedQuestions: React.FC<SuggestedQuestionsProps> = ({ onSelect, disabled }) => {
  const { mode } = useTheme();
  const isDark = mode === "dark";
  const [assetCount, setAssetCount] = useState<number | null>(null);

  useEffect(() => {
    let isMounted = true;
    getIntelliSearchStats()
      .then((data) => {
        if (isMounted && data && typeof data.asset_count === "number" && data.asset_count > 0) {
          setAssetCount(data.asset_count);
        }
      })
      .catch((err) => {
        console.error("[INTELL-I] Failed to fetch live asset count for suggestions", err);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const countDisplay = assetCount !== null ? assetCount : 4;

  const suggestions = [
    `Show me ${countDisplay} assets`,
    "Which assets are active?",
    "Summarize today's critical alerts",
    "Show unresolved alerts",
    "Which camera has the most alerts?",
    "Summarize today's incidents",
  ];

  return (
    <div style={{ marginTop: 12 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          fontSize: 11,
          fontWeight: 600,
          color: "#11c1ca",
          letterSpacing: "1px",
          marginBottom: 8,
          textTransform: "uppercase",
        }}
      >
        <Sparkles size={12} />
        <span>Suggested Operational Queries</span>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {suggestions.map((q, idx) => (
          <button
            key={idx}
            onClick={() => !disabled && onSelect(q)}
            disabled={disabled}
            style={{
              padding: "6px 12px",
              borderRadius: 20,
              fontSize: 12,
              fontWeight: 500,
              color: isDark ? "#cbd5e1" : "#334155",
              background: isDark ? "rgba(15, 23, 42, 0.7)" : "rgba(241, 245, 249, 0.9)",
              border: isDark ? "1px solid rgba(17, 193, 202, 0.2)" : "1px solid rgba(17, 193, 202, 0.3)",
              cursor: disabled ? "not-allowed" : "pointer",
              transition: "all 0.2s ease",
              textAlign: "left",
            }}
            onMouseEnter={(e) => {
              if (!disabled) {
                e.currentTarget.style.background = "rgba(17, 193, 202, 0.12)";
                e.currentTarget.style.borderColor = "rgba(17, 193, 202, 0.4)";
                e.currentTarget.style.color = "#11c1ca";
              }
            }}
            onMouseLeave={(e) => {
              if (!disabled) {
                e.currentTarget.style.background = isDark ? "rgba(15, 23, 42, 0.7)" : "rgba(241, 245, 249, 0.9)";
                e.currentTarget.style.borderColor = isDark ? "rgba(17, 193, 202, 0.2)" : "rgba(17, 193, 202, 0.3)";
                e.currentTarget.style.color = isDark ? "#cbd5e1" : "#334155";
              }
            }}
          >
            {q}
          </button>
        ))}
      </div>
    </div>
  );
};
