/**
 * Slide-in drawer showing full detail for a single device.
 * Opened from the Devices table, Live Map pins, or Topology nodes.
 */

import { useEffect, useState } from "react";
import { X, RefreshCw, Activity } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import { pidsDevice, pidsDeviceHealth } from "../api";
import type { PIDSDeviceDetail, PIDSSensorHealthSample } from "../api";
import StatusPill from "./StatusPill";

interface Props {
  deviceId: string | null;
  onClose: () => void;
}

function fmt(ts: string | null | undefined): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleString();
}

function KV({ label, value }: { label: string; value: React.ReactNode }) {
  const { theme } = useTheme();
  return (
    <div style={{ display: "grid", gridTemplateColumns: "160px 1fr", gap: 12, padding: "6px 0" }}>
      <div
        style={{
          fontSize: 11,
          color: theme.colors.textSecondary ?? "#8fa0b8",
          textTransform: "uppercase",
          letterSpacing: 0.6,
        }}
      >
        {label}
      </div>
      <div style={{ fontSize: 13 }}>{value ?? "—"}</div>
    </div>
  );
}

export default function DeviceDetailsDrawer({ deviceId, onClose }: Props) {
  const { theme } = useTheme();
  const [device, setDevice] = useState<PIDSDeviceDetail | null>(null);
  const [health, setHealth] = useState<PIDSSensorHealthSample[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!deviceId) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([pidsDevice(deviceId), pidsDeviceHealth(deviceId, 20)])
      .then(([d, h]) => {
        if (!cancelled) {
          setDevice(d.data);
          setHealth(h.data);
        }
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [deviceId]);

  if (!deviceId) return null;

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        right: 0,
        bottom: 0,
        width: 460,
        maxWidth: "100vw",
        background: theme.colors.surface,
        borderLeft: `1px solid ${theme.colors.border}`,
        display: "flex",
        flexDirection: "column",
        zIndex: 60,
        boxShadow: "-8px 0 30px rgba(0,0,0,0.35)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "14px 16px",
          borderBottom: `1px solid ${theme.colors.border}`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Activity size={16} />
          <div style={{ fontSize: 13, fontWeight: 600, letterSpacing: 0.6 }}>
            DEVICE DETAILS
          </div>
        </div>
        <button
          onClick={onClose}
          style={{
            background: "transparent",
            border: "none",
            color: "inherit",
            cursor: "pointer",
            padding: 6,
          }}
          aria-label="Close"
        >
          <X size={16} />
        </button>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: 16 }}>
        {loading && (
          <div style={{ opacity: 0.6, fontSize: 12 }}>Loading device …</div>
        )}
        {device && (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
              <div style={{ fontSize: 18, fontWeight: 700 }}>{device.name}</div>
              <StatusPill status={device.status} />
            </div>

            <KV label="Device Type" value={device.model} />
            <KV label="Family" value={device.family} />
            <KV label="Node ID" value={device.address} />
            <KV label="Processor" value={`Unit ${device.network_manager_id}`} />
            <KV
              label="Firmware / DB Version"
              value={device.db_version === 0xffff ? "n/a" : device.db_version ?? "—"}
            />
            <KV
              label="Network"
              value={`NM Unit ${device.network_manager_id} · addr ${device.address}`}
            />
            <KV
              label="Signal Strength"
              value={
                <span>
                  {device.side_a_fault ? (
                    <span style={{ color: "#ff6a6a" }}>Side A fault</span>
                  ) : (
                    <span style={{ color: "#4dd884" }}>Side A OK</span>
                  )}
                  {"  ·  "}
                  {device.side_b_fault ? (
                    <span style={{ color: "#ff6a6a" }}>Side B fault</span>
                  ) : (
                    <span style={{ color: "#4dd884" }}>Side B OK</span>
                  )}
                </span>
              }
            />
            <KV label="Zone" value={device.zone_id ?? "Unassigned"} />
            <KV label="Status" value={<StatusPill status={device.status} />} />
            <KV
              label="Last Communication"
              value={fmt(device.last_communication_at)}
            />
            <KV label="Last Alarm" value={fmt(device.last_alarm_at)} />
            <KV
              label="Points"
              value={`${device.sensor_alarm_count} sensor · ${device.diag_alarm_count} diag · ${device.control_point_count} ctrl`}
            />
            <KV
              label="Location"
              value={
                device.latitude != null && device.longitude != null
                  ? `${device.latitude.toFixed(6)}, ${device.longitude.toFixed(6)}`
                  : "—"
              }
            />

            <div style={{ marginTop: 20, fontSize: 11, letterSpacing: 1, color: theme.colors.textSecondary ?? "#8fa0b8" }}>
              COMMUNICATION HISTORY
            </div>
            <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
              {health.length === 0 && (
                <div style={{ opacity: 0.5, fontSize: 12 }}>No samples yet.</div>
              )}
              {health.map((h) => (
                <div
                  key={h.id}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "auto 1fr auto",
                    gap: 8,
                    alignItems: "center",
                    padding: "6px 10px",
                    background: theme.colors.background,
                    border: `1px solid ${theme.colors.border}`,
                    borderRadius: 4,
                  }}
                >
                  <StatusPill 
                    status={
                      !h.is_connected 
                        ? "offline" 
                        : (h.side_a_fault || h.side_b_fault) 
                        ? "warning" 
                        : "healthy"
                    } 
                  />
                  <div style={{ fontSize: 12 }}>
                    {h.is_connected ? "Connected" : "Offline"}
                    {(h.side_a_fault || h.side_b_fault) &&
                      ` · fault ${h.side_a_fault ? "A" : ""}${h.side_b_fault ? "B" : ""}`}
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      color: theme.colors.textSecondary ?? "#8fa0b8",
                      fontFamily: "'IBM Plex Mono', monospace",
                    }}
                  >
                    {new Date(h.at).toLocaleTimeString([], { hour12: false })}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <div
        style={{
          padding: 12,
          borderTop: `1px solid ${theme.colors.border}`,
          display: "flex",
          gap: 8,
          justifyContent: "flex-end",
        }}
      >
        <button
          onClick={onClose}
          style={{
            padding: "8px 14px",
            background: theme.colors.surface,
            border: `1px solid ${theme.colors.border}`,
            color: "inherit",
            borderRadius: 6,
            cursor: "pointer",
            fontSize: 12,
            letterSpacing: 0.5,
          }}
        >
          Close
        </button>
      </div>
    </div>
  );
}
