// Catalog of primary page features. Keep aligned with backend/app/licensing/catalog.py.
export const pageFeatures: Record<string, string> = {
  "/admin": "dashboard",
  "/admin/command-center": "dashboard",
  "/admin/overview": "dashboard",
  "/admin/users": "users",
  "/admin/database": "system",
  "/admin/assets": "assets",
  "/admin/geospatial": "geospatial",
  "/admin/geofences": "tactical",
  "/admin/audit-logs": "audit",
  "/admin/rules": "rule_engine",
  "/admin/rule-builder": "rule_engine",
  "/admin/alerts": "alerts",
  "/admin/reporting": "reports",
  "/admin/reporting/create": "reports",
  "/vms": "vms",
  "/vms/bookmarks": "vms",
  "/operator/intelli-search": "intelli_search",
  "/vms/dashboard": "vms",
  "/vms/playback": "vms",
  "/vms/diagnostics": "vms",
  "/pids": "pids",
  "/operator": "dashboard",
  "/operator/command-center": "dashboard",
  "/operator/dashboard": "dashboard",
  "/operator/simulation": "simulator",
  "/operator/sms": "sms",
  "/operator/interception": "telecom",
  "/operator/map": "tactical",
  "/operator/electric-fence": "electric_fence",
  "/operator/floodlight": "flood_light",
  "/floodlight": "flood_light",
  "/operator/access-control": "access_control",
  "/operator/alerts": "alerts",
  "/operator/tcp-client": "tcp_listener",
  "/operator/tcpclient": "tcp_listener",
  "/operator/signal-analyzer": "signal_analyzer",
  "/operator/simulation-testing": "simulator",
  "/reports": "reports",
  "/planning": "tactical",
  "/crfs/live": "crfs",
  "/jammer/control": "jammer",
  "/cellular/interception": "crfs",
  "/telecom/intelligence": "telecom",
  "/operator/df-intelligence": "direction_finder",
  "/operator/decodio/device-selector": "decodio",
  "/operator/vehicle-tracking": "vehicle",
  "/operator/radar": "radar",
  "/operator/jammer": "jammer",
  "/operator/reporting": "reports",
  "/operator/reporting/create": "reports",
  "/operator/reporting/preview": "reports",
  "/operator/reporting/success": "reports",
  "/screen/radar": "radar",
  "/screen/map": "tactical",
  "/screen/events": "alerts",
  "/screen/threat": "anti_drone",
  "/operator/anti-drone": "anti_drone",
  "/operator/tactical-radar": "radar",
  "/operator/tracking": "tracking",
  "/operator/fusion": "tracking"
};
type Grants = {features: string[]; pages: string[]};
export function licensedPageAllowed(grants: Grants | undefined, path: string): boolean {
  if (/^\/admin\/(audit-logs|rules|rule-builder)/.test(path)) return true; // DEV ONLY - remove before commit
  if (!grants) return false;
  let page = path.replace(/\/$/, '') || '/';
  if (page.startsWith('/admin/rule-builder/')) page = '/admin/rule-builder';
  const exact = (p: string) => !!pageFeatures[p] && grants.pages.includes(p) && grants.features.includes(pageFeatures[p]);
  // /vms is the workspace entry. Each tab still requires its own page grant.
  if (page === '/vms') return ['/vms', '/vms/dashboard', '/vms/playback', '/vms/bookmarks'].some(exact);
  if (page === '/vms/dashboard') return exact('/vms') || exact('/vms/dashboard');
  // Alert configuration is part of the licensed Alerts module (backend: alert_management_router → alerts).
  if (page === '/admin/alert-management') return exact('/admin/alerts');
  return exact(page);
}
