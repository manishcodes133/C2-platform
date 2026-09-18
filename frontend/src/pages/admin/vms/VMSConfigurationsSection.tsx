/**
 * VMS Configurations Section
 * ==========================
 * Rendered inside Admin → Assets when the "VMS" asset type tab is active.
 *
 * Provider-agnostic: the UI never mentions a concrete provider. The list of
 * supported providers (and their default ports) is fetched from
 * GET /api/vms/providers, so adding a new adapter on the backend automatically
 * surfaces it here without frontend changes.
 *
 * Styling is intentionally inline to mirror the conventions in
 * AssetsManagementPage.tsx (same theme tokens, same card / table / button
 * patterns) so this looks like a native part of the existing Assets page.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTheme } from "../../../context/ThemeContext";
import {
  createVMSConfiguration,
  deleteVMSConfiguration,
  listVMSConfigurations,
  listVMSProviders,
  setDefaultVMSConfiguration,
  testVMSConnection,
  updateVMSConfiguration,
  type ProtocolType,
  type VMSConfiguration,
  type VMSConfigurationCreate,
  type VMSConfigurationUpdate,
  type VMSConnectionTestResult,
  type VMSProviderInfo,
  type VMSProviderType,
} from "../../../api/vmsConfig";

import { Pencil, Trash2 } from "lucide-react";

// ─── Small inline helpers (kept private to this file) ─────────────────────────

type ThemeAny = ReturnType<typeof useTheme>["theme"];

const FIELD_HEIGHT = 46;

const FloatingInput = ({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
}: {
  label: string;
  value: any;
  onChange: (e: any) => void;
  type?: string;
  placeholder?: string;
}) => {
  const { theme } = useTheme();

  return (
    <div style={{ position: "relative", width: "100%" }}>
      <label
        style={{
          position: "absolute",
          left: 12,
          top: value ? 4 : "50%",
          fontSize: value ? 10 : 14,
          color: theme.colors.textSecondary,
          transform: value ? "translateY(0)" : "translateY(-50%)",
          transition: "0.2s ease all",
          background: theme.colors.surface,
          padding: "0 4px",
          pointerEvents: "none",
        }}
      >
        {label}
      </label>

      <input
        type={type}
        value={value}
        onChange={onChange}
        style={{
          width: "100%",
          padding: "16px 12px 6px 12px",
          border: `1px solid ${theme.colors.border}`,
          borderRadius: theme.radius.sm,
          background: theme.colors.surface,

          // ✅ Text color
          color: theme.colors.textPrimary,

          // ✅ Cursor color
          caretColor: theme.colors.textPrimary,

          // ✅ Chrome/Edge autofill fix
          WebkitTextFillColor: theme.colors.textPrimary,

          fontFamily: theme.typography.fontFamily,
          fontSize: 14,
          outline: "none",
        }}
      />
    </div>
  );
};

/**
 * FloatingSelect shares the exact same wrapper + label metrics as
 * FloatingInput so the two are visually interchangeable in a grid row:
 *  - identical wrapper (relative, no extra column gap)
 *  - identical control height (FIELD_HEIGHT)
 *  - identical padding so the displayed text sits on the same baseline
 *  - label is permanently in the floated position (a <select> always has a
 *    value), placed at the same `top` as a filled FloatingInput.
 */
