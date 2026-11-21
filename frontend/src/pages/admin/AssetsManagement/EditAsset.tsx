import React, { useState, createContext, useContext } from "react";
import { useTheme } from "../../../context/ThemeContext";
import { type AssetTypeOption } from "../assetsManagementUtils";
import { Edit } from "lucide-react";
import AssetIconPicker from "./AssetIconPicker";
import AssetColorPicker from "./AssetColorPicker";
import { ComPortSelector } from "./ComPortSelector";

const FloatingInput = ({
  label,
  value,
  onChange,
  type = "text",
  style,
}: {
  label: string;
  value: string | number;
  onChange: any;
  type?: string;
  style?: React.CSSProperties;
}) => {
  const { theme } = useTheme();
  const [isFocused, setIsFocused] = useState(false);

  const hasValue = value !== undefined && value !== null && String(value).length > 0;

  return (
    <div
      style={{
        position: "relative",
        paddingTop: "14px",
        display: "flex",
        flexDirection: "column",
        width: "100%",
      }}
    >
      <label
        style={{
          position: "absolute",
          left: "12px",
          top: isFocused || hasValue ? "2px" : "24px",
          fontSize: isFocused || hasValue ? "11px" : "13px",
          color: isFocused ? theme.colors.primary : theme.colors.textSecondary,
          transition: "all 0.15s ease-out",
          pointerEvents: "none",
          zIndex: 1,
        }}
      >
        {label}
      </label>
      <input
        type={type}
        value={value ?? ""}
        onChange={onChange}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        style={{
          padding: "8px 12px",
          fontSize: "13px",
          borderRadius: theme.radius.md,
          border: `1px solid ${theme.colors.border}`,
          background: theme.colors.surface,
          color: theme.colors.textPrimary,
          outline: "none",
          transition: "border-color 0.15s ease",
          ...style,
        }}
      />
    </div>
  );
};

const EditFieldErrorsContext = createContext<Record<string, string>>({});

