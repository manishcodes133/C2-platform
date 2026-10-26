# Software agreement integration

This change adds a separate, per-user legal agreement to C2 Platform. It does not replace installation activation, alter signed license entitlements, or resolve a machine-ID mismatch. Terms are a commercial draft requiring Indian-qualified counsel review before release.

## User experience

After authentication, each user must accept agreement version `2026.1` before entering operational screens. The existing theme is used for a responsive native dialog with a scrollable, keyboard-focusable document, labeled acknowledgment, disabled-until-checked **I Agree**, and **Decline**. Decline signs out and creates no acceptance. Escape cannot dismiss required acceptance. Read-only dialogs can be closed with Escape and return focus to their trigger.

The login and dashboard footers carry the full 2026 company copyright and links. **Help → About Software → View License Agreement** displays the current terms later. About shows the configured application name/version and installation license status, including Trial when the signed edition identifies it as a trial. There is no standalone splash screen; the route-loading screen also displays copyright.

## Deploy in this order

1. Have counsel approve the 13 sections in `app/core/software_agreement.py` and the checklist below. Set `APP_NAME` / `APP_VERSION` to the released product values (defaults: C2 Platform / 1.0.0). Increase `AGREEMENT_VERSION` whenever published terms change; preserve prior approved text in release control. The document hash also detects edits without a version bump.
2. Back up the selected application database. As its separate database owner, run `app/legal/schema.sql` against that database with stop-on-error enabled, for example `psql -v ON_ERROR_STOP=1 -d c2db -f app/legal/schema.sql`. Use your existing secure connection mechanism. Replace `c2_runtime_secure` in the SQL if the deployed restricted role differs. The runtime role must not own this table, inherit an owner role, or have administrative privileges. Do not run the migration as the application role. SQL is transactional and repeatable. Alembic metadata knows about the table, but this explicit migration is required for grants.
3. Before the first acceptance, provision a randomly generated secret of at least 32 characters through the deployment's secret store. Mount it read-only for every backend replica and set `SOFTWARE_AGREEMENT_RECEIPT_KEY_FILE` to its container path. Keep it stable and back it up securely with the database. If omitted, the existing `SECRET_KEY` is used for compatibility. Do not change the effective receipt key after acceptance: old receipts deliberately fail verification. Plan key rotation as a controlled, audited migration retaining historical verification keys, or publish a new agreement version for new receipts; this release does not implement a key-ring rotation tool. Never silently overwrite historical receipts.
4. Build and deploy backend and frontend together using the existing deployment process, restarting all backend replicas with the same document and key. Do not mix agreement versions between replicas. No dependency upgrades are required. This implementation task does not itself migrate the live database or redeploy services.
5. Validate with a test account: sign in, inspect the agreement, confirm I Agree is disabled before acknowledgment, decline and sign in again, accept, reload and verify no repeat prompt. Check Help/About and keyboard navigation on desktop and small screens. Update the version in staging and confirm reacceptance is required. Confirm direct operational API requests fail with `403` and `detail.code=AGREEMENT_REQUIRED` before acceptance.

If rolling back application binaries, retain the acceptance table and its secret. Do not delete legal evidence during rollback or user deletion. Restoring an older database can require users to accept again. Define backup, access and retention controls with counsel and operations.

## Security and integration contract

- `GET /legal/agreement` is public, contains the canonical current document, SHA-256, and application version. Responses are not cached.
- Authenticated `GET /legal/acceptance` reads only the caller's current receipt.
- Authenticated `POST /legal/acceptance` requires `{ "agreed": true, "version": "2026.1", "content_sha256": "<current digest>" }`. Identity comes from the validated session; PostgreSQL supplies the timestamp. Clients cannot supply another account or a timestamp. Existing origin/CSRF safeguards apply.
- A composite unique key makes repeated acceptance idempotent. The archived document, account ID, version, hash and UTC time are retained. An HMAC binds the receipt to the account, document and time; runtime grants permit SELECT/INSERT only. This is tamper-evident application evidence, not a statutory digital signature or proof that a person read the terms. A compromised application with access to the signing key can forge receipts; restrict that access and retain independent audit backups.
- AccessGate rejects operational HTTP and WebSocket access without a valid current receipt. Existing sockets are rechecked every five seconds. Authentication, logout, password recovery and license-status inspection remain available. A storage failure fails closed. Installation-license and role-permission checks still apply after acceptance.
- The frontend checks on sign-in, reload, a server rejection, and every minute. Acceptance is not trusted from localStorage. Public health checks and pre-existing machine/media authentication routes retain their own authentication model. External clients using user sessions must implement this agreement flow before operational API use.
- Test command from the backend environment: `python -m unittest tests.test_software_agreement tests.test_auth_configuration tests.test_sso`. Frontend: `npm run typecheck` and `npm run build`.

## Indian-qualified lawyer release review

Review and approve these choices, rather than treating this draft as legal advice:

1. Correct contracting entity, registered office, notices address, customer authority and precedence of negotiated orders. Supply the real privacy notice, support terms and data-processing agreement referenced by the text.
2. Copyright ownership, employee/contractor assignments, third-party notices, and lawful computer-program exceptions, especially use, backup and interoperability. See the [Copyright Act, 1957](https://www.indiacode.nic.in/bitstream/123456789/1367/1/a195714.pdf), including section 52.
3. Electronic acceptance, attribution, evidence retention and whether an individual may bind their employer. See the [Information Technology Act, 2000](https://www.indiacode.nic.in/bitstream/123456789/13116/1/it_act_2000_updated.pdf), including section 10A. HMAC receipts are not represented as statutory electronic signatures.
4. Warranty exclusions, indirect-loss exclusions, the twelve-month-fee liability cap (especially zero-fee trials), carve-outs, consumer rights and operational/security risks. Determine whether further negotiated safeguards are needed for the intended deployments.
5. Thirty-day breach cure, immediate restrictions for serious threats, renewal/expiry, data export and retention after termination. Confirm continuity arrangements fit customer obligations.
6. Indian governing law and competent courts: no exclusive city or arbitration seat is invented. Choose any specific venue or arbitration mechanism only with counsel and commercial approval.
7. Applicable privacy requirements and phased commencement of the [Digital Personal Data Protection Rules, 2025](https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa?pageTitle=Digit), processing roles, lawful basis, notices, safeguards, incident reporting, international transfers and deletion. Set an actual retention schedule for account-linked acceptance evidence. Agreement acceptance is not blanket data-processing consent.
8. Scope of confidentiality, reverse-engineering restrictions, mandatory statutory exceptions, amendment notices and preservation of accrued rights. Confirm translation/accessibility needs and provide the approved customer-facing text for each supported language before enabling it.
