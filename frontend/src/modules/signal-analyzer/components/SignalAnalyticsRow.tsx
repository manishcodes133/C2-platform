import AdjustablePanel from "./AdjustablePanel";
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
        gap: "12px",
        width: "100%",
        alignItems: "stretch",
      }}
    >
      <AdjustablePanel title="Band Utilization"><BandUtilizationPanel data={bandUtilization} /></AdjustablePanel>
      <AdjustablePanel title="Top Active Frequencies"><TopActiveFrequenciesPanel data={topFrequencies} /></AdjustablePanel>
      <AdjustablePanel title="Signal Classification"><SignalClassificationPanel data={classification} /></AdjustablePanel>
      <AdjustablePanel title="Incidents"><IncidentsPanel data={incidents} /></AdjustablePanel>
      <AdjustablePanel title="Signal Statistics"><SignalStatisticsPanel stats={stats} /></AdjustablePanel>
    </div>
  );
}

