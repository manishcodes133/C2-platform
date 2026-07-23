-- Enable PostGIS
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS postgis_topology;

-- =========================
-- ROLES TABLE
-- =========================
CREATE TABLE roles (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) UNIQUE NOT NULL
);

CREATE TABLE permissions (
    id SERIAL PRIMARY KEY,
    resource VARCHAR(100) NOT NULL,
    action VARCHAR(100) NOT NULL,
    scope VARCHAR(50) DEFAULT 'GLOBAL',
    CONSTRAINT uq_permissions_resource_action UNIQUE (resource, action)
);

CREATE TABLE role_permissions (
    role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE role_inheritance (
    parent_role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    child_role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    PRIMARY KEY (parent_role_id, child_role_id)
);

-- =========================
-- USERS TABLE
-- =========================
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username VARCHAR(100) UNIQUE NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    hashed_password TEXT NOT NULL,
    role_id INT REFERENCES roles(id),
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =========================
-- ASSETS TABLE (PostGIS)
-- =========================
CREATE TABLE assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    type VARCHAR(100),
    status VARCHAR(50) DEFAULT 'ACTIVE',
    location GEOGRAPHY(POINT, 4326),
    height_m DOUBLE PRECISION,
    range_m DOUBLE PRECISION,
    bearing_deg DOUBLE PRECISION,
    fov_deg DOUBLE PRECISION,
    signal_source VARCHAR(255),
    frequency DOUBLE PRECISION,
    ip_address VARCHAR(64),
    port INTEGER,
    operator_id INTEGER,
    device_code VARCHAR(100),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT uq_assets_device_code UNIQUE (device_code)
);

CREATE INDEX idx_assets_location ON assets USING GIST (location);

-- =========================
-- JAMMER PROFILES TABLE
-- =========================
CREATE TABLE jammer_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id UUID NOT NULL UNIQUE REFERENCES assets(id) ON DELETE CASCADE,

    manufacturer VARCHAR(255) NOT NULL,
    model_number VARCHAR(255) NOT NULL,
    variant_block VARCHAR(100),
    serial_number VARCHAR(255) NOT NULL UNIQUE,
    asset_class VARCHAR(50) NOT NULL DEFAULT 'JAMMER',
    jammer_subtype VARCHAR(100) NOT NULL,
    mission_domain VARCHAR(50) NOT NULL,
    lifecycle_state VARCHAR(100) NOT NULL DEFAULT 'ACTIVE_SERVICE',

    dimensions_l_m DOUBLE PRECISION,
    dimensions_w_m DOUBLE PRECISION,
    dimensions_h_m DOUBLE PRECISION,
    weight_kg DOUBLE PRECISION,
    environmental_rating VARCHAR(255),
    operating_temp_min_c DOUBLE PRECISION,
    operating_temp_max_c DOUBLE PRECISION,
    ingress_protection_rating VARCHAR(50),

    platform_type VARCHAR(100) NOT NULL,
    mounting_configuration VARCHAR(100),
    antenna_configuration VARCHAR(100),
    vehicle_power_bus_type VARCHAR(100),
    cooling_integration_type VARCHAR(100),
    time_source_interface VARCHAR(100),
    ip_address VARCHAR(64) NOT NULL,
    port INTEGER NOT NULL,

    rf_coverage_min_mhz DOUBLE PRECISION NOT NULL,
    rf_coverage_max_mhz DOUBLE PRECISION NOT NULL,
    max_effective_radiated_power_dbm DOUBLE PRECISION,
    simultaneous_channels_max INTEGER,
    waveform_family_support JSONB DEFAULT '[]'::jsonb,
    modulation_support JSONB DEFAULT '[]'::jsonb,
    geolocation_method_support JSONB DEFAULT '[]'::jsonb,
    preset_technique_library_id VARCHAR(255),

    input_voltage_min_v DOUBLE PRECISION,
    input_voltage_max_v DOUBLE PRECISION,
    nominal_power_draw_w DOUBLE PRECISION,
    peak_power_draw_w DOUBLE PRECISION,
    battery_backup_present BOOLEAN DEFAULT FALSE,
    battery_backup_duration_min INTEGER,
    mtbf_hours DOUBLE PRECISION,
    built_in_test_level VARCHAR(100),
    secure_boot_supported BOOLEAN DEFAULT FALSE,
    tamper_detection_supported BOOLEAN DEFAULT FALSE,

    c2_interface_profiles JSONB DEFAULT '[]'::jsonb,
    ip_stack_support JSONB DEFAULT '[]'::jsonb,
    message_bus_protocols JSONB DEFAULT '[]'::jsonb,
    api_spec_version VARCHAR(100),
    data_model_standard_refs JSONB DEFAULT '[]'::jsonb,
    interoperability_cert_level VARCHAR(100),

    spectrum_authorization_profile VARCHAR(255),
    emissions_control_policy_id VARCHAR(255),
    rules_of_employment_profile_id VARCHAR(255),
    geofencing_policy_id VARCHAR(255),
    legal_jurisdiction_tags JSONB DEFAULT '[]'::jsonb,
    doctrinal_role_tags JSONB DEFAULT '[]'::jsonb,

    security_classification VARCHAR(50) NOT NULL,
    crypto_module_type VARCHAR(255),
    authn_methods_supported JSONB DEFAULT '[]'::jsonb,
    authz_role_profile_id VARCHAR(255),
    command_authorization_level VARCHAR(100),
    data_at_rest_encryption VARCHAR(100),
    data_in_transit_encryption VARCHAR(100),
    audit_policy_id VARCHAR(255),
    secure_logging_enabled BOOLEAN DEFAULT TRUE,
    patch_baseline_version VARCHAR(100),

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_jammer_profiles_asset_id ON jammer_profiles(asset_id);

