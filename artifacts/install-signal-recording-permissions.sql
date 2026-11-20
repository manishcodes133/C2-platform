BEGIN;
INSERT INTO permissions(resource,action,scope) VALUES ('signal_recordings','record','GLOBAL') ON CONFLICT(resource,action) DO NOTHING;
INSERT INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
WHERE UPPER(r.name) IN ('ADMIN','OPERATOR') AND p.resource='signal_recordings' AND p.action='record'
ON CONFLICT DO NOTHING;
COMMIT;
