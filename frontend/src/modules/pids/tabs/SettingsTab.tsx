/**
 * Settings tab — only PIDS module configuration.
 * No admin CRUD, no user/role management.
 */

import { FormEvent, useEffect, useState } from "react";
import { Save } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import { pidsConfiguration, pidsUpdateConfiguration } from "../api";
import type { PIDSConnectionConfig } from "../api";
import Panel from "../components/Panel";

export default function SettingsTab() {
  const { theme } = useTheme();
  const [config, setConfig] = useState<PIDSConnectionConfig | null>(null);
  const [host, setHost] = useState("");
  const [unit, setUnit] = useState<number>(1);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    pidsConfiguration().then(({ data }) => {
      setConfig(data);
      setHost(data.host);
      setUnit(data.unit_id);
    });
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const { data } = await pidsUpdateConfiguration({ host, unit_id: unit });
      setConfig(data);
      setMsg({
        ok: true,
        text: "Configuration applied — client is reconnecting.",
      });
    } catch (err: any) {
      setMsg({
        ok: false,
        text: err?.response?.data?.detail ?? "Failed to update",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel title="Network Manager Connection">
      {!config && <div style={{ opacity: 0.6, fontSize: 12 }}>Loading …</div>}
      {config && (
        <form
          onSubmit={submit}
          style={{
            display: "grid",
            gridTemplateColumns: "180px 1fr",
            columnGap: 20,
            rowGap: 14,
            maxWidth: 640,
          }}
        >
          <Label>Module enabled</Label>
          <div style={{ fontSize: 13 }}>
            {config.enabled ? (
              <span style={{ color: "#4dd884" }}>Yes</span>
            ) : (
              <span style={{ color: "#8f97a8" }}>
                No — set PIDS_ENABLED=true in backend .env
              </span>
            )}
          </div>

          <Label>NM host / IP</Label>
          <input
            value={host}
            onChange={(e) => setHost(e.target.value)}
            style={inputStyle(theme)}
            placeholder="127.0.0.1"
          />

          <Label>Unit ID (1–10)</Label>
          <input
            type="number"
            min={1}
            max={10}
            value={unit}
            onChange={(e) => setUnit(Number(e.target.value))}
            style={{ ...inputStyle(theme), maxWidth: 120 }}
          />

          <Label>TCP port</Label>
          <div
            style={{
              fontFamily: "'IBM Plex Mono', monospace",
              fontSize: 13,
              opacity: 0.8,
            }}
          >
            {849 + unit}{" "}
            <span style={{ opacity: 0.6, fontSize: 11 }}>
              (849 + Unit ID)
            </span>
          </div>

          <Label>Heartbeat</Label>
          <div style={{ fontSize: 13, opacity: 0.8 }}>
            {config.heartbeat_interval_seconds}s (NM_MT_LOOPBACK)
          </div>

          <Label>Connect timeout</Label>
          <div style={{ fontSize: 13, opacity: 0.8 }}>
            {config.connect_timeout_seconds}s
          </div>

          <div />
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button
              type="submit"
              disabled={saving}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 14px",
                background: "rgba(17,193,202,0.14)",
                border: "1px solid rgba(17,193,202,0.4)",
                color: "#11c1ca",
                borderRadius: 6,
                cursor: saving ? "not-allowed" : "pointer",
                fontSize: 12,
                letterSpacing: 0.5,
                opacity: saving ? 0.6 : 1,
              }}
            >
              <Save size={13} />
              Apply
            </button>
            {msg && (
              <div
                style={{ fontSize: 12, color: msg.ok ? "#4dd884" : "#ff6a6a" }}
              >
                {msg.text}
              </div>
            )}
          </div>
        </form>
      )}
    </Panel>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  const { theme } = useTheme();
  return (
    <div
      style={{
        fontSize: 10,
        letterSpacing: 1.2,
        color: theme.colors.textSecondary ?? "#8fa0b8",
        textTransform: "uppercase",
        alignSelf: "center",
      }}
    >
      {children}
    </div>
  );
}

function inputStyle(theme: any): React.CSSProperties {
  return {
    width: "100%",
    padding: "8px 10px",
    background: theme.colors.background,
    border: `1px solid ${theme.colors.border}`,
    borderRadius: 6,
    color: "inherit",
    fontSize: 12,
    fontFamily: "'IBM Plex Mono', monospace",
  };
}
