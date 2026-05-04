import AppLayout from "../../components/layout/AppLayout";
import PageContainer from "../../components/layout/PageContainer";
import VehicleTrackingDashboard from "../../features/vehicle-tracking/VehicleTrackingDashboard";
import { useTheme } from "../../context/ThemeContext";

export default function VehicleTrackingPage() {
  const { theme } = useTheme();

  return (
    <AppLayout>
      <PageContainer title="Vehicle Tracking">
        <div style={{
          margin: "-24px",
          padding: 0,
          background: theme.colors.background,
          height: "calc(100% + 48px)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}>
          <VehicleTrackingDashboard />
        </div>
      </PageContainer>
    </AppLayout>
  );
}
