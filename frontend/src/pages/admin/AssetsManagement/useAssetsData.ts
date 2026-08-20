import { useState, useMemo } from "react";
import {
  createAsset,
  createJammerProfile,
  deleteAsset,
  getAssets,
  getJammerProfiles,
  updateAsset,
  updateJammerProfile,
  type AssetRecord,
  type JammerProfileRecord,
} from "../../../api/assets";

import {
  createDirectionFinderProfile,
  getDirectionFinderProfiles,
  updateDirectionFinderProfile,
  type DirectionFinderProfileRecord,
} from "../../../api/directionFinders";

import { getVehicles, updateVehicle, type VehicleListRecord } from "../../../api/vehicles";

import {
  createElectricFenceProfile,
  getElectricFenceProfiles,
  updateElectricFenceProfile,
  type ElectricFenceProfileRecord,
} from "../../../api/electricFences";

import { mapProfilesByAssetId, kmInputToMeters, type AssetTypeOption } from "../assetsManagementUtils";

export function useAssetsData() {
  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Raw profile caches
  const [directionFinderProfiles, setDirectionFinderProfiles] = useState<DirectionFinderProfileRecord[]>([]);
  const [jammerProfiles, setJammerProfiles] = useState<JammerProfileRecord[]>([]);
  const [electricFenceProfiles, setElectricFenceProfiles] = useState<ElectricFenceProfileRecord[]>([]);
  const [vehicleProfiles, setVehicleProfiles] = useState<VehicleListRecord[]>([]);

  // Computed lookups mappings
  const directionFinderProfileByAssetId = useMemo(
    () => mapProfilesByAssetId(directionFinderProfiles),
    [directionFinderProfiles],
  );

  const jammerProfileByAssetId = useMemo(
    () => mapProfilesByAssetId(jammerProfiles),
    [jammerProfiles],
  );

  const vehicleProfileByAssetId = useMemo(
    () => mapProfilesByAssetId(vehicleProfiles),
    [vehicleProfiles],
  );

  const electricFenceProfileByAssetId = useMemo(
    () => mapProfilesByAssetId(electricFenceProfiles),
    [electricFenceProfiles],
  );

  const loadAssets = async () => {
    try {
      setLoading(true);
      setError(null);
      const [
        assetsResponse,
        directionFinderProfilesResponse,
        jammerProfilesResponse,
        electricFenceProfilesResponse,
        vehiclesResponse,
      ] = await Promise.all([
        getAssets(),
        getDirectionFinderProfiles(),
        getJammerProfiles(),
        getElectricFenceProfiles(),
        getVehicles(),
      ]);
      setAssets(assetsResponse.data);
      setDirectionFinderProfiles(directionFinderProfilesResponse.data);
      setJammerProfiles(jammerProfilesResponse.data);
      setElectricFenceProfiles(electricFenceProfilesResponse.data);
      setVehicleProfiles(vehiclesResponse.data);
    } catch {
      setError("Failed to load assets.");
    } finally {
      setLoading(false);
    }
  };

  // ============================================================
  // executeCreateAsset
  // ============================================================
  const executeCreateAsset = async (
    assetType: AssetTypeOption,
    commonFields: {
      name: string;
      latitude: string;
      longitude: string;
      rangeM: string;
    },
    assetSpecificPayload: any
  ) => {
    setError(null);
    setSuccess(null);

    const isDirectionFinderSelected = assetType === "DIRECTION_FINDER";
    const isJammerSelected = assetType === "JAMMER";
    const isC2Selected = assetType === "C2_NODE";
    const isVehicleSelected = assetType === "VEHICLE";
    const isRadarSelected = assetType === "RADAR";
    const isSignalAnalyzerSelected = assetType === "SIGNAL_ANALYZER";
    const isElectricFenceSelected = assetType === "ELECTRIC_FENCE";
    const isPidsSelected = assetType === "PIDS_NODE";

    /* ============================================================
     // VEHICLE — Create Asset API Logic
     // ============================================================ */
    if (isVehicleSelected) {
      const { default: api } = await import("../../../api/axios");
      await api.post("/vehicles/", {
        name: commonFields.name.trim(),
        type: assetSpecificPayload.vehicleSubType,
        latitude: commonFields.latitude ? Number(commonFields.latitude) : null,
        longitude: commonFields.longitude ? Number(commonFields.longitude) : null,
        device_code: assetSpecificPayload.vehicleNumber.trim(),
        vehicle_number: assetSpecificPayload.vehicleNumber.trim(),
        vehicle_type: assetSpecificPayload.vehicleSubType,
        manufacturer: assetSpecificPayload.vehicleManufacturer.trim() || null,
        model: assetSpecificPayload.vehicleModel.trim() || null,
        fuel_type: assetSpecificPayload.vehicleFuelType.trim() || null,
        crew_capacity: assetSpecificPayload.vehicleCrew ? Number(assetSpecificPayload.vehicleCrew) : null,
        max_speed: assetSpecificPayload.vehicleMaxSpeed ? Number(assetSpecificPayload.vehicleMaxSpeed) : null,
        imei_number: assetSpecificPayload.vehicleImei.trim() || null,
        sim_number: assetSpecificPayload.vehicleSim.trim() || null,
      });
      return;
    }

    /* ============================================================
     // RADAR / C2 / DIRECTION FINDER / JAMMER / ELECTRIC FENCE / SIGNAL ANALYZER / PIDS — Create Asset API Logic
     // ============================================================ */
    const assetPayload = {
      name: commonFields.name.trim(),
      type: assetType,
      status: isSignalAnalyzerSelected
        ? assetSpecificPayload.signalAnalyzerStatus
        : isC2Selected || isRadarSelected
          ? assetSpecificPayload.c2Status
          : "ACTIVE",
      latitude: Number(commonFields.latitude),
      longitude: Number(commonFields.longitude),
      height_m: isC2Selected || isRadarSelected ? Number(assetSpecificPayload.heightM) : undefined,
      range_m: isSignalAnalyzerSelected || isElectricFenceSelected ? undefined : kmInputToMeters(commonFields.rangeM),
      bearing_deg: isC2Selected || isRadarSelected ? Number(assetSpecificPayload.bearingDeg) : undefined,
      fov_deg: isC2Selected || isRadarSelected ? Number(assetSpecificPayload.fovDeg) : undefined,
      // ============================================================
      // SIGNAL ANALYZER — Asset Configuration
      // ============================================================
      signal_source: undefined,
      frequency: undefined,
      ip_address: isSignalAnalyzerSelected
        ? assetSpecificPayload.ipAddress
        : isPidsSelected
          ? assetSpecificPayload.pidsIpAddress
          : undefined,
      port: isSignalAnalyzerSelected
        ? Number(assetSpecificPayload.port)
        : isPidsSelected
          ? 849 + Number(assetSpecificPayload.pidsUnitId)
          : undefined,
      operator_id: undefined,
    };

    const createdAsset = await createAsset(assetPayload);

    /* ============================================================
     // DIRECTION FINDER — Create Asset API Logic
     // ============================================================ */
    if (isDirectionFinderSelected) {
      try {
        await createDirectionFinderProfile({
          asset_id: createdAsset.data.id,
          manufacturer: assetSpecificPayload.dfManufacturer.trim() || null,
          network_node_id: assetSpecificPayload.dfNetworkNodeId.trim() || null,
          primary_ipv4: assetSpecificPayload.dfIpv4,
          port: assetSpecificPayload.dfPort ? Number(assetSpecificPayload.dfPort) : null,
          model_number: assetSpecificPayload.dfModelNumber.trim() || null,
          serial_number: assetSpecificPayload.dfSerialNumber.trim() || null,
          platform_class: assetSpecificPayload.dfPlatformClass.trim() || null,
          mobility_class: assetSpecificPayload.dfMobilityClass.trim() || null,
          mission_domain: assetSpecificPayload.dfMissionDomain.trim() || null,
          lifecycle_state: "ACTIVE_SERVICE",
          antenna_array_type: assetSpecificPayload.dfAntennaArrayType.trim() || null,
          rf_min_mhz: Number(assetSpecificPayload.dfRfMinMhz),
          rf_max_mhz: Number(assetSpecificPayload.dfRfMaxMhz),
          security_classification: assetSpecificPayload.dfSecurityClassification.trim() || null,
          antenna_polarization_support: [],
          df_methods_supported: [],
          lever_arm_offset_m: {},
          transport_protocols: [],
          message_protocols: [],
          data_format_profiles: [],
          geodetic_datum: "WGS84",
          altitude_reference: "MSL",
          secure_boot_enabled: true,
        });
      } catch (err) {
        await deleteAsset(createdAsset.data.id);
        throw new Error("Failed to add direction finder configuration.");
      }
    }

    /* ============================================================
     // PIDS NODE — Create Asset API Logic
     // ============================================================ */
    else if (isPidsSelected && assetSpecificPayload.pidsExcelFile) {
      try {
        const { default: api } = await import("../../../api/axios");
        const formData = new FormData();
        formData.append("file", assetSpecificPayload.pidsExcelFile);
        await api.post(
          `/api/pids/map-config/upload?asset_id=${createdAsset.data.id}`,
          formData,
          {
            headers: {
              "Content-Type": "multipart/form-data",
            },
          }
        );
      } catch (err) {
        await deleteAsset(createdAsset.data.id);
        throw new Error("Failed to upload PIDS excel configuration.");
      }
    }

    /* ============================================================
     // JAMMER — Create Asset API Logic
     // ============================================================ */
    else if (isJammerSelected) {
      try {
        await createJammerProfile({
          asset_id: createdAsset.data.id,
          manufacturer: assetSpecificPayload.jammerManufacturer.trim(),
          model_number: assetSpecificPayload.jammerModelNumber.trim(),
          serial_number: assetSpecificPayload.jammerSerialNumber.trim(),
          jammer_subtype: assetSpecificPayload.jammerSubtype.trim(),
          mission_domain: assetSpecificPayload.jammerMissionDomain.trim(),
          platform_type: assetSpecificPayload.jammerPlatformType.trim(),
          ip_address: assetSpecificPayload.jammerIpAddress.trim(),
          port: Number(assetSpecificPayload.jammerPort),
          rf_coverage_min_mhz: Number(assetSpecificPayload.jammerRfMinMhz),
          rf_coverage_max_mhz: Number(assetSpecificPayload.jammerRfMaxMhz),
          security_classification: assetSpecificPayload.jammerSecurityClassification.trim(),
        });
      } catch (err) {
        await deleteAsset(createdAsset.data.id);
        throw new Error("Failed to add jammer configuration.");
      }
    }

    /* ============================================================
     // ELECTRIC FENCE — Create Asset API Logic
     // ============================================================ */
    else if (isElectricFenceSelected) {
      try {
        await createElectricFenceProfile({
          asset_id: createdAsset.data.id,
          ip_address: assetSpecificPayload.electricFenceIpAddress.trim(),
          port: Number(assetSpecificPayload.electricFencePort),
          firmware_version:
            assetSpecificPayload.electricFenceFirmware === "old" ||
            assetSpecificPayload.electricFenceFirmware === "new"
              ? assetSpecificPayload.electricFenceFirmware
              : undefined,
        });
      } catch (err) {
        await deleteAsset(createdAsset.data.id);
        throw new Error("Failed to add electric fence configuration.");
      }
    }
  };

  // ============================================================
  // executeUpdateAsset
  // ============================================================
  const executeUpdateAsset = async (
    assetId: string,
    assetType: AssetTypeOption,
    commonFields: {
      editingName: string;
      editingLatitude: string;
      editingLongitude: string;
      editingRangeM: string;
    },
    assetSpecificPayload: any
  ) => {
    setError(null);
    setSuccess(null);

    const isDirectionFinderSelected = assetType === "DIRECTION_FINDER";
    const isJammerSelected = assetType === "JAMMER";
    const isC2Selected = assetType === "C2_NODE";
    const isVehicleSelected = assetType === "VEHICLE";
    const isRadarSelected = assetType === "RADAR";
    const isSignalAnalyzerSelected = assetType === "SIGNAL_ANALYZER";
    const isElectricFenceSelected = assetType === "ELECTRIC_FENCE";
    const isPidsSelected = assetType === "PIDS_NODE";

    /* ============================================================
     // VEHICLE — Update Asset API Logic
     // ============================================================ */
    if (isVehicleSelected) {
      await updateVehicle(assetId, {
        name: commonFields.editingName.trim(),
        type: assetSpecificPayload.editVehicleSubType,
        latitude: commonFields.editingLatitude ? Number(commonFields.editingLatitude) : null,
        longitude: commonFields.editingLongitude ? Number(commonFields.editingLongitude) : null,
        vehicle_number: assetSpecificPayload.editVehicleNumber.trim() || null,
        vehicle_type: assetSpecificPayload.editVehicleSubType,
        manufacturer: assetSpecificPayload.editVehicleManufacturer.trim() || null,
        model: assetSpecificPayload.editVehicleModel.trim() || null,
        fuel_type: assetSpecificPayload.editVehicleFuelType.trim() || null,
        crew_capacity: assetSpecificPayload.editVehicleCrew ? Number(assetSpecificPayload.editVehicleCrew) : null,
        max_speed: assetSpecificPayload.editVehicleMaxSpeed ? Number(assetSpecificPayload.editVehicleMaxSpeed) : null,
        imei_number: assetSpecificPayload.editVehicleImei.trim() || null,
        sim_number: assetSpecificPayload.editVehicleSim.trim() || null,
      });
      return;
    }

    /* ============================================================
     // RADAR / C2 / DIRECTION FINDER / JAMMER / ELECTRIC FENCE / SIGNAL ANALYZER / PIDS — Update Asset API Logic
     // ============================================================ */
    await updateAsset(assetId, {
      name: commonFields.editingName.trim(),
      type: assetType,
      status: isC2Selected || isRadarSelected || isPidsSelected ? assetSpecificPayload.editingC2Status : "ACTIVE",
      latitude: isPidsSelected ? Number(commonFields.editingLatitude) || 0 : Number(commonFields.editingLatitude),
      longitude: isPidsSelected ? Number(commonFields.editingLongitude) || 0 : Number(commonFields.editingLongitude),
      height_m: isC2Selected || isRadarSelected ? Number(assetSpecificPayload.editingHeightM) : undefined,
      range_m: isSignalAnalyzerSelected || isPidsSelected || isElectricFenceSelected ? undefined : kmInputToMeters(commonFields.editingRangeM),
      bearing_deg: isC2Selected || isRadarSelected ? Number(assetSpecificPayload.editingBearingDeg) : undefined,
      fov_deg: isC2Selected || isRadarSelected ? Number(assetSpecificPayload.editingFovDeg) : undefined,
      // ============================================================
      // SIGNAL ANALYZER — Update Configuration
      // ============================================================
      ip_address: isSignalAnalyzerSelected
        ? assetSpecificPayload.ipAddress
        : isPidsSelected
          ? assetSpecificPayload.editingPidsIpAddress
          : undefined,
      port: isSignalAnalyzerSelected
        ? (assetSpecificPayload.port ? Number(assetSpecificPayload.port) : undefined)
        : isPidsSelected
          ? 849 + Number(assetSpecificPayload.editingPidsUnitId)
          : undefined,
    });

    /* ============================================================
     // PIDS NODE — Update Asset API Logic
     // ============================================================ */
    if (isPidsSelected && assetSpecificPayload.editingPidsExcelFile) {
      try {
        const { default: api } = await import("../../../api/axios");
        const formData = new FormData();
        formData.append("file", assetSpecificPayload.editingPidsExcelFile);
        await api.post(`/api/pids/map-config/upload?asset_id=${assetId}`, formData, {
          headers: {
            "Content-Type": "multipart/form-data",
          },
        });
      } catch (err) {
        throw new Error("Failed to upload updated PIDS excel configuration.");
      }
    }

    /* ============================================================
     // DIRECTION FINDER — Update Asset API Logic
     // ============================================================ */
    else if (isDirectionFinderSelected) {
      const existingProfile = directionFinderProfileByAssetId[assetId];
      const dfPayload = {
        manufacturer: assetSpecificPayload.editingDfManufacturer.trim() || null,
        network_node_id: assetSpecificPayload.editingdfNetworkNodeId.trim() || null,
        primary_ipv4: assetSpecificPayload.editingdfIpv4,
        port: assetSpecificPayload.editdfPort ? Number(assetSpecificPayload.editdfPort) : null,
        model_number: assetSpecificPayload.editingDfModelNumber.trim() || null,
        serial_number: assetSpecificPayload.editingDfSerialNumber.trim() || null,
        platform_class: assetSpecificPayload.editingDfPlatformClass.trim() || null,
        mobility_class: assetSpecificPayload.editingDfMobilityClass.trim() || null,
        mission_domain: assetSpecificPayload.editingDfMissionDomain.trim() || null,
        antenna_array_type: assetSpecificPayload.editingDfAntennaArrayType.trim() || null,
        rf_min_mhz: Number(assetSpecificPayload.editingDfRfMinMhz),
        rf_max_mhz: Number(assetSpecificPayload.editingDfRfMaxMhz),
        security_classification: assetSpecificPayload.editingDfSecurityClassification.trim() || null,
      };

      if (existingProfile) {
        await updateDirectionFinderProfile(existingProfile.id, dfPayload);
      } else {
        await createDirectionFinderProfile({
          asset_id: assetId,
          ...dfPayload,
          lifecycle_state: "ACTIVE_SERVICE",
          antenna_polarization_support: [],
          df_methods_supported: [],
          lever_arm_offset_m: {},
          transport_protocols: [],
          message_protocols: [],
          data_format_profiles: [],
          geodetic_datum: "WGS84",
          altitude_reference: "MSL",
          secure_boot_enabled: true,
        });
      }
    }

    /* ============================================================
     // JAMMER — Update Asset API Logic
     // ============================================================ */
    else if (isJammerSelected) {
      const existingProfile = jammerProfileByAssetId[assetId];
      const jammerPayload = {
        manufacturer: assetSpecificPayload.editingJammerManufacturer.trim(),
        model_number: assetSpecificPayload.editingJammerModelNumber.trim(),
        serial_number: assetSpecificPayload.editingJammerSerialNumber.trim(),
        jammer_subtype: assetSpecificPayload.editingJammerSubtype.trim(),
        mission_domain: assetSpecificPayload.editingJammerMissionDomain.trim(),
        platform_type: assetSpecificPayload.editingJammerPlatformType.trim(),
        ip_address: assetSpecificPayload.editingJammerIpAddress.trim(),
        port: Number(assetSpecificPayload.editingJammerPort),
        rf_coverage_min_mhz: Number(assetSpecificPayload.editingJammerRfMinMhz),
        rf_coverage_max_mhz: Number(assetSpecificPayload.editingJammerRfMaxMhz),
        security_classification: assetSpecificPayload.editingJammerSecurityClassification.trim(),
      };

      if (existingProfile) {
        await updateJammerProfile(existingProfile.id, jammerPayload);
      } else {
        await createJammerProfile({
          asset_id: assetId,
          ...jammerPayload,
        });
      }
    }

    else if (isElectricFenceSelected) {
      const existingProfile = electricFenceProfileByAssetId[assetId];
      const electricFencePayload = {
        ip_address: assetSpecificPayload.editingElectricFenceIpAddress.trim(),
        port: Number(assetSpecificPayload.editingElectricFencePort),
        firmware_version:
          assetSpecificPayload.editingElectricFenceFirmware === "old" ||
          assetSpecificPayload.editingElectricFenceFirmware === "new"
            ? assetSpecificPayload.editingElectricFenceFirmware
            : undefined,
      };

      if (existingProfile) {
        await updateElectricFenceProfile(existingProfile.id, electricFencePayload);
      } else {
        await createElectricFenceProfile({
          asset_id: assetId,
          ...electricFencePayload,
        });
      }
    }
  };

  // ============================================================
  // executeDeleteAsset
  // ============================================================
  const executeDeleteAsset = async (assetId: string) => {
    setError(null);
    setSuccess(null);
    await deleteAsset(assetId);
  };

  return {
    assets,
    loading,
    error,
    success,
    setError,
    setSuccess,
    directionFinderProfileByAssetId,
    jammerProfileByAssetId,
    electricFenceProfileByAssetId,
    vehicleProfileByAssetId,
    loadAssets,
    executeCreateAsset,
    executeUpdateAsset,
    executeDeleteAsset,
  };
}