-- =========================
-- DIRECTION FINDER PROFILES TABLE
-- =========================
CREATE TABLE direction_finder_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id UUID NOT NULL UNIQUE REFERENCES assets(id) ON DELETE CASCADE,

    manufacturer VARCHAR(255) NOT NULL,
    model_number VARCHAR(255) NOT NULL,
    variant_block VARCHAR(100),
    serial_number VARCHAR(255) NOT NULL UNIQUE,
    platform_class VARCHAR(100) NOT NULL,
    mobility_class VARCHAR(100) NOT NULL,
    mission_domain VARCHAR(50) NOT NULL,
    lifecycle_state VARCHAR(100) NOT NULL DEFAULT 'ACTIVE_SERVICE',

    antenna_array_type VARCHAR(100) NOT NULL,
    antenna_element_count INTEGER,
    antenna_polarization_support JSONB DEFAULT '[]'::jsonb,
    receiver_channel_count INTEGER,
    sample_rate_max_sps DOUBLE PRECISION,
    frequency_reference_type VARCHAR(100),
    frequency_reference_accuracy_ppb DOUBLE PRECISION,
    timing_holdover_seconds INTEGER,

    rf_min_mhz DOUBLE PRECISION NOT NULL,
    rf_max_mhz DOUBLE PRECISION NOT NULL,
    instantaneous_bandwidth_hz DOUBLE PRECISION,
    df_methods_supported JSONB DEFAULT '[]'::jsonb,
    bearing_accuracy_deg_rms DOUBLE PRECISION,
    bearing_output_reference VARCHAR(100),
    sensitivity_dbm DOUBLE PRECISION,
    dynamic_range_db DOUBLE PRECISION,
    calibration_profile_id VARCHAR(255),

    deployment_mode VARCHAR(100),
    site_id VARCHAR(255),
    mount_height_agl_m DOUBLE PRECISION,
    sensor_boresight_offset_deg DOUBLE PRECISION,
    heading_alignment_offset_deg DOUBLE PRECISION,
    lever_arm_offset_m JSONB DEFAULT '{}'::jsonb,
    geodetic_datum VARCHAR(50) DEFAULT 'WGS84',
    altitude_reference VARCHAR(50) DEFAULT 'MSL',
    survey_position_accuracy_m DOUBLE PRECISION,

    network_node_id VARCHAR(255),
    primary_ipv4 VARCHAR(64),
    transport_protocols JSONB DEFAULT '[]'::jsonb,
    message_protocols JSONB DEFAULT '[]'::jsonb,
    data_format_profiles JSONB DEFAULT '[]'::jsonb,
    time_sync_protocol VARCHAR(100),
    ptp_profile VARCHAR(100),
    api_version VARCHAR(100),
    interoperability_profile VARCHAR(255),

    security_classification VARCHAR(50) NOT NULL,
    releasability_marking VARCHAR(255),
    authz_policy_id VARCHAR(255),
    data_in_transit_encryption VARCHAR(100),
    secure_boot_enabled BOOLEAN DEFAULT TRUE,
    audit_policy_id VARCHAR(255),

    firmware_version VARCHAR(100),
    software_stack_version VARCHAR(100),
    configuration_baseline_id VARCHAR(255),
    calibration_due_date VARCHAR(50),
    mtbf_hours DOUBLE PRECISION,
    maintenance_echelon VARCHAR(100),

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_direction_finder_profiles_asset_id ON direction_finder_profiles(asset_id);

