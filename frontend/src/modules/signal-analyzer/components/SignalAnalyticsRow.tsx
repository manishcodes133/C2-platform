import React from "react";
import { useTheme } from "../../../context/ThemeContext";
import type {
  BandUtilizationItem,
  TopFrequencyItem,
  ClassificationItem,
  IncidentItem,
  SignalStats,
} from "../hooks/useSignalAnalytics";
import BandUtilizationPanel from "./BandUtilizationPanel";
import TopActiveFrequenciesPanel from "./TopActiveFrequenciesPanel";
import SignalClassificationPanel from "./SignalClassificationPanel";
import IncidentsPanel from "./IncidentsPanel";
import SignalStatisticsPanel from "./SignalStatisticsPanel";

interface Props {
  bandUtilization: BandUtilizationItem[];
  topFrequencies: TopFrequencyItem[];
  classification: ClassificationItem[];
  incidents: IncidentItem[];
  stats: SignalStats;
}

export default function SignalAnalyticsRow({
  bandUtilization,
  topFrequencies,
  classification,
  incidents,
  stats,
}: Props) {
  const { theme } = useTheme();

  return (
    <div
      className="osa-analytics-row"
      style={{
        gap: theme.spacing.lg,
        width: "100%",
        alignItems: "stretch",
      }}
    >
      <BandUtilizationPanel data={bandUtilization} />
      <TopActiveFrequenciesPanel data={topFrequencies} />
      <SignalClassificationPanel data={classification} />
      <IncidentsPanel data={incidents} />
      <SignalStatisticsPanel stats={stats} />
    </div>
  );
}

