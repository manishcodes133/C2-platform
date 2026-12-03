import ipaddress
import uuid
from typing import Any, Literal, List
from datetime import datetime, timezone
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class LoginRequest(BaseModel):
    username: str
    password: str
    imei_number: str | None = None

    @field_validator("username")
    @classmethod
    def normalize_username(cls, v: str) -> str:
        return v.strip() if isinstance(v, str) else v


class LoginResponse(BaseModel):
    id: uuid.UUID
    username: str
    role: str
    token: str | None = None
    permissions: list[str] = []
    ip_address: str | None = None
    port_number: int | None = None


class RegisterRequest(BaseModel):
    username: str
    email: str
    password: str
    ip_address: str | None = None
    port_number: int | None = None
    imei_number: str | None = None

    @field_validator("username")
    @classmethod
    def normalize_username(cls, v: str) -> str:
        return v.strip() if isinstance(v, str) else v

class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


class PasswordResetRequestStart(BaseModel):
    identifier: str


class PasswordResetConfirmRequest(BaseModel):
    token: str
    new_password: str


class RoleRead(BaseModel):
    id: int
    name: str
    level: int

    model_config = ConfigDict(from_attributes=True)


class RoleCreate(BaseModel):
    name: str
    level: int = Field(default=1, ge=1)


class RoleUpdate(BaseModel):
    name: str
    level: int = Field(ge=1)


class UserCreate(BaseModel):
    username: str
    email: str
    password: str | None = None
    auth_provider: Literal["local", "ldap"] = "local"
    directory_dn: str | None = Field(default=None, max_length=2048)
    role_id: int | None = None
    is_mobile_user: bool = False
    imei_number: str | None = None

    @field_validator("username")
    @classmethod
    def normalize_username(cls, v: str) -> str:
        return v.strip() if isinstance(v, str) else v


class UserUpdate(BaseModel):
    auth_provider: Literal["local", "ldap"] | None = None
    directory_dn: str | None = Field(default=None, max_length=2048)
    new_local_password: str | None = None
    username: str
    email: str
    role_id: int | None = None
    is_active: bool = True
    is_mobile_user: bool = False
    imei_number: str | None = None

    @field_validator("username")
    @classmethod
    def normalize_username(cls, v: str) -> str:
        return v.strip() if isinstance(v, str) else v


class UserRead(BaseModel):
    sso_methods: list[Literal["entra", "windows"]] = Field(default_factory=list)
    auth_provider: Literal["local", "ldap"] = "local"
    directory_dn: str | None = None
    auth_managed_by: Literal["users", "deployment"] = "users"
    id: uuid.UUID
    username: str
    email: str | None = None
    is_active: bool
    role_id: int | None = None
    created_at: datetime | None = None
    imei_number : str | None = None
    is_mobile_user : bool | None = None

    model_config = ConfigDict(from_attributes=True)


class PermissionCreate(BaseModel):
    resource: str
    action: str
    scope: str = "GLOBAL"


class PermissionRead(BaseModel):
    id: int
    resource: str
    action: str
    scope: str

    model_config = ConfigDict(from_attributes=True)


class RolePermissionAssign(BaseModel):
    permission_id: int


class RoleInheritanceCreate(BaseModel):
    parent_role_id: int
    child_role_id: int

class AlertAcknowledgeResponse(BaseModel):
    alert_id: uuid.UUID
    acknowledged: bool
    message: str | None = None

class AlertRead(BaseModel):
    id: uuid.UUID
    asset_id: uuid.UUID | None = None
    alert_name: str | None = None
    alert_type: str | None = None
    severity: str
    status: str
    description: str | None = None
    acknowledged_by: uuid.UUID | None = None
    acknowledged_by_name: str | None = None
    acknowledged_at: datetime | None = None
    latitude: float | None = None
    longitude: float | None = None

    created_at: datetime | None = None
    updated_at: datetime | None = None
    last_seen: datetime | None = None
    confidence: float | None = None
    occurrence_count: int | None = None
    other: dict | None = None

    model_config = ConfigDict(from_attributes=True)


class PaginatedAlertResponse(BaseModel):
    items: list[AlertRead]
    total: int
    limit: int
    offset: int
    has_more: bool
    page: int | None = None
    page_size: int | None = None
    tab_counts: dict[str, int] | None = None
    severity_counts: dict[str, int] | None = None

    model_config = ConfigDict(from_attributes=True)


class AssignAlertRequest(BaseModel):
    user_ids: List[uuid.UUID]


class DfIntersectionCreateRequest(BaseModel):
    lat: float
    lon: float
    df1: str | None = None
    df2: str | None = None
    confidence: float | None = 1.0
    description: str | None = None
    dfDistances: list[dict] | None = None
    other: dict | None = None


class DecodioConfigUpdate(BaseModel):
    enabled: bool
    host: str | None = ""
    port: int | None = Field(default=0, ge=0, le=65535)
    connect_timeout_seconds: float = Field(gt=0)
    read_timeout_seconds: float = Field(gt=0)
    heartbeat_interval_seconds: int = Field(gt=0)
    ack_timeout_seconds: float = Field(gt=0)
    reconnect_max_seconds: int = Field(gt=0)
    json_format: str = Field(default="auto")
    event_aliases: dict[str, list[str]] = Field(default_factory=dict)


class DecodioConfigRead(DecodioConfigUpdate):
    updated_at: datetime | None = None


class AlertAcknowledgeRequest(BaseModel):
    # Deprecated and ignored: the acknowledging user comes from the
    # authenticated session. Kept optional so older clients don't break.
    user_id: uuid.UUID | None = None

class SopLaunchRequest(BaseModel):
    # Accepted for backward compatibility but ignored: the launching user is
    # always the authenticated session's user.
    user_id: uuid.UUID | None = None


class SopStepCompleteRequest(BaseModel):
    user_id: uuid.UUID | None = None
    note: str | None = None


class SopStepNoteRequest(BaseModel):
    note: str



class SopAttachmentRead(BaseModel):
    id: uuid.UUID
    step_id: uuid.UUID
    uploaded_by: uuid.UUID
    original_filename: str
    media_type: str
    content_type: str
    size_bytes: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
    
class GeospatialSourceRegisterRequest(BaseModel):
    source_name: str
    source_type: str
    transport: str = "API"
    classification: str = "UNCLASSIFIED"
    metadata: dict[str, Any] = Field(default_factory=dict)