-- =========================
-- SMS NODE HEALTH TABLE
-- =========================
CREATE TABLE sms_node_health (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_node VARCHAR(100) NOT NULL UNIQUE,
    last_heartbeat TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    online BOOLEAN NOT NULL DEFAULT FALSE,
    metrics JSONB DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_sms_node_health_source_node ON sms_node_health(source_node);

-- =========================
-- SMS DETECTIONS TABLE
-- =========================
CREATE TABLE sms_detections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_node VARCHAR(100) NOT NULL,
    timestamp_utc TIMESTAMPTZ NOT NULL,
    frequency_hz BIGINT NOT NULL,
    bandwidth_hz INTEGER,
    power_dbm DOUBLE PRECISION,
    snr_db DOUBLE PRECISION,
    modulation VARCHAR(100),
    confidence DOUBLE PRECISION,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    altitude_m DOUBLE PRECISION,
    doa_azimuth_deg DOUBLE PRECISION,
    doa_elevation_deg DOUBLE PRECISION,
    doa_rmse_deg DOUBLE PRECISION,
    raw_payload JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_sms_detections_source_node ON sms_detections(source_node);
CREATE INDEX idx_sms_detections_timestamp_utc ON sms_detections(timestamp_utc);
CREATE INDEX idx_sms_detections_frequency_hz ON sms_detections(frequency_hz);

-- =========================
-- SMS TRACKS TABLE
-- =========================
CREATE TABLE sms_tracks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    track_code VARCHAR(100) NOT NULL UNIQUE,
    first_seen TIMESTAMPTZ NOT NULL,
    last_seen TIMESTAMPTZ NOT NULL,
    frequency_min_hz BIGINT NOT NULL,
    frequency_max_hz BIGINT NOT NULL,
    avg_power_dbm DOUBLE PRECISION,
    mobility VARCHAR(50),
    classification VARCHAR(255),
    threat_level INTEGER NOT NULL DEFAULT 0,
    centroid_latitude DOUBLE PRECISION,
    centroid_longitude DOUBLE PRECISION,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_sms_tracks_last_seen ON sms_tracks(last_seen);

-- =========================
-- SMS THREATS TABLE
-- =========================
CREATE TABLE sms_threats (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    track_id UUID NOT NULL REFERENCES sms_tracks(id) ON DELETE CASCADE,
    threat_type VARCHAR(255) NOT NULL,
    risk_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    priority VARCHAR(20) NOT NULL DEFAULT 'LOW',
    recommended_action TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    details JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_sms_threats_track_id ON sms_threats(track_id);
CREATE INDEX idx_sms_threats_priority ON sms_threats(priority);
CREATE INDEX idx_sms_threats_status ON sms_threats(status);

-- =========================
-- ALERTS TABLE
-- =========================
CREATE TABLE alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id UUID REFERENCES assets(id) ON DELETE CASCADE,
    severity VARCHAR(20) NOT NULL,
    status VARCHAR(20) DEFAULT 'NEW',
    description TEXT,
    location GEOGRAPHY(POINT, 4326),
    acknowledged_by UUID REFERENCES users(id),
    acknowledged_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_alerts_location ON alerts USING GIST (location);
CREATE INDEX idx_alerts_status ON alerts(status);

-- =========================
-- RF SIGNALS (Partitioned)
-- =========================
CREATE TABLE rf_signals (
    id BIGSERIAL,
    frequency DOUBLE PRECISION NOT NULL,
    power_level DOUBLE PRECISION NOT NULL,
    modulation VARCHAR(50) DEFAULT 'UNKNOWN',
    bandwidth_hz DOUBLE PRECISION,
    confidence DOUBLE PRECISION DEFAULT 0.5,
    doa_deg DOUBLE PRECISION,
    location GEOGRAPHY(POINT, 4326),
    detected_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (id, detected_at)
) PARTITION BY RANGE (detected_at);

-- Monthly partition example
CREATE TABLE rf_signals_2026_01 PARTITION OF rf_signals
FOR VALUES FROM ('2026-01-01') TO ('2026-02-01');

CREATE INDEX idx_rf_location_2026_01
ON rf_signals_2026_01
USING GIST (location);

-- =========================
-- GEOSPATIAL INGESTION SOURCES TABLE
-- =========================
CREATE TABLE geospatial_ingestion_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_name VARCHAR(255) NOT NULL UNIQUE,
    source_type VARCHAR(50) NOT NULL,
    transport VARCHAR(50) NOT NULL DEFAULT 'API',
    classification VARCHAR(50) NOT NULL DEFAULT 'UNCLASSIFIED',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_geo_sources_source_name ON geospatial_ingestion_sources(source_name);
CREATE INDEX idx_geo_sources_is_active ON geospatial_ingestion_sources(is_active);

-- =========================
-- AUDIT LOG TABLE
-- =========================
CREATE TABLE audit_logs (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID REFERENCES users(id),
    action VARCHAR(255),
    entity VARCHAR(100),
    entity_id UUID,
    details JSONB DEFAULT '{}'::jsonb,
    timestamp TIMESTAMPTZ DEFAULT NOW()
);

-- =========================
-- DEVICE HISTORY TABLE
-- To track Asset's movement
-- ST_DWithin proximity queries
-- =========================
CREATE TABLE IF NOT EXISTS device_history (
    id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id    UUID         NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    location    GEOGRAPHY(POINT, 4326) NOT NULL,
    altitude_m  DOUBLE PRECISION,
    speed_mps   DOUBLE PRECISION,
    heading_deg DOUBLE PRECISION,
    status      VARCHAR(50),
    recorded_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
 
-- Spatial index —  For ST_DWithin
CREATE INDEX IF NOT EXISTS idx_device_history_location
    ON device_history USING GIST (location);
 
-- Time index — for latest position of asset
CREATE INDEX IF NOT EXISTS idx_device_history_asset_time
    ON device_history (asset_id, recorded_at DESC);
 
-- =========================
-- GEOFENCES TABLE
-- To define Polygon zones
-- ST_Within entry/exit detection
-- =========================
CREATE TABLE IF NOT EXISTS geofences (
    id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(255) NOT NULL,
    description     TEXT,
    zone_type       VARCHAR(50)  NOT NULL DEFAULT 'EXCLUSION',
    boundary        GEOGRAPHY(POLYGON, 4326) NOT NULL,
    alert_on_entry  BOOLEAN      NOT NULL DEFAULT TRUE,
    alert_on_exit   BOOLEAN      NOT NULL DEFAULT FALSE,
    severity        VARCHAR(20)  NOT NULL DEFAULT 'HIGH',
    is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
    created_by      UUID         REFERENCES users(id),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
 
-- Spatial index —  For ST_Within
CREATE INDEX IF NOT EXISTS idx_geofences_boundary
    ON geofences USING GIST (boundary);
 
CREATE INDEX IF NOT EXISTS idx_geofences_active
    ON geofences (is_active);
 
-- =========================
-- GEOFENCE VIOLATIONS TABLE
-- When what asset is entering/leaving from which zone
-- =========================
CREATE TABLE IF NOT EXISTS geofence_violations (
    id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    geofence_id    UUID        NOT NULL REFERENCES geofences(id)  ON DELETE CASCADE,
    asset_id       UUID        NOT NULL REFERENCES assets(id)     ON DELETE CASCADE,
    violation_type VARCHAR(10) NOT NULL DEFAULT 'ENTRY',
    location       GEOGRAPHY(POINT, 4326),
    detected_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
 
CREATE INDEX IF NOT EXISTS idx_geofence_violations_geofence
    ON geofence_violations (geofence_id);
 
CREATE INDEX IF NOT EXISTS idx_geofence_violations_asset
    ON geofence_violations (asset_id);
 
CREATE INDEX IF NOT EXISTS idx_geofence_violations_detected
    ON geofence_violations (detected_at DESC);
 

-- =========================
-- NEW VEHICLE TRACKING TABLES
-- =========================

-- Asset Positions: Historical movement tracking
CREATE TABLE asset_positions (
    id BIGSERIAL PRIMARY KEY,
    asset_id UUID NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    location GEOGRAPHY(POINT,4326) NOT NULL,
    speed_kmh DOUBLE PRECISION,
    heading_deg DOUBLE PRECISION,
    battery_pct INTEGER,
    ignition BOOLEAN,
    device_health VARCHAR(20),
    detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_asset_positions_asset_time
ON asset_positions(asset_id, detected_at DESC);

CREATE INDEX idx_asset_positions_location
ON asset_positions USING GIST(location);

-- Asset Live Status: Current state cache
CREATE TABLE asset_live_status (
    asset_id UUID PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
    location GEOGRAPHY(POINT,4326),
    speed_kmh DOUBLE PRECISION,
    heading_deg DOUBLE PRECISION,
    battery_pct INTEGER,
    ignition BOOLEAN,
    online BOOLEAN DEFAULT TRUE,
    last_seen TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Asset Events: Vehicle-specific operational events
CREATE TABLE asset_events (
    id BIGSERIAL PRIMARY KEY,
    asset_id UUID REFERENCES assets(id) ON DELETE CASCADE,
    event_type VARCHAR(50) NOT NULL,
    severity VARCHAR(20) NOT NULL,
    details JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- RADAR INTELLIGENCE TABLES
-- High-performance time-series storage for Anti-Drone C4ISR
-- =============================================================================

-- ── radar_tracks: latest state per track (upserted, not appended) ─────────────
CREATE TABLE IF NOT EXISTS radar_tracks (
    track_id        VARCHAR(64)  PRIMARY KEY,
    radar_id        VARCHAR(16),
    lat             DOUBLE PRECISION NOT NULL,
    lon             DOUBLE PRECISION NOT NULL,
    altitude        DOUBLE PRECISION DEFAULT 0,
    speed_kmh       DOUBLE PRECISION DEFAULT 0,
    heading         DOUBLE PRECISION DEFAULT 0,
    signal_dbm      DOUBLE PRECISION,
    drone_type      VARCHAR(64)  NOT NULL DEFAULT 'UNKNOWN',
    status          VARCHAR(32)  NOT NULL DEFAULT 'TRACKED',
    confidence      DOUBLE PRECISION,
    threat_level    VARCHAR(16),
    threat_score    DOUBLE PRECISION,
    sources         JSONB        DEFAULT '[]'::jsonb,
    distance_m      DOUBLE PRECISION,
    source_port     INTEGER,
    is_approaching  BOOLEAN      DEFAULT FALSE,
    in_restricted_zone BOOLEAN   DEFAULT FALSE,
    anomalies       JSONB        DEFAULT '[]'::jsonb,
    first_seen      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    last_updated    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    update_count    INTEGER      DEFAULT 1,
    source          VARCHAR(32)  NOT NULL DEFAULT 'simulator'
);

CREATE INDEX IF NOT EXISTS idx_radar_tracks_radar_id     ON radar_tracks(radar_id);
CREATE INDEX IF NOT EXISTS idx_radar_tracks_status       ON radar_tracks(status);
CREATE INDEX IF NOT EXISTS idx_radar_tracks_threat_level ON radar_tracks(threat_level);
CREATE INDEX IF NOT EXISTS idx_radar_tracks_last_updated ON radar_tracks(last_updated);

-- ── radar_track_history: time-series position log ────────────────────────────
-- Partitioned by month for efficient range queries and retention cleanup.
CREATE TABLE IF NOT EXISTS radar_track_history (
    id          BIGSERIAL,
    track_id    VARCHAR(64)      NOT NULL,
    lat         DOUBLE PRECISION NOT NULL,
    lon         DOUBLE PRECISION NOT NULL,
    altitude    DOUBLE PRECISION,
    speed_kmh   DOUBLE PRECISION,
    heading     DOUBLE PRECISION,
    signal_dbm  DOUBLE PRECISION,
    drone_type  VARCHAR(64),
    status      VARCHAR(32),
    threat_level VARCHAR(16),
    recorded_at TIMESTAMPTZ      NOT NULL DEFAULT NOW(),
    PRIMARY KEY (id, recorded_at)
) PARTITION BY RANGE (recorded_at);

-- Current + next month partitions
CREATE TABLE IF NOT EXISTS radar_track_history_2026_04
    PARTITION OF radar_track_history
    FOR VALUES FROM ('2026-04-01') TO ('2026-05-01');

CREATE TABLE IF NOT EXISTS radar_track_history_2026_05
    PARTITION OF radar_track_history
    FOR VALUES FROM ('2026-05-01') TO ('2026-06-01');

CREATE TABLE IF NOT EXISTS radar_track_history_2026_06
    PARTITION OF radar_track_history
    FOR VALUES FROM ('2026-06-01') TO ('2026-07-01');

CREATE TABLE IF NOT EXISTS radar_track_history_2026_07
    PARTITION OF radar_track_history
    FOR VALUES FROM ('2026-07-01') TO ('2026-08-01');

CREATE INDEX IF NOT EXISTS idx_rth_track_id    ON radar_track_history_2026_04(track_id);
CREATE INDEX IF NOT EXISTS idx_rth_recorded_at ON radar_track_history_2026_04(recorded_at);
CREATE INDEX IF NOT EXISTS idx_rth_track_id_05 ON radar_track_history_2026_05(track_id);
CREATE INDEX IF NOT EXISTS idx_rth_track_id_06 ON radar_track_history_2026_06(track_id);
CREATE INDEX IF NOT EXISTS idx_rth_track_id_07 ON radar_track_history_2026_07(track_id);

-- ── radar_events: intelligence event log ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS radar_events (
    id          BIGSERIAL    PRIMARY KEY,
    event_id    VARCHAR(32)  NOT NULL UNIQUE,
    event_type  VARCHAR(32)  NOT NULL,
    track_id    VARCHAR(64)  NOT NULL,
    severity    VARCHAR(16)  NOT NULL DEFAULT 'LOW',
    description TEXT,
    detail      TEXT,
    lat         DOUBLE PRECISION,
    lon         DOUBLE PRECISION,
    altitude    DOUBLE PRECISION,
    speed_kmh   DOUBLE PRECISION,
    drone_type  VARCHAR(64),
    threat_level VARCHAR(16),
    distance_m  DOUBLE PRECISION,
    occurred_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_radar_events_track_id    ON radar_events(track_id);
CREATE INDEX IF NOT EXISTS idx_radar_events_severity    ON radar_events(severity);
CREATE INDEX IF NOT EXISTS idx_radar_events_event_type  ON radar_events(event_type);
CREATE INDEX IF NOT EXISTS idx_radar_events_occurred_at ON radar_events(occurred_at);

-- ── radar_system_metrics: pipeline health snapshots ──────────────────────────
CREATE TABLE IF NOT EXISTS radar_system_metrics (
    id              BIGSERIAL    PRIMARY KEY,
    active_tracks   INTEGER      DEFAULT 0,
    messages_per_sec DOUBLE PRECISION DEFAULT 0,
    queue_depth     INTEGER      DEFAULT 0,
    events_total    INTEGER      DEFAULT 0,
    dropped_total   INTEGER      DEFAULT 0,
    latency_ms      DOUBLE PRECISION,
    recorded_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rsm_recorded_at ON radar_system_metrics(recorded_at);

-- =========================
-- ELECTRIC FENCE PROFILES TABLE
-- Stores device connection/config per asset
-- =========================
CREATE TABLE electric_fence_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id UUID NOT NULL UNIQUE REFERENCES assets(id) ON DELETE CASCADE,
 
    ip_address VARCHAR(64) NOT NULL,
    port INTEGER NOT NULL,
 
    -- old | new
    firmware_version VARCHAR(20) NOT NULL DEFAULT 'new',
 
    -- optional: keeps the status endpoint path used for polling
    status_path VARCHAR(50) NOT NULL DEFAULT 'ftstatus.xml',
 
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 
    CONSTRAINT uq_electric_fence_profiles_asset_id UNIQUE (asset_id),
    CONSTRAINT chk_electric_fence_profiles_port CHECK (port > 0 AND port < 65536),
    CONSTRAINT chk_electric_fence_profiles_firmware_version CHECK (firmware_version IN ('old', 'new'))
);
 
CREATE INDEX IF NOT EXISTS idx_electric_fence_profiles_asset_id
    ON electric_fence_profiles(asset_id);
 
CREATE INDEX IF NOT EXISTS idx_electric_fence_profiles_is_active
    ON electric_fence_profiles(is_active);
 
 
-- =========================
-- ELECTRIC FENCE LIVE STATUS TABLE
-- Stores latest XML response from device
-- =========================
CREATE TABLE electric_fence_status (
    asset_id UUID PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
 
    vret INTEGER,
    vout INTEGER,
    sv INTEGER,
    btv INTEGER,
 
    mains INTEGER,
    enc INTEGER,
    lid INTEGER,
    sync INTEGER,
    temp DOUBLE PRECISION,
 
    intr INTEGER,
    fence INTEGER,
    gd1 INTEGER,
    gd2 INTEGER,
 
    sen1 INTEGER,
    sen2 INTEGER,
    sen3 INTEGER,
    sen4 INTEGER,
 
    raw_payload JSONB DEFAULT '{}'::jsonb,
    status_source VARCHAR(20) NOT NULL DEFAULT 'ftstatus.xml',
    last_polled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
 
CREATE INDEX IF NOT EXISTS idx_electric_fence_status_last_polled_at
    ON electric_fence_status(last_polled_at);