const EditField = ({
  field,
  children,
}: {
  field: string;
  children: React.ReactNode;
}) => {
  const editFieldErrors = useContext(EditFieldErrorsContext);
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

interface EditAssetProps {
  assetType: AssetTypeOption;
  editingAssetId: string;
  savingAssetId: string | null;
  editFieldErrors: Record<string, string>;
  clearEditFieldError: (field: string) => void;
  editError: string | null;
  // Common edit fields
  editingName: string;
  setEditingName: (v: string) => void;
  editingIcon: string;
  setEditingIcon: (v: string) => void;
  editingColor: string;
  setEditingColor: (v: string) => void;
  editingLatitude: string;
  setEditingLatitude: (v: string) => void;
  editingLongitude: string;
  setEditingLongitude: (v: string) => void;
  editingRangeM: string;
  setEditingRangeM: (v: string) => void;
  // Direction Finder fields
  editingDfManufacturer: string;
  setEditingDfManufacturer: (v: string) => void;
  editingdfNetworkNodeId: string;
  setEditingdfNetworkNodeId: (v: string) => void;
  editingdfIpv4: string;
  setEditingdfIpv4: (v: string) => void;
  editdfPort: string;
  setEditingdfPort: (v: string) => void;
  editingDfModelNumber: string;
  setEditingDfModelNumber: (v: string) => void;
  editingDfSerialNumber: string;
  setEditingDfSerialNumber: (v: string) => void;
  editingDfPlatformClass: string;
  setEditingDfPlatformClass: (v: string) => void;
  editingDfMobilityClass: string;
  setEditingDfMobilityClass: (v: string) => void;
  editingDfMissionDomain: string;
  setEditingDfMissionDomain: (v: string) => void;
  editingDfAntennaArrayType: string;
  setEditingDfAntennaArrayType: (v: string) => void;
  editingDfRfMinMhz: string;
  setEditingDfRfMinMhz: (v: string) => void;
  editingDfRfMaxMhz: string;
  setEditingDfRfMaxMhz: (v: string) => void;
  editingDfSecurityClassification: string;
  setEditingDfSecurityClassification: (v: string) => void;
  // Jammer fields
  editingJammerManufacturer: string;
  setEditingJammerManufacturer: (v: string) => void;
  editingJammerModelNumber: string;
  setEditingJammerModelNumber: (v: string) => void;
  editingJammerSerialNumber: string;
  setEditingJammerSerialNumber: (v: string) => void;
  editingJammerSubtype: string;
  setEditingJammerSubtype: (v: string) => void;
  editingJammerMissionDomain: string;
  setEditingJammerMissionDomain: (v: string) => void;
  editingJammerPlatformType: string;
  setEditingJammerPlatformType: (v: string) => void;
  editingJammerIpAddress: string;
  setEditingJammerIpAddress: (v: string) => void;
  editingJammerPort: string;
  setEditingJammerPort: (v: string) => void;
  editingJammerRfMinMhz: string;
  setEditingJammerRfMinMhz: (v: string) => void;
  editingJammerRfMaxMhz: string;
  setEditingJammerRfMaxMhz: (v: string) => void;
  editingJammerSecurityClassification: string;
  setEditingJammerSecurityClassification: (v: string) => void;
  // Electric Fence fields
  editingElectricFenceIpAddress: string;
  setEditingElectricFenceIpAddress: (v: string) => void;
  editingElectricFencePort: string;
  setEditingElectricFencePort: (v: string) => void;
  editingElectricFenceFirmware: string;
  setEditingElectricFenceFirmware: (v: string) => void;
  // Signal Analyzer fields (shared Add/Edit hooks)
  signalSource: string;
  setSignalSource: (v: string) => void;
  frequency: number;
  setFrequency: (v: number) => void;
  ipAddress: string;
  setIpAddress: (v: string) => void;
  port: string;
  setPort: (v: string) => void;
  signalAnalyzerStatus: string;
  setSignalAnalyzerStatus: (v: string) => void;
  operatorId: string;
  setOperatorId: (v: string) => void;
  // PIDS fields
  editingPidsIpAddress: string;
  setEditingPidsIpAddress: (v: string) => void;
  editingPidsPort: string;
  setEditingPidsPort: (v: string) => void;
  editingPidsUnitId: string;
  setEditingPidsUnitId: (v: string) => void;
  editingPidsExcelFile: File | null;
  setEditingPidsExcelFile: (v: File | null) => void;
  // Radar / C2 fields
  editingC2Status: string;
  setEditingC2Status: (v: string) => void;
  editingHeightM: string;
  setEditingHeightM: (v: string) => void;
  editingBearingDeg: string;
  setEditingBearingDeg: (v: string) => void;
  editingFovDeg: string;
  setEditingFovDeg: (v: string) => void;
  editingRadarIpAddress?: string;
  setEditingRadarIpAddress?: (v: string) => void;
  editingRadarTcpPort?: string;
  setEditingRadarTcpPort?: (v: string) => void;
  // Vehicle fields
  editVehicleNumber: string;
  setEditVehicleNumber: (v: string) => void;
  editVehicleSubType: string;
  setEditVehicleSubType: (v: string) => void;
  editVehicleManufacturer: string;
  setEditVehicleManufacturer: (v: string) => void;
  editVehicleModel: string;
  setEditVehicleModel: (v: string) => void;
  editVehicleFuelType: string;
  setEditVehicleFuelType: (v: string) => void;
  editVehicleCrew: string;
  setEditVehicleCrew: (v: string) => void;
  editVehicleMaxSpeed: string;
  setEditVehicleMaxSpeed: (v: string) => void;
  editVehicleImei: string;
  setEditVehicleImei: (v: string) => void;
  editVehicleSim: string;
  setEditVehicleSim: (v: string) => void;
  // // SandBox fields
  // editingSandBoxIpAddress: string;
  // setEditingSandBoxIpAddress: (v: string) => void;
  // editingSandBoxPort: string;
  // setEditingSandBoxPort: (v: string) => void;
  // editingSandBoxChannelCount: string;
  // setEditingSandBoxChannelCount: (v: string) => void;
  // // Light fields
  // editingLightSandboxId: string;
  // setEditingLightSandboxId: (v: string) => void;
  // sandBoxOptions: { id: string; name: string }[];
  // SandBox fields
  editingSandBoxSiteId: string;
  setEditingSandBoxSiteId: (v: string) => void;
  editingSandBoxGatewayId: string;
  setEditingSandBoxGatewayId: (v: string) => void;
  editingSandBoxChannelCount: string;
  setEditingSandBoxChannelCount: (v: string) => void;
  // Light fields
  editingLightId: string;
  setEditingLightId: (v: string) => void;
  editingLightSandboxId: string;
  setEditingLightSandboxId: (v: string) => void;
  sandBoxOptions: { id: string; name: string }[];

  // APU Configuration fields
  editingApuConnectionMode: string;
  setEditingApuConnectionMode: (v: string) => void;
  editingApuComPort: string;
  setEditingApuComPort: (v: string) => void;
  editingApuBaudRate: string;
  setEditingApuBaudRate: (v: string) => void;
  editingApuComAddress: string;
  setEditingApuComAddress: (v: string) => void;
  editingApuIpAddress: string;
  setEditingApuIpAddress: (v: string) => void;
  editingApuPort: string;
  setEditingApuPort: (v: string) => void;
  editingApuStatus: string;
  setEditingApuStatus: (v: string) => void;

  // Callbacks
  /** HPM-specific fields (rendered by HpmAssetFields in the page). */
  hpmFields?: React.ReactNode;
  /** APU field-of-view input (ApuFovField, rendered by the page). */
  apuFovField?: React.ReactNode;
  onSave: (assetId: string) => void;
  onCancel: () => void;
}

export default function EditAsset({
  assetType,
  editingAssetId,
  savingAssetId,
  editFieldErrors,
  clearEditFieldError,
  editError,
  editingName,
  setEditingName,
  editingIcon,
  setEditingIcon,
  editingColor,
  setEditingColor,
  editingLatitude,
  setEditingLatitude,
  editingLongitude,
  setEditingLongitude,
  editingRangeM,
  setEditingRangeM,
  editingDfManufacturer,
  setEditingDfManufacturer,
  editingdfNetworkNodeId,
  setEditingdfNetworkNodeId,
  editingdfIpv4,
  setEditingdfIpv4,
  editdfPort,
  setEditingdfPort,
  editingDfModelNumber,
  setEditingDfModelNumber,
  editingDfSerialNumber,
  setEditingDfSerialNumber,
  editingDfPlatformClass,
  setEditingDfPlatformClass,
  editingDfMobilityClass,
  setEditingDfMobilityClass,
  editingDfMissionDomain,
  setEditingDfMissionDomain,
  editingDfAntennaArrayType,
  setEditingDfAntennaArrayType,
  editingDfRfMinMhz,
  setEditingDfRfMinMhz,
  editingDfRfMaxMhz,
  setEditingDfRfMaxMhz,
  editingDfSecurityClassification,
  setEditingDfSecurityClassification,
  editingJammerManufacturer,
  setEditingJammerManufacturer,
  editingJammerModelNumber,
  setEditingJammerModelNumber,
  editingJammerSerialNumber,
  setEditingJammerSerialNumber,
  editingJammerSubtype,
  setEditingJammerSubtype,
  editingJammerMissionDomain,
  setEditingJammerMissionDomain,
  editingJammerPlatformType,
  setEditingJammerPlatformType,
  editingJammerIpAddress,
  setEditingJammerIpAddress,
  editingJammerPort,
  setEditingJammerPort,
  editingJammerRfMinMhz,
  setEditingJammerRfMinMhz,
  editingJammerRfMaxMhz,
  setEditingJammerRfMaxMhz,
  editingJammerSecurityClassification,
  setEditingJammerSecurityClassification,
  editingElectricFenceIpAddress,
  setEditingElectricFenceIpAddress,
  editingElectricFencePort,
  setEditingElectricFencePort,
  editingElectricFenceFirmware,
  setEditingElectricFenceFirmware,
  signalSource,
  setSignalSource,
  frequency,
  setFrequency,
  ipAddress,
  setIpAddress,
  port,
  setPort,
  signalAnalyzerStatus,
  setSignalAnalyzerStatus,
  operatorId,
  setOperatorId,
  editingPidsIpAddress,
  setEditingPidsIpAddress,
  editingPidsPort,
  setEditingPidsPort,
  editingPidsUnitId,
  setEditingPidsUnitId,
  editingPidsExcelFile,
  setEditingPidsExcelFile,
  editingC2Status,
  setEditingC2Status,
  editingHeightM,
  setEditingHeightM,
  editingBearingDeg,
  setEditingBearingDeg,
  editingFovDeg,
  setEditingFovDeg,
  editingRadarIpAddress = "",
  setEditingRadarIpAddress = () => { },
  editingRadarTcpPort = "",
  setEditingRadarTcpPort = () => { },
  editVehicleNumber,
  setEditVehicleNumber,
  editVehicleSubType,
  setEditVehicleSubType,
  editVehicleManufacturer,
  setEditVehicleManufacturer,
  editVehicleModel,
  setEditVehicleModel,
  editVehicleFuelType,
  setEditVehicleFuelType,
  editVehicleCrew,
  setEditVehicleCrew,
  editVehicleMaxSpeed,
  setEditVehicleMaxSpeed,
  editVehicleImei,
  setEditVehicleImei,
  editVehicleSim,
  setEditVehicleSim,
  // editingSandBoxIpAddress,
  // setEditingSandBoxIpAddress,
  // editingSandBoxPort,
  // setEditingSandBoxPort,
  // editingSandBoxChannelCount,
  // setEditingSandBoxChannelCount,
  // editingLightSandboxId,
  // setEditingLightSandboxId,
  // sandBoxOptions = [],
  editingSandBoxSiteId,
  setEditingSandBoxSiteId,
  editingSandBoxGatewayId,
  setEditingSandBoxGatewayId,
  editingSandBoxChannelCount,
  setEditingSandBoxChannelCount,
  editingLightId,
  setEditingLightId,
  editingLightSandboxId,
  setEditingLightSandboxId,
  sandBoxOptions = [],

  editingApuConnectionMode,
  setEditingApuConnectionMode,
  editingApuComPort,
  setEditingApuComPort,
  editingApuBaudRate,
  setEditingApuBaudRate,
  editingApuComAddress,
  setEditingApuComAddress,
  editingApuIpAddress,
  setEditingApuIpAddress,
  editingApuPort,
  setEditingApuPort,
  editingApuStatus,
  setEditingApuStatus,
  hpmFields,
  apuFovField,

  onSave,
  onCancel,
}: EditAssetProps) {
  const { theme } = useTheme();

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
  const isHpmSelected = assetType === "HPM";

  const formGrid: React.CSSProperties = {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    rowGap: theme.spacing.formFieldGap,
    columnGap: 12,
  };

  const selectStyle = {
    width: "100%",
    padding: "8px 12px",
    fontSize: "13px",
    background: theme.colors.surface,
    color: theme.colors.textPrimary,
    border: `1px solid ${theme.colors.border}`,
    borderRadius: theme.radius.md,
    fontFamily: theme.typography.fontFamily,
    outline: "none",
    height: "35px",
    minHeight: "35px",
    boxSizing: "border-box" as const,
    lineHeight: "1.2",
  };

  return (
    <EditFieldErrorsContext.Provider value={editFieldErrors}>
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 99999,
          background: "rgba(0, 0, 0, 0.4)",
          backdropFilter: "blur(1px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
        }}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) {
            onCancel();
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
          {/* HEADER */}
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
              onClick={onCancel}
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

          {/* FORM BODY */}
          <div style={{ padding: 24, overflow: "visible" }}>
            {editError && (
              <div
                style={{
                  padding: "10px 14px",
                  marginBottom: 20,
                  borderRadius: theme.radius.md,
                  background: `${theme.colors.danger}15`,
                  border: `1px solid ${theme.colors.danger}`,
                  color: theme.colors.danger,
                  fontSize: 13,
                }}
              >
                {editError}
              </div>
            )}
            <div
              style={{
                ...formGrid,
                alignItems: "start",
                overflow: "visible",
              }}
            >
              {/* COMMON FIELDS (NON-RADAR) */}
              {!isRadarSelected && (
                <>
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

                  {/* An HPM has no location of its own: it sits on its APU. */}
                  {!isHpmSelected && (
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

                  {!isSignalAnalyzerSelected && !isElectricFenceSelected && !isPidsSelected && !isVehicleSelected && !isSandBoxSelected && !isLightSelected && !isHpmSelected && (
                    <EditField field="rangeM">
                      <FloatingInput
                        value={editingRangeM}
                        onChange={(e: any) => {
                          setEditingRangeM(e.target.value);
                          clearEditFieldError("rangeM");
                        }}
                        label="Circle Range (km)*"
                      />
                    </EditField>
                  )}
                </>
              )}

              {/* ============================================================
              // RADAR — 5-Row Clean Form Configuration
              // ============================================================ */}
              {isRadarSelected && (
                <>
                  {/* ROW 1: Name | Status */}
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

                  <div
                    style={{
                      minWidth: 0,
                      width: "100%",
                      display: "flex",
                      flexDirection: "column",
                      paddingTop: "14px",
                      position: "relative",
                    }}
                  >
                    <label
                      style={{
                        position: "absolute",
                        left: "12px",
                        top: "2px",
                        fontSize: "11px",
                        color: theme.colors.textSecondary,
                        pointerEvents: "none",
                        zIndex: 1,
                      }}
                    >
                      Status*
                    </label>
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
                        outline: "none",
                      }}
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="INACTIVE">INACTIVE</option>
                    </select>
                  </div>

                  {/* ROW 2: Latitude | Longitude */}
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

                  {/* ROW 3: Circle Range (km) | Height */}
                  <EditField field="rangeM">
                    <FloatingInput
                      value={editingRangeM}
                      onChange={(e: any) => {
                        setEditingRangeM(e.target.value);
                        clearEditFieldError("rangeM");
                      }}
                      label="Circle Range (km)*"
                      type="number"
                    />
                  </EditField>

                  <EditField field="heightM">
                    <FloatingInput
                      type="number"
                      label="Height (m)*"
                      value={editingHeightM}
                      onChange={(e: any) => {
                        setEditingHeightM(e.target.value);
                        clearEditFieldError("heightM");
                      }}
                    />
                  </EditField>

                  {/* ROW 4: Bearing | FOV */}
                  <EditField field="bearingDeg">
                    <FloatingInput
                      type="number"
                      label="Bearing (deg)*"
                      value={editingBearingDeg}
                      onChange={(e: any) => {
                        setEditingBearingDeg(e.target.value);
                        clearEditFieldError("bearingDeg");
                      }}
                    />
                  </EditField>

                  <EditField field="fovDeg">
                    <FloatingInput
                      type="number"
                      label="FOV (deg)*"
                      value={editingFovDeg}
                      onChange={(e: any) => {
                        setEditingFovDeg(e.target.value);
                        clearEditFieldError("fovDeg");
                      }}
                    />
                  </EditField>

                  {/* ROW 5: IP Address | TCP Port */}
                  <EditField field="radarIpAddress">
                    <FloatingInput
                      label="IP Address*"
                      value={editingRadarIpAddress}
                      onChange={(e: any) => {
                        setEditingRadarIpAddress(e.target.value);
                        clearEditFieldError("radarIpAddress");
                      }}
                    />
                  </EditField>

                  <EditField field="radarTcpPort">
                    <FloatingInput
                      type="number"
                      label="TCP Port*"
                      value={editingRadarTcpPort}
                      onChange={(e: any) => {
                        setEditingRadarTcpPort(e.target.value);
                        clearEditFieldError("radarTcpPort");
                      }}
                    />
                  </EditField>
                </>
              )}

              {/* ============================================================
            // PIDS NODE — Edit Asset Configuration
            // ============================================================ */}
              {isPidsSelected && (
                <>
                  <EditField field="pidsIpAddress">
                    <FloatingInput
                      value={editingPidsIpAddress}
                      onChange={(e: any) => {
                        setEditingPidsIpAddress(e.target.value);
                        clearEditFieldError("pidsIpAddress");
                      }}
                      label="IP Address*"
                    />
                  </EditField>
                  <EditField field="pidsPort">
                    <FloatingInput
                      value={editingPidsPort}
                      onChange={(e: any) => {
                        const val = e.target.value;
                        setEditingPidsPort(val);
                        clearEditFieldError("pidsPort");
                        const num = Number(val);
                        if (Number.isInteger(num) && num >= 850 && num <= 859) {
                          setEditingPidsUnitId(String(num - 849));
                          clearEditFieldError("pidsUnitId");
                        }
                      }}
                      label="Port*"
                      type="number"
                    />
                  </EditField>
                  <EditField field="pidsUnitId">
                    <FloatingInput
                      value={editingPidsUnitId}
                      onChange={(e: any) => {
                        const val = e.target.value;
                        setEditingPidsUnitId(val);
                        clearEditFieldError("pidsUnitId");
                        const num = Number(val);
                        if (Number.isInteger(num) && num >= 1 && num <= 10) {
                          setEditingPidsPort(String(849 + num));
                          clearEditFieldError("pidsPort");
                        }
                      }}
                      label="Unit ID (1-10)*"
                      type="number"
                    />
                  </EditField>
                  {/* <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.8rem",
                        color: theme.colors.textMuted,
                        marginBottom: theme.spacing.xs,
                      }}
                    >
                      Update Map Configuration (Excel)
                    </label>
                    <input
                      type="file"
                      accept=".xlsx, .xls"
                      onChange={(e) =>
                        setEditingPidsExcelFile(e.target.files ? e.target.files[0] : null)
                      }
                      style={{
                        padding: theme.spacing.sm,
                        border: `1px solid ${theme.colors.border}`,
                        borderRadius: theme.radius.md,
                        width: "100%",
                        background: theme.colors.surface,
                      }}
                    />
                  </div> */}
                </>
              )}

              {/* ============================================================
            // DIRECTION FINDER — Edit Asset Configuration
            // ============================================================ */}
              {isDirectionFinderSelected && (
                <>
                  <EditField field="dfManufacturer">
                    <FloatingInput
                      label="Manufacturer"
                      value={editingDfManufacturer}
                      onChange={(e: any) => setEditingDfManufacturer(e.target.value)}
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
                      onChange={(e: any) => setEditingDfModelNumber(e.target.value)}
                    />
                  </EditField>

                  <EditField field="dfSerialNumber">
                    <FloatingInput
                      label="Serial Number"
                      value={editingDfSerialNumber}
                      onChange={(e: any) => setEditingDfSerialNumber(e.target.value)}
                    />
                  </EditField>

                  <EditField field="dfPlatformClass">
                    <FloatingInput
                      label="Platform Class"
                      value={editingDfPlatformClass}
                      onChange={(e: any) => setEditingDfPlatformClass(e.target.value)}
                    />
                  </EditField>

                  <EditField field="dfMobilityClass">
                    <FloatingInput
                      label="Mobility Class"
                      value={editingDfMobilityClass}
                      onChange={(e: any) => setEditingDfMobilityClass(e.target.value)}
                    />
                  </EditField>

                  <EditField field="dfMissionDomain">
                    <FloatingInput
                      label="Mission Domain"
                      value={editingDfMissionDomain}
                      onChange={(e: any) => setEditingDfMissionDomain(e.target.value)}
                    />
                  </EditField>

                  <EditField field="dfAntennaArrayType">
                    <FloatingInput
                      label="Antenna Array Type"
                      value={editingDfAntennaArrayType}
                      onChange={(e: any) => setEditingDfAntennaArrayType(e.target.value)}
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
                      onChange={(e: any) => setEditingDfSecurityClassification(e.target.value)}
                    />
                  </EditField>
                </>
              )}

              {/* ============================================================
            // JAMMER — Edit Asset Configuration
            // ============================================================ */}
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

              {/* ============================================================
            // C2 NODE — Edit Asset Configuration
            // ============================================================ */}
              {isC2Selected && (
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

                  <EditField field="heightM">
                    <FloatingInput
                      type="number"
                      label="Height*"
                      value={editingHeightM}
                      onChange={(e: any) => {
                        setEditingHeightM(e.target.value);
                        clearEditFieldError("heightM");
                      }}
                    />
                  </EditField>

                  <EditField field="bearingDeg">
                    <FloatingInput
                      type="number"
                      label="Bearing*"
                      value={editingBearingDeg}
                      onChange={(e: any) => {
                        setEditingBearingDeg(e.target.value);
                        clearEditFieldError("bearingDeg");
                      }}
                    />
                  </EditField>

                  <EditField field="fovDeg">
                    <FloatingInput
                      type="number"
                      label="FOV*"
                      value={editingFovDeg}
                      onChange={(e: any) => {
                        setEditingFovDeg(e.target.value);
                        clearEditFieldError("fovDeg");
                      }}
                    />
                  </EditField>
                </>
              )}

              {/* ============================================================
            // RADAR — Edit Asset Configuration


              {/* ============================================================
            // ELECTRIC FENCE — Edit Asset Configuration
            // ============================================================ */}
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

                  <EditField field="electricFenceFirmware">
                    <div
                      style={{
                        minWidth: 0,
                        width: "100%",
                        paddingTop: "14px",
                        display: "flex",
                        flexDirection: "column",
                      }}
                    >
                      <select
                        value={editingElectricFenceFirmware}
                        onChange={(e) => {
                          setEditingElectricFenceFirmware(e.target.value);
                          clearEditFieldError("electricFenceFirmware");
                        }}
                        style={selectStyle}
                      >
                        <option value="">Select Firmware</option>
                        <option value="new">New Firmware</option>
                        <option value="old">Old Firmware</option>
                      </select>
                    </div>
                  </EditField>
                </>
              )}

              {/* ============================================================
            // SIGNAL ANALYZER — Edit Asset Configuration
            // ============================================================ */}
              {isSignalAnalyzerSelected && (
                <>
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
                </>
              )}

              {/* ============================================================
            // VEHICLE — Edit Asset Configuration
            // ============================================================ */}
              {isVehicleSelected && (
                <>
                  <EditField field="vehicleNumber">
                    <FloatingInput
                      label="Vehicle Number*"
                      value={editVehicleNumber}
                      onChange={(e: any) => {
                        setEditVehicleNumber(e.target.value);
                        clearEditFieldError("vehicleNumber");
                      }}
                    />
                  </EditField>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <label style={{ fontSize: 11, color: "inherit" }}>Vehicle Sub-Type</label>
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

              {/* ============================================================
            // SAND BOX — Edit Asset Configuration
            // ============================================================ */}
              {isSandBoxSelected && (
                <>
                  <EditField field="sandBoxSiteId">
                    <FloatingInput
                      label="Site ID*"
                      value={editingSandBoxSiteId}
                      onChange={(e: any) => {
                        setEditingSandBoxSiteId(e.target.value);
                        clearEditFieldError("sandBoxSiteId");
                      }}
                    />
                  </EditField>

                  <EditField field="sandBoxGatewayId">
                    <FloatingInput
                      label="Gateway ID*"
                      value={editingSandBoxGatewayId}
                      onChange={(e: any) => {
                        setEditingSandBoxGatewayId(e.target.value);
                        clearEditFieldError("sandBoxGatewayId");
                      }}
                    />
                  </EditField>

                  <EditField field="sandBoxChannelCount">
                    <FloatingInput
                      type="number"
                      label="Channel Count*"
                      value={editingSandBoxChannelCount}
                      onChange={(e: any) => {
                        setEditingSandBoxChannelCount(e.target.value);
                        clearEditFieldError("sandBoxChannelCount");
                      }}
                    />
                  </EditField>
                </>
              )}

              {/* ============================================================
            // LIGHT — Edit Asset Configuration
            // ============================================================ */}
              {isLightSelected && (
                <>
                  <EditField field="lightId">
                    <FloatingInput
                      label="Light ID*"
                      value={editingLightId}
                      onChange={(e: any) => {
                        setEditingLightId(e.target.value);
                        clearEditFieldError("lightId");
                      }}
                    />
                  </EditField>

                  {sandBoxOptions.length === 0 ? (
                    <div
                      style={{
                        gridColumn: "1 / -1",
                        fontSize: "13px",
                        color: theme.colors.danger,
                        padding: "10px 12px",
                        border: `1px solid ${theme.colors.danger}`,
                        borderRadius: theme.radius.md,
                      }}
                    >
                      No Sand Box asset found. Please add at least one Sand Box asset before editing a Light.
                    </div>
                  ) : (
                    <div
                      style={{
                        minWidth: 0,
                        width: "100%",
                        paddingTop: "14px",
                        display: "flex",
                        flexDirection: "column",
                      }}
                    >
                      <select
                        value={editingLightSandboxId}
                        onChange={(e) => {
                          setEditingLightSandboxId(e.target.value);
                          clearEditFieldError("lightSandboxId");
                        }}
                        style={selectStyle}
                      >
                        <option value="">Select Sandbox</option>
                        {sandBoxOptions.map((sb) => (
                          <option key={sb.id} value={sb.id}>
                            {sb.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </>
              )}

{/* HPM — Edit Asset Configuration (its own asset type, separate from the jammer) */}
{isHpmSelected && hpmFields}

{/* APU marker icon (the Add form has the same picker) */}
{isApuSelected && (
  <div style={{ display: "flex", flexDirection: "column", gap: 4, gridColumn: "1 / -1" }}>
    <label style={{ fontSize: 11, color: theme.colors.textSecondary, marginLeft: 4 }}>Icon</label>
    <AssetIconPicker value={editingIcon} onChange={setEditingIcon} showLabels={false} />
  </div>
)}

{/* APU field of view: the wedge drawn on the map */}
{isApuSelected && apuFovField}

{isApuSelected && (
  <>
    {/* Connection Type — Single / Dual Access */}
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 4,
        minWidth: 0,
      }}
    >
      <label
        style={{
          fontSize: 12,
          color: theme.colors.textSecondary,
        }}
      >
        Connection Type
      </label>

      <select
        value={editingApuConnectionMode}
        onChange={(e) => {
          setEditingApuConnectionMode(e.target.value);
        }}
        style={selectStyle}
      >
        <option value="SINGLE">Single Access</option>
        <option value="DUAL">Dual Access</option>
      </select>
    </div>

    {/* Connection Mode */}
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 4,
        minWidth: 0,
      }}
    >
      <label
        style={{
          fontSize: 12,
          color: theme.colors.textSecondary,
        }}
      >
        Connection Mode
      </label>

      <select
        value={editingApuConnectionMode}
        onChange={(e) => {
          const mode = e.target.value;

          setEditingApuConnectionMode(mode);

          if (mode === "SERIAL") {
            setEditingApuIpAddress("");
            setEditingApuPort("");
          } else if (mode === "TCP") {
            // Baud rate and slave id stay available for network APUs.
            setEditingApuComPort("");
          } else {
            setEditingApuComPort("");
            setEditingApuBaudRate("");
            setEditingApuComAddress("");
            setEditingApuIpAddress("");
            setEditingApuPort("");
          }
        }}
        style={selectStyle}
      >
        <option value="">Select Connection Mode</option>
        <option value="SERIAL">COM Port</option>
        <option value="TCP">IP Address</option>
      </select>
    </div>

    {/* SERIAL / COM PORT CONFIGURATION */}
    {editingApuConnectionMode === "SERIAL" && (
      <>
        <EditField field="editingApuComPort">
          <ComPortSelector
            value={editingApuComPort}
            onChange={(val) => {
              setEditingApuComPort(val);
              clearEditFieldError("editingApuComPort");
            }}
            onClearError={() =>
              clearEditFieldError("editingApuComPort")
            }
          />
        </EditField>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 4,
            minWidth: 0,
          }}
        >
          <label
            style={{
              fontSize: 12,
              color: theme.colors.textSecondary,
            }}
          >
            Baud Rate
          </label>

          <select
            value={editingApuBaudRate}
            onChange={(e) => {
              setEditingApuBaudRate(e.target.value);
              clearEditFieldError("editingApuBaudRate");
            }}
            style={selectStyle}
          >
            <option value="">Select Baud Rate</option>

            {[
              "1200",
              "2400",
              "4800",
              "9600",
              "19200",
              "38400",
              "57600",
              "115200",
            ].map((rate) => (
              <option key={rate} value={rate}>
                {rate}
              </option>
            ))}
          </select>
        </div>

        <EditField field="editingApuComAddress">
          <FloatingInput
            type="number"
            label="COM Address / Slave ID (APU default: 32)"
            value={editingApuComAddress}
            onChange={(e: any) => {
              setEditingApuComAddress(e.target.value);
              clearEditFieldError("editingApuComAddress");
            }}
          />
        </EditField>
      </>
    )}

    {/* TCP / IP CONFIGURATION */}
    {editingApuConnectionMode === "TCP" && (
      <>
        <EditField field="editingApuIpAddress">
          <FloatingInput
            label="IP Address"
            value={editingApuIpAddress}
            onChange={(e: any) => {
              setEditingApuIpAddress(e.target.value);
              clearEditFieldError("editingApuIpAddress");
            }}
          />
        </EditField>

        <EditField field="editingApuPort">
          <FloatingInput
            type="number"
            label="Port"
            value={editingApuPort}
            onChange={(e: any) => {
              setEditingApuPort(e.target.value);
              clearEditFieldError("editingApuPort");
            }}
          />
        </EditField>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 4,
            minWidth: 0,
          }}
        >
          <label
            style={{
              fontSize: 12,
              color: theme.colors.textSecondary,
            }}
          >
            Baud Rate
          </label>

          <select
            value={editingApuBaudRate}
            onChange={(e) => {
              setEditingApuBaudRate(e.target.value);
              clearEditFieldError("editingApuBaudRate");
            }}
            style={selectStyle}
          >
            <option value="">Select Baud Rate (Optional)</option>
            {["1200","2400","4800","9600","19200","38400","57600","115200"].map((rate) => (
              <option key={rate} value={rate}>
                {rate}
              </option>
            ))}
          </select>
        </div>

        <EditField field="editingApuComAddress">
          <FloatingInput
            type="number"
            label="COM Address / Slave ID (APU default: 32)"
            value={editingApuComAddress}
            onChange={(e: any) => {
              setEditingApuComAddress(e.target.value);
              clearEditFieldError("editingApuComAddress");
            }}
          />
        </EditField>
      </>
    )}

    {/* STATUS */}
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 4,
        minWidth: 0,
      }}
    >
      <label
        style={{
          fontSize: 12,
          color: theme.colors.textSecondary,
        }}
      >
        Status
      </label>

      <select
        value={editingApuStatus}
        onChange={(e) => setEditingApuStatus(e.target.value)}
        style={selectStyle}
      >
        <option value="ACTIVE">ACTIVE</option>
        <option value="INACTIVE">INACTIVE</option>
      </select>
    </div>
  </>
)}

            </div>

            {/* FOOTER */}
            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                alignItems: "center",
                gap: 12,
                marginTop: theme.spacing.md,
                paddingTop: theme.spacing.formFieldGap,
                borderTop: `1px solid ${theme.colors.border}`,
              }}
            >
              <button
                type="button"
                onClick={onCancel}
                style={{
                  padding: "10px 20px",
                  borderRadius: 12,
                  border: `1px solid ${theme.colors.border}`,
                  background: theme.mode === "dark" ? "rgba(255,255,255,.06)" : "#ffffff",
                  color: theme.colors.textPrimary,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={() => onSave(editingAssetId)}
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
                  cursor: savingAssetId === editingAssetId ? "not-allowed" : "pointer",
                  opacity: savingAssetId === editingAssetId ? 0.7 : 1,
                }}
              >
                {savingAssetId === editingAssetId ? "Saving..." : "Save"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </EditFieldErrorsContext.Provider>
  );
}
