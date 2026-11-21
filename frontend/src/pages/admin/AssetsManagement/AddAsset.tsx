import React, { useState } from "react";
import { useTheme } from "../../../context/ThemeContext";
import { type AssetTypeOption } from "../assetsManagementUtils";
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

interface AddAssetProps {
  assetType: AssetTypeOption;
  creating: boolean;
  fieldErrors: Record<string, string>;
  clearFieldError: (field: string) => void;
  // Common fields
  name: string;
  setName: (v: string) => void;
  icon: string;
  setIcon: (v: string) => void;
  color: string;
  setColor: (v: string) => void;
  latitude: string;
  setLatitude: (v: string) => void;
  longitude: string;
  setLongitude: (v: string) => void;
  rangeM: string;
  setRangeM: (v: string) => void;
  // Direction Finder fields
  dfManufacturer: string;
  setDfManufacturer: (v: string) => void;
  dfNetworkNodeId: string;
  setdfNetworkNodeId: (v: string) => void;
  dfIpv4: string;
  setIpv4: (v: string) => void;
  dfPort: string;
  setdfPort: (v: string) => void;
  dfModelNumber: string;
  setDfModelNumber: (v: string) => void;
  dfSerialNumber: string;
  setDfSerialNumber: (v: string) => void;
  dfPlatformClass: string;
  setDfPlatformClass: (v: string) => void;
  dfMobilityClass: string;
  setDfMobilityClass: (v: string) => void;
  dfMissionDomain: string;
  setDfMissionDomain: (v: string) => void;
  dfAntennaArrayType: string;
  setDfAntennaArrayType: (v: string) => void;
  dfRfMinMhz: string;
  setDfRfMinMhz: (v: string) => void;
  dfRfMaxMhz: string;
  setDfRfMaxMhz: (v: string) => void;
  dfSecurityClassification: string;
  setDfSecurityClassification: (v: string) => void;
  // Jammer fields
  jammerManufacturer: string;
  setJammerManufacturer: (v: string) => void;
  jammerModelNumber: string;
  setJammerModelNumber: (v: string) => void;
  jammerSerialNumber: string;
  setJammerSerialNumber: (v: string) => void;
  jammerSubtype: string;
  setJammerSubtype: (v: string) => void;
  jammerMissionDomain: string;
  setJammerMissionDomain: (v: string) => void;
  jammerPlatformType: string;
  setJammerPlatformType: (v: string) => void;
  jammerIpAddress: string;
  setJammerIpAddress: (v: string) => void;
  jammerPort: string;
  setJammerPort: (v: string) => void;
  jammerRfMinMhz: string;
  setJammerRfMinMhz: (v: string) => void;
  jammerRfMaxMhz: string;
  setJammerRfMaxMhz: (v: string) => void;
  jammerSecurityClassification: string;
  setJammerSecurityClassification: (v: string) => void;
  // Electric Fence fields
  electricFenceIpAddress: string;
  setElectricFenceIpAddress: (v: string) => void;
  electricFencePort: string;
  setElectricFencePort: (v: string) => void;
  electricFenceFirmware: string;
  setElectricFenceFirmware: (v: string) => void;
  // Signal Analyzer fields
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
  pidsIpAddress: string;
  setPidsIpAddress: (v: string) => void;
  pidsPort: string;
  setPidsPort: (v: string) => void;
  pidsUnitId: string;
  setPidsUnitId: (v: string) => void;
  pidsExcelFile: File | null;
  setPidsExcelFile: (v: File | null) => void;
  // Radar/C2 fields
  c2Status: string;
  setC2Status: (v: string) => void;
  heightM: string;
  setHeightM: (v: string) => void;
  bearingDeg: string;
  setBearingDeg: (v: string) => void;
  fovDeg: string;
  setFovDeg: (v: string) => void;
  radarIpAddress?: string;
  setRadarIpAddress?: (v: string) => void;
  radarTcpPort?: string;
  setRadarTcpPort?: (v: string) => void;
  // Vehicle fields
  vehicleNumber: string;
  setVehicleNumber: (v: string) => void;
  vehicleSubType: string;
  setVehicleSubType: (v: string) => void;
  vehicleManufacturer: string;
  setVehicleManufacturer: (v: string) => void;
  vehicleModel: string;
  setVehicleModel: (v: string) => void;
  vehicleFuelType: string;
  setVehicleFuelType: (v: string) => void;
  vehicleCrew: string;
  setVehicleCrew: (v: string) => void;
  vehicleMaxSpeed: string;
  setVehicleMaxSpeed: (v: string) => void;
  vehicleImei: string;
  setVehicleImei: (v: string) => void;
  vehicleSim: string;
  setVehicleSim: (v: string) => void;
  // SandBox fields
  sandBoxSiteId: string;
  setSandBoxSiteId: (v: string) => void;
  sandBoxGatewayId: string;
  setSandBoxGatewayId: (v: string) => void;
  sandBoxChannelCount: string;
  setSandBoxChannelCount: (v: string) => void;
  // Light fields
  lightId: string;
  setLightId: (v: string) => void;
  lightSandboxId: string;
  setLightSandboxId: (v: string) => void;
  sandBoxOptions: { id: string; name: string }[];
  // Submission handler
  /** HPM-specific fields (rendered by HpmAssetFields in the page). */
  hpmFields?: React.ReactNode;
  /** APU field-of-view input (ApuFovField, rendered by the page). */
  apuFovField?: React.ReactNode;
  onCreate: () => void;



// Connection Type — Single Access / Dual Access
apuConnectionType: string;
setApuConnectionType: (v: string) => void;

// Connection Mode — COM Port / IP Address
apuConnectionMode: string;
setApuConnectionMode: (v: string) => void;

apuBaudRate: string;
setApuBaudRate: (v: string) => void;

apuComAddress: string;
setApuComAddress: (v: string) => void;

apuIpAddress: string;
setApuIpAddress: (v: string) => void;

apuComPort: string;
setApuComPort: (v: string) => void;

apuPort: string;
setApuPort: (v: string) => void;

// Dual axis only — elevation drive COM port (SERIAL) or TCP port (TCP, same IP as azimuth)
apuElComPort: string;
setApuElComPort: (v: string) => void;
apuElPort: string;
setApuElPort: (v: string) => void;

apuStatus: string;
setApuStatus: (v: string) => void;
}

