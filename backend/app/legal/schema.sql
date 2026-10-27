-- Run as database owner in the selected application database before deployment.
-- No cascading user FK: account deletion must not silently erase evidence.
BEGIN;
CREATE TABLE IF NOT EXISTS public.software_agreement_acceptance (
    user_id uuid NOT NULL,
    agreement_version varchar(50) NOT NULL,
    content_sha256 char(64) NOT NULL,
    accepted_at timestamptz NOT NULL,
    receipt_hmac char(64) NOT NULL,
    agreement_document text NOT NULL,
    PRIMARY KEY (user_id, agreement_version, content_sha256)
);
REVOKE ALL ON public.software_agreement_acceptance FROM PUBLIC;
-- Adjust this role name when a deployment uses another restricted runtime role.
GRANT SELECT, INSERT ON public.software_agreement_acceptance TO c2_runtime_secure;
REVOKE UPDATE, DELETE, TRUNCATE ON public.software_agreement_acceptance FROM c2_runtime_secure;
COMMIT;
