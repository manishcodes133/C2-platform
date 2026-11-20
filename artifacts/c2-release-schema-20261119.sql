BEGIN;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS icon VARCHAR;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS color VARCHAR(7);
ALTER TABLE assets ADD COLUMN IF NOT EXISTS apu_connection_type VARCHAR;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS apu_el_port VARCHAR;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS tcp_port INTEGER;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS circle_range_km FLOAT;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS connection_status VARCHAR;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS health_status VARCHAR;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT now();
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS username VARCHAR(255);
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS role VARCHAR(64);
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS actor_type VARCHAR(16) DEFAULT 'user' NOT NULL;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS resource_type VARCHAR(64);
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS resource_id VARCHAR(128);
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS http_method VARCHAR(10);
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS path VARCHAR(512);
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS status_code INTEGER;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS success BOOLEAN DEFAULT 'true' NOT NULL;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS ip_address VARCHAR(64);
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS user_agent VARCHAR(512);
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS request_id VARCHAR(64);
ALTER TABLE flood_light_gateways ADD COLUMN IF NOT EXISTS asset_id UUID;
ALTER TABLE flood_light_gateways ADD COLUMN IF NOT EXISTS channel_count INTEGER;
ALTER TABLE vms_cameras ADD COLUMN IF NOT EXISTS vms_config_id UUID;
ALTER TABLE alerts ADD COLUMN IF NOT EXISTS assigned_to UUID;
ALTER TABLE flood_lights ADD COLUMN IF NOT EXISTS asset_id UUID;
ALTER TABLE vms_camera_events ADD COLUMN IF NOT EXISTS vms_config_id UUID;
ALTER TABLE vms_camera_events ADD COLUMN IF NOT EXISTS source_provider VARCHAR(50);
ALTER TABLE sop_step_instances ADD COLUMN IF NOT EXISTS completed_by UUID;
CREATE TABLE IF NOT EXISTS radar_tracks (
                        track_id            VARCHAR(128) PRIMARY KEY,
                        radar_id            VARCHAR(16),
                        lat                 DOUBLE PRECISION NOT NULL DEFAULT 0,
                        lon                 DOUBLE PRECISION NOT NULL DEFAULT 0,
                        altitude            DOUBLE PRECISION DEFAULT 0,
                        speed_kmh           DOUBLE PRECISION DEFAULT 0,
                        heading             DOUBLE PRECISION DEFAULT 0,
                        signal_dbm          DOUBLE PRECISION,
                        drone_type          VARCHAR(64) DEFAULT 'UNKNOWN',
                        status              VARCHAR(32) DEFAULT 'TRACKED',
                        threat_level        VARCHAR(16) DEFAULT 'LOW',
                        distance_m          DOUBLE PRECISION,
                        source_port         INTEGER,
                        source              VARCHAR(32) DEFAULT 'simulator',
                        is_approaching      BOOLEAN DEFAULT FALSE,
                        in_restricted_zone  BOOLEAN DEFAULT FALSE,
                        anomalies           JSONB DEFAULT '[]'::jsonb,
                        last_updated        TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
                        update_count        INTEGER DEFAULT 0
                    );
CREATE TABLE IF NOT EXISTS radar_track_history (
                        id          BIGSERIAL,
                        track_id    VARCHAR(128) NOT NULL,
                        lat         DOUBLE PRECISION NOT NULL DEFAULT 0,
                        lon         DOUBLE PRECISION NOT NULL DEFAULT 0,
                        altitude    DOUBLE PRECISION DEFAULT 0,
                        speed_kmh   DOUBLE PRECISION DEFAULT 0,
                        heading     DOUBLE PRECISION DEFAULT 0,
                        signal_dbm  DOUBLE PRECISION,
                        drone_type  VARCHAR(64) DEFAULT 'UNKNOWN',
                        status      VARCHAR(32) DEFAULT 'TRACKED',
                        threat_level VARCHAR(16) DEFAULT 'LOW',
                        recorded_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
                        PRIMARY KEY (id, recorded_at)
                    ) PARTITION BY RANGE (recorded_at);
CREATE TABLE IF NOT EXISTS radar_events (
                        event_id    VARCHAR(32) PRIMARY KEY,
                        event_type  VARCHAR(32) NOT NULL,
                        track_id    VARCHAR(128),
                        severity    VARCHAR(16) DEFAULT 'LOW',
                        description TEXT,
                        detail      TEXT,
                        lat         DOUBLE PRECISION,
                        lon         DOUBLE PRECISION,
                        altitude    DOUBLE PRECISION,
                        speed_kmh   DOUBLE PRECISION,
                        drone_type  VARCHAR(64),
                        threat_level VARCHAR(16),
                        distance_m  DOUBLE PRECISION,
                        occurred_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
                    );
