import { useEffect, useState, type CSSProperties } from 'react';
import api from '../../api/axios';
import { useTheme } from '../../context/ThemeContext';

type Values = { host: string; port: number; database: string; username: string; sslmode: string };
type Configuration = { values: Values; password_set: boolean; restart_required: boolean; restart_available: boolean;
  active: { host: string; port: number; database: string }; backup_available: boolean; restore_available: boolean };
const endpoint = '/database-configuration';

export default function DatabaseConfigurationPage() {
  const { theme } = useTheme();
  const [saved, setSaved] = useState<Configuration | null>(null);
  const [values, setValues] = useState<Values | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [archive, setArchive] = useState<File | null>(null);
  const [confirmation, setConfirmation] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [restored, setRestored] = useState(false);
  const [restartRequested, setRestartRequested] = useState(false);
  const install = (data: Configuration) => { setSaved(data); setValues(data.values); setPassword(''); };
  useEffect(() => { api.get<Configuration>(endpoint).then(r => install(r.data))
    .catch(() => setError('Unable to load database configuration. Check your connection and administrator access.')); }, []);
  const dirty = !!saved && (JSON.stringify(values) !== JSON.stringify(saved.values) || !!password);
  const run = async (label: string, action: () => Promise<void>) => {
    setBusy(label); setError(''); setNotice('');
    try { await action(); } catch (e: any) {
      let detail = e?.response?.data;
      if (detail instanceof Blob) { try { detail = JSON.parse(await detail.text()); } catch { detail = null; } }
      setError(typeof detail?.detail === 'string' ? detail.detail : 'The operation failed. Check the server connection and try again.');
    } finally { setBusy(''); }
  };
  const panel: CSSProperties = { padding: 24, border: `1px solid ${theme.colors.border}`, borderRadius: 12,
    background: theme.colors.surface, marginBottom: 20 };
  const input: CSSProperties = { display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 8,
    padding: 10, borderRadius: 6, background: theme.colors.surfaceAlt, color: theme.colors.textPrimary,
    border: `1px solid ${theme.colors.border}` };
  const button: CSSProperties = { padding: '10px 16px', borderRadius: 6, cursor: 'pointer',
    border: `1px solid ${theme.colors.border}`, background: theme.colors.surfaceAlt, color: theme.colors.textPrimary };
  return <main style={{ padding: 24, maxWidth: 1100, margin: '0 auto', color: theme.colors.textPrimary }}>
    <h1>Database configuration</h1>
    <p>Connect the platform to PostgreSQL and manage database backups.</p>
    {error && <p role="alert" style={{ color: '#ef7777' }}>{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!values || !saved ? <p>{error ? 'Reload this page to retry.' : 'Loading configuration…'}</p> : <>
      <section style={panel}>
        <h2>Connection details</h2>
        <p>Active connection: {saved.active.host}:{saved.active.port} / {saved.active.database}</p>
        {saved.restart_required && <p role="status">Saved changes are pending. Restart all backend services to apply this connection.</p>}
        <button style={button} type="button" disabled={!!busy || dirty || restartRequested || !saved.restart_available}
          onClick={() => {
            if (!window.confirm('Restart the backend API and its background services? Active connections will be interrupted. You may need to sign in again.')) return;
            void run('Requesting restart', async () => {
              const response = await api.post(endpoint + '/restart');
              setRestartRequested(true); setRestored(true); setNotice(response.data.message);
            });
          }}>Restart backend services</button>
        {!saved.restart_available && <p>Restart through your deployment manager; this server does not support restarting from the portal.</p>}
        {dirty && <p>Save connection changes before restarting.</p>}
        {restartRequested && <p role="status">Restart requested. Allow services to start, then <a href="/login">sign in again</a> to verify the active connection.</p>}
        <form onSubmit={event => { event.preventDefault(); void run('Saving', async () => {
          const response = await api.put<Configuration>(endpoint, { ...values, ...(password ? { password } : {}) });
          install(response.data); setConfirmation(''); setAcknowledged(false);
          setNotice('Connection verified and saved. Restart all backend services if the active connection has changed.');
        }); }}>
          <fieldset disabled={!!busy || restored} style={{ border: 0, padding: 0, margin: 0 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 20 }}>
              {(['host', 'port', 'database', 'username'] as const).map(key => <label key={key}>
                {{host: 'Host', port: 'Port', database: 'Database name', username: 'Username'}[key]}
                <input style={input} required type={key === 'port' ? 'number' : 'text'} value={values[key]}
                  min={key === 'port' ? 1 : undefined} max={key === 'port' ? 65535 : undefined}
                  onChange={e => setValues({ ...values, [key]: key === 'port' ? Number(e.target.value) : e.target.value })} />
              </label>)}
              <label>Password<input style={input} type="password" autoComplete="new-password" value={password}
                placeholder={saved.password_set ? 'Leave blank to keep saved password' : 'Enter password'}
                onChange={e => setPassword(e.target.value)} /></label>
              <label>SSL mode<select style={input} value={values.sslmode} onChange={e => setValues({ ...values, sslmode: e.target.value })}>
                {['disable', 'prefer', 'require', 'verify-ca', 'verify-full'].map(mode => <option key={mode}>{mode}</option>)}
              </select></label>
            </div>
            <div style={{ display: 'flex', gap: 12, marginTop: 24 }}>
              <button style={button} type="button" onClick={() => void run('Testing connection', async () => {
                await api.post(endpoint + '/test', { ...values, ...(password ? { password } : {}) }); setNotice('Connection successful.');
              })}>Test connection</button>
              <button style={button} type="submit">Save connection</button>
            </div>
          </fieldset>
        </form>
      </section>
      <section style={panel}>
        <h2>Backup & restore</h2>
        <p>Target: <strong>{saved.values.host}:{saved.values.port} / {saved.values.database}</strong> (saved connection).</p>
        {dirty && <p>Save your connection changes before taking a backup or restoring.</p>}
        <p>Backups include database data and schema. Configuration files, media, and external services are not included.</p>
        {!saved.backup_available && <p>Install pg_dump on the backend server to enable backups.</p>}
        <button style={button} disabled={!!busy || dirty || restored || !saved.backup_available} onClick={() => void run('Creating backup', async () => {
          const result = await api.post(endpoint + '/backup', null, { responseType: 'blob' });
          const url = URL.createObjectURL(result.data); const link = document.createElement('a');
          link.href = url; link.download = `c2-database-${new Date().toISOString().replace(/[:.]/g, '-')}.dump`;
          document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
          setNotice('Backup download started. Store the file securely; it contains sensitive database data.');
        })}>Download backup</button>
        <hr style={{ margin: '24px 0', borderColor: theme.colors.border }} />
        <h3>Restore a backup</h3>
        <p>Restore replaces objects contained in the backup, including user accounts. Take a fresh backup first, pause database writers, and use only trusted archives. Restart backend services and sign in again after restoring.</p>
        {!saved.restore_available && <p>Install pg_restore on the backend server to enable restores.</p>}
        <fieldset disabled={!!busy || dirty || restored || !saved.restore_available} style={{ border: 0, padding: 0 }}>
          <label>PostgreSQL custom-format backup (.dump, maximum 512 MiB)
            <input style={input} type="file" accept=".dump,.backup" onChange={e => {
              const file = e.target.files?.[0] ?? null;
              if (file && file.size > 512 * 1024 * 1024) { setError('Backup exceeds the 512 MiB limit.'); setArchive(null); }
              else { setError(''); setArchive(file); }
            }} /></label>
          <label style={{ display: 'block', marginTop: 16 }}>Type “{saved.values.database}” to confirm the target
            <input style={input} value={confirmation} autoComplete="off" onChange={e => setConfirmation(e.target.value)} /></label>
          <label style={{ display: 'block', margin: '16px 0' }}><input type="checkbox" checked={acknowledged}
            onChange={e => setAcknowledged(e.target.checked)} /> I have a recovery backup and understand this will replace existing data.</label>
          <button style={button} disabled={!archive || !acknowledged || confirmation !== saved.values.database}
            onClick={() => void run('Restoring database', async () => {
              const form = new FormData(); form.append('archive', archive!); form.append('confirmation', confirmation);
              const result = await api.post(endpoint + '/restore', form); setNotice(result.data.message); setRestored(true);
            })}>Restore database</button>
        </fieldset>
      </section>
    </>}
    {busy && <p role="status" aria-live="polite">{busy}… Keep this page open until the operation finishes.</p>}
  </main>;
}
