# Active Directory / LDAP authentication for C2

Status: optional backend support, disabled by default. The directory-user and approved licensing migrations are applied. Backend image c2-backend:directory-permissions-20261009 is deployed. Health and readiness return HTTP 200, the installed license validates, and both existing accounts remain local. LDAP_ENABLED=false is explicit in docker-compose.machine.yml. No directory server, credentials or user mappings have been configured. The Users-page integration requires the additive migration in database/add_user_directory_auth.sql before backend deployment. Existing roles and local credentials are preserved by that migration. The running backend now includes this code.

## What is supported

- Existing C2 accounts can authenticate their passwords against Microsoft Active Directory or another LDAP server using a **full directory distinguished name (DN)**.
- LDAPS (normally port 636), or mandatory StartTLS (normally port 389), with certificate and hostname validation. Plaintext LDAP and insecure certificate bypasses are not supported.
- Users enter their existing C2 username/email and directory password on the existing login page. User-supplied input is not interpolated into an LDAP search or DN.
- Explicit links use the C2 user UUID, so matching names/emails cannot silently take over a local account. C2 activation, roles, permissions, licensing and mobile-device checks continue to apply.
- Directory passwords are neither stored nor hashed into C2. Each login performs a bind; connections are closed afterward, without referral following.
- Directory failures never fall back to the linked account's local password. Password changes and recovery for linked accounts are handled by the organization, not by C2.
- Directory sessions expire after 15 minutes by default (configurable 1–60 minutes, capped by C2's token lifetime). Local session duration is unchanged. Identity-link/provider changes invalidate existing session stamps.

This initial integration deliberately uses administrator-provisioned C2 accounts. Automatic directory discovery/import, group-to-role synchronization, nested AD group resolution, Kerberos/Windows integrated SSO, MFA and a server-configuration UI are **not implemented**. Local C2 roles remain authoritative. No bind/search service account is needed for this direct-bind mode.

## Manage directory users on /admin/users

The Users page now includes a sign-in method selector, full directory-account DN field, directory setup status, and an authentication column in the table. Existing C2 roles and mobile/IMEI controls remain available. No directory password is collected in this page.

- Add user: choose Local account or Active Directory / LDAP. Local users need a password of at least 12 characters (maximum 72 UTF-8 bytes). Directory users need a full DN and a C2 role.
- Edit user: the directory fields appear above the existing editable user row; Save in that row commits all changes in one transaction. Switching to local requires a new password. Linking/relinking retires the old local hash and invalidates old session stamps.
- A directory-disabled installation can save account links in advance. The UI explains that these accounts cannot sign in until the connection is enabled.
- Another administrator must change the signed-in administrator's authentication identity; self-conversion is rejected to avoid lockout.
- Legacy LDAP_USER_DNS mappings remain supported and are read-only in this page. Migrate a legacy link into the database in a coordinated maintenance change, rather than removing it first and temporarily enabling local authentication.
- User listing and directory status are restricted to admins. The status endpoint reports configuration state, not a successful connection test. No credentials are exposed.

Deployment order: review and approve database/add_user_directory_auth.sql; back up and verify current users; apply the migration; deploy the provider-aware backend; verify existing local login; reload the Users page. Do not deploy the new ORM before the migration. The frontend disables directory selection if the backend does not yet expose the new directory-status endpoint.

Rollback: retain the additive columns. An older backend unaware of database directory links can bypass their password-recovery restrictions; do not use it with active linked accounts. Deactivate those accounts first under an approved procedure or use a provider-aware rollback image. Do not restore old local passwords.

Verification: 41 offline backend tests passed, including the actual LDAP library's simulated directory, schema-input validation and provider transition protections. The frontend passed TypeScript checking and create/edit controls were inspected in a separate browser preview with sample data. The directory-user migration has been applied and verified: both existing users remain local. On 2026-10-09 all 41 offline tests passed again against the latest source in network-isolated containers. A real directory login remains untested because no directory is available.

## Current installation: leave disabled

No configuration is necessary while you have no directory. Defaults are:

```dotenv
LDAP_ENABLED=false
LDAP_USER_DNS={}
```

The LDAP dependency is pinned in backend/requirements.txt. Normal backend builds install it. No development directory or new service is started automatically.

## Configure when a directory is available

1. Obtain the directory's DNS hostname, secure port, trusted CA chain and the full DN for each authorized user. Verify the server allows simple binds over TLS and enforces disabled/locked/expired-account restrictions. For generic LDAP, these account policies are server-specific; test them explicitly.
2. Keep a dedicated, unmapped local administrator for recovery. Create/approve each C2 user through the existing admin flow and assign the least-privilege C2 role. Use a unique random initial local password, not the user's directory password. Do not share the unused local password. Record the account UUID from the user API/admin data.
3. Add connection settings to backend/.env (or the deployment's managed environment). Example values below are placeholders, not real directory endpoints or user identities:

```dotenv
LDAP_ENABLED=true
LDAP_HOST=dc01.example.test
LDAP_PORT=636
LDAP_USE_STARTTLS=false
LDAP_CA_CERT_FILE=/run/certs/directory-ca.pem
LDAP_TIMEOUT_SECONDS=5
LDAP_SESSION_MAX_MINUTES=15
LDAP_USER_DNS={}
```

For OpenLDAP, a DN may instead look like `uid=alice,ou=people,dc=example,dc=test`. For StartTLS, set LDAP_USE_STARTTLS=true and the directory's StartTLS port, typically 389. The backend never binds before a successful TLS upgrade.

4. Mount the organization CA certificate read-only into the backend at the configured path. A trusted public CA may use the system trust store by leaving LDAP_CA_CERT_FILE unset. Do not disable certificate checking. Example optional Compose override:

```yaml
services:
  backend:
    volumes:
      - ./certs/directory-ca.pem:/run/certs/directory-ca.pem:ro
```

5. Rebuild the backend image with these source changes and the pinned dependency. Deploy using the installation's established image/Compose procedure; do not blindly replace the current image tag. Restart all backend workers with the same mappings. The supplied defaults do not modify live .env files or production Compose configuration.
6. Test one non-admin linked account first. Confirm correct-password success; incorrect/blank-password failure; disabled/locked directory-account failure; expired-password behavior; untrusted/wrong-host certificate failure; directory-outage failure; denied local-password fallback; correct C2 role; local recovery-admin access. Test both HTTP and WebSocket expiration before production activation.

Use HTTPS between the browser and C2, since directory passwords pass through the login endpoint. Do not paste directory passwords into chat, logs, .env examples or test scripts. The stored connection data is the host and CA path. User links are stored in users.auth_provider and users.directory_dn; legacy deployment mappings are also supported.

## Operations and limitations

DNs can change when users are renamed/moved and can be reused after deletion. Treat DN changes as privileged identity changes: disable the C2 account until the directory owner verifies the new identity. This version does not pin AD objectGUID/LDAP entryUUID. Never silently reassign an old DN to a different person with the old C2 permissions. Larger deployments should use an immutable directory-object mapping and reviewed provisioning/group-sync design.

Directory status/password changes are checked at the **next login**, not continuously during an already issued session. Tokens expire within the configured directory lifetime; per-request C2 activation/role checks still apply. To revoke earlier, deactivate the C2 account. Long-lived WebSocket behavior should be verified in the deployment's session-check paths; do not assume a directory change instantly closes every connection.

LDAP_TIMEOUT_SECONDS bounds individual connection/read operations, not total wall-clock time across DNS/TLS/bind. Existing login rate limiting remains in place; align its limits with the domain lockout policy and use deployment-level shared rate limits for multiple workers. Avoid automatically retrying incorrect credentials against multiple domain controllers.

Settings validation rejects malformed legacy UUID mappings, empty DNs, obvious duplicate legacy DNs, invalid port/time limits and missing required settings. User-management requests also validate DNs, with a case-insensitive unique database index for persisted directory links. DN comparison is not a full LDAP canonicalization/provisioning policy: directory-owner review remains necessary. The feature is one configured directory endpoint; failover and search-based login aliases are future extensions.

To pause directory authentication, set LDAP_ENABLED=false **while retaining LDAP_USER_DNS**. Linked users will be denied, while unmapped local accounts work. Removing a mapping explicitly returns that account to local authentication; first deactivate it, revoke sessions and replace the old local password through an approved recovery process. Do not remove mappings as an outage workaround.

## Verification and deployment safety

Offline automated tests cover direct-bind success/failure, TLS-before-bind ordering, certificate configuration, connection cleanup, exception sanitization, no fallback, local login, inactive users, password recovery protections, session stamps/expiry and configuration validation. The actual ldap3 mock strategy verifies correct and incorrect bind passwords without a network service.

No real AD/LDAP server is available, so domain connectivity, certificate trust, server account policies and a complete deployed login have not been verified. No live users, passwords, schema, directory configuration or running containers were changed by the test suite.

References: [ldap3 TLS configuration](https://ldap3.readthedocs.io/en/latest/ssltls.html), [LDAP bind behavior](https://ldap3.readthedocs.io/en/latest/bind.html). Explicit certificate validation is required because enabling SSL alone does not establish certificate verification in ldap3.

## Deployment completed 2026-10-09

The user explicitly approved the fresh backup, licensing migration and backend deployment. The verified backup is D:\Intelli License Manager\deployment-backups\c2-directory-approved-20261009\database.dump (pg_restore listed 759 entries). The licensing schema was applied in one transaction with lock/statement timeouts. Before/after checks confirmed unchanged user records and signed license. Both existing users are local; LDAP remains disabled.

The backend is c2-backend:directory-permissions-20261009. Health and readiness returned 200, normal license loading succeeded, and user administration is licensed. The directory status endpoint correctly returned 401 without authentication. Forty-one offline directory tests passed against the deployed source. An actual local-password login was not attempted without user credentials; real directory connectivity/login remains untested because no directory server is configured.

The previous image and Compose configuration are preserved for rollback. Never deploy the older provider-unaware backend after activating linked directory users without an approved recovery procedure. No live account links or passwords were changed.

