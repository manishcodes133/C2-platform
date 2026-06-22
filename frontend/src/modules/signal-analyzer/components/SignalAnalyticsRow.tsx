import React from "react";
import { useTheme } from "../../../context/ThemeContext";
import { MOCK_DETECTED_SIGNALS } from "./DetectedSignalsTable";
import { useSignalAnalytics } from "../hooks/useSignalAnalytics";
import BandUtilizationPanel from "./BandUtilizationPanel";
import TopActiveFrequenciesPanel from "./TopActiveFrequenciesPanel";
import SignalClassificationPanel from "./SignalClassificationPanel";
import IncidentsPanel from "./IncidentsPanel";
import SignalStatisticsPanel from "./SignalStatisticsPanel";

export default function SignalAnalyticsRow() {
  const { theme } = useTheme();
  const analytics = useSignalAnalytics(MOCK_DETECTED_SIGNALS);

  return (
    <div
      className="osa-analytics-row"
      style={{
        // Fallback inline styles — responsive overrides come from the
        // .osa-analytics-row CSS class injected in OperatorSignalAnalyzer.tsx
        gap: theme.spacing.lg,
        width: "100%",
        alignItems: "stretch",
      }}
    >
      <BandUtilizationPanel data={analytics.bandUtilization} />
      <TopActiveFrequenciesPanel data={analytics.topFrequencies} />
      <SignalClassificationPanel data={analytics.classification} />
      <IncidentsPanel data={analytics.incidents} />
      <SignalStatisticsPanel stats={analytics.stats} />
    </div>
  );
}
