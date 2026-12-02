import uuid
from sqlalchemy import Column, String, Boolean, ForeignKey, Text, TIMESTAMP, Integer, BigInteger, Float, Table, UniqueConstraint, Index, DateTime
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship, backref
from geoalchemy2 import Geography
from app.database import Base
from sqlalchemy.sql import func
from sqlalchemy.ext.associationproxy import association_proxy
from sqlalchemy import text, CheckConstraint
from sqlalchemy.orm import Mapped, mapped_column


role_permissions = Table(
    "role_permissions",
    Base.metadata,
    Column("role_id", Integer, ForeignKey("roles.id"), primary_key=True),
    Column("permission_id", Integer, ForeignKey("permissions.id"), primary_key=True),
    # extend_existing=True,
)


role_inheritance = Table(
    "role_inheritance",
    Base.metadata,
    Column("parent_role_id", Integer, ForeignKey("roles.id"), primary_key=True),
    Column("child_role_id", Integer, ForeignKey("roles.id"), primary_key=True),
    # extend_existing=True,
)

class User(Base):
    __tablename__ = "users"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    username = Column(String, unique=True)
    email = Column(String, unique=True)
    hashed_password = Column(Text)

    auth_provider = Column(
        String(16),
        nullable=False,
        default="local",
        server_default="local"
    )

    directory_dn = Column(Text, nullable=True)

    __table_args__ = (
        CheckConstraint(
            "(auth_provider = 'local' AND directory_dn IS NULL) OR "
            "(auth_provider = 'ldap' AND directory_dn IS NOT NULL "
            "AND length(btrim(directory_dn)) BETWEEN 1 AND 2048)",
            name="ck_users_auth_provider"
        ),
        Index(
            "uq_users_directory_dn",
            func.lower(func.btrim(directory_dn)),
            unique=True,
            postgresql_where=directory_dn.isnot(None)
        ),
    )

    is_active = Column(Boolean, default=True)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())

    role_id = Column(Integer, ForeignKey("roles.id"), nullable=True)
    role = relationship("Role", back_populates="users")

    password_reset_tokens = relationship(
        "PasswordResetToken",
        back_populates="user"
    )

    # Alerts acknowledged by this user
    acknowledged_alerts = relationship(
        "Alert",
        back_populates="acknowledger",
        foreign_keys="Alert.acknowledged_by"
    )

    # Alert assignment records
    alert_assignments = relationship(
        "AlertAssignment",
        back_populates="user",
        cascade="all, delete-orphan"
    )

    # Convenient access to assigned alerts
    assigned_alerts = association_proxy(
        "alert_assignments",
        "alert",
        creator=lambda alert: AlertAssignment(alert=alert)
    )

    audit_logs = relationship(
        "AuditLog",
        primaryjoin="User.id == foreign(AuditLog.user_id)",
        back_populates="user",
        viewonly=True,
    )

    imei_number = Column(String(30), unique=True, nullable=True)
    ip_address = Column(String(45), nullable=True)
    port_number = Column(Integer, nullable=True)
    is_mobile_user = Column(Boolean, default=False)

class Role(Base):
    __tablename__ = "roles"
    # __table_args__ = {"extend_existing": True}
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True)
    level = Column(Integer, default=1)
    users = relationship("User", back_populates="role")
    permissions = relationship("Permission", secondary=role_permissions, back_populates="roles")
    

class Permission(Base):
    __tablename__ = "permissions"
    __table_args__ = (UniqueConstraint("resource", "action", name="uq_permissions_resource_action"),)

    id = Column(Integer, primary_key=True, index=True)
    resource = Column(String, nullable=False)
    action = Column(String, nullable=False)
    scope = Column(String, default="GLOBAL")
    roles = relationship("Role", secondary=role_permissions, back_populates="permissions")




class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True)
    token_hash = Column(String, nullable=False, unique=True, index=True)
    expires_at = Column(TIMESTAMP(timezone=True), nullable=False)
    used_at = Column(TIMESTAMP(timezone=True), nullable=True)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())

    user = relationship("User", back_populates="password_reset_tokens")


class Asset(Base):
    __tablename__ = "assets"
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String, index=True)
    type = Column(String)
    status = Column(String)

    # Signal Analyzer (SIGNAL_ANALYZER) specific fields
    signal_source = Column(String, nullable=True, index=True)
    frequency = Column(Float, nullable=True, index=True)

    # Admin "Signal Analyzer" integration fields
    ip_address = Column(String, nullable=True, index=True)
    port = Column(Integer, nullable=True, index=True)
    operator_id = Column(Integer, nullable=True, index=True)

    device_code = Column(String, nullable=True, index=True)
    icon = Column(String, nullable=True)
    color = Column(String(7), nullable=True)

    # APU: "SINGLE" or "DUAL" axis; for DUAL, the elevation drive's COM port or ip:port
    apu_connection_type = Column(String, nullable=True)
    apu_el_port = Column(String, nullable=True)
    # APU: multiplier applied to the DF range when working out the target position
    apu_range_factor = Column(Float, nullable=True)

    # Radar TCP Ingestion
    tcp_port = Column(Integer, nullable=True, index=True)
    circle_range_km = Column(Float, nullable=True)
    connection_status = Column(String, nullable=True, default="DISCONNECTED")
    health_status = Column(String, nullable=True, default="HEALTHY")
    last_seen_at = Column(TIMESTAMP(timezone=True), nullable=True)

    location = Column(Geography("POINT", srid=4326))
    height_m = Column(Float)
    range_m = Column(Float)
    bearing_deg = Column(Float)
    fov_deg = Column(Float)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())
    alerts = relationship("Alert", back_populates="asset")
    jammer_profile = relationship("JammerProfile", back_populates="asset", uselist=False)
    direction_finder_profile = relationship("DirectionFinderProfile", back_populates="asset", uselist=False)
    device_history = relationship("DeviceHistory", back_populates="asset", cascade="all, delete-orphan") # Added cascade for automatic cleanup of history when asset is deleted
    vms_camera = relationship("VMSCamera", back_populates="asset", uselist=False,cascade="all, delete-orphan", passive_deletes=True)



class Alert(Base):
    __tablename__ = "alerts"
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    asset_id = Column(UUID(as_uuid=True), ForeignKey("assets.id"))
    alert_name = Column(String)
    alert_type = Column(String)
    severity = Column(String)
    status = Column(String, default="NEW")
    description = Column(Text)
    location = Column(Geography("POINT", srid=4326))
    acknowledged_by = Column(UUID(as_uuid=True), ForeignKey("users.id"))
    acknowledged_at = Column(TIMESTAMP(timezone=True))
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), nullable=True, onupdate=func.now())
    last_seen = Column(TIMESTAMP(timezone=True), server_default=func.now())
    confidence = Column(Float, default=1.0)
    occurrence_count = Column(Integer, default=1)

    assigned_to = Column(
        UUID(as_uuid=True),
        ForeignKey("users.id"),
        nullable=True
    )

    asset = relationship("Asset", back_populates="alerts")
    acknowledger = relationship(
        "User",
        back_populates="acknowledged_alerts",
        foreign_keys=[acknowledged_by]
    )
    other = Column(JSONB)

    # Assignment records
    alert_assignments = relationship(
        "AlertAssignment",
        back_populates="alert",
    )

    # Convenient access to assigned users
    assigned_users = association_proxy(
        "alert_assignments",
        "user",
        creator=lambda user: AlertAssignment(user=user)
    )

