import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getSignInProviders, organizationSignInUrl, type SignInProviders } from "../../api/auth";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";

export default function OrganizationSignIn() {
  const { theme } = useTheme();
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [providers, setProviders] = useState<SignInProviders | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const params = new URLSearchParams(window.location.search);
  const completed = params.get("sso") === "complete";
  const ssoFailed = params.has("sso_error");

  useEffect(() => {
    let mounted = true;
    setFailed(false);
    getSignInProviders().then(response => { if (mounted) setProviders(response.data); })
      .catch(() => { if (mounted) setFailed(true); });
    return () => { mounted = false; };
  }, [retry]);

  useEffect(() => {
    if (completed && !loading && user) {
      const destination = user.role === "ADMIN" ? "/admin" : user.role === "OPERATOR" ? "/operator/map" : "/operator/df-intelligence";
      navigate(destination, { replace: true });
    }
  }, [completed, loading, user, navigate]);

  return <section aria-label="Organization sign-in" style={{ display: "grid", gap: 10, marginBottom: 18 }}>
    <div style={{ color: theme.colors.textSecondary, fontSize: 13 }}>Organization sign-in</div>
    {([['entra', 'Continue with Microsoft'], ['windows', 'Continue with Windows']] as const).map(([provider, label]) => {
      const enabled = Boolean(providers?.[provider].enabled);
      return <button key={provider} type="button" disabled={!enabled}
        onClick={() => { window.location.assign(organizationSignInUrl(provider)); }}
        style={{ padding: "12px 14px", borderRadius: 10, border: `1px solid ${theme.colors.border}`,
          background: theme.colors.surfaceAlt, color: theme.colors.textPrimary, textAlign: "left",
          cursor: enabled ? "pointer" : "not-allowed", opacity: enabled ? 1 : 0.65 }}>
        <span style={{ display: "block", fontWeight: 600 }}>{label}</span>
        <small>{enabled ? (provider === 'entra' ? 'Microsoft Entra ID' : 'Your Windows work account')
          : !providers ? (failed ? 'Status unavailable' : 'Checking availability…')
          : providers[provider].configured ? 'Disabled by your administrator' : 'Not configured'}</small>
      </button>;
    })}
    {failed && <div role="alert" style={{ fontSize: 13 }}>
      Organization sign-in status could not be loaded. <button type="button" onClick={() => setRetry(value => value + 1)}>Retry</button>
    </div>}
    {(ssoFailed || (completed && !loading && !user)) && <div role="alert" style={{ color: theme.colors.danger, fontSize: 13 }}>
      Organization sign-in could not be completed. Try again or ask your administrator to check your account link and browser configuration.
    </div>}
    <div style={{ color: theme.colors.textSecondary, fontSize: 13 }}>
      {providers?.ldap.enabled ? 'Or use your C2 username and directory password below.' : 'Or sign in with your local account below.'}
    </div>
  </section>;
}
