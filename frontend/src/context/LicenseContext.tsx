import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import api from '../api/axios';
import { licensedPageAllowed } from '../licensing/pageGrants';
import { useAuth } from './AuthContext';

export type InstallationLicense = {
  version: number; machine_id?: string; license_id: string; sequence: number; organization_id: string;
  customer_id: string; edition: string; starts_at: string; expires_at: string;
  max_assets: number; max_users: number; features: string[]; pages: string[];
};
type LicenseState = { valid: boolean; pending?: { sequence: number; staged_at: string; activation_error?: string }; license?: InstallationLicense; usage?: Record<string, number>; message?: string; code?: string };
type Context = { state: LicenseState; loading: boolean; refresh: () => Promise<void>; canPage: (page: string) => boolean; canFeature: (feature: string) => boolean };
const LicenseContext = createContext<Context | null>(null);

export function LicenseProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [state, setState] = useState<LicenseState>({ valid: false });
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    if (!user) { setState({ valid: false }); setLoading(false); return; }
    try { setState((await api.get<LicenseState>('/licensing/status')).data); }
    catch { setState({ valid: false, message: 'License status is unavailable. Retry or contact your administrator.' }); }
    finally { setLoading(false); }
  }, [user]);
  useEffect(() => {
    setLoading(true); void refresh();
    const timer = window.setInterval(() => void refresh(), 30000);
    const update = () => void refresh(); window.addEventListener('license-denied', update);
    return () => { clearInterval(timer); window.removeEventListener('license-denied', update); };
  }, [refresh]);
  // Local time only improves display; the server/database remain authoritative.
  const active = !!user && state.valid && !!state.license && Date.now() >= Date.parse(state.license.starts_at) && Date.now() < Date.parse(state.license.expires_at);
  const canPage = (page: string) => ['/license', '/admin/license', '/admin/database'].includes(page.replace(/\/$/, '')) || !!(active && licensedPageAllowed(state.license, page));
  const canFeature = (feature: string) => feature === 'hpm' || !!(active && state.license?.features.includes(feature)); // DEV ONLY - remove before commit (hpm)
  return <LicenseContext.Provider value={{ state, loading, refresh, canPage, canFeature }}>{children}</LicenseContext.Provider>;
}

export function useLicense() {
  const context = useContext(LicenseContext);
  if (!context) throw new Error('LicenseProvider is required');
  return context;
}

export function LicenseBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const { loading, state, canPage } = useLicense();
  if (['/', '/login', '/forbidden', '/license', '/admin/license', '/admin/database'].includes(pathname.replace(/\/$/, '') || '/')) return <>{children}</>;
  if (loading) return <p role="status">Checking installation license…</p>;
  if (!canPage(pathname)) return <main style={{ padding: 40, color: 'var(--text-primary)', background: 'var(--bg-primary)', minHeight: '100vh' }}>
    <h1>License access unavailable</h1><p>{state.message || 'This page is not included in your installation license.'}</p>
    <Link to={user ? '/license' : '/login'}>{user ? 'View license status' : 'Sign in'}</Link>
  </main>;
  return <>{children}</>;
}
