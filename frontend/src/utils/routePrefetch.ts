/**
 * Route prefetch utilities.
 *
 * Call prefetchRoute(factory) to begin loading a lazy module in the background.
 * Useful when hovering over navigation links — starts the chunk download before
 * the user actually clicks.
 */

const prefetchedModules = new Set<string>();

/**
 * Prefetch a route's lazy-loaded module. Safe to call multiple times —
 * subsequent calls are no-ops if the module was already requested.
 */
export function prefetchRoute(factory: () => Promise<unknown>, key: string): void {
  if (prefetchedModules.has(key)) return;
  prefetchedModules.add(key);
  // Fire-and-forget — just start the chunk download
  factory().catch(() => {
    // Remove from cache so retry is possible
    prefetchedModules.delete(key);
  });
}

/**
 * Map of route paths to their lazy import factories.
 * Used by the Sidebar to prefetch on hover.
 */
export const ROUTE_PREFETCH_MAP: Record<string, () => Promise<unknown>> = {
  "/operator/map": () => import("../pages/operator/OperatorMapPage"),
  "/operator/vehicle-tracking": () => import("../pages/operator/VehicleTrackingPage"),
  "/operator/df-intelligence": () => import("../pages/operator/DFIntelligencePage"),
  "/operator/radar": () => import("../pages/operator/AntiDronePage"),
  "/operator/jammer": () => import("../pages/operator/JammerPage"),
  "/operator/alerts": () => import("../features/alertPanel/pages/AlertDashboard"),
  "/operator/reporting": () => import("../features/reporting/pages/ReportingDashboard"),
  "/operator/command-center": () => import("../pages/operator/OperatorCommandCenterPage"),
  "/vms": () => import("../modules/vms/layouts/VMSWorkspaceLayout"),
  "/vms/dashboard": () => import("../modules/vms/layouts/VMSWorkspaceLayout"),
  "/vms/playback": () => import("../modules/vms/layouts/VMSWorkspaceLayout"),
  "/vms/bookmarks": () => import("../modules/vms/layouts/VMSWorkspaceLayout"),
  "/pids": () => import("../modules/pids/pages/PIDSWorkspacePage"),
  "/operator/signal-analyzer": () => import("../pages/operator/OperatorSignalAnalyzer"),
  "/operator/electric-fence": () => import("../pages/operator/ElectricFencePage"),
};

/**
 * Prefetch handler — call with the target path to begin chunk loading.
 */
export function prefetchOnHover(path: string): void {
  const factory = ROUTE_PREFETCH_MAP[path];
  if (factory) {
    prefetchRoute(factory, path);
  }
}
