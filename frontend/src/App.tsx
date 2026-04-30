// import { Suspense, lazy } from "react";
// import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
// import ProtectedRoute from "./routes/ProtectedRoute";
// import { AuthProvider, useAuth } from "./context/AuthContext";
// const LoginPage = lazy(() => import("./pages/LoginPage"));
// const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
// const AdminCommandCenterPage = lazy(() => import("./pages/admin/AdminCommandCenterPage"));
// const UserManagement = lazy(() => import("./pages/admin/UserManagement"));
// const AssetsManagementPage = lazy(() => import("./pages/admin/AssetsManagementPage"));
// const OperatorUnifiedDashboardPage = lazy(() => import("./pages/operator/OperatorUnifiedDashboardPage"));
// const OperatorCommandCenterPage = lazy(() => import("./pages/operator/OperatorCommandCenterPage"));
// const OperatorMapPage = lazy(() => import("./pages/operator/OperatorMapPage"));
// const OperatorAlertsPage = lazy(() => import("./pages/operator/OperatorAlertsPage"));
// const OperatorSMSPage = lazy(() => import("./pages/operator/OperatorSMSPage"));
// const OperatorTcpClientPage = lazy(() => import("./pages/operator/OperatorTcpClientPage"));
// const OperatorSignalAnalyzerPage = lazy(() => import("./pages/operator/OperatorSignalAnalyzer"));
// const ReportingCenterPage = lazy(() => import("./pages/ReportingCenterPage"));
// const CrfsLivePage = lazy(() => import("./pages/CrfsLivePage"));
// const JammerControlPage = lazy(() => import("./pages/JammerControlPage"));
// const GeospatialSourcesPage = lazy(() => import("./pages/admin/GeospatialSourcesPage"));
// const TelecomIntelligencePage = lazy(() => import("./pages/TelecomIntelligencePage"));
// const DFIntelligencePage = lazy(() => import("./pages/operator/DFIntelligencePage"));
// const DeviceSelectorPage = lazy(() => import("./pages/operator/DeviceSelectorPage"));
// const ForbiddenPage = lazy(() => import("./pages/ForbiddenPage"));

// function RouteFallback() {
//   return <div style={{ minHeight: "100vh", background: "#071120" }} />;
// }


// function FallbackRedirect() {
//   const { user } = useAuth();

// //   if (!user) {
// //     return <Navigate to="/login" replace />;
// //   }

// //   return <Navigate to={user.role === "ADMIN" ? "/admin" : "/operator/df-intelligence"} replace />;
// // }
// if (!user) {
//   return <Navigate to="/login" replace />;
// }

// if (user.role === "ADMIN") {
//   return <Navigate to="/admin" replace />;
// }

// if (user.role === "OPERATOR2") {
//   return <Navigate to="/operator/dashboard" replace />;
// }

// return <Navigate to="/operator/df-intelligence" replace />;
// }

// export default function App() {
//   return (
//     <AuthProvider>
//       <BrowserRouter>
//         <Suspense fallback={<RouteFallback />}>
//           <Routes>
//             <Route path="/" element={<Navigate to="/login" replace />} />
//             <Route path="/login" element={<LoginPage />} />
//             <Route path="/forbidden" element={<ForbiddenPage />} />

