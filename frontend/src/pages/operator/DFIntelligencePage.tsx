import React from "react";
import AppLayout from "../../components/layout/AppLayout";
import PageContainer from "../../components/layout/PageContainer";
import DFIntelligenceDashboard from "../../features/df-intelligence/DFIntelligencePage";

const DF_BG = "#04080f";

export default function DFIntelligencePage() {
  return (
    <AppLayout>
      <PageContainer title="DF Intelligence">
        <div style={{
          margin: "-24px", padding: 0,
          background: DF_BG,
          height: "calc(100% + 48px)",
          overflow: "hidden",
          display: "flex", flexDirection: "column",
        }}>
          <DFIntelligenceDashboard />
        </div>
      </PageContainer>
    </AppLayout>
  );
}