class AlertSeverity(Base):
    __tablename__ = "alert_severities"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(100), unique=True, nullable=False, index=True)
    code = Column(String(50), unique=True, nullable=False, index=True)
    priority = Column(Integer, unique=True, nullable=False, index=True)
    color = Column(String(50), nullable=False, default="#64748B")
    description = Column(Text, nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

    alert_types = relationship("AlertType", back_populates="severity", passive_deletes=False)


class AlertType(Base):
    __tablename__ = "alert_types"
    __table_args__ = (
        UniqueConstraint("code", name="uq_alert_types_code"),
        Index("idx_alert_types_module_id", "module_id"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    module_id = Column(String(64), nullable=False, index=True)
    name = Column(String(150), nullable=False)
    code = Column(String(100), nullable=False, index=True)
    description = Column(Text, nullable=True)
    severity_id = Column(UUID(as_uuid=True), ForeignKey("alert_severities.id", ondelete="RESTRICT"), nullable=False, index=True)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

    severity = relationship("AlertSeverity", back_populates="alert_types")



class SopInstance(Base):
    __tablename__ = "sop_instances"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    alert_id = Column(UUID(as_uuid=True), ForeignKey("alerts.id"), nullable=False, unique=True)
    sop_code = Column(String, nullable=False, default="SOP_ALERT_RESPONSE")
    status = Column(String, nullable=False, default="IN_PROGRESS")  
    launched_by = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    launched_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    completed_at = Column(TIMESTAMP(timezone=True), nullable=True)

    steps = relationship("SopStepInstance", back_populates="sop", cascade="all, delete-orphan")


class SopStepInstance(Base):
    __tablename__ = "sop_step_instances"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    sop_id = Column(UUID(as_uuid=True), ForeignKey("sop_instances.id"), nullable=False)
    step_order = Column(Integer, nullable=False)
    title = Column(String, nullable=False)
    description = Column(Text)
    status = Column(String, nullable=False, default="PENDING")
    assigned_to = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    started_at = Column(TIMESTAMP(timezone=True), nullable=True)
    completed_at = Column(TIMESTAMP(timezone=True), nullable=True)
    note = Column(Text, nullable=True)

    sop = relationship("SopInstance", back_populates="steps")
    completed_by = Column(
        UUID(as_uuid=True),
        nullable=True,
        index=True
    )




class SopAttachment(Base):
    __tablename__ = "sop_attachments"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )

    # Assumes your SOP step primary key is a UUID.
    # Match this type and FK target to your existing SOP step model.
    step_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("sop_step_instances.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    uploaded_by: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id"),
        nullable=False,
    )

    original_filename: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )

    stored_filename: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        nullable=False,
    )

    storage_path: Mapped[str] = mapped_column(
        String(500),
        nullable=False,
    )

    media_type: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
    )

    content_type: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
    )

    size_bytes: Mapped[int] = mapped_column(
        BigInteger,
        nullable=False,
    )

    created_at: Mapped[DateTime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )


    
class DecodioApiConfig(Base):
    __tablename__ = "decodio_api_config"

    id = Column(Integer, primary_key=True, default=1)
    enabled = Column(Boolean, default=False, nullable=False)
    host = Column(String, nullable=False, default="127.0.0.1")
    port = Column(Integer, nullable=False, default=9100)
    connect_timeout_seconds = Column(Float, nullable=False, default=5.0)
    read_timeout_seconds = Column(Float, nullable=False, default=45.0)
    heartbeat_interval_seconds = Column(Integer, nullable=False, default=15)
    ack_timeout_seconds = Column(Float, nullable=False, default=8.0)
    reconnect_max_seconds = Column(Integer, nullable=False, default=60)
    json_format = Column(String, nullable=False, default="auto")
    event_aliases = Column(JSONB, default=dict)
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())


class JammerProfile(Base):
    __tablename__ = "jammer_profiles"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    asset_id = Column(UUID(as_uuid=True), ForeignKey("assets.id"), nullable=False, unique=True)

    manufacturer = Column(String, nullable=False)
    model_number = Column(String, nullable=False)
    variant_block = Column(String)
    serial_number = Column(String, nullable=False, unique=True)
    asset_class = Column(String, nullable=False, default="JAMMER")
    jammer_subtype = Column(String, nullable=False)
    mission_domain = Column(String, nullable=False)
    lifecycle_state = Column(String, nullable=False, default="ACTIVE_SERVICE")

    dimensions_l_m = Column(Float)
    dimensions_w_m = Column(Float)
    dimensions_h_m = Column(Float)
    weight_kg = Column(Float)
    environmental_rating = Column(String)
    operating_temp_min_c = Column(Float)
    operating_temp_max_c = Column(Float)
    ingress_protection_rating = Column(String)

    platform_type = Column(String, nullable=False)
    mounting_configuration = Column(String)
    antenna_configuration = Column(String)
    vehicle_power_bus_type = Column(String)
    cooling_integration_type = Column(String)
    time_source_interface = Column(String)
    ip_address = Column(String, nullable=False)
    port = Column(Integer, nullable=False)

    rf_coverage_min_mhz = Column(Float, nullable=False)
    rf_coverage_max_mhz = Column(Float, nullable=False)
    max_effective_radiated_power_dbm = Column(Float)
    simultaneous_channels_max = Column(Integer)
    waveform_family_support = Column(JSONB, default=list)
    modulation_support = Column(JSONB, default=list)
    geolocation_method_support = Column(JSONB, default=list)
    preset_technique_library_id = Column(String)

    input_voltage_min_v = Column(Float)
    input_voltage_max_v = Column(Float)
    nominal_power_draw_w = Column(Float)
    peak_power_draw_w = Column(Float)
    battery_backup_present = Column(Boolean, default=False)
    battery_backup_duration_min = Column(Integer)
    mtbf_hours = Column(Float)
    built_in_test_level = Column(String)
    secure_boot_supported = Column(Boolean, default=False)
    tamper_detection_supported = Column(Boolean, default=False)

    c2_interface_profiles = Column(JSONB, default=list)
    ip_stack_support = Column(JSONB, default=list)
    message_bus_protocols = Column(JSONB, default=list)
    api_spec_version = Column(String)
    data_model_standard_refs = Column(JSONB, default=list)
    interoperability_cert_level = Column(String)

    spectrum_authorization_profile = Column(String)
    emissions_control_policy_id = Column(String)
    rules_of_employment_profile_id = Column(String)
    geofencing_policy_id = Column(String)
    legal_jurisdiction_tags = Column(JSONB, default=list)
    doctrinal_role_tags = Column(JSONB, default=list)

    security_classification = Column(String, nullable=False)
    crypto_module_type = Column(String)
    authn_methods_supported = Column(JSONB, default=list)
    authz_role_profile_id = Column(String)
    command_authorization_level = Column(String)
    data_at_rest_encryption = Column(String)
    data_in_transit_encryption = Column(String)
    audit_policy_id = Column(String)
    secure_logging_enabled = Column(Boolean, default=True)
    patch_baseline_version = Column(String)

    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

    asset = relationship("Asset", back_populates="jammer_profile")


