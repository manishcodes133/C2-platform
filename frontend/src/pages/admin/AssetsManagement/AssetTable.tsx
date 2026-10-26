import React from "react";
// import AssetAppearanceCells from './AssetAppearanceCells';
import { Pencil, Trash2, Loader2 } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import { type AssetRecord, type JammerProfileRecord } from "../../../api/assets";
import { type DirectionFinderProfileRecord } from "../../../api/directionFinders";
import { type VehicleListRecord } from "../../../api/vehicles";
import { type ElectricFenceProfileRecord } from "../../../api/electricFences";
import { type AssetTypeOption } from "../assetsManagementUtils";
import { getRawIconSvg } from "../../../components/assetIconRegistry";
import { DEFAULT_ASSET_COLOR } from "../../../components/mapViewConfig";

interface AssetTableProps {
  filteredAssets: AssetRecord[];

  assetType: AssetTypeOption;

  loading: boolean;

  deletingAssetId: string | null;

  selectedFenceAssetId: string | null;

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
  onSelectPidsAsset?: (assetId: string) => void;
  onFlyToLocation?: (
    latitude: number,
    longitude: number,
    assetName: string
  ) => void;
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
  const isC2Selected = assetType === "C2_NODE";
  const isVehicleSelected = assetType === "VEHICLE";
  const isRadarSelected = assetType === "RADAR";
  const isSignalAnalyzerSelected = assetType === "SIGNAL_ANALYZER";
  const isElectricFenceSelected = assetType === "ELECTRIC_FENCE";
  const isPidsSelected = assetType === "PIDS_NODE";
  const isSandBoxSelected = assetType === "SAND_BOX";
  const isLightSelected = assetType === "LIGHT";
  const isApuSelected = assetType === "APU";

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
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead style={{ background: theme.colors.surface }}>
            
<tr>
  <th style={thStyle(theme)}>Name</th>
  <th style={thStyle(theme)}>Icon</th>
  <th style={thStyle(theme)}>Color</th>
  <th style={thStyle(theme)}>Lat</th>
  <th style={thStyle(theme)}>Long</th>

