// Catalog of primary page features. Keep aligned with backend/app/licensing/catalog.py.
export const pageFeatures: Record<string, string> = {
  "/admin": "assets",
  "/admin/users": "users",
  "/admin/database": "system",
  "/admin/assets": "assets",
  "/admin/geospatial": "geospatial",
  "/admin/geofences": "tactical",
  "/admin/audit-logs": "audit",
  "/admin/rules": "rule_engine",
  "/admin/rule-builder": "rule_engine",
  "/admin/alerts": "alerts",
  "/admin/alert-management": "alerts",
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
  "/operator/sms": "sms",
  "/operator/map": "tactical",
  "/operator/electric-fence": "electric_fence",
  "/operator/floodlight": "flood_light",
  "/floodlight": "flood_light",
  "/operator/access-control": "access_control",
  "/operator/alerts": "alerts",
  "/operator/tcp-client": "tcp_listener",
  "/operator/tcpclient": "tcp_listener",
  "/operator/signal-analyzer": "signal_analyzer",
  "/reports": "reports",
  "/planning": "tactical",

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
  "/operator/reporting/success": "reports"
};
export const pageAliases: Record<string, string> = {
  // Dedicated windows share the Radar workspace entitlement; routes stay distinct.
  '/screen/radar': '/operator/radar',
  '/screen/map': '/operator/radar',
  '/screen/events': '/operator/radar',
  '/screen/threat': '/operator/radar',
  '/operator/anti-drone': '/operator/radar',
  '/operator/tactical-radar': '/operator/radar',
  '/operator/tracking': '/operator/radar',
  '/operator/fusion': '/operator/radar',
};
type Grants = {features: string[]; pages: string[]};
export function licensedPageAllowed(grants: Grants | undefined, path: string): boolean {
  if (!grants) return false;
  let page = path.replace(/\/$/, '') || '/';
  page = Object.prototype.hasOwnProperty.call(pageAliases, page) ? pageAliases[page] : page;
  if (page.startsWith('/admin/rule-builder/')) page = '/admin/rule-builder';
  const exact = (p: string) => !!pageFeatures[p] && grants.pages.includes(p) && grants.features.includes(pageFeatures[p]);
  // /vms is the workspace entry. Each tab still requires its own page grant.
  if (page === '/vms') return ['/vms', '/vms/dashboard', '/vms/playback', '/vms/bookmarks'].some(exact);
  if (page === '/vms/dashboard') return exact('/vms') || exact('/vms/dashboard');
  // Alert configuration is part of the licensed Alerts module (backend: alert_management_router → alerts).
  if (page === '/admin/alert-management') return exact(page) || exact('/admin/alerts');
  return exact(page);
}
