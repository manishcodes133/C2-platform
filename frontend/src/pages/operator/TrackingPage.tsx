import React from "react";
import AppLayout from "../../components/layout/AppLayout";
import PageContainer from "../../components/layout/PageContainer";
import TrackingDashboard from "../../features/tracking/TrackingDashboard";

export default function TrackingPage() {
  return (
    <AppLayout>
      <PageContainer title="Tracking Intelligence">
        <TrackingDashboard />
      </PageContainer>
    </AppLayout>
  );
}
