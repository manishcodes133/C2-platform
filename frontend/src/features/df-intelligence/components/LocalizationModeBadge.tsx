import React from "react";
import { DFFusionMode } from "../services/dfIntelligenceApi";

interface LocalizationModeBadgeProps {
  mode: DFFusionMode;
  className?: string;
}

export const LocalizationModeBadge: React.FC<LocalizationModeBadgeProps> = ({ mode, className = "" }) => {
  let bg = "bg-gray-800 text-gray-400 border-gray-700";
  let dotBg = "bg-gray-400";
  let label: string = mode;

  switch (mode) {
    case "FUSED":
      bg = "bg-emerald-950/80 text-emerald-400 border-emerald-500/30";
      dotBg = "bg-emerald-400";
      label = "FUSED (AOA + TDOA)";
      break;
    case "AOA_ONLY":
      bg = "bg-blue-950/80 text-blue-400 border-blue-500/30";
      dotBg = "bg-blue-400";
      label = "AOA ONLY";
      break;
    case "TDOA_ONLY":
      bg = "bg-cyan-950/80 text-cyan-400 border-cyan-500/30";
      dotBg = "bg-cyan-400";
      label = "TDOA ONLY";
      break;
    case "INSUFFICIENT":
      bg = "bg-amber-950/80 text-amber-400 border-amber-500/30";
      dotBg = "bg-amber-400";
      label = "INSUFFICIENT";
      break;
    case "INVALID":
      bg = "bg-red-950/80 text-red-400 border-red-500/30";
      dotBg = "bg-red-400";
      label = "INVALID";
      break;
    default:
      break;
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold uppercase tracking-wider border shadow-sm ${bg} ${className}`}
    >
      <span className={`w-2 h-2 rounded-full ${dotBg} animate-pulse`} />
      {label}
    </span>
  );
};

export default LocalizationModeBadge;