class DirectionFinderProfile(Base):
    __tablename__ = "direction_finder_profiles"

    __table_args__ = (
        Index("idx_df_asset_id", "asset_id"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    asset_id = Column(UUID(as_uuid=True), ForeignKey("assets.id"), nullable=False, unique=True)

    manufacturer = Column(String, nullable=True)
    model_number = Column(String, nullable=True)
    variant_block = Column(String)
    serial_number = Column(String, nullable=True, unique=True)
    platform_class = Column(String, nullable=True)
    mobility_class = Column(String, nullable=True)
    mission_domain = Column(String, nullable=True)
    lifecycle_state = Column(String, nullable=False, default="ACTIVE_SERVICE")

    antenna_array_type = Column(String, nullable=True)
    antenna_element_count = Column(Integer)
    antenna_polarization_support = Column(JSONB, default=list)
    receiver_channel_count = Column(Integer)
    sample_rate_max_sps = Column(Float)
    frequency_reference_type = Column(String)
    frequency_reference_accuracy_ppb = Column(Float)
    timing_holdover_seconds = Column(Integer)

    rf_min_mhz = Column(Float, nullable=False)
    rf_max_mhz = Column(Float, nullable=False)
    instantaneous_bandwidth_hz = Column(Float)
    df_methods_supported = Column(JSONB, default=list)
    bearing_accuracy_deg_rms = Column(Float)
    bearing_output_reference = Column(String)
    sensitivity_dbm = Column(Float)
    dynamic_range_db = Column(Float)
    calibration_profile_id = Column(String)

    deployment_mode = Column(String)
    site_id = Column(String)
    mount_height_agl_m = Column(Float)
    sensor_boresight_offset_deg = Column(Float)
    heading_alignment_offset_deg = Column(Float)
    lever_arm_offset_m = Column(JSONB, default=dict)
    geodetic_datum = Column(String, default="WGS84")
    altitude_reference = Column(String, default="MSL")
    survey_position_accuracy_m = Column(Float)

    network_node_id = Column(String, index=True)
    primary_ipv4 = Column(String)
    port = Column(Integer)
    transport_protocols = Column(JSONB, default=list)
    message_protocols = Column(JSONB, default=list)
    data_format_profiles = Column(JSONB, default=list)
    time_sync_protocol = Column(String)
    ptp_profile = Column(String)
    api_version = Column(String)
    interoperability_profile = Column(String)

    security_classification = Column(String, nullable=True)
    releasability_marking = Column(String)
    authz_policy_id = Column(String)
    data_in_transit_encryption = Column(String)
    secure_boot_enabled = Column(Boolean, default=True)
    audit_policy_id = Column(String)

    firmware_version = Column(String)
    software_stack_version = Column(String)
    configuration_baseline_id = Column(String)
    calibration_due_date = Column(String)
    mtbf_hours = Column(Float)
    maintenance_echelon = Column(String)

    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

    asset = relationship("Asset", back_populates="direction_finder_profile")

    detections = relationship(
    "DfReadings",
    back_populates="profile",
    cascade="all, delete-orphan"
)

class ElectricFenceProfile(Base):
    __tablename__ = "electric_fence_profiles"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    asset_id = Column(UUID(as_uuid=True), ForeignKey("assets.id", ondelete="CASCADE"), nullable=False, unique=True)

    ip_address = Column(String, nullable=False)
    port = Column(Integer, nullable=False)
    firmware_version = Column(String(20), nullable=False, default="new")

    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

    asset = relationship("Asset", backref=backref("electric_fence_profile", passive_deletes=True))

class ElectricFenceFencePath(Base):
    __tablename__ = "electric_fence_paths"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    asset_id = Column(UUID(as_uuid=True), ForeignKey("assets.id", ondelete="CASCADE"), nullable=False, unique=True)

    # Fixed reference points (always known, never ambiguous)
    start_lat = Column(Float, nullable=False)
    start_lon = Column(Float, nullable=False)
    end_lat = Column(Float, nullable=False)
    end_lon = Column(Float, nullable=False)

    # Single source of truth for rendering + future edits.
    # Ordered list from start -> end, including all mid-points, each with a stable id:
    # [{"id": "pt_...", "lat": .., "lon": ..}, ...]
    ordered_points = Column(JSONB, nullable=False, default=list)

    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

    asset = relationship("Asset", backref=backref("electric_fence_path", passive_deletes=True))

class ElectricFencePendingUpload(Base):
    __tablename__ = "electric_fence_pending_uploads"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    device_name = Column(String, nullable=False, unique=True)
    start_lat = Column(Float, nullable=False)
    start_lon = Column(Float, nullable=False)
    end_lat = Column(Float, nullable=False)
    end_lon = Column(Float, nullable=False)
    mid_points = Column(JSONB, nullable=False, default=list)  # [[lat, lon], ...]
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())

class ElectricFenceStatus(Base):
    __tablename__ = "electric_fence_status"
    asset_id = Column(UUID(as_uuid=True), ForeignKey("assets.id", ondelete="CASCADE"), primary_key=True)
    vret = Column(Integer)
    vout = Column(Integer)
    sv = Column(Integer)
    btv = Column(Integer)
    mains = Column(Integer)
    enc = Column(Integer)
    lid = Column(Integer)
    sync = Column(Integer)
    temp = Column(Float)
    intr = Column(Integer)
    fence = Column(Integer)
    gd1 = Column(Integer)
    gd2 = Column(Integer)
    sen1 = Column(Integer)
    sen2 = Column(Integer)
    sen3 = Column(Integer)
    sen4 = Column(Integer)
    raw_payload = Column(JSONB, default=dict)
    status_source = Column(String(20), default="ftstatus.xml")
    last_polled_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

class SmsDetection(Base):
    __tablename__ = "sms_detections"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    source_node = Column(String, nullable=False, index=True)
    timestamp_utc = Column(TIMESTAMP(timezone=True), nullable=False, index=True)
    frequency_hz = Column(BigInteger, nullable=False, index=True)
    bandwidth_hz = Column(Integer)
    power_dbm = Column(Float)
    snr_db = Column(Float)
    modulation = Column(String)
    confidence = Column(Float)

    latitude = Column(Float)
    longitude = Column(Float)
    altitude_m = Column(Float)

    doa_azimuth_deg = Column(Float)
    doa_elevation_deg = Column(Float)
    doa_rmse_deg = Column(Float)

    raw_payload = Column(JSONB, default=dict)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())


