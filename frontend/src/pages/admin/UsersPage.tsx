import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { createUser, getDirectoryStatus, type DirectoryStatus } from "../../api/users";
import { getRoles, type Role } from "../../api/roles";
import SignInFields, { type SignInMethod } from "../../components/users/SignInFields";
import UsersTable from "../../components/users/UsersTable";
import { useTheme } from "../../context/ThemeContext";
import { FaPlus } from "react-icons/fa";

export default function UsersPage() {
  const { theme } = useTheme();

  const [method, setMethod] = useState<SignInMethod>("local");
  const [directoryDn, setDirectoryDn] = useState("");
  const [directory, setDirectory] = useState<DirectoryStatus | null>(null);
  const [directoryMessage, setDirectoryMessage] = useState("Checking directory setup…");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [roleId, setRoleId] = useState(1);
  const [isMobileUser, setIsMobileUser] = useState(false);
  const [imeiNumber, setImeiNumber] = useState("");
  const [roles, setRoles] = useState<Role[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    loadRoles();
    getDirectoryStatus().then(({ data }) => {
      setDirectory(data);
      setDirectoryMessage(data.enabled ? "Directory sign-in is enabled. Connectivity is checked at login."
        : "Directory sign-in is disabled. You can prepare linked accounts, but they cannot sign in until a directory is configured.");
    }).catch(() => setDirectoryMessage("Directory setup is unavailable. Refresh after the backend is updated. Local accounts remain available."));
  }, []);

  const loadRoles = async () => {
    try {
      const res = await getRoles();
      setRoles(res.data);
      if (res.data.length > 0) setRoleId(res.data[0].id);
    } catch {
      setError("Failed to load roles");
    }
  };

  // 🎨 Styles
 const input: React.CSSProperties = {
  height: 36,
  padding: "0 10px",
  borderRadius: 8,
  border: `1px solid ${theme.colors.border}`,
  backgroundColor: theme.colors.surface,
  color: theme.colors.textPrimary,
  WebkitTextFillColor: theme.colors.textPrimary,
  caretColor: theme.colors.textPrimary,
  fontSize: 13,
  fontFamily: theme.typography.fontFamily,
  outline: "none",
  transition: "background-color 0.2s, color 0.2s",
};
  const iconBtn: React.CSSProperties = {
    height: 34,
    width: 34,
    borderRadius: 6,
    border: "none",
    background: theme.colors.primary,
    color: "#fff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  };

  // 🚀 Create User
  const handleCreate = async () => {
    if (!username.trim() || !email.trim() || (method === "local" ? password.length < 12 : !directory || !directoryDn.trim())) {
      setError(method === "local" ? "Enter username, email and a password of at least 12 characters." : "Enter username, email and a full directory account name.");
      return;
    }

    try {
      setSubmitting(true);
      setError(null);
      setSuccess(null);

      await createUser({
        username,
        email,
        ...(method === "local" ? { password } : {}),
        auth_provider: method,
        directory_dn: method === "ldap" ? directoryDn.trim() : null,
        role_id: roleId,
        is_mobile_user: isMobileUser,
        imei_number: isMobileUser ? imeiNumber.trim() || null : null,
      });

      setUsername("");
      setEmail("");
      setPassword("");
      setDirectoryDn("");
      setIsMobileUser(false);
      setImeiNumber("");

      setSuccess(method === "ldap" && !directory?.enabled ? "Directory account saved. Sign-in will be available after your directory is configured." : "User created successfully");
      setRefreshToken((v) => v + 1);
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Failed to create user. Check the form fields.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
  // <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
  <div style={{ display: "grid", gap: 16 }}>
      <details style={{ padding: 14, border: `1px solid ${theme.colors.border}`, borderRadius: 10, background: theme.colors.surfaceAlt }}>
        <summary style={{cursor: "pointer", fontWeight: 600}}>Organization sign-in status</summary>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 10 }}>
          {([['entra', 'Microsoft Entra ID'], ['windows', 'Windows integrated sign-in'], ['ldap', 'Active Directory / LDAP']] as const).map(([key, label]) => {
            const provider = directory?.providers?.[key];
            return <div key={key} style={{ flex: "1 1 180px", padding: 12, border: `1px solid ${theme.colors.border}`, borderRadius: 8 }}>
              <strong>{label}</strong>
              <div style={{ marginTop: 6, color: theme.colors.textSecondary }}>
                {!provider ? 'Status unavailable' : provider.enabled ? 'Enabled' : provider.configured ? 'Configured · disabled' : 'Not configured'}
              </div>
              {key !== 'ldap' && <small>{directory?.linked_accounts?.[key] ?? 0} linked accounts</small>}
              <div style={{ marginTop: 12 }}><Link to={`/admin/users?view=sign-in&provider=${key}`} style={{ color: '#69a7ff' }}>Configure →</Link></div>
            </div>;
          })}
        </div>
        <p style={{ margin: "6px 0 0", color: theme.colors.textSecondary }}>{directoryMessage}</p>
        <p style={{ margin: "6px 0 0", color: theme.colors.textSecondary }}>Configure each provider to manage sign-in settings and account links. Linked users keep the roles and active status assigned here.</p>
      </details>
      <details className="admin-panel"><summary style={{cursor: "pointer", fontWeight: 600, marginBottom: 12}}>Create a user</summary>
      <SignInFields method={method} onMethodChange={value => { setMethod(value); setPassword(""); }}
        directoryDn={directoryDn} onDirectoryDnChange={setDirectoryDn} password={password}
        onPasswordChange={setPassword} needsPassword directoryAvailable={directory !== null} disabled={submitting} />
      {/* 🔥 CREATE USER */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        {/* INPUTS */}
        <div style={{ display: "flex", gap: 10, flex: 1, flexWrap: "wrap" }}>
          <input
            type="text"
            aria-label="Username"
            placeholder="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            style={{ ...input, flex: 1 }}
          />

          <input
            type="email"
            aria-label="Email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{ ...input, flex: 1 }}
          />



          <select
            aria-label="Role"
            value={roleId}
            onChange={(e) => setRoleId(Number(e.target.value))}
            style={{
              ...input,
              width: 160,
              appearance: "none",
              WebkitAppearance: "none",
              MozAppearance: "none",
            }}
          >
            {roles.map((r) => (
              <option
                key={r.id}
                value={r.id}
                style={{
                  background: theme.colors.surface,
                  color: theme.colors.textPrimary,
                }}
              >
                {r.name}
              </option>
            ))}
          </select>
        </div>

      </div>

      {/* 🔥 EXTRA USER DETAILS */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            fontSize: 13,
            color: theme.colors.textPrimary,
            whiteSpace: "nowrap",
          }}
        >
          <input
            type="checkbox"
            checked={isMobileUser}
            onChange={(e) => {
              setIsMobileUser(e.target.checked);
              if (!e.target.checked) setImeiNumber("");
            }}
          />
          Is Mobile User
        </label>

        {isMobileUser && (
          <input
            type="text"
            placeholder="IMEI Number"
            value={imeiNumber}
            onChange={(e) => setImeiNumber(e.target.value)}
            style={{ ...input, flex: 1, minWidth: 160 }}
          />
        )}
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "flex-end",
        }}
      >
        {/* ADD BUTTON */}
        <button
          style={{ ...iconBtn, width: "auto", padding: "0 14px", gap: 8 }}
          onClick={handleCreate}
          disabled={submitting}
          title="Add User"
        >
          <FaPlus /> {submitting ? "Saving…" : "Add user"}
        </button>
      </div>

      {/* 🔥 STATUS */}
      </details>
      {(error || success) && (
        <div style={{ fontSize: 13 }}>
          {error && <div style={{ color: theme.colors.danger }}>{error}</div>}
          {success && (
            <div style={{ color: theme.colors.success }}>{success}</div>
          )}
        </div>
      )}

      {/* 🔥 USERS TABLE */}
      <div
        style={{
          border: `1px solid ${theme.colors.border}`,
          borderRadius: 12,
          overflowX: "auto",
        }}
      >
        <UsersTable refreshToken={refreshToken} directoryAvailable={directory !== null} directoryEnabled={directory?.enabled ?? false} />
      </div>
  {/* </div> */}

  </div>
  );
}
