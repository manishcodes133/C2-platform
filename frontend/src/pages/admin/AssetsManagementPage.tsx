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

import {
  uploadPidsZones,
  getPidsZonesForAsset,
  createPidsZoneDirect,
  addPidsZonePoint,
  updatePidsZonePoint,
  deletePidsZonePoint,
  deletePidsZone,
  type PIDSMapZoneRecord,
} from "../../modules/pids/api";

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

function AddZonePointRow({ onAdd }: { onAdd: (lat: number, lon: number) => Promise<void> }) {
  const [lat, setLat] = useState("");
  const [lon, setLon] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
      <input type="number" placeholder="Latitude" value={lat} onChange={(e) => setLat(e.target.value)} style={{ flex: 1, padding: "6px 8px", borderRadius: 4, border: "1px solid #444" }} />
      <input type="number" placeholder="Longitude" value={lon} onChange={(e) => setLon(e.target.value)} style={{ flex: 1, padding: "6px 8px", borderRadius: 4, border: "1px solid #444" }} />
      <button
        type="button"
        disabled={saving}
        onClick={async () => {
          const la = Number(lat), lo = Number(lon);
          if (!Number.isFinite(la) || !Number.isFinite(lo)) return;
          setSaving(true);
          try {
            await onAdd(la, lo);
            setLat(""); setLon("");
          } finally {
            setSaving(false);
          }
        }}
        style={{ padding: "6px 12px", borderRadius: 4, border: "none", background: "#2563EB", color: "#fff", cursor: "pointer" }}
      >
        Add
      </button>
    </div>
  );
}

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
  const [selectedPidsAssetId, setSelectedPidsAssetId] = useState<string | null>(null);
  // const [pidsZonesByAssetId, setPidsZonesByAssetId] = useState<Record<string, any[]>>({});
  const [pidsZonesByAssetId, setPidsZonesByAssetId] = useState<Record<string, PIDSMapZoneRecord[]>>({});
  const [selectedPidsZoneNumber, setSelectedPidsZoneNumber] = useState<number | null>(null);
  const [pidsZoneModalOpen, setPidsZoneModalOpen] = useState(false);
  const [pidsZoneModalMode, setPidsZoneModalMode] = useState<"view" | "edit">("view");
  const [pidsZoneModalPoints, setPidsZoneModalPoints] = useState<any[]>([]);
  const [createZoneModalOpen, setCreateZoneModalOpen] = useState(false);
  
  const [createZoneNumber, setCreateZoneNumber] = useState("");

  const [createZoneStartLat, setCreateZoneStartLat] = useState("");
  const [createZoneStartLon, setCreateZoneStartLon] = useState("");
  const [createZoneEndLat, setCreateZoneEndLat] = useState("");
  const [createZoneEndLon, setCreateZoneEndLon] = useState("");
  const [createZoneMidPoints, setCreateZoneMidPoints] = useState<{ lat: string; lon: string }[]>([]);
  const [createZoneSaving, setCreateZoneSaving] = useState(false);
  const [createZoneError, setCreateZoneError] = useState<string | null>(null);

  const [pidsZoneModalSaving, setPidsZoneModalSaving] = useState<string | null>(null);
  const [pidsZoneModalError, setPidsZoneModalError] = useState<string | null>(null);

  const pidsZonesFileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingPidsZones, setUploadingPidsZones] = useState(false);
  const [pidsZonesUploadMessage, setPidsZonesUploadMessage] = useState<string | null>(null);

  const [newZonePointLat, setNewZonePointLat] = useState("");
  const [newZonePointLon, setNewZonePointLon] = useState("");
  const [deletingZoneNumber, setDeletingZoneNumber] = useState<number | null>(null);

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

  useEffect(() => {
    if (selectedPidsAssetId) loadPidsZonesForAsset(selectedPidsAssetId);
  }, [selectedPidsAssetId]);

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
  
  // const handleCreateZoneSave = () => {
  //   if (!selectedPidsAssetId) return;
  //   const zoneNum = Number(createZoneNumber);
  //   if (!Number.isFinite(zoneNum) || zoneNum <= 0) {
  //     setCreateZoneError("Enter a valid Zone Number.");
  //     return;
  //   }
  //   const existingZones = pidsZonesByAssetId[selectedPidsAssetId] ?? [];
  //   if (existingZones.some((z) => z.zone_number === zoneNum)) {
  //     setCreateZoneError(`Zone ${zoneNum} already exists. Use a different number.`);
  //     return;
  //   }
  //   // TODO: backend call yahan; abhi local state me hi add kar rahe
  //   const points = [
  //     { id: `start-${zoneNum}`, lat: Number(createZoneStartLat), lon: Number(createZoneStartLon) },
  //     ...createZoneMidPoints.map((p, i) => ({ id: `mid-${zoneNum}-${i}`, lat: Number(p.lat), lon: Number(p.lon) })),
  //     { id: `end-${zoneNum}`, lat: Number(createZoneEndLat), lon: Number(createZoneEndLon) },
  //   ];
  //   setPidsZonesByAssetId((prev) => ({
  //     ...prev,
  //     [selectedPidsAssetId]: [...existingZones, { zone_number: zoneNum, points }],
  //   }));
  //   setCreateZoneModalOpen(false);
  //   setCreateZoneNumber("");
  //   setCreateZoneStartLat(""); setCreateZoneStartLon("");
  //   setCreateZoneEndLat(""); setCreateZoneEndLon("");
  //   setCreateZoneMidPoints([]);
  //   setCreateZoneError(null);
  // };
  const handleCreateZoneSave = async () => {
    if (!selectedPidsAssetId) return;
    const zoneNum = Number(createZoneNumber);
    if (!Number.isFinite(zoneNum) || zoneNum <= 0) {
      setCreateZoneError("Enter a valid Zone Number.");
      return;
    }
    try {
      setCreateZoneSaving(true);
      setCreateZoneError(null);
      const midPoints: [number, number][] = createZoneMidPoints.map((p) => [
        Number(p.lat),
        Number(p.lon),
      ]);
      await createPidsZoneDirect(
        selectedPidsAssetId,
        zoneNum,
        Number(createZoneStartLat),
        Number(createZoneStartLon),
        Number(createZoneEndLat),
        Number(createZoneEndLon),
        midPoints,
      );
      await loadPidsZonesForAsset(selectedPidsAssetId);
      setCreateZoneModalOpen(false);
      setCreateZoneNumber("");
      setCreateZoneStartLat(""); setCreateZoneStartLon("");
      setCreateZoneEndLat(""); setCreateZoneEndLon("");
      setCreateZoneMidPoints([]);
    } catch (err: any) {
      setCreateZoneError(err?.response?.data?.detail || "Failed to create zone.");
    } finally {
      setCreateZoneSaving(false);
    }
  };

  const zoneToOrderedPoints = (zone: PIDSMapZoneRecord) => {
    const sorted = [...zone.paths].sort((a, b) => a.sequence_no - b.sequence_no);
    if (sorted.length === 0) return [];
    const pts = [sorted[0].start_point, ...sorted.map((p) => p.end_point)];
    return pts.map((p) => ({ id: p.id, lat: p.latitude, lon: p.longitude }));
  };

  // const openZoneModal = (mode: "view" | "edit") => {
  //   if (!selectedPidsAssetId || selectedPidsZoneNumber === null) return;
  //   const zone = (pidsZonesByAssetId[selectedPidsAssetId] ?? []).find(
  //     (z) => z.zone_number === selectedPidsZoneNumber,
  //   );
  //   setPidsZoneModalPoints(zone?.points ?? []);
  //   setPidsZoneModalMode(mode);
  //   setPidsZoneModalError(null);
  //   setNewZonePointLat("");
  //   setNewZonePointLon("");
  //   setPidsZoneModalOpen(true);
  // };

  const openZoneModal = (mode: "view" | "edit") => {
    if (!selectedPidsAssetId) return;
    setPidsZoneModalMode(mode);
    setPidsZoneModalError(null);
    setPidsZoneModalOpen(true);
  };

  // const handlePidsZonesFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
  //   const file = e.target.files?.[0];
  //   if (!file || !selectedPidsAssetId) return;
  //   try {
  //     setUploadingPidsZones(true);
  //     setPidsZonesUploadMessage(null);
  //     // TODO: backend call yahan aayega jab API ready ho (jaisa uploadElectricFencePaths tha)
  //     setPidsZonesUploadMessage("Uploaded.");
  //   } catch (err: any) {
  //     setPidsZonesUploadMessage("Failed to upload PIDS zones.");
  //   } finally {
  //     setUploadingPidsZones(false);
  //     if (pidsZonesFileInputRef.current) pidsZonesFileInputRef.current.value = "";
  //   }
  // };
  const handlePidsZonesFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploadingPidsZones(true);
      setPidsZonesUploadMessage(null);
      const res = await uploadPidsZones(file);
      const { matched, unmatched } = res.data;
      setPidsZonesUploadMessage(
        `Synced: ${matched.length} matched` +
          (unmatched.length ? `, ${unmatched.length} unmatched (${unmatched.join(", ")})` : ""),
      );
      if (selectedPidsAssetId) await loadPidsZonesForAsset(selectedPidsAssetId);
    } catch (err: any) {
      setPidsZonesUploadMessage(err?.response?.data?.detail || "Failed to upload PIDS zones.");
    } finally {
      setUploadingPidsZones(false);
      if (pidsZonesFileInputRef.current) pidsZonesFileInputRef.current.value = "";
    }
  };

  const loadPidsZonesForAsset = async (assetId: string) => {
    try {
      const res = await getPidsZonesForAsset(assetId);
      setPidsZonesByAssetId((prev) => ({ ...prev, [assetId]: res.data }));
    } catch {
      setPidsZonesByAssetId((prev) => ({ ...prev, [assetId]: [] }));
    }
  };
  // const handleDeleteZone = (zoneNumber: number) => {
  //   if (!selectedPidsAssetId) return;
  //   const confirmed = window.confirm(`Delete Zone ${zoneNumber}?`);
  //   if (!confirmed) return;
  //   setDeletingZoneNumber(zoneNumber);
  //   setPidsZonesByAssetId((prev) => ({
  //     ...prev,
  //     [selectedPidsAssetId]: (prev[selectedPidsAssetId] ?? []).filter(
  //       (z) => z.zone_number !== zoneNumber,
  //     ),
  //   }));
  //   if (selectedPidsZoneNumber === zoneNumber) setSelectedPidsZoneNumber(null);
  //   setDeletingZoneNumber(null);
  //   // TODO: backend call yahan aayega jab API ready ho
  // };
  const handleDeleteZone = async (zoneId: string) => {
    if (!selectedPidsAssetId) return;
    const confirmed = window.confirm(`Delete this zone?`);
    if (!confirmed) return;
    try {
      setDeletingZoneNumber(zoneId as any);
      await deletePidsZone(zoneId);
      await loadPidsZonesForAsset(selectedPidsAssetId);
    } catch {
      // ignore, list stays as-is
    } finally {
      setDeletingZoneNumber(null);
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

  const handleCreateAsset = async () => {
    if (isPidsSelected) {
      if (!validateRequired([name])) {
        setError("Name is mandatory.");
        return;
      }
    } else {
      if (!validateRequired([name, latitude, longitude])) {
        setError("Name, Lat, and Long are mandatory.");
        return;
      }
    }

    if (isDirectionFinderSelected) {
      if (
        !validateRequired([
          dfNetworkNodeId,
          dfIpv4,
          dfPort,
          dfRfMinMhz,
          dfRfMaxMhz,
        ])
      ) {
        setError("Direction Finder fields are mandatory.");
        return;
      }
    } else if (isJammerSelected) {
      if (
        !validateRequired([
          jammerManufacturer,
          jammerModelNumber,
          jammerSerialNumber,
          jammerSubtype,
          jammerMissionDomain,
          jammerPlatformType,
          jammerIpAddress,
          jammerPort,
          jammerRfMinMhz,
          jammerRfMaxMhz,
          jammerSecurityClassification,
        ])
      ) {
        setError("Jammer fields are mandatory.");
        return;
      }
    } else if (isElectricFenceSelected) {
      if (!validateRequired([electricFenceIpAddress, electricFencePort])) {
        setError("Electric Fence fields are mandatory.");
        return;
      }
    } else if (
      (isC2Selected || isRadarSelected) &&
        !validateRequired([heightM, bearingDeg, fovDeg])
    ) {
      setError("Height, Bearing, and FOV are mandatory for Radar/C2 Node.");
      return;
    } else if (isSignalAnalyzerSelected) {
      if (
        !validateRequired([signalSource]) ||
        !Number.isFinite(frequency) ||
        frequency <= 0
      ) {
        setError("Signal Source and Frequency are mandatory.");
        return;
      }

      if (
        !validateRequired([ipAddress, port, operatorId, signalAnalyzerStatus])
      ) {
        setError("IP Address, Port, Status, and Operator ID are mandatory.");
        return;
      }

      const parsedPort = Number(port);
      if (!Number.isFinite(parsedPort) || parsedPort <= 0) {
        setError("Port must be a valid number.");
        return;
      }
    }

    if (isPidsSelected) {
      if (!validateRequired([pidsIpAddress, pidsPort, pidsUnitId])) {
        setError("IP Address, Port, and Unit ID are mandatory for PIDS Node.");
        return;
      }
      // if (!pidsExcelFile) {
      //   setError("Map Configuration (Excel) is mandatory for PIDS Node.");
      //   return;
      // }
    }

    if (!isRadarSelected && !isElectricFenceSelected && !isPidsSelected && !isVehicleSelected && !validateRequired([rangeM])) {
      setError("Circle Range (km) is mandatory.");
      return;
    }

    if (isVehicleSelected && !validateRequired([vehicleNumber])) {
      setError("Vehicle Number is mandatory.");
      return;
    }

    try {
      setCreating(true);
      setError(null);
      setSuccess(null);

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
        setSuccess("Vehicle added successfully.");
        clearCreateForm();
        await loadAssets();
        return;
      }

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
       height_m:
  isC2Selected || isRadarSelected
    ? Number(heightM)
    : undefined,

range_m:
  isSignalAnalyzerSelected || isRadarSelected
    ? undefined
    : kmInputToMeters(rangeM),

bearing_deg:
  isC2Selected || isRadarSelected
    ? Number(bearingDeg)
    : undefined,

fov_deg:
  isC2Selected || isRadarSelected
    ? Number(fovDeg)
    : undefined,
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
      // } else if (isPidsSelected && pidsExcelFile) {
      //   try {
      //     const { default: api } = await import("../../api/axios");
      //     const formData = new FormData();
      //     formData.append("file", pidsExcelFile);

      //     await api.post(
      //       `/api/pids/map-config/upload?asset_id=${createdAsset.data.id}`,
      //       formData,
      //       {
      //         headers: {
      //           "Content-Type": "multipart/form-data",
      //         },
      //       },
      //     );
      //   } catch (error) {
      //     await deleteAsset(createdAsset.data.id);
      //     throw new Error("Failed to upload PIDS excel configuration.");
      //   }
      } else if (isJammerSelected) {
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

      setSuccess("Asset added successfully.");
      clearCreateForm();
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

  const handleSaveAsset = async (assetId: string) => {
    if (isPidsSelected) {
      if (
        !validateRequired([
          editingName,
          editingPidsIpAddress,
          editingPidsPort,
          editingPidsUnitId,
        ])
      ) {
        setError("Name, IP Address, Port, and Unit ID are mandatory for PIDS Node.");
        return;
      }
    } else {
      if (!validateRequired([editingName, editingLatitude, editingLongitude])) {
        setError("Name, Lat, and Long are mandatory.");
        return;
      }
    }

    if (isDirectionFinderSelected) {
      if (
        !validateRequired([
          // editingDfManufacturer,
          editingdfNetworkNodeId,
          editingdfIpv4,
          editdfPort,
          // editingDfModelNumber,
          // editingDfSerialNumber,
          // editingDfPlatformClass,
          // editingDfMobilityClass,
          // editingDfMissionDomain,
          // editingDfAntennaArrayType,
          // editingDfRfMinMhz,
          // editingDfRfMaxMhz,
          // editingDfSecurityClassification,
        ])
      ) {
        setError("Direction Finder fields are mandatory.");
        return;
      }
    } else if (isJammerSelected) {
      if (
        !validateRequired([
          editingJammerManufacturer,
          editingJammerModelNumber,
          editingJammerSerialNumber,
          editingJammerSubtype,
          editingJammerMissionDomain,
          editingJammerPlatformType,
          editingJammerIpAddress,
          editingJammerPort,
          editingJammerRfMinMhz,
          editingJammerRfMaxMhz,
          editingJammerSecurityClassification,
        ])
      ) {
        setError("Jammer fields are mandatory.");
        return;
      }
    } else if (isElectricFenceSelected) {
      if (
        !validateRequired([
          editingElectricFenceIpAddress,
          editingElectricFencePort,
        ])
      ) {
        setError("Electric Fence IP Address and Port are mandatory.");
        return;
      }
    }
    else if (
      isVehicleSelected &&
      !validateRequired([editVehicleNumber, editVehicleSubType, editVehicleManufacturer, editVehicleModel, editVehicleFuelType, editVehicleCrew, editVehicleMaxSpeed, editVehicleImei, editVehicleSim])
    ) {
      setError("All fields are mandatory for Vehicle Node.");
      return;
    }
    // else if (
    //   !isRadarSelected &&
    //   !validateRequired([editingHeightM, editingBearingDeg, editingFovDeg])
    // ) {
    //   setError("Height, Bearing, and FOV are mandatory for C2 Node.");
    //   return;
    // }

    else if (isC2Selected || isRadarSelected) {
  const height = Number(heightM);
  const bearing = Number(bearingDeg);
  const fov = Number(fovDeg);

  if (
    String(heightM).trim() === "" ||
    String(bearingDeg).trim() === "" ||
    String(fovDeg).trim() === "" ||
    !Number.isFinite(height) ||
    !Number.isFinite(bearing) ||
    !Number.isFinite(fov)
  ) {
    setError(
      "Height, Bearing, and FOV are mandatory for Radar/C2 Node."
    );
    return;
  }
}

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
        await updateAsset(assetId, {
          name: editingName.trim(),
          type: assetType,
          status:
          isC2Selected || isRadarSelected || isPidsSelected
            ? editingC2Status
            : "ACTIVE",
          latitude: Number(editingLatitude),
          longitude: Number(editingLongitude),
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

      // if (isPidsSelected && editingPidsExcelFile) {
      //   try {
      //     const { default: api } = await import("../../api/axios");
      //     const formData = new FormData();
      //     formData.append("file", editingPidsExcelFile);

      //     await api.post(
      //       `/api/pids/map-config/upload?asset_id=${assetId}`,
      //       formData,
      //       {
      //         headers: {
      //           "Content-Type": "multipart/form-data",
      //         },
      //       },
      //     );
      //   } catch (error) {
      //     throw new Error("Failed to upload updated PIDS excel configuration.");
      //   }
      // }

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
        const existingProfile = jammerProfileByAssetId[assetId];
        if (existingProfile) {
          await updateJammerProfile(existingProfile.id, {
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
          });
        } else {
          await createJammerProfile({
            asset_id: assetId,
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
          });
        }
      } else if (isElectricFenceSelected) {
        const existingProfile = electricFenceProfileByAssetId[assetId];
        if (existingProfile) {
          await updateElectricFenceProfile(existingProfile.id, {
            ip_address: editingElectricFenceIpAddress.trim(),
            port: Number(editingElectricFencePort),
            firmware_version: editingElectricFenceFirmware,
          });
        } else {
          await createElectricFenceProfile({
            asset_id: assetId,
            ip_address: editingElectricFenceIpAddress.trim(),
            port: Number(editingElectricFencePort),
            firmware_version: editingElectricFenceFirmware,
          });
        }
      }

      setSuccess("Asset updated successfully.");
      cancelEdit();
      await loadAssets();
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Failed to update asset.");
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
      setSuccess("Asset deleted successfully.");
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

  return (
    <AppLayout>
      <PageContainer title="Asset Management">
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 2fr) minmax(420px, 1fr)",
            gap: 24,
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
                        {/* COMMON FIELDS */}
                        <FloatingInput
                          label="Name*"
                          value={name}
                          onChange={(e: any) => setName(e.target.value)}
                        />
                        <FloatingInput
                          type="number"
                          label="Latitude*"
                          value={latitude}
                          onChange={(e: any) => setLatitude(e.target.value)}
                        />
                        <FloatingInput
                          type="number"
                          label="Longitude*"
                          value={longitude}
                          onChange={(e: any) => setLongitude(e.target.value)}
                        />
                        {!isSignalAnalyzerSelected && !isPidsSelected && !isElectricFenceSelected && !isVehicleSelected && (
                          <FloatingInput
                            type="number"
                            label="Circle Range (km)*"
                            value={rangeM}
                            onChange={(e: any) => setRangeM(e.target.value)}
                          />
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
                            <FloatingInput
                              label="Network Node Id*"
                              value={dfNetworkNodeId}
                              onChange={(e: any) =>
                                setdfNetworkNodeId(e.target.value)
                              }
                            />
                            <FloatingInput
                              label="IP address*"
                              value={dfIpv4}
                              onChange={(e: any) => setIpv4(e.target.value)}
                            />
                            <FloatingInput
                              label="Port*"
                              value={dfPort}
                              onChange={(e: any) => setdfPort(e.target.value)}
                            />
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
                            <FloatingInput
                              type="number"
                              label="RF Min MHz*"
                              value={dfRfMinMhz}
                              onChange={(e: any) =>
                                setDfRfMinMhz(e.target.value)
                              }
                            />
                            <FloatingInput
                              type="number"
                              label="RF Max MHz*"
                              value={dfRfMaxMhz}
                              onChange={(e: any) =>
                                setDfRfMaxMhz(e.target.value)
                              }
                            />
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
                            <FloatingInput
                              label="Manufacturer*"
                              value={jammerManufacturer}
                              onChange={(e: any) =>
                                setJammerManufacturer(e.target.value)
                              }
                            />
                            <FloatingInput
                              label="Model Number*"
                              value={jammerModelNumber}
                              onChange={(e: any) =>
                                setJammerModelNumber(e.target.value)
                              }
                            />
                            <FloatingInput
                              label="Serial Number*"
                              value={jammerSerialNumber}
                              onChange={(e: any) =>
                                setJammerSerialNumber(e.target.value)
                              }
                            />
                            <FloatingInput
                              label="Jammer Subtype*"
                              value={jammerSubtype}
                              onChange={(e: any) =>
                                setJammerSubtype(e.target.value)
                              }
                            />
                            <FloatingInput
                              label="Mission Domain*"
                              value={jammerMissionDomain}
                              onChange={(e: any) =>
                                setJammerMissionDomain(e.target.value)
                              }
                            />
                            <FloatingInput
                              label="Platform Type*"
                              value={jammerPlatformType}
                              onChange={(e: any) =>
                                setJammerPlatformType(e.target.value)
                              }
                            />
                            <FloatingInput
                              label="IP Address*"
                              value={jammerIpAddress}
                              onChange={(e: any) =>
                                setJammerIpAddress(e.target.value)
                              }
                            />
                            <FloatingInput
                              type="number"
                              label="Port*"
                              value={jammerPort}
                              onChange={(e: any) =>
                                setJammerPort(e.target.value)
                              }
                            />
                            <FloatingInput
                              type="number"
                              label="RF Min MHz*"
                              value={jammerRfMinMhz}
                              onChange={(e: any) =>
                                setJammerRfMinMhz(e.target.value)
                              }
                            />
                            <FloatingInput
                              type="number"
                              label="RF Max MHz*"
                              value={jammerRfMaxMhz}
                              onChange={(e: any) =>
                                setJammerRfMaxMhz(e.target.value)
                              }
                            />
                            <FloatingInput
                              label="Security Classification*"
                              value={jammerSecurityClassification}
                              onChange={(e: any) =>
                                setJammerSecurityClassification(e.target.value)
                              }
                            />
                          </>
                        )}

                        {/* ELECTRIC FENCE */}
                        {isElectricFenceSelected && (
                          <>
                            <FloatingInput
                              label="IP Address*"
                              value={electricFenceIpAddress}
                              onChange={(e: any) =>
                                setElectricFenceIpAddress(e.target.value)
                              }
                            />
                            <FloatingInput
                              type="number"
                              label="Port*"
                              value={electricFencePort}
                              onChange={(e: any) =>
                                setElectricFencePort(e.target.value)
                              }
                            />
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
                            <FloatingInput
                              label="Signal Source*"
                              value={signalSource}
                              onChange={(e: any) =>
                                setSignalSource(e.target.value)
                              }
                            />
                            <FloatingInput
                              type="number"
                              label="Frequency*"
                              value={String(frequency)}
                              onChange={(e: any) =>
                                setFrequency(Number(e.target.value))
                              }
                            />
                            <FloatingInput
                              label="IP Address*"
                              value={ipAddress}
                              onChange={(e: any) =>
                                setIpAddress(e.target.value)
                              }
                            />
                            <FloatingInput
                              type="number"
                              label="Port*"
                              value={port}
                              onChange={(e: any) => setPort(e.target.value)}
                            />

                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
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
                                  background: "inherit",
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
                                onChange={(e) => setOperatorId(e.target.value)}
                                style={{
                                  padding: "8px 12px",
                                  borderRadius: 6,
                                  border: `1px solid ${theme.colors.border}`,
                                  background: "inherit",
                                }}
                              >
                                <option value="">Operator ID*</option>
                                <option value="1">1</option>
                                <option value="2">2</option>
                                <option value="3">3</option>
                              </select>
                            </div>
                          </>
                        )}

                      {/* PIDs */}
                        {isPidsSelected && (
                          <>
                            <FloatingInput
                              label="IP Address*"
                              value={pidsIpAddress}
                              onChange={(e: any) =>
                                setPidsIpAddress(e.target.value)
                              }
                            />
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
                              onChange={(e: any) =>
                                setPidsUnitId(e.target.value)
                              }
                            />
                            {/* <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                              }}
                            >
                              <label
                                style={{
                                  fontSize: 12,
                                  color: theme.colors.textSecondary,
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
                                  }
                                }}
                                style={{
                                  padding: "8px 12px",
                                  border: `1px solid ${theme.colors.border}`,
                                  borderRadius: theme.radius.sm,
                                  background: theme.colors.surface,
                                }}
                              />
                            </div> */}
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
                              <FloatingInput
                                type="number"
                                label="Height*"
                                value={heightM}
                                onChange={(e: any) =>
                                  setHeightM(e.target.value)
                                }
                              />
                              <FloatingInput
                                type="number"
                                label="Bearing*"
                                value={bearingDeg}
                                onChange={(e: any) =>
                                  setBearingDeg(e.target.value)
                                }
                              />
                              <FloatingInput
                                type="number"
                                label="FOV*"
                                value={fovDeg}
                                onChange={(e: any) => setFovDeg(e.target.value)}
                              />
                            </>
                          )}

                        {/* VEHICLE */}
                        {isVehicleSelected && (
                          <>
                            <FloatingInput
                              label="Vehicle Number*"
                              value={vehicleNumber}
                              onChange={(e: any) =>
                                setVehicleNumber(e.target.value)
                              }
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
                              {!isSignalAnalyzerSelected && !isElectricFenceSelected && !isPidsSelected &&  (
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
                                    : isPidsSelected
                                      ? () => setSelectedPidsAssetId(asset.id)
                                      : undefined
                                }
                                style={{
                                  borderTop: `1px solid ${theme.colors.border}`,
                                  cursor:
                                    isElectricFenceSelected || isPidsSelected
                                      ? "pointer"
                                      : "default",
                                  background:
                                    (isElectricFenceSelected &&
                                      selectedFenceAssetId === asset.id) ||
                                    (isPidsSelected &&
                                      selectedPidsAssetId === asset.id)
                                      ? "rgba(17,193,202,0.10)"
                                      : "transparent",
                                }}
                              >
                                <td style={tdStyle(theme)}>{asset.name}</td>
                                <td style={tdStyle(theme)}>{asset.latitude}</td>
                                <td style={tdStyle(theme)}>
                                  {asset.longitude}
                                </td>
                                {!isSignalAnalyzerSelected && !isElectricFenceSelected && !isPidsSelected && (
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

                    {/* {isPidsSelected && (
                      <div
                        style={{
                          border: `1px solid ${theme.colors.border}`,
                          borderRadius: theme.radius.lg,
                          background: theme.colors.surfaceAlt,
                          padding: theme.spacing.md,
                          display: "grid",
                          gap: 10,
                        }}
                      >
                        <div style={{ fontWeight: 700 }}>
                          Zone Management
                          {selectedPidsAssetId
                            ? ` — ${filteredAssets.find((a) => a.id === selectedPidsAssetId)?.name}`
                            : " (select a PIDS device from the table above)"}
                        </div> */}

                        {/* <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            onClick={() => setCreateZoneModalOpen(true)}
                            disabled={!selectedPidsAssetId}
                            style={secondaryBtn(theme)}
                          >
                            <Plus size={14} /> Create Zone
                          </button>
                        </div> */}

                        {/* <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <input
                            ref={pidsZonesFileInputRef}
                            type="file"
                            accept=".csv,.xlsx,.xls"
                            style={{ display: "none" }}
                            onChange={handlePidsZonesFileSelected}
                          />
                          <button
                            type="button"
                            onClick={() => pidsZonesFileInputRef.current?.click()}
                            // disabled={!selectedPidsAssetId || uploadingPidsZones}
                            disabled={uploadingPidsZones}
                            // title={!selectedPidsAssetId ? "Select a PIDS device from the table first" : "Upload PIDS zones file"}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              border: `1px solid ${theme.colors.border}`,
                              borderRadius: theme.radius.md,
                              background: theme.colors.surfaceAlt,
                              color: theme.colors.textPrimary,
                              padding: "8px 14px",
                              // cursor: !selectedPidsAssetId || uploadingPidsZones ? "not-allowed" : "pointer",
                              cursor: uploadingPidsZones ? "not-allowed" : "pointer",
                              fontWeight: 600,
                              fontSize: 13,
                              // opacity: !selectedPidsAssetId || uploadingPidsZones ? 0.5 : 1,
                              opacity: uploadingPidsZones ? 0.5 : 1,
                            }}
                          >
                            <Upload size={14} />
                            {uploadingPidsZones ? "Uploading..." : "Upload PIDS Zones"}
                          </button>
                          <button
                            type="button"
                            onClick={() => openZoneModal("view")}
                            disabled={!selectedPidsAssetId || (pidsZonesByAssetId[selectedPidsAssetId ?? ""] ?? []).length === 0}
                            title={
                              !selectedPidsAssetId
                                ? "Select a PIDS device from the table first"
                                : (pidsZonesByAssetId[selectedPidsAssetId] ?? []).length === 0
                                  ? "This device has no zones yet"
                                  : "View zone points"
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
                              cursor: !selectedPidsAssetId || (pidsZonesByAssetId[selectedPidsAssetId ?? ""] ?? []).length === 0 ? "not-allowed" : "pointer",
                              fontWeight: 600,
                              fontSize: 13,
                              opacity: !selectedPidsAssetId || (pidsZonesByAssetId[selectedPidsAssetId ?? ""] ?? []).length === 0 ? 0.5 : 1,
                            }}
                          >
                            <Eye size={14} />
                            View Zones
                          </button>
                          <button
                            type="button"
                            onClick={() => openZoneModal("edit")}
                            disabled={!selectedPidsAssetId || (pidsZonesByAssetId[selectedPidsAssetId ?? ""] ?? []).length === 0}
                            title={
                              !selectedPidsAssetId
                                ? "Select a PIDS device from the table first"
                                : (pidsZonesByAssetId[selectedPidsAssetId] ?? []).length === 0
                                  ? "This device has no zones yet"
                                  : "Edit zone points"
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
                              cursor: !selectedPidsAssetId || (pidsZonesByAssetId[selectedPidsAssetId ?? ""] ?? []).length === 0 ? "not-allowed" : "pointer",
                              fontWeight: 600,
                              fontSize: 13,
                              opacity: !selectedPidsAssetId || (pidsZonesByAssetId[selectedPidsAssetId ?? ""] ?? []).length === 0 ? 0.5 : 1,
                            }}
                          >
                            <Pencil size={14} />
                            Edit Zones
                          </button>
                          <button
                            type="button"
                            onClick={() => setCreateZoneModalOpen(true)}
                            disabled={!selectedPidsAssetId}
                            title={!selectedPidsAssetId ? "Select a PIDS device from the table first" : "Create a new zone for this device"}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              border: `1px solid ${theme.colors.border}`,
                              borderRadius: theme.radius.md,
                              background: theme.colors.surfaceAlt,
                              color: theme.colors.textPrimary,
                              padding: "8px 14px",
                              cursor: !selectedPidsAssetId ? "not-allowed" : "pointer",
                              fontWeight: 600,
                              fontSize: 13,
                              opacity: !selectedPidsAssetId ? 0.5 : 1,
                            }}
                          >
                            <Plus size={14} />
                            Create Zone
                          </button>
                        </div> */}

                        {/* {selectedPidsAssetId && (
                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                            {(pidsZonesByAssetId[selectedPidsAssetId] ?? []).map(
                              (zone: any) => (
                                <div key={zone.zone_number} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedPidsZoneNumber(zone.zone_number)}
                                    style={{
                                      ...secondaryBtn(theme),
                                      background:
                                        selectedPidsZoneNumber === zone.zone_number
                                          ? theme.colors.primary
                                          : theme.colors.surface,
                                      color:
                                        selectedPidsZoneNumber === zone.zone_number
                                          ? "#fff"
                                          : theme.colors.textPrimary,
                                    }}
                                  >
                                    Zone {zone.zone_number}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteZone(zone.zone_number)}
                                    disabled={deletingZoneNumber === zone.zone_number}
                                    title="Delete this zone"
                                    style={{ border: "none", background: "transparent", cursor: "pointer", color: theme.colors.danger }}
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              ),
                            )}
                          </div>
                        )} */}

                        {/* {selectedPidsAssetId && (
                          <div style={{ display: "flex", gap: 8 }}> */}
                        {/* {selectedPidsZoneNumber !== null && (
                          <div style={{ display: "flex", gap: 8 }}> */}
                            {/* <button type="button" onClick={() => openZoneModal("view")} style={secondaryBtn(theme)}>
                              <Eye size={14} /> View Zone
                            </button>
                            <button type="button" onClick={() => openZoneModal("edit")} style={primaryBtn(theme)}>
                              <Pencil size={14} /> Edit Zone
                            </button>
                          </div>
                        )} */}
                        {/* {selectedPidsAssetId && (
                          <div style={{ display: "flex", gap: 8 }}>
                            <button type="button" onClick={() => openZoneModal("view")} disabled={selectedPidsZoneNumber === null} style={secondaryBtn(theme)}>
                              <Eye size={14} /> View Zone
                            </button>
                            <button type="button" onClick={() => openZoneModal("edit")} disabled={selectedPidsZoneNumber === null} style={primaryBtn(theme)}>
                              <Pencil size={14} /> Edit Zone
                            </button>
                            <button
                              type="button"
                              onClick={() => selectedPidsZoneNumber !== null && handleDeleteZone(selectedPidsZoneNumber)}
                              disabled={selectedPidsZoneNumber === null || deletingZoneNumber === selectedPidsZoneNumber}
                              style={{ ...secondaryBtn(theme), color: theme.colors.danger, borderColor: theme.colors.danger }}
                            >
                              <Trash2 size={14} /> Delete Zone
                            </button>
                          </div>
                        )} */}
                      {/* </div>
                    )} */}

                    {createZoneModalOpen && selectedPidsAssetId && (
                      <div style={{ position: "fixed", inset: 0, zIndex: 3000, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center" }} onClick={() => setCreateZoneModalOpen(false)}>
                        <div onClick={(e) => e.stopPropagation()} style={{ background: theme.colors.surface, borderRadius: theme.radius.lg, border: `1px solid ${theme.colors.border}`, width: "min(560px, 92vw)", maxHeight: "80vh", display: "grid", gridTemplateRows: "auto 1fr auto", overflow: "hidden" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: theme.spacing.md, borderBottom: `1px solid ${theme.colors.border}` }}>
                            <div style={{ fontWeight: 700 }}>Create Zone</div>
                            <button type="button" onClick={() => setCreateZoneModalOpen(false)} style={{ border: "none", background: "transparent", cursor: "pointer", color: theme.colors.textSecondary }}><X size={18} /></button>
                          </div>
                          <div style={{ overflowY: "auto", padding: theme.spacing.md, display: "grid", gap: 12 }}>
                            {createZoneError && <div style={{ color: theme.colors.danger, fontSize: 13 }}>{createZoneError}</div>}
                            <FloatingInput label="Zone Number*" type="number" value={createZoneNumber} onChange={(e: any) => setCreateZoneNumber(e.target.value)} />
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                              <FloatingInput type="number" label="Start Latitude*" value={createZoneStartLat} onChange={(e: any) => setCreateZoneStartLat(e.target.value)} />
                              <FloatingInput type="number" label="Start Longitude*" value={createZoneStartLon} onChange={(e: any) => setCreateZoneStartLon(e.target.value)} />
                              <FloatingInput type="number" label="End Latitude*" value={createZoneEndLat} onChange={(e: any) => setCreateZoneEndLat(e.target.value)} />
                              <FloatingInput type="number" label="End Longitude*" value={createZoneEndLon} onChange={(e: any) => setCreateZoneEndLon(e.target.value)} />
                            </div>
                            <div style={{ fontSize: 12, fontWeight: 600, color: theme.colors.textSecondary }}>Mid Points (optional)</div>
                            {createZoneMidPoints.map((p, index) => (
                              <div key={index} style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 8, alignItems: "center" }}>
                                <input type="number" placeholder="Latitude" value={p.lat} onChange={(e) => setCreateZoneMidPoints((prev) => prev.map((pt, i) => i === index ? { ...pt, lat: e.target.value } : pt))} style={{ padding: "8px 10px", borderRadius: 6, border: `1px solid ${theme.colors.border}`, background: theme.colors.surfaceAlt }} />
                                <input type="number" placeholder="Longitude" value={p.lon} onChange={(e) => setCreateZoneMidPoints((prev) => prev.map((pt, i) => i === index ? { ...pt, lon: e.target.value } : pt))} style={{ padding: "8px 10px", borderRadius: 6, border: `1px solid ${theme.colors.border}`, background: theme.colors.surfaceAlt }} />
                                <button type="button" onClick={() => setCreateZoneMidPoints((prev) => prev.filter((_, i) => i !== index))} style={{ border: "none", background: "transparent", color: theme.colors.danger, cursor: "pointer" }}><Trash2 size={16} /></button>
                              </div>
                            ))}
                            <button type="button" onClick={() => setCreateZoneMidPoints((prev) => [...prev, { lat: "", lon: "" }])} style={{ ...secondaryBtn(theme), width: "fit-content", display: "flex", alignItems: "center", gap: 6 }}><Plus size={14} /> Add Mid Point</button>
                          </div>
                          <div style={{ padding: theme.spacing.md, borderTop: `1px solid ${theme.colors.border}`, display: "flex", gap: 10 }}>
                            {/* <button type="button" disabled={createZoneSaving} style={primaryBtn(theme)}>{createZoneSaving ? "Creating..." : "Create"}</button> */}
                            <button type="button" onClick={handleCreateZoneSave} disabled={createZoneSaving} style={primaryBtn(theme)}>{createZoneSaving ? "Creating..." : "Create"}</button>
                            <button type="button" onClick={() => setCreateZoneModalOpen(false)} style={secondaryBtn(theme)}>Cancel</button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* {pidsZoneModalOpen && selectedPidsZoneNumber !== null && (
                      <div style={{ position: "fixed", inset: 0, zIndex: 3000, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center" }} onClick={() => setPidsZoneModalOpen(false)}>
                        <div onClick={(e) => e.stopPropagation()} style={{ background: theme.colors.surface, borderRadius: theme.radius.lg, border: `1px solid ${theme.colors.border}`, width: "min(560px, 92vw)", maxHeight: "80vh", display: "grid", gridTemplateRows: "auto 1fr auto", overflow: "hidden" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: theme.spacing.md, borderBottom: `1px solid ${theme.colors.border}` }}>
                            <div style={{ fontWeight: 700 }}>{pidsZoneModalMode === "edit" ? "Edit Zone" : "View Zone"} — Zone {selectedPidsZoneNumber}</div>
                            <button type="button" onClick={() => setPidsZoneModalOpen(false)} style={{ border: "none", background: "transparent", cursor: "pointer", color: theme.colors.textSecondary }}><X size={18} /></button>
                          </div>
                          <div style={{ overflowY: "auto", padding: theme.spacing.md, display: "grid", gap: 8 }}>
                            {pidsZoneModalError && <div style={{ color: theme.colors.danger, fontSize: 13 }}>{pidsZoneModalError}</div>}
                            {pidsZoneModalPoints.map((point: any, index: number) => {
                              const isEndpoint = index === 0 || index === pidsZoneModalPoints.length - 1;
                              const label = index === 0 ? "Start" : index === pidsZoneModalPoints.length - 1 ? "End" : `Mid ${index}`;
                              return (
                                <div key={point.id ?? index} style={{ display: "grid", gridTemplateColumns: pidsZoneModalMode === "edit" ? "70px 1fr 1fr auto" : "70px 1fr 1fr", gap: 8, alignItems: "center", padding: "6px 8px", border: `1px solid ${theme.colors.border}`, borderRadius: theme.radius.sm, background: theme.colors.surfaceAlt }}>
                                  <span style={{ fontSize: 12, fontWeight: 600, color: theme.colors.textSecondary }}>{label}</span>
                                  {pidsZoneModalMode === "edit" ? (
                                    <>
                                      <input type="number" defaultValue={point.lat} style={{ padding: "6px 8px", borderRadius: 4, border: `1px solid ${theme.colors.border}`, background: theme.colors.surface, width: "100%" }} />
                                      <input type="number" defaultValue={point.lon} style={{ padding: "6px 8px", borderRadius: 4, border: `1px solid ${theme.colors.border}`, background: theme.colors.surface, width: "100%" }} />
                                      <button type="button" disabled={isEndpoint} title={isEndpoint ? "Start/End can't be removed" : "Remove point"} style={{ border: "none", background: "transparent", color: isEndpoint ? theme.colors.textSecondary : theme.colors.danger, cursor: isEndpoint ? "not-allowed" : "pointer", opacity: isEndpoint ? 0.4 : 1 }}><Trash2 size={16} /></button>
                                    </>
                                  ) : (
                                    <>
                                      <span style={{ fontSize: 13 }}>{point.lat}</span>
                                      <span style={{ fontSize: 13 }}>{point.lon}</span>
                                    </>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                          {pidsZoneModalMode === "edit" && (
                            <div style={{ padding: theme.spacing.md, borderTop: `1px solid ${theme.colors.border}`, display: "grid", gap: 8 }}>
                              <div style={{ fontSize: 12, fontWeight: 600, color: theme.colors.textSecondary }}>Add new point</div>
                              <div style={{ display: "flex", gap: 8 }}>
                                <input type="number" placeholder="Latitude" value={newZonePointLat} onChange={(e) => setNewZonePointLat(e.target.value)} style={{ flex: 1, padding: "8px 10px", borderRadius: 6, border: `1px solid ${theme.colors.border}`, background: theme.colors.surfaceAlt }} />
                                <input type="number" placeholder="Longitude" value={newZonePointLon} onChange={(e) => setNewZonePointLon(e.target.value)} style={{ flex: 1, padding: "8px 10px", borderRadius: 6, border: `1px solid ${theme.colors.border}`, background: theme.colors.surfaceAlt }} />
                                <button type="button" style={{ display: "flex", alignItems: "center", gap: 6, border: "none", borderRadius: 6, background: theme.colors.primary, color: "#fff", padding: "8px 14px", cursor: "pointer", fontWeight: 600 }}><Plus size={14} /> Add</button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )} */}

                    {pidsZoneModalOpen && selectedPidsAssetId && (
                      <div style={{ position: "fixed", inset: 0, zIndex: 3000, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center" }} onClick={() => setPidsZoneModalOpen(false)}>
                        <div onClick={(e) => e.stopPropagation()} style={{ background: theme.colors.surface, borderRadius: theme.radius.lg, border: `1px solid ${theme.colors.border}`, width: "min(640px, 92vw)", maxHeight: "85vh", display: "grid", gridTemplateRows: "auto 1fr", overflow: "hidden" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: theme.spacing.md, borderBottom: `1px solid ${theme.colors.border}` }}>
                            <div style={{ fontWeight: 700 }}>
                              {pidsZoneModalMode === "edit" ? "Edit Zones" : "View Zones"} — {filteredAssets.find((a) => a.id === selectedPidsAssetId)?.name}
                            </div>
                            <button type="button" onClick={() => setPidsZoneModalOpen(false)} style={{ border: "none", background: "transparent", cursor: "pointer", color: theme.colors.textSecondary }}><X size={18} /></button>
                          </div>
                          <div style={{ overflowY: "auto", padding: theme.spacing.md, display: "grid", gap: 16 }}>
                            {pidsZoneModalError && <div style={{ color: theme.colors.danger, fontSize: 13 }}>{pidsZoneModalError}</div>}
                            {(pidsZonesByAssetId[selectedPidsAssetId] ?? []).length === 0 && (
                              <div style={{ fontSize: 13, color: theme.colors.textSecondary }}>No zones yet for this device.</div>
                            )}
                            {(pidsZonesByAssetId[selectedPidsAssetId] ?? []).map((zone: any) => (
                              <div key={zone.zone_number} style={{ border: `1px solid ${theme.colors.border}`, borderRadius: theme.radius.md, padding: theme.spacing.sm, display: "grid", gap: 8 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                  <div style={{ fontWeight: 600, fontSize: 14 }}>Zone {zone.zone_number}</div>
                                  {pidsZoneModalMode === "edit" && (
                                    // <button
                                    //   type="button"
                                    //   onClick={() => handleDeleteZone(zone.zone_number)}
                                    //   disabled={deletingZoneNumber === zone.zone_number}
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteZone(zone.id)}
                                      disabled={deletingZoneNumber === (zone.id as any)}
                                      style={{ display: "flex", alignItems: "center", gap: 4, border: `1px solid ${theme.colors.danger}`, background: "transparent", color: theme.colors.danger, borderRadius: 6, padding: "4px 8px", cursor: "pointer", fontSize: 12 }}
                                    >
                                      <Trash2 size={12} /> Delete Zone
                                    </button>
                                  )}
                                </div>
                                {/* {zone.points.map((point: any, index: number) => {
                                  const isEndpoint = index === 0 || index === zone.points.length - 1;
                                  const label = index === 0 ? "Start" : index === zone.points.length - 1 ? "End" : `Mid ${index}`; */}
                                {zoneToOrderedPoints(zone).map((point, index, arr) => {
                                  const isEndpoint = index === 0 || index === arr.length - 1;
                                  const label = index === 0 ? "Start" : index === arr.length - 1 ? "End" : `Mid ${index}`;
                                  return (
                                    <div key={point.id ?? index} style={{ display: "grid", gridTemplateColumns: pidsZoneModalMode === "edit" ? "60px 1fr 1fr auto" : "60px 1fr 1fr", gap: 8, alignItems: "center" }}>
                                      <span style={{ fontSize: 12, fontWeight: 600, color: theme.colors.textSecondary }}>{label}</span>
                                      {pidsZoneModalMode === "edit" ? (
                                        <>
                                          {/* <input type="number" defaultValue={point.lat} style={{ padding: "6px 8px", borderRadius: 4, border: `1px solid ${theme.colors.border}`, background: theme.colors.surfaceAlt, width: "100%" }} />
                                          <input type="number" defaultValue={point.lon} style={{ padding: "6px 8px", borderRadius: 4, border: `1px solid ${theme.colors.border}`, background: theme.colors.surfaceAlt, width: "100%" }} />
                                          <button type="button" disabled={isEndpoint} title={isEndpoint ? "Start/End can't be removed" : "Remove point"} style={{ border: "none", background: "transparent", color: isEndpoint ? theme.colors.textSecondary : theme.colors.danger, cursor: isEndpoint ? "not-allowed" : "pointer", opacity: isEndpoint ? 0.4 : 1 }}><Trash2 size={14} /></button> */}
                                          <input
                                            type="number"
                                            defaultValue={point.lat}
                                            onBlur={async (e) => {
                                              const lat = Number(e.target.value);
                                              if (Number.isFinite(lat) && lat !== point.lat && selectedPidsAssetId) {
                                                await updatePidsZonePoint(point.id, lat, point.lon);
                                                await loadPidsZonesForAsset(selectedPidsAssetId);
                                              }
                                            }}
                                            style={{ padding: "6px 8px", borderRadius: 4, border: `1px solid ${theme.colors.border}`, background: theme.colors.surfaceAlt, width: "100%" }}
                                          />
                                          <input
                                            type="number"
                                            defaultValue={point.lon}
                                            onBlur={async (e) => {
                                              const lon = Number(e.target.value);
                                              if (Number.isFinite(lon) && lon !== point.lon && selectedPidsAssetId) {
                                                await updatePidsZonePoint(point.id, point.lat, lon);
                                                await loadPidsZonesForAsset(selectedPidsAssetId);
                                              }
                                            }}
                                            style={{ padding: "6px 8px", borderRadius: 4, border: `1px solid ${theme.colors.border}`, background: theme.colors.surfaceAlt, width: "100%" }}
                                          />
                                          <button
                                            type="button"
                                            disabled={isEndpoint}
                                            onClick={async () => {
                                              if (isEndpoint || !selectedPidsAssetId) return;
                                              await deletePidsZonePoint(point.id);
                                              await loadPidsZonesForAsset(selectedPidsAssetId);
                                            }}
                                            title={isEndpoint ? "Start/End can't be removed" : "Remove point"}
                                            style={{ border: "none", background: "transparent", color: isEndpoint ? theme.colors.textSecondary : theme.colors.danger, cursor: isEndpoint ? "not-allowed" : "pointer", opacity: isEndpoint ? 0.4 : 1 }}
                                          ><Trash2 size={14} /></button>
                                        </>
                                      ) : (
                                        <>
                                          <span style={{ fontSize: 13 }}>{point.lat}</span>
                                          <span style={{ fontSize: 13 }}>{point.lon}</span>
                                        </>
                                      )}
                                    </div>
                                  );
                                })}
                                {pidsZoneModalMode === "edit" && (
                                  <AddZonePointRow
                                    onAdd={async (lat, lon) => {
                                      await addPidsZonePoint(zone.id, lat, lon);
                                      if (selectedPidsAssetId) await loadPidsZonesForAsset(selectedPidsAssetId);
                                    }}
                                  />
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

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
          MODAL HEADER
      ========================================================= */}
                          <div
                            style={{
                              position: "sticky",
                              top: 0,
                              zIndex: 2,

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
                                Update asset configuration and save your
                                changes.
                              </div>
                            </div>

                            {/* CLOSE BUTTON */}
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

                                transition: "all .2s ease",
                              }}
                            >
                              ×
                            </button>
                          </div>

                          {/* =========================================================
          EDIT FORM BODY
      ========================================================= */}
                          <div
                            style={{
                              padding: 24,
                            }}
                          >
                            <div style={formGrid}>
                              {/* =====================================================
              BASIC ASSET FIELDS
          ===================================================== */}

                              <FloatingInput
                                value={editingName}
                                onChange={(e: any) =>
                                  setEditingName(e.target.value)
                                }
                                label="Name*"
                              />

                              <FloatingInput
                                value={editingLatitude}
                                onChange={(e: any) =>
                                  setEditingLatitude(e.target.value)
                                }
                                label="Lat*"
                                type="number"
                              />

                              <FloatingInput
                                value={editingLongitude}
                                onChange={(e: any) =>
                                  setEditingLongitude(e.target.value)
                                }
                                label="Long*"
                                type="number"
                              />

                              {!isSignalAnalyzerSelected && !isElectricFenceSelected && !isPidsSelected && (
                                <FloatingInput
                                  value={editingRangeM}
                                  onChange={(e: any) =>
                                    setEditingRangeM(e.target.value)
                                  }
                                  label="Circle Range (km)*"
                                />
                              )}

                              {isPidsSelected && (
                                <>
                                  <FloatingInput value={editingPidsIpAddress} onChange={(e: any) => setEditingPidsIpAddress(e.target.value)} label="IP Address*" />
                                  <FloatingInput value={editingPidsPort} onChange={(e: any) => setEditingPidsPort(e.target.value)} label="Port*" type="number" />
                                  <FloatingInput value={editingPidsUnitId} onChange={(e: any) => setEditingPidsUnitId(e.target.value)} label="Unit ID (1-10)*" type="number" />
                                  {/* <div>
                                    <label style={{ display: "block", fontSize: "0.8rem", color: theme.colors.textMuted, marginBottom: theme.spacing.xs }}>
                                      Update Map Configuration (Excel)
                                    </label>
                                    <input
                                      type="file"
                                      accept=".xlsx, .xls"
                                      onChange={(e) => setEditingPidsExcelFile(e.target.files ? e.target.files[0] : null)}
                                      style={{ padding: theme.spacing.sm, border: `1px solid ${theme.colors.border}`, borderRadius: theme.radius.md, width: "100%", background: theme.colors.surface }}
                                    />
                                  </div> */}
                                </>
                              )}

                              {/* =====================================================
              DIRECTION FINDER
          ===================================================== */}

                              {isDirectionFinderSelected && (
                                <>
                                  <FloatingInput
                                    label="Manufacturer"
                                    value={editingDfManufacturer}
                                    onChange={(e: any) =>
                                      setEditingDfManufacturer(e.target.value)
                                    }
                                  />

                                  <FloatingInput
                                    label="Network Node Id*"
                                    value={editingdfNetworkNodeId}
                                    onChange={(e: any) =>
                                      setEditingdfNetworkNodeId(e.target.value)
                                    }
                                  />

                                  <FloatingInput
                                    label="IP Address*"
                                    value={editingdfIpv4}
                                    onChange={(e: any) =>
                                      setEditingdfIpv4(e.target.value)
                                    }
                                  />

                                  <FloatingInput
                                    label="Port*"
                                    value={editdfPort}
                                    onChange={(e: any) =>
                                      setEditingdfPort(e.target.value)
                                    }
                                  />

                                  <FloatingInput
                                    label="Model Number"
                                    value={editingDfModelNumber}
                                    onChange={(e: any) =>
                                      setEditingDfModelNumber(e.target.value)
                                    }
                                  />

                                  <FloatingInput
                                    label="Serial Number"
                                    value={editingDfSerialNumber}
                                    onChange={(e: any) =>
                                      setEditingDfSerialNumber(e.target.value)
                                    }
                                  />

                                  <FloatingInput
                                    label="Platform Class"
                                    value={editingDfPlatformClass}
                                    onChange={(e: any) =>
                                      setEditingDfPlatformClass(e.target.value)
                                    }
                                  />

                                  <FloatingInput
                                    label="Mobility Class"
                                    value={editingDfMobilityClass}
                                    onChange={(e: any) =>
                                      setEditingDfMobilityClass(e.target.value)
                                    }
                                  />

                                  <FloatingInput
                                    label="Mission Domain"
                                    value={editingDfMissionDomain}
                                    onChange={(e: any) =>
                                      setEditingDfMissionDomain(e.target.value)
                                    }
                                  />

                                  <FloatingInput
                                    label="Antenna Array Type"
                                    value={editingDfAntennaArrayType}
                                    onChange={(e: any) =>
                                      setEditingDfAntennaArrayType(
                                        e.target.value,
                                      )
                                    }
                                  />

                                  <FloatingInput
                                    type="number"
                                    label="RF Min MHz*"
                                    value={editingDfRfMinMhz}
                                    onChange={(e: any) =>
                                      setEditingDfRfMinMhz(e.target.value)
                                    }
                                  />

                                  <FloatingInput
                                    type="number"
                                    label="RF Max MHz*"
                                    value={editingDfRfMaxMhz}
                                    onChange={(e: any) =>
                                      setEditingDfRfMaxMhz(e.target.value)
                                    }
                                  />

                                  <FloatingInput
                                    label="Security Classification"
                                    value={editingDfSecurityClassification}
                                    onChange={(e: any) =>
                                      setEditingDfSecurityClassification(
                                        e.target.value,
                                      )
                                    }
                                  />
                                </>
                              )}

                              {/* =====================================================
              JAMMER
          ===================================================== */}

                              {isJammerSelected && (
                                <>
                                  <FloatingInput
                                    label="Manufacturer*"
                                    value={editingJammerManufacturer}
                                    onChange={(e: any) =>
                                      setEditingJammerManufacturer(
                                        e.target.value,
                                      )
                                    }
                                  />

                                  <FloatingInput
                                    label="Model Number*"
                                    value={editingJammerModelNumber}
                                    onChange={(e: any) =>
                                      setEditingJammerModelNumber(
                                        e.target.value,
                                      )
                                    }
                                  />

                                  <FloatingInput
                                    label="Serial Number*"
                                    value={editingJammerSerialNumber}
                                    onChange={(e: any) =>
                                      setEditingJammerSerialNumber(
                                        e.target.value,
                                      )
                                    }
                                  />

                                  <FloatingInput
                                    label="Jammer Subtype*"
                                    value={editingJammerSubtype}
                                    onChange={(e: any) =>
                                      setEditingJammerSubtype(e.target.value)
                                    }
                                  />

                                  <FloatingInput
                                    label="Mission Domain*"
                                    value={editingJammerMissionDomain}
                                    onChange={(e: any) =>
                                      setEditingJammerMissionDomain(
                                        e.target.value,
                                      )
                                    }
                                  />

                                  <FloatingInput
                                    label="Platform Type*"
                                    value={editingJammerPlatformType}
                                    onChange={(e: any) =>
                                      setEditingJammerPlatformType(
                                        e.target.value,
                                      )
                                    }
                                  />

                                  <FloatingInput
                                    label="IP Address*"
                                    value={editingJammerIpAddress}
                                    onChange={(e: any) =>
                                      setEditingJammerIpAddress(e.target.value)
                                    }
                                  />

                                  <FloatingInput
                                    type="number"
                                    label="Port*"
                                    value={editingJammerPort}
                                    onChange={(e: any) =>
                                      setEditingJammerPort(e.target.value)
                                    }
                                  />

                                  <FloatingInput
                                    type="number"
                                    label="RF Min MHz*"
                                    value={editingJammerRfMinMhz}
                                    onChange={(e: any) =>
                                      setEditingJammerRfMinMhz(e.target.value)
                                    }
                                  />

                                  <FloatingInput
                                    type="number"
                                    label="RF Max MHz*"
                                    value={editingJammerRfMaxMhz}
                                    onChange={(e: any) =>
                                      setEditingJammerRfMaxMhz(e.target.value)
                                    }
                                  />

                                  <FloatingInput
                                    label="Security Classification*"
                                    value={editingJammerSecurityClassification}
                                    onChange={(e: any) =>
                                      setEditingJammerSecurityClassification(
                                        e.target.value,
                                      )
                                    }
                                  />
                                </>
                              )}

                              {/* =====================================================
              C2
          ===================================================== */}

                              {isC2Selected ||
                                (isRadarSelected && (
                                  <>
                                    <select
                                      value={editingC2Status}
                                      onChange={(e) =>
                                        setEditingC2Status(e.target.value)
                                      }
                                      style={{
                                        padding: "8px 12px",
                                        borderRadius: 6,
                                        border: `1px solid ${theme.colors.border}`,
                                        background: theme.colors.surface,
                                        color: theme.colors.textPrimary,
                                        minHeight: 42,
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

                                    <FloatingInput
                                      type="number"
                                      label="Height*"
                                      value={editingHeightM}
                                      onChange={(e: any) =>
                                        setEditingHeightM(e.target.value)
                                      }
                                    />

                                    <FloatingInput
                                      type="number"
                                      label="Bearing*"
                                      value={editingBearingDeg}
                                      onChange={(e: any) =>
                                        setEditingBearingDeg(e.target.value)
                                      }
                                    />

                                    <FloatingInput
                                      type="number"
                                      label="FOV*"
                                      value={editingFovDeg}
                                      onChange={(e: any) =>
                                        setEditingFovDeg(e.target.value)
                                      }
                                    />
                                  </>
                                ))}

                              {/* =====================================================
              RADAR
          ===================================================== */}

                              {isRadarSelected && (
                                <select
                                  value={editingC2Status}
                                  onChange={(e) =>
                                    setEditingC2Status(e.target.value)
                                  }
                                  style={{
                                    padding: "8px 12px",
                                    borderRadius: 6,
                                    border: `1px solid ${theme.colors.border}`,
                                    background: theme.colors.surface,
                                    color: theme.colors.textPrimary,
                                    minHeight: 42,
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
                                  <FloatingInput
                                    label="IP Address*"
                                    value={editingElectricFenceIpAddress}
                                    onChange={(e: any) =>
                                      setEditingElectricFenceIpAddress(
                                        e.target.value,
                                      )
                                    }
                                  />

                                  <FloatingInput
                                    type="number"
                                    label="Port*"
                                    value={editingElectricFencePort}
                                    onChange={(e: any) =>
                                      setEditingElectricFencePort(
                                        e.target.value,
                                      )
                                    }
                                  />

                                  <select
                                    value={editingElectricFenceFirmware}
                                    onChange={(e) =>
                                      setEditingElectricFenceFirmware(
                                        e.target.value,
                                      )
                                    }
                                    style={{
                                      padding: "8px 12px",
                                      borderRadius: 6,
                                      border: `1px solid ${theme.colors.border}`,
                                      background: theme.colors.surface,
                                      color: theme.colors.textPrimary,
                                      minHeight: 42,
                                    }}
                                  >
                                    <option value="new">New Firmware</option>
                                    <option value="old">Old Firmware</option>
                                  </select>
                                </>
                              )}

                              {/* =====================================================
              SIGNAL ANALYZER
          ===================================================== */}

                              {isSignalAnalyzerSelected && (
                                <>
                                  <FloatingInput
                                    label="Signal Source*"
                                    value={signalSource}
                                    onChange={(e: any) =>
                                      setSignalSource(e.target.value)
                                    }
                                  />

                                  <FloatingInput
                                    type="number"
                                    label="Frequency*"
                                    value={String(frequency)}
                                    onChange={(e: any) =>
                                      setFrequency(Number(e.target.value))
                                    }
                                  />

                                  <FloatingInput
                                    label="IP Address*"
                                    value={ipAddress}
                                    onChange={(e: any) =>
                                      setIpAddress(e.target.value)
                                    }
                                  />

                                  <FloatingInput
                                    type="number"
                                    label="Port*"
                                    value={port}
                                    onChange={(e: any) =>
                                      setPort(e.target.value)
                                    }
                                  />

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

                                  <select
                                    value={operatorId}
                                    onChange={(e) =>
                                      setOperatorId(e.target.value)
                                    }
                                    style={{
                                      padding: "8px 12px",
                                      borderRadius: 6,
                                      border: `1px solid ${theme.colors.border}`,
                                      background: theme.colors.surface,
                                      color: theme.colors.textPrimary,
                                      minHeight: 42,
                                    }}
                                  >
                                    <option value="">Operator ID*</option>

                                    <option value="1">1</option>
                                    <option value="2">2</option>
                                    <option value="3">3</option>
                                  </select>
                                </>
                              )}
                            </div>

                            {/* =========================================================
            FOOTER BUTTONS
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
                              {/* CANCEL */}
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

                                  transition: "all .2s ease",
                                }}
                              >
                                Cancel
                              </button>

                              {/* SAVE */}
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

                                  boxShadow:
                                    theme.mode === "dark"
                                      ? "0 8px 25px rgba(0,229,255,.25)"
                                      : "0 8px 25px rgba(37,99,235,.20)",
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

          {!isElectricFenceSelected && !isPidsSelected && (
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
                  // title={!selectedFenceAssetId || !fencePathsByAssetId[selectedFenceAssetId ?? ""] ? "Select a fence device from the table first" : "View fence path points"}
                  title={
                    !selectedFenceAssetId
                      ? "Select a fence device from the table first"
                      : !fencePathsByAssetId[selectedFenceAssetId]
                        ? "This device has no fence path yet"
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
                  // title={!selectedFenceAssetId || !fencePathsByAssetId[selectedFenceAssetId ?? ""] ? "Select a fence device from the table first" : "Edit fence path points"}
                  title={
                    !selectedFenceAssetId
                      ? "Select a fence device from the table first"
                      : !fencePathsByAssetId[selectedFenceAssetId]
                        ? "This device has no fence path yet"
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
          {isPidsSelected && (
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
                  ref={pidsZonesFileInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  style={{ display: "none" }}
                  onChange={handlePidsZonesFileSelected}
                />
                <button
                  type="button"
                  onClick={() => pidsZonesFileInputRef.current?.click()}
                  disabled={uploadingPidsZones}
                  title="Upload PIDS zones file"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    border: `1px solid ${theme.colors.border}`,
                    borderRadius: theme.radius.md,
                    background: theme.colors.surfaceAlt,
                    color: theme.colors.textPrimary,
                    padding: "8px 14px",
                    cursor: uploadingPidsZones ? "not-allowed" : "pointer",
                    fontWeight: 600,
                    fontSize: 13,
                    opacity: uploadingPidsZones ? 0.5 : 1,
                  }}
                >
                  <Upload size={14} />
                  {uploadingPidsZones ? "Uploading..." : "Upload PIDS Zones"}
                </button>
                <button
                  type="button"
                  onClick={() => openZoneModal("view")}
                  disabled={!selectedPidsAssetId || (pidsZonesByAssetId[selectedPidsAssetId ?? ""] ?? []).length === 0}
                  title={
                    !selectedPidsAssetId
                      ? "Select a PIDS device from the table first"
                      : (pidsZonesByAssetId[selectedPidsAssetId] ?? []).length === 0
                        ? "This device has no zones yet"
                        : "View zone points"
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
                    cursor: !selectedPidsAssetId || (pidsZonesByAssetId[selectedPidsAssetId ?? ""] ?? []).length === 0 ? "not-allowed" : "pointer",
                    fontWeight: 600,
                    fontSize: 13,
                    opacity: !selectedPidsAssetId || (pidsZonesByAssetId[selectedPidsAssetId ?? ""] ?? []).length === 0 ? 0.5 : 1,
                  }}
                >
                  <Eye size={14} />
                  View Zones
                </button>
                <button
                  type="button"
                  onClick={() => openZoneModal("edit")}
                  disabled={!selectedPidsAssetId || (pidsZonesByAssetId[selectedPidsAssetId ?? ""] ?? []).length === 0}
                  title={
                    !selectedPidsAssetId
                      ? "Select a PIDS device from the table first"
                      : (pidsZonesByAssetId[selectedPidsAssetId] ?? []).length === 0
                        ? "This device has no zones yet"
                        : "Edit zone points"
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
                    cursor: !selectedPidsAssetId || (pidsZonesByAssetId[selectedPidsAssetId ?? ""] ?? []).length === 0 ? "not-allowed" : "pointer",
                    fontWeight: 600,
                    fontSize: 13,
                    opacity: !selectedPidsAssetId || (pidsZonesByAssetId[selectedPidsAssetId ?? ""] ?? []).length === 0 ? 0.5 : 1,
                  }}
                >
                  <Pencil size={14} />
                  Edit Zones
                </button>
                <button
                  type="button"
                  onClick={() => setCreateZoneModalOpen(true)}
                  disabled={!selectedPidsAssetId}
                  title={!selectedPidsAssetId ? "Select a PIDS device from the table first" : "Create a new zone for this device"}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    border: `1px solid ${theme.colors.border}`,
                    borderRadius: theme.radius.md,
                    background: theme.colors.surfaceAlt,
                    color: theme.colors.textPrimary,
                    padding: "8px 14px",
                    cursor: !selectedPidsAssetId ? "not-allowed" : "pointer",
                    fontWeight: 600,
                    fontSize: 13,
                    opacity: !selectedPidsAssetId ? 0.5 : 1,
                  }}
                >
                  <Plus size={14} />
                  Create Zone
                </button>
              </div>
              {pidsZonesUploadMessage && (
                <div style={{ fontSize: 12, color: theme.colors.textSecondary }}>
                  {pidsZonesUploadMessage}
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
