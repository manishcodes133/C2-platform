import { useEffect, useState, type CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTheme } from '../../context/ThemeContext';
import { getUsers, type UserRecord } from '../../api/users';
import { readSignInConfiguration, saveSignInConfiguration, type SignInConfiguration, type SignInValues, type CredentialName } from '../../api/signInConfiguration';

const providerNames = { entra: 'Microsoft Entra ID', windows: 'Windows integrated sign-in', ldap: 'Active Directory / LDAP' };
type Provider = keyof typeof providerNames;
type LinkRow = { user: string; identity: string };

export default function SignInConfigurationPage() {
  const { theme } = useTheme();
  const [params, setParams] = useSearchParams();
  const requested = params.get('provider') as Provider;
  const provider: Provider = requested in providerNames ? requested : 'entra';
  const [saved, setSaved] = useState<SignInConfiguration | null>(null);
  const [values, setValues] = useState<SignInValues | null>(null);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [links, setLinks] = useState<Record<'entra' | 'windows', LinkRow[]>>({ entra: [], windows: [] });
  const [uploads, setUploads] = useState<Partial<Record<CredentialName, string>>>({});
  const [cleared, setCleared] = useState<CredentialName[]>([]);
  const [files, setFiles] = useState<Partial<Record<CredentialName, string>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dirty, setDirty] = useState(false);
  const [reload, setReload] = useState(0);

  const install = (data: SignInConfiguration) => {
    setSaved(data); setValues(data.values);
    setLinks({ entra: Object.entries(data.values.ENTRA_USER_OBJECT_IDS).map(([user, identity]) => ({ user, identity })),
      windows: Object.entries(data.values.WINDOWS_USER_PRINCIPALS).map(([user, identity]) => ({ user, identity })) });
    setUploads({}); setFiles({}); setCleared([]); setDirty(false);
  };
  useEffect(() => {
    let current = true;
    setBusy(true); setError('');
    Promise.all([readSignInConfiguration(), getUsers()]).then(([config, accounts]) => {
      if (current) { install(config.data); setUsers(accounts.data); }
    }).catch(() => { if (current) setError('Could not load sign-in configuration. Retry to continue.'); })
      .finally(() => { if (current) setBusy(false); });
    return () => { current = false; };
  }, [reload]);
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty]);

  const change = <K extends keyof SignInValues>(key: K, value: SignInValues[K]) => {
    setValues(previous => previous ? { ...previous, [key]: value } : previous); setDirty(true); setNotice('');
  };
  const input: CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '11px 12px', minHeight: 42,
    border: `1px solid ${theme.colors.border}`, borderRadius: 8, background: theme.colors.surfaceAlt, color: theme.colors.textPrimary };
  const panel: CSSProperties = { padding: 22, border: `1px solid ${theme.colors.border}`, borderRadius: 12, background: theme.colors.surface };
  const grid: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 18 };
  const button: CSSProperties = { padding: '10px 16px', borderRadius: 8, border: `1px solid ${theme.colors.border}`,
    background: theme.colors.surfaceAlt, color: theme.colors.textPrimary, cursor: 'pointer' };

  async function upload(name: CredentialName, file?: File) {
    if (!file) return;
    if (file.size > 256 * 1024) { setError('Credential files must be 256 KB or smaller.'); return; }
    try {
      const value = name === 'keytab_base64'
        ? btoa(Array.from(new Uint8Array(await file.arrayBuffer()), byte => String.fromCharCode(byte)).join(''))
        : await file.text();
      setUploads(old => ({ ...old, [name]: value })); setFiles(old => ({ ...old, [name]: file.name }));
      setCleared(old => old.filter(item => item !== name)); setDirty(true); setNotice(''); setError('');
    } catch { setError('Could not read that file. Select it again.'); }
  }
  async function save() {
    if (!saved || !values) return;
    const normalized: Record<string, Record<string, string>> = {};
    for (const method of ['entra', 'windows'] as const) {
      normalized[method] = {};
      const identities = new Set<string>();
      for (const row of links[method]) {
        const identity = row.identity.trim();
        if (!row.user || !identity) { setError('Choose a C2 account and enter an identity for each account link.'); return; }
        if (normalized[method][row.user] || identities.has(identity)) { setError('Each C2 account and external identity can appear only once per provider.'); return; }
        normalized[method][row.user] = identity; identities.add(identity);
      }
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await saveSignInConfiguration({ revision: saved.revision, values: { ...values,
        ENTRA_USER_OBJECT_IDS: normalized.entra, WINDOWS_USER_PRINCIPALS: normalized.windows },
        ...uploads, clear_credentials: cleared });
      install(response.data); setNotice('Configuration saved and applied. New sign-ins use these settings.');
    } catch (failure: any) {
      const detail = failure?.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'Configuration could not be saved. Check the fields and try again.');
    } finally { setBusy(false); }
  }

  if (!values || !saved) return <div role={error ? 'alert' : 'status'}>{error || 'Loading sign-in configuration…'}
    {error && <button type="button" style={button} onClick={() => setReload(value => value + 1)}>Retry</button>}</div>;

  const field = (label: string, key: keyof SignInValues, hint: string, numeric = false) => <label style={{ display: 'grid', gap: 7 }}>
    <span>{label}</span><input style={input} type={numeric ? 'number' : 'text'} value={String(values[key])}
      onChange={event => change(key, numeric ? Number(event.target.value) : event.target.value)} disabled={busy} autoComplete="off" />
    <small style={{ color: theme.colors.textSecondary }}>{hint}</small>
  </label>;
  const credential = (name: CredentialName, label: string, accept: string) => <label style={{ display: 'grid', gap: 8 }}>
    <span>{label}</span><input key={saved.revision + name} type="file" accept={accept} disabled={busy}
      onChange={event => void upload(name, event.target.files?.[0])} style={input} />
    <small style={{ color: theme.colors.textSecondary }}>{files[name] ? `Ready to save: ${files[name]}`
      : cleared.includes(name) ? 'Will be removed when you save' : saved.credentials[name] ? 'Credential stored. Upload only to replace it.' : 'No credential stored'}</small>
    {saved.credentials[name] && <span><button type="button" style={button} disabled={busy || cleared.includes(name)} onClick={() => {
      setCleared(old => [...old.filter(item => item !== name), name]); setUploads(old => ({ ...old, [name]: undefined })); setFiles(old => ({ ...old, [name]: undefined })); setDirty(true);
    }}>Remove stored credential</button></span>}
  </label>;
  const enabledKey = provider === 'entra' ? 'ENTRA_ENABLED' : provider === 'windows' ? 'WINDOWS_SSO_ENABLED' : 'LDAP_ENABLED';

  return <div style={{ display: 'grid', gap: 20, color: theme.colors.textPrimary }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
      <div><Link to="/admin/users" onClick={event => { if (dirty && !window.confirm('Discard your unsaved configuration changes?')) event.preventDefault(); }}>← Identity &amp; Access</Link>
        <p style={{ color: theme.colors.textSecondary }}>Configure organization sign-in and link work accounts to existing C2 users.</p></div>
      <span style={{ color: theme.colors.textSecondary }}>{dirty ? 'Unsaved changes' : saved.updated_at ? `Saved ${new Date(saved.updated_at).toLocaleString()}` : 'Using deployment defaults'}</span>
    </div>
    {error && <div role="alert" style={{ ...panel, color: theme.colors.danger }}>{error}</div>}
    {notice && <div role="status" style={panel}>{notice}</div>}
    <section style={panel}>
      <h2 style={{ marginTop: 0, fontSize: 18 }}>Shared SSO settings</h2>
      <div style={grid}>
        {field('Public API URL', 'SSO_PUBLIC_API_URL', 'HTTPS address reachable by users, for example https://c2.example.com:8443')}
        <label style={{ display: 'grid', gap: 7 }}><span>Application URL</span><select style={input} value={values.SSO_FRONTEND_URL} disabled={busy}
          onChange={event => change('SSO_FRONTEND_URL', event.target.value)}><option value="">Select an approved HTTPS origin</option>
          {saved.allowed_origins.filter(origin => origin.startsWith('https://')).map(origin => <option key={origin}>{origin}</option>)}</select>
          <small style={{ color: theme.colors.textSecondary }}>Must share the API hostname. Additional origins are approved in deployment settings.</small></label>
        {field('SSO session duration (minutes)', 'SSO_SESSION_MAX_MINUTES', 'Between 1 and 60 minutes', true)}
      </div>
    </section>
    <div role="tablist" aria-label="Sign-in providers" style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
      {(Object.keys(providerNames) as Provider[]).map(key => <button type="button" role="tab" aria-selected={provider === key} key={key}
        style={{ ...button, borderColor: provider === key ? '#4e8cff' : theme.colors.border, flex: '1 1 220px', textAlign: 'left' }}
        onClick={() => setParams({ view: 'sign-in', provider: key })}><strong>{providerNames[key]}</strong>
        <small style={{ display: 'block', marginTop: 5 }}>{saved.providers[key].enabled ? 'Enabled' : saved.providers[key].configured ? 'Configured · disabled' : 'Not configured'}</small></button>)}
    </div>
    <section role="tabpanel" aria-label={providerNames[provider]} style={panel}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 22 }}>
        <h2 style={{ margin: 0, fontSize: 20 }}>{providerNames[provider]}</h2>
        <label><input type="checkbox" checked={values[enabledKey]} disabled={busy} onChange={event => change(enabledKey, event.target.checked)} /> Enable sign-in</label>
      </div>
      <div style={grid}>
        {provider === 'entra' && <>
          {field('Tenant ID', 'ENTRA_TENANT_ID', 'Directory (tenant) UUID from your Entra app registration')}
          {field('Application / client ID', 'ENTRA_CLIENT_ID', 'Application (client) UUID from your Entra app registration')}
          <label style={{ display: 'grid', gap: 7 }}><span>Client secret</span><input type="password" style={input} autoComplete="new-password" value={uploads.client_secret || ''}
            disabled={busy} placeholder={saved.credentials.client_secret ? 'Stored — leave blank to keep' : 'Enter the client secret value'} onChange={event => {
              setUploads(old => ({ ...old, client_secret: event.target.value || undefined })); setDirty(true);
            }} /><small style={{ color: theme.colors.textSecondary }}>Stored encrypted. Existing secret values are never displayed.</small></label>
          <div><strong>Redirect URI</strong><p style={{ overflowWrap: 'anywhere', color: theme.colors.textSecondary }}>{values.SSO_PUBLIC_API_URL ? `${values.SSO_PUBLIC_API_URL.replace(/\/$/, '')}/auth/sso/entra/callback` : 'Enter the public API URL above.'}</p>
            <small>Register this exact URI as a Web redirect URI in Entra.</small></div>
        </>}
        {provider === 'windows' && <>
          {field('HTTP service principal', 'WINDOWS_SERVICE_PRINCIPAL', 'HTTP/c2.example.com@EXAMPLE.COM')}
          {credential('keytab_base64', 'Kerberos keytab', '.keytab')}
          <p style={{ color: theme.colors.textSecondary }}>Use a domain-connected browser and a keytab issued for the API hostname. Your domain administrator must allow integrated authentication for this hostname.</p>
        </>}
        {provider === 'ldap' && <>
          {field('Directory server hostname', 'LDAP_HOST', 'For example dc.example.com — no URL scheme')}
          {field('Port', 'LDAP_PORT', '636 for LDAPS or 389 for StartTLS', true)}
          <label style={{ display: 'grid', gap: 7 }}>Transport<select style={input} value={values.LDAP_USE_STARTTLS ? 'starttls' : 'ldaps'} disabled={busy} onChange={event => {
            change('LDAP_USE_STARTTLS', event.target.value === 'starttls'); change('LDAP_PORT', event.target.value === 'starttls' ? 389 : 636);
          }}><option value="ldaps">LDAPS (TLS)</option><option value="starttls">StartTLS</option></select></label>
          {credential('ldap_ca_pem', 'Trusted CA certificate (optional)', '.pem,.crt,.cer')}
          {field('Connection timeout (seconds)', 'LDAP_TIMEOUT_SECONDS', 'Between 1 and 30 seconds', true)}
          {field('Directory session duration (minutes)', 'LDAP_SESSION_MAX_MINUTES', 'Between 1 and 60 minutes', true)}
        </>}
      </div>
      {provider !== 'ldap' ? <div style={{ marginTop: 28 }}>
        <h3 style={{ fontSize: 16 }}>Linked accounts</h3><p style={{ color: theme.colors.textSecondary }}>Only linked C2 users can sign in. Their existing roles and active status still apply.</p>
        {links[provider].map((row, index) => <div key={index} style={{ ...grid, marginBottom: 10, alignItems: 'center' }}>
          <select aria-label={`C2 account ${index + 1}`} style={input} disabled={busy} value={row.user} onChange={event => {
            setLinks(old => ({ ...old, [provider]: old[provider].map((item, i) => i === index ? { ...item, user: event.target.value } : item) })); setDirty(true);
          }}><option value="">Select C2 account</option>{users.map(user => <option key={user.id} value={user.id}>{user.username}{user.is_active ? '' : ' (inactive)'}</option>)}</select>
          <input aria-label={`External identity ${index + 1}`} style={input} disabled={busy} value={row.identity}
            placeholder={provider === 'entra' ? 'Entra user object UUID' : 'user@REALM'} onChange={event => {
              setLinks(old => ({ ...old, [provider]: old[provider].map((item, i) => i === index ? { ...item, identity: event.target.value } : item) })); setDirty(true);
            }} />
          <button type="button" style={button} disabled={busy} onClick={() => { setLinks(old => ({ ...old, [provider]: old[provider].filter((_, i) => i !== index) })); setDirty(true); }}>Remove link</button>
        </div>)}
        <button type="button" style={button} disabled={busy} onClick={() => { setLinks(old => ({ ...old, [provider]: [...old[provider], { user: '', identity: '' }] })); setDirty(true); }}>+ Link account</button>
      </div> : <p style={{ marginTop: 22, color: theme.colors.textSecondary }}>Link LDAP users by choosing Active Directory / LDAP and entering their distinguished name on the Users page. Directory passwords are never entered here.</p>}
    </section>
    <div style={{ ...panel, display: 'flex', justifyContent: 'space-between', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
      <small style={{ color: theme.colors.textSecondary }}>Saving applies all tabs. Required configuration is validated before a provider can be enabled. External sign-in must be tested with a linked account.</small>
      <div style={{ display: 'flex', gap: 10 }}><button type="button" style={button} disabled={busy} onClick={() => {
        if (!dirty || window.confirm('Discard unsaved changes and reload configuration?')) { setReload(value => value + 1); setNotice(''); }
      }}>Reload</button><button type="button" disabled={busy || !dirty} style={{ ...button, background: '#2563eb', color: '#fff', opacity: busy || !dirty ? .6 : 1 }} onClick={() => void save()}>{busy ? 'Saving…' : 'Save configuration'}</button></div>
    </div>
  </div>;
}
