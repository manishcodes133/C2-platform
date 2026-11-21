import React from "react";
import AssetAppearanceCells from "./AssetAppearanceCells";
import { Pencil, Trash2, Loader2 } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import { type AssetRecord, type JammerProfileRecord } from "../../../api/assets";
import { type DirectionFinderProfileRecord } from "../../../api/directionFinders";
import { type VehicleListRecord } from "../../../api/vehicles";
import { type ElectricFenceProfileRecord } from "../../../api/electricFences";
import { type AssetTypeOption } from "../assetsManagementUtils";

interface AssetTableProps {
  filteredAssets: AssetRecord[];

  assetType: AssetTypeOption;

  loading: boolean;

  deletingAssetId: string | null;

  selectedFenceAssetId: string | null;
  onSelectFenceAsset: (assetId: string) => void;

  // onSelectPidsAsset: (id: string) => void;

  // selectedPidsAssetId: string | null;
  directionFinderProfileByAssetId: Record<
    string,
    DirectionFinderProfileRecord
  >;

  jammerProfileByAssetId: Record<string, JammerProfileRecord>;

  vehicleProfileByAssetId: Record<string, VehicleListRecord>;

  electricFenceProfileByAssetId: Record<
    string,
    ElectricFenceProfileRecord
  >;

  sandBoxProfileByAssetId: Record<
    string,
    {
      ip_address?: string;
      port?: number;
      channel_count?: number;
      site_id?: string;
      gateway_id?: string;
    }
  >;
  lightProfileByAssetId: Record<
    string,
    {
      light_id?: string;
      sandbox_asset_id?: string;
      sandbox_name?: string;
    }
  >;

  onStartEdit: (asset: AssetRecord) => void;

  onDeleteAsset: (assetId: string, assetName: string) => void;

  selectedPidsAssetId?: string | null;
  onSelectPidsAsset: (assetId: string) => void;
  onFlyToLocation?: (
    latitude: number,
    longitude: number,
    assetName: string
  ) => void;
  /** APU asset id -> name, used to show which APU an HPM is mounted on. */
  apuNameById?: Record<string, string>;
}

