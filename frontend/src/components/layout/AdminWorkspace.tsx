import { type CSSProperties, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTheme } from '../../context/ThemeContext';
import { useLicense } from '../../context/LicenseContext';
import './AdminWorkspace.css';

const pages = [
  ['/admin/users', 'Identity & Access', 'Manage accounts, role assignments, and organization sign-in.'],
  ['/admin/database', 'Database', 'Configure PostgreSQL connections, backups, and restores.'],
  ['/admin/assets', 'Assets & Systems', 'Register equipment and maintain device profiles and connections.'],
  ['/admin/geofences', 'Geofences', 'Define geographic boundaries and configure entry and exit alerts.'],
  ['/admin/geospatial', 'Map Providers', 'Manage basemaps, offline tile services, and geospatial sources.'],
  ['/admin/alert-management', 'Alert Configuration', 'Configure alert rules and response workflows.'],
  ['/admin/license', 'Installation License', 'Review entitlements and manage this installation’s license.'],
] as const;

export default function AdminWorkspace({children}: {children: ReactNode}) {
  const {pathname} = useLocation();
  const {theme} = useTheme();
  const {canPage} = useLicense();
  // /admin/alerts is the live alert dashboard (same as /operator/alerts), not an admin
  // configuration page: render it full-height without the admin tab header/wrapper.
  if (!pathname.startsWith('/admin') || pathname === '/admin/alerts') return <>{children}</>;
  const page = pages.find(p => p[0] === pathname) ?? pages.find(p => pathname.startsWith(p[0] + '/')) ?? pages[0];
  const tokens = {
    '--admin-surface': theme.colors.surface, '--admin-alt': theme.colors.surfaceAlt,
    '--admin-border': theme.colors.border, '--admin-text': theme.colors.textPrimary,
    '--admin-muted': theme.colors.textSecondary, '--admin-accent': theme.colors.primary,
  } as CSSProperties;
  return <div className="admin-workspace" style={tokens}>
    <header className="admin-workspace-header">
      <h1 style={{position:'absolute',width:1,height:1,padding:0,margin:-1,overflow:'hidden',clip:'rect(0, 0, 0, 0)',whiteSpace:'nowrap',border:0}}>{page[1]}</h1>
      <nav className="admin-workspace-nav" aria-label="Administration">
        {pages.filter(p => canPage(p[0])).map(p => <Link key={p[0]} to={p[0]} aria-current={page[0] === p[0] ? 'page' : undefined}>{p[1]}</Link>)}
      </nav>
    </header>
    <div className="admin-workspace-content">{children}</div>
  </div>;
}