export default function AddAsset({
  assetType,
  creating,
  fieldErrors,
  clearFieldError,
  name,
  setName,
  icon,
  setIcon,
  color,
  setColor,
  latitude,
  setLatitude,
  longitude,
  setLongitude,
  rangeM,
  setRangeM,
  dfManufacturer,
  setDfManufacturer,
  dfNetworkNodeId,
  setdfNetworkNodeId,
  dfIpv4,
  setIpv4,
  dfPort,
  setdfPort,
  dfModelNumber,
  setDfModelNumber,
  dfSerialNumber,
  setDfSerialNumber,
  dfPlatformClass,
  setDfPlatformClass,
  dfMobilityClass,
  setDfMobilityClass,
  dfMissionDomain,
  setDfMissionDomain,
  dfAntennaArrayType,
  setDfAntennaArrayType,
  dfRfMinMhz,
  setDfRfMinMhz,
  dfRfMaxMhz,
  setDfRfMaxMhz,
  dfSecurityClassification,
  setDfSecurityClassification,
  jammerManufacturer,
  setJammerManufacturer,
  jammerModelNumber,
  setJammerModelNumber,
  jammerSerialNumber,
  setJammerSerialNumber,
  jammerSubtype,
  setJammerSubtype,
  jammerMissionDomain,
  setJammerMissionDomain,
  jammerPlatformType,
  setJammerPlatformType,
  jammerIpAddress,
  setJammerIpAddress,
  jammerPort,
  setJammerPort,
  jammerRfMinMhz,
  setJammerRfMinMhz,
  jammerRfMaxMhz,
  setJammerRfMaxMhz,
  jammerSecurityClassification,
  setJammerSecurityClassification,
  electricFenceIpAddress,
  setElectricFenceIpAddress,
  electricFencePort,
  setElectricFencePort,
  electricFenceFirmware,
  setElectricFenceFirmware,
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
  pidsIpAddress,
  setPidsIpAddress,
  pidsPort,
  setPidsPort,
  pidsUnitId,
  setPidsUnitId,
  pidsExcelFile,
  setPidsExcelFile,
  c2Status,
  setC2Status,
  heightM,
  setHeightM,
  bearingDeg,
  setBearingDeg,
  fovDeg,
  setFovDeg,
  radarIpAddress = "",
  setRadarIpAddress = () => {},
  radarTcpPort = "",
  setRadarTcpPort = () => {},
  vehicleNumber,
  setVehicleNumber,
  vehicleSubType,
  setVehicleSubType,
  vehicleManufacturer,
  setVehicleManufacturer,
  vehicleModel,
  setVehicleModel,
  vehicleFuelType,
  setVehicleFuelType,
  vehicleCrew,
  setVehicleCrew,
  vehicleMaxSpeed,
  setVehicleMaxSpeed,
  vehicleImei,
  setVehicleImei,
  vehicleSim,
  setVehicleSim,
  sandBoxSiteId,
  setSandBoxSiteId,
  sandBoxGatewayId,
  setSandBoxGatewayId,
  sandBoxChannelCount,
  setSandBoxChannelCount,

  lightId,
  setLightId,
  lightSandboxId,
  setLightSandboxId,
  sandBoxOptions = [],

  // APU Configuration fields
  apuConnectionType,
setApuConnectionType,

  apuConnectionMode,
  setApuConnectionMode,
  apuBaudRate,
  setApuBaudRate,
  apuComAddress,
  setApuComAddress,
  apuIpAddress,
  setApuIpAddress,
apuComPort, 
setApuComPort,
  apuPort,
  setApuPort,
  apuElComPort,
  setApuElComPort,
  apuElPort,
  setApuElPort,
  apuStatus,
  setApuStatus,
  hpmFields,
  apuFovField,



  onCreate,

}: AddAssetProps) {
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
const isApuSelected =
  String(assetType ?? "").trim().toUpperCase() === "APU";
  const isDualApu = apuConnectionType === "DUAL";
  const isHpmSelected = assetType === "HPM";

  const inputWithErrorStyle = (field: string): React.CSSProperties => {
    if (fieldErrors[field]) {
      return {
        borderColor: "#ff4d6d",
      };
    }
    return {};
  };

  const FieldError = ({ field }: { field: string }) => {
    const errorVal = fieldErrors[field];
    if (!errorVal) return null;
    return (
      <span
        style={{
          color: theme.colors.danger,
          fontSize: 11,
          marginTop: 2,
          paddingLeft: 4,
        }}
      >
        {errorVal}
      </span>
    );
  };

  const selectStyle = {
    width: "100%",
    padding: "8px 11px",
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
    <div
      style={{
        border: `1px solid ${theme.colors.border}`,
        borderRadius: theme.radius.md,
        background: theme.colors.surfaceAlt,
        padding: theme.spacing.lg,
        display: "grid",
        rowGap: theme.spacing.formFieldGap,
        columnGap: theme.spacing.md,
      }}
    >
      {/* <div style={{ fontSize: 18, fontWeight: 600 }}>Add New Asset</div> */}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
          rowGap: theme.spacing.formFieldGap,
          columnGap: theme.spacing.md,
        }}
      >
        {/* =========================================================
        COMMON FIELDS (NON-RADAR)
        ========================================================= */}
        {!isRadarSelected && (
          <>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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

            <div style={{ display: "flex", flexDirection: "column", gap: 4, gridColumn: "1 / -1" }}>
              <label style={{ fontSize: 11, color: theme.colors.textSecondary, marginLeft: 4 }}>Icon</label>
              <AssetIconPicker value={icon} onChange={setIcon} showLabels={false} />
              <label style={{ fontSize: 11, color: theme.colors.textSecondary, marginLeft: 4, marginTop: 6 }}>Color</label>
              <AssetColorPicker value={color} onChange={setColor} />
            </div>

            {/* An HPM has no location of its own: it sits on the APU chosen below. */}
            {!isHpmSelected && (
              <>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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

                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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
            )}

        {!isSignalAnalyzerSelected && !isPidsSelected && !isElectricFenceSelected && !isVehicleSelected && !isSandBoxSelected && !isLightSelected && !isHpmSelected && (
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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

 {/* STATUS — COMMON FIELD */}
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
      value={isSignalAnalyzerSelected ? signalAnalyzerStatus : isApuSelected ? apuStatus : c2Status}
      onChange={(e) => {
        const setAssetStatus = isSignalAnalyzerSelected ? setSignalAnalyzerStatus : isApuSelected ? setApuStatus : setC2Status;
        setAssetStatus(e.target.value);
      }}
      style={{
        ...selectStyle,
        width: "100%",
        boxSizing: "border-box",
      }}
    >
      <option value="ACTIVE">ACTIVE</option>
      <option value="INACTIVE">INACTIVE</option>
    </select>
  </div>

          </>
        )}

        {/* ============================================================
          // DIRECTION FINDER — Add Asset Configuration
          // ============================================================ */}
        {isDirectionFinderSelected && (
          <>
            <FloatingInput
              label="Manufacturer"
              value={dfManufacturer}
              onChange={(e: any) => setDfManufacturer(e.target.value)}
            />

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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
              onChange={(e: any) => setDfModelNumber(e.target.value)}
            />

            <FloatingInput
              label="Serial Number"
              value={dfSerialNumber}
              onChange={(e: any) => setDfSerialNumber(e.target.value)}
            />

            <FloatingInput
              label="Platform Class"
              value={dfPlatformClass}
              onChange={(e: any) => setDfPlatformClass(e.target.value)}
            />

            <FloatingInput
              label="Mobility Class"
              value={dfMobilityClass}
              onChange={(e: any) => setDfMobilityClass(e.target.value)}
            />

            <FloatingInput
              label="Mission Domain"
              value={dfMissionDomain}
              onChange={(e: any) => setDfMissionDomain(e.target.value)}
            />

            <FloatingInput
              label="Antenna Array Type"
              value={dfAntennaArrayType}
              onChange={(e: any) => setDfAntennaArrayType(e.target.value)}
            />

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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
              onChange={(e: any) => setDfSecurityClassification(e.target.value)}
            />
          </>
        )}

        {/* ============================================================
          // JAMMER — Add Asset Configuration
          // ============================================================ */}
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
              <div key={field.key} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <FloatingInput
                label="Security Classification*"
                value={jammerSecurityClassification}
                onChange={(e: any) => {
                  setJammerSecurityClassification(e.target.value);
                  clearFieldError("jammerSecurityClassification");
                }}
                style={inputWithErrorStyle("jammerSecurityClassification")}
              />
              <FieldError field="jammerSecurityClassification" />
            </div>
          </>
        )}

        {/* ============================================================
          // ELECTRIC FENCE — Add Asset Configuration
          // ============================================================ */}
        {isElectricFenceSelected && (
          <>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <FloatingInput
                label="IP Address*"
                value={electricFenceIpAddress}
                onChange={(e: any) => {
                  setElectricFenceIpAddress(e.target.value);
                  clearFieldError("electricFenceIpAddress");
                }}
                style={inputWithErrorStyle("electricFenceIpAddress")}
              />
              <FieldError field="electricFenceIpAddress" />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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

            <div
              style={{
                position: "relative",
                paddingTop: "14px",
                display: "flex",
                flexDirection: "column",
                width: "100%",
              }}
            >
              <select
                value={electricFenceFirmware}
                onChange={(e) => {
                  setElectricFenceFirmware(e.target.value);
                  clearFieldError("electricFenceFirmware");
                }}
                style={selectStyle}
              >
                <option value="">Select Firmware</option>
                <option value="new">New Firmware</option>
                <option value="old">Old Firmware</option>
              </select>
              <FieldError field="electricFenceFirmware" />
            </div>
          </>
        )}

        {/* ============================================================
          // SIGNAL ANALYZER — Add Asset Configuration
          // ============================================================ */}
        {isSignalAnalyzerSelected && (
          <>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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
          </>
        )}

        {/* ============================================================
          // PIDS NODE — Add Asset Configuration
          // ============================================================ */}
        {isPidsSelected && (
          <>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <FloatingInput
                type="number"
                label="Port*"
                value={pidsPort}
                onChange={(e: any) => {
                  const val = e.target.value;
                  setPidsPort(val);
                  clearFieldError("pidsPort");
                  const num = Number(val);
                  if (Number.isInteger(num) && num >= 850 && num <= 859) {
                    setPidsUnitId(String(num - 849));
                    clearFieldError("pidsUnitId");
                  }
                }}
                style={inputWithErrorStyle("pidsPort")}
              />
              <FieldError field="pidsPort" />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <FloatingInput
                type="number"
                label="Unit ID (1-10)*"
                value={pidsUnitId}
                onChange={(e: any) => {
                  const val = e.target.value;
                  setPidsUnitId(val);
                  clearFieldError("pidsUnitId");
                  const num = Number(val);
                  if (Number.isInteger(num) && num >= 1 && num <= 10) {
                    setPidsPort(String(849 + num));
                    clearFieldError("pidsPort");
                  }
                }}
                style={inputWithErrorStyle("pidsUnitId")}
              />
              <FieldError field="pidsUnitId" />
            </div>

            {/* <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <label
                  style={{
                    fontSize: 12,
                    color: fieldErrors.pidsExcelFile ? "#ff4d6d" : theme.colors.textSecondary,
                    marginLeft: 12,
                  }}
                >
                  Map Configuration (Excel)*
                </label>
                <input
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      setPidsExcelFile(e.target.files[0]);
                      clearFieldError("pidsExcelFile");
                    }
                  }}
                  style={{
                    padding: "8px 12px",
                    border: `1px solid ${fieldErrors.pidsExcelFile ? "#ff4d6d" : theme.colors.border}`,
                    borderRadius: theme.radius.sm,
                    background: theme.colors.surface,
                    color: theme.colors.textPrimary,
                  }}
                />
                <FieldError field="pidsExcelFile" />
              </div> */}
          </>
        )}





        {/* ============================================================
              APU — Add Asset Configuration
          ============================================================ */}




