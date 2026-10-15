import { createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import api from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { useLicense } from '../../context/LicenseContext';
import { useTheme } from '../../context/ThemeContext';
import './SoftwareLegal.css';

export const COPYRIGHT = '© 2026 Dynasoft Applied Systems Pvt. Ltd. All Rights Reserved.';
type Agreement = { application_name: string; application_version: string; company: string; copyright: string;
  title: string; version: string; content_sha256: string; sections: { heading: string; body: string }[] };
type Receipt = { accepted: boolean; version: string; content_sha256: string; accepted_at: string | null; userId: string };
type LegalState = { openAbout: () => void; openAgreement: () => void; ready: boolean; retry: () => void; error: string };
const LegalContext = createContext<LegalState | null>(null);
export function useSoftwareLegal() {
  const value = useContext(LegalContext);
  if (!value) throw new Error('SoftwareLegalProvider is required');
  return value;
}

function LegalModal({ children, title, onClose }: { children: ReactNode; title: string; onClose?: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { theme } = useTheme();
  useEffect(() => {
    const prior = document.activeElement as HTMLElement | null;
    ref.current?.showModal();
    return () => { ref.current?.close(); prior?.focus(); };
  }, []);
  const colors = { '--legal-bg': theme.colors.surface, '--legal-text': theme.colors.textPrimary,
    '--legal-muted': theme.colors.textSecondary, '--legal-border': theme.colors.border,
    '--legal-accent': theme.colors.primary, '--legal-alt': theme.colors.surfaceAlt } as CSSProperties;
  return <dialog ref={ref} className="software-legal-dialog" style={colors} aria-labelledby="legal-dialog-title"
    onCancel={event => { event.preventDefault(); onClose?.(); }}>
    <header><h1 id="legal-dialog-title" tabIndex={-1} autoFocus>{title}</h1>
      {onClose && <button type="button" onClick={onClose} aria-label="Close window">Close</button>}</header>
    {children}
  </dialog>;
}

export function SoftwareLegalProvider({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useAuth();
  const { state: license, loading: licenseLoading } = useLicense();
  const [doc, setDoc] = useState<Agreement | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [view, setView] = useState<'about' | 'agreement' | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [reload, setReload] = useState(0);
  const retry = useCallback(() => setReload(value => value + 1), []);
  useEffect(() => {
    if (loading) return;
    let active = true;
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const document = await api.get<Agreement>('/legal/agreement', { signal: controller.signal });
        if (active) setDoc(document.data);
        const result = user ? await api.get<Omit<Receipt, 'userId'>>('/legal/acceptance', { signal: controller.signal }) : null;
        if (!active) return;
        setDoc(document.data);
        setReceipt(result && user ? { ...result.data, userId: user.id } : null);
        setError('');
      } catch {
        if (active) { setReceipt(null); setError('Unable to verify the software agreement. Retry or contact your administrator.'); }
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 60000);
    const denied = () => { setReceipt(null); void refresh(); };
    window.addEventListener('agreement-required', denied);
    return () => { active = false; controller.abort(); clearInterval(timer); window.removeEventListener('agreement-required', denied); };
  }, [user?.id, loading, reload]);
  useEffect(() => { setAgreed(false); }, [doc?.version, doc?.content_sha256, user?.id]);
  const accepted = !!(user && doc && receipt?.userId === user.id && receipt.accepted && receipt.version === doc.version && receipt.content_sha256 === doc.content_sha256);
  const required = !loading && !!user && !accepted;
  const ready = !loading && (!user || accepted);
  const decline = async () => {
    setBusy(true);
    try { await logout(); } catch { /* AuthContext clears local identity even on network failure. */ }
    finally { setBusy(false); setView(null); setReceipt(null); window.location.assign('/login?agreement=declined'); }
  };
  const submit = async () => {
    if (!doc || !user || !agreed) return;
    setBusy(true); setError('');
    try {
      const result = await api.post<Omit<Receipt, 'userId'>>('/legal/acceptance',
        { agreed: true, version: doc.version, content_sha256: doc.content_sha256 });
      setReceipt({ ...result.data, userId: user.id }); setView(null);
    } catch (err: any) {
      setError(typeof err?.response?.data?.detail === 'string' ? err.response.data.detail : 'Acceptance could not be saved. Please retry.');
      if (err?.response?.status === 409) { setAgreed(false); retry(); }
    } finally { setBusy(false); }
  };
  const status = licenseLoading ? 'Checking…' : license.code === 'LICENSE_EXPIRED' ||
    (license.license && Date.parse(license.license.expires_at) <= Date.now()) ? 'Expired' :
    license.valid ? (/trial/i.test(license.license?.edition || '') ? 'Trial' : 'Licensed') : 'Not active';
  const showAgreement = required || view === 'agreement';
  return <LegalContext.Provider value={{ openAbout: () => setView('about'), openAgreement: () => setView('agreement'), ready, retry, error }}>
    {children}
    {showAgreement && <LegalModal title={doc?.title || 'Software License Agreement'} onClose={required ? undefined : () => setView(null)}>
      <div className="legal-identity"><strong>{doc?.application_name || 'C2 Platform'}</strong><br />
        {doc?.company || 'Dynasoft Applied Systems Pvt. Ltd.'}{doc && <p>Agreement version {doc.version}</p>}</div>
      <div className="legal-scroll" tabIndex={0} role="region" aria-label="License terms and conditions">
        {doc ? doc.sections.map(section => <section key={section.heading}><h2>{section.heading}</h2><p>{section.body}</p></section>) : <p>Loading agreement…</p>}
      </div>
      <div className="legal-actions">
        {error && <div role="alert"><p>{error}</p><button type="button" disabled={busy} onClick={retry}>Reload agreement</button></div>}
        {required ? <>
          <p>Your acceptance is saved to your account. Declining signs you out.</p>
          <label className="legal-consent"><input type="checkbox" checked={agreed} disabled={busy || !doc} onChange={e => setAgreed(e.target.checked)} />
            I have read and agree to the Software License Agreement and Terms &amp; Conditions.</label>
          <div className="legal-buttons"><button type="button" disabled={busy} onClick={() => void decline()}>Decline</button>
            <button type="button" className="legal-primary" disabled={!agreed || busy || !doc} onClick={() => void submit()}>{busy ? 'Please wait…' : 'I Agree'}</button></div>
        </> : <>{accepted && receipt?.accepted_at && <p>Accepted on {new Date(receipt.accepted_at).toLocaleString()} · version {receipt.version}</p>}
          <div className="legal-buttons"><button type="button" onClick={() => setView('about')}>About Software</button><button type="button" onClick={() => setView(null)}>Close</button></div></>}
        <small>{COPYRIGHT}</small>
      </div>
    </LegalModal>}
    {!required && view === 'about' && <LegalModal title="About Software" onClose={() => setView(null)}>
      <div className="legal-about"><h2>{doc?.application_name || 'C2 Platform'}</h2>
        <dl><dt>Version</dt><dd>{doc?.application_version || 'Unavailable'}</dd>
          <dt>Developed by</dt><dd>Dynasoft Applied Systems Pvt. Ltd.</dd>
          <dt>License status</dt><dd>{user ? status : 'Sign in to view license status'}</dd></dl>
        <p>© 2026 Dynasoft Applied Systems Pvt. Ltd.<br />All Rights Reserved.</p>
        <button type="button" className="legal-primary" onClick={() => setView('agreement')}>View License Agreement</button>
      </div>
    </LegalModal>}
  </LegalContext.Provider>;
}

export function AgreementGate({ children }: { children: ReactNode }) {
  const { ready, error, retry } = useSoftwareLegal();
  return ready ? <>{children}</> : <main className="legal-wait"><p role="status">{error || 'Checking software agreement…'}</p>
    {error && <button type="button" onClick={retry}>Retry</button>}<CopyrightFooter /></main>;
}

export function CopyrightFooter({ links = true }: { links?: boolean }) {
  const legal = useContext(LegalContext);
  const { theme } = useTheme();
  return <footer className="software-copyright" style={{ color: theme.colors.textSecondary, background: theme.colors.surface }}>
    <small>{COPYRIGHT}</small>
    {links && legal && <span><button type="button" onClick={legal.openAgreement}>License Agreement &amp; Terms</button>
      <button type="button" onClick={legal.openAbout}>About Software</button></span>}
  </footer>;
}

export function SoftwareHelp() {
  const { openAbout } = useSoftwareLegal();
  return <details className="software-help"><summary>Help</summary><button type="button" onClick={event => {
    event.currentTarget.closest('details')?.removeAttribute('open'); openAbout();
  }}>About Software</button></details>;
}