CREATE TABLE IF NOT EXISTS radar_system_metrics (
                        id              BIGSERIAL PRIMARY KEY,
                        active_tracks   INTEGER DEFAULT 0,
                        messages_per_sec DOUBLE PRECISION DEFAULT 0,
                        queue_depth     INTEGER DEFAULT 0,
                        events_total    INTEGER DEFAULT 0,
                        dropped_total   INTEGER DEFAULT 0,
                        recorded_at     TIMESTAMP WITH TIME ZONE DEFAULT NOW()
                    );
ALTER TABLE radar_tracks
                        ADD COLUMN IF NOT EXISTS radar_id VARCHAR(64);
ALTER TABLE radar_tracks
                            ALTER COLUMN radar_id TYPE VARCHAR(64);
ALTER TABLE radar_tracks
                        ADD COLUMN IF NOT EXISTS source_port INTEGER;
ALTER TABLE radar_tracks
                        ADD COLUMN IF NOT EXISTS source VARCHAR(32) DEFAULT 'simulator';
ALTER TABLE radar_tracks
                        ADD COLUMN IF NOT EXISTS is_approaching BOOLEAN DEFAULT FALSE;
ALTER TABLE radar_tracks
                        ADD COLUMN IF NOT EXISTS in_restricted_zone BOOLEAN DEFAULT FALSE;
ALTER TABLE radar_tracks
                        ADD COLUMN IF NOT EXISTS anomalies JSONB DEFAULT '[]'::jsonb;
ALTER TABLE radar_tracks
                        ADD COLUMN IF NOT EXISTS update_count INTEGER DEFAULT 0;
ALTER TABLE radar_tracks
                        ADD COLUMN IF NOT EXISTS distance_m DOUBLE PRECISION;
CREATE INDEX IF NOT EXISTS idx_radar_tracks_radar_id
                        ON radar_tracks(radar_id);
CREATE INDEX IF NOT EXISTS idx_radar_tracks_last_updated
                        ON radar_tracks(last_updated DESC);
CREATE TABLE IF NOT EXISTS radar_track_history_2026_11
                            PARTITION OF radar_track_history
                            FOR VALUES FROM ('2026-11-01') TO ('2026-12-01');
CREATE TABLE IF NOT EXISTS radar_detection_events (
                        event_id            VARCHAR(64) PRIMARY KEY,
                        radar_id            VARCHAR(64) NOT NULL,
                        radar_name          VARCHAR(128) NOT NULL DEFAULT 'Unnamed Radar',
                        target_id           VARCHAR(128) NOT NULL,
                        classification      VARCHAR(64) NOT NULL DEFAULT 'UNKNOWN',
                        range_km            DOUBLE PRECISION NOT NULL DEFAULT 0.0,
                        range_m             DOUBLE PRECISION NOT NULL DEFAULT 0.0,
                        speed_kmh           DOUBLE PRECISION NOT NULL DEFAULT 0.0,
                        speed_mps           DOUBLE PRECISION NOT NULL DEFAULT 0.0,
                        bearing_deg         DOUBLE PRECISION NOT NULL DEFAULT 0.0,
                        elevation_deg       DOUBLE PRECISION DEFAULT 0.0,
                        heading_deg         DOUBLE PRECISION DEFAULT 0.0,
                        lat                 DOUBLE PRECISION,
                        lon                 DOUBLE PRECISION,
                        altitude_m          DOUBLE PRECISION DEFAULT 0.0,
                        confidence          DOUBLE PRECISION DEFAULT 0.85,
                        signal_dbm          DOUBLE PRECISION,
                        track_status        VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
                        source_timestamp    TIMESTAMP WITH TIME ZONE NOT NULL,
                        ingested_at         TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                        last_seen           TIMESTAMP WITH TIME ZONE,
                        raw_payload         JSONB DEFAULT '{}'::jsonb
                    );
