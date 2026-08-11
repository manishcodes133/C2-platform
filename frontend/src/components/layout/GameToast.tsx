import React from "react";
import toast from "react-hot-toast";
import {
  CheckCircle2,
  Pencil,
  Trash2,
  X,
} from "lucide-react";

type GameToastType = "save" | "edit" | "delete" | "error";

interface GameToastProps {
  type: GameToastType;
  title: string;
  message?: string;
  t: any;
}

const config = {
  save: {
    color: "#00FF9C",
    darkColor: "rgba(0, 255, 156, 0.16)",
    icon: CheckCircle2,
    label: "SAVE",
  },

  edit: {
    color: "#FFB020",
    darkColor: "rgba(255, 176, 32, 0.16)",
    icon: Pencil,
    label: "EDIT",
  },

  delete: {
    color: "#FF3B5C",
    darkColor: "rgba(255, 59, 92, 0.16)",
    icon: Trash2,
    label: "DELETE",
  },

  error: {
    color: "#FF3B5C",
    darkColor: "rgba(255, 59, 92, 0.16)",
    icon: X,
    label: "ERROR",
  },
};

export function GameToast({
  type,
  title,
  message,
  t,
}: GameToastProps) {
  const c = config[type];
  const Icon = c.icon;

  return (
    <div
      style={{
        position: "relative",
        width: "370px",
        minHeight: "82px",

        display: "flex",
        alignItems: "stretch",

        overflow: "hidden",

        background:
          "linear-gradient(135deg, rgba(18,25,32,.97), rgba(7,13,18,.97))",

        border: `1px solid ${c.color}55`,

        borderLeft: `3px solid ${c.color}`,

        clipPath:
          "polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 10px 100%, 0 calc(100% - 10px))",

        boxShadow: `
          0 10px 35px rgba(0,0,0,.45),
          0 0 0 1px rgba(255,255,255,.03) inset,
          0 0 18px ${c.color}22,
          0 0 45px ${c.color}12
        `,

        backdropFilter: "blur(18px)",
        WebkitBackdropFilter: "blur(18px)",

        color: "#fff",
        fontFamily: "Rajdhani, sans-serif",
      }}
    >
      {/* TOP SHINING EDGE */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: "1px",
          background: `linear-gradient(
            90deg,
            transparent,
            ${c.color},
            transparent
          )`,
          boxShadow: `0 0 8px ${c.color}`,
        }}
      />

      {/* BOTTOM SHINING EDGE */}
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 12,
          right: 12,
          height: "1px",
          background: `linear-gradient(
            90deg,
            transparent,
            ${c.color}88,
            transparent
          )`,
        }}
      />

      {/* GLOW PANEL */}
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          bottom: 0,
          width: "65px",
          background: `linear-gradient(
            90deg,
            ${c.darkColor},
            transparent
          )`,
          pointerEvents: "none",
        }}
      />

      {/* ICON */}
      <div
        style={{
          width: "68px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
        }}
      >
        <div
          style={{
            width: "38px",
            height: "38px",

            display: "flex",
            alignItems: "center",
            justifyContent: "center",

            border: `1px solid ${c.color}66`,

            background: `${c.color}12`,

            boxShadow: `
              0 0 12px ${c.color}22,
              inset 0 0 12px ${c.color}10
            `,

            clipPath:
              "polygon(20% 0, 100% 0, 100% 80%, 80% 100%, 0 100%, 0 20%)",
          }}
        >
          <Icon
            size={20}
            strokeWidth={2.2}
            color={c.color}
            style={{
              filter: `drop-shadow(0 0 5px ${c.color})`,
            }}
          />
        </div>
      </div>

      {/* CONTENT */}
      <div
        style={{
          flex: 1,
          padding: "13px 8px 13px 2px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          minWidth: 0,
        }}
      >
        {/* LABEL */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "7px",

            fontSize: "10px",
            fontWeight: 700,
            letterSpacing: "2px",

            color: c.color,

            textShadow: `0 0 8px ${c.color}66`,
          }}
        >
        
        </div>

        {/* TITLE */}
        <div
          style={{
            marginTop: "3px",

            fontSize: "17px",
            lineHeight: "20px",
            fontWeight: 700,

            letterSpacing: ".6px",

            color: "#F5FAFC",

            textShadow: "0 1px 10px rgba(0,0,0,.5)",

            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {title}
        </div>

        {/* MESSAGE */}
        {message && (
          <div
            style={{
              marginTop: "2px",

              fontSize: "12px",
              fontWeight: 500,

              color: "rgba(220,235,240,.65)",

              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {message}
          </div>
        )}
      </div>

      {/* CLOSE */}
      <button
        onClick={() => toast.dismiss(t.id)}
        style={{
          position: "absolute",
          top: "7px",
          right: "7px",

          width: "18px",
          height: "18px",

          border: "none",
          background: "transparent",

          color: "rgba(255,255,255,.35)",

          cursor: "pointer",

          display: "flex",
          alignItems: "center",
          justifyContent: "center",

          padding: 0,
        }}
      >
        <X size={13} />
      </button>
    </div>
  );
}