import React, { useEffect } from "react";
import { X, Building2, Layers, Cpu, MapPin } from "lucide-react";
import { useTheme } from "../../context/ThemeContext";

export interface BuildingDevice {
  id: number | string;
  name: string;
  status: "active" | "inactive" | string;
  type?: string;
}

export interface BuildingFloor {
  id: number | string;
  floor_number: number;
  floor_name: string;
  devices: BuildingDevice[];
}

export interface BuildingData {
  id: number | string;
  name: string;
  coordinates?: [number, number] | [number, number][];
  floors: BuildingFloor[];
}

interface BuildingFloorsModalProps {
  isOpen: boolean;
  onClose: () => void;
  building: BuildingData | any | null;
}

export const BuildingFloorsModal: React.FC<BuildingFloorsModalProps> = ({
  isOpen,
  onClose,
  building,
}) => {
  const { theme, mode } = useTheme();
  const isDark = mode === "dark";

  // Handle ESC key press
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    if (isOpen) {
      window.addEventListener("keydown", handleKeyDown);
    }
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !building) return null;

  // Normalize floors array
  const rawFloors: any[] = Array.isArray(building.floors) ? building.floors : [];
  const floors: BuildingFloor[] = rawFloors.map((f: any, idx: number) => ({
    id: f.id ?? `floor-${idx}`,
    floor_number: f.floor_number ?? f.floorNumber ?? f.position ?? idx,
    floor_name: f.floor_name ?? f.floorName ?? f.label ?? `Floor ${idx + 1}`,
    devices: (Array.isArray(f.devices) ? f.devices : []).map((d: any, dIdx: number) => ({
      id: d.id ?? d.deviceId ?? d.device_id ?? `device-${dIdx}`,
      name: d.name ?? d.deviceName ?? d.device_name ?? `Device ${dIdx + 1}`,
      status: String(d.status ?? "active").toLowerCase() === "active" ? "active" : "inactive",
      type: d.type ?? "door_access",
    })),
  }));

  const totalDevices = floors.reduce((acc, f) => acc + f.devices.length, 0);
  const activeDevices = floors.reduce(
    (acc, f) => acc + f.devices.filter((d) => d.status === "active").length,
    0
  );

  // Status color badge
  let statusColor = theme.colors.primary || "#3B82F6";
  let statusBg = isDark ? "rgba(59, 130, 246, 0.15)" : "#dbeafe";
  let statusBorder = isDark ? "rgba(59, 130, 246, 0.3)" : "#bfdbfe";
  let statusText = "No Devices";

  if (totalDevices > 0) {
    if (activeDevices === totalDevices) {
      statusColor = isDark ? "#10B981" : "#16a34a";
      statusBg = isDark ? "rgba(16, 185, 129, 0.15)" : "#dcfce7";
      statusBorder = isDark ? "rgba(16, 185, 129, 0.3)" : "#86efac";
      statusText = "All Devices Active";
    } else if (activeDevices === 0) {
      statusColor = isDark ? "#EF4444" : "#dc2626";
      statusBg = isDark ? "rgba(239, 68, 68, 0.15)" : "#fee2e2";
      statusBorder = isDark ? "rgba(239, 68, 68, 0.3)" : "#fca5a5";
      statusText = "All Devices Inactive";
    } else {
      statusColor = isDark ? "#F59E0B" : "#d97706";
      statusBg = isDark ? "rgba(245, 158, 11, 0.15)" : "#fef3c7";
      statusBorder = isDark ? "rgba(245, 158, 11, 0.3)" : "#fde68a";
      statusText = `${activeDevices}/${totalDevices} Active`;
    }
  }

  // Format first coordinate if available
  let coordDisplay: string | null = null;
  if (Array.isArray(building.coordinates) && building.coordinates.length > 0) {
    const first = building.coordinates[0];
    if (Array.isArray(first) && first.length >= 2) {
      coordDisplay = `${Number(first[0]).toFixed(4)}, ${Number(first[1]).toFixed(4)}`;
    } else if (typeof first === "number" && building.coordinates.length >= 2) {
      coordDisplay = `${Number(building.coordinates[0]).toFixed(4)}, ${Number(building.coordinates[1]).toFixed(4)}`;
    }
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(0, 0, 0, 0.7)",
        backdropFilter: "blur(6px)",
        padding: "16px",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "580px",
          maxHeight: "85vh",
          backgroundColor: theme.colors.surfaceAlt,
          border: `1px solid ${theme.colors.border}`,
          borderRadius: theme.radius.lg ?? "14px",
          boxShadow: isDark
            ? "0 25px 50px -12px rgba(0, 0, 0, 0.7)"
            : "0 20px 40px -10px rgba(0, 0, 0, 0.15)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          color: theme.colors.textPrimary,
          fontFamily: theme.typography?.fontFamily ?? "inherit",
          animation: "modalFadeIn 0.2s cubic-bezier(0.16, 1, 0.3, 1)",
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="building-modal-title"
      >
        {/* Header */}
        <div
          style={{
            padding: "18px 20px",
            borderBottom: `1px solid ${theme.colors.border}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            backgroundColor: theme.colors.surface,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: "10px",
                backgroundColor: isDark ? "rgba(59, 130, 246, 0.15)" : "#eff6ff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: theme.colors.primary || "#3B82F6",
                border: `1px solid ${isDark ? "rgba(59, 130, 246, 0.3)" : "#bfdbfe"}`,
              }}
            >
              <Building2 size={20} />
            </div>
            <div>
              <h3
                id="building-modal-title"
                style={{
                  margin: 0,
                  fontSize: "17px",
                  fontWeight: 600,
                  color: theme.colors.textPrimary,
                  letterSpacing: "-0.01em",
                }}
              >
                {building.name}
              </h3>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  marginTop: "3px",
                  fontSize: "12px",
                  color: theme.colors.textSecondary,
                }}
              >
                {coordDisplay && (
                  <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                    <MapPin size={12} color={theme.colors.textMuted} />
                    {coordDisplay}
                  </span>
                )}
                {coordDisplay && <span>•</span>}
                <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                  <Layers size={12} color={theme.colors.textMuted} />
                  {floors.length} {floors.length === 1 ? "Floor" : "Floors"}
                </span>
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            {/* Status pill */}
            <span
              style={{
                fontSize: "11px",
                fontWeight: 600,
                padding: "4px 10px",
                borderRadius: "12px",
                backgroundColor: statusBg,
                color: statusColor,
                border: `1px solid ${statusBorder}`,
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
              }}
            >
              <span
                style={{
                  width: "6px",
                  height: "6px",
                  borderRadius: "50%",
                  backgroundColor: statusColor,
                }}
              />
              {statusText}
            </span>

            <button
              onClick={onClose}
              style={{
                background: "transparent",
                border: "none",
                color: theme.colors.textSecondary,
                cursor: "pointer",
                padding: "6px",
                borderRadius: "8px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                transition: "all 0.15s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.05)";
                e.currentTarget.style.color = theme.colors.textPrimary;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "transparent";
                e.currentTarget.style.color = theme.colors.textSecondary;
              }}
              title="Close modal"
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Floors and Devices Body */}
        <div
          style={{
            padding: "16px 20px",
            overflowY: "auto",
            maxHeight: "calc(85vh - 135px)",
            display: "flex",
            flexDirection: "column",
            gap: "14px",
          }}
        >
          {floors.length === 0 ? (
            <div
              style={{
                padding: "36px 16px",
                textAlign: "center",
                color: theme.colors.textSecondary,
                fontSize: "13px",
              }}
            >
              No floors configured for this building.
            </div>
          ) : (
            floors.map((floor) => {
              const floorDevices = floor.devices || [];
              const floorActiveCount = floorDevices.filter((d) => d.status === "active").length;

              return (
                <div
                  key={floor.id}
                  style={{
                    backgroundColor: theme.colors.surface,
                    border: `1px solid ${theme.colors.border}`,
                    borderRadius: theme.radius.md ?? "10px",
                    overflow: "hidden",
                  }}
                >
                  {/* Floor Header */}
                  <div
                    style={{
                      padding: "10px 14px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      backgroundColor: isDark ? "rgba(255, 255, 255, 0.03)" : "rgba(0, 0, 0, 0.02)",
                      borderBottom: floorDevices.length > 0 ? `1px solid ${theme.colors.border}` : "none",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <Layers size={15} color={theme.colors.textSecondary} />
                      <span style={{ fontWeight: 600, fontSize: "13.5px", color: theme.colors.textPrimary }}>
                        {floor.floor_name}
                      </span>
                      <span
                        style={{
                          fontSize: "11px",
                          color: theme.colors.textSecondary,
                          backgroundColor: theme.colors.surfaceAlt,
                          padding: "2px 7px",
                          borderRadius: "4px",
                          border: `1px solid ${theme.colors.border}`,
                        }}
                      >
                        Level {floor.floor_number}
                      </span>
                    </div>

                    <span
                      style={{
                        fontSize: "11px",
                        fontWeight: 500,
                        color: theme.colors.textSecondary,
                      }}
                    >
                      {floorDevices.length} {floorDevices.length === 1 ? "device" : "devices"}
                      {floorDevices.length > 0 && ` (${floorActiveCount} active)`}
                    </span>
                  </div>

                  {/* Device List */}
                  {floorDevices.length === 0 ? (
                    <div
                      style={{
                        padding: "12px 14px",
                        fontSize: "12px",
                        color: theme.colors.textMuted,
                        fontStyle: "italic",
                      }}
                    >
                      No devices assigned to this floor
                    </div>
                  ) : (
                    <div style={{ padding: "8px 12px", display: "grid", gap: "6px" }}>
                      {floorDevices.map((device) => {
                        const isActive = device.status === "active";
                        return (
                          <div
                            key={device.id}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              padding: "8px 10px",
                              backgroundColor: theme.colors.surfaceAlt,
                              borderRadius: "6px",
                              border: `1px solid ${theme.colors.border}`,
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: "9px" }}>
                              <Cpu size={14} color={theme.colors.textSecondary} />
                              <span style={{ fontSize: "13px", color: theme.colors.textPrimary, fontWeight: 500 }}>
                                {device.name}
                              </span>
                            </div>

                            {/* Status badge */}
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                fontSize: "11px",
                                fontWeight: 600,
                                padding: "3px 8px",
                                borderRadius: "6px",
                                backgroundColor: isActive
                                  ? (isDark ? "rgba(16, 185, 129, 0.15)" : "#dcfce7")
                                  : (isDark ? "rgba(239, 68, 68, 0.15)" : "#fee2e2"),
                                color: isActive
                                  ? (isDark ? "#10B981" : "#16a34a")
                                  : (isDark ? "#EF4444" : "#dc2626"),
                                border: `1px solid ${
                                  isActive
                                    ? (isDark ? "rgba(16, 185, 129, 0.3)" : "#86efac")
                                    : (isDark ? "rgba(239, 68, 68, 0.3)" : "#fca5a5")
                                }`,
                              }}
                            >
                              {isActive ? "✓ ACTIVE" : "✗ INACTIVE"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: "12px 20px",
            borderTop: `1px solid ${theme.colors.border}`,
            display: "flex",
            justifyContent: "flex-end",
            backgroundColor: theme.colors.surface,
          }}
        >
          <button
            onClick={onClose}
            style={{
              padding: "7px 18px",
              backgroundColor: theme.colors.primary || "#2563EB",
              color: "#FFFFFF",
              border: "none",
              borderRadius: "8px",
              fontSize: "13px",
              fontWeight: 500,
              cursor: "pointer",
              transition: "opacity 0.15s ease",
            }}
            onMouseEnter={(e) => (e.currentTarget.style.opacity = "0.9")}
            onMouseLeave={(e) => (e.currentTarget.style.opacity = "1")}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default BuildingFloorsModal;