class GeospatialSourceRead(BaseModel):
    source_id: str
    source_name: str
    source_type: str
    transport: str
    classification: str
    is_active: bool
    metadata: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime
    updated_at: datetime


class GeospatialSourceUpdateRequest(BaseModel):
    source_name: str | None = None
    source_type: str | None = None
    transport: str | None = None
    classification: str | None = None
    metadata: dict[str, Any] | None = None


class CoordinateConvertRequest(BaseModel):
    source_system: str
    target_system: str
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    easting: float | None = None
    northing: float | None = None
    utm_zone: int | None = Field(default=None, ge=1, le=60)
    hemisphere: str | None = None
    mgrs: str | None = None


class CoordinateConvertResponse(BaseModel):
    source_system: str
    target_system: str
    result: dict[str, Any]


class AssetCreate(BaseModel):
    name: str
    type: str | None = None
    status: str = Field(default='INACTIVE', pattern=r"^[A-Za-z][A-Za-z0-9_-]{0,31}$")
    icon: str | None = None
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")

    # SIGNAL_ANALYZER / APU specific fields
    signal_source: str | None = None
    frequency: float | None = Field(default=None, gt=0)
    ip_address: str | None = None
    port: int | None = Field(default=None, ge=1, le=65535)
    operator_id: int | None = None
    device_code: str | None = None
    apu_connection_type: str | None = Field(default=None, pattern=r"^(SINGLE|DUAL)$")
    apu_el_port: str | None = None
    apu_range_factor: float | None = Field(default=None, gt=0, le=100)

    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    height_m: float | None = Field(default=None, ge=0)
    range_m: float | None = Field(default=None, gt=0)
    bearing_deg: float | None = Field(default=None, ge=0, lt=360)
    fov_deg: float | None = Field(default=None, gt=0, le=360)

    # RADAR specific fields
    tcp_port: int | None = Field(default=None, ge=1, le=65535)
    circle_range_km: float | None = Field(default=None, gt=0)

    @model_validator(mode="after")
    def validate_asset_requirements(self):
        # ============================================================
        # SIGNAL ANALYZER — Asset Validation
        # ============================================================
        if (self.type or "").upper().replace("-", "_") == "SIGNAL_ANALYZER":
            required = {
                "ip_address": self.ip_address,
                "port": self.port,
            }
            missing = [k for k, v in required.items() if v is None or (isinstance(v, str) and not v.strip())]
            if missing:
                raise ValueError(f"Missing required Signal Analyzer fields: {', '.join(missing)}")

        # ============================================================
        # RADAR — Asset Validation
        # ============================================================
        if (self.type or "").upper() == "RADAR":
            # 1. IP Address
            if not self.ip_address or not str(self.ip_address).strip():
                raise ValueError("IP address is required for Radar assets")
            try:
                ipaddress.ip_address(str(self.ip_address).strip())
            except ValueError:
                raise ValueError(f"Invalid IP address format: {self.ip_address!r}")

            # 2. TCP Port
            if self.tcp_port is None:
                raise ValueError("TCP port is required for Radar assets")
            if self.tcp_port < 1 or self.tcp_port > 65535:
                raise ValueError("TCP port must be between 1 and 65535")

            # 3. Circle Range
            if self.circle_range_km is None and self.range_m is not None:
                self.circle_range_km = self.range_m / 1000.0
            if self.circle_range_km is None or self.circle_range_km <= 0:
                raise ValueError("Circle Range (km) must be a positive number greater than 0")
            # Keep range_m in exact sync
            self.range_m = round(self.circle_range_km * 1000.0, 2)

            # 4. Normalize bearing
            if self.bearing_deg is not None:
                self.bearing_deg = round(self.bearing_deg % 360.0, 2)

            # 5. FOV range
            if self.fov_deg is not None and (self.fov_deg <= 0 or self.fov_deg > 360):
                raise ValueError("FOV must be between 1 and 360 degrees")

        return self


class AssetUpdate(BaseModel):
    name: str

    type: str | None = None
    status: str = Field(default='ACTIVE', pattern=r"^[A-Za-z][A-Za-z0-9_-]{0,31}$")
    icon: str | None = None
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")

    # SIGNAL_ANALYZER / APU specific fields
    signal_source: str | None = None
    frequency: float | None = Field(default=None, gt=0)
    ip_address: str | None = None
    port: int | None = Field(default=None, ge=1, le=65535)
    operator_id: int | None = None
    device_code: str | None = None
    apu_connection_type: str | None = Field(default=None, pattern=r"^(SINGLE|DUAL)$")
    apu_el_port: str | None = None
    apu_range_factor: float | None = Field(default=None, gt=0, le=100)

    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    height_m: float | None = Field(default=None, ge=0)
    range_m: float | None = Field(default=None, gt=0)
    bearing_deg: float | None = Field(default=None, ge=0, lt=360)
    fov_deg: float | None = Field(default=None, gt=0, le=360)

    # RADAR specific fields
    tcp_port: int | None = Field(default=None, ge=1, le=65535)
    circle_range_km: float | None = Field(default=None, gt=0)

    @model_validator(mode="after")
    def validate_asset_update_requirements(self):
        if (self.type or "").upper() == "RADAR":
            # 1. IP Address
            if self.ip_address is not None:
                cleaned_ip = str(self.ip_address).strip()
                if not cleaned_ip:
                    raise ValueError("IP address cannot be empty")
                try:
                    ipaddress.ip_address(cleaned_ip)
                except ValueError:
                    raise ValueError(f"Invalid IP address format: {self.ip_address!r}")

            # 2. TCP Port
            if self.tcp_port is not None and (self.tcp_port < 1 or self.tcp_port > 65535):
                raise ValueError("TCP port must be between 1 and 65535")

            # 3. Circle Range
            if self.circle_range_km is not None:
                if self.circle_range_km <= 0:
                    raise ValueError("Circle Range (km) must be greater than 0")
                self.range_m = round(self.circle_range_km * 1000.0, 2)
            elif self.range_m is not None and self.range_m > 0:
                self.circle_range_km = round(self.range_m / 1000.0, 3)

            # 4. Normalize bearing
            if self.bearing_deg is not None:
                self.bearing_deg = round(self.bearing_deg % 360.0, 2)

            # 5. FOV
            if self.fov_deg is not None and (self.fov_deg <= 0 or self.fov_deg > 360):
                raise ValueError("FOV must be between 1 and 360 degrees")

        return self


