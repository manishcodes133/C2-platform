import { UserRound } from "lucide-react";
import "./OrganizationSignIn.css";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getSignInProviders, organizationSignInUrl, type SignInProviders } from "../../api/auth";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";

export type SignInMethod = "local" | "windows" | "entra";
export default function OrganizationSignIn({ method, onMethodChange }: { method: SignInMethod; onMethodChange: (method: SignInMethod) => void }) {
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

  return <section aria-label="Sign-in methods" className="organization-sign-in"
    style={{ color: theme.colors.textPrimary }}>
    {([['entra', 'Microsoft'], ['windows', 'Windows'], ['local', 'Local']] as const).map(([provider, label]) => {
      const enabled = provider === 'local' || Boolean(providers?.[provider].enabled);
      const unavailable = provider === 'local' || enabled ? '' : !providers
        ? (failed ? 'Status unavailable' : 'Checking availability…')
        : providers[provider].configured ? 'Disabled by your administrator' : 'Not configured';
      return <div key={provider}>
        {provider === 'local' && <div className="local-sign-in-divider" style={{ margin: '8px 0 20px' }}>OR</div>}
        <button type="button" className="organization-sign-in-button" disabled={!enabled}
          aria-expanded={provider === 'local' ? method === 'local' : undefined}
          aria-controls={provider === 'local' ? 'local-sign-in' : undefined}
          aria-describedby={unavailable ? `provider-status-${provider}` : undefined}
          onClick={() => {
            onMethodChange(provider);
            if (provider !== 'local') window.location.assign(organizationSignInUrl(provider));
          }}>
          {provider === 'local' ? <UserRound size={22} aria-hidden="true" /> :
            <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true" focusable="false">
              {provider === 'entra' ? <>
                <path fill="#f25022" d="M0 0h10v10H0z" /><path fill="#7fba00" d="M12 0h10v10H12z" />
                <path fill="#00a4ef" d="M0 12h10v10H0z" /><path fill="#ffb900" d="M12 12h10v10H12z" />
              </> : <path fill="currentColor" d="M0 3l9-1.3v8.4H0zm11-1.6L22 0v10.1H11zM0 11.9h9v8.4L0 19zm11 0h11V22l-11-1.4z" />}
            </svg>}
          <span>Continue with {label}</span>
        </button>
        {unavailable && <small id={`provider-status-${provider}`} className="provider-status" style={{ color: theme.colors.textSecondary }}>{unavailable}</small>}
      </div>;
    })}
    {failed && <div role="alert" style={{ fontSize: 13 }}>
      Organization sign-in status could not be loaded. <button type="button" onClick={() => setRetry(value => value + 1)}>Retry</button>
    </div>}
    {(ssoFailed || (completed && !loading && !user)) && <div role="alert" style={{ color: theme.colors.danger, fontSize: 13 }}>
      Organization sign-in could not be completed. Try again or ask your administrator to check your account link and browser configuration.
    </div>}
    {method === 'local' && providers?.ldap.enabled && <small style={{ color: theme.colors.textSecondary }}>
      Use your C2 username and local or directory password.
    </small>}
  </section>;
}