class SignalAnalyzer(Base):
    __tablename__ = "signal_analyzer"

    id = Column(BigInteger, primary_key=True, autoincrement=True)

    # 🔵 Core Signal Info
    source_id = Column(String, nullable=False, index=True)
    timestamp = Column(TIMESTAMP(timezone=True), nullable=False, index=True)
    signal_uuid = Column(UUID(as_uuid=True), default=uuid.uuid4, index=True, nullable=True)
    receiver_id = Column(UUID(as_uuid=True), ForeignKey("receivers.id", ondelete="SET NULL"), index=True, nullable=True)
    receiver_name_snapshot = Column(String, nullable=True)

    # 📡 Frequency Info
    frequency_hz = Column(BigInteger, nullable=False, index=True)
    center_frequency_hz = Column(BigInteger)
    bandwidth_hz = Column(Float)

    # 📶 Signal Strength
    power_dbm = Column(Float)
    snr_db = Column(Float)

    # 🧠 Signal Intelligence
    modulation = Column(String, default="UNKNOWN")
    classification = Column(String, index=True)
    confidence = Column(Float, default=0.5)
    identification = Column(String, nullable=True)
    signal_type = Column(String, index=True, nullable=True)
    band = Column(String, index=True, nullable=True)

    # 📍 Location
    latitude = Column(Float)
    longitude = Column(Float)

    # 📡 Direction of Arrival
    doa_deg = Column(Float)
    doa_confidence = Column(Float, nullable=True)
    bearing_source = Column(String, nullable=True)

    # 📊 Extra useful fields
    sample_count = Column(BigInteger)

    # 🛰️ Optional metadata
    device_type = Column(String)
    data_source = Column(String, nullable=True) # SIMULATOR, WAV_UPLOAD, GNU_RADIO, USRP, DECODIO, TCP_STREAM
    waveform_path = Column(String, nullable=True)
    waveform_duration_ms = Column(Float, nullable=True)
    audio_path = Column(String, nullable=True)
    audio_duration_ms = Column(Float, nullable=True)
    sample_rate = Column(Float, nullable=True)
    raw_iq_path = Column(String, nullable=True)
    is_known = Column(Boolean, default=False, nullable=True)
    status = Column(String, nullable=True)
    signal_status = Column(String, default="ACTIVE", nullable=True) # ACTIVE, LOST, TRACKING, ARCHIVED
    first_seen = Column(TIMESTAMP(timezone=True), nullable=True)
    last_seen = Column(TIMESTAMP(timezone=True), nullable=True)

    # ⏱️ System fields
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

    # Relationships
    receiver = relationship("Receiver", back_populates="signals")
    incidents = relationship("SignalIncident", back_populates="signal", cascade="all, delete-orphan")

    @property
    def receiver_name(self) -> str | None:
        try:
            if "receiver" in self.__dict__ and self.receiver is not None:
                return self.receiver.name
        except Exception:
            pass
        return self.receiver_name_snapshot


class SignalAudioRecording(Base):
    __tablename__ = "signal_audio_recordings"
    __table_args__ = (Index("uq_signal_audio_active_carrier", "source_host", "source_port", "device_id", "stream_id", unique=True, postgresql_where=text("status = 'recording'")),)

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    signal_id = Column(BigInteger, ForeignKey("signal_analyzer.id", ondelete="SET NULL"), nullable=True, index=True)
    stream_id = Column(String, nullable=False, index=True)
    device_id = Column(String, nullable=False)
    source_host = Column(String, nullable=False)
    source_port = Column(Integer, nullable=False)
    frequency_hz = Column(BigInteger, nullable=False)
    mode = Column(String, nullable=False)
    label = Column(String, nullable=True)
    created_by = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    started_at = Column(TIMESTAMP(timezone=True), nullable=False)
    ended_at = Column(TIMESTAMP(timezone=True), nullable=True)
    status = Column(String, nullable=False, default="recording")
    duration_ms = Column(Float, nullable=False, default=0)
    sample_rate = Column(Integer, nullable=False, default=24000)
    file_size = Column(BigInteger, nullable=False, default=0)
    file_path = Column(String, nullable=False)
    error = Column(Text, nullable=True)


class Receiver(Base):
    __tablename__ = "receivers"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String, nullable=False)
    device_id = Column(Integer, nullable=True, index=True)
    receiver_type = Column(String, nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    altitude = Column(Float, nullable=True)
    status = Column(String, nullable=True)
    connection_status = Column(String, nullable=True) # ONLINE, OFFLINE, WARNING
    heartbeat_timestamp = Column(TIMESTAMP(timezone=True), nullable=True)
    ip_address = Column(String, nullable=True)
    description = Column(String, nullable=True)
    last_seen = Column(TIMESTAMP(timezone=True), nullable=True)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

    signals = relationship("SignalAnalyzer", back_populates="receiver")
    incidents = relationship("SignalIncident", back_populates="receiver", cascade="all, delete-orphan")


class SignalIncident(Base):
    __tablename__ = "signal_incidents"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    signal_id = Column(BigInteger, ForeignKey("signal_analyzer.id", ondelete="CASCADE"), nullable=True)
    receiver_id = Column(UUID(as_uuid=True), ForeignKey("receivers.id", ondelete="SET NULL"), nullable=True, index=True)
    incident_type = Column(String, index=True, nullable=False) # e.g. Drone Intrusion, PMR Activity, HF Activity, TETRA Activity, Security Events
    severity = Column(String, nullable=False)
    description = Column(String, nullable=True)
    frequency_hz = Column(BigInteger, index=True, nullable=True)
    detected_at = Column(TIMESTAMP(timezone=True), index=True, default=func.now())
    status = Column(String, nullable=True)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

    signal = relationship("SignalAnalyzer", back_populates="incidents")
    receiver = relationship("Receiver", back_populates="incidents")


class SignalStatistics(Base):
    __tablename__ = "signal_statistics"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    timestamp = Column(TIMESTAMP(timezone=True), index=True, nullable=False)
    interval_minutes = Column(Integer, default=60)
    total_detections = Column(Integer, default=0)
    unique_signals = Column(Integer, default=0)
    active_signals = Column(Integer, default=0)
    known_signals = Column(Integer, default=0)
    unknown_signals = Column(Integer, default=0)
    drone_signals = Column(Integer, default=0)
    tetra_signals = Column(Integer, default=0)
    pmr_signals = Column(Integer, default=0)
    lora_signals = Column(Integer, default=0)
    hf_signals = Column(Integer, default=0)
    average_signal_strength_dbm = Column(Float, nullable=True)
    strongest_signal_dbm = Column(Float, nullable=True)
    weakest_signal_dbm = Column(Float, nullable=True)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())


class SmsTrack(Base):
    __tablename__ = "sms_tracks"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    track_code = Column(String, nullable=False, unique=True, index=True)
    first_seen = Column(TIMESTAMP(timezone=True), nullable=False)
    last_seen = Column(TIMESTAMP(timezone=True), nullable=False, index=True)
    frequency_min_hz = Column(BigInteger, nullable=False)
    frequency_max_hz = Column(BigInteger, nullable=False)
    avg_power_dbm = Column(Float)
    mobility = Column(String)
    classification = Column(String)
    threat_level = Column(Integer, nullable=False, default=0)
    centroid_latitude = Column(Float)
    centroid_longitude = Column(Float)
    metadata_json = Column("metadata", JSONB, default=dict)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

    threats = relationship("SmsThreat", back_populates="track")


