import React, { useState } from "react";
import { ChevronUp, ChevronDown } from "lucide-react";

interface AlertSeverityLegendProps {
  isDark?: boolean;
}

export default function AlertSeverityLegend({ isDark = true }: AlertSeverityLegendProps) {
  const colors = {
    text: isDark ? "#F8FAFC" : "#0F172A",
  };

  return (
    <div
      style={{
        position: "absolute",
        bottom: 24,
        left: 24,
        zIndex: 1000,
        display: "flex",
        flexDirection: "column",
        gap: 8,
        background: isDark ? "rgba(15,23,42,.88)" : "rgba(255,255,255,.92)",
        backdropFilter: "blur(12px)",
        border: isDark ? "1px solid rgba(56,189,248,.25)" : "1px solid rgba(15,23,42,.12)",
        borderRadius: 8,
        padding: "8px 14px",
        boxShadow: isDark ? "0 8px 18px rgba(0,0,0,.25)" : "0 4px 12px rgba(0,0,0,.08)",
        pointerEvents: "none",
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
            gap: 4,
          }}
        >
          <div
            style={{
              width: 6,
              height: 6,
              borderRadius: "50%",
              background: color,
              boxShadow: `0 0 8px ${color}`,
            }}
          />
          <span
            style={{
              fontSize: 9,
              fontWeight: 600,
              color: colors.text,
              letterSpacing: "0.2px",
            }}
          >
            {label}
          </span>
        </div>
      ))}
    </div>
  );
}
