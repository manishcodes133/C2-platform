import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { deleteUser, getUsers, updateUser } from "../../api/users";
import { getRoles, type Role } from "../../api/roles";
import SignInFields, { type SignInMethod } from "./SignInFields";
import { useTheme } from "../../context/ThemeContext";
import { FaEdit, FaTrash, FaSave, FaTimes } from "react-icons/fa";

type UserRow = {
  sso_methods?: ("entra" | "windows")[];
  auth_provider?: SignInMethod;
  directory_dn?: string | null;
  auth_managed_by?: "users" | "deployment";
  id: string;
  username: string;
  email: string;
  role_id?: number | null;
  is_active?: boolean | null;
  is_mobile_user?: boolean | null;
  imei_number?: string | null;
};

type UsersTableProps = {
  refreshToken?: number;
  directoryAvailable?: boolean;
  directoryEnabled?: boolean;
};

export default function UsersTable({ refreshToken = 0, directoryAvailable = false, directoryEnabled = false }: UsersTableProps) {
  const { theme } = useTheme();

  const [editingMethod, setEditingMethod] = useState<SignInMethod>("local");
  const [editingDn, setEditingDn] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [rolesById, setRolesById] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);

  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editingUsername, setEditingUsername] = useState("");
  const [editingEmail, setEditingEmail] = useState("");
  const [editingRoleId, setEditingRoleId] = useState<number | "">("");
  const [editingIsActive, setEditingIsActive] = useState(true);
  const [editingIsMobileUser, setEditingIsMobileUser] = useState(false);
  const [editingImeiNumber, setEditingImeiNumber] = useState("");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const [usersRes, rolesRes] = await Promise.all([getUsers(), getRoles()]);
      setUsers(usersRes.data);
      setRoles(rolesRes.data);

      const roleMap = rolesRes.data.reduce((acc, r) => {
        acc[r.id] = r.name;
        return acc;
      }, {} as Record<number, string>);

      setRolesById(roleMap);
    } catch {
      setError("Could not load users. Refresh the page to retry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshToken]);

  // 🎨 Styles
  const input: React.CSSProperties = {
    height: 32,
    padding: "0 8px",
    borderRadius: 6,
    border: `1px solid ${theme.colors.border}`,
    background: theme.colors.surfaceAlt,
    color: theme.colors.textPrimary,
    fontSize: 12,
  };

  const iconBtn = (bg: string): React.CSSProperties => ({
    height: 30,
    width: 30,
    borderRadius: 6,
    border: "none",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    background: bg,
    color: "#fff",
  });

  // 🚀 Actions
  const startEdit = (u: UserRow) => {
    setEditingUserId(u.id);
    setEditingMethod(u.auth_provider ?? "local");
    setEditingDn(u.directory_dn ?? "");
    setNewPassword("");
    setError(null);
    setEditingUsername(u.username);
    setEditingEmail(u.email);
    setEditingRoleId(u.role_id ?? "");
    setEditingIsActive(u.is_active ?? true);
    setEditingIsMobileUser(Boolean(u.is_mobile_user));
    setEditingImeiNumber(u.imei_number ?? "");
  };

  const cancelEdit = () => {
    setEditingUserId(null);
  };

  const saveUser = async (id: string) => {
    if (busy) return;
    setBusy(true); setError(null);
    try {
    await updateUser(id, {
      auth_provider: editingMethod,
      directory_dn: editingMethod === "ldap" ? editingDn.trim() : null,
      ...(editingMethod === "local" && users.find(u => u.id === id)?.auth_provider === "ldap" ? { new_local_password: newPassword } : {}),
      username: editingUsername,
      email: editingEmail,
      role_id: editingRoleId === "" ? null : Number(editingRoleId),
      is_active: editingIsActive,
      is_mobile_user: editingIsMobileUser,
      imei_number: editingIsMobileUser ? editingImeiNumber.trim() || null : null,
    });
    setEditingUserId(null); setNewPassword("");
    await load();
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Could not save user. Check the fields and retry.");
    } finally { setBusy(false); }
  };

  const removeUser = async (id: string) => {
    if (busy || !window.confirm("Delete this C2 user account?")) return;
    try { setBusy(true); await deleteUser(id); await load(); }
    catch (err: any) { const detail = err?.response?.data?.detail; setError(typeof detail === "string" ? detail : "Could not delete user."); }
    finally { setBusy(false); }
  };

  if (loading) return <div role="status">Loading users...</div>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {error && <div role="alert" style={{ color: theme.colors.danger }}>{error}</div>}
      {editingUserId && <div style={{ padding: 14, border: `1px solid ${theme.colors.border}`, borderRadius: 10 }}>
        <h4 style={{ margin: "0 0 12px" }}>Sign-in settings for {users.find(u => u.id === editingUserId)?.username}</h4>
        <SignInFields method={editingMethod} onMethodChange={value => { setEditingMethod(value); setNewPassword(""); }}
          directoryDn={editingDn} onDirectoryDnChange={setEditingDn} password={newPassword} onPasswordChange={setNewPassword}
          needsPassword={users.find(u => u.id === editingUserId)?.auth_provider === "ldap"}
          directoryAvailable={directoryAvailable} managedByDeployment={users.find(u => u.id === editingUserId)?.auth_managed_by === "deployment"}
          disabled={busy} />
        {editingMethod === "ldap" && !directoryEnabled && <p style={{ color: theme.colors.textSecondary }}>This user cannot sign in until directory authentication is enabled.</p>}
        <p style={{ color: theme.colors.textSecondary }}>Use Save in the user row below to apply these settings.</p>
      </div>}

      <div
        style={{
          borderRadius: 12,
          overflowX: "auto",
          border: `1px solid ${theme.colors.border}`,
        }}
      >
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            fontSize: 13,
          }}
        >
          {/* 🔥 HEADER */}
          <thead
            style={{
              background: theme.colors.surfaceAlt,
              textTransform: "uppercase",
              fontSize: 12,
              letterSpacing: 0.5,
            }}
          >
            <tr>
              <th style={{ padding: 12, textAlign: "left" }}>Username</th>
              <th style={{ padding: 12, textAlign: "left" }}>Email</th>
              <th style={{ padding: 12, textAlign: "left" }}>Sign-in method</th>
              <th style={{ padding: 12, textAlign: "left" }}>Role</th>
              <th style={{ padding: 12, textAlign: "left" }}>Status</th>
              <th style={{ padding: 12, textAlign: "left" }}>Mobile User</th>
              <th style={{ padding: 12, textAlign: "left" }}>IMEI Number</th>
              <th style={{ padding: 12, textAlign: "center" }}>Actions</th>
            </tr>
          </thead>

          {/* 🔥 BODY */}
          <tbody>
            {users.map((u, i) => (
              <tr
                key={u.id}
                style={{
                  borderTop: `1px solid ${theme.colors.border}`,
                  background:
                    i % 2 === 0 ? "transparent" : theme.colors.surfaceAlt,
                }}
              >
                {/* USERNAME */}
                <td style={{ padding: 12 }}>
                  {editingUserId === u.id ? (
                    <input
                      value={editingUsername}
                      onChange={(e) => setEditingUsername(e.target.value)}
                      style={input}
                    />
                  ) : (
                    <>
                      {u.username}{" "}
                      <Link
                        to={`/admin/audit-logs?user_id=${encodeURIComponent(u.id)}`}
                        title="View this user's activity in the audit log"
                        style={{ fontSize: 11, color: theme.colors.primary }}
                      >
                        activity
                      </Link>
                    </>
                  )}
                </td>

                {/* EMAIL */}
                <td style={{ padding: 12 }}>
                  {editingUserId === u.id ? (
                    <input
                      value={editingEmail}
                      onChange={(e) => setEditingEmail(e.target.value)}
                      style={input}
                    />
                  ) : (
                    u.email
                  )}
                </td>

                <td style={{ padding: 12 }}>
                  <strong>{u.auth_provider === "ldap" ? "AD / LDAP" : "Local"}</strong>
                  {u.sso_methods?.map(method => <div key={method} style={{ fontSize: 12, color: theme.colors.textSecondary }}>
                    {method === 'entra' ? 'Microsoft Entra ID' : 'Windows SSO'} · linked
                  </div>)}
                  {u.auth_provider === "ldap" && <div style={{ maxWidth: 250, overflowWrap: "anywhere", color: theme.colors.textSecondary, fontSize: 12 }}>
                    {u.directory_dn}{!directoryEnabled && <div>Directory sign-in disabled</div>}
                  </div>}
                </td>
                {/* ROLE */}
                <td style={{ padding: 12 }}>
                  {editingUserId === u.id ? (
                    <select
                      value={editingRoleId}
                      onChange={(e) =>
                        setEditingRoleId(
                          e.target.value === "" ? "" : Number(e.target.value)
                        )
                      }
                      style={input}
                    >
                      <option value="">No role</option>
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  ) : u.role_id ? (
                    rolesById[u.role_id]
                  ) : (
                    "-"
                  )}
                </td>

                {/* STATUS (ACTIVE / INACTIVE) */}
                <td style={{ padding: 12 }}>
                  {editingUserId === u.id ? (
                    <label
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        cursor: "pointer",
                        whiteSpace: "nowrap",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={editingIsActive}
                        onChange={(e) => setEditingIsActive(e.target.checked)}
                      />
                      Active
                    </label>
                  ) : (
                    <span
                      style={{
                        padding: "3px 8px",
                        borderRadius: 999,
                        fontSize: 11,
                        fontWeight: 600,
                        color: "#fff",
                        background: u.is_active === false ? theme.colors.danger : theme.colors.success,
                      }}
                    >
                      {u.is_active === false ? "Inactive" : "Active"}
                    </span>
                  )}
                </td>

                {/* IS MOBILE USER */}
                <td style={{ padding: 12 }}>
                  {editingUserId === u.id ? (
                    <input
                      type="checkbox"
                      checked={editingIsMobileUser}
                      onChange={(e) => {
                        setEditingIsMobileUser(e.target.checked);
                        if (!e.target.checked) setEditingImeiNumber("");
                      }}
                    />
                  ) : u.is_mobile_user ? (
                    "Yes"
                  ) : (
                    "No"
                  )}
                </td>

                {/* IMEI NUMBER — only shown/editable when Is Mobile User is set */}
                <td style={{ padding: 12 }}>
                  {editingUserId === u.id ? (
                    editingIsMobileUser ? (
                      <input
                        value={editingImeiNumber}
                        onChange={(e) => setEditingImeiNumber(e.target.value)}
                        style={input}
                      />
                    ) : (
                      "-"
                    )
                  ) : u.is_mobile_user && u.imei_number ? (
                    u.imei_number
                  ) : (
                    "-"
                  )}
                </td>

                {/* ACTIONS */}
                <td style={{ padding: 12 }}>
                  <div
                    style={{
                      display: "flex",
                      gap: 6,
                      justifyContent: "center",
                    }}
                  >
                    {editingUserId === u.id ? (
                      <>
                        <button
                          style={iconBtn(theme.colors.primary)}
                          disabled={busy}
                          aria-label={`Save ${u.username}`}
                          title="Save changes"
                          onClick={() => saveUser(u.id)}
                        >
                          <FaSave />
                        </button>

                        <button
                          style={iconBtn(theme.colors.surfaceAlt)}
                          disabled={busy}
                          aria-label="Cancel editing"
                          title="Cancel"
                          onClick={cancelEdit}
                        >
                          <FaTimes />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          style={iconBtn(theme.colors.surfaceAlt)}
                          disabled={busy}
                          aria-label={`Edit ${u.username}`}
                          title="Edit user"
                          onClick={() => startEdit(u)}
                        >
                          <FaEdit />
                        </button>

                        <button
                          style={iconBtn(theme.colors.danger)}
                          disabled={busy}
                          aria-label={`Delete ${u.username}`}
                          title="Delete user"
                          onClick={() => removeUser(u.id)}
                        >
                          <FaTrash />
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}

            {users.length === 0 && (
              <tr>
                <td colSpan={8} style={{ padding: 16, textAlign: "center" }}>
                  No users found
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
