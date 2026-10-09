import { useTheme } from "../../context/ThemeContext";

export type SignInMethod = "local" | "ldap";

type Props = {
  method: SignInMethod;
  onMethodChange: (method: SignInMethod) => void;
  directoryDn: string;
  onDirectoryDnChange: (value: string) => void;
  password: string;
  onPasswordChange: (value: string) => void;
  needsPassword: boolean;
  directoryAvailable: boolean;
  managedByDeployment?: boolean;
  disabled?: boolean;
};

export default function SignInFields(props: Props) {
  const { theme } = useTheme();
  const input: React.CSSProperties = { width: "100%", minHeight: 40, boxSizing: "border-box",
    padding: "8px 10px", borderRadius: 8, border: `1px solid ${theme.colors.border}`,
    background: theme.colors.surfaceAlt, color: theme.colors.textPrimary };
  return <div style={{ display: "grid", gap: 10 }}>
    <label style={{ display: "grid", gap: 6 }}>
      Sign-in method
      <select aria-label="Sign-in method" style={input} value={props.method}
        disabled={props.disabled || props.managedByDeployment}
        onChange={e => props.onMethodChange(e.target.value as SignInMethod)}>
        <option value="local">Local account</option>
        <option value="ldap" disabled={!props.directoryAvailable}>Active Directory / LDAP</option>
      </select>
    </label>
    {props.method === "ldap" ? <>
      <label style={{ display: "grid", gap: 6 }}>
        Directory account (DN)
        <input aria-label="Directory account (DN)" style={input} value={props.directoryDn}
          required maxLength={2048} autoComplete="off" disabled={props.disabled || props.managedByDeployment}
          placeholder="CN=Alice Smith,OU=People,DC=example,DC=com"
          onChange={e => props.onDirectoryDnChange(e.target.value)} />
      </label>
      <small style={{ color: theme.colors.textSecondary }}>
        Use the full account name supplied by your directory administrator. Do not enter a directory password here.
        {props.managedByDeployment && " This link is managed by deployment configuration."}
      </small>
    </> : props.needsPassword && <label style={{ display: "grid", gap: 6 }}>
      New local password
      <input aria-label="New local password" style={input} type="password" required minLength={12}
        autoComplete="new-password" disabled={props.disabled} value={props.password}
        onChange={e => props.onPasswordChange(e.target.value)} />
      <small style={{ color: theme.colors.textSecondary }}>At least 12 characters. Switching to local sign-in requires a new password.</small>
    </label>}
  </div>;
}
