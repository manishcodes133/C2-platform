import React from "react";
import AppLayout from "../../components/layout/AppLayout";
import PageContainer from "../../components/layout/PageContainer";
import FusionDashboard from "../../features/fusion/FusionDashboard";

export default function FusionPage() {
  return (
    <AppLayout>
      <PageContainer title="C2 Fusion System">
        <FusionDashboard />
      </PageContainer>
    </AppLayout>
  );
}