class AssetRead(BaseModel):
    # marker_color: str | None = None
    # marker_icon: str | None = None
    id: uuid.UUID
    name: str
    type: str | None = None
    status: str
    icon: str | None = None
    color: str | None = None

    model_config = ConfigDict(from_attributes=True)

    # SIGNAL_ANALYZER / APU specific fields
    signal_source: str | None = None
    frequency: float | None = None
    ip_address: str | None = None
    port: int | None = None
    operator_id: int | None = None
    device_code: str | None = None
    apu_connection_type: str | None = None
    apu_el_port: str | None = None
    apu_range_factor: float | None = None

    # RADAR specific fields
    tcp_port: int | None = None
    circle_range_km: float | None = None
    connection_status: str | None = None
    health_status: str | None = None
    last_seen_at: datetime | None = None

    latitude: float | None = None
    longitude: float | None = None
    height_m: float | None = None
    range_m: float | None = None
    bearing_deg: float | None = None
    fov_deg: float | None = None
    df_radius_m: float | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None





class RFSignalCreate(BaseModel):
    frequency: float
    modulation: str = "UNKNOWN"
    power_level: float
    bandwidth_hz: float | None = None
    confidence: float = Field(default=0.5, ge=0.0, le=1.0)
    doa_deg: float | None = Field(default=None, ge=0.0, lt=360.0)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    detected_at: datetime


class RFSignalRead(BaseModel):
    id: int
    frequency: float
    modulation: str
    power_level: float
    bandwidth_hz: float | None = None
    confidence: float
    doa_deg: float | None = None
    latitude: float
    longitude: float
    detected_at: datetime


class HeatMapCell(BaseModel):
    latitude_bucket: float
    longitude_bucket: float
    density: int


class TriangulationPoint(BaseModel):
    latitude: float
    longitude: float


class TriangulationRay(BaseModel):
    source_id: str
    source_latitude: float
    source_longitude: float
    bearing_deg: float
    end_latitude: float
    end_longitude: float
    confidence: float


class TriangulationResponse(BaseModel):
    antenna_count: int
    intersection_count: int
    centroid_latitude: float | None = None
    centroid_longitude: float | None = None
    roi_polygon: list[TriangulationPoint] = []
    rays: list[TriangulationRay] = []
    warning: str | None = None


class StatisticalReportRequest(BaseModel):
    period_start: datetime
    period_end: datetime


class StatisticalReportResponse(BaseModel):
    total_signals: int
    unique_modulations: int
    avg_power: float | None = None
    max_frequency: float | None = None


class EOBRequest(BaseModel):
    period_start: datetime
    period_end: datetime
    eob_type: str = "LEOB"


class EOBEntryRead(BaseModel):
    emitter_designation: str
    assessed_capability: str
    threat_level: str
    confidence: float


class CoverageSimulationRequest(BaseModel):
    scenario_name: str
    model_name: str = "FreeSpace"
    center_latitude: float = Field(ge=-90, le=90)
    center_longitude: float = Field(ge=-180, le=180)
    radius_km: float = Field(gt=0)
    transmit_power_dbm: float
    frequency_mhz: float


class CoveragePoint(BaseModel):
    latitude: float
    longitude: float
    coverage_db: float


class CoverageSimulationResponse(BaseModel):
    scenario_name: str
    model_name: str
    points: list[CoveragePoint]


class AuditLogRead(BaseModel):
    id: int
    user_id: uuid.UUID | None = None
    action: str | None = None
    entity: str | None = None
    details: dict = {}
    timestamp: datetime | None = None
    username: str | None = None


class JammerProfileBase(BaseModel):
    asset_id: uuid.UUID

    manufacturer: str
    model_number: str
    variant_block: str | None = None
    serial_number: str
    asset_class: str = "JAMMER"
    jammer_subtype: str
    mission_domain: str
    lifecycle_state: str = "ACTIVE_SERVICE"

    dimensions_l_m: float | None = None
    dimensions_w_m: float | None = None
    dimensions_h_m: float | None = None
    weight_kg: float | None = None
    environmental_rating: str | None = None
    operating_temp_min_c: float | None = None
    operating_temp_max_c: float | None = None
    ingress_protection_rating: str | None = None

    platform_type: str
    mounting_configuration: str | None = None
    antenna_configuration: str | None = None
    vehicle_power_bus_type: str | None = None
    cooling_integration_type: str | None = None
    time_source_interface: str | None = None
    ip_address: str
    port: int = Field(ge=1, le=65535)

    rf_coverage_min_mhz: float
    rf_coverage_max_mhz: float
    max_effective_radiated_power_dbm: float | None = None
    simultaneous_channels_max: int | None = None
    waveform_family_support: list[str] = []
    modulation_support: list[str] = []
    geolocation_method_support: list[str] = []
    preset_technique_library_id: str | None = None

    input_voltage_min_v: float | None = None
    input_voltage_max_v: float | None = None
    nominal_power_draw_w: float | None = None
    peak_power_draw_w: float | None = None
    battery_backup_present: bool = False
    battery_backup_duration_min: int | None = None
    mtbf_hours: float | None = None
    built_in_test_level: str | None = None
    secure_boot_supported: bool = False
    tamper_detection_supported: bool = False

    c2_interface_profiles: list[str] = []
    ip_stack_support: list[str] = []
    message_bus_protocols: list[str] = []
    api_spec_version: str | None = None
    data_model_standard_refs: list[str] = []
    interoperability_cert_level: str | None = None

    spectrum_authorization_profile: str | None = None
    emissions_control_policy_id: str | None = None
    rules_of_employment_profile_id: str | None = None
    geofencing_policy_id: str | None = None
    legal_jurisdiction_tags: list[str] = []
    doctrinal_role_tags: list[str] = []

    security_classification: str
    crypto_module_type: str | None = None
    authn_methods_supported: list[str] = []
    authz_role_profile_id: str | None = None
    command_authorization_level: str | None = None
    data_at_rest_encryption: str | None = None
    data_in_transit_encryption: str | None = None
    audit_policy_id: str | None = None
    secure_logging_enabled: bool = True
    patch_baseline_version: str | None = None


class JammerProfileCreate(JammerProfileBase):
    pass