  {!isApuSelected &&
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
      <th style={thStyle(theme)}>COM Port</th>
      <th style={thStyle(theme)}>Baud Rate</th>
      <th style={thStyle(theme)}>Address</th>
      <th style={thStyle(theme)}>IP Address</th>
      <th style={thStyle(theme)}>Port</th>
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
            {filteredAssets.map((asset) => (
              <tr
                key={asset.id}
                onClick={
                  isElectricFenceSelected
                    ? () => onSelectFenceAsset(asset.id)
                    : isPidsSelected
                      ? () => onSelectPidsAsset?.(asset.id)
                      : undefined
                }
                style={{
                  borderTop: `1px solid ${theme.colors.border}`,
                  cursor: isElectricFenceSelected ? "pointer" : "default",
                  background:
                    (isElectricFenceSelected && selectedFenceAssetId === asset.id) ||
                      (isPidsSelected && selectedPidsAssetId === asset.id)
                      ? "rgba(17,193,202,0.10)"
                      : "transparent",
                }}
              >
                <td style={tdStyle(theme)}>{asset.name}</td>
                <td style={tdStyle(theme)}>
                  {(asset as any).icon && getRawIconSvg((asset as any).icon) ? (
                    <div
                      style={{ width: 28, height: 28 }}
                      title={(asset as any).icon.replace(/_/g, " ")}
                      dangerouslySetInnerHTML={{
                        __html: (getRawIconSvg((asset as any).icon) as string)
                          .replace(/\{\{COLOR\}\}/g, theme.colors.textPrimary)
                          .replace(/\{\{GLOW_COLOR\}\}/g, "#00f5d4")
                          .replace(/\{\{OPACITY\}\}/g, "1"),
                      }}
                    />
                  ) : (
                    "-"
                  )}
                </td>
                {/* <td style={tdStyle(theme)}>-</td> */}
                <td style={tdStyle(theme)}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 4,
                        flexShrink: 0,
                        background: (asset as any).color || DEFAULT_ASSET_COLOR,
                        border: `1px solid ${theme.colors.border}`,
                      }}
                    />
                    {/* <span style={{ fontSize: 12, color: theme.colors.textSecondary }}>
                      {(asset as any).color || "Default"}
                    </span> */}
                  </div>
                </td>
                
                {/* <AssetAppearanceCells asset={asset} /> */}
                <td style={tdStyle(theme)}>{asset.latitude}</td>
                <td style={tdStyle(theme)}>{asset.longitude}</td>
                {!isSignalAnalyzerSelected && !isElectricFenceSelected && !isPidsSelected && !isVehicleSelected && !isSandBoxSelected && !isLightSelected && (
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
                  </>
                )}

                {/* AUP */}
             
{isApuSelected && (
  <>
    <td style={tdStyle(theme)}>
      {(asset as any).device_code || (asset as any).com_port || (asset as any).connection_mode || "-"}
    </td>
    <td style={tdStyle(theme)}>
      {(asset as any).signal_source || (asset as any).baud_rate || "-"}
    </td>
    <td style={tdStyle(theme)}>
      {(asset as any).operator_id !== undefined && (asset as any).operator_id !== null
        ? String((asset as any).operator_id)
        : ((asset as any).com_address ?? "-")}
    </td>
    <td style={tdStyle(theme)}>
      {(asset as any).ip_address ?? "-"}
    </td>
    <td style={tdStyle(theme)}>
      {(asset as any).port ?? "-"}
    </td>
    <td style={tdStyle(theme)}>
      {(asset as any).status ?? "-"}
    </td>
  </>
)}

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

                {isSignalAnalyzerSelected && (
                  <>
                    {/* ============================================================
                    // SIGNAL ANALYZER — Table Configuration
                    // ============================================================ */}
                    <td style={tdStyle(theme)}>
                      {(asset as any).ip_address ?? "-"}
                    </td>
                    <td style={tdStyle(theme)}>{(asset as any).port ?? "-"}</td>
                  </>
                )}

                {/* {isSandBoxSelected && (
                  <>
                    <td style={tdStyle(theme)}>
                      {sandBoxProfileByAssetId[asset.id]?.ip_address ?? "-"}
                    </td>
                    <td style={tdStyle(theme)}>
                      {sandBoxProfileByAssetId[asset.id]?.port ?? "-"}
                    </td> */}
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

                {/* {isLightSelected && (
                  <>
                    <td style={tdStyle(theme)}>
                      {lightProfileByAssetId[asset.id]?.sandbox_name ?? "-"}
                    </td>
                  </>
                )} */}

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

                {(isC2Selected || isRadarSelected) && (
                  <>
                    <td style={tdStyle(theme)}>{asset.status ?? "-"}</td>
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
                          <span
                            style={{
                              padding: "3px 8px",
                              borderRadius: 4,
                              fontSize: 11,
                              fontWeight: 600,
                              letterSpacing: "0.5px",
                              backgroundColor:
                                asset.connection_status === "CONNECTED"
                                  ? "rgba(34, 197, 94, 0.15)"
                                  : asset.connection_status === "RECONNECTING"
                                  ? "rgba(234, 179, 8, 0.15)"
                                  : "rgba(239, 68, 68, 0.15)",
                              color:
                                asset.connection_status === "CONNECTED"
                                  ? "#22c55e"
                                  : asset.connection_status === "RECONNECTING"
                                  ? "#eab308"
                                  : "#ef4444",
                            }}
                          >
                            {asset.connection_status || "DISCONNECTED"}
                          </span>
                        </td>
                      </>
                    )}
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
                      onClick={() => onStartEdit(asset)}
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
                      onClick={() => onDeleteAsset(asset.id, asset.name)}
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
                <td colSpan={20} style={{ padding: 20, textAlign: "center" }}>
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
