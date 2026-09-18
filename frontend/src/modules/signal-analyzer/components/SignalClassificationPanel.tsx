import React, { useEffect, useRef, useState, useMemo } from "react";
import Card from "../../../components/ui/Card";
import { useTheme } from "../../../context/ThemeContext";
import type { ClassificationItem } from "../hooks/useSignalAnalytics";

interface Props {
  data: ClassificationItem[];
}

export default function SignalClassificationPanel({ data }: Props) {
  const { theme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  const [mousePos, setMousePos] = useState<{ x: number; y: number } | null>(null);

  // Total count across all items for accurate angle calculation
  const totalCount = useMemo(() => {
    if (!data || data.length === 0) return 0;
    return data.reduce((acc, item) => acc + item.count, 0);
  }, [data]);

  // Draw donut chart with highlight for hovered slice
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (!data || data.length === 0 || totalCount === 0) return;

    const cx = w / 2;
    const cy = h / 2;
    const baseOuterR = 60;
    const innerR = 38;

    let startAngle = -Math.PI / 2;

    for (const seg of data) {
      const angleSpan = (seg.count / totalCount) * 2 * Math.PI;
      const endAngle = startAngle + angleSpan;
      const isHovered = seg.label === hoveredLabel;
      const outerR = isHovered ? baseOuterR + 4 : baseOuterR;

      ctx.beginPath();
      ctx.arc(cx, cy, outerR, startAngle, endAngle);
      ctx.arc(cx, cy, innerR, endAngle, startAngle, true);
      ctx.closePath();
      ctx.fillStyle = seg.color;
      ctx.fill();

      if (isHovered) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#ffffff";
        ctx.stroke();
      }

      startAngle = endAngle;
    }

    // Punch inner hole
    ctx.beginPath();
    ctx.arc(cx, cy, innerR - 1, 0, 2 * Math.PI);
    ctx.fillStyle = "transparent";
    ctx.fill();
  }, [data, totalCount, hoveredLabel]);

  // Canvas mousemove handler for slice hit testing & mouse tracking
  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    setMousePos({ x: e.clientX, y: e.clientY });

    const canvas = canvasRef.current;
    if (!canvas || !data || data.length === 0 || totalCount === 0) return;
    const rect = canvas.getBoundingClientRect();
    const mouseX = (e.clientX - rect.left) * (canvas.width / rect.width);
    const mouseY = (e.clientY - rect.top) * (canvas.height / rect.height);

    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const dx = mouseX - cx;
    const dy = mouseY - cy;
    const dist = Math.hypot(dx, dy);

    if (dist < 34 || dist > 68) {
      setHoveredLabel(null);
      return;
    }

    let angle = Math.atan2(dy, dx);
    if (angle < -Math.PI / 2) {
      angle += 2 * Math.PI;
    }

    let currentStart = -Math.PI / 2;
    let found: string | null = null;

    for (const seg of data) {
      const span = (seg.count / totalCount) * 2 * Math.PI;
      const currentEnd = currentStart + span;
      if (angle >= currentStart && angle < currentEnd) {
        found = seg.label;
        break;
      }
      currentStart = currentEnd;
    }

    setHoveredLabel(found);
  };

  const handleCanvasMouseLeave = () => {
    setHoveredLabel(null);
    setMousePos(null);
  };

  const handleContainerMouseLeave = () => {
    setHoveredLabel(null);
    setMousePos(null);
  };

  // Find active hovered classification item
  const activeItem = useMemo(() => {
    if (!hoveredLabel || !data) return null;
    return data.find((item) => item.label === hoveredLabel) || null;
  }, [hoveredLabel, data]);

  // Compute floating tooltip coordinates with viewport boundary collision checks
  const tooltipCoords = useMemo(() => {
    if (!mousePos) return null;

    const tooltipWidth = 100;
    const tooltipHeight = 52;
    const windowWidth = typeof window !== "undefined" ? window.innerWidth : 1920;
    const windowHeight = typeof window !== "undefined" ? window.innerHeight : 1080;

    let left = mousePos.x + 14;
    let top = mousePos.y + 14;

    // Flip to left if near right edge
    if (left + tooltipWidth > windowWidth - 12) {
      left = mousePos.x - tooltipWidth - 14;
    }

    // Flip to top if near bottom edge
    if (top + tooltipHeight > windowHeight - 12) {
      top = mousePos.y - tooltipHeight - 14;
    }

    // Prevent top/left clipping
    if (left < 10) left = 10;
    if (top < 10) top = 10;

    return { left, top };
  }, [mousePos]);

  return (
    <Card style={{ height: "100%", position: "relative" }}>
      <div
        ref={containerRef}
        onMouseLeave={handleContainerMouseLeave}
        style={{ height: "100%", display: "flex", flexDirection: "column" }}
      >
        {/* Title */}
        <div style={{ marginBottom: 12 }}>
          <span
            style={{
              fontWeight: 600,
              fontSize: "15px",
              color: theme.colors.primary,
              fontFamily: theme.typography.fontFamily,
              letterSpacing: "0.8px",
              textTransform: "uppercase" as const,
            }}
          >
            Signal Classification
          </span>
        </div>

        {/* Content: donut + legend */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 16,
            flex: 1,
          }}
        >
          {/* Donut canvas */}
          <div style={{ flexShrink: 0, position: "relative" }}>
            <canvas
              ref={canvasRef}
              width={140}
              height={140}
              onMouseMove={handleCanvasMouseMove}
              onMouseLeave={handleCanvasMouseLeave}
              style={{ display: "block", cursor: "pointer" }}
            />
          </div>

          {/* Legend */}
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              gap: 4,
              minWidth: 0,
            }}
          >
            {data.map((item, index) => {
              const isHovered = item.label === hoveredLabel;
              return (
                <div
                  key={`${item.label}-${index}`}
                  onMouseEnter={(e) => {
                    setHoveredLabel(item.label);
                    setMousePos({ x: e.clientX, y: e.clientY });
                  }}
                  onMouseMove={(e) => {
                    setMousePos({ x: e.clientX, y: e.clientY });
                  }}
                  onMouseLeave={() => {
                    setHoveredLabel(null);
                    setMousePos(null);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 7,
                    padding: "3px 6px",
                    borderRadius: "4px",
                    background: isHovered ? "rgba(255, 255, 255, 0.08)" : "transparent",
                    transition: "background 0.15s ease",
                    cursor: "pointer",
                  }}
                >
                  {/* Dot */}
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: "50%",
                      background: item.color,
                      flexShrink: 0,
                    }}
                  />
                  <span
                    style={{
                      fontSize: "11px",
                      color: isHovered ? theme.colors.textPrimary : theme.colors.textSecondary,
                      fontWeight: isHovered ? 600 : 400,
                      flex: 1,
                      minWidth: 0,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      fontFamily: theme.typography.fontFamily,
                    }}
                  >
                    {item.label}
                  </span>
                  <span
                    style={{
                      fontSize: "11px",
                      fontWeight: 700,
                      color: theme.colors.textPrimary,
                      flexShrink: 0,
                      fontFamily: "monospace",
                    }}
                  >
                    {item.count}
                  </span>
                  <span
                    style={{
                      fontSize: "11px",
                      color: theme.colors.textSecondary,
                      flexShrink: 0,
                      width: 32,
                      textAlign: "right",
                      fontFamily: "monospace",
                    }}
                  >
                    {item.pct}%
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Dynamic Cursor-Following Tooltip */}
        {activeItem && tooltipCoords && (
          <div
            style={{
              position: "fixed",
              left: `${tooltipCoords.left}px`,
              top: `${tooltipCoords.top}px`,
              minWidth: "90px",
              padding: "6px 10px",
              zIndex: 99999,
              background: "#0f172a",
              border: `1px solid ${activeItem.color || theme.colors.border}`,
              borderRadius: "8px",
              boxShadow: `0 8px 20px -4px rgba(0, 0, 0, 0.75), 0 0 12px ${activeItem.color}33`,
              boxSizing: "border-box",
              display: "flex",
              flexDirection: "column",
              gap: "2px",
              backdropFilter: "blur(12px)",
              pointerEvents: "none",
            }}
          >
            <div
              style={{
                fontWeight: 700,
                fontSize: "11px",
                color: activeItem.color || theme.colors.primary,
                letterSpacing: "0.5px",
                textTransform: "uppercase",
              }}
            >
              {activeItem.label}
            </div>
            <div
              style={{
                fontSize: "15px",
                fontWeight: 800,
                color: "#f8fafc",
                fontFamily: "monospace",
              }}
            >
              {activeItem.pct}%
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
