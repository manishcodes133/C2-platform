# Database administration

The administrator page is `/admin/database`. Database administration is currently
exempt from license checks. APIs still require a live administrator session and
the existing CSRF/access controls. Licensing for other features is unchanged.

Install PostgreSQL client tools (`pg_dump` and `pg_restore`) on the backend PATH.
Use a client version compatible with the server and backup producer. The main
backend Dockerfile installs these tools; rebuild the image to use this feature.
Existing prebuilt Compose images do not acquire code changes automatically.

Set `C2_DATABASE_CONFIG_DIR` to a persistent, private directory writable by the
backend user. The image defaults to `/app/auth-config/database`; mount a persistent
volume there. Local runs default to `backend/database-config` (git-ignored).
Use the same mounted directory for every backend worker. Configuration is encrypted
with a key derived from `SECRET_KEY`, which must contain at least 32 characters.
Preserve that key when moving or recovering the encrypted configuration.

Save tests the connection before persisting it. Blank passwords preserve the
previous password only for an unchanged destination and username. Saved settings
override deployment URLs on startup. Restart all backend services after a change;
the page displays both the active connection and the saved backup/restore target.
Changing the connection does not migrate existing data. Prepare schema, database
roles, extensions, and a valid installation license on the destination first.
If a saved connection prevents startup or login, stop services, move `settings.enc`
out of this directory, and restart to recover using the deployment URLs.

Backups are downloaded as PostgreSQL custom archives. Restore accepts only this
format, up to 512 MiB, and requires typing the saved database name. Plain SQL
archives are not accepted. Operations time out after 15 minutes. Configure any
reverse proxy upload limit and request timeout accordingly.

Restore uses `--clean --if-exists --single-transaction --exit-on-error` so failures
roll back. It replaces objects present in the archive; unrelated objects are not
removed. Ownership and grants are not restored. The configured role needs the
appropriate backup/DDL permissions; restricted production runtime roles may not
have these permissions. Only restore trusted archives. Pause external writers
and scheduled work, retain a fresh recovery backup, then restart backend services
and sign in again after restore. Media, environment files, encrypted connection
configuration, and external-service databases are outside these backups.

Validation: `python -m unittest discover -s tests -p test_database_configuration.py` from `backend`,
and `npm run typecheck` from `frontend`. Unit tests mock archive execution and do
not restore a live database.
