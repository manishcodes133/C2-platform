import React, { useContext, useEffect, useState } from "react";
import { useAlertStore } from "../store/alertStore";
import { Alert } from "../types/alert.types";
import { AlertTriangle } from "lucide-react";
import { ThemeContext } from "../../../context/ThemeContext";

type ActivePopupItem = {
  alert: Alert;
  eventTime: number;
};

const isDfIntersection = (a: Alert) => {
  if (!a) return false;
  const typeStr = String(a.type || a.alertType || a.module || "").toUpperCase();
  const titleStr = String(a.title || "").toUpperCase();
  return (
    typeStr === "DF_INTERSECTION" ||
    typeStr === "INTERSECTION" ||
    titleStr.includes("DF INTERSECTION")
  );
};

export default function DfIntersectionNotificationPopup() {
  const pendingNotifications = useAlertStore((s) => s.pendingNotifications) || [];
  const [activePopups, setActivePopups] = useState<ActivePopupItem[]>([]);

  const theme = useContext(ThemeContext);
  const isDark = theme?.mode !== "light";

  // Evaluate pending live alert notifications whose authoritative creation timestamp is within 12 seconds
  useEffect(() => {
    const now = Date.now();
    const valid = pendingNotifications
      .filter((a) => {
        if (!isDfIntersection(a)) return false;
        const eventTime = a.timestamp ? new Date(a.timestamp).getTime() : 0;
        return Number.isFinite(eventTime) && now - eventTime >= -2000 && now - eventTime < 12000;
      })
      .map((a) => ({
        alert: a,
        eventTime: a.timestamp ? new Date(a.timestamp).getTime() : now,
      }))
      .sort((x, y) => y.eventTime - x.eventTime);

    setActivePopups(valid);
  }, [pendingNotifications]);

  // Periodic timer to dismiss notifications strictly when the authoritative 12s lifetime expires
  useEffect(() => {
    if (activePopups.length === 0) return;

    const interval = setInterval(() => {
      const now = Date.now();
      setActivePopups((prev) =>
        prev.filter((item) => now - item.eventTime < 12000)
      );
    }, 500);

    return () => clearInterval(interval);
  }, [activePopups.length]);

  if (activePopups.length === 0) {
    return null;
  }

  return (
    <div
      style={{
        position: "fixed",
        top: 80,
        right: 24,
        zIndex: 99999,
        maxWidth: 400,
        width: "90%",
      }}
    >
      {activePopups.map(({ alert: popup, eventTime }, idx) => (
        <div
          key={`${popup.id}-${eventTime}`}
          style={{
            position: idx === 0 ? "relative" : "absolute",
            top: 0,
            left: 0,
            right: 0,
            transform: `translateY(${idx * 14}px) scale(${1 - idx * 0.04})`,
            transformOrigin: "top center",
            zIndex: 100 - idx,
            opacity: idx > 3 ? 0 : 1 - idx * 0.08,
            pointerEvents: idx === 0 ? "auto" : "none",
            transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
            background: isDark
              ? "linear-gradient(135deg, rgba(15,23,42,0.95) 0%, rgba(30,10,25,0.95) 100%)"
              : "linear-gradient(135deg, rgba(255, 255, 255, 0.98) 0%, rgba(254, 242, 242, 0.98) 100%)",
            border: isDark ? "1px solid #ff4d4f" : "1px solid #ef4444",
            boxShadow: isDark
              ? "0 8px 32px rgba(255, 77, 79, 0.25)"
              : "0 8px 32px rgba(239, 68, 68, 0.18)",
            borderRadius: 14,
            padding: 18,
            color: isDark ? "#ffffff" : "#0f172a",
            backdropFilter: "blur(12px)",
            fontFamily: "Inter, sans-serif",
            animation: "fadeIn 0.25s ease-out",
          }}
        >
          {/* Header */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              marginBottom: 12,
              borderBottom: isDark
                ? "1px solid rgba(255, 77, 79, 0.25)"
                : "1px solid rgba(239, 68, 68, 0.25)",
              paddingBottom: 10,
            }}
          >
            <AlertTriangle size={20} color={isDark ? "#ff4d4f" : "#dc2626"} />
            <span
              style={{
                fontWeight: 800,
                fontSize: 14,
                letterSpacing: 0.5,
                color: isDark ? "#ff4d4f" : "#dc2626",
                textTransform: "uppercase",
              }}
            >
              CRITICAL: DF INTERSECTION ALERT
            </span>
          </div>

          {/* Body */}
          <div
            style={{
              fontSize: 13,
              lineHeight: 1.6,
              color: isDark ? "#e2e8f0" : "#334155",
            }}
          >
            <div
              style={{
                fontWeight: 600,
                marginBottom: 8,
                color: isDark ? "#ffffff" : "#0f172a",
              }}
            >
              {popup.title}
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "auto 1fr",
                gap: "6px 12px",
                fontFamily: "monospace",
                fontSize: 12,
                background: isDark
                  ? "rgba(0,0,0,0.35)"
                  : "rgba(241, 245, 249, 0.9)",
                padding: "10px 12px",
                borderRadius: 8,
                border: isDark
                  ? "1px solid rgba(255,255,255,0.08)"
                  : "1px solid rgba(203, 213, 225, 0.8)",
              }}
            >
              <span style={{ color: isDark ? "#94a3b8" : "#475569" }}>
                Severity:
              </span>
              <span
                style={{
                  color: isDark ? "#ff4d4f" : "#dc2626",
                  fontWeight: 700,
                }}
              >
                {popup.severity?.toUpperCase() || "CRITICAL"}
              </span>
              <span style={{ color: isDark ? "#94a3b8" : "#475569" }}>
                Latitude:
              </span>
              <span style={{ color: isDark ? "#00e5ff" : "#0284c7" }}>
                {typeof popup.location === "object" ? popup.location.lat : "-"}
              </span>
              <span style={{ color: isDark ? "#94a3b8" : "#475569" }}>
                Longitude:
              </span>
              <span style={{ color: isDark ? "#00e5ff" : "#0284c7" }}>
                {typeof popup.location === "object" ? popup.location.lon : "-"}
              </span>
              <span style={{ color: isDark ? "#94a3b8" : "#475569" }}>
                Timestamp:
              </span>
              <span style={{ color: isDark ? "#cbd5e1" : "#334155" }}>
                {popup.timestamp
                  ? new Date(popup.timestamp).toLocaleTimeString()
                  : "-"}
              </span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