class SmsThreat(Base):
    __tablename__ = "sms_threats"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    track_id = Column(UUID(as_uuid=True), ForeignKey("sms_tracks.id"), nullable=False, index=True)
    threat_type = Column(String, nullable=False)
    risk_score = Column(Float, nullable=False, default=0.0)
    priority = Column(String, nullable=False, default="LOW")
    recommended_action = Column(Text)
    status = Column(String, nullable=False, default="OPEN")
    details = Column(JSONB, default=dict)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

    track = relationship("SmsTrack", back_populates="threats")


class SmsNodeHealth(Base):
    __tablename__ = "sms_node_health"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    source_node = Column(String, nullable=False, unique=True, index=True)
    last_heartbeat = Column(TIMESTAMP(timezone=True), nullable=False, server_default=func.now())
    online = Column(Boolean, nullable=False, default=False)
    metrics = Column(JSONB, default=dict)
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())


class GeospatialIngestionSource(Base):
    __tablename__ = "geospatial_ingestion_sources"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    source_name = Column(String, nullable=False, unique=True, index=True)
    source_type = Column(String, nullable=False)
    transport = Column(String, nullable=False, default="API")
    classification = Column(String, nullable=False, default="UNCLASSIFIED")
    is_active = Column(Boolean, nullable=False, default=True)
    metadata_json = Column("metadata", JSONB, default=dict)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())


class RFSignal(Base):
    __tablename__ = "rf_signals"
    id = Column(BigInteger, primary_key=True, autoincrement=True)
    frequency = Column(Float, nullable=False)
    modulation = Column(String, default="UNKNOWN")
    power_level = Column(Float, nullable=False)
    bandwidth_hz = Column(Float)
    confidence = Column(Float, default=0.5)
    doa_deg = Column(Float)
    location = Column(Geography("POINT", srid=4326))
    detected_at = Column(TIMESTAMP(timezone=True), primary_key=True, nullable=False)


class CrfsStream(Base):
    __tablename__ = "crfs_streams"

    stream_guid = Column(String, primary_key=True)
    stream_name = Column(String, nullable=True)
    color = Column(Integer, nullable=True)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())


class CrfsSignal(Base):
    __tablename__ = "crfs_signals"
    __table_args__ = (
        Index("ix_crfs_signals_timestamp", "timestamp"),
        Index("ix_crfs_signals_stream_guid", "stream_guid"),
        Index("ix_crfs_signals_origin_guid", "origin_guid"),
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    timestamp = Column(TIMESTAMP(timezone=True), nullable=False)
    center_frequency = Column(Float)
    bandwidth = Column(Float)
    power = Column(Float)
    snr = Column(Float)
    modulation = Column(String, default="UNKNOWN")
    classification = Column(String)
    aoa_bearing = Column(Float)
    aoa_elevation = Column(Float)
    origin_guid = Column(String, nullable=False)
    stream_guid = Column(String, ForeignKey("crfs_streams.stream_guid"), nullable=False)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())


class CrfsLocation(Base):
    __tablename__ = "crfs_locations"
    __table_args__ = (
        Index("ix_crfs_locations_timestamp", "timestamp"),
        Index("ix_crfs_locations_stream_guid", "stream_guid"),
        Index("ix_crfs_locations_origin_guid", "origin_guid"),
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    altitude = Column(Float)
    speed = Column(Float)
    timestamp = Column(TIMESTAMP(timezone=True), nullable=False)
    origin_guid = Column(String, nullable=False)
    stream_guid = Column(String, ForeignKey("crfs_streams.stream_guid"), nullable=False)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())


class CrfsEvent(Base):
    __tablename__ = "crfs_events"
    __table_args__ = (
        Index("ix_crfs_events_timestamp", "timestamp"),
        Index("ix_crfs_events_event_type", "event_type"),
        Index("ix_crfs_events_stream_guid", "stream_guid"),
        Index("ix_crfs_events_origin_guid", "origin_guid"),
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    event_type = Column(String, nullable=False)
    frequency_center = Column(Float)
    frequency_span = Column(Float)
    power = Column(Float)
    timestamp = Column(TIMESTAMP(timezone=True), nullable=False)
    origin_guid = Column(String, nullable=False)
    stream_guid = Column(String, ForeignKey("crfs_streams.stream_guid"), nullable=False)
    payload_json = Column("payload", JSONB, default=dict)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())


class CrfsIngestNode(Base):
    __tablename__ = "crfs_ingest_nodes"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    node_name = Column(String, nullable=False, unique=True, index=True)
    host = Column(String, nullable=False)
    port = Column(Integer, nullable=False)
    enabled = Column(Boolean, nullable=False, default=True)
    description = Column(String)
    last_seen = Column(TIMESTAMP(timezone=True))
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())


class CoverageRun(Base):
    __tablename__ = "coverage_runs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    scenario_name = Column(String, nullable=False)
    model_name = Column(String, nullable=False)
    parameters = Column(JSONB, default=dict)
    status = Column(String, default="PENDING")
    initiated_by = Column(UUID(as_uuid=True), ForeignKey("users.id"))
    started_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    completed_at = Column(TIMESTAMP(timezone=True))


class Report(Base):
    __tablename__ = "reports"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    report_type = Column(String, nullable=False)
    period_start = Column(TIMESTAMP(timezone=True))
    period_end = Column(TIMESTAMP(timezone=True))
    parameters = Column(JSONB, default=dict)
    generated_by = Column(UUID(as_uuid=True), ForeignKey("users.id"))
    generated_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    artifact_uri = Column(String)


class EOBEntry(Base):
    __tablename__ = "eob_entries"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    eob_type = Column(String, nullable=False)
    emitter_designation = Column(String, nullable=False)
    assessed_capability = Column(String, nullable=False)
    threat_level = Column(String, nullable=False)
    confidence = Column(Float, default=0.5)
    generated_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    generated_by = Column(UUID(as_uuid=True), ForeignKey("users.id"))


class AuditLog(Base):
    """Append-only audit trail ("who did what, when, from where").

    The first six columns are the original table (legacy writers in
    sms_router / geospatial_service / role_service still use them via
    ``entity`` / ``entity_id``). The rest were added by the
    ``audit_logs_extend`` migration. ``user_id`` deliberately has no foreign
    key: audit rows must outlive a deleted user.

    Nothing in the app updates or deletes rows (see ``app.audit.models_guard``);
    the retention prune in ``app.audit.writer`` is the single exception.
    """

    __tablename__ = "audit_logs"
    id = Column(BigInteger, primary_key=True, autoincrement=True)
    user_id = Column(UUID(as_uuid=True))
    action = Column(String)
    entity = Column(String)
    entity_id = Column(UUID(as_uuid=True))
    details = Column(JSONB, default=dict)
    timestamp = Column(TIMESTAMP(timezone=True), server_default=func.now())

    username = Column(String(255), nullable=True)
    role = Column(String(64), nullable=True)
    actor_type = Column(String(16), nullable=False, server_default="user")
    resource_type = Column(String(64), nullable=True)
    resource_id = Column(String(128), nullable=True)
    http_method = Column(String(10), nullable=True)
    path = Column(String(512), nullable=True)
    status_code = Column(Integer, nullable=True)
    success = Column(Boolean, nullable=False, server_default="true")
    ip_address = Column(String(64), nullable=True)
    user_agent = Column(String(512), nullable=True)
    request_id = Column(String(64), nullable=True)

    user = relationship(
        "User",
        primaryjoin="User.id == foreign(AuditLog.user_id)",
        back_populates="audit_logs",
        viewonly=True,
    )

    __table_args__ = (
        Index("ix_audit_logs_timestamp", "timestamp"),
        Index("ix_audit_logs_user_id_timestamp", "user_id", "timestamp"),
        Index("ix_audit_logs_action_timestamp", "action", "timestamp"),
    )


