-- Explicit deployment step, never executed by the web process.
-- Run as a separate migration owner with psql -v runtime_role=c2_runtime -f runtime_privileges.sql
-- The runtime role must already exist with LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS.
-- Transfer existing tables/functions to the migration owner first if the runtime role owns them.
BEGIN;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM :"runtime_role";
GRANT USAGE ON SCHEMA public TO :"runtime_role";
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO :"runtime_role";
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO :"runtime_role";
REVOKE TRUNCATE, TRIGGER, REFERENCES ON ALL TABLES IN SCHEMA public FROM :"runtime_role";
REVOKE INSERT, UPDATE, DELETE ON installation_license_usage FROM :"runtime_role";
GRANT SELECT ON installation_license_usage TO :"runtime_role";
REVOKE DELETE ON installation_license, installation_license_history, installation_license_state, installation_license_revocations FROM :"runtime_role";
REVOKE UPDATE ON installation_license_history, installation_license_state, installation_license_revocations FROM :"runtime_role";
GRANT UPDATE(activated_at) ON installation_license_history TO :"runtime_role";
GRANT UPDATE(last_observed_at) ON installation_license_state TO :"runtime_role";
COMMIT;
