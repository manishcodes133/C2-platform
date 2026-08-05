import { useMemo, memo } from "react";
import { VehicleWithTrail } from "../../hooks/useVehicleLiveData";
import { useTheme } from "../../context/ThemeContext";
import { getVehicleStatus, formatLastSeen } from "./utils";
import { AlertTriangle, Activity } from "lucide-react";

type Props = { vehicles: VehicleWithTrail[] };

type AlertEntry = { id: string; type: "warning" | "danger" | "info"; msg: string; time: string };

const ALERT_COLORS = { warning: "#FBBF24", danger: "#FF4D4F", info: "#38BDF8" };

export default memo(function VehicleBottomPanel({ vehicles }: Props) {
  const { theme } = useTheme();

  const moving = vehicles.filter((v) => getVehicleStatus(v) === "moving").length;
  const idle   = vehicles.filter((v) => getVehicleStatus(v) === "idle").length;
  const offline = vehicles.filter((v) => getVehicleStatus(v) === "offline").length;
  const avgSpeed = vehicles.length > 0
    ? Math.round(vehicles.reduce((s, v) => s + (v.speed_kmh ?? 0), 0) / vehicles.length)
    : 0;

  // Derive real alerts from live vehicle data
  const alerts = useMemo<AlertEntry[]>(() => {
    const list: AlertEntry[] = [];
    vehicles.forEach((v) => {
      if (!v.online) {
        list.push({ id: `off-${v.asset_id}`, type: "danger", msg: `Vehicle offline: ${v.name}`, time: formatLastSeen(v.last_seen) });
      } else if ((v.speed_kmh ?? 0) > 80) {
        list.push({ id: `spd-${v.asset_id}`, type: "warning", msg: `Overspeed: ${v.name} (${v.speed_kmh} km/h)`, time: "now" });
      } else if (v.battery_pct !== null && v.battery_pct !== undefined && v.battery_pct < 20) {
        list.push({ id: `bat-${v.asset_id}`, type: "warning", msg: `Battery low: ${v.name} (${v.battery_pct}%)`, time: "now" });
      }
    });
    return list.slice(0, 8);
  }, [vehicles]);

  const panel = (children: React.ReactNode, flex = 1) => (
    <div style={{
      flex,
      background: theme.colors.surface,
      border: `1px solid ${theme.colors.border}`,
      borderRadius: theme.radius.md,
      padding: "10px 14px",
      overflow: "hidden",
    }}>
      {children}
    </div>
  );

  const sectionTitle = (label: string, Icon: any) => (
    <div style={{
      display: "flex", alignItems: "center", gap: 6,
      fontSize: 10, fontWeight: 700, letterSpacing: 1,
      color: theme.colors.textMuted, textTransform: "uppercase",
      marginBottom: 8,
    }}>
      <Icon size={12} />{label}
    </div>
  );

  return (
    <div style={{
      display: "flex", gap: 10,
      padding: "0 10px 10px",
      height: 140,
      flexShrink: 0,
    }}>
      {panel(
        <>
          {sectionTitle("Alerts Feed", AlertTriangle)}
          <div style={{ overflowY: "auto", height: 88 }}>
            {alerts.length === 0 ? (
              <div style={{ fontSize: 11, color: theme.colors.textMuted, textAlign: "center", marginTop: 20 }}>
                No active alerts
              </div>
            ) : alerts.map((a) => (
              <div key={a.id} style={{
                display: "flex", alignItems: "center", gap: 8,
                padding: "4px 0",
                borderBottom: `1px solid ${theme.colors.border}`,
              }}>
                <div style={{
                  width: 6, height: 6, borderRadius: "50%",
                  background: ALERT_COLORS[a.type],
                  flexShrink: 0,
                }} />
                <span style={{ fontSize: 11, color: theme.colors.textSecondary, flex: 1 }}>{a.msg}</span>
                <span style={{ fontSize: 10, color: theme.colors.textMuted, flexShrink: 0 }}>{a.time}</span>
              </div>
            ))}
          </div>
        </>,
        2
      )}

      {panel(
        <>
          {sectionTitle("Mission Status", Activity)}
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            {[
              { label: "Total Fleet", value: vehicles.length, color: theme.colors.textPrimary },
              { label: "Moving",      value: moving,          color: "#22C55E" },
              { label: "Idle",        value: idle,            color: "#FBBF24" },
              { label: "Offline",     value: offline,         color: "#FF4D4F" },
              { label: "Avg Speed",   value: `${avgSpeed} km/h`, color: "#00E5FF" },
            ].map((stat) => (
              <div key={stat.label} style={{ textAlign: "center", minWidth: 60 }}>
                <div style={{ fontSize: 18, fontWeight: 700, color: stat.color }}>{stat.value}</div>
                <div style={{ fontSize: 10, color: theme.colors.textMuted, marginTop: 2 }}>{stat.label}</div>
              </div>
            ))}
          </div>
        </>,
        1
      )}
    </div>
  );
});
