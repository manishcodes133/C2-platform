import { memo } from "react";
import { useTheme } from "../../context/ThemeContext";
import { VehicleWithTrail } from "../../hooks/useVehicleLiveData";
import { getVehicleStatus, formatRefreshTime } from "./utils";
import { Truck, RefreshCw } from "lucide-react";

type Props = {
  vehicles: VehicleWithTrail[];
  lastRefresh: Date | null;
  loading: boolean;
};

export default memo(function VehicleTrackingHeader({ vehicles, lastRefresh, loading }: Props) {
  const { theme } = useTheme();

  const online = vehicles.filter((v) => v.online).length;
  const offline = vehicles.filter((v) => !v.online).length;

  const Stat = ({ label, value, color }: { label: string; value: number | string; color: string }) => (
    <div style={{
      display: "flex", flexDirection: "column", alignItems: "center",
      padding: "0 16px",
      borderRight: `1px solid ${theme.colors.border}`,
    }}>
      <span style={{ fontSize: 20, fontWeight: 700, color }}>{value}</span>
      <span style={{ fontSize: 10, color: theme.colors.textMuted, letterSpacing: 0.5, textTransform: "uppercase" }}>
        {label}
      </span>
    </div>
  );

  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 16,
      padding: "10px 16px",
      background: theme.colors.surface,
      borderBottom: `1px solid ${theme.colors.border}`,
      flexShrink: 0,
    }}>
      {/* Title */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginRight: 8 }}>
        <div style={{
          width: 32, height: 32, borderRadius: theme.radius.md,
          background: "rgba(0,229,255,0.1)",
          border: "1px solid rgba(0,229,255,0.3)",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          <Truck size={16} color="#00E5FF" />
        </div>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, color: theme.colors.textPrimary, letterSpacing: 0.5 }}>
            VEHICLE TRACKING COMMAND
          </div>
          <div style={{ fontSize: 10, color: theme.colors.textMuted }}>
            Live Tactical Fleet Monitor
          </div>
        </div>
      </div>

      {/* Stats */}
      <div style={{ display: "flex", alignItems: "center", marginLeft: "auto" }}>
        <Stat label="Total" value={vehicles.length} color={theme.colors.textPrimary} />
        <Stat label="Online" value={online} color="#22C55E" />
        <Stat label="Offline" value={offline} color="#FF4D4F" />
        <div style={{ padding: "0 16px", display: "flex", alignItems: "center", gap: 6 }}>
          <RefreshCw
            size={12}
            color={loading ? "#00E5FF" : theme.colors.textMuted}
            style={{ animation: loading ? "spin 1s linear infinite" : "none" }}
          />
          <span style={{ fontSize: 11, color: theme.colors.textMuted }}>
            {formatRefreshTime(lastRefresh)}
          </span>
        </div>
      </div>

      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
});