class RFDataModel(Base):
    __tablename__ = "rf_data"

    id = Column(Integer, primary_key=True, index=True)
    freq = Column(Float)
    power = Column(Float)
    snr = Column(Float)
    lat = Column(Float)
    lon = Column(Float)


class CdrRecord(Base):
    """Call Detail Record — one row per call/SMS/data session."""
    __tablename__ = "cdr_records"
    __table_args__ = (
        Index("ix_cdr_records_msisdn", "msisdn"),
        Index("ix_cdr_records_start_time", "start_time"),
        Index("ix_cdr_records_network", "network"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    msisdn = Column(String, nullable=False)
    imsi = Column(String)
    imei = Column(String)
    target = Column(String)
    call_type = Column(String, nullable=False)   # Voice / SMS / Data
    operator = Column(String)
    network = Column(String)                     # 5G / 4G / LTE / 3G
    band = Column(String)
    ran = Column(String)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    start_time = Column(TIMESTAMP(timezone=True), nullable=False)
    end_time = Column(TIMESTAMP(timezone=True))
    duration_sec = Column(Integer, default=0)
    is_fake = Column(Boolean, default=False)
    silent_call_type = Column(String, default="None")
    place = Column(String)
    country = Column(String)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())


class SignalLog(Base):
    """Signal capture log — one row per detected device scan event."""
    __tablename__ = "signal_logs"
    __table_args__ = (
        Index("ix_signal_logs_imsi", "imsi"),
        Index("ix_signal_logs_detected_at", "detected_at"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    imsi = Column(String, nullable=False)
    imei = Column(String)
    msisdn = Column(String)
    operator = Column(String)
    network = Column(String)
    band = Column(String)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    signal_dbm = Column(Float)                   # e.g. -85.0
    signal_strength = Column(String)             # Strong / Medium / Weak
    status = Column(String, default="Active")    # Active / Idle
    is_intercepted = Column(Boolean, default=False)
    is_fake = Column(Boolean, default=False)
    detected_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

class DeviceHistory(Base):
    """Movement history of Assets. ST_DWithin for proximity queries."""
    __tablename__ = "device_history"
    __table_args__ = (
        Index("idx_device_history_asset_time", "asset_id", "recorded_at"),
    )
 
    id          = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    asset_id    = Column(UUID(as_uuid=True), ForeignKey("assets.id", ondelete="CASCADE"), nullable=False)
    location    = Column(Geography("POINT", srid=4326), nullable=False)
    altitude_m  = Column(Float, nullable=True)
    speed_mps   = Column(Float, nullable=True)
    heading_deg = Column(Float, nullable=True)
    status      = Column(String(50), nullable=True)
    recorded_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), nullable=False)
 
    asset = relationship("Asset", back_populates="device_history")
 
 
class Geofence(Base):
    """Polygon zones. For ST_Within entry/exit detection."""
    __tablename__ = "geofences"
 
    id             = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name           = Column(String(255), nullable=False)
    description    = Column(Text, nullable=True)
    zone_type      = Column(String(50), nullable=False, default="EXCLUSION")
    boundary       = Column(Geography("POLYGON", srid=4326), nullable=False)
    alert_on_entry = Column(Boolean, nullable=False, default=True)
    alert_on_exit  = Column(Boolean, nullable=False, default=False)
    severity       = Column(String(20), nullable=False, default="HIGH")
    is_active      = Column(Boolean, nullable=False, default=True)
    created_by     = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    created_at     = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at     = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())
 
    violations = relationship("GeofenceViolation", back_populates="geofence", cascade="all, delete-orphan")
 
 
class GeofenceViolation(Base):
    """When what asset is entering/leaving from which zone."""
    __tablename__ = "geofence_violations"
 
    id             = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    geofence_id    = Column(UUID(as_uuid=True), ForeignKey("geofences.id", ondelete="CASCADE"), nullable=False)
    asset_id       = Column(UUID(as_uuid=True), ForeignKey("assets.id", ondelete="CASCADE"), nullable=False)
    violation_type = Column(String(10), nullable=False, default="ENTRY")
    location       = Column(Geography("POINT", srid=4326), nullable=True)
    detected_at    = Column(TIMESTAMP(timezone=True), server_default=func.now(), nullable=False)
 
    geofence = relationship("Geofence", back_populates="violations")
    asset    = relationship("Asset")
 

class DFTarget(Base):
    __tablename__ = "df_targets"

    target_id =  Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    estimated_lat = Column(Float)
    estimated_lon = Column(Float)
    confidence = Column(Float)
    ellipse = Column(JSONB)
    frequency = Column(Float)
    last_seen = Column(TIMESTAMP)

    # PostGIS column
    #geom = Column(Geography(geometry_type="POINT", srid=4326),nullable= True)

class DfReadings(Base):
    __tablename__ = "df_readings"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    df_profile_id = Column(
        UUID(as_uuid=True),
        ForeignKey("direction_finder_profiles.id", ondelete="CASCADE"),
        nullable=False
    )

    system_id = Column(String, index= True)
    external_id = Column(Integer)
    status = Column(String)

    timestamp = Column(DateTime, nullable=False, index = True)

    frequency_mhz = Column(Float)
    bandwidth_khz = Column(Float)
    power_dbm = Column(Float)
    snr_db = Column(Float)
    doa_deg = Column(Float)

    latitude = Column(Float)
    longitude = Column(Float)

    # raw_payload = Column(DateTime(timezone = True), server_default=func.now())
    raw_payload = Column(JSONB, default=dict)

    profile = relationship("DirectionFinderProfile", back_populates = "detections")

# Index("idx_df_detection_time", DFReadings.timestamp)
Index("idx_df_detection_profile", DfReadings.df_profile_id)

#manish changes 
class AssetPosition(Base):
    __tablename__ = "asset_positions"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    asset_id = Column(UUID(as_uuid=True), ForeignKey("assets.id"), nullable=False, index=True)
    location = Column(Geography("POINT", srid=4326), nullable=False)
    speed_kmh = Column(Float)
    heading_deg = Column(Float)
    battery_pct = Column(Integer)
    ignition = Column(Boolean)
    device_health = Column(String)
    detected_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), index=True)


class AssetLiveStatus(Base):
    __tablename__ = "asset_live_status"

    asset_id = Column(UUID(as_uuid=True), ForeignKey("assets.id"), primary_key=True)
    location = Column(Geography("POINT", srid=4326))
    speed_kmh = Column(Float)
    heading_deg = Column(Float)
    battery_pct = Column(Integer)
    ignition = Column(Boolean)
    online = Column(Boolean, default=True)
    last_seen = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())


class AssetEvent(Base):
    __tablename__ = "asset_events"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    asset_id = Column(UUID(as_uuid=True), ForeignKey("assets.id"), index=True)
    event_type = Column(String, nullable=False)
    severity = Column(String, nullable=False)
    details = Column(JSONB, default=dict)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())


