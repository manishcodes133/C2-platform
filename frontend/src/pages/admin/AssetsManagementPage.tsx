import { SetStateAction, useEffect, useMemo, useRef, useState } from "react";
import AppLayout from "../../components/layout/AppLayout";
import PageContainer from "../../components/layout/PageContainer";
import { useTheme } from "../../context/ThemeContext";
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
} from "../../api/assets";

import toast from "react-hot-toast";
import { GameToast } from "../../components/layout/GameToast";

import {
  createDirectionFinderProfile,
  getDirectionFinderProfiles,
  updateDirectionFinderProfile,
  type DirectionFinderProfileRecord,
} from "../../api/directionFinders";

import { getVehicles, type VehicleListRecord } from "../../api/vehicles";

import {
  createElectricFenceProfile,
  getElectricFenceProfiles,
  updateElectricFenceProfile,
  getElectricFenceStatuses,
  getElectricFencePaths,
  uploadElectricFencePaths,
  addElectricFencePathPoint,
  updateElectricFencePathPoint,
  deleteElectricFencePathPoint,
  createElectricFencePathDirect,
  type ElectricFenceProfileRecord,
  type ElectricFencePathRecord,
  type ElectricFencePathPoint,
} from "../../api/electricFences";

import { Upload, Eye, Pencil, X, Plus, Trash2, Loader2 } from "lucide-react";
import { updateVehicle } from "../../api/vehicles";

import {
  ASSET_TYPE_OPTIONS,
  kmInputToMeters,
  mapProfilesByAssetId,
  metersToKmInput,
  normalizeAssetType,
  type AssetTypeOption,
  validateRequired,
} from "./assetsManagementUtils";

import VMSConfigurationsSection from "./vms/VMSConfigurationsSection";
import CamerasManagementPage from "../../modules/cameras/pages/CamerasManagementPage";
import LocationPicker from "../../components/layout/LocationPicker";

const FloatingInput = ({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: any;
  onChange: (e: any) => void;
  type?: string;
}) => {
  const { theme } = useTheme();

  return (
    <div style={{ position: "relative", width: "100%" }}>
      <label
        style={{
          position: "absolute",
          left: 12,
          top: value ? 4 : "50%",
          fontSize: value ? 10 : 14,
          color: theme.colors.textSecondary,
          transform: value ? "translateY(0)" : "translateY(-50%)",
          transition: "0.2s ease all",
          background: theme.colors.surface,
          padding: "0 4px",
          pointerEvents: "none",
        }}
      >
        {label}
      </label>

      <input
        type={type}
        value={value}
        onChange={onChange}
        style={{
          width: "100%",
          padding: "16px 12px 6px 12px",
          border: `1px solid ${theme.colors.border}`,
          borderRadius: theme.radius.sm,
          background: theme.colors.surface,
          outline: "none",
        }}
      />
    </div>
  );
};