//             <Route
//               path="/admin"
//               element={
//                 <ProtectedRoute requiredRole="ADMIN">
//                   <Navigate to="/admin/command-center" replace />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/admin/command-center"
//               element={
//                 <ProtectedRoute requiredRole="ADMIN">
//                   <AdminCommandCenterPage />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/admin/overview"
//               element={
//                 <ProtectedRoute requiredRole="ADMIN">
//                   <AdminDashboard />
//                 </ProtectedRoute>
//               }
//             />
//             <Route
//               path="/admin/users"
//               element={
//                 <ProtectedRoute requiredRole="ADMIN">
//                   <UserManagement />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/admin/assets"
//               element={
//                 <ProtectedRoute requiredRole="ADMIN">
//                   <AssetsManagementPage />
//                 </ProtectedRoute>
//               }
//             />
//             <Route
//               path="/admin/geospatial"
//               element={
//                 <ProtectedRoute requiredRole="ADMIN">
//                   <GeospatialSourcesPage />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/operator"
//               element={
//                 <ProtectedRoute requiredRole="OPERATOR">
//                   <Navigate to="/operator/df-intelligence" replace />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/operator/command-center"
//               element={
//                 <ProtectedRoute requiredRole="OPERATOR">
//                   <OperatorCommandCenterPage />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/operator/dashboard"
//               element={
//                 <ProtectedRoute requiredRole="OPERATOR">
//                   <OperatorUnifiedDashboardPage />
//                 </ProtectedRoute>
//               }
//             />
//             <Route
//               path="/operator/simulation"
//               element={
//                 <ProtectedRoute requiredRole="OPERATOR">
//                   <OperatorUnifiedDashboardPage />
//                 </ProtectedRoute>
//               }
//             />
//             <Route
//               path="/operator/sms"
//               element={
//                 <ProtectedRoute requiredRole="OPERATOR">
//                   <OperatorSMSPage />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/operator/interception"
//               element={
//                 <ProtectedRoute requiredRole="OPERATOR">
//                   <Navigate to="/operator/command-center?section=interception" replace />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/operator/map"
//               element={
//                 <ProtectedRoute requiredRole="OPERATOR">
//                   <OperatorMapPage />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/operator/alerts"
//               element={
//                 <ProtectedRoute requiredRole="OPERATOR">
//                   <Navigate to="/operator/command-center?section=alerts" replace />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/operator/tcp-client"
//               element={
//                 <ProtectedRoute requiredRole="OPERATOR">
//                   <OperatorTcpClientPage />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/operator/signal-analyzer"
//               element={
//                 <ProtectedRoute requiredRole="OPERATOR">
//                   <OperatorSignalAnalyzerPage />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/operator/simulation-testing"
//               element={
//                 <ProtectedRoute requiredRole="OPERATOR">
//                   <Navigate to="/operator/command-center?section=validation" replace />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/operator/tcpclient"
//               element={
//                 <ProtectedRoute requiredRole="OPERATOR">
//                   <Navigate to="/operator/tcp-client" replace />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/reports"
//               element={
//                 <ProtectedRoute requiredRole="OPERATOR">
//                   <ReportingCenterPage initialSection="reports" allowPlanning={false} />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/planning"
//               element={
//                 <ProtectedRoute requiredRole="ADMIN">
//                   <ReportingCenterPage initialSection="planning" allowPlanning={true} />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/crfs/live"
//               element={
//                 <ProtectedRoute requiredPermission="crfs:read">
//                   <CrfsLivePage />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/jammer/control"
//               element={
//                 <ProtectedRoute requiredPermission="jammer:write">
//                   <JammerControlPage />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/cellular/interception"
//               element={
//                 <ProtectedRoute requiredPermission="crfs:read">
//                   <TelecomIntelligencePage />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/telecom/intelligence"
//               element={
//                 <ProtectedRoute requiredPermission="crfs:read">
//                   <TelecomIntelligencePage />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/operator/df-intelligence"
//               element={
//                 <ProtectedRoute requiredPermission="crfs:read">
//                   <DFIntelligencePage />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/operator/decodio/device-selector"
//               element={
//                 <ProtectedRoute requiredRole="OPERATOR">
//                   <DeviceSelectorPage />
//                 </ProtectedRoute>
//               }
//             />

//             <Route
//               path="/operator/df-intelligence"
//               element={
//                 <ProtectedRoute requiredPermission="crfs:read">
//                   <DFIntelligencePage />
//                 </ProtectedRoute>
//               }
//             />

//             <Route path="*" element={<FallbackRedirect />} />
//           </Routes>
//         </Suspense>
//       </BrowserRouter>
//     </AuthProvider>
//   );
// }