class JammerProfileUpdate(BaseModel):
    manufacturer: str | None = None
    model_number: str | None = None
    variant_block: str | None = None
    serial_number: str | None = None
    jammer_subtype: str | None = None
    mission_domain: str | None = None
    lifecycle_state: str | None = None

    dimensions_l_m: float | None = None
    dimensions_w_m: float | None = None
    dimensions_h_m: float | None = None
    weight_kg: float | None = None
    environmental_rating: str | None = None
    operating_temp_min_c: float | None = None
    operating_temp_max_c: float | None = None
    ingress_protection_rating: str | None = None

    platform_type: str | None = None
    mounting_configuration: str | None = None
    antenna_configuration: str | None = None
    vehicle_power_bus_type: str | None = None
    cooling_integration_type: str | None = None
    time_source_interface: str | None = None
    ip_address: str | None = None
    port: int | None = Field(default=None, ge=1, le=65535)

    rf_coverage_min_mhz: float | None = None
    rf_coverage_max_mhz: float | None = None
    max_effective_radiated_power_dbm: float | None = None
    simultaneous_channels_max: int | None = None
    waveform_family_support: list[str] | None = None
    modulation_support: list[str] | None = None
    geolocation_method_support: list[str] | None = None
    preset_technique_library_id: str | None = None

    input_voltage_min_v: float | None = None
    input_voltage_max_v: float | None = None
    nominal_power_draw_w: float | None = None
    peak_power_draw_w: float | None = None
    battery_backup_present: bool | None = None
    battery_backup_duration_min: int | None = None


class ReceiverLocationRead(BaseModel):
    id: uuid.UUID
    name: str
    # Empty when the receiver has no stored position or status; never filled with defaults.
    latitude: float | None = None
    longitude: float | None = None
    status: str | None = None
    receiver_type: str | None = None
    connection_status: str | None = None
    last_seen: datetime | None = None

    model_config = ConfigDict(from_attributes=True)

    mtbf_hours: float | None = None
    built_in_test_level: str | None = None
    secure_boot_supported: bool | None = None
    tamper_detection_supported: bool | None = None

    c2_interface_profiles: list[str] | None = None
    ip_stack_support: list[str] | None = None
    message_bus_protocols: list[str] | None = None
    api_spec_version: str | None = None
    data_model_standard_refs: list[str] | None = None
    interoperability_cert_level: str | None = None

    spectrum_authorization_profile: str | None = None
    emissions_control_policy_id: str | None = None
    rules_of_employment_profile_id: str | None = None
    geofencing_policy_id: str | None = None
    legal_jurisdiction_tags: list[str] | None = None
    doctrinal_role_tags: list[str] | None = None

    security_classification: str | None = None
    crypto_module_type: str | None = None
    authn_methods_supported: list[str] | None = None
    authz_role_profile_id: str | None = None
    command_authorization_level: str | None = None
    data_at_rest_encryption: str | None = None
    data_in_transit_encryption: str | None = None
    audit_policy_id: str | None = None
    secure_logging_enabled: bool | None = None
    patch_baseline_version: str | None = None


class JammerProfileRead(JammerProfileBase):
    id: uuid.UUID
    created_at: datetime | None = None
    updated_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class DirectionFinderProfileBase(BaseModel):
    asset_id: uuid.UUID

    manufacturer: str | None = None
    model_number: str | None = None
    variant_block: str | None = None
    serial_number: str | None = None
    platform_class: str | None = None
    mobility_class: str | None = None
    mission_domain: str | None = None
    lifecycle_state: str = "ACTIVE_SERVICE"

    antenna_array_type: str | None = None
    antenna_element_count: int | None = None
    antenna_polarization_support: list[str] = []
    receiver_channel_count: int | None = None
    sample_rate_max_sps: float | None = None
    frequency_reference_type: str | None = None
    frequency_reference_accuracy_ppb: float | None = None
    timing_holdover_seconds: int | None = None

    rf_min_mhz: float
    rf_max_mhz: float
    instantaneous_bandwidth_hz: float | None = None
    df_methods_supported: list[str] = []
    bearing_accuracy_deg_rms: float | None = None
    bearing_output_reference: str | None = None
    sensitivity_dbm: float | None = None
    dynamic_range_db: float | None = None
    calibration_profile_id: str | None = None

    deployment_mode: str | None = None
    site_id: str | None = None
    mount_height_agl_m: float | None = None
    sensor_boresight_offset_deg: float | None = None
    heading_alignment_offset_deg: float | None = None
    lever_arm_offset_m: dict[str, float] = {}
    geodetic_datum: str = "WGS84"
    altitude_reference: str = "MSL"
    survey_position_accuracy_m: float | None = None

    network_node_id: str | None = None
    primary_ipv4: str | None = None
    port :int | None = None
    transport_protocols: list[str] = []
    message_protocols: list[str] = []
    data_format_profiles: list[str] = []
    time_sync_protocol: str | None = None
    ptp_profile: str | None = None
    api_version: str | None = None
    interoperability_profile: str | None = None

    security_classification: str | None = None
    releasability_marking: str | None = None
    authz_policy_id: str | None = None
    data_in_transit_encryption: str | None = None
    secure_boot_enabled: bool = True
    audit_policy_id: str | None = None

    firmware_version: str | None = None
    software_stack_version: str | None = None
    configuration_baseline_id: str | None = None
    calibration_due_date: str | None = None
    mtbf_hours: float | None = None
    maintenance_echelon: str | None = None

    @model_validator(mode="after")
    def validate_rf_range(self):
        if self.rf_min_mhz <= 0:
            raise ValueError("rf_min_mhz must be greater than 0")
        if self.rf_max_mhz <= 0:
            raise ValueError("rf_max_mhz must be greater than 0")
        if self.rf_max_mhz <= self.rf_min_mhz:
            raise ValueError("rf_max_mhz must be greater than rf_min_mhz")
        return self


class DirectionFinderProfileCreate(DirectionFinderProfileBase):
    pass


