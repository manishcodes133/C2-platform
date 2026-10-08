import api from "../../../api/axios";

export type DFOrientationReference = "TRUE_NORTH" | "MAGNETIC_NORTH" | "SENSOR_BORESIGHT";
export type DFSensorStatus = "ACTIVE" | "INACTIVE" | "MAINTENANCE" | "OFFLINE" | "DEACTIVE";

export interface DFSensorRecord {
  id: string;
  system_id: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
  altitude: number | null;
  orientation: number;
  orientation_reference: DFOrientationReference;
  status: DFSensorStatus;
  calibration_version: string;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface DFSensorCreate {
  system_id: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
  altitude?: number | null;
  orientation?: number;
  orientation_reference?: DFOrientationReference;
  status?: DFSensorStatus;
  calibration_version?: string;
}

export interface DFSensorUpdate {
  name?: string;
  latitude?: number | null;
  longitude?: number | null;
  altitude?: number | null;
  orientation?: number;
  orientation_reference?: DFOrientationReference;
  status?: DFSensorStatus;
  calibration_version?: string;
}

export interface DFRawMeasurementRecord {
  id: number;
  system_id: string;
  frequency_mhz: number;
  bandwidth_khz?: number | null;
  power_dbm?: number | null;
  snr_db?: number | null;
  doa_deg?: number | null;
  doa_avg?: number | null;
  doa_std?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  altitude?: number | null;
  timestamp: string;
  raw_payload?: Record<string, any> | null;
  // Step 3: DOA Calibration derived fields
  raw_doa?: number | null;
  calibrated_doa?: number | null;
  calibration_version?: string | null;
  calibration_applied?: boolean;
  calibration_status?: string;
  // Step 4: DOA Measurement Quality derived fields
  quality_score?: number | null;
  measurement_quality?: "HIGH" | "MEDIUM" | "LOW" | "INVALID" | "UNKNOWN" | string;
  quality_version?: string | null;
  quality_reasons?: string[];
  quality_factors?: Record<string, any>;
  quality_calculated_at?: string | null;
  quality?: {
    score: number;
    level: string;
    version: string;
    valid: boolean;
    reasons?: string[];
    factors?: Record<string, any>;
  } | null;
}

// ── DOA Calibration Types ───────────────────────────────────────────────────

export type DFCalibrationMethod = "OFFSET";
export type DFCalibrationStatus = "ACTIVE" | "SUPERSEDED" | "INACTIVE" | "DRAFT" | "REVOKED";

export interface DFDoaCalibrationRecord {
  id: string;
  sensor_id: string;
  calibration_version: string;
  calibration_method: DFCalibrationMethod;
  reference_doa: number;
  correction_offset: number;
  orientation_reference: DFOrientationReference;
  status: DFCalibrationStatus;
  valid_from: string;
  valid_to?: string | null;
  created_by?: string | null;
  approved_by?: string | null;
  notes?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface DFDoaCalibrationCreate {
  calibration_version: string;
  calibration_method?: DFCalibrationMethod;
  reference_doa?: number;
  correction_offset: number;
  orientation_reference?: DFOrientationReference;
  status?: DFCalibrationStatus;
  approved_by?: string | null;
  notes?: string | null;
  valid_from?: string | null;
}

export interface DFDoaCalibrationUpdate {
  status?: DFCalibrationStatus;
  notes?: string | null;
  approved_by?: string | null;
  valid_to?: string | null;
}

export const getDFSensors = async (): Promise<DFSensorRecord[]> => {
  const response = await api.get<DFSensorRecord[]>("/df-intelligence/sensors");
  return response.data;
};

export const getDFSensor = async (id: string): Promise<DFSensorRecord> => {
  const response = await api.get<DFSensorRecord>(`/df-intelligence/sensors/${id}`);
  return response.data;
};

export const createDFSensor = async (payload: DFSensorCreate): Promise<DFSensorRecord> => {
  const response = await api.post<DFSensorRecord>("/df-intelligence/sensors", payload);
  return response.data;
};

export const updateDFSensor = async (
  id: string,
  payload: DFSensorUpdate
): Promise<DFSensorRecord> => {
  const response = await api.patch<DFSensorRecord>(`/df-intelligence/sensors/${id}`, payload);
  return response.data;
};

export const getDFMeasurements = async (params?: {
  system_id?: string;
  start_time?: string;
  end_time?: string;
  min_freq?: number;
  max_freq?: number;
  quality?: string;
  min_quality_score?: number;
  limit?: number;
}): Promise<DFRawMeasurementRecord[]> => {
  const response = await api.get<DFRawMeasurementRecord[]>("/df-intelligence/measurements", {
    params,
  });
  return response.data;
};

// ── DOA Calibration API Methods ─────────────────────────────────────────────

export const getSensorActiveCalibration = async (
  sensorId: string
): Promise<DFDoaCalibrationRecord | null> => {
  try {
    const response = await api.get<DFDoaCalibrationRecord>(
      `/df-intelligence/sensors/${sensorId}/calibration`
    );
    return response.data;
  } catch (error: any) {
    if (error?.response?.status === 404) {
      return null;
    }
    throw error;
  }
};

export const getSensorCalibrationHistory = async (
  sensorId: string
): Promise<DFDoaCalibrationRecord[]> => {
  const response = await api.get<DFDoaCalibrationRecord[]>(
    `/df-intelligence/sensors/${sensorId}/calibration/history`
  );
  return response.data;
};

export const createSensorCalibration = async (
  sensorId: string,
  payload: DFDoaCalibrationCreate
): Promise<DFDoaCalibrationRecord> => {
  const response = await api.post<DFDoaCalibrationRecord>(
    `/df-intelligence/sensors/${sensorId}/calibration`,
    payload
  );
  return response.data;
};

export const updateCalibration = async (
  calibrationId: string,
  payload: DFDoaCalibrationUpdate
): Promise<DFDoaCalibrationRecord> => {
  const response = await api.patch<DFDoaCalibrationRecord>(
    `/df-intelligence/calibration/${calibrationId}`,
    payload
  );
  return response.data;
};

// ── DOA Quality Profile Types & Methods (Step 4: Quality Engine) ────────────

export interface DFQualityProfileRecord {
  id: string;
  name: string;
  version: string;
  description?: string | null;
  sensor_id?: string | null;
  is_default: boolean;
  status: string;
  weights: {
    doa_std_weight?: number;
    snr_weight?: number;
    duration_weight?: number;
    consistency_weight?: number;
    sensor_health_weight?: number;
    calibration_weight?: number;
    [key: string]: number | undefined;
  };
  doa_std_thresholds: {
    excellent_max?: number;
    good_max?: number;
    acceptable_max?: number;
    [key: string]: number | undefined;
  };
  snr_thresholds: {
    poor_below?: number;
    acceptable_below?: number;
    good_above?: number;
    [key: string]: number | undefined;
  };
  duration_thresholds: {
    min_reliable_ms?: number;
    optimal_ms?: number;
    [key: string]: number | undefined;
  };
  consistency_thresholds: {
    max_angular_step_deg?: number;
    history_window_sec?: number;
    min_history_count?: number;
    [key: string]: number | undefined;
  };
  high_score_threshold: number;
  medium_score_threshold: number;
  created_by?: string | null;
  updated_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface DFQualityProfileCreate {
  name: string;
  version?: string;
  description?: string | null;
  sensor_id?: string | null;
  is_default?: boolean;
  status?: string;
  weights?: Record<string, number>;
  doa_std_thresholds?: Record<string, number>;
  snr_thresholds?: Record<string, number>;
  duration_thresholds?: Record<string, number>;
  consistency_thresholds?: Record<string, number>;
  high_score_threshold?: number;
  medium_score_threshold?: number;
}

export interface DFQualityProfileUpdate {
  name?: string;
  description?: string | null;
  is_default?: boolean;
  status?: string;
  weights?: Record<string, number>;
  doa_std_thresholds?: Record<string, number>;
  snr_thresholds?: Record<string, number>;
  duration_thresholds?: Record<string, number>;
  consistency_thresholds?: Record<string, number>;
  high_score_threshold?: number;
  medium_score_threshold?: number;
}

export const getQualityProfiles = async (): Promise<DFQualityProfileRecord[]> => {
  const response = await api.get<DFQualityProfileRecord[]>("/df-intelligence/quality-profiles");
  return response.data;
};

export const getQualityProfile = async (id: string): Promise<DFQualityProfileRecord> => {
  const response = await api.get<DFQualityProfileRecord>(`/df-intelligence/quality-profiles/${id}`);
  return response.data;
};

export const getSensorQualityProfile = async (
  sensorId: string
): Promise<DFQualityProfileRecord> => {
  const response = await api.get<DFQualityProfileRecord>(
    `/df-intelligence/sensors/${sensorId}/quality-profile`
  );
  return response.data;
};

export const createQualityProfile = async (
  payload: DFQualityProfileCreate
): Promise<DFQualityProfileRecord> => {
  const response = await api.post<DFQualityProfileRecord>(
    "/df-intelligence/quality-profiles",
    payload
  );
  return response.data;
};

export const updateQualityProfile = async (
  id: string,
  payload: DFQualityProfileUpdate
): Promise<DFQualityProfileRecord> => {
  const response = await api.patch<DFQualityProfileRecord>(
    `/df-intelligence/quality-profiles/${id}`,
    payload
  );
  return response.data;
};

// ── Baseline Diagnostic Localization Types & API (Step 5 & Step 7) ──────────

export interface ReferenceOrigin {
  latitude: number;
  longitude: number;
  altitude: number;
  ecef_x: number;
  ecef_y: number;
  ecef_z: number;
  description?: string | null;
}

export interface LocalCoordinates {
  east_m: number;
  north_m: number;
  up_m?: number | null;
}

export interface GeodeticCoordinates {
  latitude: number;
  longitude: number;
  altitude?: number | null;
}

export interface PairwiseIntersectionItem {
  pair_id: string;
  sensor_a: string;
  sensor_b: string;
  bearing_a?: number | null;
  bearing_b?: number | null;
  raw_bearing_a?: number | null;
  raw_bearing_b?: number | null;
  intersection_lat?: number | null;
  intersection_lon?: number | null;
  intersection_east_m?: number | null;
  intersection_north_m?: number | null;
  reference_origin?: ReferenceOrigin | null;
  valid: boolean;
  status: string;
  reason?: string | null;
  quality_a?: string | null;
  quality_b?: string | null;
  pair_quality?: string | null; // "GOOD", "DEGRADED", "EXCLUDED"
  calibration_version_a?: string | null;
  calibration_version_b?: string | null;
  distance_a_m?: number | null;
  distance_b_m?: number | null;
  distance_to_consensus_m?: number | null;
  is_outlier?: boolean;
  outlier_reason?: string | null;
  calculation_version?: string;
  event_id?: string | null;
  frequency_mhz?: number | null;
}

export interface PairwiseConsistency {
  status: "GOOD" | "MODERATE" | "POOR" | "INSUFFICIENT_DATA" | string;
  spread_m?: number | null;
  valid_pairs_count: number;
  total_pairs_count: number;
  outlier_count: number;
  centroid_lat?: number | null;
  centroid_lon?: number | null;
  centroid_east_m?: number | null;
  centroid_north_m?: number | null;
  reference_origin?: ReferenceOrigin | null;
  calculation_version: string;
}

export interface BaselineIntersectionsResponse {
  method: string;
  algorithm_version: string;
  coordinate_reference?: string;
  coordinate_version?: string;
  reference_origin?: ReferenceOrigin | null;
  generated_at: string;
  total_pairs: number;
  valid_pairs: number;
  pairs: PairwiseIntersectionItem[];
  consistency: PairwiseConsistency;
}

export interface GetBaselineIntersectionsParams {
  event_id?: string;
  frequency?: number;
  sensor_id?: string;
  quality?: string;
  valid_only?: boolean;
  time_window_sec?: number;
  limit?: number;
}

export const getBaselineIntersections = async (
  params?: GetBaselineIntersectionsParams
): Promise<BaselineIntersectionsResponse> => {
  const response = await api.get<BaselineIntersectionsResponse>(
    "/df-intelligence/intersections",
    { params }
  );
  return response.data;
};

// ── Step 8: Weighted Multi-Sensor AOA Localization Types & API ─────

export interface SensorResidualItem {
  sensor_id: string;
  measured_doa: number;
  predicted_doa: number;
  residual_deg: number;
  doa_std: number;
  weight: number;
  quality: string;
  is_outlier: boolean;
  outlier_reason?: string | null;
  used?: boolean;
  status?: string; // "USED", "OUTLIER_REDUCED", "DOWN_WEIGHTED", "REJECTED", "EXCLUDED"
  normalized_residual?: number | null;
  original_weight?: number | null;
  robust_weight?: number | null;
  effective_weight?: number | null;
  decision?: "USED" | "DOWN_WEIGHTED" | "REJECTED" | "EXCLUDED" | string;
  reason?: string | null;
  iteration?: number | null;
  distance_m?: number | null;
  sensor_east_m?: number | null;
  sensor_north_m?: number | null;
  sensor_up_m?: number | null;
}

export interface PositionQualityDetails {
  label: "EXCELLENT" | "GOOD" | "FAIR" | "POOR" | "INVALID" | string;
  score: number;
  reasons: string[];
}

export interface AOAUncertainty {
  status?: "AVAILABLE" | "UNAVAILABLE" | "POOR_GEOMETRY" | string;
  status_reason?: string | null;
  major_m?: number;
  minor_m?: number;
  semi_major_m: number;
  semi_minor_m: number;
  orientation_deg: number;
  angle_deg?: number;
  confidence_level?: number;
  scaling_factor?: number;
  sigma_major_m?: number;
  sigma_minor_m?: number;
  cep50_m: number;
  condition_number: number;
  gdop?: number | null;
  covariance_enu?: number[][] | null;
  covariance_matrix?: number[][] | null;
  algorithm_version?: string;
}

export interface ExcludedSensorItem {
  sensor_id: string;
  used?: boolean;
  reason?: string;
  measurement_id?: string | number | null;
}

export interface NetworkGeometry {
  sensor_count: number;
  unique_sensor_count: number;
  min_baseline_m: number;
  max_baseline_m: number;
  mean_baseline_m: number;
  spatial_dispersion_m: number;
  spatial_diversity_score: number;
  is_collinear: boolean;
  aspect_ratio: number;
}

export interface LocalizationGeometry {
  angular_spread_deg: number;
  angular_diversity_score: number;
  circular_variance: number;
  condition_number: number;
  minimum_eigenvalue: number;
  maximum_eigenvalue: number;
  determinant: number;
  geometric_dilution?: number | null;
  target_east_m?: number | null;
  target_north_m?: number | null;
}

export interface GeometryResult {
  quality: "EXCELLENT" | "GOOD" | "FAIR" | "WEAK" | "DEGRADED" | "INSUFFICIENT" | "INVALID" | string;
  score: number;
  sensor_count: number;
  usable_sensor_count: number;
  condition_number: number;
  minimum_eigenvalue: number;
  maximum_eigenvalue: number;
  angular_diversity: number;
  spatial_diversity: number;
  diagnostics: string[];
  reasons: string[];
  network_geometry?: NetworkGeometry | null;
  localization_geometry?: LocalizationGeometry | null;
  geometry_algorithm_version?: string;
  geometry_configuration_version?: string;
  evaluated_at?: string | null;
}

export interface AOALocalizationResult {
  id?: string | null;
  event_id?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  estimated_lat?: number | null;
  estimated_lon?: number | null;
  estimated_altitude?: number | null;
  uncertainty_major_m?: number | null;
  uncertainty_minor_m?: number | null;
  uncertainty_orientation_deg?: number | null;
  confidence_level?: number;
  quality?: "EXCELLENT" | "GOOD" | "FAIR" | "POOR" | "INVALID" | string;
  quality_score?: number | null;
  quality_reasons?: string[];
  quality_details?: PositionQualityDetails | null;
  geometry_quality: "GOOD" | "MODERATE" | "POOR" | "ILL_CONDITIONED" | "UNKNOWN" | string;
  geometry?: GeometryResult | null;
  condition_number?: number | null;
  gdop_m?: number | null;
  measurement_quality?: "HIGH" | "MEDIUM" | "LOW" | "INVALID" | string | null;
  coordinate_reference?: string; // "LOCAL_ENU"
  coordinate_version?: string; // "ENU-WGS84-v1"
  reference_origin?: ReferenceOrigin | null;
  estimated_local?: LocalCoordinates | null;
  estimated_wgs84?: GeodeticCoordinates | null;
  estimated_east_m?: number | null;
  estimated_north_m?: number | null;
  estimated_up_m?: number | null;
  method: string; // "ROBUST_WEIGHTED_AOA" | "WEIGHTED_AOA"
  algorithm_version: string; // "AOA-ROBUST-v1"
  sensor_count: number;
  used_sensor_count: number;
  down_weighted_sensor_count?: number;
  rejected_sensor_count?: number;
  cost?: number | null;
  residual_rms_deg?: number | null;
  max_residual_deg?: number | null;
  status: "VALID" | "INSUFFICIENT_DATA" | "POOR_GEOMETRY" | "SOLVER_FAILED" | "NO_CONVERGENCE" | "REFERENCE_FRAME_LIMIT" | "STALE_DATA" | "INVALID_INPUT" | string;
  status_reason?: string | null;
  uncertainty?: AOAUncertainty | null;
  sensors: SensorResidualItem[];
  excluded_sensors?: ExcludedSensorItem[];
  baseline_centroid_lat?: number | null;
  baseline_centroid_lon?: number | null;
  outlier_policy_version?: string;
  initial_solution?: Record<string, any> | null;
  final_solution?: Record<string, any> | null;
  initial_lat?: number | null;
  initial_lon?: number | null;
  initial_cost?: number | null;
  final_cost?: number | null;
  initial_residual_rms_deg?: number | null;
  final_residual_rms_deg?: number | null;
  sensor_diagnostics?: any[] | null;
  created_at?: string | null;
}

export interface GetAOALocalizationParams {
  event_id?: string;
  frequency?: number;
  time_window_sec?: number;
  confidence_level?: number;
  limit?: number;
}

export const getAOALocalization = async (
  params?: GetAOALocalizationParams
): Promise<AOALocalizationResult> => {
  const response = await api.get<AOALocalizationResult>(
    "/df-intelligence/localization",
    { params }
  );
  return response.data;
};

export const getAOALocalizationByEvent = async (
  eventId: string,
  params?: GetAOALocalizationParams
): Promise<AOALocalizationResult> => {
  const response = await api.get<AOALocalizationResult>(
    `/df-intelligence/localization/${encodeURIComponent(eventId)}`,
    { params }
  );
  return response.data;
};


// ── Step 12: TDOA Timing & Difference Engine Types ───────────────────────────

export interface TDOAPairwiseItem {
  pair_id: string;
  receiver_id: string;
  reference_receiver_id: string;
  raw_receiver_timestamp?: string | null;
  raw_reference_timestamp?: string | null;
  corrected_receiver_timestamp?: string | null;
  corrected_reference_timestamp?: string | null;
  raw_receiver_timestamp_ns?: number | null;
  raw_reference_timestamp_ns?: number | null;
  corrected_receiver_timestamp_ns?: number | null;
  corrected_reference_timestamp_ns?: number | null;
  tdoa_seconds: number;
  tdoa_nanoseconds: number;
  formatted_tdoa: string;
  clock_uncertainty_seconds: number;
  measurement_uncertainty_seconds: number;
  receiver_clock_offset_ns?: number;
  reference_clock_offset_ns?: number;
  receiver_clock_uncertainty_ns?: number;
  reference_clock_uncertainty_ns?: number;
  combined_clock_uncertainty_ns?: number;
  sync?: {
    receiver_status?: string;
    reference_status?: string;
    receiver_quality?: string;
    reference_quality?: string;
    receiver_clock_offset_ns?: number;
    reference_clock_offset_ns?: number;
    combined_clock_uncertainty_ns?: number;
    [key: string]: any;
  };
  baseline_distance_m?: number | null;
  physical_bound_seconds?: number | null;
  physical_bound_exceeded: boolean;
  quality_score: number;
  quality_class: "EXCELLENT" | "GOOD" | "FAIR" | "WEAK" | "INVALID" | "UNSUPPORTED" | string;
  validation_status: "VALID" | "DEGRADED" | "INVALID" | "REJECTED" | string;
  decision: "USED" | "DOWN_WEIGHTED" | "REJECTED" | "EXCLUDED" | string;
  reason_codes: string[];
  is_consistent: boolean;
  consistency_residual_sec?: number | null;
}

export interface ReceiverClockSyncInfo {
  receiver_id: string;
  raw_arrival_timestamp?: string | null;
  raw_arrival_timestamp_ns?: number | null;
  corrected_arrival_timestamp?: string | null;
  corrected_arrival_timestamp_ns?: number | null;
  clock_offset_ns: number;
  clock_offset_sec: number;
  clock_uncertainty_ns?: number | null;
  clock_uncertainty_sec?: number | null;
  sync_status: "SYNCED" | "DEGRADED" | "UNSYNCED" | "UNKNOWN" | "STALE" | "INVALID" | string;
  sync_quality: "EXCELLENT" | "GOOD" | "FAIR" | "WEAK" | "INVALID" | "UNKNOWN" | string;
  sync_quality_score: number;
  sync_source: string;
  sync_reference: string;
  sync_age_sec?: number | null;
  sync_timestamp?: string | null;
  valid_from?: string | null;
  valid_until?: string | null;
  timestamp_source: string;
  timestamp_resolution: string;
  tdoa_eligibility: "ELIGIBLE" | "DEGRADED" | "EXCLUDED" | string;
  exclusion_reason?: string | null;
  reason_codes: string[];
}

export interface TDOATimingSummary {
  reference_receiver_id?: string | null;
  timestamp_source?: string | null;
  timestamp_resolution?: string | null;
  clock_sync_status?: "SYNCED" | "DEGRADED" | "UNSYNCED" | "UNKNOWN" | "INVALID" | "STALE" | string | null;
  clock_reference?: string | null;
  receiver_count: number;
  independent_tdoa_count: number;
  average_quality_score: number;
}

export interface TDOAConsistencyCheck {
  receiver_a: string;
  receiver_b: string;
  reference_receiver: string;
  tdoa_a_ref_sec: number;
  tdoa_b_ref_sec: number;
  derived_tdoa_ba_sec: number;
  closure_residual_sec: number;
  is_consistent: boolean;
}

export interface TDOADiagnosticItem {
  level: "INFO" | "WARNING" | "ERROR" | string;
  reason?: string | null;
  receiver_id?: string | null;
  message?: string | null;
}

export interface TDOAResponse {
  event_id?: string | null;
  reference_receiver_id?: string | null;
  status: "VALID" | "PARTIAL" | "INVALID" | "INSUFFICIENT_RECEIVERS" | string;
  status_reason: string;
  tdoa: TDOAPairwiseItem[];
  timing: TDOATimingSummary;
  consistency_checks: TDOAConsistencyCheck[];
  diagnostics: TDOADiagnosticItem[];
  valid_receivers: number;
  excluded_receivers: number;
  receivers?: ReceiverClockSyncInfo[];
  synchronized_receivers_count?: number;
  excluded_receivers_count?: number;
  timing_quality?: string;
  algorithm_version: string;
  configuration_version: string;
  created_at?: string | null;
}

export interface DFTimingMeasurementRead {
  id: string;
  event_id: string;
  reference_receiver_id: string;
  receiver_id: string;
  raw_reference_timestamp?: string | null;
  raw_receiver_timestamp?: string | null;
  corrected_reference_timestamp?: string | null;
  corrected_receiver_timestamp?: string | null;
  tdoa_seconds: number;
  tdoa_nanoseconds: number;
  clock_uncertainty_seconds: number;
  measurement_uncertainty_seconds: number;
  quality_score: number;
  quality_class: string;
  validation_status: string;
  reason_codes: string[];
  baseline_distance_m?: number | null;
  algorithm_version: string;
  configuration_version: string;
  created_at?: string | null;
}

export interface ReceiverClockSyncRead {
  id: string;
  receiver_id: string;
  sync_source: string;
  sync_reference: string;
  clock_offset_ns: number;
  clock_offset_sec: number;
  clock_uncertainty_ns?: number | null;
  clock_uncertainty_sec?: number | null;
  sync_status: string;
  sync_quality: string;
  sync_quality_score: number;
  sync_timestamp: string;
  valid_from: string;
  valid_until?: string | null;
  timestamp_source: string;
  timestamp_resolution: string;
  is_active: boolean;
  algorithm_version: string;
  configuration_version: string;
  created_at: string;
  updated_at: string;
}

export interface ReceiverClockSyncCreate {
  receiver_id: string;
  sync_source?: string;
  sync_reference?: string;
  clock_offset_ns: number;
  clock_uncertainty_ns?: number | null;
  sync_status?: string;
  sync_timestamp?: string | null;
  valid_from?: string | null;
  valid_until?: string | null;
  timestamp_source?: string;
  timestamp_resolution?: string;
  is_active?: boolean;
}

export interface GetTDOAParams {
  event_id?: string;
  frequency?: number;
  time_window_sec?: number;
  reference_receiver_id?: string;
  persist?: boolean;
  limit?: number;
}

export const getLiveTDOA = async (
  params?: GetTDOAParams
): Promise<TDOAResponse> => {
  const response = await api.get<TDOAResponse>(
    "/df-intelligence/tdoa",
    { params }
  );
  return response.data;
};

export const getEventTDOA = async (
  eventId: string,
  params?: GetTDOAParams
): Promise<TDOAResponse> => {
  const response = await api.get<TDOAResponse>(
    `/df-intelligence/events/${encodeURIComponent(eventId)}/tdoa`,
    { params }
  );
  return response.data;
};

export const getTDOAHistory = async (params?: {
  event_id?: string;
  reference_receiver_id?: string;
  receiver_id?: string;
  limit?: number;
  offset?: number;
}): Promise<DFTimingMeasurementRead[]> => {
  const response = await api.get<DFTimingMeasurementRead[]>(
    "/df-intelligence/tdoa/history",
    { params }
  );
  return response.data;
};

export const getClockSyncRecords = async (receiverId?: string): Promise<ReceiverClockSyncRead[]> => {
  const response = await api.get<ReceiverClockSyncRead[]>("/df-intelligence/clock-sync", {
    params: receiverId ? { receiver_id: receiverId } : undefined,
  });
  return response.data;
};

export const getReceiverClockSync = async (receiverId: string): Promise<ReceiverClockSyncRead> => {
  const response = await api.get<ReceiverClockSyncRead>(
    `/df-intelligence/receivers/${encodeURIComponent(receiverId)}/clock-sync`
  );
  return response.data;
};

export const getReceiverClockSyncHistory = async (
  receiverId: string,
  limit: number = 50
): Promise<ReceiverClockSyncRead[]> => {
  const response = await api.get<ReceiverClockSyncRead[]>(
    `/df-intelligence/receivers/${encodeURIComponent(receiverId)}/clock-sync/history`,
    { params: { limit } }
  );
  return response.data;
};

export const createReceiverClockSync = async (
  receiverId: string,
  data: ReceiverClockSyncCreate
): Promise<ReceiverClockSyncRead> => {
  const response = await api.post<ReceiverClockSyncRead>(
    `/df-intelligence/receivers/${encodeURIComponent(receiverId)}/clock-sync`,
    data
  );
  return response.data;
};


// ==============================================================================
// Step 14: Common RF Event Identity & Multi-Receiver Correlation
// ==============================================================================

export type DFEventStatus = "CANDIDATE" | "CONFIRMED" | "PARTIAL" | "AMBIGUOUS" | "CLOSED" | "INVALID";
export type DFCorrelationQuality = "EXCELLENT" | "GOOD" | "FAIR" | "LOW" | "POOR" | "INVALID";

export interface DFEventRecord {
  id: string;
  event_id: string;
  status: DFEventStatus;
  first_observation_time: string;
  last_observation_time: string;
  event_duration_ns?: number | null;
  reference_frequency_mhz: number;
  bandwidth_khz?: number | null;
  signal_id?: string | null;
  modulation_type?: string | null;
  participating_receivers: string[];
  receiver_count: number;
  correlation_score: number;
  correlation_quality: DFCorrelationQuality;
  correlation_reasons: string[];
  is_ambiguous: boolean;
  is_closed: boolean;
  close_reason?: string | null;
  reassignment_count: number;
  metadata_json?: Record<string, any>;
  algorithm_version: string;
  created_at: string;
  updated_at: string;
}

export interface DFEventListResponse {
  items: DFEventRecord[];
  total: number;
  limit: number;
  offset: number;
}

export interface DFEventObservationItem {
  id: string;
  receiver_id: string;
  timestamp: string;
  frequency_mhz?: number | null;
  bandwidth_khz?: number | null;
  power_dbm?: number | null;
  snr_db?: number | null;
  doa_deg?: number | null;
  calibrated_doa?: number | null;
  quality_score?: number | null;
  event_correlation_score?: number | null;
  event_correlation_quality?: string | null;
}

export interface DFEventReassignmentRecord {
  id: string;
  observation_id: string;
  source_event_id?: string | null;
  target_event_id: string;
  reason: string;
  performed_by: string;
  created_at: string;
}

export interface DFEventDetailResponse {
  event: DFEventRecord;
  observations: DFEventObservationItem[];
  reassignments: DFEventReassignmentRecord[];
}

export interface DFEventCorrelationRequest {
  receiver_id: string;
  timestamp: string;
  frequency_mhz: number;
  timestamp_ns?: number | null;
  bandwidth_khz?: number | null;
  signal_id?: string | null;
  receiver_event_id?: string | null;
  modulation_type?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  altitude?: number;
  reading_id?: string | null;
  quality_score?: number | null;
  auto_create?: boolean;
  raw_payload?: Record<string, any>;
}

export interface DFEventCorrelationResponse {
  event_id: string;
  status: DFEventStatus;
  correlation_score: number;
  correlation_quality: DFCorrelationQuality;
  is_match: boolean;
  is_ambiguous: boolean;
  reason_codes: string[];
  participating_receivers: string[];
  receiver_count: number;
  event: DFEventRecord;
}

export interface DFEventReassignRequest {
  observation_id: string;
  target_event_id: string;
  reason: string;
  performed_by?: string;
}

export const getDFEvents = async (params?: {
  status?: string;
  frequency_min_mhz?: number;
  frequency_max_mhz?: number;
  signal_id?: string;
  start_time?: string;
  end_time?: string;
  min_receivers?: number;
  limit?: number;
  offset?: number;
}): Promise<DFEventListResponse> => {
  const response = await api.get<DFEventListResponse>("/df-intelligence/events", { params });
  return response.data;
};

export const getDFEventDetail = async (eventId: string): Promise<DFEventDetailResponse> => {
  const response = await api.get<DFEventDetailResponse>(`/df-intelligence/events/${encodeURIComponent(eventId)}`);
  return response.data;
};

export const correlateDFEvent = async (data: DFEventCorrelationRequest): Promise<DFEventCorrelationResponse> => {
  const response = await api.post<DFEventCorrelationResponse>("/df-intelligence/events/correlate", data);
  return response.data;
};

export const closeDFEvent = async (eventId: string, reason?: string): Promise<DFEventRecord> => {
  const response = await api.post<DFEventRecord>(`/df-intelligence/events/${encodeURIComponent(eventId)}/close`, {
    reason: reason || "TIME_WINDOW_ELAPSED",
  });
  return response.data;
};

export const reassignDFEventObservation = async (
  eventId: string,
  data: DFEventReassignRequest
): Promise<DFEventDetailResponse> => {
  const response = await api.post<DFEventDetailResponse>(
    `/df-intelligence/events/${encodeURIComponent(eventId)}/reassign`,
    data
  );
  return response.data;
};

// ── Step 15: AOA + TDOA Fusion Engine Types & API ───────────────────────────

export type DFFusionMode = "FUSED" | "AOA_ONLY" | "TDOA_ONLY" | "INSUFFICIENT" | "INVALID";
export type DFConsistencyStatus =
  | "CONSISTENT"
  | "SLIGHT_DISCREPANCY"
  | "DISCREPANCY_WARNING"
  | "SEVERE_CONFLICT"
  | "NOT_APPLICABLE";

export interface DFFusionContributionItem {
  aoa_measurements_used: number;
  aoa_downweighted: number;
  aoa_rejected: number;
  tdoa_measurements_used: number;
  tdoa_downweighted: number;
  tdoa_rejected: number;
}

export interface DFConsistencyItem {
  difference_m: number | null;
  status: DFConsistencyStatus;
  threshold_warning_m: number;
  threshold_conflict_m: number;
  aoa_uncertainty_major_m?: number | null;
  tdoa_uncertainty_major_m?: number | null;
  notes?: string | null;
}

export interface DFAOAIndependentResult {
  latitude: number | null;
  longitude: number | null;
  altitude?: number;
  status: string;
  residual_rms_deg: number | null;
  used_sensors_count: number;
  quality: string;
  uncertainty?: {
    status?: string;
    major_m?: number;
    minor_m?: number;
    orientation_deg?: number;
    cep50_m?: number;
    condition_number?: number;
    covariance_matrix?: number[][];
  } | null;
}

export interface DFTDOAIndependentResult {
  latitude: number | null;
  longitude: number | null;
  altitude?: number;
  status: string;
  residual_rms_sec: number | null;
  used_receivers_count: number;
  quality: string;
  uncertainty?: {
    status?: string;
    major_m?: number;
    minor_m?: number;
    orientation_deg?: number;
    cep50_m?: number;
    condition_number?: number;
    covariance_matrix?: number[][];
  } | null;
}

export interface DFFusedResultItem {
  latitude: number | null;
  longitude: number | null;
  altitude?: number;
  east_m?: number | null;
  north_m?: number | null;
  status: string;
  iteration_count: number;
  final_cost: number;
  uncertainty?: {
    status?: string;
    major_m?: number;
    minor_m?: number;
    orientation_deg?: number;
    scaling_factor?: number;
    confidence_level?: number;
    cep50_m?: number;
    condition_number?: number;
    covariance_matrix?: number[][];
  } | null;
}

export interface DFFusionDiagnosticsItem {
  measurement_type: string;
  identifier: string;
  measured_value: number;
  predicted_value: number;
  residual: number;
  residual_normalized: number;
  uncertainty: number;
  original_weight: number;
  robust_weight: number;
  effective_weight: number;
  decision: string;
  reason?: string | null;
}

export interface DFFusionLocalizationResponse {
  event_id: string;
  mode: DFFusionMode;
  fusion_status: string;
  aoa: DFAOAIndependentResult;
  tdoa: DFTDOAIndependentResult;
  consistency: DFConsistencyItem;
  fused: DFFusedResultItem;
  quality: {
    level: string;
    score: number;
    reasons: string[];
    factors?: Record<string, any>;
  };
  diagnostics: {
    origin: {
      latitude: number;
      longitude: number;
      altitude: number;
      reference_strategy: string;
      sensor_count: number;
    };
    aoa: DFFusionDiagnosticsItem[];
    tdoa: DFFusionDiagnosticsItem[];
    normalized_aoa_cost: number;
    normalized_tdoa_cost: number;
    total_cost: number;
    aoa_dof: number;
    tdoa_dof: number;
    total_dof: number;
  };
  contribution: DFFusionContributionItem;
  algorithm_version: string;
  configuration_version: string;
  created_at?: string | null;
}

export interface DFFusionSolveRequest {
  event_id?: string;
}

export const getEventLocalization = async (eventId: string): Promise<DFFusionLocalizationResponse> => {
  const response = await api.get<DFFusionLocalizationResponse>(
    `/df-intelligence/events/${encodeURIComponent(eventId)}/localization`
  );
  return response.data;
};

export const solveEventLocalization = async (
  eventId: string,
  data?: DFFusionSolveRequest
): Promise<DFFusionLocalizationResponse> => {
  const response = await api.post<DFFusionLocalizationResponse>(
    `/df-intelligence/events/${encodeURIComponent(eventId)}/localization/solve`,
    data || {}
  );
  return response.data;
};

// ── Step 16: Track Manager Interfaces & API ─────────────────────────────────

export interface DFTrackPosition {
  latitude: number;
  longitude: number;
  altitude: number;
  east_m?: number | null;
  north_m?: number | null;
}

export interface DFTrackVelocity {
  east_mps?: number | null;
  north_mps?: number | null;
  speed_mps?: number | null;
  course_deg?: number | null;
  status: string;
}

export interface DFTrackQuality {
  score: number;
  level: string;
  reasons: string[];
}

export interface DFTrackRecord {
  id: string;
  track_id: string;
  status: 'TENTATIVE' | 'CONFIRMED' | 'COASTING' | 'LOST' | 'CLOSED' | string;
  current_position: DFTrackPosition;
  previous_position?: DFTrackPosition | null;
  velocity: DFTrackVelocity;
  position_uncertainty?: {
    semi_major_m?: number;
    semi_minor_m?: number;
    ellipse_angle_deg?: number;
    cep50_m?: number;
    covariance_matrix?: number[][];
  } | null;
  velocity_uncertainty?: {
    speed_std_mps?: number;
    course_std_deg?: number;
    covariance_matrix?: number[][];
  } | null;
  track_quality: DFTrackQuality;
  update_count: number;
  missed_update_count: number;
  consecutive_updates: number;
  filter_type: string;
  filter_version: string;
  last_localization_id?: string | null;
  last_event_id?: string | null;
  first_observation_at: string;
  last_update_at: string;
  created_at: string;
  algorithm_version: string;
}

export interface DFTrackHistoryRecord {
  id: string;
  track_id: string;
  timestamp: string;
  measured_position?: {
    latitude: number;
    longitude: number;
    east_m?: number;
    north_m?: number;
  } | null;
  filtered_position: {
    latitude: number;
    longitude: number;
    east_m?: number;
    north_m?: number;
  };
  predicted_position?: {
    latitude: number;
    longitude: number;
    east_m?: number;
    north_m?: number;
  } | null;
  velocity: DFTrackVelocity;
  position_uncertainty?: Record<string, any> | null;
  velocity_uncertainty?: Record<string, any> | null;
  measurement_type: string;
  innovation_distance_m?: number | null;
  mahalanobis_distance?: number | null;
  association_score?: number | null;
  track_quality: DFTrackQuality;
  localization_id?: string | null;
  event_id?: string | null;
  created_at: string;
}

export interface DFTrackListResponse {
  total: number;
  items: DFTrackRecord[];
}

export interface DFTrackHistoryResponse {
  track_id: string;
  total: number;
  items: DFTrackHistoryRecord[];
}

export interface DFTrackFilterParams {
  status?: string;
  quality_level?: string;
  limit?: number;
  offset?: number;
}

export const getDFTracks = async (params?: DFTrackFilterParams): Promise<DFTrackListResponse> => {
  const response = await api.get<DFTrackListResponse>('/df-intelligence/tracks', { params });
  return response.data;
};

export const getActiveDFTracks = async (): Promise<DFTrackRecord[]> => {
  const response = await api.get<DFTrackRecord[]>('/df-intelligence/tracks/active');
  return response.data;
};

export const getDFTrack = async (trackId: string): Promise<DFTrackRecord> => {
  const response = await api.get<DFTrackRecord>(`/df-intelligence/tracks/${encodeURIComponent(trackId)}`);
  return response.data;
};

export const getDFTrackHistory = async (trackId: string, limit = 200): Promise<DFTrackHistoryResponse> => {
  const response = await api.get<DFTrackHistoryResponse>(
    `/df-intelligence/tracks/${encodeURIComponent(trackId)}/history`,
    { params: { limit } }
  );
  return response.data;
};

export const getDFTrackDiagnostics = async (trackId: string): Promise<Record<string, any>> => {
  const response = await api.get<Record<string, any>>(
    `/df-intelligence/tracks/${encodeURIComponent(trackId)}/diagnostics`
  );
  return response.data;
};

export const processLocalizationTrack = async (payload: Record<string, any>): Promise<DFTrackRecord> => {
  const response = await api.post<DFTrackRecord>('/df-intelligence/tracks/process-localization', payload);
  return response.data;
};

export const closeDFTrack = async (trackId: string, reason = 'OPERATOR_CLOSED'): Promise<DFTrackRecord> => {
  const response = await api.post<DFTrackRecord>(
    `/df-intelligence/tracks/${encodeURIComponent(trackId)}/close`,
    null,
    { params: { reason } }
  );
  return response.data;
};

export const runDFTrackMaintenance = async (targetTime?: string): Promise<Record<string, any>> => {
  const response = await api.post<Record<string, any>>(
    '/df-intelligence/tracks/maintenance',
    null,
    { params: targetTime ? { target_time: targetTime } : undefined }
  );
  return response.data;
};

// ── Step 17: Production-Grade DF Target Location Estimate & Diagnostic Summary ──

export interface DFTargetUncertaintySummary {
  status: "VALID" | "DEGRADED" | "UNAVAILABLE" | string;
  major_axis_m?: number | null;
  minor_axis_m?: number | null;
  orientation_deg?: number | null;
  area_m2?: number | null;
  cep50_m?: number | null;
  covariance_matrix?: number[][] | null;
}

export interface DFTargetGeometrySummary {
  quality: string;
  score?: number | null;
  spatial_diversity: string;
  observability: string;
  conditioning: string;
  condition_number?: number | null;
  gdop?: number | null;
  details?: Record<string, any>;
}

export interface DFTargetLocalizationSummary {
  status: "VALID" | "DEGRADED" | "UNAVAILABLE" | string;
  latitude?: number | null;
  longitude?: number | null;
  altitude?: number | null;
  method: "AOA + TDOA FUSION" | "AOA ONLY" | "TDOA ONLY" | "INSUFFICIENT" | "INVALID" | "UNKNOWN" | string;
  raw_method: string;
  sensors_used: number;
  sensors_available: number;
  aoa_sensors_used: number;
  aoa_sensors_available: number;
  tdoa_receivers_used: number;
  tdoa_receivers_available: number;
  geometry_quality: string;
  geometry_score?: number | null;
  geometry_details: DFTargetGeometrySummary;
  doa_quality: string;
  doa_quality_score?: number | null;
  position_uncertainty: DFTargetUncertaintySummary;
  status_reason?: string | null;
  algorithm_version?: string | null;
}

export interface DFTargetTrackSummary {
  track_id?: string | null;
  status: "ACTIVE" | "COASTING" | "LOST" | "CLOSED" | "UNAVAILABLE" | string;
  raw_status?: string | null;
  quality: string;
  quality_score?: number | null;
  speed_mps?: number | null;
  course_deg?: number | null;
  filtered_latitude?: number | null;
  filtered_longitude?: number | null;
  last_update_at?: string | null;
  consecutive_updates: number;
}

export interface DFDiagnosticPairItem {
  pair_id: string;
  sensor_a: string;
  sensor_b: string;
  latitude?: number | null;
  longitude?: number | null;
  bearing_a?: number | null;
  bearing_b?: number | null;
  status: string;
  quality?: string | null;
  is_outlier: boolean;
  reason?: string | null;
  residual_deg?: number | null;
}

export interface DFDiagnosticConsistency {
  status: string;
  dispersion_m?: number | null;
  valid_pairs_count: number;
  total_pairs_count: number;
}

export interface DFBearingItem {
  sensor_id: string;
  system_id: string;
  latitude?: number | null;
  longitude?: number | null;
  altitude?: number;
  bearing_deg?: number | null;
  raw_doa?: number | null;
  calibrated_doa?: number | null;
  calibration_applied: boolean;
  calibration_version?: string | null;
  calibration_status?: string | null;
  quality: string;
  quality_score: number;
  status: "READY" | "SENSOR_COORDINATES_UNAVAILABLE" | "DOA_UNAVAILABLE" | "CALIBRATION_UNAVAILABLE" | "USED" | "EXCLUDED" | string;
  decision: string;
  reason?: string | null;
  measurement_id?: string | null;
  event_id?: string | null;
  timestamp?: string | null;
  // Signal telemetry fields (backend may include these on bearing items)
  doa_std_deg?: number | null;
  frequency_hz?: number | null;
  bandwidth_hz?: number | null;
  power_dbm?: number | null;
  snr_db?: number | null;
  snr?: number | null;
}

export interface DFHeatmapGridPoint {
  latitude: number;
  longitude: number;
  score: number;
  cost: number;
}

export interface DFHeatmapBounds {
  min_latitude: number;
  max_latitude: number;
  min_longitude: number;
  max_longitude: number;
}

export interface DFHeatmapBestRegion {
  latitude: number;
  longitude: number;
  score: number;
  min_cost: number;
}

export interface DFHeatmapData {
  status: "AVAILABLE" | "UNAVAILABLE" | string;
  method: string;
  algorithm_version: string;
  reason?: string | null;
  input_sensors: number;
  valid_measurements: number;
  center_latitude?: number | null;
  center_longitude?: number | null;
  span_meters: number;
  grid_dimension: number;
  bounds?: DFHeatmapBounds | null;
  best_region?: DFHeatmapBestRegion | null;
  points: DFHeatmapGridPoint[];
}

export interface DFTargetSummaryResponse {
  event_id?: string | null;
  timestamp: string;
  is_stale: boolean;
  localization: DFTargetLocalizationSummary;
  track: DFTargetTrackSummary;
  pairwise_intersections: DFDiagnosticPairItem[];
  pairwise_consistency: DFDiagnosticConsistency;
  bearings?: DFBearingItem[];
  aoa?: Record<string, any> | null;
  tdoa?: Record<string, any> | null;
  fusion?: Record<string, any> | null;
  heatmap?: DFHeatmapData | null;
}

export const getTargetSummary = async (eventId?: string | null): Promise<DFTargetSummaryResponse> => {
  const url = eventId
    ? `/df-intelligence/events/${encodeURIComponent(eventId)}/target-summary`
    : '/df-intelligence/target-summary';
  const response = await api.get<DFTargetSummaryResponse>(url);
  return response.data;
};


