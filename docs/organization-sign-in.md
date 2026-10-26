# Organization sign-in deployment

Administrators can now open **Identity & Access → Configure** on any provider
card, or `/admin/users?view=sign-in`. This page edits provider settings, accepts
the Entra client secret, Kerberos keytab, and LDAP CA certificate, and links SSO
identities to existing C2 accounts. Save validates and applies changes to new
requests without restarting the backend. It does not claim to test external
directory connectivity. Test with a linked account after enabling a provider.

Page-managed settings override the deployment defaults below. They are stored
encrypted in the `auth_configuration` Docker volume, using a key derived from
the existing session secret. Back up both the volume and that secret securely;
rotating the session secret requires migrating/restoring the configuration.
Credential contents are never returned through the API. Credentials needed by
provider libraries are materialized only in private temporary files. Reload
protects against stale edits, and simultaneous saves use version checks.
The approved frontend origins remain controlled by deployment configuration.

C2 supports Microsoft Entra ID browser SSO, Windows integrated Kerberos sign-in,
and LDAP username/password sign-in concurrently. All are disabled by default.
Local accounts continue working. Keep an active local administrator for recovery.

No provider automatically creates a C2 user or grants a role. Entra object IDs
and Windows principals are linked explicitly to existing C2 user UUIDs through
deployment configuration. A user can have both SSO links and a local or LDAP
password method. C2 active status, roles, permissions, and licensing still apply.
Mobile/IMEI accounts use the existing login flow, not browser SSO.

## Shared setup

1. Copy `docker/sso.env.example` to `docker/sso.env` and fill in real values.
2. Set the externally reachable API and frontend HTTPS origins. They must share
   the same hostname so the existing session/CSRF cookies work; ports may differ.
   Add the frontend origin explicitly to `BACKEND_CORS_ORIGINS` in the active
   Compose configuration. Certificates must be trusted by users' browsers.
3. Put provider credentials in `docker/sso-secrets/` with read access for backend
   UID 10001. Do not commit these files. The example overlay mounts them read-only.
4. Enable only the methods whose configuration is complete. Start with:

   ```powershell
   docker compose --env-file docker/sso.env -f docker-compose.yml -f docker-compose.machine.yml -f docker-compose.sso.example.yml up -d --no-deps backend
   ```

Redis must allow the backend `GET`, `EXISTS`, `SET`, and `SETEX` commands on
`c2:sso:*` (covered by this deployment's existing `c2:*` permission). States expire after five
minutes, are bound to a secure HttpOnly browser cookie, and can be consumed once
using an atomic `SET NX` consumption marker shared by all workers.
Do not disable Redis authentication or broaden permissions to unrelated keys.

## Microsoft Entra ID

Register a **single-tenant Web application** and add this exact redirect URI:
`<SSO_PUBLIC_API_URL>/auth/sso/entra/callback`.

Set tenant/client UUIDs and put the client secret value in
`entra-client-secret.txt`. No Graph API permission or refresh-token access is
requested. Set `ENTRA_USER_OBJECT_IDS` to a JSON mapping such as
`{"<C2-user-UUID>":"<Entra-user-object-UUID>"}`, then enable `ENTRA_ENABLED`.
Use object IDs from the configured tenant, not email addresses or display names.

The implementation uses authorization code flow with PKCE, nonce, and state.
It validates RS256 signatures against Microsoft's keys and checks issuer,
audience, tenant, expiry, and nonce. Apply organizational MFA/Conditional Access
policies to the enterprise app. Reference:
[Microsoft OpenID Connect documentation](https://learn.microsoft.com/en-us/entra/identity-platform/v2-protocols-oidc).

## Windows integrated sign-in

Your AD administrator must register a unique `HTTP/<public-API-hostname>` SPN on
the intended service account and export an AES-capable keytab for it. Set the full
`WINDOWS_SERVICE_PRINCIPAL=HTTP/hostname@REALM` and mount `c2-http.keytab`.
Do not reuse an unrelated SPN or expose the keytab to the browser.

Use domain-connected devices with DNS and synchronized clocks. Configure the
browser's integrated authentication allowlist/intranet zone for the exact API
hostname. If realm discovery requires it, supply a `krb5.conf` and set
`KRB5_CONFIG`. The backend needs no directory user's password. Its GSSAPI runtime
validates the service ticket using the keytab and returns the mutual-auth token.
The writable `/tmp` holds the Kerberos replay cache; never disable that cache.

Map C2 UUIDs to exact `user@REALM` principals in `WINDOWS_USER_PRINCIPALS` and set
`WINDOWS_SSO_ENABLED=true`. Only completed Kerberos contexts are accepted; NTLM
fallback and identity headers such as `X-Remote-User` are not trusted. The TLS
proxy must pass `Authorization: Negotiate` and `WWW-Authenticate` unchanged.
Reference: [Python GSSAPI](https://pythongssapi.github.io/python-gssapi/stable/basic-tutorial.html).

## LDAP directory passwords

Set the domain controller hostname and trusted CA certificate. Use LDAPS/636 or
StartTLS/389; certificate verification is mandatory. In Users, select Active
Directory / LDAP and supply the full distinguished name for each linked account.
Users enter their C2 username/email and directory password on the normal form.
Directory passwords are never stored, and an unavailable directory does not
fall back to a local password for LDAP-linked users.

## Verification and limitations

The login page exposes Microsoft and Windows buttons and uses the existing form
for LDAP. The Users page shows provider configuration and linked SSO methods.
"Enabled" means configured, not that an external directory connectivity test
has passed. Verify all three with real linked accounts after deployment:

- Successful sign-in and a read/write action allowed by the C2 role.
- Rejection of an unlinked, disabled, or unauthorized account.
- Session expiry, logout, and reauthentication after changing an account link.

SSO sessions last at most `SSO_SESSION_MAX_MINUTES` (default 15); C2 changes are
checked on every request. External account disablement is enforced at the next
provider authentication, not by continuous Graph/LDAP polling. Logging out ends
the C2 session; it does not globally sign out Microsoft or the Windows desktop.
TLS proxies should suppress or redact callback query strings so authorization
codes and state values are not recorded in access logs. The backend does so.

Offline tests exercise signed Entra tokens, callback state/replay checks,
Kerberos rejection paths, LDAP bind behavior, account permissions, and expiry.
Actual tenant and domain sign-in requires the deployment inputs above.
