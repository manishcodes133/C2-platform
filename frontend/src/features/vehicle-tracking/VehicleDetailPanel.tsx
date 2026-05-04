import { useState, useEffect } from "react";
import { VehicleWithTrail } from "../../hooks/useVehicleLiveData";
import { VehicleHistoryPoint, getVehicleHistory } from "../../api/vehicles";
import { useTheme } from "../../context/ThemeContext";
import { getVehicleStatus, getStatusColor, getTypeLabel, formatLastSeen } from "./utils";
import {
  Navigation, Gauge, MapPin, Clock, Cpu, Fuel,
  User, Target, ChevronRight, Loader,
} from "lucide-react";

type Tab = "telemetry" | "details" | "crew" | "history";

type Props = {
  vehicle: VehicleWithTrail | null;
  onHistoryLoaded?: (points: VehicleHistoryPoint[]) => void;
};

export default function VehicleDetailPanel({ vehicle, onHistoryLoaded }: Props) {
  const { theme } = useTheme();
  const [tab, setTab] = useState<Tab>("telemetry");
  const [history, setHistory] = useState<VehicleHistoryPoint[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Load history when vehicle changes or history tab is opened
  useEffect(() => {
    if (!vehicle) return;
    setHistoryLoading(true);
    getVehicleHistory(vehicle.asset_id)
      .then((res) => {
        setHistory(res.data);
        onHistoryLoaded?.(res.data);
      })
      .catch(() => setHistory([]))
      .finally(() => setHistoryLoading(false));
  }, [vehicle?.asset_id]);

  if (!vehicle) {
    return (
      <div style={{
        width: 260, flexShrink: 0,
        background: theme.colors.surface,
        borderLeft: `1px solid ${theme.colors.border}`,
        display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        <span style={{ color: theme.colors.textMuted, fontSize: 12 }}>Select a vehicle</span>
      </div>
    );
  }

  const status = getVehicleStatus(vehicle);
  const statusColor = getStatusColor(status);
  const battery = vehicle.battery_pct ?? null;

  const tabs: { key: Tab; label: string }[] = [
    { key: "telemetry", label: "Telemetry" },
    { key: "details", label: "Details" },
    { key: "crew", label: "Crew" },
    { key: "history", label: "History" },
  ];

  const Row = ({ icon: Icon, label, value, valueColor }: {
    icon: any; label: string; value: string; valueColor?: string;
  }) => (
    <div style={{
      display: "flex", alignItems: "center", gap: 8,
      padding: "7px 0",
      borderBottom: `1px solid ${theme.colors.border}`,
    }}>
      <Icon size={13} color={theme.colors.textMuted} />
      <span style={{ fontSize: 11, color: theme.colors.textSecondary, flex: 1 }}>{label}</span>
      <span style={{ fontSize: 12, fontWeight: 600, color: valueColor ?? theme.colors.textPrimary }}>
        {value}
      </span>
    </div>
  );

  return (
    <div style={{
      width: 260, flexShrink: 0,
      background: theme.colors.surface,
      borderLeft: `1px solid ${theme.colors.border}`,
      display: "flex", flexDirection: "column",
      height: "100%",
    }}>
      {/* Header */}
      <div style={{
        padding: "12px 14px",
        borderBottom: `1px solid ${theme.colors.border}`,
        background: theme.colors.surfaceAlt,
      }}>
        <div style={{
          height: 64, background: theme.colors.surface,
          borderRadius: theme.radius.md,
          border: `1px solid ${theme.colors.border}`,
          display: "flex", alignItems: "center", justifyContent: "center",
          marginBottom: 10, position: "relative", overflow: "hidden",
        }}>
          <VehicleSilhouette type={vehicle.type} color={statusColor} />
          <div style={{
            position: "absolute", bottom: 4, right: 6,
            fontSize: 9, color: statusColor, fontWeight: 700, letterSpacing: 0.5,
          }}>
            {status.toUpperCase()}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{
            width: 8, height: 8, borderRadius: "50%",
            background: statusColor, boxShadow: `0 0 6px ${statusColor}`,
          }} />
          <span style={{ fontSize: 13, fontWeight: 700, color: theme.colors.textPrimary, flex: 1 }}>
            {vehicle.name}
          </span>
        </div>
        <div style={{ fontSize: 11, color: theme.colors.textMuted, marginTop: 2, paddingLeft: 16 }}>
          {getTypeLabel(vehicle.type)}
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", borderBottom: `1px solid ${theme.colors.border}`, background: theme.colors.surfaceAlt }}>
        {tabs.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)} style={{
            flex: 1, padding: "7px 0",
            background: "transparent", border: "none",
            borderBottom: tab === t.key ? "2px solid #00E5FF" : "2px solid transparent",
            color: tab === t.key ? "#00E5FF" : theme.colors.textMuted,
            fontSize: 10, fontWeight: 600, cursor: "pointer",
            letterSpacing: 0.5, textTransform: "uppercase", transition: "all 0.15s",
          }}>
            {t.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflowY: "auto", padding: "10px 14px" }}>
        {tab === "telemetry" && (
          <>
            <Row icon={MapPin} label="Latitude" value={vehicle.lat.toFixed(5)} />
            <Row icon={MapPin} label="Longitude" value={vehicle.lon.toFixed(5)} />
            <Row icon={Gauge} label="Speed"
              value={`${vehicle.speed_kmh ?? 0} km/h`}
              valueColor={(vehicle.speed_kmh ?? 0) > 0 ? "#22C55E" : theme.colors.textMuted}
            />
            <Row icon={Navigation} label="Heading" value={`${vehicle.heading_deg ?? 0}°`} />
            <Row icon={Clock} label="Last Seen" value={formatLastSeen(vehicle.last_seen)} />
            <Row icon={Cpu} label="Ignition"
              value={vehicle.ignition ? "ON" : "OFF"}
              valueColor={vehicle.ignition ? "#22C55E" : theme.colors.textMuted}
            />

            {battery !== null && (
              <div style={{ marginTop: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                  <span style={{ fontSize: 11, color: theme.colors.textSecondary, display: "flex", alignItems: "center", gap: 4 }}>
                    <Fuel size={12} /> Battery
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 600, color: battery > 50 ? "#22C55E" : battery > 25 ? "#FBBF24" : "#FF4D4F" }}>
                    {battery}%
                  </span>
                </div>
                <div style={{ height: 6, background: theme.colors.border, borderRadius: 3 }}>
                  <div style={{
                    height: "100%", borderRadius: 3,
                    width: `${battery}%`,
                    background: battery > 50 ? "#22C55E" : battery > 25 ? "#FBBF24" : "#FF4D4F",
                    transition: "width 0.4s ease",
                  }} />
                </div>
              </div>
            )}
          </>
        )}

        {tab === "details" && (
          <>
            <Row icon={Target} label="Type" value={getTypeLabel(vehicle.type)} />
            <Row icon={Cpu} label="Asset ID" value={vehicle.asset_id.slice(0, 8) + "..."} />
            <Row icon={Navigation} label="Online"
              value={vehicle.online ? "YES" : "NO"}
              valueColor={vehicle.online ? "#22C55E" : "#FF4D4F"}
            />
          </>
        )}

        {tab === "crew" && (
          <div>
            <div style={{ fontSize: 10, color: theme.colors.textMuted, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", marginBottom: 10 }}>
              Crew Information
            </div>
            <div style={{
              display: "flex", alignItems: "center", gap: 10,
              padding: "10px 12px",
              background: theme.colors.surfaceAlt,
              borderRadius: theme.radius.md,
              border: `1px solid ${theme.colors.border}`,
            }}>
              <div style={{
                width: 32, height: 32, borderRadius: "50%",
                background: theme.colors.border,
                display: "flex", alignItems: "center", justifyContent: "center",
              }}>
                <User size={16} color={theme.colors.textMuted} />
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: theme.colors.textPrimary }}>
                  Driver — Unassigned
                </div>
                <div style={{ fontSize: 10, color: theme.colors.textMuted }}>Primary Driver</div>
              </div>
            </div>
          </div>
        )}

        {tab === "history" && (
          <div>
            <div style={{ fontSize: 10, color: theme.colors.textMuted, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", marginBottom: 10 }}>
              Movement History
            </div>
            {historyLoading ? (
              <div style={{ display: "flex", justifyContent: "center", marginTop: 24 }}>
                <Loader size={16} color={theme.colors.textMuted} style={{ animation: "spin 1s linear infinite" }} />
              </div>
            ) : history.length === 0 ? (
              <div style={{ fontSize: 11, color: theme.colors.textMuted, textAlign: "center", marginTop: 16 }}>
                No history available
              </div>
            ) : (
              history.map((pt, i) => (
                <div key={pt.id ?? i} style={{
                  display: "flex", alignItems: "flex-start", gap: 8,
                  padding: "6px 0",
                  borderBottom: `1px solid ${theme.colors.border}`,
                }}>
                  <ChevronRight size={12} color={theme.colors.textMuted} style={{ marginTop: 1, flexShrink: 0 }} />
                  <div>
                    <div style={{ fontSize: 11, color: theme.colors.textSecondary }}>
                      {pt.latitude?.toFixed(4)}, {pt.longitude?.toFixed(4)}
                    </div>
                    <div style={{ fontSize: 10, color: theme.colors.textMuted }}>
                      {pt.speed_kmh ?? 0} km/h · {formatLastSeen(pt.detected_at)}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

function VehicleSilhouette({ type, color }: { type: string; color: string }) {
  const svgs: Record<string, JSX.Element> = {
    VEHICLE_ARMORED: (
      <svg width="80" height="40" viewBox="0 0 80 40">
        <rect x="10" y="18" width="60" height="16" rx="3" fill={color} opacity="0.8" />
        <rect x="20" y="10" width="35" height="12" rx="2" fill={color} opacity="0.6" />
        <rect x="5" y="22" width="10" height="10" rx="2" fill={color} opacity="0.5" />
        <rect x="65" y="22" width="10" height="10" rx="2" fill={color} opacity="0.5" />
        <rect x="36" y="6" width="10" height="8" rx="1" fill={color} opacity="0.9" />
      </svg>
    ),
    VEHICLE_MEDICAL: (
      <svg width="80" height="40" viewBox="0 0 80 40">
        <rect x="10" y="16" width="60" height="16" rx="3" fill={color} opacity="0.7" />
        <rect x="20" y="10" width="35" height="10" rx="2" fill={color} opacity="0.5" />
        <rect x="36" y="17" width="8" height="14" fill="white" opacity="0.8" />
        <rect x="30" y="21" width="20" height="6" fill="white" opacity="0.8" />
      </svg>
    ),
  };
  return svgs[type] ?? (
    <svg width="80" height="40" viewBox="0 0 80 40">
      <ellipse cx="40" cy="24" rx="28" ry="10" fill={color} opacity="0.7" />
      <rect x="18" y="14" width="44" height="14" rx="5" fill={color} opacity="0.6" />
      <circle cx="22" cy="32" r="6" fill={color} opacity="0.5" />
      <circle cx="58" cy="32" r="6" fill={color} opacity="0.5" />
    </svg>
  );
}
