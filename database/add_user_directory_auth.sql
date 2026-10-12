-- Review and explicit approval required before applying to the running database.
-- Apply BEFORE deploying the backend that maps these columns.
-- No user credentials or existing role assignments are changed.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.users
  ADD COLUMN auth_provider varchar(16) NOT NULL DEFAULT 'local',
  ADD COLUMN directory_dn text;
ALTER TABLE public.users
  ADD CONSTRAINT ck_users_auth_provider
  CHECK ((auth_provider = 'local' AND directory_dn IS NULL)
      OR (auth_provider = 'ldap' AND directory_dn IS NOT NULL
          AND length(btrim(directory_dn)) BETWEEN 1 AND 2048));
CREATE UNIQUE INDEX uq_users_directory_dn
  ON public.users (lower(btrim(directory_dn))) WHERE directory_dn IS NOT NULL;
COMMIT;

-- Retain these additive columns and links on rollback. Do NOT drop them or
-- resurrect old passwords. An older backend unaware of auth_provider must not
-- serve active directory-linked accounts: first deactivate those accounts through
-- an approved procedure, or roll back to a provider-aware image.
-- This migration is deliberately not silently rerunnable: inspect the catalog
-- and migration history before any retry after an ambiguous connection failure.