class VehicleProfile(Base):
    """Extended metadata for VEHICLE_* assets."""
    __tablename__ = "vehicle_profiles"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    asset_id = Column(UUID(as_uuid=True), ForeignKey("assets.id"), nullable=False, unique=True)

    vehicle_number = Column(String(50), nullable=False, unique=True)
    vehicle_type   = Column(String(50))          # ARMORED / PATROL / TRUCK / MEDICAL / CONVOY
    manufacturer   = Column(String(100))
    model          = Column(String(100))
    fuel_type      = Column(String(50))
    crew_capacity  = Column(Integer)
    max_speed      = Column(Float)
    imei_number    = Column(String(30))
    sim_number     = Column(String(30))
    status         = Column(String(20), default="ACTIVE")

    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

    asset = relationship("Asset", backref="vehicle_profile")


class RadarTrack(Base):
    __tablename__ = "radar_tracks"

    track_id = Column(String(64), primary_key=True)

    radar_id = Column(String(16), nullable=True)

    lat = Column(Float, nullable=False)
    lon = Column(Float, nullable=False)

    altitude = Column(Float, default=0)
    speed_kmh = Column(Float, default=0)
    heading = Column(Float, default=0)

    signal_dbm = Column(Float, nullable=True)

    drone_type = Column(String(64), nullable=False, default="UNKNOWN")

    status = Column(String(32), nullable=False, default="TRACKED")

    confidence = Column(Float, nullable=True)

    threat_level = Column(String(16), nullable=True)
    threat_score = Column(Float, nullable=True)

    sources = Column(
        JSONB,
        nullable=False,
        server_default=text("'[]'::jsonb"),
    )

    distance_m = Column(Float, nullable=True)

    source_port = Column(Integer, nullable=True)

    is_approaching = Column(Boolean, default=False)

    in_restricted_zone = Column(Boolean, default=False)

    anomalies = Column(
        JSONB,
        nullable=False,
        server_default=text("'[]'::jsonb"),
    )

    first_seen = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    last_updated = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    update_count = Column(Integer, default=1)

    source = Column(String(32), nullable=False, default="simulator")

Index("idx_radar_tracks_radar_id", RadarTrack.radar_id)
Index("idx_radar_tracks_last_updated", RadarTrack.last_updated)
Index("idx_radar_tracks_status", RadarTrack.status)
Index("idx_radar_tracks_drone_type", RadarTrack.drone_type)





class VMSCameraGroup(Base):
    """
    Camera groups/sectors for organizational hierarchy.
    Supports nested groups via parent_group_id.
    """
    __tablename__ = "vms_camera_groups"
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    location = Column(String(255), nullable=True)
    parent_group_id = Column(
        UUID(as_uuid=True), 
        ForeignKey("vms_camera_groups.id", ondelete="SET NULL"),
        nullable=True
    )
    
    # Metadata
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())
    
    # Relationships
    cameras = relationship("VMSCamera", back_populates="group", lazy="selectin")
    parent_group = relationship(
        "VMSCameraGroup", 
        remote_side=[id],
        backref="child_groups"
    )


class VMSCamera(Base):
    """
    Provider-agnostic camera entity.
    
    Stores cameras from any VMS provider (i2V, Milestone, Mock, ONVIF).
    The provider_camera_id links to the external VMS system.
    """
    __tablename__ = "vms_cameras"
    __table_args__ = (
        UniqueConstraint("vms_config_id", "provider_camera_id", name="uq_vms_camera_config_provider_id"),
        Index("ix_vms_cameras_vms_config_id", "vms_config_id"),
        Index("ix_vms_cameras_provider", "provider"),
        Index("ix_vms_cameras_status", "status"),
        Index("ix_vms_cameras_is_selected", "is_selected"),
        Index("ix_vms_cameras_group_id", "group_id"),
        # Native cameras have no vms_config_id, so the constraint above cannot
        # enforce a unique Camera ID for them (NULLs are distinct in PostgreSQL).
        Index(
            "uq_vms_cameras_native_camera_id",
            "provider_camera_id",
            unique=True,
            postgresql_where=text("provider IN ('native_onvif', 'native_rtsp')"),
        ),
    )
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    vms_config_id = Column(
        UUID(as_uuid=True),
        ForeignKey("vms_configurations.id", ondelete="SET NULL"),
        nullable=True,
    )

    asset_id = Column(UUID(as_uuid=True), ForeignKey("assets.id",ondelete="CASCADE"), nullable=False, unique=True)

    asset = relationship(
        "Asset",
        back_populates="vms_camera"
    )

    # Provider identification
    provider = Column(String(50), nullable=False)  # 'mock', 'i2v', 'milestone', 'onvif'
    provider_camera_id = Column(String(255), nullable=False)  # ID in external VMS
    
    # Camera info
    name = Column(String(255), nullable=False)
    group_id = Column(
        UUID(as_uuid=True), 
        ForeignKey("vms_camera_groups.id", ondelete="SET NULL"),
        nullable=True
    )
    location = Column(String(255), nullable=True)
    
    # Capabilities
    is_ptz = Column(Boolean, default=False)
    is_recording = Column(Boolean, default=False)
    has_audio = Column(Boolean, default=False)
    
    # Status
    status = Column(String(20), default="unknown")  # online, offline, error, unknown
    is_selected = Column(Boolean, nullable=False, default=False)
    
    # Stream configuration
    stream_url = Column(Text, nullable=True)  # Primary RTSP/stream URL
    stream_url_secondary = Column(Text, nullable=True)  # Secondary/low-res stream
    resolution = Column(String(20), nullable=True)  # e.g., "1920x1080", "4K"
    codec = Column(String(20), nullable=True)  # H.264, H.265
    fps = Column(Integer, nullable=True)
    
    # Geolocation
    lat = Column(Float, nullable=True)
    lon = Column(Float, nullable=True)
    
    # Extended metadata (provider-specific data)
    extra_data = Column(JSONB, default=dict)
    
    # Timestamps
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())
    last_seen = Column(TIMESTAMP(timezone=True), nullable=True)

    is_connected = Column(Boolean, default=False)
    
    # Native (C2-managed ONVIF/RTSP) camera source credentials. These are table
    # columns (create_all and Alembic autogenerate see them) but NOT ORM
    # attributes (see __mapper_args__): ORM SELECT/INSERT/UPDATE never name them,
    # so i2V/Milestone keep working on databases that have not applied the
    # native-camera migration, and they can never be serialized by accident.
    # Native camera code reads/writes them with explicit Core statements only.
    source_username = Column(String(255), nullable=True)
    source_password_encrypted = Column(Text, nullable=True)

    __mapper_args__ = {
        "exclude_properties": ["source_username", "source_password_encrypted"],
    }

    # Relationships
    vms_config = relationship("VMSConfiguration", back_populates="cameras")
    group = relationship("VMSCameraGroup", back_populates="cameras")
    events = relationship("VMSCameraEvent", back_populates="camera", cascade="all, delete-orphan", passive_deletes=True)
    snapshots = relationship("VMSSnapshot", back_populates="camera", cascade="all, delete-orphan", passive_deletes=True)
    exports = relationship("VMSRecordingExport", back_populates="camera", cascade="all, delete-orphan", passive_deletes=True)
    permissions = relationship("VMSUserCameraPermission", back_populates="camera", cascade="all, delete-orphan", passive_deletes=True)
    
    def __repr__(self):
        return f"<VMSCamera(id={self.id}, name={self.name}, provider={self.provider}, status={self.status})>"





