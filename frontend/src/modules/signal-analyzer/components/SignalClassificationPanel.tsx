import React, { useEffect, useRef } from "react";
import Card from "../../../components/ui/Card";
import { useTheme } from "../../../context/ThemeContext";
import type { ClassificationItem } from "../hooks/useSignalAnalytics";

interface Props {
  data: ClassificationItem[];
}

export default function SignalClassificationPanel({ data }: Props) {
  const { theme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Draw donut chart
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (!data || data.length === 0) return;

    const cx = w / 2;
    const cy = h / 2;
    const outerR = 60;
    const innerR = 38;

    let startAngle = -Math.PI / 2;

    for (const seg of data) {
      const endAngle = startAngle + (seg.pct / 100) * 2 * Math.PI;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, startAngle, endAngle);
      ctx.arc(cx, cy, innerR, endAngle, startAngle, true);
      ctx.closePath();
      ctx.fillStyle = seg.color;
      ctx.fill();
      startAngle = endAngle;
    }

    // Inner circle fill to punch hole
    ctx.beginPath();
    ctx.arc(cx, cy, innerR - 1, 0, 2 * Math.PI);
    ctx.fillStyle = "transparent";
    ctx.fill();
  }, [data]);

  return (
    <Card style={{ padding: "16px", height: "100%" }}>
      {/* Title */}
      <div style={{ marginBottom: 12 }}>
        <span
          style={{
            fontWeight: 800,
            fontSize: "0.95rem",
            color: theme.colors.primary,
            letterSpacing: "0.04em",
            textTransform: "uppercase",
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
        }}
      >
        {/* Donut canvas */}
        <div style={{ flexShrink: 0 }}>
          <canvas
            ref={canvasRef}
            width={140}
            height={140}
            style={{ display: "block" }}
          />
        </div>

        {/* Legend */}
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            gap: 6,
            minWidth: 0,
          }}
        >
          {data.map((item) => (
            <div
              key={item.label}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 7,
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
                  fontSize: "0.74rem",
                  color: theme.colors.textSecondary,
                  flex: 1,
                  minWidth: 0,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {item.label}
              </span>
              <span
                style={{
                  fontSize: "0.74rem",
                  fontWeight: 700,
                  color: theme.colors.textPrimary,
                  flexShrink: 0,
                }}
              >
                {item.count}
              </span>
              <span
                style={{
                  fontSize: "0.70rem",
                  color: theme.colors.textSecondary,
                  flexShrink: 0,
                  width: 32,
                  textAlign: "right",
                }}
              >
                {item.pct}%
              </span>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}
