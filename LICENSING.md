# Installation licensing

## Architecture

The existing frontend is React 18, React Router 6, TypeScript and Vite, with a shared Axios client, auth/theme contexts, sidebar, CSS theme variables and toast notifications. The backend is FastAPI with async SQLAlchemy/asyncpg for requests, a synchronous psycopg2 engine for workers, and PostgreSQL/PostGIS. Authentication uses JWT bearer tokens/HTTP-only cookies, role/permission dependencies, and database-backed users/roles. `User` includes inactive/mobile accounts; `Asset` is the shared inventory model with subtype profiles. Modules expose REST and WebSocket routes. Configuration uses pydantic-settings and `backend/.env`; schema maintenance already includes explicit SQL/bootstrap scripts.

Licensing adds a verification-only backend package and a provider workstation generator. A global ASGI middleware checks licensed features and their associated pages in addition to existing authentication/authorization. The frontend guards page rendering and navigation. PostgreSQL triggers enforce asset/user counts for all insertion paths, including raw worker SQL and bulk inserts. Both application engines verify the signed license before ordinary asset/user INSERT statements.

One installation has one organization-bound license. This is an explicit assumption based on the absence of organization/tenant columns in the existing asset and user models. All stored users count, including inactive and mobile users. All shared `assets` rows count. Separate tables that do not represent rows in `assets` are not counted as assets. No arbitrary custom limits were invented: adding separate camera/device/subtype quotas requires a defined counting contract.

## License schema

The JSON envelope has exactly `key_id`, `payload` and `signature`. The latter two are canonical, unpadded base64url. The signature covers a domain separator, the key ID and the exact canonical payload bytes. The payload contains exactly:

```json
{
  "version": 1,
  "license_id": "a31cac06-52f5-4e52-8d14-5814a71a8d97",
  "sequence": 1,
  "organization_id": "customer-installation",
  "customer_id": "customer-001",
  "edition": "enterprise",
  "starts_at": "2026-09-11T00:00:00Z",
  "expires_at": "2027-09-11T00:00:00Z",
  "max_assets": 100,
  "max_users": 25,
  "features": ["assets", "users", "roles", "permissions"],
  "pages": ["/admin/assets", "/admin/users"]
}
```

Start is inclusive; expiration is exclusive. Only whole-second UTC dates are accepted. Limits are nonnegative integers; zero means no records, not unlimited. Features/pages are explicit allowlists without wildcards. Unknown fields, versions, entitlements, duplicated fields, malformed encodings, invalid ranges and oversized files are rejected. Edition is descriptive; actual access follows entitlements. The generator lists the catalog so operators do not need to handwrite entitlement IDs.

## Security approach

Ed25519 uses the existing `cryptography` dependency. Verification follows the library's signing/verification API: https://cryptography.io/en/46.0.4/hazmat/primitives/asymmetric/ed25519/. The runtime holds only pinned public keys. Provider private keys are encrypted with a passphrase, loaded only in the separate provider process, and never sent to the browser. The provider UI binds only to `127.0.0.1`, validates Host/Origin and requires an unpredictable request token. It is intended for a trusted provider OS account, not a public multi-user signing service.

Import/status APIs check a currently active database user. Import/catalog/validation require the current database ADMIN role, not just the JWT role. Existing role/permission checks elsewhere remain in force; an entitlement never grants a user permission. The recovery allowlist is exact, with registration excluded. Import validates same-origin requests against explicit configured origins. Requests fail closed if verification or storage is unavailable. Invalid licensing errors return a string `detail` and machine-readable `LICENSE_*` code.

Replacement imports and quota changes share a transaction-scoped PostgreSQL advisory lock. Atomic usage counters avoid count-then-insert races and work under concurrent requests. AFTER INSERT avoids charging unsuccessful ON CONFLICT attempts. Transaction rollback also rolls back usage. Deletes release capacity. Import rejects caps below current usage, rejects lower/equal sequence replacements, and records an audit history. Exact repeated imports are idempotent. Persisted cap/date projections are compared with signed claims whenever the application verifies state.

## Files to change

Implemented files:

