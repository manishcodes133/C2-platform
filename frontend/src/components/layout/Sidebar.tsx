import { Link, useLocation } from "react-router-dom";
import { useTheme } from "../../context/ThemeContext";
import { useAuth } from "../../context/AuthContext";
import { branding } from "../../theme/branding";
import {
  LayoutDashboard, Users, Database, Map, AlertTriangle,
  Terminal, FileText, Radio, Zap, Signal, Antenna,
} from "lucide-react";

type SidebarProps = { onNavigate?: () => void };

export default function Sidebar({ onNavigate }: SidebarProps) {
  const { theme } = useTheme();
  const { user } = useAuth();
  const location = useLocation();

  const hasPermission = (p: string) => {
    const perms = user?.permissions ?? [];
    const [res, act] = p.split(":");
    return perms.includes(p) || perms.includes(`${res}:*`) || perms.includes(`*:${act}`) || perms.includes("*:*");
  };

  const navItem = (to: string, label: string, Icon?: any) => {
    const active = location.pathname === to;
    const SafeIcon = Icon ?? LayoutDashboard;
    return (
      <Link key={to} to={to} onClick={onNavigate}
        style={{
          position: "relative", display: "flex", alignItems: "center",
          gap: theme.spacing.sm, padding: `${theme.spacing.sm} ${theme.spacing.md}`,
          borderRadius: theme.radius.md, marginBottom: 6,
          background: active ? theme.colors.surfaceAlt : "transparent",
          color: active ? theme.colors.primary : theme.colors.textPrimary,
          textDecoration: "none", fontWeight: 500, fontSize: 14, transition: "all 0.2s ease",
        }}
        onMouseEnter={(e) => { if (!active) e.currentTarget.style.background = theme.colors.surfaceAlt; }}
        onMouseLeave={(e) => { if (!active) e.currentTarget.style.background = "transparent"; }}
      >
        {active && <div style={{ position: "absolute", left: 0, top: 6, bottom: 6, width: 4, borderRadius: 4, background: theme.colors.primary }} />}
        <SafeIcon size={18} />
        <span>{label}</span>
      </Link>
    );
  };

  return (
    <div style={{ width: 270, background: theme.colors.surface, borderRight: `1px solid ${theme.colors.border}`, display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ padding: theme.spacing.lg, borderBottom: `1px solid ${theme.colors.border}`, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, background: theme.colors.surfaceAlt }}>
        <img src={branding.sidebarLogoSrc} alt={branding.logoAlt} style={{ height: 40 }} />
        <span style={{ fontSize: 11, color: theme.colors.textSecondary, letterSpacing: 1 }}>NAVIGATION</span>
      </div>
      <div
        style={{
          flex: 1,
          padding: theme.spacing.md,
        }}
      >
        {/* ADMIN */}
        {user?.role === "ADMIN" && (
          <>
            {navItem("/admin/command-center", "Command Center", LayoutDashboard)}
            {navItem("/admin/users", "Identity and Access", Users)}
            {navItem("/admin/assets", "Assets and Systems", Database)}
            {navItem("/admin/geospatial", "Geospatial Sources", Map)}
            {navItem("/planning", "Reporting Center", FileText)}
          </>
        )}

        {/* OPERATOR */}
        {user?.role === "OPERATOR" && (
          <>
            {navItem("/operator/command-center", "Command Center", LayoutDashboard)}
            {navItem("/operator/dashboard", "Operator Dashboard", Radio)}
            {navItem("/operator/map", "Tactical Map", Map)}
            {navItem("/operator/sms", "SMS", AlertTriangle)}
            {navItem("/operator/tcp-client", "Decodio RED", Terminal)}
            {navItem("/operator/signal-analyzer", "ESM Signal Analyzer", Signal)}
            {navItem("/reports", "Reporting Center", FileText)}
          </>
        )}

        {hasPermission("crfs:read") &&
          navItem("/crfs/live", "CRFS Live", Radio)}

        {hasPermission("crfs:read") &&
          navItem("/telecom/intelligence", "Telecom Intelligence", Signal)}

        {hasPermission("crfs:read") &&
          navItem("/operator/df-intelligence", "DF Intelligence", Antenna)}

        {hasPermission("jammer:write") &&
          navItem("/jammer/control", "Jammer Control", Zap)}
      </div>
    </div>
  );
}