class DirectionFinderProfileUpdate(BaseModel):
    manufacturer: str | None = None
    model_number: str | None = None
    variant_block: str | None = None
    serial_number: str | None = None
    platform_class: str | None = None
    mobility_class: str | None = None
    mission_domain: str | None = None
    lifecycle_state: str | None = None

    antenna_array_type: str | None = None
    antenna_element_count: int | None = None
    antenna_polarization_support: list[str] | None = None
    receiver_channel_count: int | None = None
    sample_rate_max_sps: float | None = None
    frequency_reference_type: str | None = None
    frequency_reference_accuracy_ppb: float | None = None
    timing_holdover_seconds: int | None = None

    rf_min_mhz: float | None = None
    rf_max_mhz: float | None = None
    instantaneous_bandwidth_hz: float | None = None
    df_methods_supported: list[str] | None = None
    bearing_accuracy_deg_rms: float | None = None
    bearing_output_reference: str | None = None
    sensitivity_dbm: float | None = None
    dynamic_range_db: float | None = None
    calibration_profile_id: str | None = None

    deployment_mode: str | None = None
    site_id: str | None = None
    mount_height_agl_m: float | None = None
    sensor_boresight_offset_deg: float | None = None
    heading_alignment_offset_deg: float | None = None
    lever_arm_offset_m: dict[str, float] | None = None
    geodetic_datum: str | None = None
    altitude_reference: str | None = None
    survey_position_accuracy_m: float | None = None

    network_node_id: str | None = None
    primary_ipv4: str | None = None
    port: int | None = None
    transport_protocols: list[str] | None = None
    message_protocols: list[str] | None = None
    data_format_profiles: list[str] | None = None
    time_sync_protocol: str | None = None
    ptp_profile: str | None = None
    api_version: str | None = None
    interoperability_profile: str | None = None

    security_classification: str | None = None
    releasability_marking: str | None = None
    authz_policy_id: str | None = None
    data_in_transit_encryption: str | None = None
    secure_boot_enabled: bool | None = None
    audit_policy_id: str | None = None

    firmware_version: str | None = None
    software_stack_version: str | None = None
    configuration_baseline_id: str | None = None
    calibration_due_date: str | None = None
    mtbf_hours: float | None = None
    maintenance_echelon: str | None = None

    @model_validator(mode="after")
    def validate_partial_rf_range(self):
        if self.rf_min_mhz is not None and self.rf_min_mhz <= 0:
            raise ValueError("rf_min_mhz must be greater than 0")
        if self.rf_max_mhz is not None and self.rf_max_mhz <= 0:
            raise ValueError("rf_max_mhz must be greater than 0")
        if (
            self.rf_min_mhz is not None
            and self.rf_max_mhz is not None
            and self.rf_max_mhz <= self.rf_min_mhz
        ):
            raise ValueError("rf_max_mhz must be greater than rf_min_mhz")
        return self


class DirectionFinderProfileRead(DirectionFinderProfileBase):
    id: uuid.UUID
    created_at: datetime | None = None
    updated_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)

class ElectricFenceProfileBase(BaseModel):
    asset_id: uuid.UUID
    ip_address: str
    port: int = Field(ge=1, le=65535)
    firmware_version: Literal["old", "new"]


class ElectricFenceProfileCreate(ElectricFenceProfileBase):
    pass


class ElectricFenceProfileUpdate(BaseModel):
    ip_address: str | None = None
    port: int | None = Field(default=None, ge=1, le=65535)
    firmware_version: Literal["old", "new"] | None = None


class ElectricFenceProfileRead(ElectricFenceProfileBase):
    id: uuid.UUID
    created_at: datetime | None = None
    updated_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class ElectricFencePathPointRead(BaseModel):
    id: str
    lat: float
    lon: float


class ElectricFencePathPointCreate(BaseModel):
    lat: float
    lon: float


class ElectricFenceFencePathRead(BaseModel):
    asset_id: uuid.UUID
    start_lat: float
    start_lon: float
    end_lat: float
    end_lon: float
    ordered_points: list[ElectricFencePathPointRead]
    updated_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class ElectricFenceFencePathSyncResult(BaseModel):
    matched: list[str]
    unmatched: list[str]


class ElectricFencePendingUploadRead(BaseModel):
    id: uuid.UUID
    device_name: str
    start_lat: float
    start_lon: float
    end_lat: float
    end_lon: float
    mid_points: list[list[float]]
    created_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class ElectricFencePathDirectCreate(BaseModel):
    start_lat: float
    start_lon: float
    end_lat: float
    end_lon: float
    mid_points: list[list[float]] = []

class ElectricFenceStatusRead(BaseModel):
    asset_id: uuid.UUID
    vret: int | None = None
    vout: int | None = None
    sv: int | None = None
    btv: int | None = None
    mains: int | None = None
    enc: int | None = None
    lid: int | None = None
    sync: int | None = None
    temp: float | None = None
    intr: int | None = None
    fence: int | None = None
    gd1: int | None = None
    gd2: int | None = None
    sen1: int | None = None
    sen2: int | None = None
    sen3: int | None = None
    sen4: int | None = None
    last_polled_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)

class SmsNodeConnectRequest(BaseModel):
    metrics: dict[str, Any] = Field(default_factory=dict)


class SmsNodeHealthRead(BaseModel):
    id: uuid.UUID
    source_node: str
    last_heartbeat: datetime
    online: bool
    metrics: dict[str, Any] = Field(default_factory=dict)
    updated_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class SmsDetectionBase(BaseModel):
    source_node: str
    timestamp_utc: datetime
    frequency_hz: int = Field(gt=0)
    bandwidth_hz: int | None = Field(default=None, gt=0)
    power_dbm: float | None = None
    snr_db: float | None = None
    modulation: str | None = None
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)

    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    altitude_m: float | None = None

    doa_azimuth_deg: float | None = Field(default=None, ge=0.0, lt=360.0)
    doa_elevation_deg: float | None = Field(default=None, ge=-90.0, le=90.0)
    doa_rmse_deg: float | None = Field(default=None, ge=0.0)

    raw_payload: dict[str, Any] = Field(default_factory=dict)


class SmsDetectionCreate(SmsDetectionBase):
    pass


class SmsDetectionRead(SmsDetectionBase):
    id: uuid.UUID
    created_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class SmsTrackRead(BaseModel):
    id: uuid.UUID
    track_code: str
    first_seen: datetime
    last_seen: datetime
    frequency_min_hz: int
    frequency_max_hz: int
    avg_power_dbm: float | None = None
    mobility: str | None = None
    classification: str | None = None
    threat_level: int
    centroid_latitude: float | None = None
    centroid_longitude: float | None = None
    metadata: dict[str, Any] = Field(default_factory=dict, validation_alias="metadata_json")
    created_at: datetime | None = None
    updated_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class SmsTrackClassifyRequest(BaseModel):
    classification: str = Field(min_length=1, max_length=128)
    threat_level: int | None = Field(default=None, ge=0, le=5)


class SmsThreatAckRequest(BaseModel):
    status: str = Field(default="ACK", min_length=2, max_length=32)


