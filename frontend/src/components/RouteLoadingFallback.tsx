/**
 * RouteLoadingFallback — a lightweight skeleton shown during lazy route loads.
 * Replaces blank screens with an animated shimmer effect.
 */
import { memo } from "react";
import { useTheme } from "../context/ThemeContext";

function RouteLoadingFallback() {
  const { theme } = useTheme();

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        gap: 16,
        padding: 24,
      }}
    >
      {/* Header skeleton */}
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div
          style={{
            width: 32,
            height: 32,
            borderRadius: 8,
            background: theme.colors.surfaceAlt,
            animation: "skeleton-pulse 1.5s ease-in-out infinite",
          }}
        />
        <div
          style={{
            width: 180,
            height: 16,
            borderRadius: 4,
            background: theme.colors.surfaceAlt,
            animation: "skeleton-pulse 1.5s ease-in-out infinite",
            animationDelay: "0.1s",
          }}
        />
      </div>

      {/* Content area skeleton */}
      <div style={{ flex: 1, display: "flex", gap: 16 }}>
        {/* Main content area */}
        <div
          style={{
            flex: 1,
            borderRadius: 8,
            background: theme.colors.surfaceAlt,
            animation: "skeleton-pulse 1.5s ease-in-out infinite",
            animationDelay: "0.2s",
          }}
        />
        {/* Side panel skeleton */}
        <div
          style={{
            width: 260,
            borderRadius: 8,
            background: theme.colors.surfaceAlt,
            animation: "skeleton-pulse 1.5s ease-in-out infinite",
            animationDelay: "0.3s",
          }}
        />
      </div>

      <style>{`
        @keyframes skeleton-pulse {
          0%, 100% { opacity: 0.4; }
          50% { opacity: 0.8; }
        }
      `}</style>
    </div>
  );
}

export default memo(RouteLoadingFallback);
