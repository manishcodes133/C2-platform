-- Apply the existing db_bootstrap alert-management policy to older installations.
-- Safe to rerun; does not grant access to other roles or change license checks.
BEGIN;
INSERT INTO permissions (resource, action, scope)
VALUES ('alert_management', 'read', 'GLOBAL'),
       ('alert_management', 'write', 'GLOBAL')
ON CONFLICT (resource, action) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r JOIN permissions p ON p.resource = 'alert_management'
WHERE (r.name = 'ADMIN' AND p.action IN ('read', 'write'))
   OR (r.name = 'OPERATOR' AND p.action = 'read')
ON CONFLICT (role_id, permission_id) DO NOTHING;
COMMIT;
