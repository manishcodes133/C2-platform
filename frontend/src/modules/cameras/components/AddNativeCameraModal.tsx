/**
 * AddNativeCameraModal
 * ====================
 * Add / edit a C2-native IP camera (ONVIF or manual RTSP).
 *
 * Layout mirrors the Assets "Add New Asset" modal: configuration form on the
 * left, the shared LocationPicker on the right.
 *
 * Security: passwords live only in this component's state while it is open,
 * are never logged, and are cleared on close. The backend never returns them.
 */

import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { CheckCircle2, Loader2, Radar, RefreshCw, Search, Wifi, X, XCircle } from "lucide-react";

import LocationPicker from "../../../components/layout/LocationPicker";
import { useTheme } from "../../../context/ThemeContext";
import {
  type NativeCamera,
  type NativeCameraCapabilities,
  type NativeCameraCreate,
  type NativeCameraUpdate,
  type NativeConnectionType,
  type OnvifInspectResult,
  createNativeCamera,
  discoverOnvif,
  getNativeCamera,
  inspectOnvif,
  nativeCameraCapabilities,
  nativeErrorMessage,
  testRtsp,
  updateNativeCamera,
} from "../api/nativeCameras";

type Props = {
  open: boolean;
  /** When set, the modal edits this native camera (DB id). */
  editCameraId?: string | null;
  onClose: () => void;
  onSaved: (camera: NativeCamera) => void;
};

type FormState = {
  connectionType: NativeConnectionType;
  name: string;
  cameraId: string;
  ipAddress: string;
  onvifPort: string;
  cameraPort: string;
  rtspPort: string;
  username: string;
  password: string;
  rtspMode: "url" | "path";
  rtspUrl: string;
  rtspPath: string;
  subStream: string;
  profileToken: string;
  subProfileToken: string;
  manufacturer: string;
  model: string;
  serialNumber: string;
  firmwareVersion: string;
  description: string;
  location: string;
  latitude: number | null;
  longitude: number | null;
};

const EMPTY: FormState = {
  connectionType: "onvif",
  name: "",
  cameraId: "",
  ipAddress: "",
  onvifPort: "80",
  cameraPort: "",
  rtspPort: "554",
  username: "",
  password: "",
  rtspMode: "url",
  rtspUrl: "",
  rtspPath: "",
  subStream: "",
  profileToken: "",
  subProfileToken: "",
  manufacturer: "",
  model: "",
  serialNumber: "",
  firmwareVersion: "",
  description: "",
  location: "",
  latitude: null,
  longitude: null,
};

const CAMERA_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const IPV4_RE = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;

const isValidIp = (value: string) => IPV4_RE.test(value) || (value.includes(":") && /^[0-9a-fA-F:[\]]+$/.test(value));
const toPort = (value: string): number | null => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : null;
};
const orNull = (value: string) => (value.trim() ? value.trim() : null);

type Feedback = { kind: "ok" | "error" | "info"; text: string } | null;