export default function AssetsManagementPage() {
  const { theme } = useTheme();
  const [assetType, setAssetType] = useState<AssetTypeOption>("RADAR");

  const [name, setName] = useState("");

  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [directionFinderProfiles, setDirectionFinderProfiles] = useState<
    DirectionFinderProfileRecord[]
  >([]);
  const [jammerProfiles, setJammerProfiles] = useState<JammerProfileRecord[]>(
    [],
  );

  const [vehicleProfiles, setVehicleProfiles] = useState<VehicleListRecord[]>(
    [],
  );
  const [electricFenceProfiles, setElectricFenceProfiles] = useState<
    ElectricFenceProfileRecord[]
  >([]);
  const [electricFenceStatusByAssetId, setElectricFenceStatusByAssetId] =
    useState<Record<string, any>>({});
  const [fencePathsByAssetId, setFencePathsByAssetId] = useState<
    Record<string, ElectricFencePathRecord>
  >({});
  const [selectedFenceAssetId, setSelectedFenceAssetId] = useState<
    string | null
  >(null);
  const [uploadingPaths, setUploadingPaths] = useState(false);
  const [pathUploadMessage, setPathUploadMessage] = useState<string | null>(
    null,
  );
  const fencePathFileInputRef = useRef<HTMLInputElement>(null);
  const [pathModalOpen, setPathModalOpen] = useState(false);
  const [pathModalMode, setPathModalMode] = useState<"view" | "edit">("view");
  const [pathModalPoints, setPathModalPoints] = useState<
    ElectricFencePathPoint[]
  >([]);
  const [pathModalSaving, setPathModalSaving] = useState<string | null>(null);
  const [pathModalError, setPathModalError] = useState<string | null>(null);
  const [newPointLat, setNewPointLat] = useState("");
  const [newPointLon, setNewPointLon] = useState("");

  const [createPathModalOpen, setCreatePathModalOpen] = useState(false);
  const [createPathSaving, setCreatePathSaving] = useState(false);
  const [createPathError, setCreatePathError] = useState<string | null>(null);
  const [createStartLat, setCreateStartLat] = useState("");
  const [createStartLon, setCreateStartLon] = useState("");
  const [createEndLat, setCreateEndLat] = useState("");
  const [createEndLon, setCreateEndLon] = useState("");
  const [createMidPoints, setCreateMidPoints] = useState<
    { lat: string; lon: string }[]
  >([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const isDirectionFinderSelected = assetType === "DIRECTION_FINDER";
  const isJammerSelected = assetType === "JAMMER";
  const isC2Selected = assetType === "C2_NODE";
  const isVehicleSelected = assetType === "VEHICLE";
  const isRadarSelected = assetType === "RADAR";
  const isSignalAnalyzerSelected = assetType === "SIGNAL_ANALYZER";
  const isElectricFenceSelected = assetType === "ELECTRIC_FENCE";
  const isPidsSelected = assetType === "PIDS_NODE";

  // Signal Analyzer specific fields
  const [signalSource, setSignalSource] = useState("Streamer");
  const [frequency, setFrequency] = useState<number>(0);
  const [ipAddress, setIpAddress] = useState("");
  const [port, setPort] = useState("");
  const [signalAnalyzerStatus, setSignalAnalyzerStatus] = useState("ACTIVE");
  const [operatorId, setOperatorId] = useState("");

  // C2 Node fields
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [c2Status, setC2Status] = useState("ACTIVE");
  const [heightM, setHeightM] = useState("");
  const [rangeM, setRangeM] = useState("");
  const [bearingDeg, setBearingDeg] = useState("");
  const [fovDeg, setFovDeg] = useState("");

  // Electric Fence fields
  const [electricFenceStatus, setElectricFenceStatus] = useState("ACTIVE");
  // const [electricFenceRangeM, setElectricFenceRangeM] = useState("");
  const [electricFenceLatitude, setElectricFenceLatitude] = useState("");
  const [electricFenceLongitude, setElectricFenceLongitude] = useState("");
  const [electricFenceIpAddress, setElectricFenceIpAddress] = useState("");
  const [electricFencePort, setElectricFencePort] = useState("");
  const [electricFenceFirmware, setElectricFenceFirmware] = useState("new");

  // Direction Finder fields
  const [dfManufacturer, setDfManufacturer] = useState("");
  const [dfNetworkNodeId, setdfNetworkNodeId] = useState("");
  const [dfIpv4, setIpv4] = useState("");
  const [dfPort, setdfPort] = useState("");
  const [dfModelNumber, setDfModelNumber] = useState("");
  const [dfSerialNumber, setDfSerialNumber] = useState("");
  const [dfPlatformClass, setDfPlatformClass] = useState("");
  const [dfMobilityClass, setDfMobilityClass] = useState("");
  const [dfMissionDomain, setDfMissionDomain] = useState("");
  const [dfAntennaArrayType, setDfAntennaArrayType] = useState("");
  const [dfRfMinMhz, setDfRfMinMhz] = useState("");
  const [dfRfMaxMhz, setDfRfMaxMhz] = useState("");
  const [dfSecurityClassification, setDfSecurityClassification] = useState("");

  // Jammer fields
  const [jammerManufacturer, setJammerManufacturer] = useState("");
  const [jammerModelNumber, setJammerModelNumber] = useState("");
  const [jammerSerialNumber, setJammerSerialNumber] = useState("");
  const [jammerSubtype, setJammerSubtype] = useState("");
  const [jammerMissionDomain, setJammerMissionDomain] = useState("");
  const [jammerPlatformType, setJammerPlatformType] = useState("");
  const [jammerIpAddress, setJammerIpAddress] = useState("");
  const [jammerPort, setJammerPort] = useState("");
  const [jammerRfMinMhz, setJammerRfMinMhz] = useState("");
  const [jammerRfMaxMhz, setJammerRfMaxMhz] = useState("");
  const [jammerSecurityClassification, setJammerSecurityClassification] =
    useState("");
  const [creating, setCreating] = useState(false);

  // PIDS specific fields
  const [pidsIpAddress, setPidsIpAddress] = useState("");
  const [pidsPort, setPidsPort] = useState("");
  const [pidsUnitId, setPidsUnitId] = useState("");
  const [pidsExcelFile, setPidsExcelFile] = useState<File | null>(null);

  // Vehicle fields
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [vehicleSubType, setVehicleSubType] = useState("VEHICLE_PATROL");
  const [vehicleManufacturer, setVehicleManufacturer] = useState("");
  const [vehicleModel, setVehicleModel] = useState("");
  const [vehicleFuelType, setVehicleFuelType] = useState("");
  const [vehicleCrew, setVehicleCrew] = useState("");
  const [vehicleMaxSpeed, setVehicleMaxSpeed] = useState("");
  const [vehicleImei, setVehicleImei] = useState("");
  const [vehicleSim, setVehicleSim] = useState("");

  const [editVehicleNumber, setEditVehicleNumber] = useState("");
  const [editVehicleSubType, setEditVehicleSubType] = useState("VEHICLE_PATROL");
  const [editVehicleManufacturer, setEditVehicleManufacturer] = useState("");
  const [editVehicleModel, setEditVehicleModel] = useState("");
  const [editVehicleFuelType, setEditVehicleFuelType] = useState("");
  const [editVehicleCrew, setEditVehicleCrew] = useState("");
  const [editVehicleMaxSpeed, setEditVehicleMaxSpeed] = useState("");
  const [editVehicleImei, setEditVehicleImei] = useState("");
  const [editVehicleSim, setEditVehicleSim] = useState("");

  // Edit form fields
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const [editingName, setEditingName] = useState("");
  const [editingLatitude, setEditingLatitude] = useState("");
  const [editingLongitude, setEditingLongitude] = useState("");
  const [editingC2Status, setEditingC2Status] = useState("ACTIVE");
  const [editingHeightM, setEditingHeightM] = useState("");
  const [editingRangeM, setEditingRangeM] = useState("");
  const [editingBearingDeg, setEditingBearingDeg] = useState("");
  const [editingFovDeg, setEditingFovDeg] = useState("");

  const [editingDfManufacturer, setEditingDfManufacturer] = useState("");
  const [editingdfNetworkNodeId, setEditingdfNetworkNodeId] = useState("");
  const [editingdfIpv4, setEditingdfIpv4] = useState("");
  const [editdfPort, setEditingdfPort] = useState("");
  const [editingDfModelNumber, setEditingDfModelNumber] = useState("");
  const [editingDfSerialNumber, setEditingDfSerialNumber] = useState("");
  const [editingDfPlatformClass, setEditingDfPlatformClass] = useState("");
  const [editingDfMobilityClass, setEditingDfMobilityClass] = useState("");
  const [editingDfMissionDomain, setEditingDfMissionDomain] = useState("");
  const [editingDfAntennaArrayType, setEditingDfAntennaArrayType] =
    useState("");
  const [editingDfRfMinMhz, setEditingDfRfMinMhz] = useState("");
  const [editingDfRfMaxMhz, setEditingDfRfMaxMhz] = useState("");
  const [editingDfSecurityClassification, setEditingDfSecurityClassification] =
    useState("");

  const [editingJammerManufacturer, setEditingJammerManufacturer] =
    useState("");
  const [editingJammerModelNumber, setEditingJammerModelNumber] = useState("");
  const [editingJammerSerialNumber, setEditingJammerSerialNumber] =
    useState("");
  const [editingJammerSubtype, setEditingJammerSubtype] = useState("");
  const [editingJammerMissionDomain, setEditingJammerMissionDomain] =
    useState("");
  const [editingJammerPlatformType, setEditingJammerPlatformType] =
    useState("");
  const [editingJammerIpAddress, setEditingJammerIpAddress] = useState("");
  const [editingJammerPort, setEditingJammerPort] = useState("");
  const [editingJammerRfMinMhz, setEditingJammerRfMinMhz] = useState("");
  const [editingJammerRfMaxMhz, setEditingJammerRfMaxMhz] = useState("");
  const [
    editingJammerSecurityClassification,
    setEditingJammerSecurityClassification,
  ] = useState("");

  const [editingElectricFenceIpAddress, setEditingElectricFenceIpAddress] =
    useState("");
  const [editingElectricFencePort, setEditingElectricFencePort] = useState("");
  const [editingElectricFenceFirmware, setEditingElectricFenceFirmware] =
    useState("");

  const [editingPidsIpAddress, setEditingPidsIpAddress] = useState("");
  const [editingPidsPort, setEditingPidsPort] = useState("");
  const [editingPidsUnitId, setEditingPidsUnitId] = useState("");
  const [editingPidsExcelFile, setEditingPidsExcelFile] = useState<File | null>(
    null,
  );

  const [savingAssetId, setSavingAssetId] = useState<string | null>(null);
  const [deletingAssetId, setDeletingAssetId] = useState<string | null>(null);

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

  useEffect(() => {
    loadAssets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadFenceMapData();
    const interval = setInterval(loadFenceMapData, 5000);
    return () => clearInterval(interval);
  }, []);

  const loadFenceMapData = async () => {
    try {
      const [statusRes, pathsRes] = await Promise.all([
        getElectricFenceStatuses(),
        getElectricFencePaths(),
      ]);
      setElectricFenceStatusByAssetId(
        Object.fromEntries(statusRes.data.map((s: any) => [s.asset_id, s])),
      );
      setFencePathsByAssetId(
        Object.fromEntries(pathsRes.data.map((p: any) => [p.asset_id, p])),
      );
    } catch {
      // fetch fail ho toh map data bas na dikhe, baaki page kaam karta rahe
    }
  };

  const openPathModal = (mode: "view" | "edit") => {
    if (!selectedFenceAssetId) return;
    const record = fencePathsByAssetId[selectedFenceAssetId];
    setPathModalPoints(record?.ordered_points ?? []);
    setPathModalMode(mode);
    setPathModalError(null);
    setNewPointLat("");
    setNewPointLon("");
    setPathModalOpen(true);
  };

  const closePathModal = () => {
    setPathModalOpen(false);
    setPathModalError(null);
  };

  const handleUpdatePathPoint = async (
    pointId: string,
    lat: number,
    lon: number,
  ) => {
    if (!selectedFenceAssetId) return;
    try {
      setPathModalSaving(pointId);
      setPathModalError(null);
      const res = await updateElectricFencePathPoint(
        selectedFenceAssetId,
        pointId,
        lat,
        lon,
      );
      setPathModalPoints(res.data.ordered_points);
      await loadFenceMapData();
    } catch (err: any) {
      setPathModalError(
        err?.response?.data?.detail || "Failed to update point.",
      );
    } finally {
      setPathModalSaving(null);
    }
  };

  const handleDeletePathPoint = async (pointId: string) => {
    if (!selectedFenceAssetId) return;
    const confirmed = window.confirm("Remove this point from the fence path?");
    if (!confirmed) return;
    try {
      setPathModalSaving(pointId);
      setPathModalError(null);
      const res = await deleteElectricFencePathPoint(
        selectedFenceAssetId,
        pointId,
      );
      setPathModalPoints(res.data.ordered_points);
      await loadFenceMapData();
    } catch (err: any) {
      setPathModalError(
        err?.response?.data?.detail || "Failed to delete point.",
      );
    } finally {
      setPathModalSaving(null);
    }
  };

  const handleAddPathPoint = async () => {
    if (!selectedFenceAssetId) return;
    const lat = Number(newPointLat);
    const lon = Number(newPointLon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      setPathModalError("Enter valid latitude and longitude.");
      return;
    }
    try {
      setPathModalSaving("new");
      setPathModalError(null);
      const res = await addElectricFencePathPoint(
        selectedFenceAssetId,
        lat,
        lon,
      );
      setPathModalPoints(res.data.ordered_points);
      setNewPointLat("");
      setNewPointLon("");
      await loadFenceMapData();
    } catch (err: any) {
      setPathModalError(err?.response?.data?.detail || "Failed to add point.");
    } finally {
      setPathModalSaving(null);
    }
  };

  const handleFencePathFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploadingPaths(true);
      setPathUploadMessage(null);
      const res = await uploadElectricFencePaths(file);
      const { matched, unmatched } = res.data;
      setPathUploadMessage(
        `Synced: ${matched.length} matched` +
          (unmatched.length
            ? `, ${unmatched.length} unmatched (${unmatched.join(", ")})`
            : ""),
      );
      await loadFenceMapData();
    } catch (err: any) {
      setPathUploadMessage(
        err?.response?.data?.detail || "Failed to upload fence paths.",
      );
    } finally {
      setUploadingPaths(false);
      if (fencePathFileInputRef.current)
        fencePathFileInputRef.current.value = "";
    }
  };

  const openCreatePathModal = () => {
    setCreateStartLat("");
    setCreateStartLon("");
    setCreateEndLat("");
    setCreateEndLon("");
    setCreateMidPoints([]);
    setCreatePathError(null);
    setCreatePathModalOpen(true);
  };

  const closeCreatePathModal = () => {
    setCreatePathModalOpen(false);
    setCreatePathError(null);
  };

  const handleAddMidPointRow = () => {
    setCreateMidPoints((prev) => [...prev, { lat: "", lon: "" }]);
  };

  const handleRemoveMidPointRow = (index: number) => {
    setCreateMidPoints((prev) => prev.filter((_, i) => i !== index));
  };

  const handleMidPointChange = (
    index: number,
    field: "lat" | "lon",
    value: string,
  ) => {
    setCreateMidPoints((prev) =>
      prev.map((p, i) => (i === index ? { ...p, [field]: value } : p)),
    );
  };

  const handleCreatePath = async () => {
    if (!selectedFenceAssetId) return;

    const sLat = Number(createStartLat);
    const sLon = Number(createStartLon);
    const eLat = Number(createEndLat);
    const eLon = Number(createEndLon);

    if (
      !Number.isFinite(sLat) ||
      !Number.isFinite(sLon) ||
      !Number.isFinite(eLat) ||
      !Number.isFinite(eLon)
    ) {
      setCreatePathError("Enter valid Start and End latitude/longitude.");
      return;
    }

    const mids: [number, number][] = [];
    for (const p of createMidPoints) {
      const lat = Number(p.lat);
      const lon = Number(p.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        setCreatePathError(
          "All mid-points must have valid latitude/longitude, or remove the empty row.",
        );
        return;
      }
      mids.push([lat, lon]);
    }

    try {
      setCreatePathSaving(true);
      setCreatePathError(null);
      await createElectricFencePathDirect(
        selectedFenceAssetId,
        sLat,
        sLon,
        eLat,
        eLon,
        mids,
      );
      await loadFenceMapData();
      setCreatePathModalOpen(false);
    } catch (err: any) {
      setCreatePathError(
        err?.response?.data?.detail || "Failed to create fence path.",
      );
    } finally {
      setCreatePathSaving(false);
    }
  };

  const filteredAssets = useMemo(
    () =>
      assets.filter((asset) => normalizeAssetType(asset.type) === assetType),
    [assets, assetType],
  );

  const fenceMapAssets = useMemo(
    () =>
      filteredAssets.map((a) => ({
        id: a.id,
        name: a.name,
        type: "FENCE",
        status: electricFenceStatusByAssetId[a.id] ? "online" : "offline",
        latitude: a.latitude,
        longitude: a.longitude,
      })),
    [filteredAssets, electricFenceStatusByAssetId],
  );

  const fenceMapPaths = useMemo(() => {
    return filteredAssets
      .map((a) => {
        const record = fencePathsByAssetId[a.id];
        if (
          !record ||
          !record.ordered_points ||
          record.ordered_points.length < 2
        )
          return null;
        const status = electricFenceStatusByAssetId[a.id];
        const state: "armed" | "disarmed" | "alarm" | "offline" = !status
          ? "offline"
          : status.intr === 1
            ? "alarm"
            : status.fence === 1
              ? "armed"
              : "disarmed";
        return {
          assetId: a.id,
          positions: record.ordered_points.map(
            (p: any) => [p.lat, p.lon] as [number, number],
          ),
          state,
        };
      })
      .filter(
        (
          x,
        ): x is {
          assetId: string;
          positions: [number, number][];
          state: "armed" | "disarmed" | "alarm" | "offline";
        } => x !== null,
      );
  }, [filteredAssets, fencePathsByAssetId, electricFenceStatusByAssetId]);

  const selectedFenceFocusLocation = useMemo(() => {
    const asset = filteredAssets.find((a) => a.id === selectedFenceAssetId);
    if (!asset || !asset.latitude || !asset.longitude) return null;
    return { lat: asset.latitude, lng: asset.longitude, zoom: 16 };
  }, [filteredAssets, selectedFenceAssetId]);

  const clearCreateForm = () => {
    setName("");
    setLatitude("");
    setLongitude("");
    setC2Status("ACTIVE");
    setHeightM("");
    setRangeM("");
    setBearingDeg("");
    setFovDeg("");

    setSignalSource("Streamer");
    setFrequency(0);
    setIpAddress("");
    setPort("");
    setSignalAnalyzerStatus("ACTIVE");
    setOperatorId("");

    setElectricFenceStatus("ACTIVE");
    // setElectricFenceRangeM("");
    setElectricFenceIpAddress("");
    setElectricFencePort("");
    setElectricFenceFirmware("new");

    setDfManufacturer("");
    setdfNetworkNodeId("");
    setIpv4("");
    setdfPort("");
    setDfModelNumber("");
    setDfSerialNumber("");
    setDfPlatformClass("");
    setDfMobilityClass("");
    setDfMissionDomain("");
    setDfAntennaArrayType("");
    setDfRfMinMhz("");
    setDfRfMaxMhz("");
    setDfSecurityClassification("");

    setJammerManufacturer("");
    setJammerModelNumber("");
    setJammerSerialNumber("");
    setJammerSubtype("");
    setJammerMissionDomain("");
    setJammerPlatformType("");
    setJammerIpAddress("");
    setJammerPort("");
    setJammerRfMinMhz("");
    setJammerRfMaxMhz("");
    setJammerSecurityClassification("");

    setPidsIpAddress("");
    setPidsPort("");
    setPidsUnitId("");
    setPidsExcelFile(null);

    setVehicleNumber("");
    setVehicleSubType("VEHICLE_PATROL");
    setVehicleManufacturer("");
    setVehicleModel("");
    setVehicleFuelType("");
    setVehicleCrew("");
    setVehicleMaxSpeed("");
    setVehicleImei("");
    setVehicleSim("");
  };

  const openAddModal = () => {
    clearCreateForm();
    setError(null);
    setIsAddModalOpen(true);
  };

  const closeAddModal = () => {
    if (creating) return;

    setIsAddModalOpen(false);
    setError(null);
  };

  const handleCreateAsset = async () => {
    /* ============================================================
     FIELD-LEVEL VALIDATION
     ============================================================ */

    const errors: Record<string, string> = {};

    const required = (field: string, value: unknown, message: string) => {
      if (
        value === null ||
        value === undefined ||
        String(value).trim() === ""
      ) {
        errors[field] = message;
      }
    };

    const requiredNumber = (field: string, value: unknown, message: string) => {
      if (
        value === null ||
        value === undefined ||
        String(value).trim() === ""
      ) {
        errors[field] = message;
        return;
      }

      const parsed = Number(value);

      if (!Number.isFinite(parsed)) {
        errors[field] = message;
      }
    };

    /* ============================================================
     COMMON FIELDS
     ============================================================ */

    required("name", name, "Name is required.");

    /*
     * PIDS does not require latitude / longitude
     * according to the existing functionality.
     */
    if (!isPidsSelected) {
      requiredNumber("latitude", latitude, "Latitude is required.");

      requiredNumber("longitude", longitude, "Longitude is required.");
    }

    /*
     * Circle Range is required unless:
     * - Radar
     * - PIDS
     * - Signal Analyzer
     *
     * This preserves your existing logic.
     */
    if (!isRadarSelected && !isPidsSelected && !isSignalAnalyzerSelected && !isElectricFenceSelected) {
      requiredNumber("rangeM", rangeM, "Circle Range (km) is required.");
    }

    /* ============================================================
     DIRECTION FINDER
     ============================================================ */

    if (isDirectionFinderSelected) {
      required(
        "dfNetworkNodeId",
        dfNetworkNodeId,
        "Network Node ID is required.",
      );

      required("dfIpv4", dfIpv4, "IP Address is required.");

      required("dfPort", dfPort, "Port is required.");

      requiredNumber("dfRfMinMhz", dfRfMinMhz, "RF Min MHz is required.");

      requiredNumber("dfRfMaxMhz", dfRfMaxMhz, "RF Max MHz is required.");
    }

    /* ============================================================
     JAMMER
     ============================================================ */

    if (isJammerSelected) {
      required(
        "jammerManufacturer",
        jammerManufacturer,
        "Manufacturer is required.",
      );

      required(
        "jammerModelNumber",
        jammerModelNumber,
        "Model Number is required.",
      );

      required(
        "jammerSerialNumber",
        jammerSerialNumber,
        "Serial Number is required.",
      );

      required("jammerSubtype", jammerSubtype, "Jammer Subtype is required.");

      required(
        "jammerMissionDomain",
        jammerMissionDomain,
        "Mission Domain is required.",
      );

      required(
        "jammerPlatformType",
        jammerPlatformType,
        "Platform Type is required.",
      );

      required("jammerIpAddress", jammerIpAddress, "IP Address is required.");

      required("jammerPort", jammerPort, "Port is required.");

      requiredNumber(
        "jammerRfMinMhz",
        jammerRfMinMhz,
        "RF Min MHz is required.",
      );

      requiredNumber(
        "jammerRfMaxMhz",
        jammerRfMaxMhz,
        "RF Max MHz is required.",
      );

      required(
        "jammerSecurityClassification",
        jammerSecurityClassification,
        "Security Classification is required.",
      );
    }

    /* ============================================================
     ELECTRIC FENCE
     ============================================================ */

    if (isElectricFenceSelected) {
      required(
        "electricFenceIpAddress",
        electricFenceIpAddress,
        "IP Address is required.",
      );

      required("electricFencePort", electricFencePort, "Port is required.");
    }

    /* ============================================================
     RADAR / C2
     ============================================================ */

    if (isC2Selected || isRadarSelected) {
      requiredNumber("heightM", heightM, "Height is required.");

      requiredNumber("bearingDeg", bearingDeg, "Bearing is required.");

      requiredNumber("fovDeg", fovDeg, "FOV is required.");
    }

    /* ============================================================
     SIGNAL ANALYZER
     ============================================================ */

    if (isSignalAnalyzerSelected) {
      required("signalSource", signalSource, "Signal Source is required.");

      if (
        frequency === null ||
        frequency === undefined ||
        !Number.isFinite(Number(frequency)) ||
        Number(frequency) <= 0
      ) {
        errors.frequency = "Frequency must be greater than 0.";
      }

      required("ipAddress", ipAddress, "IP Address is required.");

      required("port", port, "Port is required.");

      if (port !== null && port !== undefined && String(port).trim() !== "") {
        const parsedPort = Number(port);

        if (!Number.isFinite(parsedPort) || parsedPort <= 0) {
          errors.port = "Port must be a valid number.";
        }
      }

      required("operatorId", operatorId, "Operator ID is required.");

      required(
        "signalAnalyzerStatus",
        signalAnalyzerStatus,
        "Status is required.",
      );
    }

    /* ============================================================
     PIDS
     ============================================================ */

    if (isPidsSelected) {
      required("pidsIpAddress", pidsIpAddress, "IP Address is required.");

      required("pidsUnitId", pidsUnitId, "Unit ID is required.");

      if (
        pidsUnitId !== null &&
        pidsUnitId !== undefined &&
        String(pidsUnitId).trim() !== ""
      ) {
        const unitId = Number(pidsUnitId);

        if (!Number.isInteger(unitId) || unitId < 1 || unitId > 10) {
          errors.pidsUnitId = "Unit ID must be between 1 and 10.";
        }
      }

      if (!pidsExcelFile) {
        errors.pidsExcelFile = "Map Configuration (Excel) is required.";
      }
    }

    /* ============================================================
     VEHICLE
     ============================================================ */

    if (isVehicleSelected) {
      required("vehicleNumber", vehicleNumber, "Vehicle Number is required.");
    }

    /* ============================================================
     APPLY FIELD ERRORS
     ============================================================ */

    setFieldErrors(errors);

    /*
     * Stop submission if ANY required field is missing.
     */
    if (Object.keys(errors).length > 0) {
      setError("Please fill all required fields.");
      return;
    }

    /* ============================================================
     CREATE ASSET
     ============================================================ */

    try {
      setCreating(true);
      setError(null);
      setSuccess(null);

      /* ============================================================
       VEHICLE
       ============================================================ */

      if (isVehicleSelected) {
        const { default: api } = await import("../../api/axios");

        await api.post("/vehicles/", {
          name: name.trim(),

          type: vehicleSubType,

          latitude: latitude ? Number(latitude) : null,

          longitude: longitude ? Number(longitude) : null,

          device_code: vehicleNumber.trim(),

          vehicle_number: vehicleNumber.trim(),

          vehicle_type: vehicleSubType,

          manufacturer: vehicleManufacturer.trim() || null,

          model: vehicleModel.trim() || null,

          fuel_type: vehicleFuelType.trim() || null,

          crew_capacity: vehicleCrew ? Number(vehicleCrew) : null,

          max_speed: vehicleMaxSpeed ? Number(vehicleMaxSpeed) : null,

          imei_number: vehicleImei.trim() || null,

          sim_number: vehicleSim.trim() || null,
        });

        toast.success("Vehicle added successfully.");

        clearCreateForm();

        setFieldErrors({});

        setIsAddModalOpen(false);

        await loadAssets();

        return;
      }

      /* ============================================================
       NORMAL ASSET PAYLOAD
       ============================================================ */

      const assetPayload = {
        name: name.trim(),

        type: assetType,

        status: isSignalAnalyzerSelected
          ? signalAnalyzerStatus
          : isC2Selected || isRadarSelected
            ? c2Status
            : "ACTIVE",

        latitude: Number(latitude),

        longitude: Number(longitude),

        height_m: isC2Selected || isRadarSelected ? Number(heightM) : undefined,

        range_m: isSignalAnalyzerSelected ? undefined : kmInputToMeters(rangeM),

        bearing_deg:
          isC2Selected || isRadarSelected ? Number(bearingDeg) : undefined,

        fov_deg: isC2Selected || isRadarSelected ? Number(fovDeg) : undefined,

        signal_source: isSignalAnalyzerSelected ? signalSource : undefined,

        frequency: isSignalAnalyzerSelected ? frequency : undefined,

        ip_address: isSignalAnalyzerSelected
          ? ipAddress
          : isPidsSelected
            ? pidsIpAddress
            : undefined,

        port: isSignalAnalyzerSelected
          ? Number(port)
          : isPidsSelected
            ? 849 + Number(pidsUnitId)
            : undefined,

        operator_id: isSignalAnalyzerSelected ? Number(operatorId) : undefined,
      };

      console.log("[ASSET PAYLOAD]", assetPayload);

      const createdAsset = await createAsset(assetPayload);

      console.log("[ASSET CREATED]", createdAsset.data);

      /* ============================================================
       DIRECTION FINDER PROFILE
       ============================================================ */

      if (isDirectionFinderSelected) {
        try {
          await createDirectionFinderProfile({
            asset_id: createdAsset.data.id,

            manufacturer: dfManufacturer.trim(),

            network_node_id: dfNetworkNodeId.trim(),

            primary_ipv4: dfIpv4,

            port: dfPort,

            model_number: dfModelNumber.trim(),

            serial_number: dfSerialNumber.trim(),

            platform_class: dfPlatformClass.trim(),

            mobility_class: dfMobilityClass.trim(),

            mission_domain: dfMissionDomain.trim(),

            lifecycle_state: "ACTIVE_SERVICE",

            antenna_array_type: dfAntennaArrayType.trim(),

            rf_min_mhz: Number(dfRfMinMhz),

            rf_max_mhz: Number(dfRfMaxMhz),

            security_classification: dfSecurityClassification.trim(),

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
        } catch {
          await deleteAsset(createdAsset.data.id);

          throw new Error("Failed to add direction finder configuration.");
        }
      } else if (isPidsSelected && pidsExcelFile) {

      /* ============================================================
       PIDS MAP CONFIGURATION
       ============================================================ */
        try {
          const { default: api } = await import("../../api/axios");

          const formData = new FormData();

          formData.append("file", pidsExcelFile);

          await api.post(
            `/api/pids/map-config/upload?asset_id=${createdAsset.data.id}`,
            formData,
            {
              headers: {
                "Content-Type": "multipart/form-data",
              },
            },
          );
        } catch {
          await deleteAsset(createdAsset.data.id);

          throw new Error("Failed to upload PIDS excel configuration.");
        }
      } else if (isJammerSelected) {

      /* ============================================================
       JAMMER PROFILE
       ============================================================ */
        try {
          await createJammerProfile({
            asset_id: createdAsset.data.id,

            manufacturer: jammerManufacturer.trim(),

            model_number: jammerModelNumber.trim(),

            serial_number: jammerSerialNumber.trim(),

            jammer_subtype: jammerSubtype.trim(),

            mission_domain: jammerMissionDomain.trim(),

            platform_type: jammerPlatformType.trim(),

            ip_address: jammerIpAddress.trim(),

            port: Number(jammerPort),

            rf_coverage_min_mhz: Number(jammerRfMinMhz),

            rf_coverage_max_mhz: Number(jammerRfMaxMhz),

            security_classification: jammerSecurityClassification.trim(),
          });
        } catch {
          await deleteAsset(createdAsset.data.id);

          throw new Error("Failed to add jammer configuration.");
        }
      } else if (isElectricFenceSelected) {

      /* ============================================================
       ELECTRIC FENCE PROFILE
       ============================================================ */
        try {
          await createElectricFenceProfile({
            asset_id: createdAsset.data.id,

            ip_address: electricFenceIpAddress.trim(),

            port: Number(electricFencePort),

            firmware_version: electricFenceFirmware,
          });
        } catch {
          await deleteAsset(createdAsset.data.id);

          throw new Error("Failed to add electric fence configuration.");
        }
      }

      /* ============================================================
       SUCCESS TOAST
       ============================================================ */

      toast.custom(
        (t) => (
          <GameToast
            t={t}
            type="save"
            title="ASSET SAVED"
            message="Asset added successfully"
          />
        ),
        {
          duration: 3500,
        },
      );

      /* ============================================================
       CLEAR FORM
       ============================================================ */

      clearCreateForm();

      setFieldErrors({});

      await loadAssets();
    } catch (err: any) {
      const detail = err?.response?.data?.detail;

      setError(
        typeof detail === "string"
          ? detail
          : err?.message || "Failed to add asset.",
      );
    } finally {
      setCreating(false);
    }
  };

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [editFieldErrors, setEditFieldErrors] = useState<
    Record<string, string>
  >({});

  const clearFieldError = (field: string) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;

      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const setFieldValueWithErrorClear =
    <T,>(field: string, setter: React.Dispatch<React.SetStateAction<T>>) =>
    (value: T) => {
      setter(value);
      clearFieldError(field);
    };

  const startEdit = (asset: AssetRecord) => {
    const directionFinderProfile = directionFinderProfileByAssetId[asset.id];
    if (assetType === "SIGNAL_ANALYZER") {
      setSignalSource((asset as any).signal_source ?? "");
      setFrequency((asset as any).frequency ?? 0);
      setIpAddress((asset as any).ip_address ?? "");
      setPort(
        (asset as any).port !== undefined && (asset as any).port !== null
          ? String((asset as any).port)
          : "",
      );
      setSignalAnalyzerStatus(asset.status ?? "ACTIVE");
      setOperatorId(
        (asset as any).operator_id !== undefined &&
          (asset as any).operator_id !== null
          ? String((asset as any).operator_id)
          : "",
      );
    }

    const jammerProfile = jammerProfileByAssetId[asset.id];

    const vehicleProfile = vehicleProfileByAssetId[asset.id];

    const electricFenceProfile = electricFenceProfileByAssetId[asset.id];

    setEditingAssetId(asset.id);
    setEditingName(asset.name);
    setEditingLatitude(String(asset.latitude ?? ""));
    setEditingLongitude(String(asset.longitude ?? ""));
    setEditingC2Status(asset.status ?? "ACTIVE");
    setEditingHeightM(String((asset as any).height_m ?? ""));
    setEditingRangeM(metersToKmInput((asset as any).range_m));
    setEditingBearingDeg(String((asset as any).bearing_deg ?? ""));
    setEditingFovDeg(String((asset as any).fov_deg ?? ""));

    setEditingDfManufacturer(directionFinderProfile?.manufacturer ?? "");
    setEditingdfNetworkNodeId(directionFinderProfile?.network_node_id ?? "");
    setEditingdfIpv4(directionFinderProfile?.primary_ipv4 ?? "");
    setEditingdfPort(String(directionFinderProfile?.port ?? ""));
    setEditingDfModelNumber(directionFinderProfile?.model_number ?? "");
    setEditingDfSerialNumber(directionFinderProfile?.serial_number ?? "");
    setEditingDfPlatformClass(directionFinderProfile?.platform_class ?? "");
    setEditingDfMobilityClass(directionFinderProfile?.mobility_class ?? "");
    setEditingDfMissionDomain(directionFinderProfile?.mission_domain ?? "");
    setEditingDfAntennaArrayType(
      directionFinderProfile?.antenna_array_type ?? "",
    );

    setEditingDfRfMinMhz(
      directionFinderProfile?.rf_min_mhz !== undefined &&
        directionFinderProfile?.rf_min_mhz !== null
        ? String(directionFinderProfile.rf_min_mhz)
        : "",
    );
    setEditingDfRfMaxMhz(
      directionFinderProfile?.rf_max_mhz !== undefined &&
        directionFinderProfile?.rf_max_mhz !== null
        ? String(directionFinderProfile.rf_max_mhz)
        : "",
    );
    setEditingDfSecurityClassification(
      directionFinderProfile?.security_classification ?? "",
    );

    setEditingJammerManufacturer(jammerProfile?.manufacturer ?? "");
    setEditingJammerModelNumber(jammerProfile?.model_number ?? "");
    setEditingJammerSerialNumber(jammerProfile?.serial_number ?? "");
    setEditingJammerSubtype(jammerProfile?.jammer_subtype ?? "");
    setEditingJammerMissionDomain(jammerProfile?.mission_domain ?? "");
    setEditingJammerPlatformType(jammerProfile?.platform_type ?? "");
    setEditingJammerIpAddress(jammerProfile?.ip_address ?? "");
    setEditingJammerPort(
      jammerProfile?.port !== undefined && jammerProfile?.port !== null
        ? String(jammerProfile.port)
        : "",
    );
    setEditingJammerRfMinMhz(
      jammerProfile?.rf_coverage_min_mhz !== undefined &&
        jammerProfile?.rf_coverage_min_mhz !== null
        ? String(jammerProfile.rf_coverage_min_mhz)
        : "",
    );
    setEditingJammerRfMaxMhz(
      jammerProfile?.rf_coverage_max_mhz !== undefined &&
        jammerProfile?.rf_coverage_max_mhz !== null
        ? String(jammerProfile.rf_coverage_max_mhz)
        : "",
    );
    setEditingJammerSecurityClassification(
      jammerProfile?.security_classification ?? "",
    );

    setEditingElectricFenceIpAddress(electricFenceProfile?.ip_address ?? "");
    setEditingElectricFencePort(
      electricFenceProfile?.port !== undefined &&
        electricFenceProfile?.port !== null
        ? String(electricFenceProfile.port)
        : "",
    );
    setEditingElectricFenceFirmware(
      electricFenceProfile?.firmware_version ?? "new",
    );

    setEditVehicleNumber(vehicleProfile?.vehicle_number ?? "");
    setEditVehicleSubType(vehicleProfile?.vehicle_type ?? asset.type ?? "VEHICLE_PATROL");
    setEditVehicleManufacturer(vehicleProfile?.manufacturer ?? "");
    setEditVehicleModel(vehicleProfile?.model ?? "");
    setEditVehicleFuelType(vehicleProfile?.fuel_type ?? "");
    setEditVehicleCrew(
      vehicleProfile?.crew_capacity !== undefined && vehicleProfile?.crew_capacity !== null
        ? String(vehicleProfile.crew_capacity)
        : "",
    );
    setEditVehicleMaxSpeed(
      vehicleProfile?.max_speed !== undefined && vehicleProfile?.max_speed !== null
        ? String(vehicleProfile.max_speed)
        : "",
    );
    setEditVehicleImei(vehicleProfile?.imei_number ?? "");
    setEditVehicleSim(vehicleProfile?.sim_number ?? "");

    if (asset.type === "PIDS_NODE") {
      setEditingPidsIpAddress(asset.ip_address ?? "");
      setEditingPidsPort(asset.port ? String(asset.port) : "");
      setEditingPidsUnitId(asset.port ? String(asset.port - 849) : "");
      setEditingPidsExcelFile(null);
    }

    setError(null);
    setSuccess(null);
  };

  const cancelEdit = () => {
    setEditingAssetId(null);
    setEditingName("");
    setEditingLatitude("");
    setEditingLongitude("");
    setEditingC2Status("ACTIVE");
    setEditingHeightM("");
    setEditingRangeM("");
    setEditingBearingDeg("");
    setEditingFovDeg("");

    setEditingDfManufacturer("");
    setEditingdfNetworkNodeId("");
    setEditingdfIpv4("");
    setEditingdfPort("");
    setEditingDfModelNumber("");
    setEditingDfSerialNumber("");
    setEditingDfPlatformClass("");
    setEditingDfMobilityClass("");
    setEditingDfMissionDomain("");
    setEditingDfAntennaArrayType("");
    setEditingDfRfMinMhz("");
    setEditingDfRfMaxMhz("");
    setEditingDfSecurityClassification("");

    setEditingJammerManufacturer("");
    setEditingJammerModelNumber("");
    setEditingJammerSerialNumber("");
    setEditingJammerSubtype("");
    setEditingJammerMissionDomain("");
    setEditingJammerPlatformType("");
    setEditingJammerIpAddress("");
    setEditingJammerPort("");
    setEditingJammerRfMinMhz("");
    setEditingJammerRfMaxMhz("");
    setEditingJammerSecurityClassification("");

    setEditingElectricFenceIpAddress("");
    setEditingElectricFencePort("");
    setEditingElectricFenceFirmware("");

    setEditingPidsIpAddress("");
    setEditingPidsPort("");
    setEditingPidsUnitId("");
    setEditingPidsExcelFile(null);

    setEditVehicleNumber("");
    setEditVehicleSubType("VEHICLE_PATROL");
    setEditVehicleManufacturer("");
    setEditVehicleModel("");
    setEditVehicleFuelType("");
    setEditVehicleCrew("");
    setEditVehicleMaxSpeed("");
    setEditVehicleImei("");
    setEditVehicleSim("");

    setError(null);
  };

/* =========================================================
   EDIT FORM VALIDATION HELPERS
   Keep these inside your component, before the return.
========================================================= */


const clearEditFieldError = (field: string) => {
  setEditFieldErrors((prev) => {
    if (!prev[field]) return prev;

    const next = { ...prev };
    delete next[field];
    return next;
  });
};

const setEditValidationErrors = (
  errors: Record<string, string>,
): boolean => {
  setEditFieldErrors(errors);

  const firstError = Object.values(errors)[0];

  if (firstError) {
    setError(firstError);
    return false;
  }

  setError(null);
  return true;
};

/* =========================================================
   EDIT FIELD WRAPPER
   IMPORTANT:
   Error is rendered BELOW the input, never behind it.
========================================================= */

const EditField = ({
  field,
  children,
}: {
  field: string;
  children: React.ReactNode;
}) => {
  return (
    <div
      style={{
        minWidth: 0,
        width: "100%",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {children}

      {editFieldErrors[field] && (
        <div
          style={{
            marginTop: 5,
            paddingLeft: 2,
            color: "#ff5c5c",
            fontSize: 12,
            lineHeight: "16px",
            fontWeight: 500,
            position: "relative",
            zIndex: 20,
            whiteSpace: "normal",
            wordBreak: "break-word",
          }}
        >
          {editFieldErrors[field]}
        </div>
      )}
    </div>
  );
};

  const handleSaveAsset = async (assetId: string) => {
    /*
     * ============================================================
     * CLEAR PREVIOUS VALIDATION
     * ============================================================
     */
    setEditFieldErrors({});
    setError(null);

    const validationErrors: Record<string, string> = {};

    const required = (field: string, value: any, message: string) => {
      const empty =
        value === undefined || value === null || String(value).trim() === "";

      if (empty) {
        validationErrors[field] = message;
        return false;
      }

      return true;
    };

    const requiredNumber = (field: string, value: any, message: string) => {
      const raw = String(value ?? "").trim();
      const parsed = Number(value);

      if (raw === "" || !Number.isFinite(parsed)) {
        validationErrors[field] = message;
        return false;
      }

      return true;
    };

    /*
     * ============================================================
     * BASIC ASSET VALIDATION
     * ============================================================
     */

    required("name", editingName, "Name is required.");

    /*
     * PIDS does not require latitude/longitude according to
     * your existing create functionality.
     */
    if (isPidsSelected) {
      required(
        "pidsIpAddress",
        editingPidsIpAddress,
        "IP Address is required.",
      );

      required("pidsUnitId", editingPidsUnitId, "Unit ID is required.");
    } else {
      required("latitude", editingLatitude, "Latitude is required.");

      required("longitude", editingLongitude, "Longitude is required.");
    }

    /*
     * ============================================================
     * CIRCLE RANGE
     * ============================================================
     *
     * Same rule as create:
     * - Radar -> not required
     * - PIDS -> not required
     * - Everything else -> required
     */
    if (!isRadarSelected && !isPidsSelected) {
      required("rangeM", editingRangeM, "Circle Range (km) is required.");
    }

    /*
     * ============================================================
     * DIRECTION FINDER
     * ============================================================
     *
     * Keeping EXACTLY the same required fields from your current
     * handleSaveAsset.
     */
    if (isDirectionFinderSelected) {
      required(
        "dfNetworkNodeId",
        editingdfNetworkNodeId,
        "Network Node ID is required.",
      );

      required("dfIpv4", editingdfIpv4, "IP Address is required.");

      required("dfPort", editdfPort, "Port is required.");

      requiredNumber(
        "dfRfMinMhz",
        editingDfRfMinMhz,
        "RF Min MHz is required.",
      );

      requiredNumber(
        "dfRfMaxMhz",
        editingDfRfMaxMhz,
        "RF Max MHz is required.",
      );
    }

    /*
     * ============================================================
     * JAMMER
     * ============================================================
     */
    if (isJammerSelected) {
      required(
        "jammerManufacturer",
        editingJammerManufacturer,
        "Manufacturer is required.",
      );

      required(
        "jammerModelNumber",
        editingJammerModelNumber,
        "Model Number is required.",
      );

      required(
        "jammerSerialNumber",
        editingJammerSerialNumber,
        "Serial Number is required.",
      );

      required(
        "jammerSubtype",
        editingJammerSubtype,
        "Jammer Subtype is required.",
      );

      required(
        "jammerMissionDomain",
        editingJammerMissionDomain,
        "Mission Domain is required.",
      );

      required(
        "jammerPlatformType",
        editingJammerPlatformType,
        "Platform Type is required.",
      );

      required(
        "jammerIpAddress",
        editingJammerIpAddress,
        "IP Address is required.",
      );

      required("jammerPort", editingJammerPort, "Port is required.");

      requiredNumber(
        "jammerRfMinMhz",
        editingJammerRfMinMhz,
        "RF Min MHz is required.",
      );

      requiredNumber(
        "jammerRfMaxMhz",
        editingJammerRfMaxMhz,
        "RF Max MHz is required.",
      );

      required(
        "jammerSecurityClassification",
        editingJammerSecurityClassification,
        "Security Classification is required.",
      );
    }

    /*
     * ============================================================
     * ELECTRIC FENCE
     * ============================================================
     */
    if (isElectricFenceSelected) {
      required(
        "electricFenceIpAddress",
        editingElectricFenceIpAddress,
        "IP Address is required.",
      );

      required(
        "electricFencePort",
        editingElectricFencePort,
        "Port is required.",
      );
    }

    /*
     * ============================================================
     * RADAR / C2
     * ============================================================
     *
     * IMPORTANT:
     * These are required for BOTH Radar and C2.
     */
    if (isC2Selected || isRadarSelected) {
      requiredNumber("heightM", editingHeightM, "Height is required.");

      requiredNumber("bearingDeg", editingBearingDeg, "Bearing is required.");

      requiredNumber("fovDeg", editingFovDeg, "FOV is required.");
    }

    /*
     * ============================================================
     * SIGNAL ANALYZER
     * ============================================================
     *
     * Keeping your existing signal-analyzer fields/states.
     */
    if (isSignalAnalyzerSelected) {
      required("signalSource", signalSource, "Signal Source is required.");

      requiredNumber("frequency", frequency, "Frequency is required.");

      required("ipAddress", ipAddress, "IP Address is required.");

      required("port", port, "Port is required.");

      required(
        "signalAnalyzerStatus",
        signalAnalyzerStatus,
        "Status is required.",
      );

      required("operatorId", operatorId, "Operator ID is required.");
    }

    /*
     * ============================================================
     * PIDS EXCEL
     * ============================================================
     */
    if (isPidsSelected && editingPidsExcelFile) {
      // File is optional during EDIT because the existing
      // configuration may already exist.
    }

    /*
     * ============================================================
     * STOP IF ANY FIELD IS INVALID
     * ============================================================
     */
    if (Object.keys(validationErrors).length > 0) {
      setEditFieldErrors(validationErrors);

      const firstError = Object.values(validationErrors)[0];

      setError(firstError);

      return;
    }

    /*
     * ============================================================
     * SAVE
     * ============================================================
     */
    try {
      setSavingAssetId(assetId);
      setError(null);
      setSuccess(null);

      if (isVehicleSelected) {
        await updateVehicle(assetId, {
          name: editingName.trim(),
          type: editVehicleSubType,
          latitude: editingLatitude ? Number(editingLatitude) : null,
          longitude: editingLongitude ? Number(editingLongitude) : null,
          vehicle_number: editVehicleNumber.trim() || null,
          vehicle_type: editVehicleSubType,
          manufacturer: editVehicleManufacturer.trim() || null,
          model: editVehicleModel.trim() || null,
          fuel_type: editVehicleFuelType.trim() || null,
          crew_capacity: editVehicleCrew ? Number(editVehicleCrew) : null,
          max_speed: editVehicleMaxSpeed ? Number(editVehicleMaxSpeed) : null,
          imei_number: editVehicleImei.trim() || null,
          sim_number: editVehicleSim.trim() || null,
        });
      } else {
        /*
       * ------------------------------------------------------------
       * UPDATE MAIN ASSET
       * ------------------------------------------------------------
       */
      await updateAsset(assetId, {
          name: editingName.trim(),
  
        type: assetType,
  
        status:
          isC2Selected || isRadarSelected || isPidsSelected
            ? editingC2Status
            : "ACTIVE",

          latitude: isPidsSelected
          ? Number(editingLatitude) || 0
          : Number(editingLatitude),

          longitude: isPidsSelected
          ? Number(editingLongitude) || 0
          : Number(editingLongitude),

          height_m:
          isC2Selected || isRadarSelected ? Number(editingHeightM) : undefined,
  
        range_m:
          isSignalAnalyzerSelected || isPidsSelected
            ? undefined
            : kmInputToMeters(editingRangeM),
  
        bearing_deg:
          isC2Selected || isRadarSelected
            ? Number(editingBearingDeg)
            : undefined,
  
        fov_deg:
          isC2Selected || isRadarSelected ? Number(editingFovDeg) : undefined,

          ip_address: isPidsSelected ? editingPidsIpAddress : undefined,

          port: isPidsSelected ? 849 + Number(editingPidsUnitId) : undefined,
        });
      }

      /*
       * ------------------------------------------------------------
       * PIDS EXCEL
       * ------------------------------------------------------------
       */
      if (isPidsSelected && editingPidsExcelFile) {
        try {
          const { default: api } = await import("../../api/axios");

          const formData = new FormData();

          formData.append("file", editingPidsExcelFile);

          await api.post(
            `/api/pids/map-config/upload?asset_id=${assetId}`,
            formData,
            {
              headers: {
                "Content-Type": "multipart/form-data",
              },
            },
          );
        } catch {
          throw new Error("Failed to upload updated PIDS excel configuration.");
        }
      }

      /*
       * ------------------------------------------------------------
       * DIRECTION FINDER
       * ------------------------------------------------------------
       */
      if (isDirectionFinderSelected) {
        const existingProfile = directionFinderProfileByAssetId[assetId];

        if (existingProfile) {
          await updateDirectionFinderProfile(existingProfile.id, {
            manufacturer: editingDfManufacturer.trim(),
            network_node_id: editingdfNetworkNodeId.trim(),
            primary_ipv4: editingdfIpv4,
            port: editdfPort,
            model_number: editingDfModelNumber.trim(),
            serial_number: editingDfSerialNumber.trim(),
            platform_class: editingDfPlatformClass.trim(),
            mobility_class: editingDfMobilityClass.trim(),
            mission_domain: editingDfMissionDomain.trim(),
            antenna_array_type: editingDfAntennaArrayType.trim(),
            rf_min_mhz: Number(editingDfRfMinMhz),
            rf_max_mhz: Number(editingDfRfMaxMhz),
            security_classification: editingDfSecurityClassification.trim(),
          });
        } else {
          await createDirectionFinderProfile({
            asset_id: assetId,

            manufacturer: editingDfManufacturer.trim(),

            network_node_id: editingdfNetworkNodeId.trim(),

            primary_ipv4: editingdfIpv4,

            port: editdfPort,

            model_number: editingDfModelNumber.trim(),

            serial_number: editingDfSerialNumber.trim(),

            platform_class: editingDfPlatformClass.trim(),

            mobility_class: editingDfMobilityClass.trim(),

            mission_domain: editingDfMissionDomain.trim(),

            lifecycle_state: "ACTIVE_SERVICE",

            antenna_array_type: editingDfAntennaArrayType.trim(),

            rf_min_mhz: Number(editingDfRfMinMhz),

            rf_max_mhz: Number(editingDfRfMaxMhz),

            security_classification: editingDfSecurityClassification.trim(),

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
      } else if (isJammerSelected) {

      /*
       * ------------------------------------------------------------
       * JAMMER
       * ------------------------------------------------------------
       */
        const existingProfile = jammerProfileByAssetId[assetId];

        const jammerPayload = {
          manufacturer: editingJammerManufacturer.trim(),

          model_number: editingJammerModelNumber.trim(),

          serial_number: editingJammerSerialNumber.trim(),

          jammer_subtype: editingJammerSubtype.trim(),

          mission_domain: editingJammerMissionDomain.trim(),

          platform_type: editingJammerPlatformType.trim(),

          ip_address: editingJammerIpAddress.trim(),

          port: Number(editingJammerPort),

          rf_coverage_min_mhz: Number(editingJammerRfMinMhz),

          rf_coverage_max_mhz: Number(editingJammerRfMaxMhz),

          security_classification: editingJammerSecurityClassification.trim(),
        };

        if (existingProfile) {
          await updateJammerProfile(existingProfile.id, jammerPayload);
        } else {
          await createJammerProfile({
            asset_id: assetId,
            ...jammerPayload,
          });
        }
      } else if (isElectricFenceSelected) {

      /*
       * ------------------------------------------------------------
       * ELECTRIC FENCE
       * ------------------------------------------------------------
       */
        const existingProfile = electricFenceProfileByAssetId[assetId];

        const electricFencePayload = {
          ip_address: editingElectricFenceIpAddress.trim(),

          port: Number(editingElectricFencePort),

          firmware_version: editingElectricFenceFirmware,
        };

        if (existingProfile) {
          await updateElectricFenceProfile(
            existingProfile.id,
            electricFencePayload,
          );
        } else {
          await createElectricFenceProfile({
            asset_id: assetId,
            ...electricFencePayload,
          });
        }
      }

      /*
       * ------------------------------------------------------------
       * SUCCESS
       * ------------------------------------------------------------
       */
      toast.custom(
        (t) => (
          <GameToast
            t={t}
            type="edit"
            title="ASSET UPDATED"
            message="Asset updated successfully"
          />
        ),
        {
          duration: 3500,
        },
      );

      setEditFieldErrors({});

      cancelEdit();

      await loadAssets();
    } catch (err: any) {
      const detail = err?.response?.data?.detail;

      setError(
        typeof detail === "string"
          ? detail
          : err?.message || "Failed to update asset.",
      );
    } finally {
      setSavingAssetId(null);
    }
  };

  const handleDeleteAsset = async (assetId: string, assetName: string) => {
    const confirmed = window.confirm(`Delete asset ${assetName}?`);
    if (!confirmed) return;

    try {
      setDeletingAssetId(assetId);
      setError(null);
      setSuccess(null);
      await deleteAsset(assetId);
      if (editingAssetId === assetId) cancelEdit();
      toast.custom(
        (t) => (
          <GameToast
            t={t}
            type="delete"
            title="ASSET DELETED"
            message="Asset deleted successfully"
          />
        ),
        { duration: 4000 },
      );
      await loadAssets();
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Failed to delete asset.");
    } finally {
      setDeletingAssetId(null);
    }
  };

  const thStyle = (themeArg: any): React.CSSProperties => ({
    padding: themeArg.spacing.sm,
    textAlign: "left" as const,
    fontWeight: 600,
    fontSize: 13,
    borderBottom: `1px solid ${themeArg.colors.border}`,
  });

  const tdStyle = (themeArg: any): React.CSSProperties => ({
    padding: themeArg.spacing.sm,
    fontSize: 13,
  });

  const formGrid: React.CSSProperties = {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: 12,
  };

  const card = (themeArg: any): React.CSSProperties => ({
    border: `1px solid ${themeArg.colors.border}`,
    borderRadius: themeArg.radius.lg,
    padding: themeArg.spacing.md,
    background: themeArg.colors.surfaceAlt,
    display: "grid",
    gap: themeArg.spacing.md,
  });

  const selectStyle = {
    width: "100%",
    padding: "12px 14px",
    background: theme.colors.surface,
    color: theme.colors.textPrimary,
    border: `1px solid ${theme.colors.border}`,
    borderRadius: theme.radius.md,
    fontFamily: theme.typography.fontFamily,
    // fontSize: theme.typography.fontSize.md,
    outline: "none",
    appearance: "none" as const,
    WebkitAppearance: "none" as const,
    MozAppearance: "none" as const,
  };

  const iconBtn = (themeArg: any, color: string): React.CSSProperties => ({
    border: "none",
    borderRadius: 6,
    background: color,
    color: "#fff",
    cursor: "pointer",
    padding: "6px 10px",
  });

  const primaryBtn = (themeArg: any): React.CSSProperties => ({
    border: "none",
    borderRadius: themeArg.radius.md,
    background: theme.colors.primary,
    color: "#fff",
    padding: "10px 16px",
    cursor: "pointer",
  });

  const secondaryBtn = (themeArg: any): React.CSSProperties => ({
    border: `1px solid ${themeArg.colors.border}`,
    borderRadius: themeArg.radius.md,
    background: theme.colors.surface,
    padding: "10px 16px",
    cursor: "pointer",
  });

  const formEditGrid: React.CSSProperties = {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: 12,
  };

  const getFieldError = (field: string) => fieldErrors[field];

  const FieldError = ({ field }: { field: string }) => {
    const error = getFieldError(field);

    if (!error) return null;

    return (
      <div
        style={{
          marginTop: 5,
          marginLeft: 4,
          fontSize: 11,
          lineHeight: 1.3,
          color: "#ff4d6d",
          fontWeight: 500,
        }}
      >
        {error}
      </div>
    );
  };

  const editInputErrorStyle: React.CSSProperties = {
    marginTop: 4,
    fontSize: 11,
    lineHeight: "15px",
    color: "#ff4d6d",
    fontWeight: 500,
  };

  const inputWithErrorStyle = (field: string) => {
    return fieldErrors[field]
      ? {
          borderColor: "#ff4d6d",
          boxShadow: "0 0 0 1px rgba(255,77,109,0.15)",
        }
      : {};
  };

  const validateCreateAssetFields = () => {
    const errors: Record<string, string> = {};

    const required = (field: string, value: unknown, message: string) => {
      if (
        value === null ||
        value === undefined ||
        String(value).trim() === ""
      ) {
        errors[field] = message;
      }
    };

    const requiredNumber = (field: string, value: unknown, message: string) => {
      if (
        value === null ||
        value === undefined ||
        String(value).trim() === ""
      ) {
        errors[field] = message;
        return;
      }

      const parsed = Number(value);

      if (!Number.isFinite(parsed)) {
        errors[field] = message;
      }
    };

    /* =========================================================
     COMMON FIELDS
     ========================================================= */

    required("name", name, "Name is required.");

    /*
     * PIDS does not require latitude/longitude according to
     * your existing handleCreateAsset logic.
     */
    if (!isPidsSelected) {
      requiredNumber("latitude", latitude, "Latitude is required.");

      requiredNumber("longitude", longitude, "Longitude is required.");
    }

    /*
     * Circle Range is NOT required for:
     * - Radar
     * - PIDS
     * - Signal Analyzer
     *
     * This follows your existing handleCreateAsset logic.
     */
    if (!isRadarSelected && !isPidsSelected && !validateRequired([rangeM])) {
      errors.rangeM = "Circle Range is required.";
    }

    /* =========================================================
     DIRECTION FINDER
     ========================================================= */

    if (isDirectionFinderSelected) {
      required(
        "dfNetworkNodeId",
        dfNetworkNodeId,
        "Network Node ID is required.",
      );

      required("dfIpv4", dfIpv4, "IP Address is required.");

      required("dfPort", dfPort, "Port is required.");

      requiredNumber("dfRfMinMhz", dfRfMinMhz, "RF Min MHz is required.");

      requiredNumber("dfRfMaxMhz", dfRfMaxMhz, "RF Max MHz is required.");
    }

    /* =========================================================
     JAMMER
     ========================================================= */

    if (isJammerSelected) {
      required(
        "jammerManufacturer",
        jammerManufacturer,
        "Manufacturer is required.",
      );

      required(
        "jammerModelNumber",
        jammerModelNumber,
        "Model Number is required.",
      );

      required(
        "jammerSerialNumber",
        jammerSerialNumber,
        "Serial Number is required.",
      );

      required("jammerSubtype", jammerSubtype, "Jammer Subtype is required.");

      required(
        "jammerMissionDomain",
        jammerMissionDomain,
        "Mission Domain is required.",
      );

      required(
        "jammerPlatformType",
        jammerPlatformType,
        "Platform Type is required.",
      );

      required("jammerIpAddress", jammerIpAddress, "IP Address is required.");

      required("jammerPort", jammerPort, "Port is required.");

      requiredNumber(
        "jammerRfMinMhz",
        jammerRfMinMhz,
        "RF Min MHz is required.",
      );

      requiredNumber(
        "jammerRfMaxMhz",
        jammerRfMaxMhz,
        "RF Max MHz is required.",
      );

      required(
        "jammerSecurityClassification",
        jammerSecurityClassification,
        "Security Classification is required.",
      );
    }

    /* =========================================================
     ELECTRIC FENCE
     ========================================================= */

    if (isElectricFenceSelected) {
      required(
        "electricFenceIpAddress",
        electricFenceIpAddress,
        "IP Address is required.",
      );

      required("electricFencePort", electricFencePort, "Port is required.");
    }

    /* =========================================================
     RADAR / C2
     ========================================================= */

    if (isC2Selected || isRadarSelected) {
      requiredNumber("heightM", heightM, "Height is required.");

      requiredNumber("bearingDeg", bearingDeg, "Bearing is required.");

      requiredNumber("fovDeg", fovDeg, "FOV is required.");
    }

    /* =========================================================
     SIGNAL ANALYZER
     ========================================================= */

    if (isSignalAnalyzerSelected) {
      required("signalSource", signalSource, "Signal Source is required.");

      if (
        frequency === null ||
        frequency === undefined ||
        !Number.isFinite(Number(frequency)) ||
        Number(frequency) <= 0
      ) {
        errors.frequency = "Frequency must be greater than 0.";
      }

      required("ipAddress", ipAddress, "IP Address is required.");

      required("port", port, "Port is required.");

      if (port !== null && port !== undefined && String(port).trim() !== "") {
        const parsedPort = Number(port);

        if (!Number.isFinite(parsedPort) || parsedPort <= 0) {
          errors.port = "Port must be a valid number.";
        }
      }

      required(
        "signalAnalyzerStatus",
        signalAnalyzerStatus,
        "Status is required.",
      );

      required("operatorId", operatorId, "Operator ID is required.");
    }

    /* =========================================================
     PIDS
     ========================================================= */

    if (isPidsSelected) {
      required("pidsIpAddress", pidsIpAddress, "IP Address is required.");

      required("pidsUnitId", pidsUnitId, "Unit ID is required.");

      if (
        pidsUnitId !== null &&
        pidsUnitId !== undefined &&
        String(pidsUnitId).trim() !== ""
      ) {
        const unitId = Number(pidsUnitId);

        if (!Number.isInteger(unitId) || unitId < 1 || unitId > 10) {
          errors.pidsUnitId = "Unit ID must be between 1 and 10.";
        }
      }

      if (!pidsExcelFile) {
        errors.pidsExcelFile = "Map Configuration Excel file is required.";
      }
    }

    /* =========================================================
     VEHICLE
     ========================================================= */

    if (isVehicleSelected) {
      required("vehicleNumber", vehicleNumber, "Vehicle Number is required.");
    }

    setFieldErrors(errors);

    return Object.keys(errors).length === 0;
  };

  return (
    <AppLayout>
      <PageContainer title="Asset Management">
        <div
          style={{
            display: "grid",
            gridTemplateColumns: assetType === "CAMERA" ? "1fr" : "minmax(0, 2fr) minmax(420px, 1fr)",
            gap: assetType === "CAMERA" ? 0 : 24,
            width: "100%",
            alignItems: "start",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 20,
              minWidth: 0,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
              }}
            >
              <select
                value={assetType}
                onChange={(e) => {
                  setAssetType(e.target.value as AssetTypeOption);
                  cancelEdit();
                }}
                style={{
                  padding: theme.spacing.sm,
                  border: `1px solid ${theme.colors.border}`,
                  borderRadius: theme.radius.md,
                  background: theme.colors.surface,
                  color: theme.colors.textPrimary,
                  fontFamily: theme.typography.fontFamily,
                  minWidth: 240,
                }}
              >
                {ASSET_TYPE_OPTIONS.map((typeOption) => (
                  <option key={typeOption.value} value={typeOption.value}>
                    {typeOption.label}
                  </option>
                ))}
              </select>
            </div>

            {loading && <div>Loading assets...</div>}
            {error && <div style={{ color: theme.colors.danger }}>{error}</div>}
            {success && (
              <div style={{ color: theme.colors.success }}>{success}</div>
            )}

            {assetType === "VMS" ? (
              <VMSConfigurationsSection />
            ) : assetType === "CAMERA" ? (
              <CamerasManagementPage />
            ) : (
              <>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: theme.spacing.lg,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: theme.spacing.lg,
                    }}
                  >
                    {/* ================= ADD FORM ================= */}
                    <div
                      style={{
                        border: `1px solid ${theme.colors.border}`,
                        borderRadius: theme.radius.md,
                        background: theme.colors.surfaceAlt,
                        padding: theme.spacing.lg,
                        display: "grid",
                        gap: theme.spacing.md,
                      }}
                    >
                      <div style={{ fontSize: 18, fontWeight: 600 }}>
                        Add New Asset
                      </div>

                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                          gap: theme.spacing.md,
                        }}
                      >
                        {/* =========================================================
    COMMON FIELDS
    ========================================================= */}

                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: 4,
                          }}
                        >
                          <FloatingInput
                            label="Name*"
                            value={name}
                            onChange={(e: any) => {
                              setName(e.target.value);
                              clearFieldError("name");
                            }}
                            style={inputWithErrorStyle("name")}
                          />

                          <FieldError field="name" />
                        </div>

                        {/* {isPidsSelected && isRadarSelected && (
                          <div
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              gap: 4,
                            }}
                          >
                            <FloatingInput
                              type="number"
                              label="Latitude*"
                              value={latitude}
                              onChange={(e: any) => {
                                setLatitude(e.target.value);
                                clearFieldError("latitude");
                              }}
                              style={inputWithErrorStyle("latitude")}
                            />

                            <FieldError field="latitude" />

                            
                          </div>
                        )}

                        {!isPidsSelected && isRadarSelected && (
                          <div
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              gap: 4,
                            }}
                          >
                            <FloatingInput
                              type="number"
                              label="Longitude*"
                              value={longitude}
                              onChange={(e: any) => {
                                setLongitude(e.target.value);
                                clearFieldError("longitude");
                              }}
                              style={inputWithErrorStyle("longitude")}
                            />

                            <FieldError field="longitude" />
                          </div>
                        )} */}

                        {/* {isRadarSelected && ( */}
  <>
    {/* Latitude */}
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 4,
      }}
    >
      <FloatingInput
        type="number"
        label="Latitude*"
        value={latitude}
        onChange={(e: any) => {
          setLatitude(e.target.value);
          clearFieldError("latitude");
        }}
        style={inputWithErrorStyle("latitude")}
      />

      <FieldError field="latitude" />
    </div>

    {/* Longitude */}
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 4,
      }}
    >
      <FloatingInput
        type="number"
        label="Longitude*"
        value={longitude}
        onChange={(e: any) => {
          setLongitude(e.target.value);
          clearFieldError("longitude");
        }}
        style={inputWithErrorStyle("longitude")}
      />

      <FieldError field="longitude" />
    </div>
  </>


                        {!isSignalAnalyzerSelected &&
                          !isPidsSelected && 
                          !isElectricFenceSelected && 
                          !isVehicleSelected &&(
                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <FloatingInput
                                type="number"
                                label="Circle Range (km)*"
                                value={rangeM}
                                onChange={(e: any) => {
                                  setRangeM(e.target.value);
                                  clearFieldError("rangeM");
                                }}
                                style={inputWithErrorStyle("rangeM")}
                              />

                              <FieldError field="rangeM" />
                            </div>
                          )}

                        {/* DIRECTION FINDER */}
                        {isDirectionFinderSelected && (
                          <>
                            <FloatingInput
                              label="Manufacturer"
                              value={dfManufacturer}
                              onChange={(e: any) =>
                                setDfManufacturer(e.target.value)
                              }
                            />

                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <FloatingInput
                                label="Network Node Id*"
                                value={dfNetworkNodeId}
                                onChange={(e: any) => {
                                  setdfNetworkNodeId(e.target.value);
                                  clearFieldError("dfNetworkNodeId");
                                }}
                                style={inputWithErrorStyle("dfNetworkNodeId")}
                              />

                              <FieldError field="dfNetworkNodeId" />
                            </div>

                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <FloatingInput
                                label="IP address*"
                                value={dfIpv4}
                                onChange={(e: any) => {
                                  setIpv4(e.target.value);
                                  clearFieldError("dfIpv4");
                                }}
                                style={inputWithErrorStyle("dfIpv4")}
                              />

                              <FieldError field="dfIpv4" />
                            </div>

                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <FloatingInput
                                type="number"
                                label="Port*"
                                value={dfPort}
                                onChange={(e: any) => {
                                  setdfPort(e.target.value);
                                  clearFieldError("dfPort");
                                }}
                                style={inputWithErrorStyle("dfPort")}
                              />

                              <FieldError field="dfPort" />
                            </div>

                            <FloatingInput
                              label="Model Number"
                              value={dfModelNumber}
                              onChange={(e: any) =>
                                setDfModelNumber(e.target.value)
                              }
                            />

                            <FloatingInput
                              label="Serial Number"
                              value={dfSerialNumber}
                              onChange={(e: any) =>
                                setDfSerialNumber(e.target.value)
                              }
                            />

                            <FloatingInput
                              label="Platform Class"
                              value={dfPlatformClass}
                              onChange={(e: any) =>
                                setDfPlatformClass(e.target.value)
                              }
                            />

                            <FloatingInput
                              label="Mobility Class"
                              value={dfMobilityClass}
                              onChange={(e: any) =>
                                setDfMobilityClass(e.target.value)
                              }
                            />

                            <FloatingInput
                              label="Mission Domain"
                              value={dfMissionDomain}
                              onChange={(e: any) =>
                                setDfMissionDomain(e.target.value)
                              }
                            />

                            <FloatingInput
                              label="Antenna Array Type"
                              value={dfAntennaArrayType}
                              onChange={(e: any) =>
                                setDfAntennaArrayType(e.target.value)
                              }
                            />

                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <FloatingInput
                                type="number"
                                label="RF Min MHz*"
                                value={dfRfMinMhz}
                                onChange={(e: any) => {
                                  setDfRfMinMhz(e.target.value);
                                  clearFieldError("dfRfMinMhz");
                                }}
                                style={inputWithErrorStyle("dfRfMinMhz")}
                              />

                              <FieldError field="dfRfMinMhz" />
                            </div>

                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <FloatingInput
                                type="number"
                                label="RF Max MHz*"
                                value={dfRfMaxMhz}
                                onChange={(e: any) => {
                                  setDfRfMaxMhz(e.target.value);
                                  clearFieldError("dfRfMaxMhz");
                                }}
                                style={inputWithErrorStyle("dfRfMaxMhz")}
                              />

                              <FieldError field="dfRfMaxMhz" />
                            </div>

                            <FloatingInput
                              label="Security Classification"
                              value={dfSecurityClassification}
                              onChange={(e: any) =>
                                setDfSecurityClassification(e.target.value)
                              }
                            />
                          </>
                        )}

                        {/* JAMMER */}
                        {isJammerSelected && (
                          <>
                            {[
                              {
                                key: "jammerManufacturer",
                                label: "Manufacturer*",
                                value: jammerManufacturer,
                                setter: setJammerManufacturer,
                              },
                              {
                                key: "jammerModelNumber",
                                label: "Model Number*",
                                value: jammerModelNumber,
                                setter: setJammerModelNumber,
                              },
                              {
                                key: "jammerSerialNumber",
                                label: "Serial Number*",
                                value: jammerSerialNumber,
                                setter: setJammerSerialNumber,
                              },
                              {
                                key: "jammerSubtype",
                                label: "Jammer Subtype*",
                                value: jammerSubtype,
                                setter: setJammerSubtype,
                              },
                              {
                                key: "jammerMissionDomain",
                                label: "Mission Domain*",
                                value: jammerMissionDomain,
                                setter: setJammerMissionDomain,
                              },
                              {
                                key: "jammerPlatformType",
                                label: "Platform Type*",
                                value: jammerPlatformType,
                                setter: setJammerPlatformType,
                              },
                              {
                                key: "jammerIpAddress",
                                label: "IP Address*",
                                value: jammerIpAddress,
                                setter: setJammerIpAddress,
                              },
                            ].map((field) => (
                              <div
                                key={field.key}
                                style={{
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: 4,
                                }}
                              >
                                <FloatingInput
                                  label={field.label}
                                  value={field.value}
                                  onChange={(e: any) => {
                                    field.setter(e.target.value);
                                    clearFieldError(field.key);
                                  }}
                                  style={inputWithErrorStyle(field.key)}
                                />

                                <FieldError field={field.key} />
                              </div>
                            ))}

                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <FloatingInput
                                type="number"
                                label="Port*"
                                value={jammerPort}
                                onChange={(e: any) => {
                                  setJammerPort(e.target.value);
                                  clearFieldError("jammerPort");
                                }}
                                style={inputWithErrorStyle("jammerPort")}
                              />

                              <FieldError field="jammerPort" />
                            </div>

                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <FloatingInput
                                type="number"
                                label="RF Min MHz*"
                                value={jammerRfMinMhz}
                                onChange={(e: any) => {
                                  setJammerRfMinMhz(e.target.value);
                                  clearFieldError("jammerRfMinMhz");
                                }}
                                style={inputWithErrorStyle("jammerRfMinMhz")}
                              />

                              <FieldError field="jammerRfMinMhz" />
                            </div>

                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <FloatingInput
                                type="number"
                                label="RF Max MHz*"
                                value={jammerRfMaxMhz}
                                onChange={(e: any) => {
                                  setJammerRfMaxMhz(e.target.value);
                                  clearFieldError("jammerRfMaxMhz");
                                }}
                                style={inputWithErrorStyle("jammerRfMaxMhz")}
                              />

                              <FieldError field="jammerRfMaxMhz" />
                            </div>

                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <FloatingInput
                                label="Security Classification*"
                                value={jammerSecurityClassification}
                                onChange={(e: any) => {
                                  setJammerSecurityClassification(
                                    e.target.value,
                                  );
                                  clearFieldError(
                                    "jammerSecurityClassification",
                                  );
                                }}
                                style={inputWithErrorStyle(
                                  "jammerSecurityClassification",
                                )}
                              />

                              <FieldError field="jammerSecurityClassification" />
                            </div>
                          </>
                        )}

                        {/* ELECTRIC FENCE */}
                        {isElectricFenceSelected && (
                          <>
                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <FloatingInput
                                label="IP Address*"
                                value={electricFenceIpAddress}
                                onChange={(e: any) => {
                                  setElectricFenceIpAddress(e.target.value);
                                  clearFieldError("electricFenceIpAddress");
                                }}
                                style={inputWithErrorStyle(
                                  "electricFenceIpAddress",
                                )}
                              />

                              <FieldError field="electricFenceIpAddress" />
                            </div>

                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <FloatingInput
                                type="number"
                                label="Port*"
                                value={electricFencePort}
                                onChange={(e: any) => {
                                  setElectricFencePort(e.target.value);
                                  clearFieldError("electricFencePort");
                                }}
                                style={inputWithErrorStyle("electricFencePort")}
                              />

                              <FieldError field="electricFencePort" />
                            </div>

                            <select
                              value={electricFenceFirmware}
                              onChange={(e) =>
                                setElectricFenceFirmware(e.target.value)
                              }
                              style={{
                                padding: "8px 12px",
                                borderRadius: 6,
                                border: `1px solid ${theme.colors.border}`,
                                background: theme.colors.surface,
                                color: theme.colors.textPrimary,
                              }}
                            >
                              <option value="new">New Firmware</option>
                              <option value="old">Old Firmware</option>
                            </select>
                          </>
                        )}

                        {/* SIGNAL ANALYZER */}
                        {isSignalAnalyzerSelected && (
                          <>
                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <FloatingInput
                                label="Signal Source*"
                                value={signalSource}
                                onChange={(e: any) => {
                                  setSignalSource(e.target.value);
                                  clearFieldError("signalSource");
                                }}
                                style={inputWithErrorStyle("signalSource")}
                              />

                              <FieldError field="signalSource" />
                            </div>

                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <FloatingInput
                                type="number"
                                label="Frequency*"
                                value={String(frequency)}
                                onChange={(e: any) => {
                                  setFrequency(Number(e.target.value));
                                  clearFieldError("frequency");
                                }}
                                style={inputWithErrorStyle("frequency")}
                              />

                              <FieldError field="frequency" />
                            </div>

                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <FloatingInput
                                label="IP Address*"
                                value={ipAddress}
                                onChange={(e: any) => {
                                  setIpAddress(e.target.value);
                                  clearFieldError("ipAddress");
                                }}
                                style={inputWithErrorStyle("ipAddress")}
                              />

                              <FieldError field="ipAddress" />
                            </div>

                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <FloatingInput
                                type="number"
                                label="Port*"
                                value={port}
                                onChange={(e: any) => {
                                  setPort(e.target.value);
                                  clearFieldError("port");
                                }}
                                style={inputWithErrorStyle("port")}
                              />

                              <FieldError field="port" />
                            </div>

                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <select
                                value={signalAnalyzerStatus}
                                onChange={(e) => {
                                  setSignalAnalyzerStatus(e.target.value);
                                  clearFieldError("signalAnalyzerStatus");
                                }}
                                style={{
                                  padding: "8px 12px",
                                  borderRadius: 6,
                                  border: `1px solid ${
                                    fieldErrors.signalAnalyzerStatus
                                      ? "#ff4d6d"
                                      : theme.colors.border
                                  }`,
                                  background: theme.colors.surface,
                                  color: theme.colors.textPrimary,
                                }}
                              >
                                <option value="ACTIVE">ACTIVE</option>
                                <option value="INACTIVE">INACTIVE</option>
                              </select>

                              <FieldError field="signalAnalyzerStatus" />
                            </div>

                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <select
                                value={operatorId}
                                onChange={(e) => {
                                  setOperatorId(e.target.value);
                                  clearFieldError("operatorId");
                                }}
                                style={{
                                  padding: "8px 12px",
                                  borderRadius: 6,
                                  border: `1px solid ${
                                    fieldErrors.operatorId
                                      ? "#ff4d6d"
                                      : theme.colors.border
                                  }`,
                                  background: theme.colors.surface,
                                  color: theme.colors.textPrimary,
                                }}
                              >
                                <option value="">Operator ID*</option>

                                <option value="1">1</option>
                                <option value="2">2</option>
                                <option value="3">3</option>
                              </select>

                              <FieldError field="operatorId" />
                            </div>
                          </>
                        )}

                        {/* PIDs */}
                        {isPidsSelected && (
                          <>
                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <FloatingInput
                                label="IP Address*"
                                value={pidsIpAddress}
                                onChange={(e: any) => {
                                  setPidsIpAddress(e.target.value);
                                  clearFieldError("pidsIpAddress");
                                }}
                                style={inputWithErrorStyle("pidsIpAddress")}
                              />

                              <FieldError field="pidsIpAddress" />
                            </div>

                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <FloatingInput
                              type="number"
                              label="Port*"
                              value={pidsPort}
                              onChange={(e: any) =>
                                setPidsPort(e.target.value)
                              }
                            />
                            <FloatingInput
                                type="number"
                                label="Unit ID (1-10)*"
                                value={pidsUnitId}
                                onChange={(e: any) => {
                                  setPidsUnitId(e.target.value);
                                  clearFieldError("pidsUnitId");
                                }}
                                style={inputWithErrorStyle("pidsUnitId")}
                              />

                              <FieldError field="pidsUnitId" />
                            </div>

                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <label
                                style={{
                                  fontSize: 12,
                                  color: fieldErrors.pidsExcelFile
                                    ? "#ff4d6d"
                                    : theme.colors.textSecondary,
                                  marginLeft: 12,
                                }}
                              >
                                Map Configuration (Excel)*
                              </label>

                              <input
                                type="file"
                                accept=".xlsx,.xls"
                                onChange={(e) => {
                                  if (
                                    e.target.files &&
                                    e.target.files.length > 0
                                  ) {
                                    setPidsExcelFile(e.target.files[0]);
                                    clearFieldError("pidsExcelFile");
                                  }
                                }}
                                style={{
                                  padding: "8px 12px",
                                  border: `1px solid ${
                                    fieldErrors.pidsExcelFile
                                      ? "#ff4d6d"
                                      : theme.colors.border
                                  }`,
                                  borderRadius: theme.radius.sm,
                                  background: theme.colors.surface,
                                  color: theme.colors.textPrimary,
                                }}
                              />

                              <FieldError field="pidsExcelFile" />
                            </div>
                          </>
                        )}

                        {/* ===================== RADAR ===================== */}
                        {/* {isRadarSelected && (
                          <select
                            value={c2Status}
                            onChange={(e) => setC2Status(e.target.value)}
                            style={{
                              background: theme.colors.surface,
                              color: theme.colors.textPrimary,
                              border: `1px solid ${theme.colors.border}`,
                              borderRadius: theme.radius.md,
                              padding: "8px 12px",
                              fontFamily: theme.typography.fontFamily,
                              appearance: "none",
                              WebkitAppearance: "none",
                              MozAppearance: "none",
                            }}
                          >
                            <option
                              value="ACTIVE"
                              style={{
                                background: theme.colors.surface,
                                color: theme.colors.textPrimary,
                              }}
                            >
                              ACTIVE
                            </option>

                            <option
                              value="INACTIVE"
                              style={{
                                background: theme.colors.surface,
                                color: theme.colors.textPrimary,
                              }}
                            >
                              INACTIVE
                            </option>
                          </select>
                        )} */}
                        {/* C2 NODE */}
                        {!isDirectionFinderSelected &&
                          !isJammerSelected &&
                          !isVehicleSelected &&
                          !isSignalAnalyzerSelected &&
                          !isElectricFenceSelected &&
                          !isPidsSelected && (
                            <>
                              <select
                                value={c2Status}
                                onChange={(e) => setC2Status(e.target.value)}
                                style={selectStyle}
                              >
                                <option value="ACTIVE">ACTIVE</option>
                                <option value="INACTIVE">INACTIVE</option>
                              </select>

                              <div
                                style={{
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: 4,
                                }}
                              >
                                <FloatingInput
                                  type="number"
                                  label="Height*"
                                  value={heightM}
                                  onChange={(e: any) => {
                                    setHeightM(e.target.value);
                                    clearFieldError("heightM");
                                  }}
                                  style={inputWithErrorStyle("heightM")}
                                />

                                <FieldError field="heightM" />
                              </div>

                              <div
                                style={{
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: 4,
                                }}
                              >
                                <FloatingInput
                                  type="number"
                                  label="Bearing*"
                                  value={bearingDeg}
                                  onChange={(e: any) => {
                                    setBearingDeg(e.target.value);
                                    clearFieldError("bearingDeg");
                                  }}
                                  style={inputWithErrorStyle("bearingDeg")}
                                />

                                <FieldError field="bearingDeg" />
                              </div>

                              <div
                                style={{
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: 4,
                                }}
                              >
                                <FloatingInput
                                  type="number"
                                  label="FOV*"
                                  value={fovDeg}
                                  onChange={(e: any) => {
                                    setFovDeg(e.target.value);
                                    clearFieldError("fovDeg");
                                  }}
                                  style={inputWithErrorStyle("fovDeg")}
                                />

                                <FieldError field="fovDeg" />
                              </div>
                            </>
                          )}

                        {/* VEHICLE */}
                        {isVehicleSelected && (
                          <>
                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <FloatingInput
                                label="Vehicle Number*"
                                value={vehicleNumber}
                                onChange={(e: any) => {
                                  setVehicleNumber(e.target.value);
                                  clearFieldError("vehicleNumber");
                                }}
                                style={inputWithErrorStyle("vehicleNumber")}
                              />

                              <FieldError field="vehicleNumber" />
                            </div>

                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <label
                                style={{
                                  fontSize: 11,
                                  color: "inherit",
                                }}
                              >
                                Vehicle Sub-Type
                              </label>

                              <select
                                value={vehicleSubType}
                                onChange={(e) =>
                                  setVehicleSubType(e.target.value)
                                }
                                style={{
                                  padding: "8px 12px",
                                  borderRadius: 6,
                                  border: "1px solid #ccc",
                                  background: "inherit",
                                }}
                              >
                                <option value="VEHICLE_ARMORED">Armored</option>
                                <option value="VEHICLE_PATROL">Patrol</option>
                                <option value="VEHICLE_TRUCK">Truck</option>
                                <option value="VEHICLE_MEDICAL">Medical</option>
                                <option value="VEHICLE_CONVOY">Convoy</option>
                              </select>
                            </div>

                            <FloatingInput
                              label="Manufacturer"
                              value={vehicleManufacturer}
                              onChange={(e: any) =>
                                setVehicleManufacturer(e.target.value)
                              }
                            />

                            <FloatingInput
                              label="Model"
                              value={vehicleModel}
                              onChange={(e: any) =>
                                setVehicleModel(e.target.value)
                              }
                            />

                            <FloatingInput
                              label="Fuel Type"
                              value={vehicleFuelType}
                              onChange={(e: any) =>
                                setVehicleFuelType(e.target.value)
                              }
                            />

                            <FloatingInput
                              type="number"
                              label="Crew Capacity"
                              value={vehicleCrew}
                              onChange={(e: any) =>
                                setVehicleCrew(e.target.value)
                              }
                            />

                            <FloatingInput
                              type="number"
                              label="Max Speed (km/h)"
                              value={vehicleMaxSpeed}
                              onChange={(e: any) =>
                                setVehicleMaxSpeed(e.target.value)
                              }
                            />

                            <FloatingInput
                              label="IMEI Number"
                              value={vehicleImei}
                              onChange={(e: any) =>
                                setVehicleImei(e.target.value)
                              }
                            />

                            <FloatingInput
                              label="SIM Number"
                              value={vehicleSim}
                              onChange={(e: any) =>
                                setVehicleSim(e.target.value)
                              }
                            />
                          </>
                        )}
                      </div>

                      <button
                        onClick={handleCreateAsset}
                        disabled={creating}
                        style={{
                          width: "fit-content",

                          cursor: creating ? "not-allowed" : "pointer",

                          border: "none",

                          padding: "10px 18px",

                          borderRadius: 14,

                          fontWeight: 700,

                          color: "#ffffff",

                          transition: "all .3s ease",

                          opacity: creating ? 0.7 : 1,

                          background:
                            theme.mode === "dark"
                              ? "linear-gradient(135deg,#00E5FF,#0077FF)"
                              : "linear-gradient(135deg,#2563EB,#3B82F6)",

                          boxShadow:
                            theme.mode === "dark"
                              ? "0 8px 25px rgba(0,229,255,.25)"
                              : "0 8px 25px rgba(37,99,235,.20)",
                        }}
                      >
                        {creating ? "Adding..." : "Add Asset"}
                      </button>
                    </div>

                    {/* ================= TABLE ================= */}
                    <div
                      style={{
                        border: `1px solid ${theme.colors.border}`,
                        borderRadius: theme.radius.lg,
                        overflow: "hidden",
                        background: theme.colors.surfaceAlt,
                      }}
                    >
                      <div style={{ overflowX: "auto" }}>
                        <table
                          style={{ width: "100%", borderCollapse: "collapse" }}
                        >
                          <thead style={{ background: theme.colors.surface }}>
                            <tr>
                              <th style={thStyle(theme)}>Name</th>
                              <th style={thStyle(theme)}>Lat</th>
                              <th style={thStyle(theme)}>Long</th>
                              {!isSignalAnalyzerSelected && !isElectricFenceSelected && !isPidsSelected && !isVehicleSelected && (
                                <th style={thStyle(theme)}>
                                  Circle Range (km)
                                </th>
                              )}
                              {isPidsSelected && (
                                <>
                                  <th style={thStyle(theme)}>IP Address</th>
                                  <th style={thStyle(theme)}>Port</th>
                                  {/* <th style={thStyle(theme)}>Unit ID</th> */}
                                </>
                              )}

                              {isDirectionFinderSelected ? (
                                <>
                                  <th style={thStyle(theme)}>Manufacturer</th>
                                  <th style={thStyle(theme)}>Model</th>
                                  <th style={thStyle(theme)}>Serial</th>
                                  <th style={thStyle(theme)}>Mission Domain</th>
                                  <th style={thStyle(theme)}>
                                    Network Node ID
                                  </th>
                                  <th style={thStyle(theme)}>IP Address</th>
                                  <th style={thStyle(theme)}>Port</th>
                                  <th style={thStyle(theme)}>RF Min MHz</th>
                                  <th style={thStyle(theme)}>RF Max MHz</th>
                                  <th style={thStyle(theme)}>Security</th>
                                </>
                              ) : isJammerSelected ? (
                                <>
                                  <th style={thStyle(theme)}>Manufacturer</th>
                                  <th style={thStyle(theme)}>Model</th>
                                  <th style={thStyle(theme)}>Serial</th>
                                  <th style={thStyle(theme)}>Subtype</th>
                                  <th style={thStyle(theme)}>IP Address</th>
                                  <th style={thStyle(theme)}>Port</th>
                                  <th style={thStyle(theme)}>RF Min MHz</th>
                                  <th style={thStyle(theme)}>RF Max MHz</th>
                                  <th style={thStyle(theme)}>Security</th>
                                </>
                              ) : isElectricFenceSelected ? (
                                <>
                                  <th style={thStyle(theme)}>IP Address</th>
                                  <th style={thStyle(theme)}>Port</th>
                                  <th style={thStyle(theme)}>Firmware</th>
                                </>

                              ) : isVehicleSelected ? (
                                <>
                                  <th style={thStyle(theme)}>vehicle number</th>
                                  <th style={thStyle(theme)}>Vehicle Subtype</th>
                                  <th style={thStyle(theme)}>Manufacturer</th>
                                  <th style={thStyle(theme)}>Model</th>
                                  <th style={thStyle(theme)}>Fuel Type</th>
                                  <th style={thStyle(theme)}>Crew Capacity</th>
                                  <th style={thStyle(theme)}>Max Speed</th>
                                  <th style={thStyle(theme)}>IMEI Number</th>
                                  <th style={thStyle(theme)}>Sim Number</th>
                                </>


                              ) : isSignalAnalyzerSelected ? (
                                <>
                                  <th style={thStyle(theme)}>Signal Source</th>
                                  <th style={thStyle(theme)}>Frequency</th>
                                  <th style={thStyle(theme)}>IP Address</th>
                                  <th style={thStyle(theme)}>Port</th>
                                  <th style={thStyle(theme)}>Status</th>
                                  <th style={thStyle(theme)}>Operator ID</th>
                                </>
                              ) : !isPidsSelected && !isVehicleSelected && !isElectricFenceSelected ? (
                                <>
                                  <th style={thStyle(theme)}>Status</th>
                                  <th style={thStyle(theme)}>Height</th>
                                  <th style={thStyle(theme)}>Bearing</th>
                                  <th style={thStyle(theme)}>FOV</th>
                                </>
                              ) : null}

                              <th style={thStyle(theme)}>Actions</th>
                            </tr>
                          </thead>

                          <tbody>
                            {filteredAssets.map((asset) => (
                              <tr
                                key={asset.id}
                                onClick={
                                  isElectricFenceSelected
                                    ? () => setSelectedFenceAssetId(asset.id)
                                    : undefined
                                }
                                style={{
                                  borderTop: `1px solid ${theme.colors.border}`,
                                  cursor: isElectricFenceSelected
                                    ? "pointer"
                                    : "default",
                                  background:
                                    isElectricFenceSelected &&
                                    selectedFenceAssetId === asset.id
                                      ? "rgba(17,193,202,0.10)"
                                      : "transparent",
                                }}
                              >
                                <td style={tdStyle(theme)}>{asset.name}</td>
                                <td style={tdStyle(theme)}>{asset.latitude}</td>
                                <td style={tdStyle(theme)}>
                                  {asset.longitude}
                                </td>
                                {!isSignalAnalyzerSelected && !isElectricFenceSelected && !isPidsSelected &&  !isVehicleSelected && (
                                  <td style={tdStyle(theme)}>
                                    {asset.range_m && asset.range_m > 0
                                      ? (asset.range_m / 1000).toFixed(2)
                                      : "-"}
                                  </td>
                                )}

                                {isPidsSelected && (
                                  <>
                                    <td style={tdStyle(theme)}>{asset.ip_address ?? "-"}</td>
                                    <td style={tdStyle(theme)}>{asset.port ?? "-"}</td>
                                    {/* <td style={tdStyle(theme)}>{asset.unit_id ?? "-"}</td> */}
                                  </>
                                )}

                                {isDirectionFinderSelected && (
                                  <>
                                    <td style={tdStyle(theme)}>
                                      {directionFinderProfileByAssetId[asset.id]
                                        ?.manufacturer ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {directionFinderProfileByAssetId[asset.id]
                                        ?.model_number ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {directionFinderProfileByAssetId[asset.id]
                                        ?.serial_number ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {directionFinderProfileByAssetId[asset.id]
                                        ?.mission_domain ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {directionFinderProfileByAssetId[asset.id]
                                        ?.network_node_id ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {directionFinderProfileByAssetId[asset.id]
                                        ?.primary_ipv4 ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {directionFinderProfileByAssetId[asset.id]
                                        ?.port ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {directionFinderProfileByAssetId[asset.id]
                                        ?.rf_min_mhz ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {directionFinderProfileByAssetId[asset.id]
                                        ?.rf_max_mhz ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {directionFinderProfileByAssetId[asset.id]
                                        ?.security_classification ?? "-"}
                                    </td>
                                  </>
                                )}

                                {isJammerSelected && (
                                  <>
                                    <td style={tdStyle(theme)}>
                                      {jammerProfileByAssetId[asset.id]
                                        ?.manufacturer ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {jammerProfileByAssetId[asset.id]
                                        ?.model_number ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {jammerProfileByAssetId[asset.id]
                                        ?.serial_number ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {jammerProfileByAssetId[asset.id]
                                        ?.jammer_subtype ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {jammerProfileByAssetId[asset.id]
                                        ?.ip_address ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {jammerProfileByAssetId[asset.id]?.port ??
                                        "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {jammerProfileByAssetId[asset.id]
                                        ?.rf_coverage_min_mhz ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {jammerProfileByAssetId[asset.id]
                                        ?.rf_coverage_max_mhz ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {jammerProfileByAssetId[asset.id]
                                        ?.security_classification ?? "-"}
                                    </td>
                                  </>
                                )}

                                {isVehicleSelected && (
                                  <>
                                    <td style={tdStyle(theme)}>
                                      {vehicleProfileByAssetId[asset.id]?.vehicle_number ?? "-"}
                                    </td>

                                    <td style={tdStyle(theme)}>
                                      {vehicleProfileByAssetId[asset.id]?.vehicle_type ?? "-"}
                                    </td>

                                    <td style={tdStyle(theme)}>
                                      {vehicleProfileByAssetId[asset.id]?.manufacturer ?? "-"}
                                    </td>

                                    <td style={tdStyle(theme)}>
                                      {vehicleProfileByAssetId[asset.id]?.model ?? "-"}
                                    </td>

                                    <td style={tdStyle(theme)}>
                                      {vehicleProfileByAssetId[asset.id]?.fuel_type ?? "-"}
                                    </td>

                                    <td style={tdStyle(theme)}>
                                      {vehicleProfileByAssetId[asset.id]?.crew_capacity ?? "-"}
                                    </td>

                                    <td style={tdStyle(theme)}>
                                      {vehicleProfileByAssetId[asset.id]?.max_speed ?? "-"}
                                    </td>

                                    <td style={tdStyle(theme)}>
                                      {vehicleProfileByAssetId[asset.id]?.imei_number ?? "-"}
                                    </td>

                                    <td style={tdStyle(theme)}>
                                      {vehicleProfileByAssetId[asset.id]?.sim_number ?? "-"}
                                    </td>
                                  </>
                                )}

                                {isElectricFenceSelected && (
                                  <>
                                    <td style={tdStyle(theme)}>
                                      {electricFenceProfileByAssetId[asset.id]
                                        ?.ip_address ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {electricFenceProfileByAssetId[asset.id]
                                        ?.port ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {electricFenceProfileByAssetId[asset.id]
                                        ?.firmware_version ?? "-"}
                                    </td>
                                  </>
                                )}

                                {isSignalAnalyzerSelected && (
                                  <>
                                    <td style={tdStyle(theme)}>
                                      {asset.signal_source ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {asset.frequency ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {(asset as any).ip_address ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {(asset as any).port ?? "-"}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {asset.status}
                                    </td>
                                    <td style={tdStyle(theme)}>
                                      {(asset as any).operator_id ?? "-"}
                                    </td>
                                  </>
                                )}

                                {(isC2Selected || isRadarSelected) && (
                                  <>
                                    {/* STATUS */}
                                    <td style={tdStyle(theme)}>
                                      {asset.status ?? "-"}
                                    </td>

                                    {/* HEIGHT */}
                                    <td style={tdStyle(theme)}>
                                      {(asset as any).height_m ?? "-"}
                                    </td>

                                    {/* BEARING */}
                                    <td style={tdStyle(theme)}>
                                      {(asset as any).bearing_deg ?? "-"}
                                    </td>

                                    {/* FOV */}
                                    <td style={tdStyle(theme)}>
                                      {(asset as any).fov_deg ?? "-"}
                                    </td>
                                  </>
                                )}

                                <td style={tdStyle(theme)}>
                                  <div
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 12,
                                    }}
                                  >
                                    <button
                                      onClick={() => startEdit(asset)}
                                      title="Edit Asset"
                                      style={{
                                        background: "transparent",
                                        border: "none",
                                        padding: 0,
                                        cursor: "pointer",
                                      }}
                                    >
                                      <Pencil
                                        size={18}
                                        color={theme.colors.primary}
                                        strokeWidth={2.2}
                                      />
                                    </button>

                                    <button
                                      onClick={() =>
                                        handleDeleteAsset(asset.id, asset.name)
                                      }
                                      title="Delete Asset"
                                      style={{
                                        background: "transparent",
                                        border: "none",
                                        padding: 0,
                                        cursor: "pointer",
                                      }}
                                    >
                                      {deletingAssetId === asset.id ? (
                                        <Loader2
                                          size={18}
                                          color={theme.colors.primary}
                                          className="animate-spin"
                                        />
                                      ) : (
                                        <Trash2
                                          size={18}
                                          color={theme.colors.primary}
                                          strokeWidth={2.2}
                                        />
                                      )}
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}

                            {filteredAssets.length === 0 && !loading && (
                              <tr>
                                <td
                                  colSpan={20}
                                  style={{ padding: 20, textAlign: "center" }}
                                >
                                  No assets found
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* ================= EDIT FORM ================= */}

               {editingAssetId && (
  <div
    style={{
      position: "fixed",
      inset: 0,
      zIndex: 99999,
      background: "rgba(0, 0, 0, 0.55)",
      backdropFilter: "blur(6px)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: 24,
    }}
    onMouseDown={(e) => {
      if (e.target === e.currentTarget) {
        cancelEdit();
      }
    }}
  >
    <div
      style={{
        width: "min(1050px, 95vw)",
        maxHeight: "90vh",
        overflowY: "auto",

        background:
          theme.mode === "dark"
            ? "rgba(15, 23, 42, 0.98)"
            : "rgba(255, 255, 255, 0.98)",

        border: `1px solid ${theme.colors.border}`,
        borderRadius: 18,

        boxShadow:
          theme.mode === "dark"
            ? "0 25px 80px rgba(0, 0, 0, 0.65)"
            : "0 25px 80px rgba(0, 0, 0, 0.25)",

        position: "relative",
      }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* =========================================================
          HEADER
      ========================================================= */}
      <div
        style={{
          position: "sticky",
          top: 0,
          zIndex: 30,

          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",

          padding: "18px 24px",

          background:
            theme.mode === "dark"
              ? "rgba(15, 23, 42, 0.98)"
              : "rgba(255, 255, 255, 0.98)",

          borderBottom: `1px solid ${theme.colors.border}`,
        }}
      >
        <div>
          <h3
            style={{
              margin: 0,
              color: theme.colors.textPrimary,
              fontSize: 22,
              fontWeight: 700,
            }}
          >
            Edit Asset
          </h3>

          <div
            style={{
              marginTop: 4,
              fontSize: 12,
              color: theme.colors.textSecondary,
            }}
          >
            Update asset configuration and save your changes.
          </div>
        </div>

        <button
          type="button"
          onClick={cancelEdit}
          aria-label="Close"
          style={{
            width: 38,
            height: 38,
            borderRadius: 10,
            border: `1px solid ${theme.colors.border}`,

            background:
              theme.mode === "dark"
                ? "rgba(255,255,255,.05)"
                : "rgba(0,0,0,.03)",

            color: theme.colors.textPrimary,
            fontSize: 24,
            lineHeight: 1,
            cursor: "pointer",

            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          ×
        </button>
      </div>

      {/* =========================================================
          FORM BODY
      ========================================================= */}
      <div
        style={{
          padding: 24,
          overflow: "visible",
        }}
      >
        <div
          style={{
            ...formGrid,
            alignItems: "start",
            overflow: "visible",
          }}
        >
          {/* =====================================================
              BASIC FIELDS
          ===================================================== */}

          <EditField field="name">
            <FloatingInput
              value={editingName}
              onChange={(e: any) => {
                setEditingName(e.target.value);
                clearEditFieldError("name");
              }}
              label="Name*"
            />
          </EditField>

          {!isPidsSelected && (
            <>
              <EditField field="latitude">
                <FloatingInput
                  value={editingLatitude}
                  onChange={(e: any) => {
                    setEditingLatitude(e.target.value);
                    clearEditFieldError("latitude");
                  }}
                  label="Lat*"
                  type="number"
                />
              </EditField>

              <EditField field="longitude">
                <FloatingInput
                  value={editingLongitude}
                  onChange={(e: any) => {
                    setEditingLongitude(e.target.value);
                    clearEditFieldError("longitude");
                  }}
                  label="Long*"
                  type="number"
                />
              </EditField>
            </>
          )}

          {!isSignalAnalyzerSelected && !isElectricFenceSelected && !isPidsSelected && (
            <EditField field="range">
              <FloatingInput
                value={editingRangeM}
                onChange={(e: any) => {
                  setEditingRangeM(e.target.value);
                  clearEditFieldError("range");
                }}
                label="Circle Range (km)*"
              />
            </EditField>
          )}

                              {isPidsSelected && (
                                <>
                                  <FloatingInput value={editingPidsIpAddress} onChange={(e: any) => setEditingPidsIpAddress(e.target.value)} label="IP Address*" />
                                  <FloatingInput value={editingPidsPort} onChange={(e: any) => setEditingPidsPort(e.target.value)} label="Port*" type="number" />
                                  <FloatingInput value={editingPidsUnitId} onChange={(e: any) => setEditingPidsUnitId(e.target.value)} label="Unit ID (1-10)*" type="number" />
                                  <div>
                                    <label style={{ display: "block", fontSize: "0.8rem", color: theme.colors.textMuted, marginBottom: theme.spacing.xs }}>
                                      Update Map Configuration (Excel)
                                    </label>
                                    <input
                                      type="file"
                                      accept=".xlsx, .xls"
                                      onChange={(e) => setEditingPidsExcelFile(e.target.files ? e.target.files[0] : null)}
                                      style={{ padding: theme.spacing.sm, border: `1px solid ${theme.colors.border}`, borderRadius: theme.radius.md, width: "100%", background: theme.colors.surface }}
                                    />
                                  </div>
                                </>
                              )}

          {/* =====================================================
              DIRECTION FINDER
          ===================================================== */}

          {isDirectionFinderSelected && (
            <>
              <EditField field="dfManufacturer">
                <FloatingInput
                  label="Manufacturer"
                  value={editingDfManufacturer}
                  onChange={(e: any) =>
                    setEditingDfManufacturer(e.target.value)
                  }
                />
              </EditField>

              <EditField field="dfNetworkNodeId">
                <FloatingInput
                  label="Network Node Id*"
                  value={editingdfNetworkNodeId}
                  onChange={(e: any) => {
                    setEditingdfNetworkNodeId(e.target.value);
                    clearEditFieldError("dfNetworkNodeId");
                  }}
                />
              </EditField>

              <EditField field="dfIpv4">
                <FloatingInput
                  label="IP Address*"
                  value={editingdfIpv4}
                  onChange={(e: any) => {
                    setEditingdfIpv4(e.target.value);
                    clearEditFieldError("dfIpv4");
                  }}
                />
              </EditField>

              <EditField field="dfPort">
                <FloatingInput
                  label="Port*"
                  type="number"
                  value={editdfPort}
                  onChange={(e: any) => {
                    setEditingdfPort(e.target.value);
                    clearEditFieldError("dfPort");
                  }}
                />
              </EditField>

              <EditField field="dfModelNumber">
                <FloatingInput
                  label="Model Number"
                  value={editingDfModelNumber}
                  onChange={(e: any) =>
                    setEditingDfModelNumber(e.target.value)
                  }
                />
              </EditField>

              <EditField field="dfSerialNumber">
                <FloatingInput
                  label="Serial Number"
                  value={editingDfSerialNumber}
                  onChange={(e: any) =>
                    setEditingDfSerialNumber(e.target.value)
                  }
                />
              </EditField>

              <EditField field="dfPlatformClass">
                <FloatingInput
                  label="Platform Class"
                  value={editingDfPlatformClass}
                  onChange={(e: any) =>
                    setEditingDfPlatformClass(e.target.value)
                  }
                />
              </EditField>

              <EditField field="dfMobilityClass">
                <FloatingInput
                  label="Mobility Class"
                  value={editingDfMobilityClass}
                  onChange={(e: any) =>
                    setEditingDfMobilityClass(e.target.value)
                  }
                />
              </EditField>

              <EditField field="dfMissionDomain">
                <FloatingInput
                  label="Mission Domain"
                  value={editingDfMissionDomain}
                  onChange={(e: any) =>
                    setEditingDfMissionDomain(e.target.value)
                  }
                />
              </EditField>

              <EditField field="dfAntennaArrayType">
                <FloatingInput
                  label="Antenna Array Type"
                  value={editingDfAntennaArrayType}
                  onChange={(e: any) =>
                    setEditingDfAntennaArrayType(e.target.value)
                  }
                />
              </EditField>

              <EditField field="dfRfMinMhz">
                <FloatingInput
                  type="number"
                  label="RF Min MHz*"
                  value={editingDfRfMinMhz}
                  onChange={(e: any) => {
                    setEditingDfRfMinMhz(e.target.value);
                    clearEditFieldError("dfRfMinMhz");
                  }}
                />
              </EditField>

              <EditField field="dfRfMaxMhz">
                <FloatingInput
                  type="number"
                  label="RF Max MHz*"
                  value={editingDfRfMaxMhz}
                  onChange={(e: any) => {
                    setEditingDfRfMaxMhz(e.target.value);
                    clearEditFieldError("dfRfMaxMhz");
                  }}
                />
              </EditField>

              <EditField field="dfSecurityClassification">
                <FloatingInput
                  label="Security Classification"
                  value={editingDfSecurityClassification}
                  onChange={(e: any) =>
                    setEditingDfSecurityClassification(e.target.value)
                  }
                />
              </EditField>
            </>
          )}

          {/* =====================================================
              JAMMER
          ===================================================== */}

          {isJammerSelected && (
            <>
              <EditField field="jammerManufacturer">
                <FloatingInput
                  label="Manufacturer*"
                  value={editingJammerManufacturer}
                  onChange={(e: any) => {
                    setEditingJammerManufacturer(e.target.value);
                    clearEditFieldError("jammerManufacturer");
                  }}
                />
              </EditField>

              <EditField field="jammerModelNumber">
                <FloatingInput
                  label="Model Number*"
                  value={editingJammerModelNumber}
                  onChange={(e: any) => {
                    setEditingJammerModelNumber(e.target.value);
                    clearEditFieldError("jammerModelNumber");
                  }}
                />
              </EditField>

              <EditField field="jammerSerialNumber">
                <FloatingInput
                  label="Serial Number*"
                  value={editingJammerSerialNumber}
                  onChange={(e: any) => {
                    setEditingJammerSerialNumber(e.target.value);
                    clearEditFieldError("jammerSerialNumber");
                  }}
                />
              </EditField>

              <EditField field="jammerSubtype">
                <FloatingInput
                  label="Jammer Subtype*"
                  value={editingJammerSubtype}
                  onChange={(e: any) => {
                    setEditingJammerSubtype(e.target.value);
                    clearEditFieldError("jammerSubtype");
                  }}
                />
              </EditField>

              <EditField field="jammerMissionDomain">
                <FloatingInput
                  label="Mission Domain*"
                  value={editingJammerMissionDomain}
                  onChange={(e: any) => {
                    setEditingJammerMissionDomain(e.target.value);
                    clearEditFieldError("jammerMissionDomain");
                  }}
                />
              </EditField>

              <EditField field="jammerPlatformType">
                <FloatingInput
                  label="Platform Type*"
                  value={editingJammerPlatformType}
                  onChange={(e: any) => {
                    setEditingJammerPlatformType(e.target.value);
                    clearEditFieldError("jammerPlatformType");
                  }}
                />
              </EditField>

              <EditField field="jammerIpAddress">
                <FloatingInput
                  label="IP Address*"
                  value={editingJammerIpAddress}
                  onChange={(e: any) => {
                    setEditingJammerIpAddress(e.target.value);
                    clearEditFieldError("jammerIpAddress");
                  }}
                />
              </EditField>

              <EditField field="jammerPort">
                <FloatingInput
                  type="number"
                  label="Port*"
                  value={editingJammerPort}
                  onChange={(e: any) => {
                    setEditingJammerPort(e.target.value);
                    clearEditFieldError("jammerPort");
                  }}
                />
              </EditField>

              <EditField field="jammerRfMinMhz">
                <FloatingInput
                  type="number"
                  label="RF Min MHz*"
                  value={editingJammerRfMinMhz}
                  onChange={(e: any) => {
                    setEditingJammerRfMinMhz(e.target.value);
                    clearEditFieldError("jammerRfMinMhz");
                  }}
                />
              </EditField>

              <EditField field="jammerRfMaxMhz">
                <FloatingInput
                  type="number"
                  label="RF Max MHz*"
                  value={editingJammerRfMaxMhz}
                  onChange={(e: any) => {
                    setEditingJammerRfMaxMhz(e.target.value);
                    clearEditFieldError("jammerRfMaxMhz");
                  }}
                />
              </EditField>

              <EditField field="jammerSecurityClassification">
                <FloatingInput
                  label="Security Classification*"
                  value={editingJammerSecurityClassification}
                  onChange={(e: any) => {
                    setEditingJammerSecurityClassification(e.target.value);
                    clearEditFieldError("jammerSecurityClassification");
                  }}
                />
              </EditField>
            </>
          )}

          {/* =====================================================
              C2 / RADAR
          ===================================================== */}

          {(isC2Selected || isRadarSelected) && (
            <>
              <div
                style={{
                  minWidth: 0,
                  width: "100%",
                  display: "flex",
                  flexDirection: "column",
                }}
              >
                <select
                  value={editingC2Status}
                  onChange={(e) => setEditingC2Status(e.target.value)}
                  style={{
                    padding: "8px 12px",
                    borderRadius: 6,
                    border: `1px solid ${theme.colors.border}`,
                    background: theme.colors.surface,
                    color: theme.colors.textPrimary,
                    minHeight: 42,
                    width: "100%",
                  }}
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="INACTIVE">INACTIVE</option>
                </select>
              </div>

              <EditField field="height">
                <FloatingInput
                  type="number"
                  label="Height*"
                  value={editingHeightM}
                  onChange={(e: any) => {
                    setEditingHeightM(e.target.value);
                    clearEditFieldError("height");
                  }}
                />
              </EditField>

              <EditField field="bearing">
                <FloatingInput
                  type="number"
                  label="Bearing*"
                  value={editingBearingDeg}
                  onChange={(e: any) => {
                    setEditingBearingDeg(e.target.value);
                    clearEditFieldError("bearing");
                  }}
                />
              </EditField>

              <EditField field="fov">
                <FloatingInput
                  type="number"
                  label="FOV*"
                  value={editingFovDeg}
                  onChange={(e: any) => {
                    setEditingFovDeg(e.target.value);
                    clearEditFieldError("fov");
                  }}
                />
              </EditField>
            </>
          )}

          {/* =====================================================
              ELECTRIC FENCE
          ===================================================== */}

                          {isVehicleSelected && (
                            <>
                              <FloatingInput
                                label="Vehicle Number*"
                                value={editVehicleNumber}
                                onChange={(e: any) => setEditVehicleNumber(e.target.value)}
                              />
                              <div
                                style={{
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: 4,
                                }}
                              >
                                <label style={{ fontSize: 11, color: "inherit" }}>
                                  Vehicle Sub-Type
                                </label>
                                <select
                                  value={editVehicleSubType}
                                  onChange={(e) => setEditVehicleSubType(e.target.value)}
                                  style={{
                                    padding: "8px 12px",
                                    borderRadius: 6,
                                    border: "1px solid #ccc",
                                    background: "inherit",
                                  }}
                                >
                                  <option value="VEHICLE_ARMORED">Armored</option>
                                  <option value="VEHICLE_PATROL">Patrol</option>
                                  <option value="VEHICLE_TRUCK">Truck</option>
                                  <option value="VEHICLE_MEDICAL">Medical</option>
                                  <option value="VEHICLE_CONVOY">Convoy</option>
                                </select>
                              </div>
                              <FloatingInput
                                label="Manufacturer"
                                value={editVehicleManufacturer}
                                onChange={(e: any) => setEditVehicleManufacturer(e.target.value)}
                              />
                              <FloatingInput
                                label="Model"
                                value={editVehicleModel}
                                onChange={(e: any) => setEditVehicleModel(e.target.value)}
                              />
                              <FloatingInput
                                label="Fuel Type"
                                value={editVehicleFuelType}
                                onChange={(e: any) => setEditVehicleFuelType(e.target.value)}
                              />
                              <FloatingInput
                                type="number"
                                label="Crew Capacity"
                                value={editVehicleCrew}
                                onChange={(e: any) => setEditVehicleCrew(e.target.value)}
                              />
                              <FloatingInput
                                type="number"
                                label="Max Speed (km/h)"
                                value={editVehicleMaxSpeed}
                                onChange={(e: any) => setEditVehicleMaxSpeed(e.target.value)}
                              />
                              <FloatingInput
                                label="IMEI Number"
                                value={editVehicleImei}
                                onChange={(e: any) => setEditVehicleImei(e.target.value)}
                              />
                              <FloatingInput
                                label="SIM Number"
                                value={editVehicleSim}
                                onChange={(e: any) => setEditVehicleSim(e.target.value)}
                              />
                            </>
                          )}

          {isElectricFenceSelected && (
            <>
              <EditField field="electricFenceIpAddress">
                <FloatingInput
                  label="IP Address*"
                  value={editingElectricFenceIpAddress}
                  onChange={(e: any) => {
                    setEditingElectricFenceIpAddress(e.target.value);
                    clearEditFieldError("electricFenceIpAddress");
                  }}
                />
              </EditField>

              <EditField field="electricFencePort">
                <FloatingInput
                  type="number"
                  label="Port*"
                  value={editingElectricFencePort}
                  onChange={(e: any) => {
                    setEditingElectricFencePort(e.target.value);
                    clearEditFieldError("electricFencePort");
                  }}
                />
              </EditField>

              <div
                style={{
                  minWidth: 0,
                  width: "100%",
                }}
              >
                <select
                  value={editingElectricFenceFirmware}
                  onChange={(e) =>
                    setEditingElectricFenceFirmware(e.target.value)
                  }
                  style={{
                    padding: "8px 12px",
                    borderRadius: 6,
                    border: `1px solid ${theme.colors.border}`,
                    background: theme.colors.surface,
                    color: theme.colors.textPrimary,
                    minHeight: 42,
                    width: "100%",
                  }}
                >
                  <option value="new">New Firmware</option>
                  <option value="old">Old Firmware</option>
                </select>
              </div>
            </>
          )}

          {/* =====================================================
              SIGNAL ANALYZER
          ===================================================== */}

          {isSignalAnalyzerSelected && (
            <>
              <EditField field="signalSource">
                <FloatingInput
                  label="Signal Source*"
                  value={signalSource}
                  onChange={(e: any) => {
                    setSignalSource(e.target.value);
                    clearEditFieldError("signalSource");
                  }}
                />
              </EditField>

              <EditField field="frequency">
                <FloatingInput
                  type="number"
                  label="Frequency*"
                  value={String(frequency)}
                  onChange={(e: any) => {
                    setFrequency(Number(e.target.value));
                    clearEditFieldError("frequency");
                  }}
                />
              </EditField>

              <EditField field="ipAddress">
                <FloatingInput
                  label="IP Address*"
                  value={ipAddress}
                  onChange={(e: any) => {
                    setIpAddress(e.target.value);
                    clearEditFieldError("ipAddress");
                  }}
                />
              </EditField>

              <EditField field="port">
                <FloatingInput
                  type="number"
                  label="Port*"
                  value={port}
                  onChange={(e: any) => {
                    setPort(e.target.value);
                    clearEditFieldError("port");
                  }}
                />
              </EditField>

              <div
                style={{
                  minWidth: 0,
                  width: "100%",
                }}
              >
                <select
                  value={signalAnalyzerStatus}
                  onChange={(e) =>
                    setSignalAnalyzerStatus(e.target.value)
                  }
                  style={{
                    padding: "8px 12px",
                    borderRadius: 6,
                    border: `1px solid ${theme.colors.border}`,
                    background: theme.colors.surface,
                    color: theme.colors.textPrimary,
                    minHeight: 42,
                    width: "100%",
                  }}
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="INACTIVE">INACTIVE</option>
                </select>
              </div>

              <EditField field="operatorId">
                <select
                  value={operatorId}
                  onChange={(e) => {
                    setOperatorId(e.target.value);
                    clearEditFieldError("operatorId");
                  }}
                  style={{
                    padding: "8px 12px",
                    borderRadius: 6,
                    border: `1px solid ${theme.colors.border}`,
                    background: theme.colors.surface,
                    color: theme.colors.textPrimary,
                    minHeight: 42,
                    width: "100%",
                  }}
                >
                  <option value="">Operator ID*</option>
                  <option value="1">1</option>
                  <option value="2">2</option>
                  <option value="3">3</option>
                </select>
              </EditField>
            </>
          )}

          {/* =====================================================
              PIDS
          ===================================================== */}

          {isPidsSelected && (
            <>
              <EditField field="pidsIpAddress">
                <FloatingInput
                  label="IP Address*"
                  value={editingPidsIpAddress}
                  onChange={(e: any) => {
                    setEditingPidsIpAddress(e.target.value);
                    clearEditFieldError("pidsIpAddress");
                  }}
                />
              </EditField>

              <EditField field="pidsUnitId">
                <FloatingInput
                  type="number"
                  label="Unit ID*"
                  value={editingPidsUnitId}
                  onChange={(e: any) => {
                    setEditingPidsUnitId(e.target.value);
                    clearEditFieldError("pidsUnitId");
                  }}
                />
              </EditField>

              <EditField field="pidsExcelFile">
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  <label
                    style={{
                      fontSize: 13,
                      color: theme.colors.textSecondary,
                    }}
                  >
                    Map Configuration (Excel)*
                  </label>

                  <input
                    type="file"
                    accept=".xlsx,.xls"
                    onChange={(e) => {
                      setEditingPidsExcelFile(
                        e.target.files?.[0] ?? null,
                      );
                      clearEditFieldError("pidsExcelFile");
                    }}
                    style={{
                      width: "100%",
                      color: theme.colors.textPrimary,
                    }}
                  />
                </div>
              </EditField>
            </>
          )}
        </div>

        {/* =========================================================
            FOOTER
        ========================================================= */}

        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            alignItems: "center",
            gap: 12,

            marginTop: 24,
            paddingTop: 18,

            borderTop: `1px solid ${theme.colors.border}`,
          }}
        >
          <button
            type="button"
            onClick={cancelEdit}
            style={{
              padding: "10px 20px",
              borderRadius: 12,
              border: `1px solid ${theme.colors.border}`,

              background:
                theme.mode === "dark"
                  ? "rgba(255,255,255,.06)"
                  : "#ffffff",

              color: theme.colors.textPrimary,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={() => handleSaveAsset(editingAssetId)}
            disabled={savingAssetId === editingAssetId}
            style={{
              padding: "10px 22px",
              borderRadius: 12,
              border: "none",

              background:
                theme.mode === "dark"
                  ? "linear-gradient(135deg,#00E5FF,#0077FF)"
                  : "linear-gradient(135deg,#2563EB,#3B82F6)",

              color: "#ffffff",
              fontWeight: 700,

              cursor:
                savingAssetId === editingAssetId
                  ? "not-allowed"
                  : "pointer",

              opacity:
                savingAssetId === editingAssetId ? 0.7 : 1,
            }}
          >
            {savingAssetId === editingAssetId
              ? "Saving..."
              : "Save"}
          </button>
        </div>
      </div>
    </div>
  </div>
)}
                  </div>

                  {/* {isElectricFenceSelected && (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: theme.spacing.sm,
                        height: "100%",
                      }}
                    >
                      <div
                        style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
                      >
                        <input
                          ref={fencePathFileInputRef}
                          type="file"
                          accept=".csv,.xlsx,.xls"
                          style={{ display: "none" }}
                          onChange={handleFencePathFileSelected}
                        />
                        <button
                          type="button"
                          onClick={() => fencePathFileInputRef.current?.click()}
                          disabled={uploadingPaths}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            border: `1px solid ${theme.colors.border}`,
                            borderRadius: theme.radius.md,
                            background: theme.colors.surfaceAlt,
                            color: theme.colors.textPrimary,
                            padding: "8px 14px",
                            cursor: uploadingPaths ? "not-allowed" : "pointer",
                            fontWeight: 600,
                            fontSize: 13,
                            opacity: uploadingPaths ? 0.6 : 1,
                          }}
                        >
                          <Upload size={14} />
                          {uploadingPaths
                            ? "Uploading..."
                            : "Upload Fence Paths"}
                        </button>
                        <button
                          type="button"
                          onClick={() => openPathModal("view")}
                          disabled={
                            !selectedFenceAssetId ||
                            !fencePathsByAssetId[selectedFenceAssetId]
                          }
                          title={
                            !selectedFenceAssetId ||
                            !fencePathsByAssetId[selectedFenceAssetId ?? ""]
                              ? "Select a fence device from the table first"
                              : "View fence path points"
                          }
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            border: `1px solid ${theme.colors.border}`,
                            borderRadius: theme.radius.md,
                            background: theme.colors.surfaceAlt,
                            color: theme.colors.textPrimary,
                            padding: "8px 14px",
                            cursor:
                              !selectedFenceAssetId ||
                              !fencePathsByAssetId[selectedFenceAssetId ?? ""]
                                ? "not-allowed"
                                : "pointer",
                            fontWeight: 600,
                            fontSize: 13,
                            opacity:
                              !selectedFenceAssetId ||
                              !fencePathsByAssetId[selectedFenceAssetId ?? ""]
                                ? 0.5
                                : 1,
                          }}
                        >
                          <Eye size={14} />
                          View Path
                        </button>
                        <button
                          type="button"
                          onClick={() => openPathModal("edit")}
                          disabled={
                            !selectedFenceAssetId ||
                            !fencePathsByAssetId[selectedFenceAssetId]
                          }
                          title={
                            !selectedFenceAssetId ||
                            !fencePathsByAssetId[selectedFenceAssetId ?? ""]
                              ? "Select a fence device from the table first"
                              : "Edit fence path points"
                          }
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            border: `1px solid ${theme.colors.border}`,
                            borderRadius: theme.radius.md,
                            background: theme.colors.primary,
                            color: "#fff",
                            padding: "8px 14px",
                            cursor:
                              !selectedFenceAssetId ||
                              !fencePathsByAssetId[selectedFenceAssetId ?? ""]
                                ? "not-allowed"
                                : "pointer",
                            fontWeight: 600,
                            fontSize: 13,
                            opacity:
                              !selectedFenceAssetId ||
                              !fencePathsByAssetId[selectedFenceAssetId ?? ""]
                                ? 0.5
                                : 1,
                          }}
                        >
                          <Pencil size={14} />
                          Edit Path
                        </button>
                      </div>
                      {pathUploadMessage && (
                        <div
                          style={{
                            fontSize: 12,
                            color: theme.colors.textSecondary,
                          }}
                        >
                          {pathUploadMessage}
                        </div>
                      )} */}

                      {/* <div style={{ border: `1px solid ${theme.colors.border}`, borderRadius: theme.radius.lg, overflow: "hidden", background: theme.colors.surfaceAlt, flex: 1, minHeight: 0 }}>
                      <MapView
                        assets={fenceMapAssets}
                        selectedAssetId={selectedFenceAssetId ?? undefined}
                        focusLocation={selectedFenceFocusLocation}
                        fencePaths={fenceMapPaths}
                        mapHeight="100%"
                        initialShowAlerts={false}
                        initialShowSignals={false}
                      />
                    </div> */}
                    {/* </div>
                  )} */}
                </div>

                {pathModalOpen && selectedFenceAssetId && (
                  <div
                    style={{
                      position: "fixed",
                      inset: 0,
                      zIndex: 3000,
                      background: "rgba(0,0,0,0.5)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                    onClick={closePathModal}
                  >
                    <div
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        background: theme.colors.surface,
                        borderRadius: theme.radius.lg,
                        border: `1px solid ${theme.colors.border}`,
                        width: "min(560px, 92vw)",
                        maxHeight: "80vh",
                        display: "grid",
                        gridTemplateRows: "auto 1fr auto",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: theme.spacing.md,
                          borderBottom: `1px solid ${theme.colors.border}`,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700 }}>
                            {pathModalMode === "edit"
                              ? "Edit Fence Path"
                              : "Fence Path"}{" "}
                            —{" "}
                            {
                              filteredAssets.find(
                                (a) => a.id === selectedFenceAssetId,
                              )?.name
                            }
                          </div>
                          <div
                            style={{
                              fontSize: 12,
                              color: theme.colors.textSecondary,
                            }}
                          >
                            {pathModalPoints.length} point
                            {pathModalPoints.length === 1 ? "" : "s"} (start →
                            end)
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={closePathModal}
                          style={{
                            border: "none",
                            background: "transparent",
                            cursor: "pointer",
                            color: theme.colors.textSecondary,
                          }}
                        >
                          <X size={18} />
                        </button>
                      </div>

                      <div
                        style={{
                          overflowY: "auto",
                          padding: theme.spacing.md,
                          display: "grid",
                          gap: 8,
                        }}
                      >
                        {pathModalError && (
                          <div
                            style={{ color: theme.colors.danger, fontSize: 13 }}
                          >
                            {pathModalError}
                          </div>
                        )}
                        {pathModalPoints.map((point, index) => {
                          const isEndpoint =
                            index === 0 || index === pathModalPoints.length - 1;
                          const label =
                            index === 0
                              ? "Start"
                              : index === pathModalPoints.length - 1
                                ? "End"
                                : `Mid ${index}`;
                          return (
                            <div
                              key={point.id}
                              style={{
                                display: "grid",
                                gridTemplateColumns:
                                  pathModalMode === "edit"
                                    ? "70px 1fr 1fr auto"
                                    : "70px 1fr 1fr",
                                gap: 8,
                                alignItems: "center",
                                padding: "6px 8px",
                                border: `1px solid ${theme.colors.border}`,
                                borderRadius: theme.radius.sm,
                                background: theme.colors.surfaceAlt,
                              }}
                            >
                              <span
                                style={{
                                  fontSize: 12,
                                  fontWeight: 600,
                                  color: theme.colors.textSecondary,
                                }}
                              >
                                {label}
                              </span>
                              {pathModalMode === "edit" ? (
                                <>
                                  <input
                                    type="number"
                                    defaultValue={point.lat}
                                    disabled={pathModalSaving === point.id}
                                    onBlur={(e) => {
                                      const lat = Number(e.target.value);
                                      if (
                                        Number.isFinite(lat) &&
                                        lat !== point.lat
                                      )
                                        handleUpdatePathPoint(
                                          point.id,
                                          lat,
                                          point.lon,
                                        );
                                    }}
                                    style={{
                                      padding: "6px 8px",
                                      borderRadius: 4,
                                      border: `1px solid ${theme.colors.border}`,
                                      background: theme.colors.surface,
                                      width: "100%",
                                    }}
                                  />
                                  <input
                                    type="number"
                                    defaultValue={point.lon}
                                    disabled={pathModalSaving === point.id}
                                    onBlur={(e) => {
                                      const lon = Number(e.target.value);
                                      if (
                                        Number.isFinite(lon) &&
                                        lon !== point.lon
                                      )
                                        handleUpdatePathPoint(
                                          point.id,
                                          point.lat,
                                          lon,
                                        );
                                    }}
                                    style={{
                                      padding: "6px 8px",
                                      borderRadius: 4,
                                      border: `1px solid ${theme.colors.border}`,
                                      background: theme.colors.surface,
                                      width: "100%",
                                    }}
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDeletePathPoint(point.id)
                                    }
                                    disabled={
                                      isEndpoint || pathModalSaving === point.id
                                    }
                                    title={
                                      isEndpoint
                                        ? "Start/End point can't be removed - edit its coordinates instead"
                                        : "Remove point"
                                    }
                                    style={{
                                      border: "none",
                                      background: "transparent",
                                      color: isEndpoint
                                        ? theme.colors.textSecondary
                                        : theme.colors.danger,
                                      cursor: isEndpoint
                                        ? "not-allowed"
                                        : "pointer",
                                      opacity: isEndpoint ? 0.4 : 1,
                                    }}
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                </>
                              ) : (
                                <>
                                  <span style={{ fontSize: 13 }}>
                                    {point.lat}
                                  </span>
                                  <span style={{ fontSize: 13 }}>
                                    {point.lon}
                                  </span>
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {pathModalMode === "edit" && (
                        <div
                          style={{
                            padding: theme.spacing.md,
                            borderTop: `1px solid ${theme.colors.border}`,
                            display: "grid",
                            gap: 8,
                          }}
                        >
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 600,
                              color: theme.colors.textSecondary,
                            }}
                          >
                            Add new point (nearest-fit will place it
                            automatically)
                          </div>
                          <div style={{ display: "flex", gap: 8 }}>
                            <input
                              type="number"
                              placeholder="Latitude"
                              value={newPointLat}
                              onChange={(e) => setNewPointLat(e.target.value)}
                              style={{
                                flex: 1,
                                padding: "8px 10px",
                                borderRadius: 6,
                                border: `1px solid ${theme.colors.border}`,
                                background: theme.colors.surfaceAlt,
                              }}
                            />
                            <input
                              type="number"
                              placeholder="Longitude"
                              value={newPointLon}
                              onChange={(e) => setNewPointLon(e.target.value)}
                              style={{
                                flex: 1,
                                padding: "8px 10px",
                                borderRadius: 6,
                                border: `1px solid ${theme.colors.border}`,
                                background: theme.colors.surfaceAlt,
                              }}
                            />
                            <button
                              type="button"
                              onClick={handleAddPathPoint}
                              disabled={pathModalSaving === "new"}
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 6,
                                border: "none",
                                borderRadius: 6,
                                background: theme.colors.primary,
                                color: "#fff",
                                padding: "8px 14px",
                                cursor:
                                  pathModalSaving === "new"
                                    ? "not-allowed"
                                    : "pointer",
                                fontWeight: 600,
                              }}
                            >
                              <Plus size={14} />
                              Add
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {createPathModalOpen && selectedFenceAssetId && (
                  <div
                    style={{
                      position: "fixed",
                      inset: 0,
                      zIndex: 3000,
                      background: "rgba(0,0,0,0.5)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                    onClick={closeCreatePathModal}
                  >
                    <div
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        background: theme.colors.surface,
                        borderRadius: theme.radius.lg,
                        border: `1px solid ${theme.colors.border}`,
                        width: "min(560px, 92vw)",
                        maxHeight: "80vh",
                        display: "grid",
                        gridTemplateRows: "auto 1fr auto",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: theme.spacing.md,
                          borderBottom: `1px solid ${theme.colors.border}`,
                        }}
                      >
                        <div style={{ fontWeight: 700 }}>
                          Create Fence Path —{" "}
                          {
                            filteredAssets.find(
                              (a) => a.id === selectedFenceAssetId,
                            )?.name
                          }
                        </div>
                        <button
                          type="button"
                          onClick={closeCreatePathModal}
                          style={{
                            border: "none",
                            background: "transparent",
                            cursor: "pointer",
                            color: theme.colors.textSecondary,
                          }}
                        >
                          <X size={18} />
                        </button>
                      </div>

                      <div
                        style={{
                          overflowY: "auto",
                          padding: theme.spacing.md,
                          display: "grid",
                          gap: 12,
                        }}
                      >
                        {createPathError && (
                          <div
                            style={{ color: theme.colors.danger, fontSize: 13 }}
                          >
                            {createPathError}
                          </div>
                        )}

                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "1fr 1fr",
                            gap: 8,
                          }}
                        >
                          <FloatingInput
                            type="number"
                            label="Start Latitude*"
                            value={createStartLat}
                            onChange={(e: any) =>
                              setCreateStartLat(e.target.value)
                            }
                          />
                          <FloatingInput
                            type="number"
                            label="Start Longitude*"
                            value={createStartLon}
                            onChange={(e: any) =>
                              setCreateStartLon(e.target.value)
                            }
                          />
                          <FloatingInput
                            type="number"
                            label="End Latitude*"
                            value={createEndLat}
                            onChange={(e: any) =>
                              setCreateEndLat(e.target.value)
                            }
                          />
                          <FloatingInput
                            type="number"
                            label="End Longitude*"
                            value={createEndLon}
                            onChange={(e: any) =>
                              setCreateEndLon(e.target.value)
                            }
                          />
                        </div>

                        <div
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            color: theme.colors.textSecondary,
                          }}
                        >
                          Mid Points (optional, any order - nearest-fit will
                          arrange them)
                        </div>
                        {createMidPoints.map((p, index) => (
                          <div
                            key={index}
                            style={{
                              display: "grid",
                              gridTemplateColumns: "1fr 1fr auto",
                              gap: 8,
                              alignItems: "center",
                            }}
                          >
                            <input
                              type="number"
                              placeholder="Latitude"
                              value={p.lat}
                              onChange={(e) =>
                                handleMidPointChange(
                                  index,
                                  "lat",
                                  e.target.value,
                                )
                              }
                              style={{
                                padding: "8px 10px",
                                borderRadius: 6,
                                border: `1px solid ${theme.colors.border}`,
                                background: theme.colors.surfaceAlt,
                              }}
                            />
                            <input
                              type="number"
                              placeholder="Longitude"
                              value={p.lon}
                              onChange={(e) =>
                                handleMidPointChange(
                                  index,
                                  "lon",
                                  e.target.value,
                                )
                              }
                              style={{
                                padding: "8px 10px",
                                borderRadius: 6,
                                border: `1px solid ${theme.colors.border}`,
                                background: theme.colors.surfaceAlt,
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => handleRemoveMidPointRow(index)}
                              style={{
                                border: "none",
                                background: "transparent",
                                color: theme.colors.danger,
                                cursor: "pointer",
                              }}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={handleAddMidPointRow}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            border: `1px solid ${theme.colors.border}`,
                            borderRadius: 6,
                            background: theme.colors.surfaceAlt,
                            color: theme.colors.textPrimary,
                            padding: "8px 14px",
                            cursor: "pointer",
                            fontWeight: 600,
                            width: "fit-content",
                          }}
                        >
                          <Plus size={14} />
                          Add Mid Point
                        </button>
                      </div>

                      <div
                        style={{
                          padding: theme.spacing.md,
                          borderTop: `1px solid ${theme.colors.border}`,
                          display: "flex",
                          gap: 10,
                        }}
                      >
                        <button
                          type="button"
                          onClick={handleCreatePath}
                          disabled={createPathSaving}
                          style={primaryBtn(theme)}
                        >
                          {createPathSaving ? "Creating..." : "Create"}
                        </button>
                        <button
                          type="button"
                          onClick={closeCreatePathModal}
                          style={secondaryBtn(theme)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* {assetType !== "CAMERA" && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 20,
                minWidth: 0,
                position: "sticky",
                top: 20,
              }}
            >
              <LocationPicker
                latitude={latitude}
                longitude={longitude}
                theme={theme}
                onLocationChange={(lat, lng) => {
                  if (lat !== null && lat !== undefined) {
                    setLatitude(lat.toString());
                  }
                  if (lng !== null && lng !== undefined) {
                    setLongitude(lng.toString());
                  }
                }}
              />
            </div>
          )} */}
          {!isElectricFenceSelected &&  assetType !== "CAMERA" &&(
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 20,
                minWidth: 0,
                position: "sticky",
                top: 20,
              }}
            >
              <LocationPicker
                latitude={latitude}
                longitude={longitude}
                theme={theme}
                onLocationChange={(lat, lng) => {
                  setLatitude(lat.toString());
                  setLongitude(lng.toString());
                }}
              />
            </div>
          )}

          {isElectricFenceSelected && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 10,
                minWidth: 0,
                position: "sticky",
                top: 20,
              }}
            >
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <input
                  ref={fencePathFileInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  style={{ display: "none" }}
                  onChange={handleFencePathFileSelected}
                />
                <button
                  type="button"
                  onClick={() => fencePathFileInputRef.current?.click()}
                  disabled={uploadingPaths}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    border: `1px solid ${theme.colors.border}`,
                    borderRadius: theme.radius.md,
                    background: theme.colors.surfaceAlt,
                    color: theme.colors.textPrimary,
                    padding: "8px 14px",
                    cursor: uploadingPaths ? "not-allowed" : "pointer",
                    fontWeight: 600,
                    fontSize: 13,
                    opacity: uploadingPaths ? 0.6 : 1,
                  }}
                >
                  <Upload size={14} />
                  {uploadingPaths ? "Uploading..." : "Upload Fence Paths"}
                </button>
                <button
                  type="button"
                  onClick={() => openPathModal("view")}
                  disabled={!selectedFenceAssetId || !fencePathsByAssetId[selectedFenceAssetId]}
                  title={!selectedFenceAssetId || !fencePathsByAssetId[selectedFenceAssetId ?? ""] ? "Select a fence device from the table first" : "View fence path points"}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    border: `1px solid ${theme.colors.border}`,
                    borderRadius: theme.radius.md,
                    background: theme.colors.surfaceAlt,
                    color: theme.colors.textPrimary,
                    padding: "8px 14px",
                    cursor: !selectedFenceAssetId || !fencePathsByAssetId[selectedFenceAssetId ?? ""] ? "not-allowed" : "pointer",
                    fontWeight: 600,
                    fontSize: 13,
                    opacity: !selectedFenceAssetId || !fencePathsByAssetId[selectedFenceAssetId ?? ""] ? 0.5 : 1,
                  }}
                >
                  <Eye size={14} />
                  View Path
                </button>
                <button
                  type="button"
                  onClick={() => openPathModal("edit")}
                  disabled={!selectedFenceAssetId || !fencePathsByAssetId[selectedFenceAssetId]}
                  title={!selectedFenceAssetId || !fencePathsByAssetId[selectedFenceAssetId ?? ""] ? "Select a fence device from the table first" : "Edit fence path points"}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    border: `1px solid ${theme.colors.border}`,
                    borderRadius: theme.radius.md,
                    background: theme.colors.primary,
                    color: "#fff",
                    padding: "8px 14px",
                    cursor: !selectedFenceAssetId || !fencePathsByAssetId[selectedFenceAssetId ?? ""] ? "not-allowed" : "pointer",
                    fontWeight: 600,
                    fontSize: 13,
                    opacity: !selectedFenceAssetId || !fencePathsByAssetId[selectedFenceAssetId ?? ""] ? 0.5 : 1,
                  }}
                >
                  <Pencil size={14} />
                  Edit Path
                </button>
                <button
                  type="button"
                  onClick={openCreatePathModal}
                  disabled={!selectedFenceAssetId || !!fencePathsByAssetId[selectedFenceAssetId]}
                  title={!selectedFenceAssetId ? "Select a fence device from the table first" : fencePathsByAssetId[selectedFenceAssetId] ? "This device already has a fence path" : "Create a new fence path for this device"}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    border: `1px solid ${theme.colors.border}`,
                    borderRadius: theme.radius.md,
                    background: theme.colors.surfaceAlt,
                    color: theme.colors.textPrimary,
                    padding: "8px 14px",
                    cursor: !selectedFenceAssetId || !!fencePathsByAssetId[selectedFenceAssetId] ? "not-allowed" : "pointer",
                    fontWeight: 600,
                    fontSize: 13,
                    opacity: !selectedFenceAssetId || !!fencePathsByAssetId[selectedFenceAssetId] ? 0.5 : 1,
                  }}
                >
                  <Plus size={14} />
                  Create Path
                </button>
              </div>
              {pathUploadMessage && (
                <div style={{ fontSize: 12, color: theme.colors.textSecondary }}>
                  {pathUploadMessage}
                </div>
              )}
              <LocationPicker
                latitude={latitude}
                longitude={longitude}
                theme={theme}
                onLocationChange={(lat, lng) => {
                  setLatitude(lat.toString());
                  setLongitude(lng.toString());
                }}
              />
            </div>
          )}
        </div>
      </PageContainer>
    </AppLayout>
  );
}
