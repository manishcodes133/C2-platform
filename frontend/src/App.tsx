import { Suspense, lazy } from "react";
import { LicenseProvider, LicenseBoundary, useLicense } from "./context/LicenseContext";
import LicensePage from "./pages/LicensePage";
import { BrowserRouter, Routes, Route, Navigate, Outlet } from "react-router-dom";
import ProtectedRoute from "./routes/ProtectedRoute";
import { AuthProvider, useAuth } from "./context/AuthContext";
import AppLayoutRoute from "./components/layout/AppLayoutRoute";
import { Toaster } from "react-hot-toast";
import { GameToast } from "./components/layout/GameToast";

// ─── Lazy-loaded page components ─────────────────────────────────────────────

const LoginPage = lazy(() => import("./pages/LoginPage"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const DatabaseConfigurationPage = lazy(() => import("./pages/admin/DatabaseConfigurationPage"));
const AdminCommandCenterPage = lazy(() => import("./pages/admin/AdminCommandCenterPage"));
const UserManagement = lazy(() => import("./pages/admin/UserManagement"));
const AssetsManagementPage = lazy(() => import("./pages/admin/AssetsManagementPage"));
const OperatorUnifiedDashboardPage = lazy(() => import("./pages/operator/OperatorUnifiedDashboardPage"));
const OperatorCommandCenterPage = lazy(() => import("./pages/operator/OperatorCommandCenterPage"));
const OperatorMapPage = lazy(() => import("./pages/operator/OperatorMapPage"));
const OperatorAlertsPage = lazy(() => import("./pages/operator/OperatorAlertsPage"));
const OperatorSMSPage = lazy(() => import("./pages/operator/OperatorSMSPage"));
const OperatorTcpClientPage = lazy(() => import("./pages/operator/OperatorTcpClientPage"));
const OperatorSignalAnalyzerPage = lazy(() => import("./pages/operator/OperatorSignalAnalyzer"));
// ======================================================
// TEMPORARILY DISABLED - SIGNAL VIEW FEATURE
// Reason: Signal View is being disabled for testing.
// ======================================================
// const OperatorSignalView = lazy(() => import("./pages/operator/OperatorSignalView"));
// ======================================================
// END TEMPORARY DISABLE
// ======================================================
const ReportingCenterPage = lazy(() => import("./pages/ReportingCenterPage"));
const CrfsLivePage = lazy(() => import("./pages/CrfsLivePage"));
const JammerControlPage = lazy(() => import("./pages/JammerControlPage"));
const GeospatialSourcesPage = lazy(() => import("./pages/admin/GeospatialSourcesPage"));
const GeofenceManagementPage = lazy(() => import("./pages/admin/GeofenceManagementPage"));
const AlertManagementPage = lazy(() => import("./pages/admin/AlertManagementPage"));
const RulesListPage = lazy(() => import("./pages/admin/RulesListPage"));
const RuleBuilderPage = lazy(() => import("./pages/admin/RuleBuilderPage"));
const AuditLogsPage = lazy(() => import("./pages/admin/AuditLogsPage"));
const ElectricFencePage = lazy(() => import("./pages/operator/ElectricFencePage"));
const TelecomIntelligencePage = lazy(() => import("./pages/TelecomIntelligencePage"));
const DFIntelligencePage = lazy(() => import("./pages/operator/DFIntelligencePage"));
// const DeviceSelectorPage = lazy(() => import("./pages/operator/DeviceSelectorPage"));
const VehicleTrackingPage = lazy(() => import("./pages/operator/VehicleTrackingPage"));
const AntiDronePage = lazy(() => import("./pages/operator/AntiDronePage"));
const TacticalRadarPage = lazy(() => import("./pages/operator/TacticalRadarPage"));
const JammerPage = lazy(() => import("./pages/operator/JammerPage"));
const RadarScreen = lazy(() => import("./pages/operator/screens/RadarScreen"));
const MapScreen = lazy(() => import("./pages/operator/screens/MapScreen"));
const EventsScreen = lazy(() => import("./pages/operator/screens/EventsScreen"));
const ThreatScreen = lazy(() => import("./pages/operator/screens/ThreatScreen"));
const ForbiddenPage = lazy(() => import("./pages/ForbiddenPage"));
const VMSWorkspaceLayout = lazy(() => import("./modules/vms/layouts/VMSWorkspaceLayout"));
const VMSDiagnosticsPage = lazy(() => import("./modules/vms/pages/VMSDiagnosticsPage"));
const PIDSWorkspacePage = lazy(() => import("./modules/pids/pages/PIDSWorkspacePage"));
const FloodlightPage = lazy(() => import("./pages/operator/FloodlightPage"));
const AccessControlPage = lazy(() => import("./pages/operator/AccessControlPage"));
const IntelliSearchPage = lazy(() => import("./features/intelli-search/pages/IntelliSearchPage"));
const AlertOverviewDashboard = lazy(
  () => import("./features/alertPanel/pages/AlertOverviewDashboard")
);
const AlertDashboard = lazy(() => import("./features/alertPanel/pages/AlertDashboard"));
const ReportingDashboard = lazy(
  () => import("./features/reporting/pages/ReportingDashboard")
);
const CreateReportPage = lazy(
  () => import("./features/reporting/pages/CreateReportPage")
);
const ReportPreviewPage = lazy(
  () => import("./features/reporting/pages/ReportPreviewPage")
);
const ReportSuccessPage = lazy(
  () => import("./features/reporting/pages/ReportSuccessPage")
);

// ─── Fallbacks ───────────────────────────────────────────────────────────────

function RouteFallback() {
  return <div style={{ minHeight: "100vh", background: "#071120" }} />;
}

function FallbackRedirect() {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role === "ADMIN") {
    return <Navigate to="/admin" replace />;
  }

  if ((user.role as string) === "OPERATOR2") {
    return <Navigate to="/operator2/dashboard" replace />;
  }
  if ((user.role as string) === "OPERATOR") {
    return <Navigate to="/operator/map" replace />;
  }

  if (user.role === "SUPERVISOR") {
    return <Navigate to="/operator/df-intelligence" replace />;
  }

  return <Navigate to="/operator/map" replace />;
}

// ─── Global listeners ────────────────────────────────────────────────────────

import { useAlertSocket } from "./features/alertPanel/hooks/useAlertSocket";

function ActiveAlertSocketListener() {
  useAlertSocket();
  return null;
}

function GlobalAlertSocketListener() {
  const { canFeature } = useLicense();
  return canFeature("alerts") ? <ActiveAlertSocketListener /> : null;
}
import MapPopupHost from "./features/mapPopup/components/MapPopupHost";

// ─── App ─────────────────────────────────────────────────────────────────────

export default function App() {
  return (
    <AuthProvider>
      <LicenseProvider>
      <BrowserRouter>
        <GlobalAlertSocketListener />
        <MapPopupHost />
          {/* Toast notifications — available on every route */}
      <Toaster
  position="top-right"
  gutter={14}
  containerStyle={{
    top: 24,
    right: 24,
  }}
/>

        <Suspense fallback={null}></Suspense>

        <Suspense fallback={<RouteFallback />}>
          <LicenseBoundary><Routes>
            <Route path="/license" element={<LicensePage />} />
            {/* ── Public routes (no layout) ── */}
            <Route path="/" element={<Navigate to="/login" replace />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forbidden" element={<ForbiddenPage />} />

            {/* ── Multi-monitor dedicated screens (no layout, no auth) ── */}
            <Route path="/screen/radar" element={<RadarScreen />} />
            <Route path="/screen/map" element={<MapScreen />} />
            <Route path="/screen/events" element={<EventsScreen />} />
            <Route path="/screen/threat" element={<ThreatScreen />} />

            {/* ── Full-screen modules (no AppLayout — self-contained) ── */}

            {/* ── Layout routes — AppLayout stays mounted, only content swaps ── */}
            <Route element={<AppLayoutRoute />}>
              {/* Admin routes */}
              <Route path="/admin/license" element={<ProtectedRoute requiredRoles={["ADMIN"]}><LicensePage /></ProtectedRoute>} />
              <Route path="/admin/database" element={<ProtectedRoute requiredRoles={["ADMIN"]}><DatabaseConfigurationPage /></ProtectedRoute>} />
              <Route
                path="/admin"
                element={
                  <ProtectedRoute requiredRoles={["ADMIN"]}>
                    <Navigate to="/admin/command-center" replace />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/command-center"
                element={
                  <ProtectedRoute requiredRoles={["ADMIN"]}>
                    <AdminCommandCenterPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/overview"
                element={
                  <ProtectedRoute requiredRoles={["ADMIN"]}>
                    <AdminDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/users"
                element={
                  <ProtectedRoute requiredRoles={["ADMIN"]}>
                    <UserManagement />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/assets"
                element={
                  <ProtectedRoute requiredRoles={["ADMIN"]}>
                    <AssetsManagementPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/geospatial"
                element={
                  <ProtectedRoute requiredRoles={["ADMIN"]}>
                    <GeospatialSourcesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/geofences"
                element={
                  <ProtectedRoute requiredRoles={["ADMIN"]}>
                    <GeofenceManagementPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/alert-management"
                element={
                  <ProtectedRoute requiredRoles={["ADMIN"]}>
                    <AlertManagementPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/rules"
                element={
                  <ProtectedRoute requiredRoles={["ADMIN"]}>
                    <RulesListPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/audit-logs"
                element={
                  <ProtectedRoute requiredRoles={["ADMIN"]}>
                    <AuditLogsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/rule-builder"
                element={
                  <ProtectedRoute requiredRoles={["ADMIN"]}>
                    <RuleBuilderPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/rule-builder/:ruleId"
                element={
                  <ProtectedRoute requiredRoles={["ADMIN"]}>
                    <RuleBuilderPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/alerts"
                element={
                  <ProtectedRoute requiredRoles={["ADMIN"]}>
                    <AlertDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/reporting"
                element={
                  <ProtectedRoute requiredRoles={["ADMIN"]}>
                    <ReportingDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/reporting/create"
                element={
                  <ProtectedRoute requiredRoles={["ADMIN"]}>
                    <CreateReportPage />
                  </ProtectedRoute>
                }
              />

              {/* Unified Single-Page VMS Workspace */}
              <Route
                path="/vms"
                element={
                  <ProtectedRoute requiredRoles={["ADMIN", "OPERATOR"]}>
                    <VMSWorkspaceLayout />
                  </ProtectedRoute>
                }
              />
              {/* Legacy VMS route redirects */}
              <Route path="/vms/dashboard" element={<Navigate to="/vms" replace />} />
              <Route path="/vms/playback" element={<Navigate to="/vms?mode=playback" replace />} />
              <Route path="/vms/bookmarks" element={<Navigate to="/vms?mode=bookmarks" replace />} />
              <Route
                path="/vms/diagnostics"
                element={
                  <ProtectedRoute requiredRoles={["ADMIN"]}>
                    <VMSDiagnosticsPage />
                  </ProtectedRoute>
                }
              />

              {/* PIDS */}
              <Route
                path="/pids"
                element={
                  <ProtectedRoute requiredRoles={["ADMIN", "OPERATOR", "OPERATOR2", "SUPERVISOR"]}>
                    <PIDSWorkspacePage />
                  </ProtectedRoute>
                }
              />

              {/* Operator routes */}
              <Route
                path="/operator"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2"]}>
                    <Navigate to="/operator/map" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/operator/command-center"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2"]}>
                    <OperatorCommandCenterPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/operator/dashboard"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2"]}>
                    <AlertOverviewDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/operator/simulation"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2"]}>
                    <OperatorUnifiedDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/operator/sms"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2"]}>
                    <OperatorSMSPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/operator/interception"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2"]}>
                    <Navigate to="/operator/command-center?section=interception" replace />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/operator/map"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2", "SUPERVISOR"]}>
                    <OperatorMapPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/operator/electric-fence"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2"]}>
                    <ElectricFencePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/operator/floodlight"
                element={
                  <ProtectedRoute requiredRoles={["ADMIN", "OPERATOR", "OPERATOR2", "SUPERVISOR"]}>
                    <FloodlightPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/floodlight"
                element={<Navigate to="/operator/floodlight" replace />}
              />
              <Route
                path="/operator/access-control"
                element={
                  <ProtectedRoute requiredRoles={["ADMIN", "OPERATOR", "OPERATOR2", "SUPERVISOR"]}>
                    <AccessControlPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/operator/intelli-search"
                element={
                  <ProtectedRoute requiredRoles={["ADMIN", "OPERATOR", "OPERATOR2", "SUPERVISOR"]}>
                    <IntelliSearchPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/operator/alerts"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2", "SUPERVISOR"]}>
                    <AlertDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/operator/tcp-client"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2", "SUPERVISOR"]}>
                    <OperatorTcpClientPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/operator/signal-analyzer"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2", "SUPERVISOR"]}>
                    <OperatorSignalAnalyzerPage />
                  </ProtectedRoute>
                }
              />
              {/* ======================================================
              // TEMPORARILY DISABLED - SIGNAL VIEW FEATURE
              // Reason: Signal View is being disabled for testing.
              // ====================================================== */}
              {/* <Route
                path="/operator/signal-view"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2", "SUPERVISOR"]}>
                    <OperatorSignalView />
                  </ProtectedRoute>
                }
              /> */}
              {/* ======================================================
              // END TEMPORARY DISABLE
              // ====================================================== */}
              <Route
                path="/operator/simulation-testing"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2", "SUPERVISOR"]}>
                    <Navigate to="/operator/command-center?section=validation" replace />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/operator/tcpclient"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2", "SUPERVISOR"]}>
                    <Navigate to="/operator/tcp-client" replace />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/reports"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2", "SUPERVISOR"]}>
                    <ReportingCenterPage initialSection="reports" allowPlanning={false} />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/planning"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2", "SUPERVISOR"]}>
                    <ReportingCenterPage initialSection="planning" allowPlanning={true} />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/crfs/live"
                element={
                  <ProtectedRoute requiredPermission="crfs:read">
                    <CrfsLivePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/jammer/control"
                element={
                  <ProtectedRoute requiredPermission="jammer:write">
                    <JammerControlPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/cellular/interception"
                element={
                  <ProtectedRoute requiredPermission="crfs:read">
                    <TelecomIntelligencePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/telecom/intelligence"
                element={
                  <ProtectedRoute requiredPermission="crfs:read">
                    <TelecomIntelligencePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/operator/df-intelligence"
                element={
                  <ProtectedRoute requiredPermission="crfs:read">
                    <DFIntelligencePage />
                  </ProtectedRoute>
                }
              />
              {/* <Route
                path="/operator/decodio/device-selector"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2", "SUPERVISOR"]}>
                    <DeviceSelectorPage />
                  </ProtectedRoute>
                }
              /> */}
              <Route
                path="/operator/vehicle-tracking"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2", "SUPERVISOR"]}>
                    <VehicleTrackingPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/operator/radar"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2", "SUPERVISOR"]}>
                    <AntiDronePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/operator/jammer"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2", "SUPERVISOR"]}>
                    <JammerPage />
                  </ProtectedRoute>
                }
              />

              {/* Reporting */}
              <Route
                path="/operator/reporting"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2", "SUPERVISOR"]}>
                    <ReportingDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/operator/reporting/create"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2", "SUPERVISOR"]}>
                    <CreateReportPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/operator/reporting/preview"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2", "SUPERVISOR"]}>
                    <ReportPreviewPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/operator/reporting/success"
                element={
                  <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2", "SUPERVISOR"]}>
                    <ReportSuccessPage />
                  </ProtectedRoute>
                }
              />

              {/* Legacy redirects */}
              <Route path="/operator/anti-drone" element={<Navigate to="/operator/radar" replace />} />
              <Route path="/operator/tactical-radar" element={<Navigate to="/operator/radar" replace />} />
              <Route path="/operator/tracking" element={<Navigate to="/operator/radar" replace />} />
              <Route path="/operator/fusion" element={<Navigate to="/operator/radar" replace />} />
            </Route>

            {/* Catch-all */}
            <Route path="*" element={<FallbackRedirect />} />
          </Routes></LicenseBoundary>
        </Suspense>
      </BrowserRouter>
      </LicenseProvider>
    </AuthProvider>
  );
}