export default function AddNativeCameraModal({ open, editCameraId, onClose, onSaved }: Props) {
  const { theme } = useTheme();
  const isEdit = !!editCameraId;

  const [form, setForm] = useState<FormState>(EMPTY);
  const [original, setOriginal] = useState<NativeCamera | null>(null);
  const [caps, setCaps] = useState<NativeCameraCapabilities | null>(null);
  const [inspect, setInspect] = useState<OnvifInspectResult | null>(null);
  const [busy, setBusy] = useState<null | "load" | "discover" | "inspect" | "test" | "save">(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const clearError = (key: string) =>
    setErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });

  // Editing a field clears its stale validation message.
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    clearError(key);
  };

  // Load capabilities (and the camera, when editing) each time the modal opens.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setForm(EMPTY);
    setOriginal(null);
    setInspect(null);
    setFeedback(null);
    setErrors({});
    setBusy("load");
    (async () => {
      try {
        const capsRes = await nativeCameraCapabilities();
        if (cancelled) return;
        setCaps(capsRes.data);
        if (editCameraId) {
          const { data } = await getNativeCamera(editCameraId);
          if (cancelled) return;
          setOriginal(data);
          setForm({
            ...EMPTY,
            connectionType: data.connection_type,
            name: data.name,
            cameraId: data.camera_id,
            ipAddress: data.ip_address ?? "",
            onvifPort: data.onvif_port ? String(data.onvif_port) : "80",
            cameraPort: data.camera_port ? String(data.camera_port) : "",
            rtspPort: data.rtsp_port ? String(data.rtsp_port) : "554",
            username: data.username ?? "",
            rtspMode: "path",
            rtspPath: data.rtsp_path ?? "",
            subStream: data.sub_stream_path ?? "",
            profileToken: data.onvif_profile_token ?? "",
            subProfileToken: data.onvif_sub_profile_token ?? "",
            manufacturer: data.manufacturer ?? "",
            model: data.model ?? "",
            serialNumber: data.serial_number ?? "",
            firmwareVersion: data.firmware_version ?? "",
            description: data.description ?? "",
            location: data.location ?? "",
            latitude: data.latitude,
            longitude: data.longitude,
          });
        }
      } catch (err) {
        if (!cancelled) setFeedback({ kind: "error", text: nativeErrorMessage(err, "Failed to load camera settings") });
      } finally {
        if (!cancelled) setBusy(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, editCameraId]);

  const close = () => {
    if (busy === "save") return;
    setForm(EMPTY); // drop the password from memory
    onClose();
  };

  // ─── Validation ─────────────────────────────────────────────────────────────

  const validate = (forSave: boolean): Record<string, string> => {
    const e: Record<string, string> = {};
    if (forSave && !form.name.trim()) e.name = "Camera name is required";
    if (forSave && !isEdit && !CAMERA_ID_RE.test(form.cameraId.trim()))
      e.cameraId = "1–64 letters, digits, '.', '_' or '-'";
    if (!isValidIp(form.ipAddress.trim())) e.ipAddress = "Enter a valid IP address";
    if (form.connectionType === "onvif" && !toPort(form.onvifPort)) e.onvifPort = "Port 1–65535";
    if (form.connectionType === "rtsp") {
      if (!toPort(form.rtspPort)) e.rtspPort = "Port 1–65535";
      if (form.cameraPort && !toPort(form.cameraPort)) e.cameraPort = "Port 1–65535";
      if (form.rtspMode === "url" && !/^rtsp:\/\//i.test(form.rtspUrl.trim()))
        e.rtspUrl = "Enter a complete rtsp:// URL";
      if (form.rtspMode === "path" && !form.rtspPath.trim()) e.rtspPath = "Enter the RTSP path";
    }
    if (forSave && form.connectionType === "onvif" && !form.profileToken)
      e.profileToken = "Retrieve camera information and select a profile";
    return e;
  };

  const runValidation = (forSave: boolean) => {
    const e = validate(forSave);
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const selectedProfile = useMemo(
    () => inspect?.profiles.find((p) => p.token === form.profileToken) ?? null,
    [inspect, form.profileToken]
  );

  // ─── Actions ────────────────────────────────────────────────────────────────

  const credentials = () => ({
    username: orNull(form.username),
    // In edit mode an empty password means "unchanged": send nothing.
    password: form.password ? form.password : null,
  });

  const handleDiscover = async () => {
    if (!isValidIp(form.ipAddress.trim())) {
      setErrors({ ipAddress: "Enter a valid IP address" });
      return;
    }
    clearError("ipAddress");
    setBusy("discover");
    setFeedback(null);
    try {
      const { data } = await discoverOnvif(form.ipAddress.trim());
      if (data.found && data.onvif_ports.length) {
        set("onvifPort", String(data.onvif_ports[0]));
        setFeedback({ kind: "ok", text: `ONVIF device found (port ${data.onvif_ports[0]})` });
      } else {
        setFeedback({ kind: "info", text: data.message || "No discovery answer; enter the ONVIF port manually" });
      }
    } catch (err) {
      setFeedback({ kind: "error", text: nativeErrorMessage(err, "Discovery failed") });
    } finally {
      setBusy(null);
    }
  };

  const handleInspect = async () => {
    if (!runValidation(false)) return;
    setBusy("inspect");
    setFeedback(null);
    try {
      const { data } = await inspectOnvif({
        ip_address: form.ipAddress.trim(),
        onvif_port: toPort(form.onvifPort) ?? 80,
        ...credentials(),
      });
      setInspect(data);
      const usable = data.profiles.filter((p) => p.rtsp_path);
      setForm((prev) => ({
        ...prev,
        manufacturer: prev.manufacturer || data.manufacturer || "",
        model: prev.model || data.model || "",
        serialNumber: prev.serialNumber || data.serial_number || "",
        firmwareVersion: prev.firmwareVersion || data.firmware_version || "",
        profileToken: usable.some((p) => p.token === prev.profileToken) ? prev.profileToken : usable[0]?.token ?? "",
        subProfileToken: usable.some((p) => p.token === prev.subProfileToken)
          ? prev.subProfileToken
          : usable[1]?.token ?? "",
      }));
      setFeedback({
        kind: usable.length ? "ok" : "error",
        text: usable.length
          ? `${data.manufacturer ?? "Camera"} ${data.model ?? ""} — ${usable.length} stream profile(s)`
          : "The camera returned no usable RTSP stream profiles",
      });
    } catch (err) {
      setFeedback({ kind: "error", text: nativeErrorMessage(err, "Could not retrieve camera information") });
    } finally {
      setBusy(null);
    }
  };

  const handleTest = async () => {
    if (!runValidation(false)) return;
    let source: { rtsp_port: number; rtsp_url?: string | null; rtsp_path?: string | null };
    if (form.connectionType === "onvif") {
      if (!selectedProfile?.rtsp_path) {
        setErrors({ profileToken: "Retrieve camera information and select a profile" });
        return;
      }
      source = { rtsp_port: selectedProfile.rtsp_port ?? 554, rtsp_path: selectedProfile.rtsp_path };
    } else {
      source =
        form.rtspMode === "url"
          ? { rtsp_port: toPort(form.rtspPort) ?? 554, rtsp_url: form.rtspUrl.trim() }
          : { rtsp_port: toPort(form.rtspPort) ?? 554, rtsp_path: form.rtspPath.trim() };
    }
    if (isEdit && !form.password && original?.has_password) {
      setFeedback({ kind: "info", text: "Enter the password to test new settings, or save and use Test Connection in the list" });
      return;
    }
    setBusy("test");
    setFeedback(null);
    try {
      const { data } = await testRtsp({ ip_address: form.ipAddress.trim(), ...source, ...credentials() });
      setFeedback({
        kind: data.ok ? "ok" : "error",
        text: data.ok
          ? `Stream reachable${data.video_codec ? ` (${data.video_codec}${data.has_audio ? " + audio" : ""})` : ""}`
          : data.message,
      });
    } catch (err) {
      setFeedback({ kind: "error", text: nativeErrorMessage(err, "Connection test failed") });
    } finally {
      setBusy(null);
    }
  };

  const buildCreate = (): NativeCameraCreate => {
    const base: NativeCameraCreate = {
      connection_type: form.connectionType,
      camera_id: form.cameraId.trim(),
      name: form.name.trim(),
      ip_address: form.ipAddress.trim(),
      ...credentials(),
      manufacturer: orNull(form.manufacturer),
      model: orNull(form.model),
      serial_number: orNull(form.serialNumber),
      firmware_version: orNull(form.firmwareVersion),
      description: orNull(form.description),
      location: orNull(form.location),
      latitude: form.latitude,
      longitude: form.longitude,
    };
    if (form.connectionType === "onvif") {
      return {
        ...base,
        onvif_port: toPort(form.onvifPort) ?? 80,
        onvif_profile_token: form.profileToken,
        onvif_sub_profile_token: form.subProfileToken || null,
      };
    }
    const sub = form.subStream.trim();
    return {
      ...base,
      camera_port: toPort(form.cameraPort),
      rtsp_port: toPort(form.rtspPort) ?? 554,
      ...(form.rtspMode === "url" ? { rtsp_url: form.rtspUrl.trim() } : { rtsp_path: form.rtspPath.trim() }),
      ...(sub ? (/^rtsp:\/\//i.test(sub) ? { sub_stream_url: sub } : { sub_stream_path: sub }) : {}),
    };
  };

  /** Only the fields that changed, so unchanged connection settings are not re-probed. */
  const buildUpdate = (): NativeCameraUpdate => {
    const o = original!;
    const u: NativeCameraUpdate = {};
    const diff = <K extends keyof NativeCameraUpdate>(key: K, next: NativeCameraUpdate[K], prev: unknown) => {
      if ((next ?? null) !== (prev ?? null)) u[key] = next;
    };
    diff("name", form.name.trim(), o.name);
    diff("ip_address", form.ipAddress.trim(), o.ip_address);
    diff("username", orNull(form.username), o.username);
    if (form.password) u.password = form.password;
    diff("manufacturer", orNull(form.manufacturer), o.manufacturer);
    diff("model", orNull(form.model), o.model);
    diff("serial_number", orNull(form.serialNumber), o.serial_number);
    diff("firmware_version", orNull(form.firmwareVersion), o.firmware_version);
    diff("description", orNull(form.description), o.description);
    diff("location", orNull(form.location), o.location);
    diff("latitude", form.latitude, o.latitude);
    diff("longitude", form.longitude, o.longitude);
    if (form.connectionType === "onvif") {
      diff("onvif_port", toPort(form.onvifPort), o.onvif_port);
      diff("onvif_profile_token", form.profileToken || null, o.onvif_profile_token);
      diff("onvif_sub_profile_token", form.subProfileToken || null, o.onvif_sub_profile_token);
    } else {
      diff("camera_port", toPort(form.cameraPort), o.camera_port);
      diff("rtsp_port", toPort(form.rtspPort) ?? undefined, o.rtsp_port);
      if (form.rtspMode === "url" && form.rtspUrl.trim()) u.rtsp_url = form.rtspUrl.trim();
      else diff("rtsp_path", orNull(form.rtspPath), o.rtsp_path);
      const sub = form.subStream.trim();
      if (/^rtsp:\/\//i.test(sub)) u.sub_stream_url = sub;
      else diff("sub_stream_path", orNull(sub), o.sub_stream_path);
    }
    return u;
  };

  const handleSave = async () => {
    if (!runValidation(true)) return;
    setBusy("save");
    setFeedback(null);
    try {
      let saved: NativeCamera;
      if (isEdit && original) {
        const changes = buildUpdate();
        if (Object.keys(changes).length === 0) {
          setBusy(null);
          close();
          return;
        }
        saved = (await updateNativeCamera(original.id, changes)).data;
      } else {
        saved = (await createNativeCamera(buildCreate())).data;
      }
      setForm(EMPTY);
      onSaved(saved);
    } catch (err) {
      setFeedback({ kind: "error", text: nativeErrorMessage(err, "The camera could not be saved") });
    } finally {
      setBusy(null);
    }
  };

  if (!open) return null;

  // ─── Styles ─────────────────────────────────────────────────────────────────

  const c = theme.colors;
  const cyan = c.primary || "#00E5FF";
  const inputStyle = (invalid?: boolean): CSSProperties => ({
    width: "100%",
    boxSizing: "border-box",
    background: c.background,
    border: `1px solid ${invalid ? c.danger || "#ef4444" : c.border}`,
    borderRadius: 8,
    color: c.textPrimary,
    padding: "8px 10px",
    fontSize: 13,
    outline: "none",
  });
  const buttonStyle = (variant: "primary" | "ghost" | "accent", disabled = false): CSSProperties => ({
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 8,
    padding: "8px 12px",
    fontSize: 12,
    fontWeight: 600,
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.55 : 1,
    border: `1px solid ${variant === "ghost" ? c.border : cyan}`,
    background: variant === "primary" ? cyan : variant === "accent" ? "rgba(0,229,255,0.12)" : "transparent",
    color: variant === "primary" ? "#001018" : variant === "accent" ? cyan : c.textPrimary,
  });
  const sectionTitle: CSSProperties = {
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: cyan,
    margin: "14px 0 8px",
  };

  const grid2: CSSProperties = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 };

  const disabledAll = busy !== null || caps?.schema_ready === false;
  const usableProfiles = inspect?.profiles.filter((p) => p.rtsp_path) ?? [];
  const editingOnvifWithoutInspect = isEdit && form.connectionType === "onvif" && !inspect;

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 5000,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        background: "rgba(2,6,23,0.72)",
        backdropFilter: "blur(2px)",
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? "Edit Camera" : "Add Camera"}
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          width: "min(1180px, calc(100vw - 48px))",
          maxHeight: "calc(100vh - 48px)",
          display: "flex",
          flexDirection: "column",
          background: c.surface,
          border: `1px solid ${cyan}55`,
          borderRadius: 14,
          boxShadow: `0 25px 70px rgba(0,0,0,0.55), 0 0 0 1px ${cyan}22`,
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "14px 18px",
            borderBottom: `1px solid ${c.border}`,
          }}
        >
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: c.textPrimary }}>
              {isEdit ? "Edit Camera" : "Add Camera"}
            </div>
            <div style={{ marginTop: 3, fontSize: 11, color: c.textSecondary }}>
              C2 Native · {form.connectionType === "onvif" ? "ONVIF" : "Manual RTSP"} configuration
            </div>
          </div>
          <button
            type="button"
            onClick={close}
            disabled={busy === "save"}
            aria-label="Close add camera form"
            style={{ ...buttonStyle("ghost"), width: 34, height: 34, padding: 0 }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1.05fr) minmax(0, 1fr)",
            gap: 18,
            padding: 18,
            overflow: "auto",
            minHeight: 0,
          }}
        >
          {/* Left: configuration */}
          <div style={{ minWidth: 0 }}>
            {caps && !caps.schema_ready && (
              <Banner kind="error" theme={theme}>
                Native camera support needs the database migration. Ask an administrator to apply it.
              </Banner>
            )}
            {caps && caps.schema_ready && !caps.allowlist_configured && (
              <Banner kind="error" theme={theme}>
                Camera networks are not configured (NATIVE_CAMERA_ALLOWED_NETWORKS). Cameras cannot be added until
                an administrator sets it.
              </Banner>
            )}

            {/* Connection type */}
            <div style={sectionTitle}>Connection method</div>
            <div style={{ display: "flex", gap: 8 }}>
              {(["onvif", "rtsp"] as NativeConnectionType[]).map((type) => {
                const active = form.connectionType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    disabled={isEdit || disabledAll}
                    onClick={() => {
                      set("connectionType", type);
                      setErrors({});
                      setFeedback(null);
                    }}
                    style={{
                      ...buttonStyle(active ? "accent" : "ghost", isEdit && !active),
                      flex: 1,
                      padding: "10px 12px",
                    }}
                  >
                    {type === "onvif" ? <Radar size={14} /> : <Wifi size={14} />}
                    {type === "onvif" ? "ONVIF Camera (Recommended)" : "Manual RTSP"}
                  </button>
                );
              })}
            </div>

            <div style={sectionTitle}>Camera</div>
            <div style={grid2}>
              <Field label="Camera Name *" error={errors.name}>
                <input style={inputStyle(!!errors.name)} value={form.name} maxLength={255}
                  onChange={(e) => set("name", e.target.value)} />
              </Field>
              <Field label="Camera ID *" error={errors.cameraId} hint={isEdit ? "Cannot be changed" : undefined}>
                <input style={inputStyle(!!errors.cameraId)} value={form.cameraId} maxLength={64} disabled={isEdit}
                  onChange={(e) => set("cameraId", e.target.value)} />
              </Field>
            </div>

            <div style={sectionTitle}>Connection</div>
            <div style={grid2}>
              <Field label="IP Address *" error={errors.ipAddress}>
                <input style={inputStyle(!!errors.ipAddress)} value={form.ipAddress} placeholder="192.168.1.64"
                  onChange={(e) => set("ipAddress", e.target.value)} />
              </Field>
              {form.connectionType === "onvif" ? (
                <Field label="ONVIF Port *" error={errors.onvifPort}>
                  <input style={inputStyle(!!errors.onvifPort)} value={form.onvifPort} inputMode="numeric"
                    onChange={(e) => set("onvifPort", e.target.value)} />
                </Field>
              ) : (
                <div style={grid2}>
                  <Field label="Camera Port" error={errors.cameraPort}>
                    <input style={inputStyle(!!errors.cameraPort)} value={form.cameraPort} inputMode="numeric"
                      placeholder="80" onChange={(e) => set("cameraPort", e.target.value)} />
                  </Field>
                  <Field label="RTSP Port *" error={errors.rtspPort}>
                    <input style={inputStyle(!!errors.rtspPort)} value={form.rtspPort} inputMode="numeric"
                      onChange={(e) => set("rtspPort", e.target.value)} />
                  </Field>
                </div>
              )}
              <Field label="Username">
                <input style={inputStyle()} value={form.username} autoComplete="off"
                  onChange={(e) => set("username", e.target.value)} />
              </Field>
              <Field label="Password" hint={isEdit && original?.has_password ? "Leave blank to keep the stored password" : undefined}>
                <input style={inputStyle()} type="password" value={form.password} autoComplete="new-password"
                  placeholder={isEdit && original?.has_password ? "••••••••" : ""}
                  onChange={(e) => set("password", e.target.value)} />
              </Field>
            </div>

            {form.connectionType === "onvif" ? (
              <>
                <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                  <button type="button" style={buttonStyle("ghost", disabledAll)} disabled={disabledAll} onClick={handleDiscover}>
                    {busy === "discover" ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
                    Discover Camera
                  </button>
                  <button type="button" style={buttonStyle("accent", disabledAll)} disabled={disabledAll} onClick={handleInspect}>
                    {busy === "inspect" ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                    Retrieve Camera Information
                  </button>
                  <button type="button" style={buttonStyle("ghost", disabledAll || !selectedProfile)}
                    disabled={disabledAll || !selectedProfile} onClick={handleTest}>
                    {busy === "test" ? <Loader2 size={13} className="animate-spin" /> : <Wifi size={13} />}
                    Test Connection
                  </button>
                </div>

                <div style={sectionTitle}>Stream profile</div>
                {editingOnvifWithoutInspect ? (
                  <div style={{ fontSize: 12, color: c.textSecondary }}>
                    Current profile: <strong style={{ color: c.textPrimary }}>{original?.onvif_profile_name || form.profileToken || "-"}</strong>.
                    Retrieve camera information to change it.
                  </div>
                ) : (
                  <div style={grid2}>
                    <Field label="Main Stream *" error={errors.profileToken}>
                      <select style={inputStyle(!!errors.profileToken)} value={form.profileToken}
                        disabled={!usableProfiles.length} onChange={(e) => set("profileToken", e.target.value)}>
                        <option value="">{usableProfiles.length ? "Select a profile" : "Retrieve camera information first"}</option>
                        {usableProfiles.map((p) => (
                          <option key={p.token} value={p.token}>
                            {p.name}{p.resolution ? ` · ${p.resolution}` : ""}{p.encoding ? ` · ${p.encoding}` : ""}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Sub Stream (optional)">
                      <select style={inputStyle()} value={form.subProfileToken} disabled={!usableProfiles.length}
                        onChange={(e) => set("subProfileToken", e.target.value)}>
                        <option value="">None</option>
                        {usableProfiles.filter((p) => p.token !== form.profileToken).map((p) => (
                          <option key={p.token} value={p.token}>
                            {p.name}{p.resolution ? ` · ${p.resolution}` : ""}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                )}
              </>
            ) : (
              <>
                <div style={sectionTitle}>RTSP source</div>
                <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                  {(["url", "path"] as const).map((mode) => (
                    <button key={mode} type="button" disabled={disabledAll}
                      onClick={() => set("rtspMode", mode)}
                      style={{ ...buttonStyle(form.rtspMode === mode ? "accent" : "ghost", disabledAll), flex: 1 }}>
                      {mode === "url" ? "Complete RTSP URL" : "RTSP Path"}
                    </button>
                  ))}
                </div>
                {form.rtspMode === "url" ? (
                  <Field label="Main Stream URL *" error={errors.rtspUrl}
                    hint="e.g. rtsp://192.168.1.64:554/Streaming/Channels/101 — credentials go in the fields above">
                    <input style={inputStyle(!!errors.rtspUrl)} value={form.rtspUrl} autoComplete="off"
                      onChange={(e) => set("rtspUrl", e.target.value)} />
                  </Field>
                ) : (
                  <Field label="Main Stream Path *" error={errors.rtspPath} hint="e.g. /Streaming/Channels/101 (camera-specific)">
                    <input style={inputStyle(!!errors.rtspPath)} value={form.rtspPath}
                      onChange={(e) => set("rtspPath", e.target.value)} />
                  </Field>
                )}
                <div style={{ marginTop: 10 }}>
                  <Field label="Sub Stream URL or Path (optional)">
                    <input style={inputStyle()} value={form.subStream} autoComplete="off"
                      onChange={(e) => set("subStream", e.target.value)} />
                  </Field>
                </div>
                <div style={{ marginTop: 12 }}>
                  <button type="button" style={buttonStyle("accent", disabledAll)} disabled={disabledAll} onClick={handleTest}>
                    {busy === "test" ? <Loader2 size={13} className="animate-spin" /> : <Wifi size={13} />}
                    Test Connection
                  </button>
                </div>
              </>
            )}

            {feedback && (
              <Banner kind={feedback.kind} theme={theme}>
                {feedback.text}
              </Banner>
            )}

            <div style={sectionTitle}>Camera information</div>
            <div style={grid2}>
              <Field label="Manufacturer">
                <input style={inputStyle()} value={form.manufacturer} onChange={(e) => set("manufacturer", e.target.value)} />
              </Field>
              <Field label="Model Number">
                <input style={inputStyle()} value={form.model} onChange={(e) => set("model", e.target.value)} />
              </Field>
              <Field label="Serial Number">
                <input style={inputStyle()} value={form.serialNumber} onChange={(e) => set("serialNumber", e.target.value)} />
              </Field>
              <Field label="Location">
                <input style={inputStyle()} value={form.location} maxLength={255}
                  onChange={(e) => set("location", e.target.value)} />
              </Field>
            </div>
            <div style={{ marginTop: 10 }}>
              <Field label="Description">
                <textarea style={{ ...inputStyle(), minHeight: 56, resize: "vertical" }} value={form.description}
                  maxLength={1000} onChange={(e) => set("description", e.target.value)} />
              </Field>
            </div>
          </div>

          {/* Right: location */}
          <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ ...sectionTitle, marginTop: 0 }}>Camera location</div>
            <div style={{ minHeight: 420, flex: 1 }}>
              <LocationPicker
                latitude={form.latitude}
                longitude={form.longitude}
                theme={theme}
                onLocationChange={(lat, lng) => setForm((prev) => ({ ...prev, latitude: lat, longitude: lng }))}
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: 8,
            padding: "12px 18px",
            borderTop: `1px solid ${c.border}`,
          }}
        >
          <button type="button" style={buttonStyle("ghost", busy === "save")} disabled={busy === "save"} onClick={close}>
            Cancel
          </button>
          <button type="button" style={buttonStyle("primary", disabledAll)} disabled={disabledAll} onClick={handleSave}>
            {busy === "save" ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
            {isEdit ? "Save Changes" : "Add Camera"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Module-level so inputs keep focus across re-renders. */
function Field({ label, error, children, hint }: { label: string; error?: string; children: ReactNode; hint?: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
      <span style={{ fontSize: 11, fontWeight: 600, color: c.textSecondary }}>{label}</span>
      {children}
      {error ? (
        <span style={{ fontSize: 11, color: c.danger || "#ef4444" }}>{error}</span>
      ) : hint ? (
        <span style={{ fontSize: 11, color: c.textMuted }}>{hint}</span>
      ) : null}
    </label>
  );
}

function Banner({ kind, children, theme }: { kind: "ok" | "error" | "info"; children: ReactNode; theme: any }) {
  const color = kind === "ok" ? "#22c55e" : kind === "error" ? theme.colors.danger || "#ef4444" : theme.colors.primary || "#00E5FF";
  const Icon = kind === "ok" ? CheckCircle2 : kind === "error" ? XCircle : Search;
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      style={{
        display: "flex",
        gap: 8,
        alignItems: "flex-start",
        marginTop: 12,
        padding: "9px 11px",
        borderRadius: 8,
        border: `1px solid ${color}66`,
        background: `${color}14`,
        color: theme.colors.textPrimary,
        fontSize: 12,
      }}
    >
      <Icon size={14} color={color} style={{ flexShrink: 0, marginTop: 1 }} />
      <span>{children}</span>
    </div>
  );
}