| Area | Files |
| --- | --- |
| License codec and catalog | `backend/app/licensing/codec.py`, `catalog.py`, `__init__.py` |
| Storage, APIs and enforcement | `backend/app/licensing/service.py`, `api.py`, `enforcement.py`, `storage.py`, `schema.sql` |
| Backend integration | `backend/app/main.py`, `database.py`, `config.py`, `backend/.env.example` |
| Provider generator and migration | `backend/tools/license_provider.py`, `license_provider.html`, `license_migrate.py` |
| Frontend | `frontend/src/context/LicenseContext.tsx`, `pages/LicensePage.tsx`, `App.tsx`, `api/axios.ts`, `components/layout/Sidebar.tsx` |
| Tests | `backend/tests/test_licensing_codec.py`, `test_licensing_postgres.py` |
| Documentation | `LICENSING.md` |

## Implementation

The customer UI is `/license`. Administrators can load/paste a signed file, validate it, inspect its limits, and import it. Other signed-in users can view status. Usage, edition, organization, expiration and allowed pages are shown. The sidebar hides unavailable pages; a global boundary covers direct URL navigation, including standalone screen routes. `useLicense()` exposes reusable `canPage`, `canFeature`, `refresh`, status and usage helpers. License failures produce a deduplicated toast and trigger a status refresh.

API endpoints:

| Method/path | Access | Result |
| --- | --- | --- |
| GET `/licensing/status` | Active authenticated user | Validity, claims and counts, or an invalid-state message |
| GET `/licensing/catalog` | Current ADMIN | Feature/page catalog |
| POST `/licensing/validate` | Current ADMIN | Verify `{"token":"signed envelope JSON"}` without storing |
| POST `/licensing/import` | Current ADMIN | Verify and atomically activate the same request format |

The provider process offers its own loopback `/sign`; it is not mounted in the customer backend. The application has no private-key setting or signing endpoint.

An API requires both its feature and at least one licensed page associated with that feature. Shared APIs remain usable from other licensed pages; browser route headers are never trusted. New/unmapped modules fail closed. WebSocket connections are revalidated every five seconds, including idle connections. Shared legacy socket messages are filtered by feature; unclassified messages are dropped. Long-running HTTP responses are rechecked before emitting data after each five-second verification interval. Authentication, logout/password recovery, basic health and license recovery remain accessible without an active license.

## Tests

Final verification: 26 licensing tests passed, including 17 codec/catalog/provider tests and 9 disposable-PostgreSQL integration tests. The production frontend bundle and focused license-component type check passed. Python syntax checks and `git diff --check` passed. The application database was not changed.

Run codec tests from `backend`:

```powershell
python -m unittest discover -s tests -p test_licensing_codec.py -v
```

Integration tests intentionally recreate tables and must run in a separate process against a disposable loopback database named `license_test`. They refuse an application database name or remote host:

```powershell
$env:LICENSE_TEST_DATABASE_URL = 'postgresql+psycopg2://testuser:testpassword@127.0.0.1:55439/license_test'
python -m unittest discover -s tests -p test_licensing_postgres.py -v
```

The isolated test application uses the real licensing routes, services, middleware, SQL and database operations. It substitutes JWT decoding and minimal identity models to avoid starting hardware integrations; it does not test the existing login/token implementation. The suite covers signatures, strict schema, UTC boundaries, organization binding, page/feature requirements, mixed-socket filtering, current admin role, inactive users, import Origin rejection, recovery access, concurrent caps, bulk rollback, deletes, duplicate inserts, replacement replay, below-usage downgrade and signed metadata tampering.

Frontend validation: `npm run build` succeeds. Focused TypeScript validation of the license UI succeeds. Repository-wide `npm run build:ci` is blocked by a pre-existing unmatched `div` in `frontend/src/components/layout/CommonLayout.tsx` at lines 11–25. That file is unchanged. Full app/hardware end-to-end testing and browser UAT have not been performed.

## Setup/usage instructions

