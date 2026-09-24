import React from "react";
import { CheckCircle, AlertTriangle, XCircle, Clock, Slash, HelpCircle } from "lucide-react";

export type ClockSyncStatusType =
  | "SYNCED"
  | "DEGRADED"
  | "UNSYNCED"
  | "UNKNOWN"
  | "STALE"
  | "INVALID"
  | string;

interface ClockSyncStatusBadgeProps {
  status: ClockSyncStatusType;
  showIcon?: boolean;
  className?: string;
  size?: "sm" | "md" | "lg";
}

export const ClockSyncStatusBadge: React.FC<ClockSyncStatusBadgeProps> = ({
  status,
  showIcon = true,
  className = "",
  size = "md",
}) => {
  const normStatus = (status || "UNKNOWN").toUpperCase();

  const getBadgeConfig = () => {
    switch (normStatus) {
      case "SYNCED":
        return {
          label: "SYNCED",
          icon: <CheckCircle className={size === "sm" ? "w-3 h-3" : "w-3.5 h-3.5"} />,
          bg: "bg-emerald-500/15 border-emerald-500/30 text-emerald-400",
          dot: "bg-emerald-400",
          title: "Clock synchronized within acceptable uncertainty limits (< 50 ns)",
        };
      case "DEGRADED":
        return {
          label: "DEGRADED",
          icon: <AlertTriangle className={size === "sm" ? "w-3 h-3" : "w-3.5 h-3.5"} />,
          bg: "bg-amber-500/15 border-amber-500/30 text-amber-400",
          dot: "bg-amber-400",
          title: "Clock synchronized with elevated uncertainty or approaching maximum sync age",
        };
      case "STALE":
        return {
          label: "STALE",
          icon: <Clock className={size === "sm" ? "w-3 h-3" : "w-3.5 h-3.5"} />,
          bg: "bg-orange-500/15 border-orange-500/30 text-orange-400",
          dot: "bg-orange-400",
          title: "Synchronization metadata expired (valid_until passed or age > MAX_SYNC_AGE)",
        };
      case "UNSYNCED":
        return {
          label: "UNSYNCED",
          icon: <XCircle className={size === "sm" ? "w-3 h-3" : "w-3.5 h-3.5"} />,
          bg: "bg-rose-500/15 border-rose-500/30 text-rose-400",
          dot: "bg-rose-400",
          title: "Receiver clock is not synchronized with the reference time baseline",
        };
      case "INVALID":
        return {
          label: "INVALID",
          icon: <Slash className={size === "sm" ? "w-3 h-3" : "w-3.5 h-3.5"} />,
          bg: "bg-red-950/40 border-red-500/40 text-red-300",
          dot: "bg-red-400",
          title: "Clock synchronization data is numerically invalid, negative, or corrupted",
        };
      case "UNKNOWN":
      default:
        return {
          label: normStatus || "UNKNOWN",
          icon: <HelpCircle className={size === "sm" ? "w-3 h-3" : "w-3.5 h-3.5"} />,
          bg: "bg-slate-700/30 border-slate-600/40 text-slate-300",
          dot: "bg-slate-400",
          title: "Clock synchronization state could not be established from available records",
        };
    }
  };

  const config = getBadgeConfig();
  const sizeClasses =
    size === "sm"
      ? "text-[10px] px-1.5 py-0.5 gap-1"
      : size === "lg"
      ? "text-xs px-2.5 py-1 gap-1.5 font-semibold"
      : "text-[11px] px-2 py-0.5 gap-1.5 font-medium";

  return (
    <span
      className={`inline-flex items-center rounded-md border font-mono uppercase tracking-wider ${config.bg} ${sizeClasses} ${className}`}
      title={config.title}
    >
      {showIcon ? config.icon : <span className={`w-1.5 h-1.5 rounded-full ${config.dot}`} />}
      <span>{config.label}</span>
    </span>
  );
};