class SmsThreatRead(BaseModel):
    id: uuid.UUID
    track_id: uuid.UUID
    threat_type: str
    risk_score: float
    priority: str
    recommended_action: str | None = None
    status: str
    details: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime | None = None
    updated_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class SmsSpectrumOccupancyBin(BaseModel):
    frequency_hz: int
    detection_count: int
    max_power_dbm: float | None = None


class TcpListenerHealthRead(BaseModel):
    enabled: bool
    running: bool
    host: str
    port: int
    active_connections: int
    total_connections: int
    messages_received: int
    messages_rejected: int
    idle_timeout_seconds: int
    max_line_bytes: int


class TcpListenerEndpointUpdateRequest(BaseModel):
    host: str = Field(min_length=1, max_length=255)
    port: int = Field(ge=1, le=65535)


class TcpListenerConnectionTestRequest(BaseModel):
    host: str = Field(min_length=1, max_length=255)
    port: int = Field(ge=1, le=65535)


class TcpListenerConnectionTestRead(BaseModel):
    success: bool
    message: str


class TcpListenerSendTestRequest(BaseModel):
    host: str = Field(min_length=1, max_length=255)
    port: int = Field(ge=1, le=65535)
    event_type: str = Field(default="temperature", min_length=1, max_length=64)
    value: float | None = None
    unit: str | None = Field(default=None, max_length=32)
    severity_hint: str | None = Field(default=None, max_length=32)
    sender_id: str = Field(default="ui-sender-01", min_length=1, max_length=128)
    source_name: str = Field(default="UI_TCP_Sender", min_length=1, max_length=128)
    source_type: str = Field(default="SIMULATOR", min_length=1, max_length=64)
    latitude: float = Field(default=28.567, ge=-90, le=90)
    longitude: float = Field(default=77.321, ge=-180, le=180)


class TcpListenerSendTestRead(BaseModel):
    success: bool
    message: str
    payload: dict[str, Any] = Field(default_factory=dict)


class TcpClientConnectRequest(BaseModel):
    host: str = Field(min_length=1, max_length=255)
    port: int = Field(ge=1, le=65535)
    protocol: Literal["line", "proto"] = "line"
    length_endian: Literal["big", "little"] = "little"


class TcpClientStatusRead(BaseModel):
    connected: bool
    target_host: str | None = None
    target_port: int | None = None
    protocol: str | None = None
    length_endian: str | None = None
    messages_received: int
    messages_rejected: int
    last_message_at: str | None = None
    last_error: str | None = None
    recent_messages: list[dict[str, Any]] = Field(default_factory=list)


class SmsAdapterIngestRequest(BaseModel):
    source_node: str
    detections: list[dict[str, Any]] = Field(default_factory=list)
    metrics: dict[str, Any] = Field(default_factory=dict)


class SmsAdapterIngestResponse(BaseModel):
    accepted: int
    rejected: int


class SignalAnalyzerResponse(BaseModel):
    id: int
    source_id: str
    timestamp: datetime
    signal_uuid: uuid.UUID | None = None
    receiver_id: uuid.UUID | None = None
    receiver_name_snapshot: str | None = None
    receiver_name: str | None = None

    frequency_hz: int
    center_frequency_hz: int | None = None
    bandwidth_hz: float | None = None
    power_dbm: float | None = None
    snr_db: float | None = None

    modulation: str | None = None
    classification: str | None = None
    confidence: float | None = None
    identification: str | None = None
    signal_type: str | None = None
    band: str | None = None

    latitude: float | None = None
    longitude: float | None = None
    doa_deg: float | None = None
    doa_confidence: float | None = None
    bearing_source: str | None = None

    sample_count: int | None = None
    device_type: str | None = None
    data_source: str | None = None
    waveform_path: str | None = None
    waveform_duration_ms: float | None = None
    audio_path: str | None = None
    audio_duration_ms: float | None = None
    sample_rate: float | None = None
    raw_iq_path: str | None = None
    is_known: bool | None = None
    status: str | None = None
    signal_status: str | None = None
    first_seen: datetime | None = None
    last_seen: datetime | None = None
    created_at: datetime
    updated_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


# ── Receiver Pydantic Schemas ──────────────────────────────────────────────────

class ReceiverBase(BaseModel):
    name: str
    device_id: int | None = None
    receiver_type: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    altitude: float | None = None
    status: str | None = None
    connection_status: str | None = None
    heartbeat_timestamp: datetime | None = None
    ip_address: str | None = None
    description: str | None = None
    last_seen: datetime | None = None


class ReceiverCreate(ReceiverBase):
    # A receiver position is only ever stored as entered, so it must be a real coordinate.
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)


class ReceiverUpdate(BaseModel):
    name: str | None = None
    device_id: int | None = None
    receiver_type: str | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    altitude: float | None = None
    status: str | None = None
    connection_status: str | None = None
    heartbeat_timestamp: datetime | None = None
    ip_address: str | None = None
    description: str | None = None
    last_seen: datetime | None = None


class ReceiverRead(ReceiverBase):
    id: uuid.UUID
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ── SignalIncident Pydantic Schemas ───────────────────────────────────────────

class SignalIncidentBase(BaseModel):
    signal_id: int | None = None
    receiver_id: uuid.UUID | None = None
    incident_type: str
    severity: str
    description: str | None = None
    frequency_hz: int | None = None
    status: str | None = None


class SignalIncidentCreate(SignalIncidentBase):
    pass


class SignalIncidentUpdate(BaseModel):
    incident_type: str | None = None
    severity: str | None = None
    description: str | None = None
    frequency_hz: int | None = None
    status: str | None = None


class SignalIncidentRead(SignalIncidentBase):
    id: uuid.UUID
    detected_at: datetime
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ── SignalStatistics Pydantic Schemas ─────────────────────────────────────────

class SignalStatisticsBase(BaseModel):
    timestamp: datetime
    interval_minutes: int = 60
    total_detections: int = 0
    unique_signals: int = 0
    active_signals: int = 0
    known_signals: int = 0
    unknown_signals: int = 0
    drone_signals: int = 0
    tetra_signals: int = 0
    pmr_signals: int = 0
    lora_signals: int = 0
    hf_signals: int = 0
    average_signal_strength_dbm: float | None = None
    strongest_signal_dbm: float | None = None
    weakest_signal_dbm: float | None = None


class SignalStatisticsCreate(SignalStatisticsBase):
    pass