1. Schedule a maintenance window. Back up the application database. Preserve an existing active administrator. For a new installation, provision its initial administrator through the existing setup before enabling these insert guards. Do not start live integrations merely to bootstrap licensing.
2. On a trusted provider workstation, from `backend`, generate an encrypted key pair outside the repository:

   ```powershell
   python tools/license_provider.py keygen --private C:/ProviderKeys/license-private.pem --public C:/ProviderKeys/license-public.txt
   python tools/license_provider.py serve --private C:/ProviderKeys/license-private.pem --key-id provider-2026
   ```

   Create the key directory first and restrict it to the provider account. The passphrase is prompted, not supplied on the command line. Open `http://127.0.0.1:8765`, enter the organization/customer/edition, limits, UTC dates, features and pages, and download the signed license. Increment the sequence for every replacement of that installation. Never copy private keys or passphrases to customers, source control, logs or deployment images.

   For automation without a browser, use `python tools/license_provider.py sign --private C:/ProviderKeys/license-private.pem --key-id provider-2026 --input claims.json --output installation.license.json` with the same schema.
3. On the customer backend, set `LICENSE_ORGANIZATION_ID` to the signed organization and `LICENSE_PUBLIC_KEYS` to a JSON dictionary of key ID → public file contents. Configure the exact frontend origin in `BACKEND_CORS_ORIGINS`, including its port. Do not copy `.env.example` over existing configuration.
4. Stop application workers and run `python tools/license_migrate.py` from `backend` using the existing backend environment. This explicitly installs the three tables and quota triggers and initializes counts from existing records. The script is transactional and can be rerun during maintenance. It does not import the application or start integrations. The migration has NOT been run against the application database in this implementation session.
5. Restart the backend with the verification configuration. Sign in as the existing administrator and visit `/license`. Validate and import the signed file. Before import, licensed API access and new asset/user records are deliberately blocked. Imported licenses must be active now; future-dated replacements are rejected until their start time. This avoids silently replacing an active license with an unusable one.
6. Verify expected pages/API operations in staging. Ensure caps cover existing records, including inactive users. Run the provided tests and address the existing repository type-check failure before treating the complete application build as green.

For key rotation, add the new public key to every backend/worker configuration, restart them, then import a higher-sequence license signed by it. Remove the old public key after migration and restart all processes. This provides administrator-managed key revocation, not an online revocation service.

Use separate migration and runtime database roles in production. Runtime users should not own tables or be able to disable triggers, truncate inventory, change schema, or alter license/counter/history rows outside the application. The existing deployment's database role privileges must be reviewed when provisioning this separation. Offline backups must restore inventory, license state, history and counters consistently.

## Security/edge-case review

- The application database and host administration are trusted boundaries. A customer who controls the verifier code, public-key configuration, database owner or OS clock can bypass offline software enforcement. The implementation does not claim to prevent that. API replay is blocked, but restoring an entire old database/host snapshot can also restore its sequence history. Stronger anti-rollback needs an external trusted service or hardware trust anchor.
- Database time decides activation/expiry; signatures are rechecked, not trusted from browser state. There is no offline grace mode, trial bypass, wildcard grant or unlimited sentinel.
- Existing background integrations are not stopped by changing an entitlement. Licensing gates application access and inventory creation; it does not change hardware operation or service lifecycle behavior. Additional services using independent databases/engines need explicit integration with the reusable guards. Direct clients of underlying device/media services are outside this FastAPI boundary.
- Streaming revocation has a five-second check interval. Existing runtime workers see public-key changes after restart. Browser display polls every 30 seconds; backend enforcement remains authoritative.
- Mixed legacy broadcasts with unknown message types are intentionally suppressed. Extend the explicit message catalog when adding new messages. Shared APIs/alerts may expose shared inventory or event metadata; these shared resources have their own grants rather than per-field redaction.
- Below-usage licenses are rejected without deleting data. Reduce records while the current license is active, or obtain a suitable replacement. There is no destructive automatic pruning.
- Existing authentication code logs login data, dereferences a missing user before checking it, and existing configuration/database modules print connection strings. These were observed during inspection and left outside this licensing change. They require separate remediation before a production security sign-off. Some existing endpoints have weaker authentication than others; licensing preserves existing auth behavior and is not a substitute for fixing it.
- This change has a working tested licensing implementation, but a production release still needs the application migration/configuration, existing type-check/auth issues resolved, and deployment-specific route/device/browser acceptance testing. No production-ready certification is implied by isolated tests.