class RadarTrackHistory(Base):
    __tablename__ = "radar_track_history"

    id = Column(BigInteger, primary_key=True)

    track_id = Column(String(128))

    lat = Column(Float)

    lon = Column(Float)

    altitude = Column(Float)

    speed_kmh = Column(Float, default=10)

    heading = Column(Float)

    signal_dbm = Column(Float)

    drone_type = Column(String(64))

    status = Column(String(32))

    threat_level = Column(String(16))

    recorded_at = Column(
        DateTime(timezone=True),
        primary_key=True,          # <-- Required
        nullable=False,
        server_default=func.now()
    )



class VMSConfiguration(Base):
    """
    VMS provider configuration stored in database.
    
    Replaces environment-based configuration for flexibility.
    Supports multiple named configurations with one marked as default.
    """
    __tablename__ = "vms_configurations"
    __table_args__ = (
        Index("ix_vms_configurations_provider", "provider"),
        Index("ix_vms_configurations_is_default", "is_default"),
        Index("ix_vms_configurations_is_enabled", "is_enabled"),
    )
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    
    # General
    name = Column(String(255), nullable=False, unique=True)
    description = Column(Text, nullable=True)
    
    # Provider selection
    provider = Column(String(50), nullable=False)  # 'i2v', 'milestone', 'genetec', 'hikvision', 'custom'
    
    # Connection settings
    protocol = Column(String(10), nullable=False, default="https")  # 'http' or 'https'
    host = Column(String(255), nullable=False)
    api_port = Column(Integer, nullable=False)
    stream_port = Column(Integer, nullable=True)       # RTSP port
    streaming_port = Column(Integer, nullable=True)    # HTTP/HLS streaming port
    websocket_port = Column(Integer, nullable=True)    # WebSocket / event channel port
    onvif_port = Column(Integer, nullable=True)        # ONVIF discovery port
    base_path = Column(String(255), nullable=True, default="/")  # API base path
    api_version = Column(String(20), nullable=True)  # e.g., "v1", "v2"
    
    # Authentication
    username = Column(String(255), nullable=True)
    encrypted_password = Column(Text, nullable=True)  # Fernet-encrypted
    authentication_type = Column(String(50), nullable=False, default="basic")  # 'basic', 'token', 'oauth', 'custom'
    # OAuth2 / IDP client registration identifier.
    # For Milestone XProtect the standard value is "GrantValidatorClient".
    # Ignored by providers that do not use OAuth2.
    client_id = Column(String(255), nullable=True)
    
    # Timeouts and retries
    connection_timeout = Column(Integer, nullable=False, default=30)  # seconds
    read_timeout = Column(Integer, nullable=False, default=60)  # seconds
    retry_count = Column(Integer, nullable=False, default=3)
    retry_delay = Column(Integer, nullable=False, default=1)  # seconds
    
    # SSL
    ssl_verify = Column(Boolean, nullable=False, default=True)
    
    # Status flags
    is_enabled = Column(Boolean, nullable=False, default=True)
    is_default = Column(Boolean, nullable=False, default=False)
    
    # Timestamps
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())
    
    # Connection status (cached from last test / sync / health check)
    last_connected_at = Column(TIMESTAMP(timezone=True), nullable=True)
    last_successful_sync_at = Column(TIMESTAMP(timezone=True), nullable=True)
    last_health_check_at = Column(TIMESTAMP(timezone=True), nullable=True)
    last_connection_error = Column(Text, nullable=True)

    # Cached provider metadata
    camera_count = Column(Integer, nullable=True)
    server_version = Column(String(100), nullable=True)
    
    # Relationships
    cameras = relationship("VMSCamera", back_populates="vms_config")
    
    def __repr__(self):
        return f"<VMSConfiguration(id={self.id}, name={self.name}, provider={self.provider}, is_default={self.is_default})>"
    
    @property
    def base_url(self) -> str:
        """Build base URL from components."""
        return f"{self.protocol}://{self.host}:{self.api_port}{self.base_path or ''}"
    
    @property
    def rtsp_url(self) -> str:
        """Build RTSP base URL."""
        if self.stream_port:
            return f"rtsp://{self.host}:{self.stream_port}"
        return f"rtsp://{self.host}"


# Ensure VMS models are registered with SQLAlchemy mappers across all execution contexts
try:
    import app.modules.vms.models  # noqa: F401
except Exception:
    pass


class RadarDetectionEvent(Base):
    """
    Persistent Radar Detection Event Log.
    Records every individual valid target detection with source telemetry,
    radar association, timestamping, kinematics, and signal quality.
    """
    __tablename__ = "radar_detection_events"

    event_id = Column(String(64), primary_key=True, index=True)
    radar_id = Column(String(64), nullable=False, index=True)
    radar_name = Column(String(128), nullable=False, default="Unnamed Radar")
    target_id = Column(String(128), nullable=False, index=True)
    classification = Column(String(64), nullable=False, default="UNKNOWN", index=True)
    range_km = Column(Float, nullable=False, default=0.0)
    range_m = Column(Float, nullable=False, default=0.0)
    speed_kmh = Column(Float, nullable=False, default=0.0)
    speed_mps = Column(Float, nullable=False, default=0.0)
    bearing_deg = Column(Float, nullable=False, default=0.0)
    elevation_deg = Column(Float, nullable=True, default=0.0)
    heading_deg = Column(Float, nullable=True, default=0.0)
    lat = Column(Float, nullable=True)
    lon = Column(Float, nullable=True)
    altitude_m = Column(Float, nullable=True, default=0.0)
    confidence = Column(Float, nullable=True, default=0.85)
    signal_dbm = Column(Float, nullable=True)
    track_status = Column(String(32), nullable=False, default="ACTIVE", index=True)
    source_timestamp = Column(TIMESTAMP(timezone=True), nullable=False, index=True)
    ingested_at = Column(TIMESTAMP(timezone=True), nullable=False, server_default=func.now())
    last_seen = Column(TIMESTAMP(timezone=True), nullable=True)
    raw_payload = Column(JSONB, nullable=True, default=dict)

    __table_args__ = (
        Index("ix_radar_det_ev_radar_ts", "radar_id", "source_timestamp"),
        Index("ix_radar_det_ev_target_ts", "target_id", "source_timestamp"),
    )


class AlertAssignment(Base):
    __tablename__ = "alert_assignments"

    alert_id = Column(
        UUID(as_uuid=True),
        ForeignKey("alerts.id", ondelete="CASCADE"),
        primary_key=True,
    )

    user_id = Column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )

    acknowledged = Column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )

    user = relationship(
        "User",
        back_populates="alert_assignments"
    )

    alert = relationship(
        "Alert",
        back_populates="alert_assignments"
    )
