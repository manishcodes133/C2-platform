/**
 * Devices tab — professional data table with search, filters, pagination,
 * and a side drawer that opens on row click.
 */

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Search } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import { pidsDevices } from "../api";
import type { PIDSDevice, PIDSHealthStatus } from "../api";
import { usePIDSStore } from "../store/pidsStore";
import Panel from "../components/Panel";
import StatusPill from "../components/StatusPill";

const FAMILY_CHIPS = ["silver", "fiberpatrol", "sennet", "sentrax"];
const STATUS_CHIPS: PIDSHealthStatus[] = ["healthy", "warning", "alarm", "offline"];
const PAGE_SIZE = 25;

function fmt(ts: string | null | undefined): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleString();
}

interface Props {
  onOpenDevice: (deviceId: string) => void;
}

export default function DevicesTab({ onOpenDevice }: Props) {
  const { theme } = useTheme();
  const search = usePIDSStore((s) => s.deviceSearch);
  const setSearch = usePIDSStore((s) => s.setDeviceSearch);
  const family = usePIDSStore((s) => s.deviceFamily);
  const setFamily = usePIDSStore((s) => s.setDeviceFamily);
  const status = usePIDSStore((s) => s.deviceStatus);
  const setStatus = usePIDSStore((s) => s.setDeviceStatus);

  const [devices, setDevices] = useState<PIDSDevice[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);

  const load = useCallback(
    async (nextOffset: number) => {
      setLoading(true);
      try {
        const { data } = await pidsDevices({
          limit: PAGE_SIZE,
          offset: nextOffset,
          search: search.trim() || undefined,
          family: family ?? undefined,
          status: (status as PIDSHealthStatus) ?? undefined,
        });
        setDevices(data.items);
        setTotal(data.meta.total);
        setOffset(data.meta.offset);
      } finally {
        setLoading(false);
      }
    },
    [search, family, status],
  );

  useEffect(() => {
    load(0);
  }, [load]);

  return (
    <Panel
      title={`Devices · ${total}`}
      action={
        <div style={{ display: "flex", gap: 6 }}>
          <button onClick={() => load(offset)} style={btn(theme)}>
            <RefreshCw size={12} /> Refresh
          </button>
        </div>
      }
      padding={0}
      bodyStyle={{ padding: 0, display: "flex", flexDirection: "column" }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
          alignItems: "center",
          padding: "10px 12px",
          borderBottom: `1px solid ${theme.colors.border}`,
        }}
      >
        <div style={{ position: "relative", flex: "0 0 260px" }}>
          <Search
            size={14}
            style={{
              position: "absolute",
              left: 10,
              top: "50%",
              transform: "translateY(-50%)",
              opacity: 0.5,
            }}
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search device name"
            style={{
              width: "100%",
              padding: "6px 10px 6px 30px",
              background: theme.colors.background,
              border: `1px solid ${theme.colors.border}`,
              borderRadius: 6,
              color: "inherit",
              fontSize: 12,
            }}
          />
        </div>
        <Chip label="All" active={!family} onClick={() => setFamily(null)} />
        {FAMILY_CHIPS.map((f) => (
          <Chip
            key={f}
            label={f}
            active={family === f}
            onClick={() => setFamily(f)}
          />
        ))}
        <div style={{ width: 1, height: 20, background: theme.colors.border }} />
        <Chip label="Any status" active={!status} onClick={() => setStatus(null)} />
        {STATUS_CHIPS.map((s) => (
          <Chip
            key={s}
            label={s}
            active={status === s}
            onClick={() => setStatus(s)}
          />
        ))}
      </div>

      <div style={{ flex: 1, overflow: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr>
              {[
                "Device",
                "Type",
                "Zone",
                "Status",
                "Communication",
                "Signal",
                "Health",
                "Last Alarm",
                "Last Seen",
              ].map((h) => (
                <th
                  key={h}
                  style={{
                    textAlign: "left",
                    padding: "8px 12px",
                    borderBottom: `1px solid ${theme.colors.border}`,
                    fontSize: 10,
                    letterSpacing: 1,
                    color: theme.colors.textSecondary ?? "#8fa0b8",
                    textTransform: "uppercase",
                    fontWeight: 600,
                    background: theme.colors.surfaceAlt ?? theme.colors.surface,
                    position: "sticky",
                    top: 0,
                  }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={9} style={{ padding: 12, opacity: 0.6 }}>
                  Loading …
                </td>
              </tr>
            )}
            {!loading && devices.length === 0 && (
              <tr>
                <td
                  colSpan={9}
                  style={{
                    padding: 24,
                    textAlign: "center",
                    color: theme.colors.textSecondary ?? "#8fa0b8",
                  }}
                >
                  No devices match the current filter.
                </td>
              </tr>
            )}
            {devices.map((d) => (
              <tr
                key={d.id}
                onClick={() => onOpenDevice(d.id)}
                style={{
                  cursor: "pointer",
                  borderBottom: `1px solid ${theme.colors.border}`,
                }}
              >
                <td style={{ padding: "8px 12px", fontWeight: 500 }}>{d.name}</td>
                <td style={{ padding: "8px 12px" }}>{d.model}</td>
                <td style={{ padding: "8px 12px" }}>{d.zone_id ?? "Unassigned"}</td>
                <td style={{ padding: "8px 12px" }}>
                  <StatusPill status={d.status} />
                </td>
                <td style={{ padding: "8px 12px" }}>
                  {d.is_connected ? "Connected" : "Offline"}
                </td>
                <td style={{ padding: "8px 12px" }}>
                  {d.side_a_fault || d.side_b_fault
                    ? `Fault ${d.side_a_fault ? "A" : ""}${d.side_b_fault ? "B" : ""}`
                    : "OK"}
                </td>
                <td style={{ padding: "8px 12px" }}>
                  {d.diag_alarm_count} diag · {d.sensor_alarm_count} sensor
                </td>
                <td
                  style={{
                    padding: "8px 12px",
                    fontFamily: "'IBM Plex Mono', monospace",
                    whiteSpace: "nowrap",
                  }}
                >
                  {fmt(d.last_alarm_at)}
                </td>
                <td
                  style={{
                    padding: "8px 12px",
                    fontFamily: "'IBM Plex Mono', monospace",
                    whiteSpace: "nowrap",
                  }}
                >
                  {fmt(d.last_communication_at)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "8px 12px",
          borderTop: `1px solid ${theme.colors.border}`,
          fontSize: 11,
          color: theme.colors.textSecondary ?? "#8fa0b8",
        }}
      >
        <div>
          Showing {devices.length} of {total}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button
            disabled={offset === 0}
            onClick={() => load(Math.max(0, offset - PAGE_SIZE))}
            style={btn(theme, offset === 0)}
          >
            Previous
          </button>
          <button
            disabled={offset + PAGE_SIZE >= total}
            onClick={() => load(offset + PAGE_SIZE)}
            style={btn(theme, offset + PAGE_SIZE >= total)}
          >
            Next
          </button>
        </div>
      </div>
    </Panel>
  );
}

function Chip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  const { theme } = useTheme();
  return (
    <button
      onClick={onClick}
      style={{
        padding: "4px 12px",
        fontSize: 11,
        letterSpacing: 0.5,
        borderRadius: 999,
        cursor: "pointer",
        background: active ? "rgba(17,193,202,0.12)" : "transparent",
        border: `1px solid ${
          active ? "rgba(17,193,202,0.45)" : theme.colors.border
        }`,
        color: active ? "#11c1ca" : "inherit",
        textTransform: "capitalize",
      }}
    >
      {label}
    </button>
  );
}

function btn(theme: any, disabled = false): React.CSSProperties {
  return {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "6px 12px",
    fontSize: 11,
    letterSpacing: 0.5,
    background: theme.colors.surface,
    border: `1px solid ${theme.colors.border}`,
    borderRadius: 6,
    color: "inherit",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.5 : 1,
  };
}