CREATE INDEX IF NOT EXISTS ix_radar_det_ev_radar_id ON radar_detection_events(radar_id);
CREATE INDEX IF NOT EXISTS ix_radar_det_ev_target_id ON radar_detection_events(target_id);
CREATE INDEX IF NOT EXISTS ix_radar_det_ev_source_timestamp ON radar_detection_events(source_timestamp DESC);
CREATE INDEX IF NOT EXISTS ix_radar_det_ev_radar_ts ON radar_detection_events(radar_id, source_timestamp DESC);
CREATE INDEX IF NOT EXISTS ix_radar_det_ev_target_ts ON radar_detection_events(target_id, source_timestamp DESC);
CREATE TABLE IF NOT EXISTS rule_engine_rules (
	id UUID NOT NULL, 
	name VARCHAR(255) NOT NULL, 
	description TEXT, 
	enabled BOOLEAN NOT NULL, 
	trigger_event VARCHAR(128) NOT NULL, 
	graph JSONB NOT NULL, 
	priority INTEGER NOT NULL, 
	cooldown_seconds INTEGER NOT NULL, 
	version INTEGER NOT NULL, 
	created_by UUID, 
	updated_by UUID, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(created_by) REFERENCES users (id), 
	FOREIGN KEY(updated_by) REFERENCES users (id)
);
CREATE INDEX IF NOT EXISTS ix_rule_engine_rules_trigger_event ON rule_engine_rules (trigger_event);
CREATE INDEX IF NOT EXISTS ix_rule_engine_rules_enabled ON rule_engine_rules (enabled);
CREATE TABLE IF NOT EXISTS alert_assignments (
	alert_id UUID NOT NULL, 
	user_id UUID NOT NULL, 
	acknowledged BOOLEAN DEFAULT false NOT NULL, 
	PRIMARY KEY (alert_id, user_id), 
	FOREIGN KEY(alert_id) REFERENCES alerts (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS rule_engine_execution_logs (
	id UUID NOT NULL, 
	rule_id UUID NOT NULL, 
	rule_version INTEGER NOT NULL, 
	event_type VARCHAR(128) NOT NULL, 
	event_ref VARCHAR(255), 
	matched BOOLEAN NOT NULL, 
	path_taken JSONB NOT NULL, 
	actions_run JSONB NOT NULL, 
	error TEXT, 
	duration_ms INTEGER, 
	executed_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(rule_id) REFERENCES rule_engine_rules (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_rule_engine_execution_logs_executed_at ON rule_engine_execution_logs (executed_at);
CREATE INDEX IF NOT EXISTS ix_rule_engine_execution_logs_rule_id ON rule_engine_execution_logs (rule_id);
CREATE TABLE IF NOT EXISTS rule_engine_rule_versions (
	id UUID NOT NULL, 
	rule_id UUID NOT NULL, 
	version INTEGER NOT NULL, 
	graph JSONB NOT NULL, 
	changed_by UUID, 
	changed_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	CONSTRAINT uq_rule_engine_rule_versions_rule_version UNIQUE (rule_id, version), 
	FOREIGN KEY(rule_id) REFERENCES rule_engine_rules (id) ON DELETE CASCADE, 
	FOREIGN KEY(changed_by) REFERENCES users (id)
);
CREATE TABLE IF NOT EXISTS sop_attachments (
	id UUID NOT NULL, 
	step_id UUID NOT NULL, 
	uploaded_by UUID NOT NULL, 
	original_filename VARCHAR(255) NOT NULL, 
	stored_filename VARCHAR(255) NOT NULL, 
	storage_path VARCHAR(500) NOT NULL, 
	media_type VARCHAR(20) NOT NULL, 
	content_type VARCHAR(100) NOT NULL, 
	size_bytes BIGINT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(step_id) REFERENCES sop_step_instances (id) ON DELETE CASCADE, 
	FOREIGN KEY(uploaded_by) REFERENCES users (id), 
	UNIQUE (stored_filename)
);
CREATE INDEX IF NOT EXISTS ix_sop_attachments_step_id ON sop_attachments (step_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE alert_assignments TO c2_runtime_secure;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE radar_detection_events TO c2_runtime_secure;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE radar_events TO c2_runtime_secure;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE radar_system_metrics TO c2_runtime_secure;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE radar_track_history TO c2_runtime_secure;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE radar_tracks TO c2_runtime_secure;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE rule_engine_execution_logs TO c2_runtime_secure;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE rule_engine_rule_versions TO c2_runtime_secure;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE rule_engine_rules TO c2_runtime_secure;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE sop_attachments TO c2_runtime_secure;
GRANT USAGE, SELECT ON SEQUENCE radar_track_history_id_seq, radar_system_metrics_id_seq TO c2_runtime_secure;
COMMIT;
