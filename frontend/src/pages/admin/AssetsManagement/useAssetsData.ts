import { useState, useMemo } from "react";
import toast from "react-hot-toast";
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


import {
  createGateway,
  updateGateway,
  deleteGateway,
  getGateways,
  createLight,
  updateLight,
  deleteLight,
  getLights,
  type FloodLightGatewayRecord,
  type FloodLightRecord,
} from "../../../api/floodlight";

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

  const [gateways, setGateways] = useState<FloodLightGatewayRecord[]>([]);
  const [lights, setLights] = useState<FloodLightRecord[]>([]);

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

  //   const sandBoxOptions = useMemo(
  //   () =>
  //     assets
  //       .filter((a) => a.type === "Sand_Box")
  //       .map((a) => ({ id: a.id, name: a.name })),
  //   [assets],
  // );

  // // TODO: replace with real profile fetch once /sand-boxes and /lights endpoints exist
  // const sandBoxProfileByAssetId: Record<string, { ip_address?: string; port?: number; channel_count?: number }> = {};
  // const lightProfileByAssetId: Record<string, { sandbox_asset_id?: string; sandbox_name?: string }> = {};

  const sandBoxOptions = useMemo(
    () =>
      gateways
        .filter((g) => !!g.asset_id)
        .map((g) => ({ id: g.id, name: g.name || `${g.site_id}/${g.gateway_id}` })),
    [gateways],
  );

  const sandBoxGatewayByAssetId = useMemo(() => {
    const map: Record<string, FloodLightGatewayRecord> = {};
    gateways.forEach((g) => {
      if (g.asset_id) map[g.asset_id] = g;
    });
    return map;
  }, [gateways]);

  const lightByAssetId = useMemo(() => {
    const map: Record<string, FloodLightRecord> = {};
    lights.forEach((l) => {
      if (l.asset_id) map[l.asset_id] = l;
    });
    return map;
  }, [lights]);

  const sandBoxProfileByAssetId = useMemo(() => {
    const map: Record<string, { site_id?: string; gateway_id?: string; channel_count?: number }> = {};
    gateways.forEach((g) => {
      if (g.asset_id) map[g.asset_id] = { site_id: g.site_id, gateway_id: g.gateway_id, channel_count: g.channel_count };
    });
    return map;
  }, [gateways]);

  const lightProfileByAssetId = useMemo(() => {
    const map: Record<string, { light_id?: string; sandbox_name?: string; sandbox_asset_id?: string }> = {};
    lights.forEach((l) => {
      if (l.asset_id) {
        const gw = gateways.find((g) => g.id === l.gateway_id);
        // map[l.asset_id] = { light_id: l.light_id, sandbox_name: gw?.name };
        map[l.asset_id] = { light_id: l.light_id, sandbox_name: gw?.name, sandbox_asset_id: gw?.asset_id };
      }
    });
    return map;
  }, [lights, gateways]);

  const loadAssets = async () => {
    try {
      setLoading(true);
      setError(null);
      // const [
      //   assetsResponse,
      //   directionFinderProfilesResponse,
      //   jammerProfilesResponse,
      //   electricFenceProfilesResponse,
      //   vehiclesResponse,
      // ] = await Promise.all([
      //   getAssets(),
      //   getDirectionFinderProfiles(),
      //   getJammerProfiles(),
      //   getElectricFenceProfiles(),
      //   getVehicles(),
      // ]);
      // setAssets(assetsResponse.data);
      // setDirectionFinderProfiles(directionFinderProfilesResponse.data);
      // setJammerProfiles(jammerProfilesResponse.data);
      // setElectricFenceProfiles(electricFenceProfilesResponse.data);
      // setVehicleProfiles(vehiclesResponse.data);
      // const [
      //   assetsResponse,
      //   directionFinderProfilesResponse,
      //   jammerProfilesResponse,
      //   electricFenceProfilesResponse,
      //   vehiclesResponse,
      //   gatewaysResponse,
      //   lightsResponse,
      // ] = await Promise.all([
      //   getAssets(),
      //   getDirectionFinderProfiles(),
      //   getJammerProfiles(),
      //   getElectricFenceProfiles(),
      //   getVehicles(),
      //   getGateways(),
      //   getLights(),
      // ]);
      // setAssets(assetsResponse.data);
      // setDirectionFinderProfiles(directionFinderProfilesResponse.data);
      // setJammerProfiles(jammerProfilesResponse.data);
      // setElectricFenceProfiles(electricFenceProfilesResponse.data);
      // setVehicleProfiles(vehiclesResponse.data);
      // setGateways(gatewaysResponse.data);
      // setLights(lightsResponse);
      const [
        assetsResult,
        directionFinderProfilesResult,
        jammerProfilesResult,
        electricFenceProfilesResult,
        vehiclesResult,
        gatewaysResult,
        lightsResult,
      ] = await Promise.allSettled([
        getAssets(),
        getDirectionFinderProfiles(),
        getJammerProfiles(),
        getElectricFenceProfiles(),
        getVehicles(),
        getGateways(),
        getLights(),
      ]);
      if (assetsResult.status === "fulfilled") setAssets(assetsResult.value.data);
      if (directionFinderProfilesResult.status === "fulfilled") setDirectionFinderProfiles(directionFinderProfilesResult.value.data);
      if (jammerProfilesResult.status === "fulfilled") setJammerProfiles(jammerProfilesResult.value.data);
      if (electricFenceProfilesResult.status === "fulfilled") setElectricFenceProfiles(electricFenceProfilesResult.value.data);
      if (vehiclesResult.status === "fulfilled") setVehicleProfiles(vehiclesResult.value.data);
      if (gatewaysResult.status === "fulfilled") setGateways(gatewaysResult.value);
      if (lightsResult.status === "fulfilled") setLights(lightsResult.value);

      const failures = [assetsResult, directionFinderProfilesResult, jammerProfilesResult, electricFenceProfilesResult, vehiclesResult, gatewaysResult, lightsResult]
        .filter((r) => r.status === "rejected");
      if (failures.length > 0) {
        console.warn("Some asset sources failed to load:", failures);
      }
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
    const isSandBoxSelected = assetType === "SAND_BOX";
    const isLightSelected = assetType === "LIGHT";
    const isApuSelected = assetType === "APU";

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
     // RADAR / C2 / DIRECTION FINDER / JAMMER / ELECTRIC FENCE / SIGNAL ANALYZER / PIDS / APU — Create Asset API Logic
     // ============================================================ */
    const assetPayload = {
      name: commonFields.name.trim(),
      type: assetType,
      icon: assetSpecificPayload.icon || undefined,
      color: assetSpecificPayload.color || null,
      status: isSignalAnalyzerSelected
        ? assetSpecificPayload.signalAnalyzerStatus
        : isC2Selected || isRadarSelected
          ? assetSpecificPayload.c2Status
          : isApuSelected
            ? (assetSpecificPayload.apuStatus || "ACTIVE")
            : "ACTIVE",
      latitude: Number(commonFields.latitude),
      longitude: Number(commonFields.longitude),
      height_m: isC2Selected || isRadarSelected ? Number(assetSpecificPayload.heightM) : undefined,
      range_m: isSignalAnalyzerSelected || isElectricFenceSelected || isPidsSelected || isVehicleSelected ? undefined : kmInputToMeters(commonFields.rangeM),
      circle_range_km: isRadarSelected ? Number(commonFields.rangeM) : undefined,
      bearing_deg: isC2Selected || isRadarSelected ? Number(assetSpecificPayload.bearingDeg) : undefined,
      fov_deg: isC2Selected || isRadarSelected ? Number(assetSpecificPayload.fovDeg) : undefined,
      tcp_port: isRadarSelected && assetSpecificPayload.radarTcpPort ? Number(assetSpecificPayload.radarTcpPort) : undefined,
      // ============================================================
      // SIGNAL ANALYZER / RADAR — Asset Configuration
      // ============================================================
      signal_source: undefined,
      frequency: undefined,
      ip_address: isRadarSelected
        ? assetSpecificPayload.radarIpAddress?.trim() || undefined
        : isSignalAnalyzerSelected
          ? assetSpecificPayload.ipAddress
          : isPidsSelected
            ? assetSpecificPayload.pidsIpAddress
            : undefined,
      port: isSignalAnalyzerSelected
        ? Number(assetSpecificPayload.port)
        : isPidsSelected
          ? Number(assetSpecificPayload.pidsPort)
          : isApuSelected && assetSpecificPayload.apuPort
            ? Number(assetSpecificPayload.apuPort)
            : undefined,
      operator_id: isApuSelected && assetSpecificPayload.apuComAddress
        ? Number(assetSpecificPayload.apuComAddress)
        : undefined,
      device_code: isApuSelected
        ? (assetSpecificPayload.apuConnectionMode === "SERIAL"
          ? (assetSpecificPayload.apuComPort || "COM1")
          : "TCP")
        : undefined,
    };

    const createdAsset = await createAsset(assetPayload as any);

    if (isApuSelected && (assetSpecificPayload.apuStatus || "ACTIVE") === "ACTIVE") {
      try {
        // As on update: the backend connects serial and dual-axis APUs when they are saved;
        // only a single-axis TCP simulator is connected from here, with the new APU's id.
        const { apuApi } = await import("../../../api/apuApi");
        if (assetSpecificPayload.apuConnectionMode === "TCP" && assetSpecificPayload.apuIpAddress) {
          const simUrl = `${assetSpecificPayload.apuIpAddress}:${assetSpecificPayload.apuPort || 5004}`;
          await apuApi.connectSimulator(simUrl, createdAsset.data.id);
          toast.success(`Connected to APU Simulator at ${simUrl}`);
        }
      } catch (e: any) {
        console.warn("[APU] Could not connect automatically upon asset creation:", e);
        const detail = e?.response?.data?.detail?.message || e?.response?.data?.detail || e?.message;
        toast.error(`APU Connection Failed: ${detail || "Check COM Port, Baud Rate and Slave ID"}`);
      }
    }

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
    // else if (isPidsSelected && assetSpecificPayload.pidsExcelFile) {
    //   try {
    //     const { default: api } = await import("../../../api/axios");
    //     const formData = new FormData();
    //     formData.append("file", assetSpecificPayload.pidsExcelFile);
    //     await api.post(
    //       `/api/pids/map-config/upload?asset_id=${createdAsset.data.id}`,
    //       formData,
    //       {
    //         headers: {
    //           "Content-Type": "multipart/form-data",
    //         },
    //       }
    //     );
    //   } catch (err) {
    //     await deleteAsset(createdAsset.data.id);
    //     throw new Error("Failed to upload PIDS excel configuration.");
    //   }
    // }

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

    // /* ============================================================
    //  // SAND BOX — Create Asset API Logic
    //  // TODO: backend/API not ready yet — wire once /sand-boxes endpoint exists
    //  // ============================================================ */
    // else if (isSandBoxSelected) {
    //   // await createSandBoxProfile({
    //   //   asset_id: createdAsset.data.id,
    //   //   ip_address: assetSpecificPayload.sandBoxIpAddress.trim(),
    //   //   port: Number(assetSpecificPayload.sandBoxPort),
    //   //   channel_count: Number(assetSpecificPayload.sandBoxChannelCount),
    //   // });
    // }

    // /* ============================================================
    //  // LIGHT — Create Asset API Logic
    //  // TODO: backend/API not ready yet — wire once /lights endpoint exists
    //  // ============================================================ */
    // else if (isLightSelected) {
    //   // await createLightProfile({
    //   //   asset_id: createdAsset.data.id,
    //   //   sandbox_asset_id: assetSpecificPayload.lightSandboxId,
    //   // });
    // }

    /* ============================================================
     // SAND BOX — Create Asset API Logic
     // ============================================================ */
    else if (isSandBoxSelected) {
      try {
        await createGateway({
          site_id: assetSpecificPayload.sandBoxSiteId.trim(),
          gateway_id: assetSpecificPayload.sandBoxGatewayId.trim(),
          name: createdAsset.data.name,
          asset_id: createdAsset.data.id,
          channel_count: assetSpecificPayload.sandBoxChannelCount ? Number(assetSpecificPayload.sandBoxChannelCount) : undefined,
        });
      } catch (err) {
        await deleteAsset(createdAsset.data.id);
        throw new Error("Failed to add Sand Box configuration.");
      }
    }

    /* ============================================================
     // LIGHT — Create Asset API Logic
     // ============================================================ */
    else if (isLightSelected) {
      try {
        await createLight({
          gateway_id: assetSpecificPayload.lightSandboxId,
          light_id: assetSpecificPayload.lightId.trim(),
          name: createdAsset.data.name,
          asset_id: createdAsset.data.id,
        });
      } catch (err) {
        await deleteAsset(createdAsset.data.id);
        throw new Error("Failed to add Light configuration.");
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
    const isSandBoxSelected = assetType === "SAND_BOX";
    const isLightSelected = assetType === "LIGHT";
    const isApuSelected = assetType === "APU";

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
     // RADAR / C2 / DIRECTION FINDER / JAMMER / ELECTRIC FENCE / SIGNAL ANALYZER / PIDS / APU — Update Asset API Logic
     // ============================================================ */
    const updatedAsset = await updateAsset(assetId, {
      name: commonFields.editingName.trim(),
      type: assetType,
      icon: assetSpecificPayload.editingIcon || undefined,
      color: assetSpecificPayload.editingColor || null,
      status: isC2Selected || isRadarSelected || isPidsSelected
        ? assetSpecificPayload.editingC2Status
        : isApuSelected
          ? (assetSpecificPayload.apuStatus || "ACTIVE")
          : "ACTIVE",
      latitude: Number(commonFields.editingLatitude),
      longitude: Number(commonFields.editingLongitude),
      height_m: isC2Selected || isRadarSelected ? Number(assetSpecificPayload.editingHeightM) : undefined,
      range_m: isSignalAnalyzerSelected || isPidsSelected || isElectricFenceSelected ? undefined : kmInputToMeters(commonFields.editingRangeM),
      circle_range_km: isRadarSelected ? Number(commonFields.editingRangeM) : undefined,
      bearing_deg: isC2Selected || isRadarSelected ? Number(assetSpecificPayload.editingBearingDeg) : undefined,
      fov_deg: isC2Selected || isRadarSelected
        ? Number(assetSpecificPayload.editingFovDeg)
        : isApuSelected && assetSpecificPayload.apuFovDeg !== undefined && assetSpecificPayload.apuFovDeg !== ""
          ? Number(assetSpecificPayload.apuFovDeg) // APU: width of the coverage wedge on the map
          : undefined,
      tcp_port: isRadarSelected && assetSpecificPayload.editingRadarTcpPort ? Number(assetSpecificPayload.editingRadarTcpPort) : undefined,
      // ============================================================
      // SIGNAL ANALYZER / RADAR — Update Configuration
      // ============================================================
      ip_address: isRadarSelected
        ? assetSpecificPayload.editingRadarIpAddress?.trim() || undefined
        : isSignalAnalyzerSelected
          ? assetSpecificPayload.ipAddress
          : isPidsSelected
            ? assetSpecificPayload.editingPidsIpAddress
            : isApuSelected
              ? assetSpecificPayload.apuConnectionMode === "SERIAL"
                ? (null as any) // switched to COM port: clear the stored IP
                : assetSpecificPayload.apuIpAddress?.trim() || undefined
              : undefined,
      // APU (serial): the baud rate lives in signal_source, as when the APU is created.
      signal_source:
        isApuSelected &&
        String(assetSpecificPayload.apuBaudRate ?? "").trim() !== ""
          ? String(assetSpecificPayload.apuBaudRate)
          : undefined,
      port: isSignalAnalyzerSelected
        ? (assetSpecificPayload.port ? Number(assetSpecificPayload.port) : undefined)
        : isPidsSelected
          ? Number(assetSpecificPayload.editingPidsPort)
          : isApuSelected && assetSpecificPayload.apuConnectionMode === "SERIAL"
            ? (null as any)
            : isApuSelected && assetSpecificPayload.apuPort
              ? Number(assetSpecificPayload.apuPort)
              : undefined,
      operator_id: isApuSelected && assetSpecificPayload.apuComAddress
        ? Number(assetSpecificPayload.apuComAddress)
        : undefined,
      // device_code is unique per asset, so only serial APUs store their COM port there
      // (a TCP APU leaves it untouched instead of writing "TCP", which would collide).
      device_code: isApuSelected && assetSpecificPayload.apuConnectionMode === "SERIAL"
        ? (assetSpecificPayload.apuComPort || "COM1")
        : undefined,
    } as any);

    if (isApuSelected) {
      try {
        // The backend already (re)connects an APU when it is saved: dual-axis through the
        // dual-axis manager, single-axis serial through the hardware controller. Calling the
        // single-axis connect from here as well failed for every dual APU (and for serial ones:
        // /apu/connect needs an apu_id and only accepts simulators per APU), which showed a
        // false "APU Connection Failed". Only a single-axis TCP simulator is still connected
        // from the page, now with the APU id.
        const isDualApu = updatedAsset.data.apu_connection_type === "DUAL";
        if (!isDualApu) {
          const { apuApi } = await import("../../../api/apuApi");
          if ((assetSpecificPayload.apuStatus || "ACTIVE") === "ACTIVE") {
            if (assetSpecificPayload.apuConnectionMode === "TCP" && assetSpecificPayload.apuIpAddress) {
              const simUrl = `${assetSpecificPayload.apuIpAddress}:${assetSpecificPayload.apuPort || 5004}`;
              await apuApi.connectSimulator(simUrl, assetId);
              toast.success(`Connected to APU Simulator at ${simUrl}`);
            }
          } else {
            await apuApi.disconnect();
            toast("APU disconnected.");
          }
        }
      } catch (e: any) {
        console.warn("[APU] Could not sync connection upon asset update:", e);
        const detail = e?.response?.data?.detail?.message || e?.response?.data?.detail || e?.message;
        toast.error(`APU Connection Failed: ${detail || "Check COM Port, Baud Rate and Slave ID"}`);
      }
    }

    /* ============================================================
     // PIDS NODE — Update Asset API Logic
     // ============================================================ */
    // if (isPidsSelected && assetSpecificPayload.editingPidsExcelFile) {
    //   try {
    //     const { default: api } = await import("../../../api/axios");
    //     const formData = new FormData();
    //     formData.append("file", assetSpecificPayload.editingPidsExcelFile);
    //     await api.post(`/api/pids/map-config/upload?asset_id=${assetId}`, formData, {
    //       headers: {
    //         "Content-Type": "multipart/form-data",
    //       },
    //     });
    //   } catch (err) {
    //     throw new Error("Failed to upload updated PIDS excel configuration.");
    //   }
    // }

    /* ============================================================
     // DIRECTION FINDER — Update Asset API Logic
     // ============================================================ */
    if (isDirectionFinderSelected) {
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

    // /* ============================================================
    //  // SAND BOX — Update Asset API Logic
    //  // TODO: backend/API not ready yet
    //  // ============================================================ */
    // else if (isSandBoxSelected) {
    //   // wire once backend ready
    // }

    // /* ============================================================
    //  // LIGHT — Update Asset API Logic
    //  // TODO: backend/API not ready yet
    //  // ============================================================ */
    // else if (isLightSelected) {
    //   // wire once backend ready
    // }

    /* ============================================================
     // SAND BOX — Update Asset API Logic
     // ============================================================ */
    // else if (isSandBoxSelected) {
    //   const existingGateway = sandBoxGatewayByAssetId[assetId];
    //   if (existingGateway) {
    //     await updateGateway(existingGateway.id, {
    //       name: editingPayload.name,
    //       site_id: editingPayload.sandBoxSiteId?.trim(),
    //       gateway_id: editingPayload.sandBoxGatewayId?.trim(),
    //     });
    //   } else {
    //     await createGateway({
    //       site_id: editingPayload.sandBoxSiteId.trim(),
    //       gateway_id: editingPayload.sandBoxGatewayId.trim(),
    //       name: editingPayload.name,
    //       asset_id: assetId,
    //     });
    //   }
    // }

    // /* ============================================================
    //  // LIGHT — Update Asset API Logic
    //  // ============================================================ */
    // else if (isLightSelected) {
    //   const existingLight = lightByAssetId[assetId];
    //   if (existingLight) {
    //     await updateLight(existingLight.id, {
    //       name: editingPayload.name,
    //     });
    //   } else {
    //     await createLight({
    //       gateway_id: editingPayload.lightSandboxId,
    //       light_id: editingPayload.lightId.trim(),
    //       name: editingPayload.name,
    //       asset_id: assetId,
    //     });
    //   }
    // }
    else if (isSandBoxSelected) {
      const existingGateway = sandBoxGatewayByAssetId[assetId];
      if (existingGateway) {
        await updateGateway(existingGateway.id, {
          name: commonFields.editingName.trim(),
          site_id: assetSpecificPayload.editingSandBoxSiteId?.trim(),
          gateway_id: assetSpecificPayload.editingSandBoxGatewayId?.trim(),
          channel_count: assetSpecificPayload.editingSandBoxChannelCount ? Number(assetSpecificPayload.editingSandBoxChannelCount) : undefined,
        });
      } else {
        await createGateway({
          site_id: assetSpecificPayload.editingSandBoxSiteId.trim(),
          gateway_id: assetSpecificPayload.editingSandBoxGatewayId.trim(),
          name: commonFields.editingName.trim(),
          asset_id: assetId,
          channel_count: assetSpecificPayload.editingSandBoxChannelCount ? Number(assetSpecificPayload.editingSandBoxChannelCount) : undefined,
        });
      }
    }

    /* ============================================================
     // LIGHT — Update Asset API Logic
     // ============================================================ */
    else if (isLightSelected) {
      const existingLight = lightByAssetId[assetId];
      if (existingLight) {
        await updateLight(existingLight.id, {
          name: commonFields.editingName.trim(),
        });
      } else {
        await createLight({
          gateway_id: assetSpecificPayload.editingLightSandboxId,
          light_id: assetSpecificPayload.editingLightId.trim(),
          name: commonFields.editingName.trim(),
          asset_id: assetId,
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
    // sandBoxOptions,
    // sandBoxProfileByAssetId,
    // lightProfileByAssetId,
    // loadAssets,
    sandBoxOptions,
    sandBoxProfileByAssetId,
    lightProfileByAssetId,
    sandBoxGatewayByAssetId,
    lightByAssetId,
    loadAssets,
    executeCreateAsset,
    executeUpdateAsset,
    executeDeleteAsset,
  };
}