export default function AssetTable({
  filteredAssets,
  assetType,
  loading,
  deletingAssetId,
  selectedFenceAssetId,
  selectedPidsAssetId,
  directionFinderProfileByAssetId,
  jammerProfileByAssetId,
  vehicleProfileByAssetId,
  electricFenceProfileByAssetId,
  sandBoxProfileByAssetId = {},
  lightProfileByAssetId = {},
  apuNameById = {},
  // selectedPidsAssetId,
  onSelectPidsAsset,
  onStartEdit,
  onDeleteAsset,
  onSelectFenceAsset,
  // onSelectPidsAsset,
}: AssetTableProps) {
  const { theme } = useTheme();

  const isDirectionFinderSelected = assetType === "DIRECTION_FINDER";
  const isJammerSelected = assetType === "JAMMER";
  const isVehicleSelected = assetType === "VEHICLE";
  const isRadarSelected = assetType === "RADAR";
  const isSignalAnalyzerSelected = assetType === "SIGNAL_ANALYZER";
  const isElectricFenceSelected = assetType === "ELECTRIC_FENCE";
  const isPidsSelected = assetType === "PIDS_NODE";
  const isSandBoxSelected = assetType === "SAND_BOX";
  const isLightSelected = assetType === "LIGHT";
  const isApuSelected = assetType === "APU";
  const isHpmSelected = assetType === "HPM";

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

  return (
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
          style={{
            width: "100%",
            borderCollapse: "collapse",
            minWidth: "1100px",
          }}
        >
          <thead style={{ background: theme.colors.surface }}>
            <tr>
              <th style={thStyle(theme)}>Name</th>
              <th style={thStyle(theme)}>Icon</th>
              <th style={thStyle(theme)}>Color</th>
              {/* An HPM has no location of its own: it sits on its APU. */}
              {!isHpmSelected && (
                <>
                  <th style={thStyle(theme)}>Lat</th>
                  <th style={thStyle(theme)}>Long</th>
                </>
              )}

              {isHpmSelected && (
                <>
                  <th style={thStyle(theme)}>Mounted on APU</th>
                  <th style={thStyle(theme)}>IP Address</th>
                  <th style={thStyle(theme)}>Port</th>
                  <th style={thStyle(theme)}>Status</th>
                </>
              )}

              {!isApuSelected &&
                !isHpmSelected &&
                !isSignalAnalyzerSelected &&
                !isElectricFenceSelected &&
                !isPidsSelected &&
                !isVehicleSelected &&
                !isSandBoxSelected &&
                !isLightSelected && (
                  <th style={thStyle(theme)}>Circle Range (km)</th>
                )}

              {isPidsSelected && (
                <>
                  <th style={thStyle(theme)}>IP Address</th>
                  <th style={thStyle(theme)}>Port</th>
                </>
              )}

              {isApuSelected && (
                <>
                  <th style={thStyle(theme)}>Connection Mode</th>
                  <th style={thStyle(theme)}>Baud Rate</th>
                  <th style={thStyle(theme)}>COM Address</th>
                  <th style={thStyle(theme)}>IP Address</th>
                  <th style={thStyle(theme)}>Port</th>
                  <th style={thStyle(theme)}>Access Type</th>
                  <th style={thStyle(theme)}>Status</th>
                </>
              )}

  {isDirectionFinderSelected ? (
    <>
      <th style={thStyle(theme)}>Manufacturer</th>
      <th style={thStyle(theme)}>Model</th>
      <th style={thStyle(theme)}>Serial</th>
      <th style={thStyle(theme)}>Mission Domain</th>
      <th style={thStyle(theme)}>Network Node ID</th>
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
      <th style={thStyle(theme)}>Vehicle Number</th>
      <th style={thStyle(theme)}>Vehicle Subtype</th>
      <th style={thStyle(theme)}>Manufacturer</th>
      <th style={thStyle(theme)}>Model</th>
      <th style={thStyle(theme)}>Fuel Type</th>
      <th style={thStyle(theme)}>Crew Capacity</th>
      <th style={thStyle(theme)}>Max Speed</th>
      <th style={thStyle(theme)}>IMEI Number</th>
      <th style={thStyle(theme)}>SIM Number</th>
    </>
  ) : isSignalAnalyzerSelected ? (
    <>
      <th style={thStyle(theme)}>IP Address</th>
      <th style={thStyle(theme)}>Port</th>
    </>
  ) : isSandBoxSelected ? (
    <>
      <th style={thStyle(theme)}>Site ID</th>
      <th style={thStyle(theme)}>Gateway ID</th>
      <th style={thStyle(theme)}>Channel Count</th>
    </>
  ) : isLightSelected ? (
    <>
      <th style={thStyle(theme)}>Light ID</th>
      <th style={thStyle(theme)}>Sandbox</th>
    </>
  ) : !isPidsSelected &&
    !isVehicleSelected &&
    !isElectricFenceSelected &&
    !isSandBoxSelected &&
    !isLightSelected &&
    !isHpmSelected &&
    !isApuSelected ? (
    <>
      <th style={thStyle(theme)}>Status</th>
      <th style={thStyle(theme)}>Height</th>
      <th style={thStyle(theme)}>Bearing</th>
      <th style={thStyle(theme)}>FOV</th>
      {isRadarSelected && (
        <>
          <th style={thStyle(theme)}>IP Address</th>
          <th style={thStyle(theme)}>TCP Port</th>
          <th style={thStyle(theme)}>TCP Status</th>
        </>
      )}
    </>
  ) : null}

              <th style={thStyle(theme)}>Actions</th>
            </tr>
          </thead>

          <tbody>
            {filteredAssets.map((asset) => {
              const apu = asset as any;

              const apuProfile =
                apu.apu_profile ??
                apu.apuProfile ??
                apu.apu ??
                {};

              // The APU connection is stored on the asset row itself: ip_address/port for
              // network units, device_code (COM port) for serial ones; baud rate lives in
              // signal_source and the slave id in operator_id.
              const apuDeviceCode = String(apu.device_code ?? "").trim();
              const apuIsSerial =
                apuDeviceCode !== "" && apuDeviceCode.toUpperCase() !== "TCP";
              const apuIsNetwork = String(apu.ip_address ?? "").trim() !== "";
              const apuModeLabel =
                apu.connection_mode ??
                apu.apu_connection_mode ??
                apuProfile.connection_mode ??
                (apuIsNetwork ? "IP Address" : apuIsSerial ? "COM Port" : "-");

              const accessType = String(
                apu.connection_type ??
                apu.apu_connection_type ??
                apu.apuConnectionType ??
                apuProfile.connection_type ??
                ""
              )
                .trim()
                .toUpperCase();

              return (
                <tr
                  key={asset.id}
                  onClick={
                    isElectricFenceSelected
                      ? () => onSelectFenceAsset(asset.id)
                      : isPidsSelected
                        ? () => onSelectPidsAsset(asset.id)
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
                  {/* Common columns */}
                  <td style={tdStyle(theme)}>{asset.name}</td>

                  <AssetAppearanceCells asset={asset} />

                  {!isHpmSelected && (
                    <>
                      <td style={tdStyle(theme)}>{asset.latitude ?? "-"}</td>
                      <td style={tdStyle(theme)}>{asset.longitude ?? "-"}</td>
                    </>
                  )}

                  {/* HPM: the APU it is mounted on, its Modbus/TCP address, status */}
                  {isHpmSelected && (
                    <>
                      <td style={tdStyle(theme)}>
                        {(asset.signal_source && apuNameById[asset.signal_source]) || "- (APU removed?)"}
                      </td>
                      <td style={tdStyle(theme)}>{asset.ip_address ?? "-"}</td>
                      <td style={tdStyle(theme)}>{asset.port ?? "-"}</td>
                      <td style={tdStyle(theme)}>{asset.status ?? "-"}</td>
                    </>
                  )}

                  {/* Circle Range — must match the header condition */}
                  {!isApuSelected &&
                    !isHpmSelected &&
                    !isSignalAnalyzerSelected &&
                    !isElectricFenceSelected &&
                    !isPidsSelected &&
                    !isVehicleSelected &&
                    !isSandBoxSelected &&
                    !isLightSelected && (
                      <td style={tdStyle(theme)}>
                        {asset.range_m != null && asset.range_m > 0
                          ? (asset.range_m / 1000).toFixed(2)
                          : "-"}
                      </td>
                    )}

                  {/* PIDS */}
                  {isPidsSelected && (
                    <>
                      <td style={tdStyle(theme)}>
                        {(asset as any).ip_address ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {(asset as any).port ?? "-"}
                      </td>
                    </>
                  )}

                  {/* APU */}
                  {isApuSelected && (
                    <>
                      <td style={tdStyle(theme)}>
                        {apuModeLabel}
                      </td>

                      <td style={tdStyle(theme)}>
                        {apu.baud_rate ??
                          apu.apu_baud_rate ??
                          apuProfile.baud_rate ??
                          (/^\d+$/.test(String(apu.signal_source ?? "").trim())
                            ? apu.signal_source
                            : null) ??
                          "-"}
                      </td>

                      <td style={tdStyle(theme)}>
                        {apu.com_address ??
                          apu.apu_com_address ??
                          apuProfile.com_address ??
                          apu.operator_id ??
                          "-"}
                      </td>

                      <td style={tdStyle(theme)}>
                        {apu.ip_address ??
                          apu.apu_ip_address ??
                          apuProfile.ip_address ??
                          "-"}
                      </td>

                      <td style={tdStyle(theme)}>
                        {apu.port ??
                          apu.apu_port ??
                          apuProfile.port ??
                          "-"}
                      </td>

                      <td style={tdStyle(theme)}>
                        {accessType === "SINGLE"
                          ? "Single Access"
                          : accessType === "DUAL"
                            ? "Dual Access"
                            : "-"}
                      </td>

                      <td style={tdStyle(theme)}>
                        {apu.status ?? "-"}
                      </td>
                    </>
                  )}

                  {/* Direction Finder */}
                  {isDirectionFinderSelected && (
                    <>
                      <td style={tdStyle(theme)}>
                        {directionFinderProfileByAssetId[asset.id]?.manufacturer ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {directionFinderProfileByAssetId[asset.id]?.model_number ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {directionFinderProfileByAssetId[asset.id]?.serial_number ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {directionFinderProfileByAssetId[asset.id]?.mission_domain ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {directionFinderProfileByAssetId[asset.id]?.network_node_id ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {directionFinderProfileByAssetId[asset.id]?.primary_ipv4 ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {directionFinderProfileByAssetId[asset.id]?.port ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {directionFinderProfileByAssetId[asset.id]?.rf_min_mhz ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {directionFinderProfileByAssetId[asset.id]?.rf_max_mhz ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {directionFinderProfileByAssetId[asset.id]?.security_classification ?? "-"}
                      </td>
                    </>
                  )}

                  {/* Jammer */}
                  {isJammerSelected && (
                    <>
                      <td style={tdStyle(theme)}>
                        {jammerProfileByAssetId[asset.id]?.manufacturer ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {jammerProfileByAssetId[asset.id]?.model_number ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {jammerProfileByAssetId[asset.id]?.serial_number ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {jammerProfileByAssetId[asset.id]?.jammer_subtype ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {jammerProfileByAssetId[asset.id]?.ip_address ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {jammerProfileByAssetId[asset.id]?.port ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {jammerProfileByAssetId[asset.id]?.rf_coverage_min_mhz ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {jammerProfileByAssetId[asset.id]?.rf_coverage_max_mhz ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {jammerProfileByAssetId[asset.id]?.security_classification ?? "-"}
                      </td>
                    </>
                  )}

                  {/* Vehicle */}
                  {isVehicleSelected && (
                    <>
                      <td style={tdStyle(theme)}>
                        {vehicleProfileByAssetId[asset.id]?.vehicle_number ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {vehicleProfileByAssetId[asset.id]?.vehicle_sub_type ?? "-"}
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

                  {/* Electric Fence */}
                  {isElectricFenceSelected && (
                    <>
                      <td style={tdStyle(theme)}>
                        {electricFenceProfileByAssetId[asset.id]?.ip_address ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {electricFenceProfileByAssetId[asset.id]?.port ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {electricFenceProfileByAssetId[asset.id]?.firmware_version ?? "-"}
                      </td>
                    </>
                  )}

                  {/* Signal Analyzer */}
                  {isSignalAnalyzerSelected && (
                    <>
                      <td style={tdStyle(theme)}>
                        {(asset as any).ip_address ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {(asset as any).port ?? "-"}
                      </td>
                    </>
                  )}

                  {/* Sand Box */}
                  {isSandBoxSelected && (
                    <>
                      <td style={tdStyle(theme)}>
                        {sandBoxProfileByAssetId[asset.id]?.site_id ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {sandBoxProfileByAssetId[asset.id]?.gateway_id ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {sandBoxProfileByAssetId[asset.id]?.channel_count ?? "-"}
                      </td>
                    </>
                  )}

                  {/* Light */}
                  {isLightSelected && (
                    <>
                      <td style={tdStyle(theme)}>
                        {lightProfileByAssetId[asset.id]?.light_id ?? "-"}
                      </td>
                      <td style={tdStyle(theme)}>
                        {lightProfileByAssetId[asset.id]?.sandbox_name ?? "-"}
                      </td>
                    </>
                  )}

                  {/* Generic C2 / Radar / other generic asset columns */}
                  {!isApuSelected &&
                    !isHpmSelected &&
                    !isPidsSelected &&
                    !isVehicleSelected &&
                    !isElectricFenceSelected &&
                    !isSignalAnalyzerSelected &&
                    !isSandBoxSelected &&
                    !isLightSelected &&
                    !isDirectionFinderSelected &&
                    !isJammerSelected && (
                      <>
                        <td style={tdStyle(theme)}>
                          {asset.status ?? "-"}
                        </td>
                        <td style={tdStyle(theme)}>
                          {(asset as any).height_m ?? "-"}
                        </td>
                        <td style={tdStyle(theme)}>
                          {(asset as any).bearing_deg ?? "-"}
                        </td>
                        <td style={tdStyle(theme)}>
                          {(asset as any).fov_deg ?? "-"}
                        </td>
                        {isRadarSelected && (
                          <>
                            <td style={tdStyle(theme)}>
                              {asset.ip_address || "-"}
                            </td>
                            <td style={tdStyle(theme)}>
                              {(asset as any).tcp_port ?? "-"}
                            </td>
                            <td style={tdStyle(theme)}>
                              {asset.connection_status || "DISCONNECTED"}
                            </td>
                          </>
                        )}
                      </>
                    )}

                  {/* Actions */}
                  <td style={tdStyle(theme)}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                      }}
                    >
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onStartEdit(asset);
                        }}
                        title="Edit Asset"
                        aria-label={`Edit ${asset.name}`}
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
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onDeleteAsset(asset.id, asset.name);
                        }}
                        title="Delete Asset"
                        aria-label={`Delete ${asset.name}`}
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
              );
            })}

            {filteredAssets.length === 0 && !loading && (
              <tr>
                <td
                  colSpan={20}
                  style={{
                    padding: 20,
                    textAlign: "center",
                    color: theme.colors.textSecondary,
                  }}
                >
                  No assets found
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

    </div>
  );
}
