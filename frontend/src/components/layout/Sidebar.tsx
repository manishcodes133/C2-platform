import { useLicense } from "../../context/LicenseContext";
import { Link, useLocation } from "react-router-dom";
import { useTheme } from "../../context/ThemeContext";
import { useAuth } from "../../context/AuthContext";
import { useAlertStore } from "../../features/alertPanel/store/alertStore";
import { branding } from "../../theme/branding";
import { prefetchOnHover } from "../../utils/routePrefetch";
import {
  LayoutDashboard,
  ScrollText,
  Users,
  Database,
  Map,
  Radio,
  Zap,
  Signal,
  Antenna, Truck,
  Bell, ScanLine, Crosshair,
  BarChart3,
  Shield,
  ShieldAlert,
  Lightbulb,
  Lock,
  Bot,
  Bookmark,
  Workflow,
} from "lucide-react";

type SidebarProps = {
  onNavigate?: () => void;
  isExpanded?: boolean;
};

export default function Sidebar({
  onNavigate,
  isExpanded = true,
}: SidebarProps) {
  const { theme } = useTheme();
  const { user } = useAuth();
  const { canPage } = useLicense();
  const location = useLocation();
  const alerts = useAlertStore((s) => s.alerts) || [];
  const totalAlertsCount = alerts.length;
  const hasUnreadAlerts = alerts.some((a) => a.status?.toUpperCase() === "NEW");

  const isDark = theme.mode === "dark";
  const ACCENT = "#11c1ca";

  const hasPermission = (p: string) => {
    const perms = user?.permissions ?? [];
    const [res, act] = p.split(":");

    return (
      perms.includes(p) ||
      perms.includes(`${res}:*`) ||
      perms.includes(`*:${act}`) ||
      perms.includes("*:*")
    );
  };

  const navItem = (
    to: string,
    label: string,
    Icon?: any,
    badge?: number,
    showUnreadDot?: boolean
  ) => {
    if (!canPage(to)) return null;
    const active =
      location.pathname === to ||
      (to === "/vms" && location.pathname.startsWith("/vms")) ||
      (to === "/vms/dashboard" && location.pathname.startsWith("/vms"));
    const SafeIcon = Icon ?? LayoutDashboard;

    return (
      <Link
        key={to}
        to={to}
        onClick={onNavigate}
        title={!isExpanded ? label : undefined}
        style={{
          position: "relative",
          display: "flex",
          alignItems: "center",
          justifyContent: isExpanded ? "flex-start" : "center",
          gap: isExpanded ? 12 : 0,
          padding: isExpanded ? "11px 16px" : "11px 0",
          borderRadius: 10,
          marginBottom: 10,
          background: active ? "rgba(17,193,202,0.08)" : "transparent",
          color: active ? ACCENT : "var(--text-secondary)",
          border: active
            ? `1px solid rgba(17,193,202,0.35)`
            : "1px solid transparent",
          boxShadow: active ? "0 0 14px rgba(17,193,202,0.25)" : "none",
          textDecoration: "none",
          fontWeight: 500,
          fontSize: 13,
          letterSpacing: "0.5px",
          transition: "all 0.25s ease",
          overflow: "hidden",
          whiteSpace: "nowrap",
        }}
        onMouseEnter={(e) => {
          // Prefetch route chunk on hover for faster navigation
          prefetchOnHover(to);
          if (!active && isExpanded) {
            e.currentTarget.style.transform = "translateX(4px)";
            e.currentTarget.style.background = "rgba(17,193,202,0.05)";
          }
        }}
        onMouseLeave={(e) => {
          if (!active && isExpanded) {
            e.currentTarget.style.transform = "translateX(0)";
            e.currentTarget.style.background = "transparent";
          }
        }}
      >
        {active && (
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 6,
              bottom: 6,
              width: 3,
              background: ACCENT,
              boxShadow: "0 0 10px rgba(17,193,202,0.8)",
            }}
          />
        )}

        <div
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: active ? "rgba(17,193,202,0.15)" : "transparent",
            boxShadow: active ? "0 0 8px rgba(17,193,202,0.4)" : "none",
            transition: "all 0.25s ease",
            flexShrink: 0,
          }}
        >
          <SafeIcon size={16} />
        </div>

        {isExpanded && <span>{label}</span>}

        {isExpanded && (
          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6 }}>
            {badge && badge > 0 ? (
              <span
                style={{
                  background: "rgba(255,0,0,0.15)",
                  color: "#ff4d4f",
                  fontSize: 10,
                  padding: "2px 6px",
                  borderRadius: 6,
                  boxShadow: "0 0 6px rgba(255,0,0,0.6)",
                }}
              >
                {badge}
              </span>
            ) : null}
            {showUnreadDot && (
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: "#ff4d4f",
                  boxShadow: "0 0 8px rgba(255,0,0,0.8)",
                  flexShrink: 0,
                }}
              />
            )}
          </div>
        )}

        {!isExpanded && (showUnreadDot || (badge && badge > 0)) && (
          <span
            style={{
              position: "absolute",
              top: 6,
              right: 8,
              width: 8,
              height: 8,
              borderRadius: "50%",
              background: "#ff4d4f",
              boxShadow: "0 0 8px rgba(255,0,0,0.8)",
            }}
          />
        )}
      </Link>
    );
  };

  const sectionTitle = (title: string) =>
    isExpanded ? (
      <div
        style={{
          fontSize: 10,
          color: ACCENT,
          margin: "16px 8px 8px",
          letterSpacing: "1.5px",
          fontWeight: 600,
          textShadow: "0 0 6px rgba(17,193,202,0.6)",
        }}
      >
        {title}
      </div>
    ) : null;

  return (
    <div
      style={{
        width: isExpanded ? 260 : 68,
        height: "100%",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        transition: "width 0.25s ease",
        background: isDark
          ? "linear-gradient(180deg, #060c18 0%, #081826 100%)"
          : "var(--surface)",
        borderRight: `1px solid ${theme.colors.border}`,
      }}
    >
      <div
        style={{
          padding: isExpanded ? "20px 16px" : "12px 6px",
          borderBottom: `1px solid ${theme.colors.border}`,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          minHeight: isExpanded ? 110 : 80,
          boxSizing: "border-box",
        }}
      >
        <img
          src="/logo(i).png"
          alt="S3Tel Logo"
          style={{
            width: isExpanded ? "90%" : 52,
            height: "auto",
            maxWidth: "220px",
            objectFit: "contain",
            filter: "drop-shadow(0 0 8px rgba(17,193,202,0.6))",
            transition: "all 0.25s ease",
          }}
        />
      </div>

      <div
        style={{
          flex: 1,
          padding: isExpanded ? 12 : "12px 8px",
          overflowY: "auto",
          overflowX: "hidden",
        }}
      >
        {user?.role === "ADMIN" && (
          <>
            {sectionTitle("ADMIN")}
            {navItem("/admin/license", "License", Lock)}
            {navItem("/admin/command-center", "Command Center", LayoutDashboard)}
            {/* {navItem("/admin/alerts", "Alerts", Bell, totalAlertsCount, hasUnreadAlerts)} */}
            {navItem("/admin/users", "Identity & Access", Users)}
            {navItem("/admin/database", "Database Configuration", Database)}
            {navItem("/admin/assets", "Assets & Systems", Database)}
            {navItem("/admin/geofences", "Geofences", Map)}
            {navItem("/admin/geospatial", "Map Providers", Map)}
            {navItem("/admin/alert-management", "Alert Management", Bell)}
            {navItem("/admin/rules", "Rule Engine", Workflow)}
            {navItem("/admin/audit-logs", "Audit Logs", ScrollText)}

            {/* {navItem("/admin/geospatial", "Geospatial", Map)}
            {navItem("/admin/reporting", "Reporting ", BarChart3)}
           
            {navItem("/vms/dashboard", "Video Management", Radio)}  */}
          </>
        )}

        {(user?.role === "OPERATOR" || user?.role === "OPERATOR2" || user?.role === "SUPERVISOR") && (
          <>
            {sectionTitle("OPERATOR")}
            {navItem(
              "/operator/command-center",
              "Command Center",
              LayoutDashboard
            )}
            {navItem("/operator/dashboard", "Operator Dashboard", Radio)}
            {navItem("/operator/alerts", "Alerts", Bell, totalAlertsCount, hasUnreadAlerts)}
            {navItem("/operator/map", "Tactical Map", Map)}
            {navItem("/operator/electric-fence", "Electric Fence", Shield)}
            {navItem("/operator/signal-analyzer", "Signal Analyzer", Signal)}
            {navItem("/operator/reporting", "Reporting Dashboard", BarChart3)}
            {/* ======================================================
            // TEMPORARILY DISABLED - SIGNAL VIEW FEATURE
            // Reason: Signal View is being disabled for testing.
            // ====================================================== */}
            {/* {navItem("/operator/signal-view", "Signal View", Signal)} */}
            {/* ======================================================
            // END TEMPORARY DISABLE
            // ====================================================== */}
            {navItem("/vms", "Video Management", Radio)}
            {navItem("/cellular/interception", "Cellular Interception", Signal)}
            {navItem("/operator/df-intelligence", "DF Intelligence", Antenna)}
            {navItem("/operator/vehicle-tracking", "Tracking Control", Truck)}
            {navItem("/operator/radar", "Radar", ScanLine)}
            {navItem("/operator/jammer", "Jammer", Crosshair)}

            {navItem("/pids", "Perimeter Security", ShieldAlert)}
            {navItem("/operator/floodlight", "Flood Light", Lightbulb)}
            {navItem("/operator/access-control", "Access Control", Lock)}
            {navItem("/operator/intelli-search", "INTELL-I Search", Bot)}

          </>
        )}


        {/* {hasPermission("crfs:read") &&
          navItem("/cellular/interception", "Cellular Interception", Signal)}

        {hasPermission("crfs:read") &&
          navItem("/operator/df-intelligence", "DF Intelligence", Antenna)}

        {navItem("/operator/vehicle-tracking", "Vehicle Tracking", Truck)}

        {navItem("/operator/radar", "Radar", ScanLine)}

        {navItem("/operator/jammer", "(i) Jammer", Crosshair)}

        {hasPermission("jammer:write") &&
          navItem("/jammer/control", "Jammer Control", Zap)} */}

      </div>
    </div>
  );
}