import { Suspense, lazy } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import ProtectedRoute from "./routes/ProtectedRoute";
import { AuthProvider, useAuth } from "./context/AuthContext";
const LoginPage = lazy(() => import("./pages/LoginPage"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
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
const ReportingCenterPage = lazy(() => import("./pages/ReportingCenterPage"));
const CrfsLivePage = lazy(() => import("./pages/CrfsLivePage"));
const JammerControlPage = lazy(() => import("./pages/JammerControlPage"));
const GeospatialSourcesPage = lazy(() => import("./pages/admin/GeospatialSourcesPage"));
const TelecomIntelligencePage = lazy(() => import("./pages/TelecomIntelligencePage"));
const DFIntelligencePage = lazy(() => import("./pages/operator/DFIntelligencePage"));
const DeviceSelectorPage = lazy(() => import("./pages/operator/DeviceSelectorPage"));
const AntiDronePage = lazy(() => import("./pages/operator/AntiDronePage"));
const TacticalRadarPage = lazy(() => import("./pages/operator/TacticalRadarPage"));
const RadarScreen   = lazy(() => import("./pages/operator/screens/RadarScreen"));
const MapScreen     = lazy(() => import("./pages/operator/screens/MapScreen"));
const EventsScreen  = lazy(() => import("./pages/operator/screens/EventsScreen"));
const ThreatScreen  = lazy(() => import("./pages/operator/screens/ThreatScreen"));
const ForbiddenPage = lazy(() => import("./pages/ForbiddenPage"));

function RouteFallback() {
  return <div style={{ minHeight: "100vh", background: "#071120" }} />;
}


function FallbackRedirect() {
  const { user } = useAuth();

//   if (!user) {
//     return <Navigate to="/login" replace />;
//   }

//   return <Navigate to={user.role === "ADMIN" ? "/admin" : "/operator/df-intelligence"} replace />;
// }

if (!user) {
  return <Navigate to="/login" replace />;
}

if (user.role === "ADMIN") {
  return <Navigate to="/admin" replace />;
}

if (user.role === "OPERATOR2") {
  return <Navigate to="/operator2/dashboard" replace />;
}

return <Navigate to="/operator/df-intelligence" replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<Navigate to="/login" replace />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forbidden" element={<ForbiddenPage />} />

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
              path="/operator"
              element={
                <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2"]} >
                  <Navigate to="/operator/df-intelligence" />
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
                  <OperatorUnifiedDashboardPage />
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
                <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2"]}>
                  <OperatorMapPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/operator/alerts"
              element={
                <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2"]}>
                  <Navigate to="/operator/command-center?section=alerts" replace />
                </ProtectedRoute>
              }
            />

            <Route
              path="/operator/tcp-client"
              element={
                <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2"]}>
                  <OperatorTcpClientPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/operator/signal-analyzer"
              element={
                <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2"]}>
                  <OperatorSignalAnalyzerPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/operator/simulation-testing"
              element={
                <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2"]}>
                  <Navigate to="/operator/command-center?section=validation" replace />
                </ProtectedRoute>
              }
            />

            <Route
              path="/operator/tcpclient"
              element={
                <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2"]}>
                  <Navigate to="/operator/tcp-client" replace />
                </ProtectedRoute>
              }
            />

            <Route
              path="/reports"
              element={
                <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2"]}>
                  <ReportingCenterPage initialSection="reports" allowPlanning={false} />
                </ProtectedRoute>
              }
            />

            <Route
              path="/planning"
              element={
                <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2"]}>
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

            <Route
              path="/operator/decodio/device-selector"
              element={
                <ProtectedRoute requiredRoles={["OPERATOR", "OPERATOR2"]}>
                  <DeviceSelectorPage />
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

            {/* Radar System — primary route */}
            <Route
              path="/operator/radar"
              element={
                <ProtectedRoute requiredPermission="crfs:read">
                  <AntiDronePage />
                </ProtectedRoute>
              }
            />

            {/* Legacy redirects — keep old URLs working */}
            <Route path="/operator/anti-drone"   element={<Navigate to="/operator/radar" replace />} />
            <Route path="/operator/tactical-radar" element={<Navigate to="/operator/radar" replace />} />
            <Route path="/operator/tracking"     element={<Navigate to="/operator/radar" replace />} />
            <Route path="/operator/fusion"       element={<Navigate to="/operator/radar" replace />} />

            <Route path="*" element={<FallbackRedirect />} />

            {/* ── Multi-monitor dedicated screens (no auth required — opened via window.open) ── */}
            <Route path="/screen/radar"  element={<RadarScreen />} />
            <Route path="/screen/map"    element={<MapScreen />} />
            <Route path="/screen/events" element={<EventsScreen />} />
            <Route path="/screen/threat" element={<ThreatScreen />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}