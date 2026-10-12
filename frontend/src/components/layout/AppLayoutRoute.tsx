/**
 * AppLayoutRoute — a layout route wrapper that keeps Sidebar + Topbar mounted
 * across route transitions.
 *
 * Instead of each page independently rendering <AppLayout>, this component
 * is rendered once at the route level and uses React Router's <Outlet> to
 * swap only the page content. This eliminates full layout remounts on
 * every navigation, dramatically improving transition performance.
 */
import { Suspense, memo } from "react";
import { Outlet } from "react-router-dom";
import AppLayout from "./AppLayout";
import AdminWorkspace from './AdminWorkspace';
import RouteLoadingFallback from "../RouteLoadingFallback";

function AppLayoutRoute() {
  return (
    <AppLayout>
      <Suspense fallback={<RouteLoadingFallback />}>
        <AdminWorkspace><Outlet /></AdminWorkspace>
      </Suspense>
    </AppLayout>
  );
}

export default memo(AppLayoutRoute);