class SignalStatisticsRead(SignalStatisticsBase):
    id: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class SpectrumData(BaseModel):
    frequencies: list[float]
    powers: list[float]
    timestamp: datetime


class WaterfallData(BaseModel):
    timestamp: datetime
    frequencies: list[float]
    powers: list[float]


class SignalStream(BaseModel):
    type: str

    spectrum: SpectrumData | None = None
    waterfall: WaterfallData | None = None
    log: SignalAnalyzerResponse | None = None
    errors: list[str] = Field(default_factory=list)
    node_health: SmsNodeHealthRead


class SmsAdapterFileIngestResponse(SmsAdapterIngestResponse):
    filename: str
    source_node: str
    file_format: Literal["csv", "json", "ndjson"]


class SmsAdapterStreamPullRequest(BaseModel):
    stream_url: str = Field(min_length=1, max_length=2048)
    source_node: str | None = None
    metrics: dict[str, Any] = Field(default_factory=dict)
    timeout_seconds: float = Field(default=10.0, ge=1.0, le=30.0)


class SmsAdapterStreamPullResponse(SmsAdapterIngestResponse):
    stream_url: str
    source_node: str
    fetched_at: datetime
    payload_format: Literal["json", "ndjson"]
    detections_fetched: int


class SmsStreamSessionStartRequest(BaseModel):
    stream_url: str = Field(min_length=1, max_length=2048)
    source_node: str | None = None
    metrics: dict[str, Any] = Field(default_factory=dict)
    pull_interval_seconds: float = Field(default=3.0, ge=0.5, le=60.0)
    timeout_seconds: float = Field(default=10.0, ge=1.0, le=30.0)


class SmsStreamSessionRead(BaseModel):
    session_id: str
    stream_url: str
    source_node: str
    metrics: dict[str, Any] = Field(default_factory=dict)
    pull_interval_seconds: float
    timeout_seconds: float
    status: str

    started_at: datetime
    last_pull_at: datetime | None = None
    last_success_at: datetime | None = None
    last_error: str | None = None

    consecutive_failures: int = 0
    detections_fetched_total: int = 0
    accepted_total: int = 0
    rejected_total: int = 0
    payload_format: Literal["json", "ndjson"] | None = None


class SmsStreamWorkerHealthRead(BaseModel):
    running: bool
    active_sessions: int
    sessions: list[SmsStreamSessionRead] = Field(default_factory=list)


class SmsAdapterHealthRead(BaseModel):
    running: bool
    queue_depth: int
    processed_messages: int
    accepted_detections: int
    rejected_detections: int
    last_message_at: datetime | None = None
    last_error: str | None = None
    nodes: list[dict[str, Any]] = Field(default_factory=list)


class CrfsStreamRead(BaseModel):
    stream_guid: str
    stream_name: str | None = None
    color: int | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class CrfsSignalRead(BaseModel):
    id: int
    timestamp: datetime
    center_frequency: float | None = None
    bandwidth: float | None = None
    power: float | None = None
    snr: float | None = None
    modulation: str = "UNKNOWN"
    classification: str | None = None
    aoa_bearing: float | None = None
    aoa_elevation: float | None = None
    origin_guid: str
    stream_guid: str
    created_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class CrfsLocationRead(BaseModel):
    id: int
    latitude: float
    longitude: float
    altitude: float | None = None
    speed: float | None = None
    timestamp: datetime
    origin_guid: str
    stream_guid: str
    created_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class CrfsEventRead(BaseModel):
    id: int
    event_type: str
    frequency_center: float | None = None
    frequency_span: float | None = None
    power: float | None = None
    timestamp: datetime
    origin_guid: str
    stream_guid: str
    payload_json: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class CrfsAlertRead(BaseModel):
    id: uuid.UUID
    alert_name: str | None = None
    alert_type: str | None = None
    severity: str
    status: str
    description: str | None = None
    created_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class CrfsIngestNodeCreate(BaseModel):
    node_name: str
    host: str
    port: int = Field(ge=1, le=65535)
    enabled: bool = True
    description: str | None = None


class CrfsIngestNodeUpdate(BaseModel):
    host: str | None = None
    port: int | None = Field(default=None, ge=1, le=65535)
    enabled: bool | None = None
    description: str | None = None


class CrfsIngestNodeRead(BaseModel):
    id: uuid.UUID
    node_name: str
    host: str
    port: int
    enabled: bool
    description: str | None = None
    last_seen: datetime | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class CrfsIngestHealthRead(BaseModel):
    enabled: bool
    running: bool
    host: str
    port: int
    length_endian: str
    active_connections: int
    total_connections: int
    frames_received: int
    frames_processed: int
    frames_rejected: int
    frames_failed: int
    max_message_bytes: int
    idle_timeout_seconds: int
    last_message_at: datetime | None = None
    last_error: str | None = None
    realtime: dict[str, Any] = Field(default_factory=dict)


class CrfsIngestControlResponse(BaseModel):
    status: str
    health: CrfsIngestHealthRead


class RFData(BaseModel):
    id: int
    freq: float
    power: float
    snr: float
    lat: float
    lon: float 

class VehicleRead(BaseModel):
    id: uuid.UUID
    name: str
    type: str
    status: str
    latitude: float | None = None
    longitude: float | None = None
    created_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class VehicleLiveRead(BaseModel):
    asset_id: uuid.UUID
    name: str
    type: str
    lat: float | None = None
    lon: float | None = None
    speed_kmh: float | None = None
    heading_deg: float | None = None
    battery_pct: int | None = None
    ignition: bool | None = None
    online: bool = True
    last_seen: datetime | None = None
    updated_at: datetime | None = None


class VehicleHistoryRead(BaseModel):
    id: int
    asset_id: uuid.UUID
    speed_kmh: float | None = None
    heading_deg: float | None = None
    battery_pct: int | None = None
    ignition: bool | None = None
    detected_at: datetime | None = None
    latitude: float | None = None
    longitude: float | None = None


class VehicleEventRead(BaseModel):
    id: int
    asset_id: uuid.UUID
    event_type: str
    severity: str
    details: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


# ── Vehicle Profile (extended metadata) ──────────────────────────────────────

class VehicleProfileBase(BaseModel):
    vehicle_number: str = Field(..., max_length=50)
    vehicle_type:   str | None = Field(default=None, max_length=50)
    manufacturer:   str | None = Field(default=None, max_length=100)
    model:          str | None = Field(default=None, max_length=100)
    fuel_type:      str | None = Field(default=None, max_length=50)
    crew_capacity:  int | None = Field(default=None, ge=1)
    max_speed:      float | None = Field(default=None, ge=0)
    imei_number:    str | None = Field(default=None, max_length=30)
    sim_number:     str | None = Field(default=None, max_length=30)
    status:         str = "ACTIVE"


