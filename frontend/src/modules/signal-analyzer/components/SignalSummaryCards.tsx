import { useMemo } from "react";
import { Cpu, AlertTriangle, Airplay, Wifi, Radio, Satellite, Activity, Zap } from "lucide-react";
import SummaryCard from "./SummaryCard";
import type { SignalSummary, SignalSummaryItem } from "../types/signalAnalyzer.types";

const CARD_CONFIGS = [
  {
    key: "knownSignals",
    label: "Known Signals",
    icon: Activity,
    accent: "#22d3ee",
    gradient: "linear-gradient(135deg, rgba(34,211,238,0.18), rgba(34,211,238,0.05))",
    glowColor: "rgba(34,211,238,0.28)",
  },
  {
    key: "unknownSignals",
    label: "Unknown Signals",
    icon: AlertTriangle,
    accent: "#f97316",
    gradient: "linear-gradient(135deg, rgba(249,115,22,0.18), rgba(249,115,22,0.05))",
    glowColor: "rgba(249,115,22,0.28)",
  },
  {
    key: "droneSignals",
    label: "Drone Signals",
    icon: Airplay,
    accent: "#a855f7",
    gradient: "linear-gradient(135deg, rgba(168,85,247,0.18), rgba(168,85,247,0.05))",
    glowColor: "rgba(168,85,247,0.28)",
  },
  {
    key: "pmrUsage",
    label: "PMR Radio Usage",
    icon: Radio,
    accent: "#f43f5e",
    gradient: "linear-gradient(135deg, rgba(244,63,94,0.18), rgba(244,63,94,0.05))",
    glowColor: "rgba(244,63,94,0.28)",
  },
  {
    key: "tetraSignals",
    label: "TETRA Signals",
    icon: Satellite,
    accent: "#22c55e",
    gradient: "linear-gradient(135deg, rgba(34,197,94,0.18), rgba(34,197,94,0.05))",
    glowColor: "rgba(34,197,94,0.28)",
  },
  {
    key: "loraSignals",
    label: "LoRa / LoRaWAN",
    icon: Wifi,
    accent: "#38bdf8",
    gradient: "linear-gradient(135deg, rgba(56,189,248,0.18), rgba(56,189,248,0.05))",
    glowColor: "rgba(56,189,248,0.28)",
  },
  {
    key: "hfSignals",
    label: "HF Communications",
    icon: Cpu,
    accent: "#facc15",
    gradient: "linear-gradient(135deg, rgba(250,204,21,0.18), rgba(250,204,21,0.05))",
    glowColor: "rgba(250,204,21,0.28)",
  },
  {
    key: "totalDetections",
    label: "Total Detections",
    icon: Zap,
    accent: "#38bdf8",
    gradient: "linear-gradient(135deg, rgba(56,189,248,0.18), rgba(56,189,248,0.05))",
    glowColor: "rgba(56,189,248,0.28)",
  },
];

export default function SignalSummaryCards({ summary }: { summary: SignalSummary }) {
  const cards = useMemo(() => {
    return CARD_CONFIGS.map((config) => {
      const value = summary[config.key as keyof SignalSummary] as number;
      const trendMap: Record<string, string> = {
        knownSignals: "+12%",
        unknownSignals: "+8%",
        droneSignals: "+5%",
        pmrUsage: "-3%",
        tetraSignals: "+7%",
        loraSignals: "+2%",
        hfSignals: "+9%",
        totalDetections: "+11%",
      };
      const trendPositiveMap: Record<string, boolean> = {
        knownSignals: true,
        unknownSignals: true,
        droneSignals: true,
        pmrUsage: false,
        tetraSignals: true,
        loraSignals: true,
        hfSignals: true,
        totalDetections: true,
      };

      return {
        ...config,
        value,
        trend: trendMap[config.key],
        trendPositive: trendPositiveMap[config.key],
      } as SignalSummaryItem;
    });
  }, [summary]);

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
        gap: 16,
      }}
    >
      {cards.map((card) => (
        <SummaryCard key={card.label} {...card} />
      ))}
    </div>
  );
}
