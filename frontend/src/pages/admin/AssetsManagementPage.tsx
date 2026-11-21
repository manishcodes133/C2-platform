import { SetStateAction, useEffect, useMemo, useRef, useState } from "react";
import AppLayout from "../../components/layout/AppLayout";
import PageContainer from "../../components/layout/PageContainer";
// import AssetAppearanceCells from './AssetsManagement/AssetAppearanceCells';
import { useTheme } from "../../context/ThemeContext";
import { useLicense } from "../../context/LicenseContext";
import {
  type AssetRecord,
} from "../../api/assets";

import toast from "react-hot-toast";
import { GameToast } from "../../components/layout/GameToast";
import { dualApuApi } from "../../api/dualApuApi";
import { createAsset, updateAsset } from "../../api/assets";
import {
  getElectricFenceStatuses,
  getElectricFencePaths,
  uploadElectricFencePaths,
  addElectricFencePathPoint,
  updateElectricFencePathPoint,
  deleteElectricFencePathPoint,
  createElectricFencePathDirect,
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

import {
  ASSET_TYPE_OPTIONS,
  licensedAssetTypeOptions,
  kmInputToMeters,
  mapProfilesByAssetId,
  metersToKmInput,
  normalizeAssetType,
  type AssetTypeOption,
  validateRequired,
} from "./assetsManagementUtils";

import VMSConfigurationsSection from "./vms/VMSConfigurationsSection";
import CamerasManagementPage from "../../modules/cameras/pages/CamerasManagementPage";
import AccessControlManagementPage from "../../modules/access-control/pages/AccessControlManagementPage";
import LocationPicker from "../../components/layout/LocationPicker";
import AssetTable from "./AssetsManagement/AssetTable";
import AddAsset from "./AssetsManagement/AddAsset";
import EditAsset from "./AssetsManagement/EditAsset";
import HpmAssetFields, {
  EMPTY_HPM_FORM,
  validateHpmForm,
  type HpmFormValues,
} from "./AssetsManagement/HpmAssetFields";
import ApuFovField, { EMPTY_APU_FOV, validateApuFov } from "./AssetsManagement/ApuFovField";
import ApuFactorField, { DEFAULT_APU_FACTOR, validateApuFactor } from "./AssetsManagement/ApuFactorField";
import { useAssetsData } from "./AssetsManagement/useAssetsData";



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
    <div style={{ position: "relative", width: "100%", minWidth: 0 }}>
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
          minWidth: 0,
          boxSizing: "border-box",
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
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr) auto",
        gap: 8,
        marginTop: 4,
        width: "100%",
        minWidth: 0,
        alignItems: "center",
      }}
    >
      <input type="number" placeholder="Latitude" value={lat} onChange={(e) => setLat(e.target.value)} style={{ width: "100%", minWidth: 0, boxSizing: "border-box", padding: "6px 8px", borderRadius: 4, border: "1px solid #444" }} />
      <input type="number" placeholder="Longitude" value={lon} onChange={(e) => setLon(e.target.value)} style={{ width: "100%", minWidth: 0, boxSizing: "border-box", padding: "6px 8px", borderRadius: 4, border: "1px solid #444" }} />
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
  const { canFeature } = useLicense();
  const allowedAssetTypes = licensedAssetTypeOptions(canFeature);
  const [selectedAssetType, setAssetType] = useState<AssetTypeOption | null>(null);
  const assetType = allowedAssetTypes.find(option => option.value === selectedAssetType)?.value
    ?? allowedAssetTypes[0]?.value;

  const [name, setName] = useState("");
  const [icon, setIcon] = useState("");
  const [color, setColor] = useState("");



  // APU Configuration fields — ADD form
  const [apuConnectionMode, setApuConnectionMode] = useState("");
  const [apuBaudRate, setApuBaudRate] = useState("");
  const [apuComAddress, setApuComAddress] = useState("");
  const [apuIpAddress, setApuIpAddress] = useState("");
  const [apuStatus, setApuStatus] = useState("ACTIVE");
  const [apuConnectionType, setApuConnectionType] =
    useState<string>("");

  const [apuComPort, setApuComPort] =
    useState<string>("");

  const [apuPort, setApuPort] =
    useState<string>("");

  // Dual-axis APU: elevation drive COM port (SERIAL) or TCP port (TCP)
  const [apuElComPort, setApuElComPort] = useState("");
  const [apuElPort, setApuElPort] = useState("");

  // HPM (its own asset type, mounted on an APU) — ADD and EDIT forms
  const [hpmForm, setHpmForm] = useState<HpmFormValues>(EMPTY_HPM_FORM);
  const [editingHpmForm, setEditingHpmForm] = useState<HpmFormValues>(EMPTY_HPM_FORM);

  // APU field of view (deg): the width of the wedge drawn on the map — ADD and EDIT forms
  const [apuFovDeg, setApuFovDeg] = useState(EMPTY_APU_FOV);
  const [editingApuFovDeg, setEditingApuFovDeg] = useState(EMPTY_APU_FOV);
  const [apuRangeFactor, setApuRangeFactor] = useState(DEFAULT_APU_FACTOR);
  const [editingApuRangeFactor, setEditingApuRangeFactor] = useState(DEFAULT_APU_FACTOR);

  // Asset currently being edited
  const [assetBeingEdited, setAssetBeingEdited] =
    useState<AssetRecord | null>(null);

  // APU Configuration fields — EDIT form
  const [editingApuConnectionMode, setEditingApuConnectionMode] =
    useState("COM");
  const [editingApuComPort, setEditingApuComPort] = useState("");
  const [editingApuBaudRate, setEditingApuBaudRate] = useState("");
  const [editingApuComAddress, setEditingApuComAddress] = useState("");
  const [editingApuIpAddress, setEditingApuIpAddress] = useState("");
  const [editingApuPort, setEditingApuPort] = useState("");
  const [editingApuStatus, setEditingApuStatus] = useState("ACTIVE");
  const [editingApuConnectionType, setEditingApuConnectionType] =
    useState("SINGLE");
  // APU initial data passed to EditAsset
  const [apuInitialData, setApuInitialData] = useState<{
    apuConnectionMode: string;
    apuBaudRate: string | number;
    apuComAddress: string | number;
    apuIpAddress: string;
    apuPort: string | number;
    apuStatus: string;
  }>({
    apuConnectionMode: "COM",
    apuBaudRate: "",
    apuComAddress: "",
    apuIpAddress: "",
    apuPort: "",
    apuStatus: "ACTIVE",

  });



  const {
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
    sandBoxOptions,
    sandBoxProfileByAssetId,
    lightProfileByAssetId,
    loadAssets,
    executeCreateAsset,
    executeUpdateAsset,
    executeDeleteAsset,
  } = useAssetsData();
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
  const isCameraSelected = assetType === "CAMERA";
  const isHpmSelected = assetType === "HPM";
  const isApuAssetType = assetType === "APU";
  // APUs an HPM can be mounted on (its location is copied from the chosen APU).
  const apuAssetOptions = assets.filter((a) => (a.type ?? "").toUpperCase() === "APU");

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
  const [radarIpAddress, setRadarIpAddress] = useState("");
  const [radarTcpPort, setRadarTcpPort] = useState("");

  // Electric Fence fields
  const [electricFenceStatus, setElectricFenceStatus] = useState("ACTIVE");
  // const [electricFenceRangeM, setElectricFenceRangeM] = useState("");
  const [electricFenceLatitude, setElectricFenceLatitude] = useState("");
  const [electricFenceLongitude, setElectricFenceLongitude] = useState("");
  const [electricFenceIpAddress, setElectricFenceIpAddress] = useState("");
  const [electricFencePort, setElectricFencePort] = useState("");
  // const [electricFenceFirmware, setElectricFenceFirmware] = useState("new");
  const [electricFenceFirmware, setElectricFenceFirmware] = useState("");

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


  // Sand Box fields
  // const [sandBoxIpAddress, setSandBoxIpAddress] = useState("");
  const [sandBoxSiteId, setSandBoxSiteId] = useState("");
  // const [sandBoxPort, setSandBoxPort] = useState("");
  const [sandBoxGatewayId, setSandBoxGatewayId] = useState("");
  const [sandBoxChannelCount, setSandBoxChannelCount] = useState("");

  // Light fields
  // const [lightSandboxId, setLightSandboxId] = useState("");
  const [lightId, setLightId] = useState("");
  const [lightSandboxId, setLightSandboxId] = useState("");
  const [lightSandboxName, setLightSandboxName] = useState("");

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
  const [editingIcon, setEditingIcon] = useState("");
  const [editingColor, setEditingColor] = useState("");
  const [editingLatitude, setEditingLatitude] = useState("");
  const [editingLongitude, setEditingLongitude] = useState("");
  const [editingC2Status, setEditingC2Status] = useState("ACTIVE");
  const [editingHeightM, setEditingHeightM] = useState("");
  const [editingRangeM, setEditingRangeM] = useState("");
  const [editingBearingDeg, setEditingBearingDeg] = useState("");
  const [editingFovDeg, setEditingFovDeg] = useState("");
  const [editingRadarIpAddress, setEditingRadarIpAddress] = useState("");
  const [editingRadarTcpPort, setEditingRadarTcpPort] = useState("");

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


  // const [editingSandBoxIpAddress, setEditingSandBoxIpAddress] = useState("");
  const [editingSandBoxSiteId, setEditingSandBoxSiteId] = useState("");
  // const [editingSandBoxPort, setEditingSandBoxPort] = useState("");
  const [editingSandBoxGatewayId, setEditingSandBoxGatewayId] = useState("");
  const [editingSandBoxChannelCount, setEditingSandBoxChannelCount] = useState("");
  // const [editingLightSandboxId, setEditingLightSandboxId] = useState("");
  const [editingLightId, setEditingLightId] = useState("");
  const [editingLightSandboxId, setEditingLightSandboxId] = useState("");
  const [editingLightSandboxName, setEditingLightSandboxName] = useState("");

  const [savingAssetId, setSavingAssetId] = useState<string | null>(null);
  const [deletingAssetId, setDeletingAssetId] = useState<string | null>(null);

  const [selectedLatitude, setSelectedLatitude] =
    useState<number | null>(null);

  const [selectedLongitude, setSelectedLongitude] =
    useState<number | null>(null);

  const [flyToLatitude, setFlyToLatitude] =
    useState<number | null>(null);

  const [flyToLongitude, setFlyToLongitude] =
    useState<number | null>(null);

  const [flyToAssetName, setFlyToAssetName] =
    useState<string | null>(null);

  const handleFlyToLocation = (
    latitude: number,
    longitude: number,
    assetName: string
  ) => {
    // Update map center
    setSelectedLatitude(latitude);
    setSelectedLongitude(longitude);

    // Update fly-to marker
    setFlyToLatitude(latitude);
    setFlyToLongitude(longitude);
    setFlyToAssetName(assetName);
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
    setHpmForm(EMPTY_HPM_FORM);
    setApuFovDeg(EMPTY_APU_FOV);
    setApuRangeFactor(DEFAULT_APU_FACTOR);
    setApuConnectionType("");
    setApuConnectionMode("");
    setApuBaudRate("");
    setApuComAddress("");
    setApuComPort("");
    setApuIpAddress("");
    setApuPort("");
    setApuElComPort("");
    setApuElPort("");
    setApuStatus("ACTIVE");
    setLatitude("");
    setLongitude("");
    setC2Status("ACTIVE");
    setHeightM("");
    setRangeM("");
    setBearingDeg("");
    setFovDeg("");
    setRadarIpAddress("");
    setRadarTcpPort("");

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
    // setElectricFenceFirmware("new");
    setElectricFenceFirmware("");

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

    // setSandBoxIpAddress("");
    setSandBoxSiteId("");
    // setSandBoxPort("");
    setSandBoxGatewayId("");
    setSandBoxChannelCount("");
    // setLightSandboxId("");
    setLightId("");
    setLightSandboxId("");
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

  const isApuSelected =
    String(assetType ?? "").trim().toLowerCase() === "apu" ||
    String(assetType ?? "").trim().toLowerCase() === "apu configuration";



  const handleCreateAsset = async () => {
    const errors: Record<string, string> = {};

    // Validate required text fields.
    const required = (
      field: string,
      value: unknown,
      message: string
    ) => {
      if (
        value === null ||
        value === undefined ||
        String(value).trim() === ""
      ) {
        errors[field] = message;
      }
    };

    // Validate required numeric fields.
    const requiredNumber = (
      field: string,
      value: unknown,
      message: string
    ) => {
      if (
        value === null ||
        value === undefined ||
        String(value).trim() === ""
      ) {
        errors[field] = message;
        return;
      }

      if (!Number.isFinite(Number(value))) {
        errors[field] = message;
      }
    };

    // Validate ports.
    const validatePort = (
      field: string,
      value: unknown,
      min = 1,
      max = 65535
    ) => {
      if (
        value === null ||
        value === undefined ||
        String(value).trim() === ""
      ) {
        return;
      }

      const portNumber = Number(value);

      if (
        !Number.isInteger(portNumber) ||
        portNumber < min ||
        portNumber > max
      ) {
        errors[field] = `Port must be an integer between ${min} and ${max}.`;
      }
    };

    try {
      console.log("CREATE HANDLER STARTED", { assetType });

      setError(null);
      setSuccess(null);

      // ============================================================
      // COMMON FIELDS
      // ============================================================

      required("name", name, "Name is required.");
      // An HPM has no coordinates of its own; it takes its APU's location.
      if (!isHpmSelected) {
        requiredNumber("latitude", latitude, "Latitude is required.");
        requiredNumber("longitude", longitude, "Longitude is required.");
      }

      if (String(latitude).trim() !== "" && Number.isFinite(Number(latitude))) {
        const lat = Number(latitude);

        if (lat < -90 || lat > 90) {
          errors.latitude = "Latitude must be between -90 and 90.";
        }
      }

      if (String(longitude).trim() !== "" && Number.isFinite(Number(longitude))) {
        const lng = Number(longitude);

        if (lng < -180 || lng > 180) {
          errors.longitude = "Longitude must be between -180 and 180.";
        }
      }

      // Circle range is not required for these asset types.
      const isCurrentAssetApu =
        String(assetType ?? "").trim().toUpperCase() === "APU" ||
        String(assetType ?? "").trim().toUpperCase().includes("APU");

      const rangeNotRequired =
        isPidsSelected ||
        isSignalAnalyzerSelected ||
        isElectricFenceSelected ||
        isVehicleSelected ||
        isSandBoxSelected ||
        isLightSelected ||
        isHpmSelected ||
        isCurrentAssetApu;

      if (!rangeNotRequired) {
        requiredNumber(
          "rangeM",
          rangeM,
          "Circle Range (km) is required."
        );

        if (
          String(rangeM).trim() !== "" &&
          Number.isFinite(Number(rangeM)) &&
          Number(rangeM) <= 0
        ) {
          errors.rangeM = "Circle Range must be greater than 0.";
        }
      }

      // ============================================================
      // DIRECTION FINDER
      // ============================================================

      if (isDirectionFinderSelected) {
        required("dfNetworkNodeId", dfNetworkNodeId, "Network Node ID is required.");
        required("dfIpv4", dfIpv4, "IP Address is required.");
        required("dfPort", dfPort, "Port is required.");

        validatePort("dfPort", dfPort);

        requiredNumber("dfRfMinMhz", dfRfMinMhz, "RF Min MHz is required.");
        requiredNumber("dfRfMaxMhz", dfRfMaxMhz, "RF Max MHz is required.");

        if (
          String(dfRfMinMhz).trim() !== "" &&
          String(dfRfMaxMhz).trim() !== "" &&
          Number.isFinite(Number(dfRfMinMhz)) &&
          Number.isFinite(Number(dfRfMaxMhz)) &&
          Number(dfRfMinMhz) > Number(dfRfMaxMhz)
        ) {
          errors.dfRfMaxMhz = "RF Max MHz must be greater than or equal to RF Min MHz.";
        }
      }

      // ============================================================
      // JAMMER
      // ============================================================

      if (isJammerSelected) {
        required("jammerManufacturer", jammerManufacturer, "Manufacturer is required.");
        required("jammerModelNumber", jammerModelNumber, "Model Number is required.");
        required("jammerSerialNumber", jammerSerialNumber, "Serial Number is required.");
        required("jammerSubtype", jammerSubtype, "Jammer Subtype is required.");
        required("jammerMissionDomain", jammerMissionDomain, "Mission Domain is required.");
        required("jammerPlatformType", jammerPlatformType, "Platform Type is required.");
        required("jammerIpAddress", jammerIpAddress, "IP Address is required.");
        required("jammerPort", jammerPort, "Port is required.");
        requiredNumber("jammerRfMinMhz", jammerRfMinMhz, "RF Min MHz is required.");
        requiredNumber("jammerRfMaxMhz", jammerRfMaxMhz, "RF Max MHz is required.");
        required(
          "jammerSecurityClassification",
          jammerSecurityClassification,
          "Security Classification is required."
        );

        validatePort("jammerPort", jammerPort);

        if (
          String(jammerRfMinMhz).trim() !== "" &&
          String(jammerRfMaxMhz).trim() !== "" &&
          Number.isFinite(Number(jammerRfMinMhz)) &&
          Number.isFinite(Number(jammerRfMaxMhz)) &&
          Number(jammerRfMinMhz) > Number(jammerRfMaxMhz)
        ) {
          errors.jammerRfMaxMhz = "RF Max MHz must be greater than or equal to RF Min MHz.";
        }
      }

      // ============================================================
      // ELECTRIC FENCE
      // ============================================================

      if (isElectricFenceSelected) {
        required("electricFenceIpAddress", electricFenceIpAddress, "IP Address is required.");
        required("electricFencePort", electricFencePort, "Port is required.");
        required(
          "electricFenceFirmware",
          electricFenceFirmware,
          "Please select a Firmware version."
        );

        validatePort("electricFencePort", electricFencePort);
      }

      // ============================================================
      // SIGNAL ANALYZER
      // ============================================================

      if (isSignalAnalyzerSelected) {
        required("ipAddress", ipAddress, "IP Address is required.");
        required("port", port, "Port is required.");

        validatePort("port", port);
      }

      // ============================================================
      // PIDS
      // ============================================================

      if (isPidsSelected) {
        required("pidsIpAddress", pidsIpAddress, "IP Address is required.");
        required("pidsPort", pidsPort, "Port is required.");
        required("pidsUnitId", pidsUnitId, "Unit ID is required.");

        validatePort("pidsPort", pidsPort, 850, 859);

        if (String(pidsUnitId).trim() !== "") {
          const unitId = Number(pidsUnitId);

          if (!Number.isInteger(unitId) || unitId < 1 || unitId > 10) {
            errors.pidsUnitId = "Unit ID must be between 1 and 10.";
          }
        }

        if (
          String(pidsPort).trim() !== "" &&
          Number.isInteger(Number(pidsPort)) &&
          Number(pidsPort) >= 850 &&
          Number(pidsPort) <= 859 &&
          String(pidsUnitId).trim() !== "" &&
          Number.isInteger(Number(pidsUnitId)) &&
          Number(pidsUnitId) !== Number(pidsPort) - 849
        ) {
          errors.pidsUnitId = "Unit ID must match the selected port.";
        }
      }

      // ============================================================
      // RADAR / C2 NODE
      // ============================================================

      if (isC2Selected || isRadarSelected) {
        requiredNumber("heightM", heightM, "Height is required.");
        requiredNumber("bearingDeg", bearingDeg, "Bearing is required.");
        requiredNumber("fovDeg", fovDeg, "FOV is required.");

        if (
          String(heightM).trim() !== "" &&
          Number.isFinite(Number(heightM)) &&
          Number(heightM) < 0
        ) {
          errors.heightM = "Height must be greater than or equal to 0.";
        }

        if (
          String(bearingDeg).trim() !== "" &&
          Number.isFinite(Number(bearingDeg)) &&
          (Number(bearingDeg) < 0 || Number(bearingDeg) >= 360)
        ) {
          errors.bearingDeg = "Bearing must be between 0 and 360 (excluding 360).";
        }

        if (fovDeg !== null && fovDeg !== undefined && String(fovDeg).trim() !== "") {
          const parsedFov = Number(fovDeg);
          if (Number.isFinite(parsedFov) && (parsedFov <= 0 || parsedFov > 360)) {
            errors.fovDeg = "FOV must be between 0 (not including 0) and 360.";
          }
        }
      }

      if (isRadarSelected) {
        required("radarIpAddress", radarIpAddress, "IP Address is required.");
        if (radarIpAddress && radarIpAddress.trim()) {
          const ipRegex = /^(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)$|^([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}$|^localhost$/;
          if (!ipRegex.test(radarIpAddress.trim())) {
            errors.radarIpAddress = "Please enter a valid IP address (e.g. 192.168.1.50).";
          }
        }
        required("radarTcpPort", radarTcpPort, "TCP Port is required.");

        if (radarTcpPort !== null && radarTcpPort !== undefined && String(radarTcpPort).trim() !== "") {
          const parsedPort = Number(radarTcpPort);
          if (!Number.isFinite(parsedPort) || parsedPort < 1 || parsedPort > 65535 || !Number.isInteger(parsedPort)) {
            errors.radarTcpPort = "TCP Port must be an integer between 1 and 65535.";
          }
        }
      }

      // ============================================================
      // SANDBOX
      // ============================================================

      if (isSandBoxSelected) {
        required("sandBoxSiteId", sandBoxSiteId, "Site ID is required.");
        required("sandBoxGatewayId", sandBoxGatewayId, "Gateway ID is required.");

        requiredNumber(
          "sandBoxChannelCount",
          sandBoxChannelCount,
          "Channel Count is required."
        );

        if (
          String(sandBoxChannelCount).trim() !== "" &&
          Number.isFinite(Number(sandBoxChannelCount)) &&
          (!Number.isInteger(Number(sandBoxChannelCount)) ||
            Number(sandBoxChannelCount) < 1)
        ) {
          errors.sandBoxChannelCount = "Channel Count must be a positive integer.";
        }
      }

      // ============================================================
      // LIGHT
      // ============================================================

      if (isLightSelected) {
        required("lightId", lightId, "Light ID is required.");
        required("lightSandboxId", lightSandboxId, "Please select a Sandbox.");
      }

      // ============================================================
      // HPM — mounted on an APU; location is copied from that APU
      // ============================================================

      if (isHpmSelected) {
        const hpmErrors: Record<string, string> = {
          ...(errors.name ? { name: errors.name } : {}),
          ...validateHpmForm(hpmForm),
        };
        const apu = apuAssetOptions.find((a) => a.id === hpmForm.apuId);

        if (Object.keys(hpmErrors).length > 0 || !apu) {
          setFieldErrors(hpmErrors);
          setError("Please correct the highlighted fields and try again.");
          return;
        }

        try {
          await createAsset({
            name: name.trim(),
            type: "HPM",
            status: hpmForm.status || "ACTIVE",
            icon: icon || undefined,
            color: color || null,
            // The HPM sits on the APU, so it takes the APU's location.
            latitude: apu.latitude,
            longitude: apu.longitude,
            // signal_source holds the APU asset id; ip_address/port the HPM's Modbus/TCP endpoint.
            signal_source: apu.id,
            ip_address: hpmForm.ip.trim(),
            port: Number(hpmForm.port),
          });

          toast.custom(
            (t) => (
              <GameToast
                t={t}
                type="save"
                title="HPM SAVED"
                message={`HPM added on ${apu.name}`}
              />
            ),
            { duration: 3500 }
          );

          clearCreateForm();
          setFieldErrors({});
          setIsAddModalOpen(false);
          await loadAssets();
          return;
        } catch (error: unknown) {
          const detail = (error as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
          const message = typeof detail === "string" ? detail : "Failed to create HPM.";
          toast.error(message);
          setError(message);
          return;
        }
      }

      // ============================================================
      // APU — CONNECTION DETAILS ARE OPTIONAL
      // ============================================================

      if (isCurrentAssetApu) {
        try {
          const mode = String(apuConnectionMode).trim().toUpperCase();
          const isDualApu = apuConnectionType === "DUAL";

          if (!name.trim()) {
            toast.error("Please enter the APU name.");
            return;
          }

          if (mode !== "SERIAL" && mode !== "TCP") {
            toast.error("Please select a valid APU connection mode (COM Port or IP Address).");
            return;
          }

          if (latitude === "" || longitude === "" || latitude == null || longitude == null) {
            toast.error("Please pick the APU location on the map.");
            return;
          }

          const baud = apuBaudRate !== "" && apuBaudRate != null ? Number(apuBaudRate) : null;
          if (
            baud != null &&
            ![1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200].includes(baud)
          ) {
            toast.error("Please select a valid baud rate.");
            return;
          }

          const isValidPort = (v: string) => {
            const n = Number(v);
            return v !== "" && Number.isInteger(n) && n >= 1 && n <= 65535;
          };

          const ip = apuIpAddress.trim();
          const azCom = apuComPort.trim();
          const elCom = apuElComPort.trim();

          if (mode === "TCP") {
            if (!ip) {
              toast.error("Please enter the IP address.");
              return;
            }
            if (!isValidPort(String(apuPort))) {
              toast.error(`Please enter a valid ${isDualApu ? "azimuth " : ""}port between 1 and 65535.`);
              return;
            }
            if (isDualApu) {
              if (!isValidPort(apuElPort)) {
                setFieldErrors({ apuElPort: "Enter the elevation drive port (1-65535)." });
                return;
              }
              if (Number(apuElPort) === Number(apuPort)) {
                setFieldErrors({ apuElPort: "Azimuth and elevation need different ports." });
                return;
              }
            }
          } else if (isDualApu) {
            if (!azCom || !elCom) {
              setFieldErrors({ apuElComPort: "Select both the azimuth and elevation COM ports." });
              return;
            }
            if (azCom === elCom) {
              setFieldErrors({ apuElComPort: "Azimuth and elevation need different COM ports." });
              return;
            }
          }

          const fovError = validateApuFov(apuFovDeg);
          if (fovError) {
            setFieldErrors({ apuFovDeg: fovError });
            return;
          }
          const factorError = validateApuFactor(apuRangeFactor);
          if (factorError) {
            setFieldErrors({ apuRangeFactor: factorError });
            return;
          }

          const apuRangeKm = Number(rangeM);
          if (String(rangeM).trim() === "" || !Number.isFinite(apuRangeKm) || apuRangeKm <= 0) {
            setFieldErrors({ rangeM: "Circle Range (km) must be greater than 0." });
            return;
          }

          const created = await createAsset({
            name: name.trim(),
            type: "APU",
            status: apuStatus || "ACTIVE",
            icon: icon || undefined,
            color: color || null,
            latitude: Number(latitude),
            longitude: Number(longitude),
            range_m: kmInputToMeters(rangeM),
            // Width of the coverage wedge drawn on the map (360 = full circle)
            fov_deg: Number(apuFovDeg),
            apu_range_factor: Number(apuRangeFactor),
            apu_connection_type: isDualApu ? "DUAL" : "SINGLE",
            ...(mode === "SERIAL"
              ? {
                // device_code is unique per asset, so only serial units store their COM port there
                device_code: azCom || undefined,
                signal_source: baud != null ? String(baud) : undefined,
                operator_id:
                  !isDualApu && apuComAddress !== "" && apuComAddress != null
                    ? Number(apuComAddress)
                    : undefined,
                apu_el_port: isDualApu ? elCom : undefined,
              }
              : {
                ip_address: ip,
                port: Number(apuPort),
                // Baud rate and slave id are optional for network APUs too
                // (used when the IP points at a serial-to-Ethernet converter).
                signal_source: baud != null ? String(baud) : undefined,
                operator_id:
                  !isDualApu && apuComAddress !== "" && apuComAddress != null
                    ? Number(apuComAddress)
                    : undefined,
                apu_el_port: isDualApu ? `${ip}:${Number(apuElPort)}` : undefined,
              }),
          });

          // The backend connects an ACTIVE APU as soon as it is saved; report the outcome.
          if (isDualApu && (apuStatus || "ACTIVE") === "ACTIVE") {
            try {
              const st = await dualApuApi.status();
              if (st.az_available && st.el_available) {
                toast.success(`Dual-axis APU "${created.data.name}" connected (AZ ${st.az_port}, EL ${st.el_port}).`);
              } else {
                toast.error(
                  `Dual-axis APU saved, but drives are not responding (AZ ${st.az_available ? "OK" : "OFFLINE"}, EL ${st.el_available ? "OK" : "OFFLINE"}). You can reconnect from Jammer Control.`
                );
              }
            } catch {
              // Saving succeeded; connection status is shown in Jammer Control.
            }
          }

          toast.custom(
            (t) => (
              <GameToast
                t={t}
                type="save"
                title="APU SAVED"
                message="APU added successfully"
              />
            ),
            { duration: 3500 }
          );

          clearCreateForm();
          setFieldErrors({});
          setIsAddModalOpen(false);
          await loadAssets();

          return; // Prevent fallback to generic /assets API
        } catch (error: unknown) {
          console.error("APU creation failed:", error);
          let message = "Failed to create APU.";

          if (typeof error === "object" && error !== null) {
            const apiError = error as {
              response?: {
                data?: {
                  detail?: string | { msg?: string }[];
                } | string;
              };
              message?: string;
            };

            const detail = apiError.response?.data;
            if (typeof detail === "string") {
              message = detail;
            } else if (detail && typeof detail === "object" && typeof detail.detail === "string") {
              message = detail.detail;
            }
          }

          toast.error(message);
          setError(message);
          return;
        }
      }

      // ============================================================
      // APPLY VALIDATION ERRORS
      // ============================================================

      setFieldErrors(errors);

      if (Object.keys(errors).length > 0) {
        console.warn("Asset validation failed:", errors);
        setError("Please correct the highlighted fields and try again.");
        return;
      }

      // ============================================================
      // PREPARE PAYLOAD
      // ============================================================

      setCreating(true);

      const commonFields = {
        name: name.trim(),
        latitude: latitude.trim(),
        longitude: longitude.trim(),
        rangeM: rangeNotRequired ? "" : rangeM,
      };

      const assetSpecificPayload = {
        dfManufacturer,
        dfNetworkNodeId,
        dfIpv4,
        dfPort,
        dfModelNumber,
        dfSerialNumber,
        dfPlatformClass,
        dfMobilityClass,
        dfMissionDomain,
        dfAntennaArrayType,
        dfRfMinMhz,
        dfRfMaxMhz,
        dfSecurityClassification,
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
        electricFenceIpAddress,
        electricFencePort,
        electricFenceFirmware,
        signalSource,
        frequency,
        ipAddress,
        port,
        signalAnalyzerStatus,
        operatorId,
        pidsIpAddress,
        pidsPort,
        pidsUnitId,
        pidsExcelFile,
        c2Status,
        heightM,
        bearingDeg,
        fovDeg,
        vehicleNumber,
        vehicleSubType,
        vehicleManufacturer,
        vehicleModel,
        vehicleFuelType,
        vehicleCrew,
        vehicleMaxSpeed,
        vehicleImei,
        vehicleSim,
        sandBoxSiteId,
        sandBoxGatewayId,
        sandBoxChannelCount,
        lightId,
        lightSandboxId,
        apuConnectionMode,
        apuBaudRate,
        apuComAddress,
        apuIpAddress,
        apuPort,
        apuStatus,
      };

      await executeCreateAsset(
        assetType,
        commonFields,
        assetSpecificPayload
      );

      if (isVehicleSelected) {
        toast.success("Vehicle added successfully.");
      } else {
        toast.custom(
          (t) => (
            <GameToast
              t={t}
              type="save"
              title="ASSET SAVED"
              message="Asset added successfully"
            />
          ),
          { duration: 3500 }
        );
      }

      clearCreateForm();
      setFieldErrors({});
      setIsAddModalOpen(false);

      await loadAssets();
    } catch (err: any) {
      console.error("Failed to create asset:", err);

      const detail = err?.response?.data?.detail;

      const message =
        typeof detail === "string"
          ? detail
          : Array.isArray(detail)
            ? detail.map((item: any) => item?.msg ?? String(item)).join(", ")
            : err?.response?.data?.message ||
            err?.message ||
            "Failed to add asset. Check the console for details.";

      setError(message);
      toast.error(message);
    } finally {
      setCreating(false);
    }
  };

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [editFieldErrors, setEditFieldErrors] = useState<
    Record<string, string>
  >({});
  const [editError, setEditError] = useState<string | null>(null);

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
    const assetData = asset as AssetRecord & Record<string, any>;

    // Read the APU profile if the API includes it.
    const apuProfile =
      assetData.apu_profile ??
      assetData.apuProfile ??
      assetData.apu ??
      {};

    // Normalize APU Connection Mode.
    const normalizeApuConnectionMode = (
      value: unknown
    ): string => {
      const mode = String(value ?? "")
        .trim()
        .toUpperCase()
        .replace(/[_-]+/g, " ")
        .replace(/\s+/g, " ");

      if (
        ["COM", "COM PORT", "SERIAL", "SERIAL PORT"].includes(mode)
      ) {
        return "SERIAL";
      }

      if (
        [
          "IP",
          "IP ADDRESS",
          "TCP",
          "TCP/IP",
          "TCP IP",
          "NETWORK",
          "ETHERNET",
        ].includes(mode)
      ) {
        return "TCP";
      }

      return "";
    };

    // Read saved APU Connection Mode.
    // Do not use connection_type here because it represents
    // Single / Dual Access, not SERIAL / TCP.
    const rawApuMode =
      assetData.apu_connection_mode ??
      assetData.apuConnectionMode ??
      assetData.connection_mode ??
      assetData.connectionMode ??
      apuProfile.connection_mode ??
      apuProfile.connectionMode ??
      "";

    // Read saved APU connection values.
    const savedApuBaudRate =
      assetData.apu_baud_rate ??
      assetData.apuBaudRate ??
      apuProfile.baud_rate ??
      apuProfile.baudRate ??
      // Saved on the asset row: the baud rate lives in signal_source.
      (/^\d+$/.test(String(assetData.signal_source ?? "").trim())
        ? assetData.signal_source
        : undefined) ??
      "";

    const savedApuComAddress =
      assetData.apu_com_address ??
      assetData.apuComAddress ??
      apuProfile.com_address ??
      apuProfile.comAddress ??
      // Saved on the asset row: the Modbus slave id lives in operator_id.
      assetData.operator_id ??
      "";

    const savedApuComPort =
      assetData.apu_com_port ??
      assetData.apuComPort ??
      assetData.apu_com_address ??
      assetData.apuComAddress ??
      apuProfile.com_port ??
      apuProfile.comPort ??
      // Saved on the asset row; "TCP" is only a placeholder for network APUs.
      (String(assetData.device_code ?? "").trim().toUpperCase() !== "TCP"
        ? assetData.device_code
        : undefined) ??
      "";

    const savedApuIpAddress =
      assetData.apu_ip_address ??
      assetData.apuIpAddress ??
      apuProfile.ip_address ??
      apuProfile.ipAddress ??
      assetData.ip_address ??
      "";

    const savedApuPort =
      assetData.apu_port ??
      assetData.apuPort ??
      apuProfile.port ??
      assetData.port ??
      "";

    const normalizedMode =
      normalizeApuConnectionMode(rawApuMode);

    // Infer mode only when the saved mode is unavailable.
    const resolvedApuMode =
      normalizedMode ||
      (
        String(savedApuIpAddress).trim() ||
          String(savedApuPort).trim()
          ? "TCP"
          : String(savedApuBaudRate).trim() ||
            String(savedApuComAddress).trim() ||
            String(savedApuComPort).trim()
            ? "SERIAL"
            : ""
      );

    // Read Connection Type separately: SINGLE / DUAL.
    const rawApuConnectionType = String(
      assetData.apu_connection_type ??
      assetData.apuConnectionType ??
      apuProfile.connection_type ??
      apuProfile.connectionType ??
      "SINGLE"
    )
      .trim()
      .toUpperCase();

    const resolvedApuConnectionType =
      rawApuConnectionType === "DUAL" ? "DUAL" : "SINGLE";

    // APU status.
    const rawApuStatus = String(
      assetData.apu_status ??
      assetData.apuStatus ??
      apuProfile.status ??
      asset.status ??
      "ACTIVE"
    )
      .trim()
      .toUpperCase();

    const normalizedApuStatus =
      rawApuStatus === "INACTIVE" ? "INACTIVE" : "ACTIVE";

    // ---------------------------------------------
    // APU ADD FORM STATE
    // ---------------------------------------------
    setApuConnectionMode(resolvedApuMode);
    setApuBaudRate(String(savedApuBaudRate ?? ""));
    setApuComAddress(String(savedApuComAddress ?? ""));
    setApuIpAddress(String(savedApuIpAddress ?? ""));
    setApuPort(String(savedApuPort ?? ""));
    setApuStatus(normalizedApuStatus);

    // ---------------------------------------------
    // APU EDIT FORM STATE
    // ---------------------------------------------
    setEditingApuConnectionType(resolvedApuConnectionType);
    setEditingApuConnectionMode(resolvedApuMode);
    setEditingApuComPort(String(savedApuComPort ?? ""));
    setEditingApuBaudRate(String(savedApuBaudRate ?? ""));
    setEditingApuComAddress(String(savedApuComAddress ?? ""));
    setEditingApuIpAddress(String(savedApuIpAddress ?? ""));
    setEditingApuPort(String(savedApuPort ?? ""));
    setEditingApuStatus(normalizedApuStatus);

    // ---------------------------------------------
    // INITIAL VALUES SUPPLIED TO EDIT ASSET
    // ---------------------------------------------
    setApuInitialData({
      apuConnectionMode: resolvedApuMode,
      apuBaudRate: String(savedApuBaudRate ?? ""),
      apuComAddress: String(savedApuComAddress ?? ""),
      apuIpAddress: String(savedApuIpAddress ?? ""),
      apuPort: String(savedApuPort ?? ""),
      apuStatus: normalizedApuStatus,
    });

    // Store selected asset.
    setAssetBeingEdited(asset);

    // Keep the saved marker icon and colour, otherwise saving the edit would clear them.
    setEditingIcon(asset.icon ?? "");
    setEditingColor(asset.color ?? "");

    // APU: the field of view saved with the asset (full circle when none was set).
    if ((asset.type ?? "").toUpperCase() === "APU") {
      setEditingApuFovDeg(
        asset.fov_deg != null && Number(asset.fov_deg) > 0 ? String(asset.fov_deg) : EMPTY_APU_FOV
      );
      setEditingApuRangeFactor(
        asset.apu_range_factor != null && Number(asset.apu_range_factor) > 0
          ? String(asset.apu_range_factor)
          : DEFAULT_APU_FACTOR
      );
    }

    // HPM: signal_source holds the APU it is mounted on; ip_address/port its Modbus/TCP endpoint.
    if ((asset.type ?? "").toUpperCase() === "HPM") {
      setEditingHpmForm({
        apuId: asset.signal_source ?? "",
        ip: asset.ip_address ?? "",
        port: String(asset.port ?? "502"),
        status: (asset.status || "ACTIVE").toUpperCase() === "ACTIVE" ? "ACTIVE" : "INACTIVE",
      });
    }

    // ---------------------------------------------
    // LOAD EXISTING PROFILES
    // ---------------------------------------------
    const directionFinderProfile =
      directionFinderProfileByAssetId[asset.id];

    const jammerProfile = jammerProfileByAssetId[asset.id];
    const vehicleProfile = vehicleProfileByAssetId[asset.id];
    const electricFenceProfile =
      electricFenceProfileByAssetId[asset.id];
    const sandBoxProfile = sandBoxProfileByAssetId[asset.id];
    const lightProfile = lightProfileByAssetId[asset.id];

    // ---------------------------------------------
    // SIGNAL ANALYZER
    // ---------------------------------------------
    if (String(asset.type ?? "").toUpperCase() === "SIGNAL_ANALYZER") {
      setSignalSource(assetData.signal_source ?? "");
      setFrequency(assetData.frequency ?? 0);
      setIpAddress(assetData.ip_address ?? "");
      setPort(
        assetData.port != null
          ? String(assetData.port)
          : ""
      );
      setSignalAnalyzerStatus(asset.status ?? "ACTIVE");
      setOperatorId(
        assetData.operator_id != null
          ? String(assetData.operator_id)
          : ""
      );
    }

    // ---------------------------------------------
    // COMMON ASSET FIELDS
    // ---------------------------------------------
    setEditingAssetId(asset.id);
    setEditingName(asset.name);
    setEditingLatitude(String(asset.latitude ?? ""));
    setEditingLongitude(String(asset.longitude ?? ""));
    setEditingC2Status(asset.status ?? "ACTIVE");
    setEditingHeightM(String(assetData.height_m ?? ""));
    setEditingRangeM(
      asset.circle_range_km !== null && asset.circle_range_km !== undefined
        ? String(asset.circle_range_km)
        : metersToKmInput(assetData.range_m)
    );
    setEditingBearingDeg(String(assetData.bearing_deg ?? ""));
    setEditingFovDeg(String(assetData.fov_deg ?? ""));
    setEditingRadarIpAddress(String((asset as any).ip_address ?? ""));
    setEditingRadarTcpPort(String((asset as any).tcp_port ?? ""));

    // ---------------------------------------------
    // DIRECTION FINDER
    // ---------------------------------------------
    setEditingDfManufacturer(
      directionFinderProfile?.manufacturer ?? ""
    );
    setEditingdfNetworkNodeId(
      directionFinderProfile?.network_node_id ?? ""
    );
    setEditingdfIpv4(
      directionFinderProfile?.primary_ipv4 ?? ""
    );
    setEditingdfPort(
      directionFinderProfile?.port != null
        ? String(directionFinderProfile.port)
        : ""
    );
    setEditingDfModelNumber(
      directionFinderProfile?.model_number ?? ""
    );
    setEditingDfSerialNumber(
      directionFinderProfile?.serial_number ?? ""
    );
    setEditingDfPlatformClass(
      directionFinderProfile?.platform_class ?? ""
    );
    setEditingDfMobilityClass(
      directionFinderProfile?.mobility_class ?? ""
    );
    setEditingDfMissionDomain(
      directionFinderProfile?.mission_domain ?? ""
    );
    setEditingDfAntennaArrayType(
      directionFinderProfile?.antenna_array_type ?? ""
    );

    setEditingDfRfMinMhz(
      directionFinderProfile?.rf_min_mhz != null
        ? String(directionFinderProfile.rf_min_mhz)
        : ""
    );
    setEditingDfRfMaxMhz(
      directionFinderProfile?.rf_max_mhz != null
        ? String(directionFinderProfile.rf_max_mhz)
        : ""
    );
    setEditingDfSecurityClassification(
      directionFinderProfile?.security_classification ?? ""
    );

    // ---------------------------------------------
    // JAMMER
    // ---------------------------------------------
    setEditingJammerManufacturer(
      jammerProfile?.manufacturer ?? ""
    );
    setEditingJammerModelNumber(
      jammerProfile?.model_number ?? ""
    );
    setEditingJammerSerialNumber(
      jammerProfile?.serial_number ?? ""
    );
    setEditingJammerSubtype(
      jammerProfile?.jammer_subtype ?? ""
    );
    setEditingJammerMissionDomain(
      jammerProfile?.mission_domain ?? ""
    );
    setEditingJammerPlatformType(
      jammerProfile?.platform_type ?? ""
    );
    setEditingJammerIpAddress(
      jammerProfile?.ip_address ?? ""
    );
    setEditingJammerPort(
      jammerProfile?.port != null
        ? String(jammerProfile.port)
        : ""
    );
    setEditingJammerRfMinMhz(
      jammerProfile?.rf_coverage_min_mhz != null
        ? String(jammerProfile.rf_coverage_min_mhz)
        : ""
    );
    setEditingJammerRfMaxMhz(
      jammerProfile?.rf_coverage_max_mhz != null
        ? String(jammerProfile.rf_coverage_max_mhz)
        : ""
    );
    setEditingJammerSecurityClassification(
      jammerProfile?.security_classification ?? ""
    );

    // ---------------------------------------------
    // ELECTRIC FENCE
    // ---------------------------------------------
    setEditingElectricFenceIpAddress(
      electricFenceProfile?.ip_address ?? ""
    );
    setEditingElectricFencePort(
      electricFenceProfile?.port != null
        ? String(electricFenceProfile.port)
        : ""
    );
    setEditingElectricFenceFirmware(
      electricFenceProfile?.firmware_version ?? ""
    );

    // ---------------------------------------------
    // VEHICLE
    // ---------------------------------------------
    setEditVehicleNumber(
      vehicleProfile?.vehicle_number ?? ""
    );
    setEditVehicleSubType(
      vehicleProfile?.vehicle_sub_type ??
      asset.type ??
      "VEHICLE_PATROL"
    );
    setEditVehicleManufacturer(
      vehicleProfile?.manufacturer ?? ""
    );
    setEditVehicleModel(vehicleProfile?.model ?? "");
    setEditVehicleFuelType(vehicleProfile?.fuel_type ?? "");
    setEditVehicleCrew(
      vehicleProfile?.crew_capacity != null
        ? String(vehicleProfile.crew_capacity)
        : ""
    );
    setEditVehicleMaxSpeed(
      vehicleProfile?.max_speed != null
        ? String(vehicleProfile.max_speed)
        : ""
    );
    setEditVehicleImei(
      vehicleProfile?.imei_number ?? ""
    );
    setEditVehicleSim(
      vehicleProfile?.sim_number ?? ""
    );

    // ---------------------------------------------
    // SAND BOX
    // ---------------------------------------------
    setEditingSandBoxSiteId(
      sandBoxProfile?.site_id ?? ""
    );
    setEditingSandBoxGatewayId(
      sandBoxProfile?.gateway_id ?? ""
    );
    setEditingSandBoxChannelCount(
      sandBoxProfile?.channel_count != null
        ? String(sandBoxProfile.channel_count)
        : ""
    );

    // ---------------------------------------------
    // LIGHT
    // ---------------------------------------------
    setEditingLightId(lightProfile?.light_id ?? "");
    setEditingLightSandboxId(
      lightProfile?.sandbox_asset_id ?? ""
    );
    setEditingLightSandboxName(
      lightProfile?.sandbox_name ?? ""
    );

    // ---------------------------------------------
    // PIDS NODE
    // ---------------------------------------------
    if (String(asset.type ?? "").toUpperCase() === "PIDS_NODE") {
      setEditingPidsIpAddress(
        assetData.ip_address ?? ""
      );
      setEditingPidsPort(
        assetData.port != null
          ? String(assetData.port)
          : ""
      );
      setEditingPidsUnitId(
        assetData.port != null
          ? String(assetData.port - 849)
          : ""
      );
      setEditingPidsExcelFile(null);
    }

    // ---------------------------------------------
    // RESET ERRORS AND MESSAGES
    // ---------------------------------------------
    setError(null);
    setSuccess(null);
    setEditError(null);
    setEditFieldErrors({});
  };





  const cancelEdit = () => {
    setEditingAssetId(null);
    setEditingName("");
    setEditingIcon("");
    setEditingColor("");
    setEditingLatitude("");
    setEditingLongitude("");
    setEditingC2Status("ACTIVE");
    setEditingHeightM("");
    setEditingRangeM("");
    setEditingBearingDeg("");
    setEditingFovDeg("");
    setEditingRadarIpAddress("");
    setEditingRadarTcpPort("");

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

    // setEditingSandBoxIpAddress("");
    setEditingSandBoxSiteId("");
    // setEditingSandBoxPort("");
    setEditingSandBoxGatewayId("");
    setEditingSandBoxChannelCount("");
    // setEditingLightSandboxId("");
    setEditingLightId("");
    setEditingLightSandboxId("");
    setEditingLightSandboxName("");

    setError(null);
    setEditError(null);
    setEditFieldErrors({});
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
      setEditError(null);
      return false;
    }

    setEditError(null);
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
    setEditError(null);

    // HPM: no coordinates of its own; it stays on the APU selected in the form.
    if (isHpmSelected) {
      const hpmErrors: Record<string, string> = { ...validateHpmForm(editingHpmForm) };
      if (!editingName.trim()) hpmErrors.name = "Name is required.";
      const apu = apuAssetOptions.find((a) => a.id === editingHpmForm.apuId);

      if (Object.keys(hpmErrors).length > 0 || !apu) {
        setEditFieldErrors(hpmErrors);
        setEditError("Please correct the highlighted fields and try again.");
        return;
      }

      try {
        setSavingAssetId(assetId);
        await updateAsset(assetId, {
          name: editingName.trim(),
          type: "HPM",
          status: editingHpmForm.status || "ACTIVE",
          icon: editingIcon || undefined,
          color: editingColor || null,
          latitude: apu.latitude,
          longitude: apu.longitude,
          signal_source: apu.id,
          ip_address: editingHpmForm.ip.trim(),
          port: Number(editingHpmForm.port),
        });

        toast.custom(
          (t) => (
            <GameToast
              t={t}
              type="edit"
              title="HPM UPDATED"
              message={`HPM updated on ${apu.name}`}
            />
          ),
          { duration: 3500 },
        );

        setEditFieldErrors({});
        cancelEdit();
        await loadAssets();
      } catch (err: any) {
        const detail = err?.response?.data?.detail;
        setEditError(typeof detail === "string" ? detail : err?.message || "Failed to update HPM.");
      } finally {
        setSavingAssetId(null);
      }
      return;
    }

    if (isApuAssetType) {
      const fovError = validateApuFov(editingApuFovDeg);
      if (fovError) {
        setEditFieldErrors({ apuFovDeg: fovError });
        setEditError("Please correct the highlighted fields and try again.");
        return;
      }
      const factorError = validateApuFactor(editingApuRangeFactor);
      if (factorError) {
        setEditFieldErrors({ apuRangeFactor: factorError });
        setEditError("Please correct the highlighted fields and try again.");
        return;
      }
    }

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

      required("pidsPort", editingPidsPort, "Port is required.");

      if (editingPidsPort !== null && editingPidsPort !== undefined && String(editingPidsPort).trim() !== "") {
        const parsedPort = Number(editingPidsPort);
        if (!Number.isFinite(parsedPort) || parsedPort < 850 || parsedPort > 859 || !Number.isInteger(parsedPort)) {
          validationErrors.pidsPort = "Port must be a valid integer between 850 and 859.";
        }
      }

      required("pidsUnitId", editingPidsUnitId, "Unit ID is required.");
    }

    required("latitude", editingLatitude, "Latitude is required.");

    required("longitude", editingLongitude, "Longitude is required.");

    if (editingLatitude !== null && editingLatitude !== undefined && String(editingLatitude).trim() !== "") {
      const parsedLat = Number(editingLatitude);
      if (Number.isFinite(parsedLat) && (parsedLat < -90 || parsedLat > 90)) {
        validationErrors.latitude = "Latitude must be between -90 and 90.";
      }
    }

    if (editingLongitude !== null && editingLongitude !== undefined && String(editingLongitude).trim() !== "") {
      const parsedLng = Number(editingLongitude);
      if (Number.isFinite(parsedLng) && (parsedLng < -180 || parsedLng > 180)) {
        validationErrors.longitude = "Longitude must be between -180 and 180.";
      }
    }

    /*
     * ============================================================
     * CIRCLE RANGE
     * ============================================================
     *
     * Same rule as create:
     * - PIDS -> not required
     * - Signal Analyzer -> not required
     * - Electric Fence -> not required
     * - Everything else -> required
     */
    if (!isPidsSelected && !isSignalAnalyzerSelected && !isElectricFenceSelected && !isVehicleSelected && !isSandBoxSelected && !isLightSelected) {
      required("rangeM", editingRangeM, "Circle Range (km) is required.");

      if (editingRangeM !== null && editingRangeM !== undefined && String(editingRangeM).trim() !== "") {
        const parsedRange = Number(editingRangeM);
        if (Number.isFinite(parsedRange) && parsedRange <= 0) {
          validationErrors.rangeM = "Circle Range must be greater than 0.";
        }
      }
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

      if (editdfPort !== null && editdfPort !== undefined && String(editdfPort).trim() !== "") {
        const parsedPort = Number(editdfPort);
        if (!Number.isFinite(parsedPort) || parsedPort < 1 || parsedPort > 65535 || !Number.isInteger(parsedPort)) {
          validationErrors.dfPort = "Port must be a valid integer between 1 and 65535.";
        }
      }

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

      if (editingJammerPort !== null && editingJammerPort !== undefined && String(editingJammerPort).trim() !== "") {
        const parsedPort = Number(editingJammerPort);
        if (!Number.isFinite(parsedPort) || parsedPort < 1 || parsedPort > 65535 || !Number.isInteger(parsedPort)) {
          validationErrors.jammerPort = "Port must be a valid integer between 1 and 65535.";
        }
      }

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

      required(
        "electricFenceFirmware",
        editingElectricFenceFirmware,
        "Please select a Firmware version.",
      );

      if (editingElectricFencePort !== null && editingElectricFencePort !== undefined && String(editingElectricFencePort).trim() !== "") {
        const parsedPort = Number(editingElectricFencePort);

        if (!Number.isFinite(parsedPort) || parsedPort < 1 || parsedPort > 65535 || !Number.isInteger(parsedPort)) {
          validationErrors.electricFencePort = "Port must be a valid integer between 1 and 65535.";
        }
      }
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

      if (editingHeightM !== null && editingHeightM !== undefined && String(editingHeightM).trim() !== "") {
        const parsedHeight = Number(editingHeightM);
        if (Number.isFinite(parsedHeight) && parsedHeight < 0) {
          validationErrors.heightM = "Height must be greater than or equal to 0.";
        }
      }

      if (editingBearingDeg !== null && editingBearingDeg !== undefined && String(editingBearingDeg).trim() !== "") {
        const parsedBearing = Number(editingBearingDeg);
        if (Number.isFinite(parsedBearing) && (parsedBearing < 0 || parsedBearing >= 360)) {
          validationErrors.bearingDeg = "Bearing must be between 0 and 360 (not including 360).";
        }
      }

      if (editingFovDeg !== null && editingFovDeg !== undefined && String(editingFovDeg).trim() !== "") {
        const parsedFov = Number(editingFovDeg);
        if (Number.isFinite(parsedFov) && (parsedFov <= 0 || parsedFov > 360)) {
          validationErrors.fovDeg = "FOV must be between 0 (not including 0) and 360.";
        }
      }
    }

    if (isRadarSelected) {
      required("radarIpAddress", editingRadarIpAddress, "IP Address is required.");
      if (editingRadarIpAddress && editingRadarIpAddress.trim()) {
        const ipRegex = /^(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)$|^([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}$|^localhost$/;
        if (!ipRegex.test(editingRadarIpAddress.trim())) {
          validationErrors.radarIpAddress = "Please enter a valid IP address (e.g. 192.168.1.50).";
        }
      }
      required("radarTcpPort", editingRadarTcpPort, "TCP Port is required.");

      if (editingRadarTcpPort !== null && editingRadarTcpPort !== undefined && String(editingRadarTcpPort).trim() !== "") {
        const parsedPort = Number(editingRadarTcpPort);
        if (!Number.isFinite(parsedPort) || parsedPort < 1 || parsedPort > 65535 || !Number.isInteger(parsedPort)) {
          validationErrors.radarTcpPort = "TCP Port must be an integer between 1 and 65535.";
        }
      }
    }

    /*
     * ============================================================
     * SIGNAL ANALYZER — Edit Asset Configuration
     * ============================================================
     */
    if (isSignalAnalyzerSelected) {
      required("ipAddress", ipAddress, "IP Address is required.");

      required("port", port, "Port is required.");

      if (port !== null && port !== undefined && String(port).trim() !== "") {
        const parsedPort = Number(port);

        if (!Number.isFinite(parsedPort) || parsedPort < 1 || parsedPort > 65535 || !Number.isInteger(parsedPort)) {
          validationErrors.port = "Port must be a valid integer between 1 and 65535.";
        }
      }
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
      setEditError(null);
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
      setEditError(null);
      setSuccess(null);

      const commonFields = {
        editingName,
        editingLatitude,
        editingLongitude,
        editingRangeM,
      };


      const assetSpecificPayload = {
        editingIcon,
        editingColor,
        // C2/Radar fields
        editingC2Status,
        editingHeightM,
        editingBearingDeg,
        editingFovDeg,
        editingRadarIpAddress,
        editingRadarTcpPort,
        // Direction Finder fields
        editingDfManufacturer,
        editingdfNetworkNodeId,
        editingdfIpv4,
        editdfPort,
        editingDfModelNumber,
        editingDfSerialNumber,
        editingDfPlatformClass,
        editingDfMobilityClass,
        editingDfMissionDomain,
        editingDfAntennaArrayType,
        editingDfRfMinMhz,
        editingDfRfMaxMhz,
        editingDfSecurityClassification,
        // Jammer fields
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
        // Electric Fence fields
        editingElectricFenceIpAddress,
        editingElectricFencePort,
        editingElectricFenceFirmware,
        // Signal Analyzer fields
        signalSource,
        frequency,
        ipAddress,
        port,
        signalAnalyzerStatus,
        operatorId,
        // PIDS fields
        editingPidsIpAddress,
        editingPidsPort,
        editingPidsUnitId,
        editingPidsExcelFile,
        // Vehicle fields
        editVehicleNumber,
        editVehicleSubType,
        editVehicleManufacturer,
        editVehicleModel,
        editVehicleFuelType,
        editVehicleCrew,
        editVehicleMaxSpeed,
        editVehicleImei,
        editVehicleSim,
        // Sand Box fields
        // editingSandBoxIpAddress,
        // editingSandBoxPort,
        // editingSandBoxChannelCount,
        // // Light fields
        // editingLightSandboxId,
        editingSandBoxSiteId,
        editingSandBoxGatewayId,
        editingSandBoxChannelCount,
        // Light fields
        editingLightId,
        editingLightSandboxId,
        // APU field of view
        apuFovDeg: editingApuFovDeg,
        apuRangeFactor: editingApuRangeFactor,
        // APU connection (edit form)
        apuConnectionMode: editingApuConnectionMode,
        apuComPort: editingApuComPort,
        apuBaudRate: editingApuBaudRate,
        apuComAddress: editingApuComAddress,
        apuIpAddress: editingApuIpAddress,
        apuPort: editingApuPort,
        apuStatus: editingApuStatus,
      };

      await executeUpdateAsset(assetId, assetType, commonFields, assetSpecificPayload);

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

      setEditError(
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
      await executeDeleteAsset(assetId);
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

    requiredNumber("latitude", latitude, "Latitude is required.");

    requiredNumber("longitude", longitude, "Longitude is required.");

    if (latitude !== null && latitude !== undefined && String(latitude).trim() !== "") {
      const parsedLat = Number(latitude);
      if (Number.isFinite(parsedLat) && (parsedLat < -90 || parsedLat > 90)) {
        errors.latitude = "Latitude must be between -90 and 90.";
      }
    }

    if (longitude !== null && longitude !== undefined && String(longitude).trim() !== "") {
      const parsedLng = Number(longitude);
      if (Number.isFinite(parsedLng) && (parsedLng < -180 || parsedLng > 180)) {
        errors.longitude = "Longitude must be between -180 and 180.";
      }
    }

    /*
     * Circle Range is NOT required for:
     * - PIDS
     * - Signal Analyzer
     * - Electric Fence
     */
    if (
      !isPidsSelected &&
      !isSignalAnalyzerSelected &&
      !isElectricFenceSelected &&
      !isVehicleSelected &&
      !isSandBoxSelected &&
      !isLightSelected
    ) {
      if (!validateRequired([rangeM])) {
        errors.rangeM = "Circle Range is required.";
      } else {
        const parsedRange = Number(rangeM);
        if (Number.isFinite(parsedRange) && parsedRange <= 0) {
          errors.rangeM = "Circle Range must be greater than 0.";
        }
      }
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

      if (dfPort !== null && dfPort !== undefined && String(dfPort).trim() !== "") {
        const parsedPort = Number(dfPort);
        if (!Number.isFinite(parsedPort) || parsedPort < 1 || parsedPort > 65535 || !Number.isInteger(parsedPort)) {
          errors.dfPort = "Port must be a valid integer between 1 and 65535.";
        }
      }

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

      if (jammerPort !== null && jammerPort !== undefined && String(jammerPort).trim() !== "") {
        const parsedPort = Number(jammerPort);
        if (!Number.isFinite(parsedPort) || parsedPort < 1 || parsedPort > 65535 || !Number.isInteger(parsedPort)) {
          errors.jammerPort = "Port must be a valid integer between 1 and 65535.";
        }
      }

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

      required(
        "electricFencePort",
        electricFencePort,
        "Port is required."
      );

      required(
        "electricFenceFirmware",
        electricFenceFirmware,
        "Please select a Firmware version."
      );

      if (electricFencePort !== null && electricFencePort !== undefined && String(electricFencePort).trim() !== "") {
        const parsedPort = Number(electricFencePort);

        if (!Number.isFinite(parsedPort) || parsedPort < 1 || parsedPort > 65535 || !Number.isInteger(parsedPort)) {
          errors.electricFencePort = "Port must be a valid integer between 1 and 65535.";
        }
      }
    }

    /* =========================================================
     RADAR / C2
     ========================================================= */

    if (isC2Selected || isRadarSelected) {
      requiredNumber("heightM", heightM, "Height is required.");

      requiredNumber("bearingDeg", bearingDeg, "Bearing is required.");

      requiredNumber("fovDeg", fovDeg, "FOV is required.");

      if (heightM !== null && heightM !== undefined && String(heightM).trim() !== "") {
        const parsedHeight = Number(heightM);
        if (Number.isFinite(parsedHeight) && parsedHeight < 0) {
          errors.heightM = "Height must be greater than or equal to 0.";
        }
      }

      if (bearingDeg !== null && bearingDeg !== undefined && String(bearingDeg).trim() !== "") {
        const parsedBearing = Number(bearingDeg);
        if (Number.isFinite(parsedBearing) && (parsedBearing < 0 || parsedBearing >= 360)) {
          errors.bearingDeg = "Bearing must be between 0 and 360 (not including 360).";
        }
      }

      if (fovDeg !== null && fovDeg !== undefined && String(fovDeg).trim() !== "") {
        const parsedFov = Number(fovDeg);
        if (Number.isFinite(parsedFov) && (parsedFov <= 0 || parsedFov > 360)) {
          errors.fovDeg = "FOV must be between 0 (not including 0) and 360.";
        }
      }
    }

    /* =========================================================
     SIGNAL ANALYZER
     ========================================================= */

    if (isSignalAnalyzerSelected) {
      required("ipAddress", ipAddress, "IP Address is required.");

      required("port", port, "Port is required.");

      if (port !== null && port !== undefined && String(port).trim() !== "") {
        const parsedPort = Number(port);

        if (!Number.isFinite(parsedPort) || parsedPort < 1 || parsedPort > 65535 || !Number.isInteger(parsedPort)) {
          errors.port = "Port must be a valid integer between 1 and 65535.";
        }
      }
    }

    /* =========================================================
     PIDS
     ========================================================= */

    if (isPidsSelected) {
      required("pidsIpAddress", pidsIpAddress, "IP Address is required.");

      required("pidsPort", pidsPort, "Port is required.");

      if (pidsPort !== null && pidsPort !== undefined && String(pidsPort).trim() !== "") {
        const parsedPort = Number(pidsPort);
        if (!Number.isFinite(parsedPort) || parsedPort < 850 || parsedPort > 859 || !Number.isInteger(parsedPort)) {
          errors.pidsPort = "Port must be a valid integer between 850 and 859.";
        }
      }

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

      // if (!pidsExcelFile) {
      //   errors.pidsExcelFile = "Map Configuration Excel file is required.";
      // }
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

  useEffect(() => {
    cancelEdit();
  }, [assetType]);

  if (!assetType) {
    return <AppLayout><div role="status" style={{ padding: 24 }}>No asset categories are included in your installation license.</div></AppLayout>;
  }

  return (
    <>
      <style>{`
        @media (max-width: 1100px) {
          .asset-management-layout {
            grid-template-columns: minmax(0, 1fr) !important;
          }
          .asset-management-side-panel {
            position: static !important;
          }
        }
        .asset-management-main-column {
          width: 100%;
          min-width: 0;
          min-height: calc(100vh - 190px);
        }
        .asset-management-main-column > .asset-management-table-card {
          flex: 1 1 auto;
          min-height: 0;
        }
        .asset-management-modal-form > div {
          min-width: 0;
        }
        .asset-management-modal-form > div[style*="border"] {
          box-shadow: none !important;
        }
        .asset-management-modal-form > div:first-child {
          border-radius: 12px !important;
        }
        .asset-management-side-panel {
          width: 100%;
          max-width: 100%;
          align-self: stretch;
        }
        .asset-management-side-panel > div:first-child {
          width: 100%;
        }
        .asset-management-toolbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 14px;
          flex-wrap: wrap;
          padding: 12px 14px;
          border: 1px solid rgba(0, 214, 255, 0.16);
          border-radius: 12px;
          background: ${theme.colors.surface};
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
        }
        .asset-management-toolbar-title {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
        }
        .asset-management-add-button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          min-height: 38px;
          padding: 8px 15px;
          border: 1px solid rgba(0, 214, 255, 0.45);
          border-radius: 9px;
          background: ${theme.colors.primary};
          color: ${theme.colors.textPrimary};
          font-weight: 800;
          font-size: 13px;
          cursor: pointer;
          box-shadow: 0 6px 18px rgba(0, 190, 255, 0.2);
          transition: transform 0.15s ease, box-shadow 0.15s ease;
        }
        .asset-management-add-button:hover {
          transform: translateY(-1px);
          box-shadow: 0 9px 22px rgba(0, 190, 255, 0.28);
        }
        .asset-management-table-card {
          min-width: 0;
          width: 100%;
          min-height: 280px;
          overflow: hidden;
          border: 1px solid rgba(0, 214, 255, 0.13);
          border-radius: 12px;
          background: ${theme.colors.surface};
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14);
        }
        .asset-management-modal-overlay {
          position: fixed;
          inset: 0;
          z-index: 5000;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 24px;
          box-sizing: border-box;
          background: rgba(0, 0, 0, 0.42);
          backdrop-filter: blur(7px);
          -webkit-backdrop-filter: blur(7px);
          overflow: auto;
          animation: assetModalFadeIn 0.16s ease-out;
        }
        .asset-management-add-modal {
          width: min(1180px, calc(100vw - 48px));
          max-width: 100%;
          max-height: calc(100vh - 48px);
          min-width: 0;
          min-height: 0;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          border: 1px solid rgba(0, 214, 255, 0.28);
          border-radius: 16px;
          background: ${theme.colors.surface};
          box-shadow: 0 24px 70px rgba(0, 0, 0, 0.45), 0 0 35px rgba(0, 210, 255, 0.08);
          animation: assetModalSlideIn 0.18s ease-out;
        }
        .asset-management-modal-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 14px 18px;
          border-bottom: 1px solid ${theme.colors.border};
          background: ${theme.colors.surfaceAlt};
          flex: 0 0 auto;
        }
        .asset-management-modal-body {
          min-width: 0;
          min-height: 0;
          overflow-y: auto;
          overflow-x: hidden;
          padding: 16px;
        }
        .asset-management-modal-content-grid {
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(300px, 360px);
          gap: 16px;
          align-items: start;
          min-width: 0;
        }
        .asset-management-modal-form {
          min-width: 0;
        }
        .asset-management-modal-location {
          position: sticky;
          top: 0;
          min-width: 0;
          width: 100%;
          padding: 10px;
          box-sizing: border-box;
          border: 1px solid rgba(0, 214, 255, 0.18);
          border-radius: 12px;
          background: ${theme.colors.surfaceAlt};
          box-shadow: 0 10px 28px rgba(0, 0, 0, 0.20);
        }
        .asset-management-modal-location .leaflet-container {
          width: 100% !important;
          min-height: 360px;
        }
        .asset-management-modal-location-title {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          margin-bottom: 8px;
          color: ${theme.colors.textPrimary};
          font-size: 12px;
          font-weight: 800;
        }
        .asset-management-modal-coordinates {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
          margin-top: 8px;
        }
        .asset-management-modal-coordinate {
          min-width: 0;
          padding: 8px 9px;
          border: 1px solid ${theme.colors.border};
          border-radius: 8px;
          background: ${theme.colors.surface};
        }
        .asset-management-modal-coordinate-label {
          display: block;
          margin-bottom: 3px;
          font-size: 9px;
          color: ${theme.colors.textSecondary};
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }
        .asset-management-modal-coordinate-value {
          display: block;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font-size: 11px;
          color: ${theme.colors.textPrimary};
          font-weight: 700;
        }
        .asset-management-modal-close {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 32px;
          height: 32px;
          border: 1px solid ${theme.colors.border};
          border-radius: 8px;
          background: ${theme.colors.surface};
          color: ${theme.colors.textSecondary};
          cursor: pointer;
          flex: 0 0 auto;
        }
        .asset-management-modal-close:hover {
          color: ${theme.colors.textPrimary};
          background: ${theme.colors.surfaceAlt};
        }
        .asset-management-table-card table thead,
        .asset-management-table-card table thead tr,
        .asset-management-table-card table thead th {
          background: ${theme.colors.surfaceAlt} !important;
          color: ${theme.colors.textPrimary} !important;
          border-color: ${theme.colors.border} !important;
        }
        .asset-management-table-card table tbody tr {
          background: ${theme.colors.surface} !important;
          color: ${theme.colors.textPrimary} !important;
        }
        .asset-management-table-card table tbody tr:hover {
          background: ${theme.colors.surfaceAlt} !important;
        }
        .asset-management-add-button {
          background: ${theme.colors.primary} !important;
          color: ${theme.colors.textPrimary} !important;
          border-color: ${theme.colors.border} !important;
        }
        .asset-management-config-actions {
          margin-top: 14px;
          padding: 12px;
          border: 1px solid ${theme.colors.border};
          border-radius: 12px;
          background: ${theme.colors.surfaceAlt};
          display: grid;
          gap: 9px;
        }
        .asset-management-config-actions-title {
          font-size: 12px;
          font-weight: 800;
          color: ${theme.colors.textPrimary};
        }
        .asset-management-config-actions-subtitle {
          margin-top: 2px;
          font-size: 10px;
          color: ${theme.colors.textSecondary};
        }
        .asset-management-config-actions-row {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }
        .asset-management-config-action-button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          min-height: 36px;
          padding: 8px 12px;
          border: 1px solid ${theme.colors.border};
          border-radius: 8px;
          background: ${theme.colors.surface};
          color: ${theme.colors.textPrimary};
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          transition: transform 0.15s ease, background 0.15s ease, opacity 0.15s ease;
        }
        .asset-management-config-action-button:hover:not(:disabled) {
          transform: translateY(-1px);
          background: ${theme.colors.surfaceAlt};
        }
        .asset-management-config-action-button.primary {
          background: ${theme.colors.primary};
          color: ${theme.colors.textPrimary};
        }
        .asset-management-config-action-button:disabled {
          cursor: not-allowed;
          opacity: 0.45;
        }

        @keyframes assetModalFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes assetModalSlideIn {
          from { opacity: 0; transform: translateY(10px) scale(0.99); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @media (max-width: 1100px) {
          .asset-management-layout {
            grid-template-columns: minmax(0, 1fr) !important;
          }
          .asset-management-side-panel {
            position: static !important;
          }
        }
        @media (max-width: 640px) {
          .asset-management-layout {
            gap: 14px !important;
          }
          .asset-management-two-col {
            grid-template-columns: minmax(0, 1fr) !important;
          }
          .asset-management-toolbar {
            padding: 10px;
          }
          .asset-management-add-button {
            width: 100%;
          }
          .asset-management-modal-overlay {
            padding: 10px;
          }
          .asset-management-add-modal {
            width: 100%;
            max-height: calc(100vh - 20px);
            border-radius: 12px;
          }
          .asset-management-modal-body {
            padding: 12px;
          }
          .asset-management-modal-content-grid {
            grid-template-columns: minmax(0, 1fr);
          }
          .asset-management-modal-location {
            position: static;
          }
          .asset-management-modal-coordinates {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
      `}</style>
      <AppLayout>
        <PageContainer title="Asset Management">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr)",
              gap: 14,
              width: "100%",
              maxWidth: "100%",
              minWidth: 0,
              alignItems: "start",
              boxSizing: "border-box",
            }}
            className="asset-management-layout"
          >
            <div
              className="asset-management-main-column"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 14,
                minWidth: 0,
                width: "100%",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  minWidth: 0,
                }}
              >
                <select
                  aria-label="Asset category"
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
                    minWidth: 220,
                    maxWidth: "100%",
                    boxSizing: "border-box",
                  }}
                >
                  {allowedAssetTypes.map((typeOption) => (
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

              {['VMS', 'CAMERA', 'ACCESS_CONTROL'].includes(assetType) && (
                <div className="admin-panel admin-table-scroll">
                  <h2 className="admin-panel-heading">Registered {ASSET_TYPE_OPTIONS.find(option => option.value === assetType)?.label} assets</h2>
                  <table><thead><tr><th>Name</th><th>Icon</th><th>Color</th></tr></thead>
                    {/* <tbody>{filteredAssets.map(asset=><tr key={asset.id}><td>{asset.name}</td><AssetAppearanceCells asset={asset}/></tr>)} */}
                    {/* {!filteredAssets.length && <tr><td colSpan={3}>No registered assets of this type.</td></tr>}</tbody> */}
                  </table>
                </div>
              )}
              {assetType === "VMS" ? (
                <VMSConfigurationsSection />
              ) : assetType === "CAMERA" ? (
                <CamerasManagementPage />
              ) : assetType === "ACCESS_CONTROL" ? (
                <AccessControlManagementPage />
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
                      {/* ================= ADD ASSET TOOLBAR ================= */}
                      <div className="asset-management-toolbar">
                        <div className="asset-management-toolbar-title">
                          <div
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: "50%",
                              background: theme.colors.primary,
                              boxShadow: `0 0 12px ${theme.colors.primary}`,
                              flex: "0 0 auto",
                            }}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                fontSize: 15,
                                fontWeight: 800,
                                color: theme.colors.textPrimary,
                              }}
                            >
                              {ASSET_TYPE_OPTIONS.find((item) => item.value === assetType)?.label ?? assetType}
                            </div>
                            <div
                              style={{
                                marginTop: 2,
                                fontSize: 11,
                                color: theme.colors.textSecondary,
                              }}
                            >
                              Manage existing assets or add a new {assetType.toLowerCase().replace(/_/g, " ")}.
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          className="asset-management-add-button"
                          onClick={openAddModal}
                          disabled={creating}
                          title="Add a new asset"
                        >
                          <Plus size={16} strokeWidth={2.5} />
                          Add New Asset
                        </button>
                      </div>

                      {/* ================= ADD ASSET MODAL ================= */}
                      {isAddModalOpen && (
                        <div
                          className="asset-management-modal-overlay"
                          onMouseDown={(e) => {
                            if (e.target === e.currentTarget) closeAddModal();
                          }}
                        >
                          <div
                            className="asset-management-add-modal"
                            role="dialog"
                            aria-modal="true"
                            aria-label="Add New Asset"
                            onMouseDown={(e) => e.stopPropagation()}
                          >
                            <div className="asset-management-modal-header">
                              <div style={{ minWidth: 0 }}>
                                <div
                                  style={{
                                    fontSize: 16,
                                    fontWeight: 800,
                                    color: theme.colors.textPrimary,
                                  }}
                                >
                                  Add New Asset
                                </div>
                                <div
                                  style={{
                                    marginTop: 3,
                                    fontSize: 11,
                                    color: theme.colors.textSecondary,
                                  }}
                                >
                                  {ASSET_TYPE_OPTIONS.find((item) => item.value === assetType)?.label ?? assetType} configuration
                                </div>
                              </div>

                              <button
                                type="button"
                                className="asset-management-modal-close"
                                onClick={closeAddModal}
                                disabled={creating}
                                aria-label="Close add asset form"
                                title={creating ? "Saving asset..." : "Close"}
                              >
                                <X size={18} />
                              </button>
                            </div>

                            <div className="asset-management-modal-body">
                              <div className="asset-management-modal-content-grid">
                                <div className="asset-management-modal-form">
                                  <AddAsset
                                    assetType={assetType}
                                    creating={creating}
                                    fieldErrors={fieldErrors}
                                    clearFieldError={clearFieldError}
                                    name={name}
                                    setName={setName}
                                    icon={icon}
                                    setIcon={setIcon}
                                    color={color}
                                    setColor={setColor}
                                    latitude={latitude}
                                    setLatitude={setLatitude}
                                    longitude={longitude}
                                    setLongitude={setLongitude}
                                    rangeM={rangeM}
                                    setRangeM={setRangeM}
                                    dfManufacturer={dfManufacturer}
                                    setDfManufacturer={setDfManufacturer}
                                    dfNetworkNodeId={dfNetworkNodeId}
                                    setdfNetworkNodeId={setdfNetworkNodeId}
                                    dfIpv4={dfIpv4}
                                    setIpv4={setIpv4}
                                    dfPort={dfPort}
                                    setdfPort={setdfPort}
                                    dfModelNumber={dfModelNumber}
                                    setDfModelNumber={setDfModelNumber}
                                    dfSerialNumber={dfSerialNumber}
                                    setDfSerialNumber={setDfSerialNumber}
                                    dfPlatformClass={dfPlatformClass}
                                    setDfPlatformClass={setDfPlatformClass}
                                    dfMobilityClass={dfMobilityClass}
                                    setDfMobilityClass={setDfMobilityClass}
                                    dfMissionDomain={dfMissionDomain}
                                    setDfMissionDomain={setDfMissionDomain}
                                    dfAntennaArrayType={dfAntennaArrayType}
                                    setDfAntennaArrayType={setDfAntennaArrayType}
                                    dfRfMinMhz={dfRfMinMhz}
                                    setDfRfMinMhz={setDfRfMinMhz}
                                    dfRfMaxMhz={dfRfMaxMhz}
                                    setDfRfMaxMhz={setDfRfMaxMhz}
                                    dfSecurityClassification={dfSecurityClassification}
                                    setDfSecurityClassification={setDfSecurityClassification}
                                    jammerManufacturer={jammerManufacturer}
                                    setJammerManufacturer={setJammerManufacturer}
                                    jammerModelNumber={jammerModelNumber}
                                    setJammerModelNumber={setJammerModelNumber}
                                    jammerSerialNumber={jammerSerialNumber}
                                    setJammerSerialNumber={setJammerSerialNumber}
                                    jammerSubtype={jammerSubtype}
                                    setJammerSubtype={setJammerSubtype}
                                    jammerMissionDomain={jammerMissionDomain}
                                    setJammerMissionDomain={setJammerMissionDomain}
                                    jammerPlatformType={jammerPlatformType}
                                    setJammerPlatformType={setJammerPlatformType}
                                    jammerIpAddress={jammerIpAddress}
                                    setJammerIpAddress={setJammerIpAddress}
                                    jammerPort={jammerPort}
                                    setJammerPort={setJammerPort}
                                    jammerRfMinMhz={jammerRfMinMhz}
                                    setJammerRfMinMhz={setJammerRfMinMhz}
                                    jammerRfMaxMhz={jammerRfMaxMhz}
                                    setJammerRfMaxMhz={setJammerRfMaxMhz}
                                    jammerSecurityClassification={jammerSecurityClassification}
                                    setJammerSecurityClassification={setJammerSecurityClassification}
                                    electricFenceIpAddress={electricFenceIpAddress}
                                    setElectricFenceIpAddress={setElectricFenceIpAddress}
                                    electricFencePort={electricFencePort}
                                    setElectricFencePort={setElectricFencePort}
                                    electricFenceFirmware={electricFenceFirmware}
                                    setElectricFenceFirmware={setElectricFenceFirmware}
                                    signalSource={signalSource}
                                    setSignalSource={setSignalSource}
                                    frequency={frequency}
                                    setFrequency={setFrequency}
                                    ipAddress={ipAddress}
                                    setIpAddress={setIpAddress}
                                    port={port}
                                    setPort={setPort}
                                    signalAnalyzerStatus={signalAnalyzerStatus}
                                    setSignalAnalyzerStatus={setSignalAnalyzerStatus}
                                    operatorId={operatorId}
                                    setOperatorId={setOperatorId}
                                    pidsIpAddress={pidsIpAddress}
                                    setPidsIpAddress={setPidsIpAddress}
                                    pidsPort={pidsPort}
                                    setPidsPort={setPidsPort}
                                    pidsUnitId={pidsUnitId}
                                    setPidsUnitId={setPidsUnitId}
                                    pidsExcelFile={pidsExcelFile}
                                    setPidsExcelFile={setPidsExcelFile}
                                    c2Status={c2Status}
                                    setC2Status={setC2Status}
                                    heightM={heightM}
                                    setHeightM={setHeightM}
                                    bearingDeg={bearingDeg}
                                    setBearingDeg={setBearingDeg}
                                    fovDeg={fovDeg}
                                    setFovDeg={setFovDeg}
                                    vehicleNumber={vehicleNumber}
                                    setVehicleNumber={setVehicleNumber}
                                    vehicleSubType={vehicleSubType}
                                    setVehicleSubType={setVehicleSubType}
                                    vehicleManufacturer={vehicleManufacturer}
                                    setVehicleManufacturer={setVehicleManufacturer}
                                    vehicleModel={vehicleModel}
                                    setVehicleModel={setVehicleModel}
                                    vehicleFuelType={vehicleFuelType}
                                    setVehicleFuelType={setVehicleFuelType}
                                    vehicleCrew={vehicleCrew}
                                    setVehicleCrew={setVehicleCrew}
                                    vehicleMaxSpeed={vehicleMaxSpeed}
                                    setVehicleMaxSpeed={setVehicleMaxSpeed}
                                    vehicleImei={vehicleImei}
                                    setVehicleImei={setVehicleImei}
                                    vehicleSim={vehicleSim}
                                    setVehicleSim={setVehicleSim}
                                    // sandBoxIpAddress={sandBoxIpAddress}
                                    // setSandBoxIpAddress={setSandBoxIpAddress}
                                    // sandBoxPort={sandBoxPort}
                                    // setSandBoxPort={setSandBoxPort}
                                    sandBoxSiteId={sandBoxSiteId}
                                    setSandBoxSiteId={setSandBoxSiteId}
                                    sandBoxGatewayId={sandBoxGatewayId}
                                    setSandBoxGatewayId={setSandBoxGatewayId}

                                    sandBoxChannelCount={sandBoxChannelCount}
                                    setSandBoxChannelCount={setSandBoxChannelCount}
                                    // lightSandboxId={lightSandboxId}
                                    lightId={lightId}
                                    setLightId={setLightId}
                                    lightSandboxId={lightSandboxId}

                                    setLightSandboxId={setLightSandboxId}
                                    sandBoxOptions={sandBoxOptions}
                                    // APU Configuration fields
                                    apuConnectionMode={apuConnectionMode}
                                    setApuConnectionMode={setApuConnectionMode}
                                    apuBaudRate={apuBaudRate}
                                    setApuBaudRate={setApuBaudRate}
                                    apuComAddress={apuComAddress}
                                    setApuComAddress={setApuComAddress}
                                    apuIpAddress={apuIpAddress}
                                    setApuIpAddress={setApuIpAddress}
                                    apuPort={apuPort}
                                    setApuPort={setApuPort}
                                    apuComPort={apuComPort}
                                    setApuComPort={setApuComPort}
                                    apuElComPort={apuElComPort}
                                    setApuElComPort={setApuElComPort}
                                    apuElPort={apuElPort}
                                    setApuElPort={setApuElPort}
                                    apuStatus={apuStatus}
                                    setApuStatus={setApuStatus}
                                    apuConnectionType={apuConnectionType}
                                    setApuConnectionType={setApuConnectionType}

                                    apuFovField={
                                      isApuAssetType ? (
                                        <>
                                          <ApuFovField
                                            value={apuFovDeg}
                                            onChange={setApuFovDeg}
                                            error={fieldErrors.apuFovDeg}
                                            clearError={() => clearFieldError("apuFovDeg")}
                                          />
                                          <ApuFactorField
                                            value={apuRangeFactor}
                                            onChange={setApuRangeFactor}
                                            error={fieldErrors.apuRangeFactor}
                                            clearError={() => clearFieldError("apuRangeFactor")}
                                          />
                                        </>
                                      ) : undefined
                                    }
                                    hpmFields={
                                      isHpmSelected ? (
                                        <HpmAssetFields
                                          values={hpmForm}
                                          onChange={(patch) => setHpmForm((current) => ({ ...current, ...patch }))}
                                          apuOptions={apuAssetOptions}
                                          errors={fieldErrors}
                                          clearError={clearFieldError}
                                        />
                                      ) : undefined
                                    }

                                    onCreate={handleCreateAsset}
                                  />


                                </div>

                                {/* No map for an HPM: it is placed on the APU selected in the form. */}
                                {!isHpmSelected && (
                                  <div className="asset-management-modal-location">
                                    {/* <div className="asset-management-modal-location-title">
                                
                                  </div> */}
                                    <LocationPicker
                                      latitude={latitude === "" ? null : Number(latitude)}
                                      longitude={longitude === "" ? null : Number(longitude)}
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
                                    <div className="asset-management-modal-coordinates">
                                      <div className="asset-management-modal-coordinate">
                                        <span className="asset-management-modal-coordinate-label">Latitude</span>
                                        <span className="asset-management-modal-coordinate-value">
                                          {latitude || "Not selected"}
                                        </span>
                                      </div>
                                      <div className="asset-management-modal-coordinate">
                                        <span className="asset-management-modal-coordinate-label">Longitude</span>
                                        <span className="asset-management-modal-coordinate-value">
                                          {longitude || "Not selected"}
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {isElectricFenceSelected && (
                        <div className="asset-management-config-actions">
                          <div>
                            <div className="asset-management-config-actions-title">Electric Fence Path Configuration</div>
                            <div className="asset-management-config-actions-subtitle">
                              Upload a fence path or manage the path points for the selected fence device.
                            </div>
                          </div>
                          <input
                            ref={fencePathFileInputRef}
                            type="file"
                            accept=".csv,.xlsx,.xls"
                            style={{ display: "none" }}
                            onChange={handleFencePathFileSelected}
                          />
                          <div className="asset-management-config-actions-row">
                            <button
                              type="button"
                              className="asset-management-config-action-button"
                              onClick={() => fencePathFileInputRef.current?.click()}
                              disabled={uploadingPaths}
                            >
                              <Upload size={14} />
                              {uploadingPaths ? "Uploading..." : "Upload Fence Paths"}
                            </button>
                            <button
                              type="button"
                              className="asset-management-config-action-button"
                              onClick={() => openPathModal("view")}
                              disabled={!selectedFenceAssetId || !fencePathsByAssetId[selectedFenceAssetId]}
                              title={
                                !selectedFenceAssetId
                                  ? "Select a fence device from the table first"
                                  : !fencePathsByAssetId[selectedFenceAssetId]
                                    ? "This device has no fence path yet"
                                    : "View fence path points"
                              }
                            >
                              <Eye size={14} /> View Path
                            </button>
                            <button
                              type="button"
                              className="asset-management-config-action-button primary"
                              onClick={() => openPathModal("edit")}
                              disabled={!selectedFenceAssetId || !fencePathsByAssetId[selectedFenceAssetId]}
                              title={
                                !selectedFenceAssetId
                                  ? "Select a fence device from the table first"
                                  : !fencePathsByAssetId[selectedFenceAssetId]
                                    ? "This device has no fence path yet"
                                    : "Edit fence path points"
                              }
                            >
                              <Pencil size={14} /> Edit Path
                            </button>
                            <button
                              type="button"
                              className="asset-management-config-action-button"
                              onClick={openCreatePathModal}
                              disabled={!selectedFenceAssetId || !!fencePathsByAssetId[selectedFenceAssetId]}
                              title={
                                !selectedFenceAssetId
                                  ? "Select a fence device from the table first"
                                  : fencePathsByAssetId[selectedFenceAssetId]
                                    ? "This device already has a fence path"
                                    : "Create a new fence path"
                              }
                            >
                              <Plus size={14} /> Create Path
                            </button>
                          </div>
                          {pathUploadMessage && (
                            <div className="asset-management-config-actions-subtitle">{pathUploadMessage}</div>
                          )}
                        </div>
                      )}

                      {isPidsSelected && (
                        <div className="asset-management-config-actions">
                          <div>
                            <div className="asset-management-config-actions-title">PIDS Zone Configuration</div>
                            <div className="asset-management-config-actions-subtitle">
                              Upload PIDS zones or manage zones for the selected PIDS device.
                            </div>
                          </div>
                          <input
                            ref={pidsZonesFileInputRef}
                            type="file"
                            accept=".csv,.xlsx,.xls"
                            style={{ display: "none" }}
                            onChange={handlePidsZonesFileSelected}
                          />
                          <div className="asset-management-config-actions-row">
                            <button
                              type="button"
                              className="asset-management-config-action-button"
                              onClick={() => pidsZonesFileInputRef.current?.click()}
                              disabled={uploadingPidsZones}
                            >
                              <Upload size={14} />
                              {uploadingPidsZones ? "Uploading..." : "Upload PIDS Zones"}
                            </button>
                            <button
                              type="button"
                              className="asset-management-config-action-button"
                              onClick={() => openZoneModal("view")}
                              disabled={!selectedPidsAssetId || (pidsZonesByAssetId[selectedPidsAssetId ?? ""] ?? []).length === 0}
                              title={
                                !selectedPidsAssetId
                                  ? "Select a PIDS device from the table first"
                                  : (pidsZonesByAssetId[selectedPidsAssetId ?? ""] ?? []).length === 0
                                    ? "This device has no PIDS zones yet"
                                    : "View zone points"
                              }
                            >
                              <Eye size={14} /> View Zones
                            </button>
                            <button
                              type="button"
                              className="asset-management-config-action-button primary"
                              onClick={() => openZoneModal("edit")}
                              disabled={!selectedPidsAssetId || (pidsZonesByAssetId[selectedPidsAssetId ?? ""] ?? []).length === 0}
                              title={
                                !selectedPidsAssetId
                                  ? "Select a PIDS device from the table first"
                                  : (pidsZonesByAssetId[selectedPidsAssetId ?? ""] ?? []).length === 0
                                    ? "This device has no PIDS zones yet"
                                    : "Edit zone points"
                              }
                            >
                              <Pencil size={14} /> Edit Zones
                            </button>
                            <button
                              type="button"
                              className="asset-management-config-action-button"
                              onClick={() => setCreateZoneModalOpen(true)}
                              disabled={!selectedPidsAssetId}
                              title={
                                !selectedPidsAssetId
                                  ? "Select a PIDS device from the table first"
                                  : "Create a new PIDS zone"
                              }
                            >
                              <Plus size={14} /> Create Zone
                            </button>
                          </div>
                          {pidsZonesUploadMessage && (
                            <div className="asset-management-config-actions-subtitle">{pidsZonesUploadMessage}</div>
                          )}
                        </div>
                      )}

                      {/* ================= ASSET LIST ================= */}
                      <div className="asset-management-table-card">
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 10,
                            padding: "11px 14px",
                            borderBottom: `1px solid ${theme.colors.border}`,
                          }}
                        >
                          <div>
                            <div
                              style={{
                                fontSize: 14,
                                fontWeight: 800,
                                color: theme.colors.textPrimary,
                              }}
                            >
                              Asset List
                            </div>
                            <div
                              style={{
                                marginTop: 2,
                                fontSize: 11,
                                color: theme.colors.textSecondary,
                              }}
                            >
                              {filteredAssets.length} {filteredAssets.length === 1 ? "asset" : "assets"} configured
                            </div>
                          </div>
                        </div>
                        <AssetTable
                          apuNameById={Object.fromEntries(apuAssetOptions.map((a) => [a.id, a.name]))}
                          filteredAssets={filteredAssets}
                          assetType={assetType}
                          loading={loading}
                          deletingAssetId={deletingAssetId}
                          selectedFenceAssetId={selectedFenceAssetId}
                          selectedPidsAssetId={selectedPidsAssetId}
                          directionFinderProfileByAssetId={directionFinderProfileByAssetId}
                          jammerProfileByAssetId={jammerProfileByAssetId}
                          vehicleProfileByAssetId={vehicleProfileByAssetId}
                          electricFenceProfileByAssetId={electricFenceProfileByAssetId}
                          sandBoxProfileByAssetId={sandBoxProfileByAssetId}
                          lightProfileByAssetId={lightProfileByAssetId}
                          onStartEdit={startEdit}
                          onDeleteAsset={handleDeleteAsset}
                          onSelectFenceAsset={(id) => setSelectedFenceAssetId(id)}
                          onSelectPidsAsset={(id) => setSelectedPidsAssetId(id)}
                          onFlyToLocation={handleFlyToLocation}
                        />
                      </div>

                      {/* ================= EDIT FORM ================= */}

                      {editingAssetId && (
                        <EditAsset
                          assetType={assetType}
                          editingAssetId={editingAssetId}
                          savingAssetId={savingAssetId}
                          editFieldErrors={editFieldErrors}
                          clearEditFieldError={clearEditFieldError}
                          editError={editError}
                          editingName={editingName}
                          setEditingName={setEditingName}
                          editingIcon={editingIcon}
                          setEditingIcon={setEditingIcon}
                          editingColor={editingColor}
                          setEditingColor={setEditingColor}
                          editingLatitude={editingLatitude}
                          setEditingLatitude={setEditingLatitude}
                          editingLongitude={editingLongitude}
                          setEditingLongitude={setEditingLongitude}
                          editingRangeM={editingRangeM}
                          setEditingRangeM={setEditingRangeM}
                          editingDfManufacturer={editingDfManufacturer}
                          setEditingDfManufacturer={setEditingDfManufacturer}
                          editingdfNetworkNodeId={editingdfNetworkNodeId}
                          setEditingdfNetworkNodeId={setEditingdfNetworkNodeId}
                          editingdfIpv4={editingdfIpv4}
                          setEditingdfIpv4={setEditingdfIpv4}
                          editdfPort={editdfPort}
                          setEditingdfPort={setEditingdfPort}
                          editingDfModelNumber={editingDfModelNumber}
                          setEditingDfModelNumber={setEditingDfModelNumber}
                          editingDfSerialNumber={editingDfSerialNumber}
                          setEditingDfSerialNumber={setEditingDfSerialNumber}
                          editingDfPlatformClass={editingDfPlatformClass}
                          setEditingDfPlatformClass={setEditingDfPlatformClass}
                          editingDfMobilityClass={editingDfMobilityClass}
                          setEditingDfMobilityClass={setEditingDfMobilityClass}
                          editingDfMissionDomain={editingDfMissionDomain}
                          setEditingDfMissionDomain={setEditingDfMissionDomain}
                          editingDfAntennaArrayType={editingDfAntennaArrayType}
                          setEditingDfAntennaArrayType={setEditingDfAntennaArrayType}
                          editingDfRfMinMhz={editingDfRfMinMhz}
                          setEditingDfRfMinMhz={setEditingDfRfMinMhz}
                          editingDfRfMaxMhz={editingDfRfMaxMhz}
                          setEditingDfRfMaxMhz={setEditingDfRfMaxMhz}
                          editingDfSecurityClassification={editingDfSecurityClassification}
                          setEditingDfSecurityClassification={setEditingDfSecurityClassification}
                          editingJammerManufacturer={editingJammerManufacturer}
                          setEditingJammerManufacturer={setEditingJammerManufacturer}
                          editingJammerModelNumber={editingJammerModelNumber}
                          setEditingJammerModelNumber={setEditingJammerModelNumber}
                          editingJammerSerialNumber={editingJammerSerialNumber}
                          setEditingJammerSerialNumber={setEditingJammerSerialNumber}
                          editingJammerSubtype={editingJammerSubtype}
                          setEditingJammerSubtype={setEditingJammerSubtype}
                          editingJammerMissionDomain={editingJammerMissionDomain}
                          setEditingJammerMissionDomain={setEditingJammerMissionDomain}
                          editingJammerPlatformType={editingJammerPlatformType}
                          setEditingJammerPlatformType={setEditingJammerPlatformType}
                          editingJammerIpAddress={editingJammerIpAddress}
                          setEditingJammerIpAddress={setEditingJammerIpAddress}
                          editingJammerPort={editingJammerPort}
                          setEditingJammerPort={setEditingJammerPort}
                          editingJammerRfMinMhz={editingJammerRfMinMhz}
                          setEditingJammerRfMinMhz={setEditingJammerRfMinMhz}
                          editingJammerRfMaxMhz={editingJammerRfMaxMhz}
                          setEditingJammerRfMaxMhz={setEditingJammerRfMaxMhz}
                          editingJammerSecurityClassification={editingJammerSecurityClassification}
                          setEditingJammerSecurityClassification={setEditingJammerSecurityClassification}
                          editingElectricFenceIpAddress={editingElectricFenceIpAddress}
                          setEditingElectricFenceIpAddress={setEditingElectricFenceIpAddress}
                          editingElectricFencePort={editingElectricFencePort}
                          setEditingElectricFencePort={setEditingElectricFencePort}
                          editingElectricFenceFirmware={editingElectricFenceFirmware}
                          setEditingElectricFenceFirmware={setEditingElectricFenceFirmware}
                          signalSource={signalSource}
                          setSignalSource={setSignalSource}
                          frequency={frequency}
                          setFrequency={setFrequency}
                          ipAddress={ipAddress}
                          setIpAddress={setIpAddress}
                          port={port}
                          setPort={setPort}
                          signalAnalyzerStatus={signalAnalyzerStatus}
                          setSignalAnalyzerStatus={setSignalAnalyzerStatus}
                          operatorId={operatorId}
                          setOperatorId={setOperatorId}
                          editingPidsIpAddress={editingPidsIpAddress}
                          setEditingPidsIpAddress={setEditingPidsIpAddress}
                          editingPidsPort={editingPidsPort}
                          setEditingPidsPort={setEditingPidsPort}
                          editingPidsUnitId={editingPidsUnitId}
                          setEditingPidsUnitId={setEditingPidsUnitId}
                          editingPidsExcelFile={editingPidsExcelFile}
                          setEditingPidsExcelFile={setEditingPidsExcelFile}
                          editingC2Status={editingC2Status}
                          setEditingC2Status={setEditingC2Status}
                          editingHeightM={editingHeightM}
                          setEditingHeightM={setEditingHeightM}
                          editingBearingDeg={editingBearingDeg}
                          setEditingBearingDeg={setEditingBearingDeg}
                          editingFovDeg={editingFovDeg}
                          setEditingFovDeg={setEditingFovDeg}
                          editingRadarIpAddress={editingRadarIpAddress}
                          setEditingRadarIpAddress={setEditingRadarIpAddress}
                          editingRadarTcpPort={editingRadarTcpPort}
                          setEditingRadarTcpPort={setEditingRadarTcpPort}
                          editVehicleNumber={editVehicleNumber}
                          setEditVehicleNumber={setEditVehicleNumber}
                          editVehicleSubType={editVehicleSubType}
                          setEditVehicleSubType={setEditVehicleSubType}
                          editVehicleManufacturer={editVehicleManufacturer}
                          setEditVehicleManufacturer={setEditVehicleManufacturer}
                          editVehicleModel={editVehicleModel}
                          setEditVehicleModel={setEditVehicleModel}
                          editVehicleFuelType={editVehicleFuelType}
                          setEditVehicleFuelType={setEditVehicleFuelType}
                          editVehicleCrew={editVehicleCrew}
                          setEditVehicleCrew={setEditVehicleCrew}
                          editVehicleMaxSpeed={editVehicleMaxSpeed}
                          setEditVehicleMaxSpeed={setEditVehicleMaxSpeed}
                          editVehicleImei={editVehicleImei}
                          setEditVehicleImei={setEditVehicleImei}
                          editVehicleSim={editVehicleSim}
                          setEditVehicleSim={setEditVehicleSim}
                          // editingSandBoxIpAddress={editingSandBoxIpAddress}
                          // setEditingSandBoxIpAddress={setEditingSandBoxIpAddress}
                          // editingSandBoxPort={editingSandBoxPort}
                          // setEditingSandBoxPort={setEditingSandBoxPort}
                          editingSandBoxSiteId={editingSandBoxSiteId}
                          setEditingSandBoxSiteId={setEditingSandBoxSiteId}
                          editingSandBoxGatewayId={editingSandBoxGatewayId}
                          setEditingSandBoxGatewayId={setEditingSandBoxGatewayId}

                          editingSandBoxChannelCount={editingSandBoxChannelCount}
                          setEditingSandBoxChannelCount={setEditingSandBoxChannelCount}
                          // editingLightSandboxId={editingLightSandboxId}
                          editingLightId={editingLightId}
                          setEditingLightId={setEditingLightId}
                          editingLightSandboxId={editingLightSandboxId}

                          setEditingLightSandboxId={setEditingLightSandboxId}
                          sandBoxOptions={sandBoxOptions}



                          editingApuConnectionMode={editingApuConnectionMode}
                          setEditingApuConnectionMode={setEditingApuConnectionMode}
                          editingApuComPort={editingApuComPort}
                          setEditingApuComPort={setEditingApuComPort}
                          editingApuBaudRate={editingApuBaudRate}
                          setEditingApuBaudRate={setEditingApuBaudRate}
                          editingApuComAddress={editingApuComAddress}
                          setEditingApuComAddress={setEditingApuComAddress}
                          editingApuIpAddress={editingApuIpAddress}
                          setEditingApuIpAddress={setEditingApuIpAddress}
                          editingApuPort={editingApuPort}
                          setEditingApuPort={setEditingApuPort}
                          editingApuStatus={editingApuStatus}
                          setEditingApuStatus={setEditingApuStatus}



                          apuFovField={
                            isApuAssetType ? (
                              <>
                                <ApuFovField
                                  value={editingApuFovDeg}
                                  onChange={setEditingApuFovDeg}
                                  error={editFieldErrors.apuFovDeg}
                                  clearError={() => clearEditFieldError("apuFovDeg")}
                                />
                                <ApuFactorField
                                  value={editingApuRangeFactor}
                                  onChange={setEditingApuRangeFactor}
                                  error={editFieldErrors.apuRangeFactor}
                                  clearError={() => clearEditFieldError("apuRangeFactor")}
                                />
                              </>
                            ) : undefined
                          }
                          hpmFields={
                            isHpmSelected ? (
                              <HpmAssetFields
                                values={editingHpmForm}
                                onChange={(patch) => setEditingHpmForm((current) => ({ ...current, ...patch }))}
                                apuOptions={apuAssetOptions}
                                errors={editFieldErrors}
                                clearError={clearEditFieldError}
                              />
                            ) : undefined
                          }
                          onSave={handleSaveAsset}
                          onCancel={cancelEdit}
                        />
                      )}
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
                            width: "min(640px, calc(100vw - 32px))",
                            maxWidth: "calc(100vw - 32px)",
                            maxHeight: "calc(100vh - 32px)",
                            minHeight: 0,
                            display: "grid",
                            gridTemplateRows: "auto minmax(0, 1fr) auto",
                            overflow: "hidden",
                            minWidth: 0,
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
                                          width: "100%",
                                          minWidth: 0,
                                          boxSizing: "border-box",
                                          padding: "6px 8px",
                                          borderRadius: 4,
                                          border: `1px solid ${theme.colors.border}`,
                                          background: theme.colors.surface,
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
                                          width: "100%",
                                          minWidth: 0,
                                          boxSizing: "border-box",
                                          padding: "6px 8px",
                                          borderRadius: 4,
                                          border: `1px solid ${theme.colors.border}`,
                                          background: theme.colors.surface,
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
                            width: "min(640px, calc(100vw - 32px))",
                            maxWidth: "calc(100vw - 32px)",
                            maxHeight: "calc(100vh - 32px)",
                            minHeight: 0,
                            display: "grid",
                            gridTemplateRows: "auto minmax(0, 1fr) auto",
                            overflow: "hidden",
                            minWidth: 0,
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
                                    width: "100%",
                                    minWidth: 0,
                                    boxSizing: "border-box",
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
                                    width: "100%",
                                    minWidth: 0,
                                    boxSizing: "border-box",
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
                  </div>
                  
                </>

                  )}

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

              {/* {assetType !== "CAMERA" && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 20,
                minWidth: 0,
                position: "relative",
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



            </div>
          </div>
        </PageContainer>
      </AppLayout>
    </>
  );
}
