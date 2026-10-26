import { useCallback, useEffect, useState } from 'react';
import { getPermissions, getPermissionCatalog, syncPermissionCatalog, type Permission } from '../../api/permissions';
import { assignPermissionToRole, removePermissionFromRole, getDirectPermissions, getEffectivePermissions, type Role } from '../../api/roles';
import { useTheme } from '../../context/ThemeContext';

type Row = Omit<Permission, 'id'> & { id?: number; current: boolean };
type Access = { direct: number[]; effective: { resource: string; action: string; scope: string }[] };
const key = (p: {resource: string; action: string}) => `${p.resource}:${p.action}`;
const label = (value: string) => value.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
const message = (error: any) => typeof error?.response?.data?.detail === 'string' ? error.response.data.detail : 'Could not update permissions. Please retry.';

export default function PermissionMatrix({ roles }: { roles: Role[] }) {
  const { theme } = useTheme();
  const [rows, setRows] = useState<Row[]>([]);
  const [access, setAccess] = useState<Record<number, Access>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('current');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [stored, catalog, grants] = await Promise.all([
        getPermissions(), getPermissionCatalog(), Promise.all(roles.map(async role => {
          const [direct, effective] = await Promise.all([getDirectPermissions(role.id), getEffectivePermissions(role.id)]);
          return [role.id, { direct: direct.data, effective: effective.data }] as const;
        })),
      ]);
      const current = new Set(catalog.data.map(key));
      const byKey = new Map(stored.data.map(p => [key(p), p]));
      setRows([...catalog.data.map(p => ({ ...p, ...byKey.get(key(p)), current: true })),
        ...stored.data.filter(p => !current.has(key(p))).map(p => ({ ...p, current: false }))]
        .sort((a, b) => key(a).localeCompare(key(b))));
      setAccess(Object.fromEntries(grants));
    } catch (err) { setAccess({}); setError(message(err)); }
    finally { setLoading(false); }
  }, [roles]);
  useEffect(() => { void load(); }, [load]);
  const sync = async () => {
    setBusy(true); setNotice('');
    try { const result = await syncPermissionCatalog(); await load(); setNotice(`${result.data.added} permissions added. Existing role assignments preserved.`); }
    catch (err) { setError(message(err)); } finally { setBusy(false); }
  };
  const toggle = async (role: Role, row: Row, direct: boolean) => {
    if (row.id === undefined) return;
    setBusy(true); setError(''); setNotice('');
    try {
      if (direct) await removePermissionFromRole(role.id, row.id);
      else await assignPermissionToRole(role.id, row.id);
      await load(); setNotice(`${role.name}: ${key(row)} direct grant ${direct ? 'removed' : 'added'}.`);
    } catch (err) { setError(message(err)); } finally { setBusy(false); }
  };
  const missing = rows.filter(row => row.current && row.id === undefined).length;
  const visible = rows.filter(row => (filter === 'all' || row.current) && `${label(row.resource)} ${row.action} ${row.scope}`.toLowerCase().includes(search.toLowerCase()));
  const cell = { padding: '12px', borderBottom: `1px solid ${theme.colors.border}` };
  const control = { padding: '9px 12px', border: `1px solid ${theme.colors.border}`, borderRadius: 8, background: theme.colors.surfaceAlt, color: theme.colors.textPrimary };
  return <section style={{ color: theme.colors.textPrimary }} aria-labelledby="permission-matrix-title">
    <h3 id="permission-matrix-title">Permission Matrix</h3>
    <p style={{ color: theme.colors.textSecondary }}>Read grants viewing access; write grants modification or control access. Licensing and endpoint-specific administrator restrictions still apply.</p>
    <p style={{ color: theme.colors.textSecondary }}>Checked boxes are direct grants. Inherited or wildcard access is shown separately and must be removed at its source. ADMIN has built-in access. Scope is shown as stored; current authorization evaluates resource and action.</p>
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
      <input aria-label="Search permissions" placeholder="Search features or permissions" value={search} onChange={e => setSearch(e.target.value)} style={control} />
      <select aria-label="Permission filter" value={filter} onChange={e => setFilter(e.target.value)} style={control}>
        <option value="current">Current feature permissions</option><option value="all">All stored and current permissions</option>
      </select>
      <button style={control} disabled={loading || busy} onClick={() => void sync()}>Sync current features{missing ? ` (${missing} missing)` : ''}</button>
      <button style={control} disabled={loading || busy} onClick={() => void load()}>Refresh</button>
    </div>
    {error && <p role="alert" style={{ color: theme.colors.danger }}>{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {loading && <p role="status">Loading permissions…</p>}
    <div tabIndex={0} aria-label="Scrollable permission matrix" style={{ overflow: 'auto', maxHeight: 600, border: `1px solid ${theme.colors.border}`, borderRadius: 10 }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', background: theme.colors.surface }}>
        <thead style={{ position: 'sticky', top: 0, zIndex: 2, background: theme.colors.surfaceAlt }}><tr>
          <th scope="col" style={{ ...cell, textAlign: 'left' }}>Feature / permission</th>
          {roles.map(role => <th scope="col" style={cell} key={role.id}>{role.name}</th>)}
        </tr></thead>
        <tbody>{visible.map(row => <tr key={key(row)}>
          <th scope="row" style={{ ...cell, textAlign: 'left', minWidth: 230, fontWeight: 400 }}>
            <strong>{label(row.resource)} · {label(row.action)}</strong><br /><small>{key(row)} · {row.scope}{!row.current ? ' · Additional / legacy' : ''}{row.id === undefined ? ' · Sync required' : ''}</small>
          </th>
          {roles.map(role => {
            const grants = access[role.id];
            const admin = role.name.toUpperCase() === 'ADMIN';
            const direct = row.id !== undefined && !!grants?.direct.includes(row.id);
            const effective = !!grants?.effective.some(p => (p.resource === row.resource || p.resource === '*') && (p.action === row.action || p.action === '*'));
            return <td style={{ ...cell, textAlign: 'center', minWidth: 125 }} key={role.id}>
              {admin ? <span title="Administrator access is built in and cannot be revoked here">Administrator</span> : <>
                <input type="checkbox" aria-label={`${role.name}: direct ${row.resource} ${row.action} permission`} checked={direct}
                  disabled={loading || busy || !grants || row.id === undefined} onChange={() => void toggle(role, row, direct)}
                  style={{ width: 18, height: 18, accentColor: theme.colors.primary }} />
                {effective && !direct && <small style={{ display: 'block' }}>Inherited / wildcard</small>}
              </>}
            </td>;
          })}
        </tr>)}</tbody>
      </table>
      {!loading && visible.length === 0 && <p style={{ padding: 16 }}>No matching permissions.</p>}
    </div>
  </section>;
}