class VehicleProfileCreate(VehicleProfileBase):
    asset_id: uuid.UUID


class VehicleProfileUpdate(VehicleProfileBase):
    pass


class VehicleProfileRead(VehicleProfileBase):
    id: uuid.UUID
    asset_id: uuid.UUID
    created_at: datetime | None = None
    updated_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class VehicleWithProfileRead(BaseModel):
    """Combined asset + vehicle_profile + live telemetry."""
    asset_id:    uuid.UUID
    name:        str
    type:        str
    status:      str
    latitude:    float | None = None
    longitude:   float | None = None
    # live telemetry
    speed_kmh:   float | None = None
    heading_deg: float | None = None
    battery_pct: int   | None = None
    ignition:    bool  | None = None
    online:      bool  = False
    last_seen:   datetime | None = None
    # profile metadata
    profile: VehicleProfileRead | None = None

    model_config = ConfigDict(from_attributes=True)


# ── Receiver Session, Ingest, and Filter Schemas for Signal Analyzer ──

class ReceiverSessionConnectRequest(BaseModel):
    receiver_id: uuid.UUID
    connection_type: str  # "simulator" | "usrp" | "gnuradio" | "decodio"
    host: str | None = None
    port: int | None = None


class ReceiverSessionResponse(BaseModel):
    session_id: str
    status: str


class ReceiverSessionStatus(BaseModel):
    session_id: str
    receiver_id: uuid.UUID
    connection_type: str
    status: str
    host: str | None = None
    port: int | None = None
    connected_at: datetime | None = None


class ReceiverSessionStatusResponse(BaseModel):
    active_session: ReceiverSessionStatus | None = None


class ReceiverCapabilitiesResponse(BaseModel):
    supported_types: list[str]
    features: dict[str, list[str]]


class ReceiverCapabilitiesSingleResponse(BaseModel):
    receiver_id: uuid.UUID
    receiver_type: str
    capabilities: list[str]


class SignalAnalyzerIngestRequest(BaseModel):
    timestamp: datetime
    receiver_id: uuid.UUID | None = None
    signal_type: str | None = None
    frequency_hz: int
    bandwidth_hz: float | None = None
    power_dbm: float | None = None
    snr_db: float | None = None
    modulation: str | None = "UNKNOWN"
    classification: str | None = None
    identification: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    confidence: float | None = 0.5


class FFTIngestRequest(BaseModel):
    # New fields
    receiver_id: uuid.UUID | None = None
    timestamp: datetime | None = None
    center_frequency_hz: int | None = None
    span_hz: float | None = None
    fft_bins: list[float] | None = None
    
    # Backward compatibility
    frequencies: list[float] | None = None
    powers: list[float] | None = None
    sample_rate: float | None = 1024.0


class WaterfallIngestRequest(BaseModel):
    # New fields
    receiver_id: uuid.UUID | None = None
    timestamp: datetime | None = None
    center_frequency_hz: int | None = None
    span_hz: float | None = None
    fft_bins: list[float] | None = None

    # Backward compatibility
    frequencies: list[float] | None = None
    powers: list[float] | None = None


class AudioIngestRequest(BaseModel):
    signal_id: int
    audio_path: str
    duration_ms: float


class WaveformIngestRequest(BaseModel):
    signal_id: int
    waveform_path: str
    duration_ms: float


class FilterOptionsResponse(BaseModel):
    bands: list[str]
    signal_types: list[str]
    receivers: list[dict[str, Any]]


# ============================================================
# RADAR TARGET & TRACK IDENTITY SCHEMAS
# ============================================================

class TargetCreate(BaseModel):
    track_id: str
    display_id: str
    radar_id: str
    source_target_id: str | None = None
    range_km: float = Field(ge=0)
    bearing_deg: float = Field(ge=0, lt=360)
    elevation_deg: float = Field(default=0.0)
    lat: float = Field(default=0.0, ge=-90, le=90)
    lon: float = Field(default=0.0, ge=-180, le=180)
    altitude_m: float = Field(default=0.0, ge=0)
    speed_kmh: float = Field(default=0.0, ge=0)
    heading_deg: float = Field(default=0.0, ge=0, lt=360)
    classification: str = Field(default="UNKNOWN")
    threat_level: str = Field(default="LOW")
    status: str = Field(default="TRACKING")
    out_of_range: bool = Field(default=False)
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class TargetUpdate(BaseModel):
    range_km: float | None = Field(default=None, ge=0)
    bearing_deg: float | None = Field(default=None, ge=0, lt=360)
    elevation_deg: float | None = None
    lat: float | None = Field(default=None, ge=-90, le=90)
    lon: float | None = Field(default=None, ge=-180, le=180)
    altitude_m: float | None = Field(default=None, ge=0)
    speed_kmh: float | None = Field(default=None, ge=0)
    heading_deg: float | None = Field(default=None, ge=0, lt=360)
    classification: str | None = None
    threat_level: str | None = None
    status: str | None = None
    out_of_range: bool | None = None
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class TargetResponse(BaseModel):
    track_id: str
    display_id: str
    radar_id: str
    radar_name: str | None = None
    source_target_id: str | None = None
    range_km: float
    bearing_deg: float
    elevation_deg: float = 0.0
    lat: float
    lon: float
    altitude_m: float = 0.0
    speed_kmh: float = 0.0
    heading_deg: float = 0.0
    classification: str = "UNKNOWN"
    threat_level: str = "LOW"
    status: str = "TRACKING"
    out_of_range: bool = False
    first_seen: datetime | str
    last_seen: datetime | str


class TargetEvent(BaseModel):
    event: str = "radar_target_update"
    type: str = "radar_target_update"
    timestamp: str
    sequence: int | None = None
    radar_id: str
    radar_name: str | None = None
    target: dict[str, Any]


# Admin Alert Management schemas
from app.schemas_alert_management import (
    AlertSeverityBase,
    AlertSeverityCreate,
    AlertSeverityUpdate,
    AlertSeverityRead,
    AlertTypeBase,
    AlertTypeCreate,
    AlertTypeUpdate,
    AlertTypeRead,
    ModuleMetadataRead,
)
