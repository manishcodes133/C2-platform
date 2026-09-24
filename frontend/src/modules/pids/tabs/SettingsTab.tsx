/**
 * Settings tab — only PIDS module configuration.
 * No admin CRUD, no user/role management.
 */

import { FormEvent, useEffect, useState } from "react";
import { Save } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import { 
  pidsConfiguration, 
  pidsUpdateConfiguration,
  pidsUploadMapConfig,
  pidsDeleteSpecificMapConfig,
  pidsListMapConfigs,
  pidsActivateMapConfig,
} from "../api";
import type { PIDSConnectionConfig, MapConfigSummary, PIDSZoneUploadMetaListRead } from "../api";
import Panel from "../components/Panel";

function NetworkConfigPanel() {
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

function ZoneConfigPanel() {
  const { theme } = useTheme();
  const [configs, setConfigs] = useState<PIDSZoneUploadMetaListRead[]>([]);
  const [assets, setAssets] = useState<any[]>([]);
  const [selectedAssetId, setSelectedAssetId] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logsModal, setLogsModal] = useState<{ open: boolean; logs: string[] }>({ open: false, logs: [] });

  const loadConfigs = async () => {
    try {
      const res = await pidsListMapConfigs();
      setConfigs(res.data);
    } catch (err) {
      console.error("Failed to load map configs", err);
    }
  };

  const loadAssets = async () => {
    try {
      const { default: api } = await import("../../../api/axios");
      const res = await api.get("/assets");
      const nodes = res.data.filter((a: any) => a.type === "PIDS_NODE");
      setAssets(nodes);
      if (nodes.length > 0) setSelectedAssetId(nodes[0].id);
    } catch (err) {
      console.error("Failed to load assets", err);
    }
  };

  useEffect(() => {
    loadConfigs();
    loadAssets();
  }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!selectedAssetId) {
      setError("Please select an asset first");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      await pidsUploadMapConfig(file, selectedAssetId);
      await loadConfigs();
    } catch (err: any) {
      setError(err?.response?.data?.detail ?? "Failed to upload file");
    } finally {
      setLoading(false);
      if (e.target) e.target.value = "";
    }
  };

  const handleActivate = async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      await pidsActivateMapConfig(id);
      await loadConfigs();
    } catch (err: any) {
      setError(err?.response?.data?.detail ?? "Failed to activate configuration");
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this configuration?")) return;
    setLoading(true);
    setError(null);
    try {
      await pidsDeleteSpecificMapConfig(id);
      await loadConfigs();
    } catch (err: any) {
      setError(err?.response?.data?.detail ?? "Failed to delete configuration");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Panel title="Zone Configuration">
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <select
            value={selectedAssetId}
            onChange={(e) => setSelectedAssetId(e.target.value)}
            disabled={loading || assets.length === 0}
            style={{
              padding: "8px 14px",
              background: theme.colors.surface,
              border: `1px solid ${theme.colors.border}`,
              color: theme.colors.textPrimary,
              borderRadius: 6,
              fontSize: 12,
              outline: "none",
            }}
          >
            {assets.length === 0 && <option value="">Loading assets...</option>}
            {assets.map(a => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          <label
            style={{
              padding: "8px 14px",
              background: "rgba(17,193,202,0.14)",
              border: "1px solid rgba(17,193,202,0.4)",
              color: "#11c1ca",
              borderRadius: 6,
              cursor: loading || !selectedAssetId ? "not-allowed" : "pointer",
              fontSize: 12,
              letterSpacing: 0.5,
              opacity: loading || !selectedAssetId ? 0.6 : 1,
            }}
          >
            Upload Excel Config
            <input
              type="file"
              accept=".xlsx,.xls"
              onChange={handleUpload}
              disabled={loading || !selectedAssetId}
              style={{ display: "none" }}
            />
          </label>
        </div>

        {error && <div style={{ color: "#ff6a6a", fontSize: 12 }}>{error}</div>}

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {configs.map((c) => (
            <div
              key={c.id}
              style={{
                display: "grid",
                gridTemplateColumns: "1fr auto auto auto",
                alignItems: "center",
                gap: 20,
                padding: "12px 16px",
                background: c.is_active ? "rgba(77,216,132,0.05)" : "rgba(255,255,255,0.02)",
                border: c.is_active ? "1px solid rgba(77,216,132,0.4)" : `1px solid ${theme.colors.border}`,
                borderRadius: 8,
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ fontSize: 14, fontWeight: 500, color: c.is_active ? "#4dd884" : "inherit" }}>
                  {c.filename ?? "Unknown File"}
                  {c.is_active && <span style={{ marginLeft: 8, fontSize: 10, padding: "2px 6px", background: "rgba(77,216,132,0.2)", borderRadius: 4 }}>ACTIVE</span>}
                </div>
                <div style={{ fontSize: 11, opacity: 0.6 }}>
                  Uploaded: {new Date(c.uploaded_at).toLocaleString()}
                </div>
                <div style={{ fontSize: 12, opacity: 0.8, marginTop: 4, display: "flex", gap: 12 }}>
                  <span><strong style={{ opacity: 0.6 }}>Zones:</strong> {c.total_zones}</span>
                  <span><strong style={{ opacity: 0.6 }}>Paths:</strong> {c.total_paths}</span>
                  <span><strong style={{ opacity: 0.6 }}>Points:</strong> {c.total_points}</span>
                </div>
              </div>
              
              <button
                onClick={() => setLogsModal({ open: true, logs: c.parse_logs || [] })}
                style={{
                  padding: "6px 12px",
                  background: "transparent",
                  border: `1px solid ${theme.colors.border}`,
                  color: theme.colors.textSecondary,
                  borderRadius: 6,
                  cursor: "pointer",
                  fontSize: 11,
                }}
              >
                View Logs
              </button>

              <button
                onClick={() => handleActivate(c.id)}
                disabled={c.is_active || loading}
                style={{
                  padding: "6px 12px",
                  background: c.is_active ? "transparent" : "rgba(17,193,202,0.14)",
                  border: c.is_active ? `1px solid ${theme.colors.border}` : "1px solid rgba(17,193,202,0.4)",
                  color: c.is_active ? theme.colors.textSecondary : "#11c1ca",
                  borderRadius: 6,
                  cursor: c.is_active || loading ? "not-allowed" : "pointer",
                  fontSize: 11,
                  opacity: c.is_active ? 0.5 : (loading ? 0.6 : 1),
                }}
              >
                {c.is_active ? "Selected" : "Set Active"}
              </button>

              <button
                onClick={() => handleDelete(c.id)}
                disabled={loading}
                style={{
                  padding: "6px 12px",
                  background: "transparent",
                  border: "1px solid rgba(255,106,106,0.4)",
                  color: "#ff6a6a",
                  borderRadius: 6,
                  cursor: loading ? "not-allowed" : "pointer",
                  fontSize: 11,
                  opacity: loading ? 0.6 : 1,
                }}
              >
                Delete
              </button>
            </div>
          ))}
          {configs.length === 0 && !loading && (
            <div style={{ fontSize: 13, opacity: 0.6, padding: "20px 0" }}>No map configurations uploaded yet.</div>
          )}
        </div>
      </div>

      {logsModal.open && (
        <div style={{
          position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
          background: "rgba(0,0,0,0.6)", zIndex: 9999,
          display: "flex", alignItems: "center", justifyContent: "center"
        }}>
          <div style={{
            background: theme.colors.background,
            border: `1px solid ${theme.colors.border}`,
            borderRadius: 8,
            width: "80%", maxWidth: 800, maxHeight: "80vh",
            display: "flex", flexDirection: "column"
          }}>
            <div style={{ padding: 16, borderBottom: `1px solid ${theme.colors.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: 14, fontWeight: 500 }}>Parse Logs</div>
              <button onClick={() => setLogsModal({ open: false, logs: [] })} style={{ background: "transparent", border: "none", color: "inherit", cursor: "pointer", fontSize: 20 }}>&times;</button>
            </div>
            <div style={{ padding: 16, overflowY: "auto", flex: 1, fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, whiteSpace: "pre-wrap" }}>
              {logsModal.logs.length > 0 ? logsModal.logs.map((log, i) => <div key={i}>{log}</div>) : "No logs available."}
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}

export default function SettingsTab() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <NetworkConfigPanel />
      <ZoneConfigPanel />
    </div>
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
