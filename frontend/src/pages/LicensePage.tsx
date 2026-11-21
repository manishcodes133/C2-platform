import { useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { RefreshCw, ShieldCheck, Upload, KeyRound, Download, Server, Layers, Users, Box, AlertTriangle } from 'lucide-react';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { InstallationLicense, useLicense } from '../context/LicenseContext';
import './LicensePage.css';
import { createLicenseRequest } from '../licensing/licenseRequest';
import { licensedPageAllowed, pageFeatures } from '../licensing/pageGrants';

const formatDate = (value: string) => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
// Maximum signed capacity is presented as Unlimited; finite limits stay visible.
const UNLIMITED_CAPACITY = 2147483647;
const formatCapacity = (value?: number) => value === UNLIMITED_CAPACITY ? 'Unlimited' : value ?? '\u2014';
const readable = (value: string) => value.replace(/_/g, ' ');

export default function LicensePage() {
  const { user, loading: authLoading } = useAuth();
  const { state, refresh, loading } = useLicense();
  const [token, setToken] = useState('');
  const [stageable, setStageable] = useState(false);
  const [preview, setPreview] = useState<InstallationLicense>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fileName, setFileName] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const fileRead = useRef(0);
  const [machineId, setMachineId] = useState('');
  const [machineError, setMachineError] = useState('');
  const isAdmin = String(user?.role).toUpperCase() === 'ADMIN';
  useEffect(() => {
    let cancelled = false;
    setMachineId(''); setMachineError('');
    if (isAdmin) {
      api.get<{ machine_id: string }>('/licensing/machine')
        .then(({ data }) => { if (!cancelled) setMachineId(data.machine_id); })
        .catch(() => { if (!cancelled) setMachineError('Server identity is unavailable. Check the local machine identity helper, then refresh.'); });
    }
    return () => { cancelled = true; };
  }, [isAdmin, state, loading]);
  if (authLoading) return <p role="status">Checking session…</p>;
  if (!user) return <Navigate to="/login" replace />;
  const admin = String(user.role).toUpperCase() === 'ADMIN';
  const update = (value: string) => { setStageable(false); setToken(value); setPreview(undefined); setMessage(''); setError(false); };
  const submit = async (action: 'validate' | 'import' | 'stage' | 'revocations/import') => {
    setBusy(true); setMessage(''); setError(false);
    try {
      const { data } = await api.post(`/licensing/${action}`, { token });
      setPreview(action === 'validate' ? data.license : undefined);
      setStageable(action === 'validate' && !!data.stageable);
      if (action !== 'validate') { await refresh(); setMessage(action === 'stage' ? 'Renewal accepted. It activates at its start time after revalidation.' : action === 'revocations/import' ? 'Signed revocation applied.' : 'License installed successfully.'); }
      else setMessage(data.stageable ? 'Signature verified. This future renewal can be staged.' : 'License verified. Review the details below, then import to activate it.');
    } catch (failure: any) {
      setPreview(undefined); setError(true);
      setMessage(typeof failure?.response?.data?.detail === 'string' ? failure.response.data.detail : 'Could not complete the request. Check the license and try again.');
    } finally { setBusy(false); }
  };
  const downloadRequest = async () => {
    setBusy(true); setMachineError('');
    try {
      const { data } = await api.get<{ machine_id: string }>('/licensing/machine');
      const contents = createLicenseRequest(data.machine_id);
      setMachineId(data.machine_id);
      const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url; link.download = `Intelli-${data.machine_id.slice(7, 19)}.lrq`;
      document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setMachineError('Could not export the request. Check the local machine identity helper and try again.');
    } finally { setBusy(false); }
  };
  const license = state.license;
  const active = state.valid && !!license && Date.now() >= Date.parse(license.starts_at) && Date.now() < Date.parse(license.expires_at);
  const expiring = active && Date.parse(license!.expires_at) - Date.now() < 7 * 86400000;
  return <div className="license-page">
    <header className="license-heading"><div><div className="license-eyebrow">ADMINISTRATION / LICENSING</div><h1><KeyRound size={26} aria-hidden="true" />License management</h1><p>Your installation, entitlements and renewal workflow in one place.</p></div>
      <button className="license-button" onClick={async () => { setRefreshing(true); try { await refresh(); } finally { setRefreshing(false); } }} disabled={busy || loading || refreshing}><RefreshCw size={16} aria-hidden="true" />{refreshing ? 'Refreshing…' : 'Refresh status'}</button></header>
    <div className="license-overview" aria-label="License overview">
      <div className="license-metric"><ShieldCheck size={20} aria-hidden="true" /><span>License status</span><strong>{loading ? 'Checking…' : active ? expiring ? 'Expiring soon' : 'Active' : 'Not active'}</strong><small>{active ? 'Installation is licensed' : 'Review license details below'}</small></div>
      <div className="license-metric"><Box size={20} aria-hidden="true" /><span>Asset capacity</span><strong>{state.usage?.assets ?? '—'} <small>/ {formatCapacity(license?.max_assets)}</small></strong><small>Assets in this installation</small></div>
      <div className="license-metric"><Users size={20} aria-hidden="true" /><span>User capacity</span><strong>{state.usage?.users ?? '—'} <small>/ {formatCapacity(license?.max_users)}</small></strong><small>Active and inactive accounts</small></div>
      <div className="license-metric"><Layers size={20} aria-hidden="true" /><span>Entitlements</span><strong>{license?.features.length ?? '—'} <small>features</small></strong><small>{license ? `${license.pages.length} enabled pages` : 'Available after activation'}</small></div>
    </div>
    <div className="license-workspace">
    <section className="license-card license-current" aria-labelledby="license-status-heading">
      <div className="license-card-heading"><h2 id="license-status-heading"><ShieldCheck size={20} aria-hidden="true" />Current license</h2><span className={`license-badge ${active && !expiring ? 'is-active' : 'is-inactive'}`} role="status">{loading ? 'Checking…' : active ? expiring ? 'Expires soon' : 'Active' : 'Not active'}</span></div>
      {!active && !loading && <p className="license-notice">{state.message || 'No active license. Import a valid license below to restore access.'}</p>}
      {license ? <><div className="license-details"><div><span>Edition</span><strong>{license.edition}</strong></div><div><span>Organization</span><strong>{license.organization_id}</strong></div><div><span>Customer</span><strong>{license.customer_id}</strong></div><div><span>Valid from</span><strong>{formatDate(license.starts_at)}</strong></div><div><span>Expires</span><strong>{formatDate(license.expires_at)}</strong></div><div><span>Sequence</span><strong>{license.sequence}</strong></div></div>
        <p className="license-muted license-binding">Machine binding: {license.machine_id || "Legacy license — reissue required"}</p>
        <p className="license-muted">Dates use your local time zone. Access ends at the expiry time.</p>
        <div className="license-usage">{(['assets', 'users'] as const).map(resource => { const used = state.usage?.[resource]; const limit = resource === 'assets' ? license.max_assets : license.max_users; return <div key={resource}><div className="license-usage-label"><span>{resource === 'assets' ? 'Assets' : 'Users'}</span><strong>{used ?? '—'} <small>/ {formatCapacity(limit)}</small></strong></div>{limit !== UNLIMITED_CAPACITY && <progress aria-label={`${resource} capacity used`} value={used === undefined ? undefined : Math.min(used, Math.max(limit, 1))} max={Math.max(limit, 1)} />}<p className="license-muted">{resource === 'users' ? 'Includes active and inactive users.' : 'Total assets in this installation.'}</p></div>; })}</div>
        <details className="license-entitlements"><summary>Enabled features ({license.features.length}) and pages ({license.pages.length})</summary><div className="license-tags">{license.features.map(feature => <span key={feature}>{readable(feature)}</span>)}</div><ul>{license.pages.map(page => <li key={page}><Link to={page}>{page}</Link></li>)}</ul></details><p className="license-muted license-id">License ID: {license.license_id}</p></> : !loading && <p>Your license details and usage will appear here after import.</p>}
    </section>
    <section className="license-card" aria-labelledby="page-access-heading">
      <h2 id="page-access-heading">Page license coverage</h2>
      <p>License access for application pages. Your role and permissions also apply. License management and database recovery remain available separately.</p>
      <details className="license-entitlements"><summary>Review all licensed pages</summary><ul>
        {Object.keys(pageFeatures).filter(page => page !== '/admin/database').sort().map(page => {
          const enabled = active && licensedPageAllowed(license, page);
          return <li key={page}>{page} — {readable(pageFeatures[page])}: <strong>{enabled ? 'Licensed' : 'Unavailable'}</strong></li>;
        })}
      </ul></details>
    </section>
    {state.pending && <p className="license-notice license-pending">Renewal sequence {state.pending.sequence} is staged.{state.pending.activation_error ? ` Activation blocked: ${state.pending.activation_error}` : " It will activate at its signed start time after revalidation."}</p>}
    {admin && <section className="license-card license-machine" aria-labelledby="machine-identity-heading">
      <div className="license-section-label">INSTALLATION IDENTITY</div><h2 id="machine-identity-heading"><Server size={20} aria-hidden="true" />License this server</h2>
      <p>Give this ID to your license provider. A license issued for another machine will not activate here.</p>
      {machineId ? <label className="license-token">Machine ID<textarea readOnly value={machineId} rows={2} spellCheck={false} aria-label="This server machine ID" /></label> : <p role="status">{machineError || 'Reading server identity…'}</p>}
      <button className="license-button" disabled={busy} onClick={() => void downloadRequest()}><Download size={16} aria-hidden="true" />Download request (.lrq)</button>
      <p className="license-muted">Send the .lrq file to your license provider. It contains this machine ID, not a license or private keys.</p>
      {machineError && machineId && <p role="alert" className="license-notice is-error">{machineError}</p>}
      <p className="license-muted">Docker rebuilds do not change this ID. Server replacement requires a new license.</p>
    </section>}
    {admin ? <section className="license-card license-import" aria-labelledby="license-import-heading"><div className="license-section-label">LICENSE LIFECYCLE</div><h2 id="license-import-heading"><Upload size={20} aria-hidden="true" />Import or renew license</h2><p>Choose the signed file supplied by Dynasoft Applied Systems Pvt. Ltd., or paste its contents. Validate it before importing.</p>
      <ol className="license-steps" aria-label="Import workflow"><li><span>1</span>Choose license</li><li><span>2</span>Validate & review</li><li><span>3</span>Activate or stage</li></ol><label className="license-file"><Upload size={24} aria-hidden="true" /><strong>Choose a signed license file</strong><span className="license-muted">.lic, .json or .license · Up to 64 KiB</span><input type="file" accept=".lic,.json,.license,application/json" disabled={busy} onChange={async event => {
        const file = event.target.files?.[0]; const version = ++fileRead.current; update(''); setFileName(file?.name || ''); if (!file) return;
        if (file.size > 65536) { setError(true); setMessage('License file must not exceed 64 KiB.'); return; }
        setBusy(true);
        try { const value = await file.text(); if (version === fileRead.current) update(value); }
        catch { if (version === fileRead.current) { setError(true); setMessage('Could not read the selected file.'); } }
        finally { if (version === fileRead.current) setBusy(false); }
      }} />{fileName && <span className="license-muted">Selected: {fileName}</span>}</label>
      <label className="license-token">Or paste signed license<textarea value={token} onChange={event => { ++fileRead.current; setFileName(''); update(event.target.value); }} maxLength={65536} disabled={busy} spellCheck={false} placeholder="Paste the complete signed license here" /></label>
      {message && <p className={`license-notice ${error ? 'is-error' : ''}`} role={error ? 'alert' : 'status'}>{message}</p>}
      {preview && <div className="license-preview"><h3>Verified license ready to import</h3><p><strong>{preview.edition}</strong> · {preview.organization_id} · {preview.customer_id}</p><p>Licensed machine: {preview.machine_id || "Not machine-bound"}</p><p>{formatCapacity(preview.max_assets)} assets · {formatCapacity(preview.max_users)} users · Sequence {preview.sequence}</p><p>{formatDate(preview.starts_at)} — {formatDate(preview.expires_at)}</p><details><summary>Review enabled features and pages</summary><p>{preview.features.map(readable).join(', ') || 'No features'}</p><ul>{preview.pages.map(page => <li key={page}>{page}</li>)}</ul></details><p>Import activates a current license. Staging keeps the current license until the renewal starts and passes activation checks.</p></div>}
      <div className="license-actions"><button className="license-button" disabled={busy || !token.trim()} onClick={() => void submit('validate')}>Validate license</button><button className="license-button is-primary" disabled={busy || !preview} onClick={() => void submit(stageable ? 'stage' : 'import')}>{busy ? 'Working…' : stageable ? 'Stage verified renewal' : 'Import verified license'}</button></div>
    <details className="license-danger"><summary><AlertTriangle size={16} aria-hidden="true" />Advanced: signed revocation</summary><p>Only apply a revocation supplied by your license provider. This stops access under the revoked license.</p><button className="license-button is-danger" disabled={busy || !token.trim()} onClick={() => { if (window.confirm("Apply this provider-signed revocation? Access under the revoked license will stop.")) void submit("revocations/import"); }}>Apply signed revocation</button></details></section> : <p>Contact your administrator to import or renew the license.</p>}
    </div>
    <footer className="license-footer"><ShieldCheck size={14} aria-hidden="true" />Signed licenses are verified by the server before activation. All dates use your local time zone.</footer>
  </div>;
}