const FloatingSelect = <T extends string>({
  label,
  value,
  onChange,
  options,
  disabled = false,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: ReadonlyArray<{ label: string; value: T }>;
  disabled?: boolean;
}) => {
  const { theme } = useTheme();
  return (
    <div style={{ position: "relative", width: "100%" }}>
      <label
        style={{
          position: "absolute",
          left: 12,
          top: 4,
          fontSize: 10,
          color: theme.colors.textSecondary,
          background: theme.colors.surface,
          padding: "0 4px",
          pointerEvents: "none",
          zIndex: 1,
        }}
      >
        {label}
      </label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        disabled={disabled}
        style={{
          width: "100%",
          height: FIELD_HEIGHT,
          boxSizing: "border-box",
          padding: "16px 12px 6px 12px",
          border: `1px solid ${theme.colors.border}`,
          borderRadius: theme.radius.sm,
          background: theme.colors.surface,
          color: theme.colors.textPrimary,
          outline: "none",
          opacity: disabled ? 0.6 : 1,
          appearance: "auto",
        }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
};

// ─── Form state ───────────────────────────────────────────────────────────────

interface FormState {
  name: string;
  description: string;
  provider: VMSProviderType;
  protocol: ProtocolType;
  host: string;
  api_port: string;
  stream_port: string;
  streaming_port: string;
  websocket_port: string;
  onvif_port: string;
  base_path: string;
  api_version: string;
  username: string;
  password: string;
  authentication_type: "basic" | "token" | "oauth" | "custom";
  connection_timeout: string;
  read_timeout: string;
  retry_count: string;
  retry_delay: string;
  ssl_verify: boolean;
  is_enabled: boolean;
  is_default: boolean;
}

const emptyForm = (provider: VMSProviderType = "i2v"): FormState => ({
  name: "",
  description: "",
  provider,
  protocol: "https",
  host: "",
  api_port: "",
  stream_port: "",
  streaming_port: "",
  websocket_port: "",
  onvif_port: "",
  base_path: "",
  api_version: "",
  username: "",
  password: "",
  authentication_type: "basic",
  connection_timeout: "30",
  read_timeout: "60",
  retry_count: "3",
  retry_delay: "1",
  ssl_verify: true,
  is_enabled: true,
  is_default: false,
});

const numOrUndefined = (raw: string): number | undefined => {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const requiredNum = (raw: string, field: string): number => {
  const v = numOrUndefined(raw);
  if (v === undefined) {
    throw new Error(`${field} is required`);
  }
  return v;
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function VMSConfigurationsSection() {
  const { theme } = useTheme();

  const [providers, setProviders] = useState<VMSProviderInfo[]>([]);
  const [configurations, setConfigurations] = useState<VMSConfiguration[]>([]);
  const [defaultId, setDefaultId] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);

  const [form, setForm] = useState<FormState>(emptyForm());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<VMSConnectionTestResult | null>(null);

  const providerOptions = useMemo(
    () => providers.map((p) => ({ label: p.name, value: p.id as VMSProviderType })),
    [providers]
  );

  const selectedProvider = useMemo(
    () => providers.find((p) => p.id === form.provider),
    [providers, form.provider]
  );

  // ─── Loaders ────────────────────────────────────────────────────────────────

  const reload = useCallback(async () => {
    try {
      setLoading(true);
      const [list, providerList] = await Promise.all([
        listVMSConfigurations(),
        listVMSProviders(),
      ]);
      setConfigurations(list.configurations);
      setDefaultId(list.default_id);
      setProviders(providerList);
    } catch (err: any) {
      setError(err?.response?.data?.detail ?? err?.message ?? "Failed to load VMS configurations");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  // ─── Provider defaults ──────────────────────────────────────────────────────
  // When the user picks a provider for a *new* configuration, prefill the
  // ports from the supported-providers metadata. Never overwrite values the
  // user has already typed.

  const handleProviderChange = (next: VMSProviderType) => {
    setForm((prev) => {
      if (editingId) {
        return { ...prev, provider: next };
      }
      const info = providers.find((p) => p.id === next);
      const fallback = (current: string, defaultValue: number | undefined): string =>
        current.trim() === "" && defaultValue ? String(defaultValue) : current;
      return {
        ...prev,
        provider: next,
        api_port: fallback(prev.api_port, info?.default_api_port),
        stream_port: fallback(prev.stream_port, info?.default_stream_port),
        streaming_port: fallback(prev.streaming_port, info?.default_streaming_port),
        websocket_port: fallback(prev.websocket_port, info?.default_websocket_port),
        onvif_port: fallback(prev.onvif_port, info?.default_onvif_port),
        base_path: prev.base_path.trim() === "" && info?.default_base_path ? info.default_base_path : prev.base_path,
      };
    });
  };

  // ─── Form submission ────────────────────────────────────────────────────────

  const buildCreatePayload = (): VMSConfigurationCreate => ({
    name: form.name.trim(),
    description: form.description.trim() || undefined,
    provider: form.provider,
    protocol: form.protocol,
    host: form.host.trim(),
    api_port: requiredNum(form.api_port, "API Port"),
    stream_port: numOrUndefined(form.stream_port),
    streaming_port: numOrUndefined(form.streaming_port),
    websocket_port: numOrUndefined(form.websocket_port),
    onvif_port: numOrUndefined(form.onvif_port),
    base_path: form.base_path.trim() || undefined,
    api_version: form.api_version.trim() || undefined,
    username: form.username.trim() || undefined,
    password: form.password.trim() || undefined,
    authentication_type: form.authentication_type,
    connection_timeout: requiredNum(form.connection_timeout, "Connection Timeout"),
    read_timeout: requiredNum(form.read_timeout, "Read Timeout"),
    retry_count: requiredNum(form.retry_count, "Retry Count"),
    retry_delay: requiredNum(form.retry_delay, "Retry Delay"),
    ssl_verify: form.ssl_verify,
    is_enabled: form.is_enabled,
    is_default: form.is_default,
  });

  const buildUpdatePayload = (): VMSConfigurationUpdate => {
    const payload: VMSConfigurationUpdate = {
      name: form.name.trim(),
      description: form.description.trim() || undefined,
      provider: form.provider,
      protocol: form.protocol,
      host: form.host.trim(),
      api_port: requiredNum(form.api_port, "API Port"),
      stream_port: numOrUndefined(form.stream_port),
      streaming_port: numOrUndefined(form.streaming_port),
      websocket_port: numOrUndefined(form.websocket_port),
      onvif_port: numOrUndefined(form.onvif_port),
      base_path: form.base_path.trim() || undefined,
      api_version: form.api_version.trim() || undefined,
      username: form.username.trim() || undefined,
      authentication_type: form.authentication_type,
      connection_timeout: requiredNum(form.connection_timeout, "Connection Timeout"),
      read_timeout: requiredNum(form.read_timeout, "Read Timeout"),
      retry_count: requiredNum(form.retry_count, "Retry Count"),
      retry_delay: requiredNum(form.retry_delay, "Retry Delay"),
      ssl_verify: form.ssl_verify,
      is_enabled: form.is_enabled,
    };
    // Only send the password on update if the user typed one. Empty input
    // means "keep the existing password".
    if (form.password.trim()) {
      payload.password = form.password;
    }
    return payload;
  };

  const handleSave = async () => {
    setError(null);
    setSuccess(null);
    setTestResult(null);

    if (!form.name.trim() || !form.host.trim()) {
      setError("Name and Host are required.");
      return;
    }

    try {
      setBusy(true);
      if (editingId) {
        await updateVMSConfiguration(editingId, buildUpdatePayload());
        setSuccess("Configuration updated.");
      } else {
        await createVMSConfiguration(buildCreatePayload());
        setSuccess("Configuration created.");
      }
      resetForm();
      await reload();
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : err?.message ?? "Failed to save configuration");
    } finally {
      setBusy(false);
    }
  };

  const resetForm = () => {
    setForm(emptyForm(providers[0]?.id as VMSProviderType ?? "i2v"));
    setEditingId(null);
    setTestResult(null);
  };

  const startEdit = (config: VMSConfiguration) => {
    setEditingId(config.id);
    setTestResult(null);
    setError(null);
    setSuccess(null);
    setForm({
      name: config.name,
      description: config.description ?? "",
      provider: config.provider,
      protocol: config.protocol as ProtocolType,
      host: config.host,
      api_port: String(config.api_port),
      stream_port: config.stream_port != null ? String(config.stream_port) : "",
      streaming_port: config.streaming_port != null ? String(config.streaming_port) : "",
      websocket_port: config.websocket_port != null ? String(config.websocket_port) : "",
      onvif_port: config.onvif_port != null ? String(config.onvif_port) : "",
      base_path: config.base_path ?? "",
      api_version: config.api_version ?? "",
      username: config.username ?? "",
      password: "",
      authentication_type: config.authentication_type as FormState["authentication_type"],
      connection_timeout: String(config.connection_timeout),
      read_timeout: String(config.read_timeout),
      retry_count: String(config.retry_count),
      retry_delay: String(config.retry_delay),
      ssl_verify: config.ssl_verify,
      is_enabled: config.is_enabled,
      is_default: config.is_default,
    });
  };

  const handleDelete = async (config: VMSConfiguration) => {
    if (!window.confirm(`Delete VMS configuration "${config.name}"?`)) return;
    try {
      setBusy(true);
      await deleteVMSConfiguration(config.id);
      setSuccess(`Deleted "${config.name}".`);
      if (editingId === config.id) {
        resetForm();
      }
      await reload();
    } catch (err: any) {
      setError(err?.response?.data?.detail ?? err?.message ?? "Failed to delete configuration");
    } finally {
      setBusy(false);
    }
  };

  const handleSetDefault = async (config: VMSConfiguration) => {
    try {
      setBusy(true);
      await setDefaultVMSConfiguration(config.id);
      setSuccess(`Set "${config.name}" as default.`);
      await reload();
    } catch (err: any) {
      setError(err?.response?.data?.detail ?? err?.message ?? "Failed to set default");
    } finally {
      setBusy(false);
    }
  };

  const handleTest = async (config: VMSConfiguration) => {
    try {
      setBusy(true);
      setError(null);
      setSuccess(null);
      const result = await testVMSConnection(config.id);
      setTestResult(result);
      await reload();
    } catch (err: any) {
      setError(err?.response?.data?.detail ?? err?.message ?? "Connection test failed");
    } finally {
      setBusy(false);
    }
  };

  // ─── Shared style tokens (match AssetsManagementPage conventions) ──────────

const thStyle = (t: ThemeAny): React.CSSProperties => ({
  padding: `${t.spacing.sm} ${t.spacing.md}`,
  textAlign: "left",
  fontWeight: 600,
  fontSize: 12,
  textTransform: "uppercase",
  letterSpacing: 0.4,
  color: t.colors.textSecondary,
  background: t.colors.surface,
  borderBottom: `1px solid ${t.colors.border}`,
  whiteSpace: "nowrap",
});

const tdStyle = (t: ThemeAny): React.CSSProperties => ({
  padding: `${t.spacing.sm} ${t.spacing.md}`,
  fontSize: 13,
  verticalAlign: "middle",
  color: t.colors.textPrimary,
  background: t.colors.surface,
});
  const iconBtn = (color: string): React.CSSProperties => ({
    border: "none",
    borderRadius: 6,
    background: color,
    color: "#fff",
    cursor: "pointer",
    padding: "6px 10px",
    fontSize: 13,
    lineHeight: 1,
    height: 30,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
  });
 const primaryBtn: React.CSSProperties = {
  border: "none",

  borderRadius: 14,

  background:
    theme.mode === "dark"
      ? "linear-gradient(135deg,#00E5FF,#0077FF)"
      : "linear-gradient(135deg,#2563EB,#3B82F6)",

  color: "#ffffff",

  padding: "10px 18px",

  width: "fit-content",

  cursor: "pointer",

  fontSize: 14,

  fontWeight: 700,

  transition: "all .3s ease",

  boxShadow:
    theme.mode === "dark"
      ? "0 8px 25px rgba(0,229,255,.25)"
      : "0 8px 25px rgba(37,99,235,.20)",
};
  const secondaryBtn: React.CSSProperties = {
    border: `1px solid ${theme.colors.border}`,
    borderRadius: theme.radius.md,
    background: theme.colors.surface,
  color: theme.colors.textPrimary,
      padding: "0 18px",
    height: 40,
    cursor: "pointer",
    fontSize: 14,
    fontWeight: 600,
  };

  // Responsive grid helper: `cols` is the max columns on a desktop, and the
  // layout collapses to 2 columns on tablets and 1 column on phones.
  const responsiveGrid = (cols: number): React.CSSProperties => ({
    display: "grid",
    gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
    columnGap: theme.spacing.md,
    rowGap: theme.spacing.formFieldGap,
  });

  const cardStyle: React.CSSProperties = {
    border: `1px solid ${theme.colors.border}`,
    borderRadius: theme.radius.md,
    background: theme.colors.surfaceAlt,
    padding: theme.spacing.lg,
    display: "grid",
    rowGap: theme.spacing.formFieldGap,
  };

  const sectionTitleStyle: React.CSSProperties = {
    margin: 0,
    fontSize: 16,
    fontWeight: 700,
    color: theme.colors.textPrimary,
    letterSpacing: 0.2,
  };

  const sectionSubtitleStyle: React.CSSProperties = {
    margin: 0,
    fontSize: 12,
    color: theme.colors.textSecondary,
  };

  const checkboxRowStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 13,
    height: FIELD_HEIGHT,
  };

  const cardHeader = (title: string, subtitle?: string): React.ReactNode => (
    <div style={{ display: "grid", rowGap: 4 }}>
      <h3 style={sectionTitleStyle}>{title}</h3>
      {subtitle && <p style={sectionSubtitleStyle}>{subtitle}</p>}
    </div>
  );

  // ─── Render ─────────────────────────────────────────────────────────────────

  // CSS media-query injected once for true responsiveness. Uses a stable id so
  // hot-reload doesn't duplicate the rules.
  const responsiveCss = `
    @media (max-width: 1024px) {
      .vms-grid-3, .vms-grid-4 { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
      .vms-grid-2 { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
    }
    @media (max-width: 640px) {
      .vms-grid-2, .vms-grid-3, .vms-grid-4 { grid-template-columns: minmax(0, 1fr) !important; }
    }
  `;

  return (
    <div style={{ display: "grid", rowGap: theme.spacing.lg }}>
      <style>{responsiveCss}</style>

      {/* Status messages */}
      {error && (
        <div
          role="alert"
          style={{
            padding: `${theme.spacing.sm} ${theme.spacing.md}`,
            borderRadius: theme.radius.sm,
            background: `${theme.colors.danger}14`,
            border: `1px solid ${theme.colors.danger}`,
            color: theme.colors.danger,
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}
      {success && (
        <div
          role="status"
          style={{
            padding: `${theme.spacing.sm} ${theme.spacing.md}`,
            borderRadius: theme.radius.sm,
            background: `${theme.colors.success}14`,
            border: `1px solid ${theme.colors.success}`,
            color: theme.colors.success,
            fontSize: 13,
          }}
        >
          {success}
        </div>
      )}

      {/* ===================== General Information ===================== */}
      <div style={cardStyle}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: theme.spacing.md,
            flexWrap: "wrap",
          }}
        >
          {cardHeader(
            editingId ? "Edit VMS Configuration" : "General Information",
            editingId
              ? "Update the configuration details below."
              : "Name, describe, and pick the provider for this VMS connection."
          )}
          {editingId && (
            <button onClick={resetForm} style={secondaryBtn} disabled={busy}>
              Cancel
            </button>
          )}
        </div>
        <div className="vms-grid-3" style={responsiveGrid(3)}>
          <FloatingInput
            label="Name*"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <FloatingInput
            label="Description"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <FloatingSelect
            label="Provider*"
            value={form.provider}
            onChange={handleProviderChange}
            options={
              providerOptions.length > 0
                ? providerOptions
                : [{ label: "i2V VMS", value: "i2v" as VMSProviderType }]
            }
          />
        </div>
      </div>

      {/* ===================== Connection ===================== */}
      <div style={cardStyle}>
        {cardHeader(
          "Connection",
          "Network endpoints exposed by the VMS server."
        )}
        <div className="vms-grid-4" style={responsiveGrid(4)}>
          <FloatingSelect
            label="Protocol"
            value={form.protocol}
            onChange={(v) => setForm({ ...form, protocol: v })}
            options={[
              { label: "HTTPS", value: "https" as ProtocolType },
              { label: "HTTP", value: "http" as ProtocolType },
            ]}
          />
          <FloatingInput
            label="Host*"
            value={form.host}
            onChange={(e) => setForm({ ...form, host: e.target.value })}
          />
          <FloatingInput
            label="API Port*"
            type="number"
            value={form.api_port}
            onChange={(e) => setForm({ ...form, api_port: e.target.value })}
          />
          <FloatingInput
            label="RTSP Port"
            type="number"
            value={form.stream_port}
            onChange={(e) => setForm({ ...form, stream_port: e.target.value })}
          />
          <FloatingInput
            label="Streaming Port"
            type="number"
            value={form.streaming_port}
            onChange={(e) => setForm({ ...form, streaming_port: e.target.value })}
          />
          <FloatingInput
            label="WebSocket Port"
            type="number"
            value={form.websocket_port}
            onChange={(e) => setForm({ ...form, websocket_port: e.target.value })}
          />
          <FloatingInput
            label="ONVIF Port"
            type="number"
            value={form.onvif_port}
            onChange={(e) => setForm({ ...form, onvif_port: e.target.value })}
          />
          <FloatingInput
            label="Base Path"
            value={form.base_path}
            onChange={(e) => setForm({ ...form, base_path: e.target.value })}
            placeholder={selectedProvider?.default_base_path}
          />
          <FloatingInput
            label="API Version"
            value={form.api_version}
            onChange={(e) => setForm({ ...form, api_version: e.target.value })}
          />
        </div>
      </div>

      {/* ===================== Authentication ===================== */}
      <div style={cardStyle}>
        {cardHeader(
          "Authentication",
          "Credentials used when connecting to the VMS. Passwords are encrypted at rest."
        )}
        <div className="vms-grid-2" style={responsiveGrid(2)}>
          <FloatingInput
            label="Username"
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
          />
          <FloatingInput
            label={editingId ? "Password (leave blank to keep)" : "Password"}
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
          <FloatingSelect
            label="Authentication Type"
            value={form.authentication_type}
            onChange={(v) => setForm({ ...form, authentication_type: v })}
            options={[
              { label: "Basic", value: "basic" as const },
              { label: "Token", value: "token" as const },
              { label: "OAuth", value: "oauth" as const },
              { label: "Custom", value: "custom" as const },
            ]}
          />
        </div>
      </div>

      {/* ===================== Advanced Settings ===================== */}
      <div style={cardStyle}>
        {cardHeader(
          "Advanced Settings",
          "Tuning parameters for slow networks or self-signed certificates."
        )}
        <div className="vms-grid-4" style={responsiveGrid(4)}>
          <FloatingInput
            label="Connection Timeout (s)"
            type="number"
            value={form.connection_timeout}
            onChange={(e) => setForm({ ...form, connection_timeout: e.target.value })}
          />
          <FloatingInput
            label="Read Timeout (s)"
            type="number"
            value={form.read_timeout}
            onChange={(e) => setForm({ ...form, read_timeout: e.target.value })}
          />
          <FloatingInput
            label="Retry Count"
            type="number"
            value={form.retry_count}
            onChange={(e) => setForm({ ...form, retry_count: e.target.value })}
          />
          <FloatingInput
            label="Retry Delay (s)"
            type="number"
            value={form.retry_delay}
            onChange={(e) => setForm({ ...form, retry_delay: e.target.value })}
          />
          <label style={checkboxRowStyle}>
            <input
              type="checkbox"
              checked={form.ssl_verify}
              onChange={(e) => setForm({ ...form, ssl_verify: e.target.checked })}
            />
            Verify SSL certificate
          </label>
        </div>

        {/* Flags + actions footer */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: theme.spacing.md,
            marginTop: theme.spacing.md,
            paddingTop: theme.spacing.formFieldGap,
            borderTop: `1px solid ${theme.colors.border}`,
            flexWrap: "wrap",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: theme.spacing.lg,
              flexWrap: "wrap",
            }}
          >
            <label style={{ ...checkboxRowStyle, height: "auto" }}>
              <input
                type="checkbox"
                checked={form.is_enabled}
                onChange={(e) => setForm({ ...form, is_enabled: e.target.checked })}
              />
              Enabled
            </label>
            {!editingId && (
              <label style={{ ...checkboxRowStyle, height: "auto" }}>
                <input
                  type="checkbox"
                  checked={form.is_default}
                  onChange={(e) => setForm({ ...form, is_default: e.target.checked })}
                />
                Set as Default
              </label>
            )}
          </div>

          <div style={{ display: "flex", gap: theme.spacing.sm, flexWrap: "wrap" }}>
            <button
              onClick={() => {
                const config = editingId
                  ? configurations.find((c) => c.id === editingId)
                  : undefined;
                if (config) {
                  void handleTest(config);
                }
              }}
              disabled={busy || !editingId}
              style={{
                ...secondaryBtn,
                opacity: busy || !editingId ? 0.6 : 1,
                cursor: busy || !editingId ? "not-allowed" : "pointer",
              }}
              title={editingId ? "Test this configuration" : "Save the configuration first to test the connection"}
            >
              Test Connection
            </button>
            <button onClick={handleSave} disabled={busy} style={primaryBtn}>
              {busy ? "Saving..." : editingId ? "Save Changes" : "Save Configuration"}
            </button>
          </div>
        </div>
      </div>

      {/* ===================== Test Result ===================== */}
      {testResult && (
        <div
          style={{
            ...cardStyle,
            borderColor: testResult.success ? theme.colors.success : theme.colors.danger,
            rowGap: theme.spacing.sm,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: theme.spacing.md,
              flexWrap: "wrap",
            }}
          >
            <h3 style={sectionTitleStyle}>Test Result</h3>
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                padding: "4px 10px",
                borderRadius: 999,
                color: "#fff",
                background: testResult.success ? theme.colors.success : theme.colors.danger,
              }}
            >
              {testResult.success ? "SUCCESS" : "FAILED"}
            </span>
          </div>
          <div className="vms-grid-2" style={responsiveGrid(2)}>
            <DetailRow label="Provider" value={testResult.provider} />
            <DetailRow label="Connection" value={testResult.connection_status} />
            <DetailRow label="Authentication" value={testResult.authentication_status} />
            <DetailRow label="Server version" value={testResult.server_version ?? "—"} />
            <DetailRow label="API version" value={testResult.api_version ?? "—"} />
            <DetailRow
              label="Cameras"
              value={testResult.camera_count != null ? String(testResult.camera_count) : "—"}
            />
            <DetailRow
              label="Response time"
              value={testResult.response_time_ms != null ? `${testResult.response_time_ms} ms` : "—"}
            />
            <DetailRow label="Tested at" value={new Date(testResult.tested_at).toLocaleString()} />
          </div>
          <DetailRow label="Message" value={testResult.message} />
          {testResult.error && (
            <div
              style={{
                color: theme.colors.danger,
                fontFamily: "monospace",
                fontSize: 12,
                padding: theme.spacing.sm,
                background: `${theme.colors.danger}10`,
                borderRadius: theme.radius.sm,
              }}
            >
              {testResult.error}
            </div>
          )}
        </div>
      )}

      {/* ===================== Existing Configurations ===================== */}
      <div style={{ ...cardStyle, padding: 0, overflow: "hidden" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: theme.spacing.md,
            padding: theme.spacing.lg,
            borderBottom: `1px solid ${theme.colors.border}`,
            flexWrap: "wrap",
          }}
        >
          {cardHeader(
            "Existing Configurations",
            "Manage saved VMS configurations. One configuration can be marked as default."
          )}
          <span
            style={{
              fontSize: 12,
              fontWeight: 600,
              padding: "4px 10px",
              borderRadius: 999,
              background: theme.colors.surface,
              border: `1px solid ${theme.colors.border}`,
              color: theme.colors.textSecondary,
            }}
          >
            {configurations.length} total
          </span>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              tableLayout: "auto",
            }}
          >
            <colgroup>
              <col style={{ width: "20%" }} />
              <col style={{ width: "10%" }} />
              <col style={{ width: "18%" }} />
              <col style={{ width: "8%" }} />
              <col style={{ width: "7%" }} />
              <col style={{ width: "7%" }} />
              <col style={{ width: "7%" }} />
              <col style={{ width: "12%" }} />
              <col style={{ width: "12%" }} />
              <col style={{ width: "1%" }} />
            </colgroup>
            <thead style={{ background: theme.colors.surface }}>
              <tr>
                <th style={thStyle(theme)}>Name</th>
                <th style={thStyle(theme)}>Provider</th>
                <th style={thStyle(theme)}>Host</th>
                <th style={thStyle(theme)}>API Port</th>
                <th style={thStyle(theme)}>Default</th>
                <th style={thStyle(theme)}>Enabled</th>
                <th style={thStyle(theme)}>Cameras</th>
                <th style={thStyle(theme)}>Last Test</th>
                <th style={thStyle(theme)}>Last Sync</th>
                <th style={{ ...thStyle(theme), textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {configurations.map((config) => {
                const isDefault = config.id === defaultId;
                return (
                  <tr
                    key={config.id}
                    style={{ borderTop: `1px solid ${theme.colors.border}`, height: 56 }}
                  >
                    <td style={tdStyle(theme)}>
                      <div style={{ fontWeight: 600 }}>{config.name}</div>
                      {config.description && (
                        <div
                          style={{
                            fontSize: 11,
                            color: theme.colors.textSecondary,
                            marginTop: 2,
                          }}
                        >
                          {config.description}
                        </div>
                      )}
                    </td>
                    <td style={tdStyle(theme)}>{config.provider}</td>
                    <td style={tdStyle(theme)}>
                      {config.protocol}://{config.host}
                    </td>
                    <td style={tdStyle(theme)}>{config.api_port}</td>
                    <td style={tdStyle(theme)}>{isDefault ? "Yes" : "—"}</td>
                    <td style={tdStyle(theme)}>{config.is_enabled ? "Yes" : "No"}</td>
                    <td style={tdStyle(theme)}>{config.camera_count ?? "—"}</td>
                    <td style={tdStyle(theme)}>
                      {config.last_connected_at
                        ? new Date(config.last_connected_at).toLocaleString()
                        : "—"}
                    </td>
                    <td style={tdStyle(theme)}>
                      {config.last_successful_sync_at
                        ? new Date(config.last_successful_sync_at).toLocaleString()
                        : "—"}
                    </td>
                    <td style={{ ...tdStyle(theme), textAlign: "right", whiteSpace: "nowrap" }}>
                      <div
                        style={{
                          display: "inline-flex",
                          gap: 6,
                          alignItems: "center",
                          justifyContent: "flex-end",
                        }}
                      >
                        <button
                          onClick={() => handleTest(config)}
                          style={iconBtn(theme.colors.primary)}
                          disabled={busy}
                          title="Test connection"
                        >
                          Test
                        </button>
                        {!isDefault && (
                          <button
                            onClick={() => handleSetDefault(config)}
                            style={iconBtn(theme.colors.success)}
                            disabled={busy}
                            title="Set as default"
                          >
                            ★
                          </button>
                        )}
                       <button
  onClick={() => startEdit(config)}
  disabled={busy}
  title="Edit"
  style={{
    background: "transparent",
    border: "none",
    padding: 0,
    cursor: busy ? "not-allowed" : "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  }}
>
  <Pencil
    size={18}
    color={theme.colors.primary}
    strokeWidth={2.2}
  />
</button>

<button
  onClick={() => handleDelete(config)}
  disabled={busy}
  title="Delete"
  style={{
    background: "transparent",
    border: "none",
    padding: 0,
    cursor: busy ? "not-allowed" : "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  }}
>
  <Trash2
    size={18}
    color={theme.colors.primary}
    strokeWidth={2.2}
  />
</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {configurations.length === 0 && !loading && (
                <tr>
                  <td colSpan={10}>
                    <div
                      style={{
                        padding: `${theme.spacing.xl ?? "32px"} ${theme.spacing.lg}`,
                        textAlign: "center",
                        color: theme.colors.textSecondary,
                        display: "grid",
                        rowGap: 6,
                      }}
                    >
                      <div style={{ fontSize: 15, fontWeight: 600, color: theme.colors.textPrimary }}>
                        No VMS configurations yet
                      </div>
                      <div style={{ fontSize: 13 }}>
                        Fill in the form above and click <strong>Save Configuration</strong> to add your first VMS connection.
                      </div>
                    </div>
                  </td>
                </tr>
              )}
              {loading && (
                <tr>
                  <td
                    colSpan={10}
                    style={{
                      padding: theme.spacing.lg,
                      textAlign: "center",
                      color: theme.colors.textSecondary,
                    }}
                  >
                    Loading...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── Tiny presentational helper ───────────────────────────────────────────────

function DetailRow({ label, value }: { label: string; value: string }) {
  const { theme } = useTheme();
  return (
    <div style={{ display: "flex", gap: theme.spacing.md, fontSize: 13 }}>
      <span style={{ width: 160, color: theme.colors.textSecondary }}>{label}</span>
      <span style={{ flex: 1 }}>{value}</span>
    </div>
  );
}