{/* HPM — Add Asset Configuration (its own asset type, separate from the jammer) */}
{isHpmSelected && hpmFields}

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
        value={apuConnectionType}
        onChange={(e) => setApuConnectionType(e.target.value)}
        style={selectStyle}
      >
        <option value="">Select Connection Type</option>
        <option value="SINGLE">Single Axis</option>
        <option value="DUAL">Dual Axis (Azimuth + Elevation)</option>
      </select>
    </div>

    {/* Connection Mode — Optional */}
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
        value={apuConnectionMode}
        onChange={(e) => {
          const mode = e.target.value;
          setApuConnectionMode(mode);

          if (mode === "SERIAL") {
            setApuIpAddress("");
            setApuPort("");
            setApuElPort("");
          } else if (mode === "TCP") {
            // Baud rate and slave id stay available for network APUs.
            setApuComPort("");
            setApuElComPort("");
          } else {
            setApuComPort("");
            setApuElComPort("");
            setApuBaudRate("");
            setApuComAddress("");
            setApuIpAddress("");
            setApuPort("");
            setApuElPort("");
          }
        }}
        style={selectStyle}
      >
        <option value="">Select Connection Mode (Optional)</option>
        <option value="SERIAL">COM Port</option>
        <option value="TCP">IP Address</option>
      </select>
    </div>

    {/* Serial Connection Fields — Optional */}
    {apuConnectionMode === "SERIAL" && (
      <>
        {/* COM Port Detection */}
        {isDualApu && (
          <label style={{ fontSize: 12, color: theme.colors.textSecondary }}>
            Azimuth Drive COM Port
          </label>
        )}
        <ComPortSelector
          value={apuComPort}
          onChange={(val) => {
            setApuComPort(val);
            clearFieldError("apuComPort");
          }}
          onClearError={() => clearFieldError("apuComPort")}
        />

        {isDualApu && (
          <>
            <label style={{ fontSize: 12, color: theme.colors.textSecondary }}>
              Elevation Drive COM Port
            </label>
            <ComPortSelector
              value={apuElComPort}
              onChange={(val) => {
                setApuElComPort(val);
                clearFieldError("apuElComPort");
              }}
              onClearError={() => clearFieldError("apuElComPort")}
            />
            <FieldError field="apuElComPort" />
          </>
        )}

        {/* Baud Rate */}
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
            value={apuBaudRate}
            onChange={(e) => setApuBaudRate(e.target.value)}
            style={selectStyle}
          >
            <option value="">Select Baud Rate (Optional)</option>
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

        {/* COM Address / Slave ID (single axis only) */}
        {!isDualApu && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 4,
            minWidth: 0,
          }}
        >
          <FloatingInput
            type="number"
            label="COM Address / Slave ID (APU default: 32)"
            value={apuComAddress}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              setApuComAddress(e.target.value)
            }
          />
        </div>
        )}
      </>
    )}

    {/* TCP / IP Connection Fields — Optional */}
    {apuConnectionMode === "TCP" && (
      <>
        {/* IP Address */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 4,
            minWidth: 0,
          }}
        >
          <FloatingInput
            label="IP Address (Optional)"
            value={apuIpAddress}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              setApuIpAddress(e.target.value)
            }
          />
        </div>

        {/* TCP Port */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 4,
            minWidth: 0,
          }}
        >
          <FloatingInput
            type="number"
            label={isDualApu ? "Azimuth Port" : "Port"}
            value={apuPort}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              setApuPort(e.target.value)
            }
          />
        </div>

        {/* Elevation drive TCP port — dual axis only */}
        {isDualApu && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 4,
              minWidth: 0,
            }}
          >
            <FloatingInput
              type="number"
              label="Elevation Port"
              value={apuElPort}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                setApuElPort(e.target.value);
                clearFieldError("apuElPort");
              }}
            />
            <FieldError field="apuElPort" />
          </div>
        )}

        {/* Baud Rate — for serial-to-Ethernet converters (optional) */}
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
            value={apuBaudRate}
            onChange={(e) => setApuBaudRate(e.target.value)}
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

        {/* COM Address / Slave ID (single axis only) */}
        {!isDualApu && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 4,
              minWidth: 0,
            }}
          >
            <FloatingInput
              type="number"
              label="COM Address / Slave ID (APU default: 32)"
              value={apuComAddress}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setApuComAddress(e.target.value)
              }
            />
          </div>
        )}
      </>
    )}

  
  </>
)}






        {/* ============================================================
          // C2 NODE — Add Asset Configuration
          // ============================================================ */}
        {isC2Selected && (
          <>
          

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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

        {/* ============================================================
          // RADAR — Add Asset Configuration
          // ============================================================ */}
        {isRadarSelected && (
          <>
       

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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

        {/* ============================================================
          // VEHICLE — Add Asset Configuration
          // ============================================================ */}
        {isVehicleSelected && (
          <>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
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

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <label style={{ fontSize: 11, color: "inherit" }}>Vehicle Sub-Type</label>
              <select
                value={vehicleSubType}
                onChange={(e) => setVehicleSubType(e.target.value)}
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
              onChange={(e: any) => setVehicleManufacturer(e.target.value)}
            />

            <FloatingInput
              label="Model"
              value={vehicleModel}
              onChange={(e: any) => setVehicleModel(e.target.value)}
            />

            <FloatingInput
              label="Fuel Type"
              value={vehicleFuelType}
              onChange={(e: any) => setVehicleFuelType(e.target.value)}
            />

            <FloatingInput
              type="number"
              label="Crew Capacity"
              value={vehicleCrew}
              onChange={(e: any) => setVehicleCrew(e.target.value)}
            />

            <FloatingInput
              type="number"
              label="Max Speed (km/h)"
              value={vehicleMaxSpeed}
              onChange={(e: any) => setVehicleMaxSpeed(e.target.value)}
            />

            <FloatingInput
              label="IMEI Number"
              value={vehicleImei}
              onChange={(e: any) => setVehicleImei(e.target.value)}
            />

            <FloatingInput
              label="SIM Number"
              value={vehicleSim}
              onChange={(e: any) => setVehicleSim(e.target.value)}
            />
          </>
        )}

        {/* {isSandBoxSelected && (
            <>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <FloatingInput
                  label="IP Address*"
                  value={sandBoxIpAddress}
                  onChange={(e: any) => {
                    setSandBoxIpAddress(e.target.value);
                    clearFieldError("sandBoxIpAddress");
                  }}
                  style={inputWithErrorStyle("sandBoxIpAddress")}
                />
                <FieldError field="sandBoxIpAddress" />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <FloatingInput
                  type="number"
                  label="Port*"
                  value={sandBoxPort}
                  onChange={(e: any) => {
                    setSandBoxPort(e.target.value);
                    clearFieldError("sandBoxPort");
                  }}
                  style={inputWithErrorStyle("sandBoxPort")}
                />
                <FieldError field="sandBoxPort" />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <FloatingInput
                  type="number"
                  label="Channel Count*"
                  value={sandBoxChannelCount}
                  onChange={(e: any) => {
                    setSandBoxChannelCount(e.target.value);
                    clearFieldError("sandBoxChannelCount");
                  }}
                  style={inputWithErrorStyle("sandBoxChannelCount")}
                />
                <FieldError field="sandBoxChannelCount" />
              </div>
            </>
          )} */}

        {isSandBoxSelected && (
          <>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <FloatingInput
                label="Site ID*"
                value={sandBoxSiteId}
                onChange={(e: any) => {
                  setSandBoxSiteId(e.target.value);
                  clearFieldError("sandBoxSiteId");
                }}
                style={inputWithErrorStyle("sandBoxSiteId")}
              />
              <FieldError field="sandBoxSiteId" />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <FloatingInput
                label="Gateway ID*"
                value={sandBoxGatewayId}
                onChange={(e: any) => {
                  setSandBoxGatewayId(e.target.value);
                  clearFieldError("sandBoxGatewayId");
                }}
                style={inputWithErrorStyle("sandBoxGatewayId")}
              />
              <FieldError field="sandBoxGatewayId" />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <FloatingInput
                type="number"
                label="Channel Count*"
                value={sandBoxChannelCount}
                onChange={(e: any) => {
                  setSandBoxChannelCount(e.target.value);
                  clearFieldError("sandBoxChannelCount");
                }}
                style={inputWithErrorStyle("sandBoxChannelCount")}
              />
              <FieldError field="sandBoxChannelCount" />
            </div>
          </>
        )}

        {/* {isLightSelected && (
            <>
              {sandBoxOptions.length === 0 ? ( */}
        {isLightSelected && (
          <>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <FloatingInput
                label="Light ID*"
                value={lightId}
                onChange={(e: any) => {
                  setLightId(e.target.value);
                  clearFieldError("lightId");
                }}
                style={inputWithErrorStyle("lightId")}
              />
              <FieldError field="lightId" />
            </div>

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
                No Sand Box asset found. Please add at least one Sand Box asset before adding a Light.
              </div>
            ) : (
              <div
                style={{
                  position: "relative",
                  paddingTop: "14px",
                  display: "flex",
                  flexDirection: "column",
                  width: "100%",
                }}
              >
                <select
                  value={lightSandboxId}
                  onChange={(e) => {
                    setLightSandboxId(e.target.value);
                    clearFieldError("lightSandboxId");
                  }}
                  style={{ ...selectStyle, ...inputWithErrorStyle("lightSandboxId") }}
                >
                  <option value="">Select Sandbox</option>
                  {sandBoxOptions.map((sb) => (
                    <option key={sb.id} value={sb.id}>
                      {sb.name}
                    </option>
                  ))}
                </select>
                <FieldError field="lightSandboxId" />
              </div>
            )}
          </>
        )}
      </div>

     <button
  type="button"
  onClick={() => {
    console.log("Add Asset button clicked");
    console.log("Asset type:", assetType);
    console.log("Creating:", creating);
    onCreate();
  }}
  disabled={creating}
  style={{
    position: "relative",
    zIndex: 10,
    width: "fit-content",
    cursor: creating ? "not-allowed" : "pointer",
    border: "none",
    padding: "10px 18px",
    borderRadius: 14,
    fontWeight: 700,
    color: "#ffffff",
    transition: "all .3s ease",
    opacity: creating ? 0.7 : 1,
    marginTop: theme.spacing.md,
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
  );
}
