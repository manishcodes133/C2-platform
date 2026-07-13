-- Safe drop of GIS tables in strict reverse-dependency order
-- This resolves the Alembic DuplicateTable error caused by db_bootstrap's create_all()

DROP TABLE IF EXISTS pids_map_paths;
DROP TABLE IF EXISTS pids_map_points;
DROP TABLE IF EXISTS pids_map_zones;
DROP TABLE IF EXISTS pids_zone_upload_meta;
