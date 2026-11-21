/**
 * DualAxisPositionerControl.tsx
 *
 * Tactical HUD for the Dual-Axis APU (azimuth + elevation drives).
 * - Connection: COM / Modbus-TCP ports, scan, identify, network test
 * - Compass: interactive azimuth dial + elevation gauge, live 3D model
 * - Go-To (AZ / EL / both), hold-to-jog per axis, speeds (RPM)
 * - Home azimuth, zero elevation, per-axis and global stop
 * - Table mode, step sequences (save / load / loop) and joystick
 */

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import toast from "react-hot-toast";
import {
  Activity,
  AlertTriangle,
  Compass,
  Crosshair,
  Gamepad2,
  Gauge,
  ListOrdered,
  Octagon,
  Plug,
  RefreshCw,
  RotateCcw,
  Table2,
  Target,
} from "lucide-react";
import Apu3DViewer from "./Apu3DViewer";
import { APU_HUD_CSS, buildApuHudVars } from "./apuHudStyles";
import { useJammerTheme } from "../../context/JammerThemeContext";
import { useLicense } from "../../context/LicenseContext";
import HpmControl from "../hpm/HpmControl";
import {
  dualApuApi,
  dualApuErrorMessage,
  type DualApuAxis,
  type DualApuPortInfo,
  type DualApuScanResult,
  type DualApuStatus,
  type DualApuTableEstimate,
} from "../../api/dualApuApi";
import { getAssets, type AssetRecord } from "../../api/assets";

export interface DualAxisPositionerControlProps {
  onAzimuthChange?: (val: number) => void;
  onElevationChange?: (val: number) => void;
  onCommand?: (cmd: string, status?: "OK" | "PENDING" | "ERR") => void;
}

const POLL_MS = 250;
const MOVE_EPS = 0.02;
const BAUD_RATES = [9600, 19200, 38400, 57600, 115200];

// Elevation gauge viewBox (pivot at left-middle)
const EL_W = 150;
const EL_H = 230;
const EL_CX = 22;
const EL_CY = 112;
const EL_R = 82;

const wrap360 = (d: number) => ((d % 360) + 360) % 360;
const wrap180 = (d: number) => {
  const w = wrap360(d);
  return w > 180 ? w - 360 : w;
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const fmtSigned = (d: number, digits = 1) => `${d >= 0 ? "+" : ""}${d.toFixed(digits)}°`;
/** AZ / EL endpoints configured on a dual-axis APU asset (mirrors backend asset_dual_ports). */
const assetPorts = (a: AssetRecord) => ({
  az: a.ip_address ? (a.port ? `${a.ip_address}:${a.port}` : a.ip_address) : a.device_code || "",
  el: a.apu_el_port || "",
});

const isDualApuAsset = (a: AssetRecord) =>
  (a.type || "").toUpperCase() === "APU" && a.apu_connection_type === "DUAL";

const parseAngle = (s: string): number | null => {
  if (s.trim() === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

function getCardinalDirection(deg: number): string {
  const labels = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  return labels[Math.round(wrap360(deg) / 22.5) % 16];
}

/** SVG point on a circle, 0° = up (north), clockwise. */
const polar = (cx: number, cy: number, r: number, deg: number) => {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
};

/** Clockwise SVG arc from `from` to `to` degrees (compass convention). */
const arcPath = (cx: number, cy: number, r: number, from: number, to: number) => {
  const sweep = wrap360(to - from);
  const a = polar(cx, cy, r, from);
  const b = polar(cx, cy, r, to);
  return `M ${a.x} ${a.y} A ${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${b.x} ${b.y}`;
};

const DUAL_CSS = `
  .apu-hud .dual-compass-layout {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, .85fr) minmax(0, .8fr);
    align-items: center;
    gap: 10px;
    padding: 12px;
  }
  .apu-hud .dual-grid-2 {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    min-width: 0;
  }
  .apu-hud .dual-telemetry {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 7px;
    min-width: 0;
  }
  .apu-hud .dual-axis-block {
    min-width: 0;
    padding: 10px;
    border: 1px solid var(--apu-border);
    border-radius: 10px;
    background: linear-gradient(145deg, var(--apu-glass), var(--apu-panel));
  }
  .apu-hud .dual-field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }
  .apu-hud .dual-field label {
    color: var(--apu-muted);
    font-size: 8px;
    font-weight: 850;
    letter-spacing: .6px;
    text-transform: uppercase;
  }
  .apu-hud .dual-input {
    width: 100%;
    min-width: 0;
    padding: 6px 8px;
    border: 1px solid var(--apu-border);
    border-radius: 8px;
    background: var(--apu-bg);
    color: var(--apu-text);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11px;
    font-weight: 750;
    outline: none;
  }
  .apu-hud .dual-input:focus { border-color: var(--apu-accent); }
  .apu-hud .dual-steps {
    display: flex;
    flex-direction: column;
    gap: 3px;
    max-height: 140px;
    overflow-y: auto;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 10px;
  }
  .apu-hud .dual-step {
    display: grid;
    grid-template-columns: 22px repeat(2, minmax(0, 1fr));
    gap: 6px;
    padding: 4px 6px;
    border: 1px solid var(--apu-border);
    border-radius: 6px;
  }
  .apu-hud .dual-scan-row {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    padding: 5px 7px;
    border: 1px solid var(--apu-border);
    border-radius: 7px;
    font-size: 10px;
  }
  @media (max-width: 899px) {
    .apu-hud .dual-compass-layout { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .apu-hud .dual-compass-layout > .apu-dial-side { grid-column: 1 / -1; grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .apu-hud .dual-compass-layout > .apu-dial-side > .apu-section-title { grid-column: 1 / -1; }
    .apu-hud .dual-telemetry { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  }
  @media (max-width: 520px) {
    .apu-hud .dual-compass-layout,
    .apu-hud .dual-grid-2 { grid-template-columns: minmax(0, 1fr); }
    .apu-hud .dual-telemetry { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
`;

export default function DualAxisPositionerControl({
  onAzimuthChange,
  onElevationChange,
  onCommand,
}: DualAxisPositionerControlProps) {
  const { t } = useJammerTheme();
  const { canFeature } = useLicense();
  const isDark = t.mode === "dark";

  const [status, setStatus] = useState<DualApuStatus | null>(null);
  const [reachable, setReachable] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [moving, setMoving] = useState({ az: false, el: false });
  const [notice, setNotice] = useState<string | null>(null);

  // Connection form
  const [azPortIn, setAzPortIn] = useState("");
  const [elPortIn, setElPortIn] = useState("");
  const [baud, setBaud] = useState(9600);
  const [comPorts, setComPorts] = useState<DualApuPortInfo[]>([]);
  const [scan, setScan] = useState<DualApuScanResult | null>(null);
  const [connBusy, setConnBusy] = useState(false);
  const [showConn, setShowConn] = useState(false);

  // Dual-axis APU asset configured in Admin > Assets
  const [dualAsset, setDualAsset] = useState<AssetRecord | null>(null);
  const [assetLoaded, setAssetLoaded] = useState(false);
  // HPMs mounted on this APU (an HPM asset keeps its APU's id in signal_source)
  const [hpmAssets, setHpmAssets] = useState<AssetRecord[]>([]);

  // Motion inputs
  const [azTarget, setAzTarget] = useState("0");
  const [elTarget, setElTarget] = useState("0");
  const [azRpm, setAzRpm] = useState(500);
  const [EL_Rpm, setElRpm] = useState(200);

  // Table mode
  const [tableAz, setTableAz] = useState("");
  const [tableEl, setTableEl] = useState("");
  const [tableAzRpm, setTableAzRpm] = useState(1500);
  const [tableElRpm, setTableElRpm] = useState(500);
  const [estimate, setEstimate] = useState<DualApuTableEstimate | null>(null);

  // Sequences
  const [seqName, setSeqName] = useState("");
  const [seqLoadName, setSeqLoadName] = useState("");

  const onCommandRef = useRef(onCommand);
  const onAzimuthRef = useRef(onAzimuthChange);
  const onElevationRef = useRef(onElevationChange);
  onCommandRef.current = onCommand;
  onAzimuthRef.current = onAzimuthChange;
  onElevationRef.current = onElevationChange;

  const prevPosRef = useRef<{ az: number; el: number } | null>(null);
  const autoConnectTriedRef = useRef(false);
  const speedsSyncedRef = useRef(false);
  const joggingRef = useRef<{ az: boolean; el: boolean }>({ az: false, el: false });
  const azSvgRef = useRef<SVGSVGElement>(null);
  const elSvgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<DualApuAxis | null>(null);

  // ------------------------------------------------------------
  // STATUS POLLING
  // ------------------------------------------------------------

  const applyStatus = useCallback((s: DualApuStatus) => {
    setStatus(s);
    setReachable(true);
    setStatusError(null);

    const prev = prevPosRef.current;
    setMoving({
      az: !!prev && Math.abs(s.az - prev.az) > MOVE_EPS,
      el: !!prev && Math.abs(s.el - prev.el) > MOVE_EPS,
    });
    prevPosRef.current = { az: s.az, el: s.el };

    onAzimuthRef.current?.(Math.round(wrap360(s.az)));
    onElevationRef.current?.(Math.round(s.el));

    if (!speedsSyncedRef.current) {
      speedsSyncedRef.current = true;
      setAzRpm(s.az_speed);
      setElRpm(s.el_speed);
      setTableAzRpm(s.table_az_speed);
      setTableElRpm(s.table_el_speed);
    }

    if (s.message) {
      setNotice(s.message);
      onCommandRef.current?.(`DUAL APU: ${s.message}`, "PENDING");
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      applyStatus(await dualApuApi.status());
    } catch (err) {
      setReachable(false);
      setStatusError(dualApuErrorMessage(err));
    }
  }, [applyStatus]);

  useEffect(() => {
    let alive = true;
    let timer: number | undefined;

    const tick = async () => {
      try {
        const s = await dualApuApi.status();
        if (alive) applyStatus(s);
      } catch (err) {
        if (alive) {
          setReachable(false);
          setStatusError(dualApuErrorMessage(err));
        }
      }
      if (alive) timer = window.setTimeout(tick, POLL_MS);
    };

    void tick();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [applyStatus]);

  // Find the dual-axis APU asset and pre-fill the connection form with the ports
  // the backend is using, else the asset's ports, else the remembered network ports.
  useEffect(() => {
    let alive = true;
    void Promise.allSettled([getAssets(), dualApuApi.ports()]).then(([assetsRes, portsRes]) => {
      if (!alive) return;
      const candidates = assetsRes.status === "fulfilled" ? assetsRes.value.data.filter(isDualApuAsset) : [];
      const asset = candidates.find((a) => (a.status || "ACTIVE").toUpperCase() === "ACTIVE") ?? candidates[0] ?? null;
      setDualAsset(asset);
      setAssetLoaded(true);
      const allAssets = assetsRes.status === "fulfilled" ? assetsRes.value.data : [];
      setHpmAssets(
        asset ? allAssets.filter((a) => (a.type || "").toUpperCase() === "HPM" && a.signal_source === asset.id) : []
      );

      const fromAsset = asset ? assetPorts(asset) : { az: "", el: "" };
      if (portsRes.status === "fulfilled") {
        const p = portsRes.value;
        setComPorts(p.ports);
        setBaud(p.baudrate || 9600);
        setAzPortIn(p.az_port || fromAsset.az || p.network.az || "");
        setElPortIn(p.el_port || fromAsset.el || p.network.el || "");
      } else {
        setAzPortIn(fromAsset.az);
        setElPortIn(fromAsset.el);
      }
      if (asset?.signal_source && /^\d+$/.test(asset.signal_source)) setBaud(Number(asset.signal_source));
    });
    return () => {
      alive = false;
    };
  }, []);

  // ------------------------------------------------------------
  // COMMAND EXECUTION
  // ------------------------------------------------------------

  const run = useCallback(
    async <T,>(label: string, fn: () => Promise<T>): Promise<T | null> => {
      try {
        const res = await fn();
        onCommandRef.current?.(`DUAL APU ${label}`, "OK");
        void refresh();
        return res;
      } catch (err) {
        const msg = dualApuErrorMessage(err);
        onCommandRef.current?.(`DUAL APU ${label} REFUSED: ${msg}`, "ERR");
        toast.error(msg, { id: "dual-apu-refusal" });
        return null;
      }
    },
    [refresh]
  );

  const handleConnect = async () => {
    const az = azPortIn.trim();
    const el = elPortIn.trim();
    if (!az || !el) {
      toast.error("Enter both the azimuth and elevation port.");
      return;
    }
    setConnBusy(true);
    const res = await run(`CONNECT AZ ${az} / EL ${el}`, () => dualApuApi.connect(az, el, baud));
    setConnBusy(false);
    if (res?.ok) {
      toast.success(res.status);
      setShowConn(false);
    }
  };

  const handleDisconnect = () => void run("DISCONNECT", dualApuApi.disconnect);

  const handleConnectAsset = useCallback(
    async (silent = false) => {
      if (!dualAsset) {
        setShowConn(true);
        return;
      }
      setConnBusy(true);
      try {
        const res = await dualApuApi.connectAsset(dualAsset.id);
        onCommandRef.current?.(`DUAL APU CONNECT ${dualAsset.name}: ${res.status}`, "OK");
        if (!silent) toast.success(res.status);
        void refresh();
      } catch (err) {
        const msg = dualApuErrorMessage(err);
        onCommandRef.current?.(`DUAL APU CONNECT ${dualAsset.name} FAILED: ${msg}`, "ERR");
        if (!silent) toast.error(msg, { id: "dual-apu-refusal" });
        setShowConn(true);
      } finally {
        setConnBusy(false);
      }
    },
    [dualAsset, refresh]
  );

  const handleScan = async () => {
    setConnBusy(true);
    const res = await run("PORT SCAN", dualApuApi.scan);
    setConnBusy(false);
    if (!res) return;
    setScan(res);
    setComPorts(res.ports.map(({ device, label }) => ({ device, label })));
    if (res.suggest.az) setAzPortIn(res.suggest.az);
    if (res.suggest.el) setElPortIn(res.suggest.el);
    toast(res.message, { id: "dual-apu-scan" });
  };

  const handleTestNetwork = async () => {
    const az = azPortIn.trim();
    const el = elPortIn.trim();
    if (!az || !el) {
      toast.error("Enter both network addresses (ip:port).");
      return;
    }
    setConnBusy(true);
    const res = await run("NETWORK TEST", () => dualApuApi.testNetwork(az, el));
    setConnBusy(false);
    if (res) {
      const msg = res.message || (res.ok ? "Both drives answer." : "Drive not reachable.");
      if (res.ok) toast.success(msg);
      else toast.error(msg);
    }
  };

  const handleIdentify = async (port: string) => {
    const res = await run(`IDENTIFY ${port}`, () => dualApuApi.identify(port));
    if (res) toast(res.message, { id: "dual-apu-identify" });
  };

  const handleGo = (axes: "az" | "el" | "both") => {
    const az = axes === "el" ? null : parseAngle(azTarget);
    const el = axes === "az" ? null : parseAngle(elTarget);
    if (az === null && el === null) {
      toast.error("Enter a valid target angle.");
      return;
    }
    const parts = [az !== null ? `AZ ${fmtSigned(az)}` : null, el !== null ? `EL ${fmtSigned(el)}` : null]
      .filter(Boolean)
      .join(" ");
    void run(`GO TO ${parts}`, () =>
      dualApuApi.goto(az, el, az !== null ? azRpm : undefined, el !== null ? EL_Rpm : undefined)
    );
  };

  const handleStep = (axis: DualApuAxis, delta: number) => {
    if (!status) return;
    const lim = status.limits;
    const target =
      axis === "az" ? clamp(status.az + delta, lim.az_min, lim.az_max) : clamp(status.el + delta, lim.el_min, lim.el_max);
    void run(`STEP ${axis.toUpperCase()} ${delta > 0 ? "+" : ""}${delta}°`, () =>
      axis === "az" ? dualApuApi.goto(target, null, azRpm) : dualApuApi.goto(null, target, undefined, EL_Rpm)
    );
  };

  const startJog = (axis: DualApuAxis, direction: "forward" | "reverse") => {
    joggingRef.current[axis] = true;
    void run(`JOG ${axis.toUpperCase()} ${direction.toUpperCase()}`, () =>
      dualApuApi.jog(axis, direction, axis === "az" ? azRpm : EL_Rpm)
    );
  };

  const endJog = (axis: DualApuAxis) => {
    if (!joggingRef.current[axis]) return;
    joggingRef.current[axis] = false;
    void run(`JOG ${axis.toUpperCase()} END`, () => dualApuApi.stopAxis(axis));
  };

  const handleStopAll = () => {
    joggingRef.current = { az: false, el: false };
    void run("STOP ALL", dualApuApi.stop);
  };

  const handleApplySpeeds = () =>
    void run(`SPEED AZ ${azRpm} / EL ${EL_Rpm} RPM`, () => dualApuApi.setSpeeds(azRpm, EL_Rpm));

  const handleEstimate = async () => {
    const res = await run("TABLE ESTIMATE", () =>
      dualApuApi.estimateTable(parseAngle(tableAz), parseAngle(tableEl), tableAzRpm, tableElRpm)
    );
    if (res) setEstimate(res);
  };

  const handleRunTable = async () => {
    const az = parseAngle(tableAz);
    const el = parseAngle(tableEl);
    if (az === null && el === null) {
      toast.error("Pick at least one table target angle.");
      return;
    }
    const res = await run(`TABLE MOTION AZ ${az ?? "--"} / EL ${el ?? "--"}`, () =>
      dualApuApi.runTable(az, el, tableAzRpm, tableElRpm)
    );
    if (res) toast.success(res.status);
  };

  const handleSeqAdd = () => {
    const az = parseAngle(azTarget);
    const el = parseAngle(elTarget);
    void run(`SEQ ADD AZ ${az ?? "--"} / EL ${el ?? "--"}`, () =>
      dualApuApi.seqAdd({ az_target: az, el_target: el, az_speed: azRpm, el_speed: EL_Rpm })
    );
  };

  const handleSeqSave = async () => {
    const name = seqName.trim();
    if (!name) {
      toast.error("Enter a name for the sequence.");
      return;
    }
    const res = await run(`SEQ SAVE ${name}`, () => dualApuApi.seqSave(name));
    if (res) toast.success(res.message);
  };

  const handleSeqLoad = () => {
    if (!seqLoadName) return;
    void run(`SEQ LOAD ${seqLoadName}`, () => dualApuApi.seqLoad(seqLoadName));
  };

  // ------------------------------------------------------------
  // INTERACTIVE COMPASS + ELEVATION GAUGE
  // ------------------------------------------------------------

  const limits = status?.limits ?? {
    az_min: -170,
    az_max: 170,
    az_home: 170,
    el_min: -90,
    el_max: 90,
    az_max_rpm: 1000,
    el_max_rpm: 300,
    table_az_max_rpm: 1500,
    table_el_max_rpm: 500,
  };

  const pickFromPointer = (axis: DualApuAxis, e: React.PointerEvent) => {
    const svg = (axis === "az" ? azSvgRef : elSvgRef).current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (axis === "az") {
      const dx = e.clientX - (rect.left + rect.width / 2);
      const dy = e.clientY - (rect.top + rect.height / 2);
      const deg = clamp(wrap180((Math.atan2(dx, -dy) * 180) / Math.PI), limits.az_min, limits.az_max);
      setAzTarget((Math.round(deg * 10) / 10).toString());
    } else {
      // Elevation gauge pivots at the left-middle of its viewBox.
      const scale = rect.width / EL_W;
      const dx = e.clientX - (rect.left + EL_CX * scale);
      const dy = e.clientY - (rect.top + EL_CY * scale);
      const deg = clamp((Math.atan2(-dy, Math.max(dx, 0.001)) * 180) / Math.PI, limits.el_min, limits.el_max);
      setElTarget((Math.round(deg * 10) / 10).toString());
    }
  };

  const dialHandlers = (axis: DualApuAxis) => ({
    onPointerDown: (e: React.PointerEvent) => {
      dragRef.current = axis;
      (e.target as Element).setPointerCapture?.(e.pointerId);
      pickFromPointer(axis, e);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (dragRef.current === axis) pickFromPointer(axis, e);
    },
    onPointerUp: (e: React.PointerEvent) => {
      if (dragRef.current !== axis) return;
      dragRef.current = null;
      try {
        (e.target as Element).releasePointerCapture?.(e.pointerId);
      } catch {
        // Ignore pointer-release errors.
      }
    },
  });

  // ------------------------------------------------------------
  // DERIVED STATE
  // ------------------------------------------------------------

  const azOnline = !!status?.az_available;
  const elOnline = !!status?.el_available;
  const anyOnline = azOnline || elOnline;
  const homed = !!status?.az_homed;
  const homing = !!status?.az_homing;
  const az = status?.az ?? null;
  const el = status?.el ?? null;
  const anyMoving = moving.az || moving.el || homing;

  const stateLabel = !reachable
    ? "BACKEND OFFLINE"
    : !anyOnline
      ? "DISCONNECTED"
      : homing
        ? "HOMING"
        : anyMoving
          ? "MOVING"
          : !azOnline || !elOnline
            ? "PARTIAL"
            : homed
              ? "IDLE"
              : "NOT HOMED";

  const stateColor =
    stateLabel === "IDLE"
      ? t.green
      : stateLabel === "MOVING" || stateLabel === "PARTIAL"
        ? t.orange
        : stateLabel === "HOMING"
          ? t.accent
          : t.red;

  const assetActive = !!dualAsset && (dualAsset.status || "ACTIVE").toUpperCase() === "ACTIVE";

  // Connect once to the configured asset when the drives are not connected yet.
  useEffect(() => {
    if (autoConnectTriedRef.current || !status || !assetActive || anyOnline) return;
    autoConnectTriedRef.current = true;
    void handleConnectAsset(true);
  }, [status, assetActive, anyOnline, handleConnectAsset]);

  useEffect(() => {
    if (status && !anyOnline && assetLoaded && !dualAsset) setShowConn(true);
  }, [status, anyOnline, assetLoaded, dualAsset]);

  const limitAlerts = [
    status?.az_x2 && `Azimuth at forward limit X2 (${fmtSigned(limits.az_max, 0)}) — jog reverse to clear.`,
    status?.az_x1 && `Azimuth at reverse limit X1 (${fmtSigned(limits.az_min, 0)}) — jog forward to clear.`,
    status?.el_x1 && "Elevation at forward limit X1 — jog reverse to clear.",
    status?.el_x2 && "Elevation at reverse limit X2 — jog forward to clear.",
    status?.az_limit && !status.az_x1 && !status.az_x2 && "Azimuth auxiliary input (X3/X4) active — motor stopped.",
    status?.el_limit && !status.el_x1 && !status.el_x2 && "Elevation auxiliary input (X3/X4) active — motor stopped.",
  ].filter(Boolean) as string[];

  const hudVars = buildApuHudVars(t, isDark);
  const buttonStyle = (enabled: boolean): React.CSSProperties => ({
    opacity: enabled ? 1 : 0.48,
    cursor: enabled ? "pointer" : "not-allowed",
  });

  // Azimuth dial geometry
  const dialSize = 230;
  const cx = dialSize / 2;
  const cy = dialSize / 2;
  const rOuter = 97;
  const rInner = 70;
  const rHub = 36;

  const tickMarks = useMemo(() => {
    const ticks: Array<{ d: number; a: { x: number; y: number }; b: { x: number; y: number }; major: boolean; l?: { x: number; y: number } }> = [];
    for (let d = 0; d < 360; d += 10) {
      const major = d % 30 === 0;
      ticks.push({
        d,
        major,
        a: polar(cx, cy, rOuter, d),
        b: polar(cx, cy, rOuter - (major ? 9 : 4), d),
        ...(major ? { l: polar(cx, cy, rOuter - 17, d) } : {}),
      });
    }
    return ticks;
  }, [cx, cy]);

  const azTargetNum = parseAngle(azTarget);
  const elTargetNum = parseAngle(elTarget);
  const azNeedleTip = polar(cx, cy, rOuter - 12, az ?? 0);
  const azNeedleBase = polar(cx, cy, rHub, az ?? 0);

  // Elevation gauge geometry (side view: 0° horizontal, +90° up, -90° down)
  const elPoint = (deg: number, r: number) => {
    const rad = (deg * Math.PI) / 180;
    return { x: EL_CX + r * Math.cos(rad), y: EL_CY - r * Math.sin(rad) };
  };
  const elTicks = useMemo(() => {
    const out: Array<{ d: number; a: { x: number; y: number }; b: { x: number; y: number }; major: boolean; l?: { x: number; y: number } }> = [];
    for (let d = -90; d <= 90; d += 10) {
      const major = d % 30 === 0;
      const rad = (d * Math.PI) / 180;
      const p = (r: number) => ({ x: EL_CX + r * Math.cos(rad), y: EL_CY - r * Math.sin(rad) });
      out.push({ d, major, a: p(EL_R), b: p(EL_R - (major ? 9 : 4)), ...(major ? { l: p(EL_R + 12) } : {}) });
    }
    return out;
  }, []);
  const elArcTop = elPoint(limits.el_max, EL_R);
  const elArcBottom = elPoint(limits.el_min, EL_R);
  const elNeedle = elPoint(el ?? 0, EL_R - 10);

  const fmtRpmRange = (v: number) => `${v} rpm`;

  // ------------------------------------------------------------
  // RENDER
  // ------------------------------------------------------------

  return (
    <div
      className="apu-hud"
      style={hudVars}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <style>{APU_HUD_CSS + DUAL_CSS}</style>

      <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
        {/* HEADER */}
        <div className="apu-header apu-glass">
          <div style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 0, flex: 1 }}>
            <div className="apu-brand">
              <div className="apu-brand-icon">
                <Compass size={17} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="apu-title">{dualAsset?.name || "DUAL-AXIS APU POSITIONER"}</div>
                <div className="apu-subtitle">DUAL-AXIS APU · AZIMUTH + ELEVATION CONTROL</div>
              </div>
            </div>

            <div className="apu-endpoint">
              AZ: <strong>{status?.az_port || "--"}</strong> · EL: <strong>{status?.el_port || "--"}</strong>
              {homed && <span style={{ color: t.green, fontWeight: 800 }}> · AZ HOMED</span>}
              {status?.status && <> · {status.status}</>}
            </div>
          </div>

          <div className="apu-badges" style={{ alignSelf: "flex-start" }}>
            {(
              [
                ["AZ", azOnline],
                ["EL", elOnline],
              ] as const
            ).map(([label, ok]) => (
              <span
                key={label}
                className="apu-badge"
                style={{ color: ok ? t.green : t.red, borderColor: `${ok ? t.green : t.red}55`, background: `${ok ? t.green : t.red}12` }}
              >
                <span className="apu-dot" />
                {label} {ok ? "ONLINE" : "OFFLINE"}
              </span>
            ))}

            {status?.joystick && (
              <span className="apu-badge" style={{ color: t.accent, borderColor: `${t.accent}55`, background: `${t.accent}12` }}>
                <Gamepad2 size={11} /> JOYSTICK
              </span>
            )}

            <span className="apu-badge" style={{ color: stateColor, borderColor: `${stateColor}55`, background: `${stateColor}12` }}>
              {stateLabel}
            </span>

            {(!azOnline || !elOnline) && (
              <button
                type="button"
                className="apu-btn apu-btn-primary"
                onClick={() => void handleConnectAsset()}
                disabled={connBusy || (!!dualAsset && !assetActive)}
                style={buttonStyle(!connBusy && (!dualAsset || assetActive))}
                title={dualAsset ? `Connect using the ports saved on ${dualAsset.name}` : "Enter ports to connect"}
              >
                <RefreshCw size={11} /> {connBusy ? "CONNECTING..." : "CONNECT"}
              </button>
            )}

            <button
              type="button"
              className={`apu-btn ${showConn ? "apu-btn-active" : ""}`}
              onClick={() => setShowConn((v) => !v)}
              title="Show / hide connection settings"
            >
              <Plug size={12} /> PORTS
            </button>
          </div>
        </div>

        {/* CONNECTION */}
        {showConn && (
          <div className="apu-panel apu-control-panel">
            <div className="apu-section-title" style={{ marginBottom: 10 }}>
              <Plug size={13} />
              DRIVE CONNECTION
            </div>

            <datalist id="dual-apu-com-ports">
              {comPorts.map((p) => (
                <option key={p.device} value={p.device}>
                  {p.label}
                </option>
              ))}
            </datalist>

            <div className="dual-grid-2">
              <div className="dual-field">
                <label htmlFor="dual-az-port">Azimuth port (COMx or ip:port)</label>
                <input
                  id="dual-az-port"
                  className="dual-input"
                  list="dual-apu-com-ports"
                  placeholder="COM4 or 127.0.0.1:5020"
                  value={azPortIn}
                  onChange={(e) => setAzPortIn(e.target.value)}
                />
              </div>
              <div className="dual-field">
                <label htmlFor="dual-el-port">Elevation port (COMx or ip:port)</label>
                <input
                  id="dual-el-port"
                  className="dual-input"
                  list="dual-apu-com-ports"
                  placeholder="COM5 or 127.0.0.1:5021"
                  value={elPortIn}
                  onChange={(e) => setElPortIn(e.target.value)}
                />
              </div>
            </div>

            <div className="apu-manual-row">
              <div className="dual-field" style={{ width: 110 }}>
                <label htmlFor="dual-baud">Baud rate</label>
                <select id="dual-baud" className="dual-input" value={baud} onChange={(e) => setBaud(Number(e.target.value))}>
                  {BAUD_RATES.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div className="apu-button-spacer" />
              <button className="apu-btn" onClick={handleScan} disabled={connBusy} style={buttonStyle(!connBusy)}>
                <RefreshCw size={12} /> Scan COM
              </button>
              <button className="apu-btn" onClick={handleTestNetwork} disabled={connBusy} style={buttonStyle(!connBusy)}>
                Test Network
              </button>
              <button className="apu-btn apu-btn-primary" onClick={handleConnect} disabled={connBusy} style={buttonStyle(!connBusy)}>
                {connBusy ? "Working..." : "Connect"}
              </button>
              <button
                className="apu-btn apu-btn-danger-outline"
                onClick={handleDisconnect}
                disabled={!anyOnline}
                style={buttonStyle(anyOnline)}
              >
                Disconnect
              </button>
            </div>

            {scan && (
              <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 10 }}>
                <div className="apu-endpoint">{scan.message}</div>
                {scan.ports.map((p) => (
                  <div key={p.device} className="dual-scan-row">
                    <span className="apu-dot" style={{ color: p.responds ? t.green : t.muted }} />
                    <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>{p.label}</span>
                    {(p.in_use || p.remembered) && (
                      <span style={{ color: t.accent, fontWeight: 800 }}>{(p.in_use || p.remembered)!.toUpperCase()}</span>
                    )}
                    {p.responds && (
                      <>
                        <button className="apu-btn" onClick={() => setAzPortIn(p.device)}>
                          Use AZ
                        </button>
                        <button className="apu-btn" onClick={() => setElPortIn(p.device)}>
                          Use EL
                        </button>
                        <button className="apu-btn" onClick={() => handleIdentify(p.device)} title="Brake click, no motion">
                          Identify
                        </button>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {assetLoaded && !dualAsset && (
          <div className="apu-notice">
            No dual-axis APU asset configured. Add one in Admin &gt; Assets (APU Configuration, Connection Type: Dual
            Axis), or connect manually with PORTS.
          </div>
        )}

        {dualAsset && !assetActive && (
          <div className="apu-notice">
            {dualAsset.name} is INACTIVE. Set it to ACTIVE in Admin &gt; Assets to connect.
          </div>
        )}

        {/* ALERTS */}
        {!reachable && statusError && (
          <div className="apu-alert">
            <AlertTriangle size={14} />
            <div className="apu-alert-message">
              <div style={{ fontSize: 9, letterSpacing: ".45px", marginBottom: 2 }}>DUAL-AXIS APU SERVICE UNAVAILABLE</div>
              {statusError}
            </div>
          </div>
        )}

        {limitAlerts.length > 0 && (
          <div className="apu-alert">
            <AlertTriangle size={14} />
            <div className="apu-alert-message">
              <div style={{ fontSize: 9, letterSpacing: ".55px", marginBottom: 2 }}>LIMIT SWITCH</div>
              {limitAlerts.map((a) => (
                <div key={a}>{a}</div>
              ))}
            </div>
          </div>
        )}

        {notice && (
          <div className="apu-notice" style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
            <span style={{ flex: 1 }}>{notice}</span>
            <button className="apu-btn" onClick={() => setNotice(null)} style={{ minHeight: 22, padding: "2px 8px" }}>
              Dismiss
            </button>
          </div>
        )}

        {azOnline && !homed && !homing && (
          <div className="apu-notice">
            <AlertTriangle size={12} style={{ display: "inline", verticalAlign: "middle", marginRight: 5 }} />
            Azimuth not homed — press Home AZ (seeks forward end-stop X2 at {fmtSigned(limits.az_home, 0)}). A Go-To
            on azimuth will home first automatically.
          </div>
        )}

        {/* COMPASS: AZIMUTH DIAL + ELEVATION GAUGE */}
        <div className="apu-panel dual-compass-layout">
          <div className="apu-dial-wrap">
            <svg
              ref={azSvgRef}
              className="apu-dial"
              width={dialSize}
              height={dialSize}
              viewBox={`0 0 ${dialSize} ${dialSize}`}
              role="img"
              aria-label="Interactive azimuth compass. Drag to select an azimuth Go-To target."
              {...dialHandlers("az")}
              onPointerCancel={dialHandlers("az").onPointerUp}
            >
              <defs>
                <radialGradient id="dualDialBg" cx="40%" cy="35%" r="75%">
                  <stop offset="0%" stopColor={t.panelElevated} />
                  <stop offset="75%" stopColor={t.surface} />
                  <stop offset="100%" stopColor={t.bg} />
                </radialGradient>
                <radialGradient id="dualHubBg" cx="35%" cy="30%" r="75%">
                  <stop offset="0%" stopColor={t.surface} />
                  <stop offset="100%" stopColor={t.panelElevated} />
                </radialGradient>
              </defs>

              <circle cx={cx} cy={cy} r={rOuter + 8} fill="url(#dualDialBg)" stroke={`${t.accent}55`} strokeWidth="1.5" />
              <circle cx={cx} cy={cy} r={rInner} fill="none" stroke={`${t.accent}35`} strokeDasharray="3 4" />

              {/* Travel range and the mechanical dead zone beyond the end-stops */}
              <path d={arcPath(cx, cy, rOuter + 4, limits.az_min, limits.az_max)} fill="none" stroke={`${t.green}70`} strokeWidth="3" />
              <path d={arcPath(cx, cy, rOuter + 4, limits.az_max, limits.az_min)} fill="none" stroke={t.red} strokeWidth="4" />

              {tickMarks.map((tick) => (
                <React.Fragment key={tick.d}>
                  <line
                    x1={tick.a.x}
                    y1={tick.a.y}
                    x2={tick.b.x}
                    y2={tick.b.y}
                    stroke={tick.major ? t.accent : `${t.muted}80`}
                    strokeWidth={tick.major ? 1.5 : 0.8}
                  />
                  {tick.l && (
                    <text
                      x={tick.l.x}
                      y={tick.l.y}
                      fill={t.muted}
                      fontSize={8}
                      fontFamily="monospace"
                      fontWeight="700"
                      textAnchor="middle"
                      dominantBaseline="central"
                    >
                      {wrap180(tick.d)}°
                    </text>
                  )}
                </React.Fragment>
              ))}

              <text x={cx} y={cy - rOuter + 30} fill={t.red} fontSize="11" fontWeight="900" textAnchor="middle">
                N
              </text>
              <text x={cx + rOuter - 28} y={cy + 4} fill={t.orange} fontSize="10" fontWeight="900" textAnchor="middle">
                E
              </text>
              <text x={cx} y={cy + rOuter - 24} fill={t.accent} fontSize="10" fontWeight="900" textAnchor="middle">
                S
              </text>
              <text x={cx - rOuter + 28} y={cy + 4} fill={t.accent} fontSize="10" fontWeight="900" textAnchor="middle">
                W
              </text>

              {/* Home marker */}
              {(() => {
                const h = polar(cx, cy, rInner, limits.az_home);
                return <circle cx={h.x} cy={h.y} r="4" fill={t.green} stroke={t.surface} strokeWidth="1" />;
              })()}

              {azTargetNum !== null && (
                <line
                  x1={polar(cx, cy, rHub + 7, azTargetNum).x}
                  y1={polar(cx, cy, rHub + 7, azTargetNum).y}
                  x2={polar(cx, cy, rInner - 4, azTargetNum).x}
                  y2={polar(cx, cy, rInner - 4, azTargetNum).y}
                  stroke={t.accent}
                  strokeWidth="2"
                  strokeDasharray="3 3"
                  pointerEvents="none"
                />
              )}

              <g opacity={az === null ? 0.25 : 1}>
                <line x1={azNeedleBase.x} y1={azNeedleBase.y} x2={azNeedleTip.x} y2={azNeedleTip.y} stroke={t.accent} strokeWidth="3" strokeLinecap="round" />
                <circle cx={azNeedleTip.x} cy={azNeedleTip.y} r="3.5" fill={t.accent} />
              </g>

              <circle cx={cx} cy={cy} r={rHub} fill="url(#dualHubBg)" stroke={`${t.accent}80`} strokeWidth="1.5" />
              <text x={cx} y={cy - 4} fill={t.text} fontSize={14} fontFamily="monospace" fontWeight="900" textAnchor="middle" dominantBaseline="central">
                {az !== null ? fmtSigned(az) : "--.-°"}
              </text>
              <text x={cx} y={cy + 12} fill={stateColor} fontSize="7" fontFamily="monospace" fontWeight="800" textAnchor="middle">
                AZIMUTH
              </text>
            </svg>
          </div>

          <div className="apu-dial-wrap">
            <svg
              ref={elSvgRef}
              className="apu-dial"
              width={EL_W}
              height={EL_H}
              viewBox={`0 0 ${EL_W} ${EL_H}`}
              role="img"
              aria-label="Interactive elevation gauge. Drag to select an elevation Go-To target."
              {...dialHandlers("el")}
              onPointerCancel={dialHandlers("el").onPointerUp}
            >
              <path
                d={`M ${EL_CX} ${EL_CY} L ${elArcTop.x} ${elArcTop.y} A ${EL_R} ${EL_R} 0 0 1 ${elArcBottom.x} ${elArcBottom.y} Z`}
                fill={t.surface}
                stroke={`${t.accent}55`}
                strokeWidth="1.5"
              />
              <line x1={EL_CX} y1={EL_CY} x2={EL_CX + EL_R} y2={EL_CY} stroke={`${t.muted}70`} strokeDasharray="3 4" />

              {elTicks.map((tick) => (
                <React.Fragment key={tick.d}>
                  <line
                    x1={tick.a.x}
                    y1={tick.a.y}
                    x2={tick.b.x}
                    y2={tick.b.y}
                    stroke={tick.major ? t.accent : `${t.muted}80`}
                    strokeWidth={tick.major ? 1.5 : 0.8}
                  />
                  {tick.l && (
                    <text
                      x={tick.l.x}
                      y={tick.l.y}
                      fill={t.muted}
                      fontSize={8}
                      fontFamily="monospace"
                      fontWeight="700"
                      textAnchor="middle"
                      dominantBaseline="central"
                    >
                      {tick.d > 0 ? `+${tick.d}` : tick.d}°
                    </text>
                  )}
                </React.Fragment>
              ))}

              {elTargetNum !== null && (
                <line
                  x1={elPoint(elTargetNum, 18).x}
                  y1={elPoint(elTargetNum, 18).y}
                  x2={elPoint(elTargetNum, EL_R - 4).x}
                  y2={elPoint(elTargetNum, EL_R - 4).y}
                  stroke={t.orange}
                  strokeWidth="2"
                  strokeDasharray="3 3"
                  pointerEvents="none"
                />
              )}

              <g opacity={el === null ? 0.25 : 1}>
                <line x1={EL_CX} y1={EL_CY} x2={elNeedle.x} y2={elNeedle.y} stroke={t.orange} strokeWidth="3" strokeLinecap="round" />
                <circle cx={elNeedle.x} cy={elNeedle.y} r="3.5" fill={t.orange} />
              </g>
              <circle cx={EL_CX} cy={EL_CY} r="6" fill={t.panelElevated} stroke={`${t.orange}90`} strokeWidth="1.5" />

              <text x={EL_CX + 4} y={EL_H - 8} fill={t.text} fontSize={12} fontFamily="monospace" fontWeight="900">
                EL {el !== null ? fmtSigned(el) : "--.-°"}
              </text>
            </svg>
          </div>

          <div className="apu-dial-side">
            <div className="apu-section-title">
              <Compass size={13} />
              LIVE ORIENTATION
            </div>
            <div className="apu-metric">
              <div className="apu-metric-label">Azimuth</div>
              <div className="apu-metric-value" style={{ color: t.accent }}>
                {az !== null ? fmtSigned(az, 2) : "--"}
              </div>
              {az !== null && <div className="apu-metric-hint">{getCardinalDirection(az)}</div>}
            </div>
            <div className="apu-metric">
              <div className="apu-metric-label">Elevation</div>
              <div className="apu-metric-value" style={{ color: t.orange }}>
                {el !== null ? fmtSigned(el, 2) : "--"}
              </div>
            </div>
            <div className="apu-metric">
              <div className="apu-metric-label">Selected Target</div>
              <div className="apu-metric-value" style={{ fontSize: 10 }}>
                {azTargetNum !== null ? fmtSigned(azTargetNum) : "--"} / {elTargetNum !== null ? fmtSigned(elTargetNum) : "--"}
              </div>
            </div>
          </div>
        </div>

        {/* 3D MODEL */}
        <div style={{ minWidth: 0, border: `1px solid ${t.accent}35`, borderRadius: 14, overflow: "hidden", background: t.surface }}>
          <div className="apu-section-title" style={{ padding: "12px 14px 0" }}>
            <Compass size={13} />
            3D ANTENNA POSITIONER
          </div>
          <Apu3DViewer azimuth={az ?? 0} elevation={el ?? 0} isDark={isDark} accent={t.accent} />
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 12,
              padding: "0 14px 12px",
              color: t.muted,
              fontSize: 11,
              fontFamily: "monospace",
            }}
          >
            <span>AZ {fmtSigned(az ?? 0)}</span>
            <span>EL {fmtSigned(el ?? 0)}</span>
          </div>
        </div>

        {/* TELEMETRY */}
        <div className="dual-telemetry">
          <div className="apu-metric">
            <div className="apu-metric-label">AZ Speed</div>
            <div className="apu-metric-value">{status?.az_speed ?? "--"}</div>
            <div className="apu-metric-hint">rpm</div>
          </div>
          <div className="apu-metric">
            <div className="apu-metric-label">EL Speed</div>
            <div className="apu-metric-value">{status?.el_speed ?? "--"}</div>
            <div className="apu-metric-hint">rpm</div>
          </div>
          <div className="apu-metric">
            <div className="apu-metric-label">AZ Motion</div>
            <div className="apu-metric-value" style={{ color: moving.az || homing ? t.orange : t.text }}>
              {homing ? "Homing" : moving.az ? "Moving" : "Still"}
            </div>
          </div>
          <div className="apu-metric">
            <div className="apu-metric-label">EL Motion</div>
            <div className="apu-metric-value" style={{ color: moving.el ? t.orange : t.text }}>
              {moving.el ? "Moving" : "Still"}
            </div>
          </div>
          {(
            [
              ["AZ Brake", status?.az_brake_engaged],
              ["EL Brake", status?.el_brake_engaged],
            ] as const
          ).map(([label, v]) => (
            <div key={label} className="apu-metric">
              <div className="apu-metric-label">{label}</div>
              <div className="apu-metric-value" style={{ fontSize: 11, color: v == null ? t.muted : v ? t.green : t.orange }}>
                {v == null ? "--" : v ? "Engaged" : "Released"}
              </div>
            </div>
          ))}
        </div>

        {/* GO-TO */}
        <div className="apu-panel apu-control-panel">
          <div className="apu-section-title">
            <Target size={13} />
            GO TO POSITION
          </div>

          <div className="apu-manual-row">
            <div className="apu-angle-input">
              <label htmlFor="dual-az-target">AZ</label>
              <input
                id="dual-az-target"
                type="number"
                min={limits.az_min}
                max={limits.az_max}
                step={0.1}
                value={azTarget}
                onChange={(e) => setAzTarget(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && azOnline && handleGo("az")}
              />
              <span style={{ color: t.muted, fontSize: 10 }}>°</span>
            </div>
            <div className="apu-angle-input">
              <label htmlFor="dual-el-target">EL</label>
              <input
                id="dual-el-target"
                type="number"
                min={limits.el_min}
                max={limits.el_max}
                step={0.1}
                value={elTarget}
                onChange={(e) => setElTarget(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && elOnline && handleGo("el")}
              />
              <span style={{ color: t.muted, fontSize: 10 }}>°</span>
            </div>
          </div>

          <div className="apu-manual-row">
            <button className="apu-btn" onClick={() => handleGo("az")} disabled={!azOnline} style={buttonStyle(azOnline)}>
              Go AZ
            </button>
            <button className="apu-btn" onClick={() => handleGo("el")} disabled={!elOnline} style={buttonStyle(elOnline)}>
              Go EL
            </button>
            <button
              className="apu-btn apu-btn-primary"
              onClick={() => handleGo("both")}
              disabled={!azOnline || !elOnline}
              style={buttonStyle(azOnline && elOnline)}
            >
              <Crosshair size={12} /> Go Both
            </button>
            <div className="apu-button-spacer" />
            <span className="apu-range-limit">
              AZ {limits.az_min}°…{limits.az_max}° · EL {limits.el_min}°…{limits.el_max}°
            </span>
          </div>
        </div>

        {/* MANUAL AXIS CONTROL */}
        <div className="dual-grid-2">
          {(
            [
              {
                axis: "az" as const,
                title: "AZIMUTH",
                online: azOnline,
                rpm: azRpm,
                setRpm: setAzRpm,
                maxRpm: limits.az_max_rpm,
                rev: "◀ CCW",
                fwd: "CW ▶",
              },
              {
                axis: "el" as const,
                title: "ELEVATION",
                online: elOnline,
                rpm: EL_Rpm,
                setRpm: setElRpm,
                maxRpm: limits.el_max_rpm,
                rev: "▼ Down",
                fwd: "Up ▲",
              },
            ]
          ).map((a) => (
            <div key={a.axis} className="apu-panel apu-control-panel">
              <div className="apu-speed-head">
                <div className="apu-section-title">
                  <Gauge size={13} />
                  {a.title}
                </div>
                <div className="apu-speed-value">
                  {a.rpm} <small>rpm</small>
                </div>
              </div>

              <div className="apu-range-row">
                <span className="apu-range-limit">1</span>
                <input
                  aria-label={`${a.title} speed`}
                  type="range"
                  min={1}
                  max={a.maxRpm}
                  step={1}
                  value={a.rpm}
                  onChange={(e) => a.setRpm(Number(e.target.value))}
                />
                <span className="apu-range-limit">{fmtRpmRange(a.maxRpm)}</span>
              </div>

              <div className="apu-manual-row">
                {(
                  [
                    [a.rev, "reverse"],
                    [a.fwd, "forward"],
                  ] as const
                ).map(([label, dir]) => (
                  <button
                    key={dir}
                    className="apu-btn"
                    onPointerDown={() => a.online && startJog(a.axis, dir)}
                    onPointerUp={() => endJog(a.axis)}
                    onPointerLeave={() => endJog(a.axis)}
                    onPointerCancel={() => endJog(a.axis)}
                    onContextMenu={(e) => e.preventDefault()}
                    disabled={!a.online}
                    title={`Hold to jog ${a.title.toLowerCase()} ${dir}`}
                    style={buttonStyle(a.online)}
                  >
                    {label}
                  </button>
                ))}
                <button className="apu-btn" onClick={() => handleStep(a.axis, -10)} disabled={!a.online} style={buttonStyle(a.online)}>
                  -10°
                </button>
                <button className="apu-btn" onClick={() => handleStep(a.axis, 10)} disabled={!a.online} style={buttonStyle(a.online)}>
                  +10°
                </button>
              </div>

              <div className="apu-manual-row">
                {a.axis === "az" ? (
                  <button
                    className="apu-btn"
                    onClick={() => void run("HOME AZIMUTH", dualApuApi.homeAzimuth)}
                    disabled={!azOnline || homing}
                    style={buttonStyle(azOnline && !homing)}
                  >
                    <RotateCcw size={12} /> Home AZ
                  </button>
                ) : (
                  <button
                    className="apu-btn"
                    onClick={() => void run("ZERO ELEVATION", dualApuApi.zeroElevation)}
                    disabled={!elOnline}
                    style={buttonStyle(elOnline)}
                    title="Set the current elevation as 0°"
                  >
                    <RotateCcw size={12} /> Zero EL
                  </button>
                )}
                <div className="apu-button-spacer" />
                <button
                  className="apu-btn apu-btn-danger-outline"
                  onClick={() => {
                    joggingRef.current[a.axis] = false;
                    void run(`STOP ${a.title}`, () => dualApuApi.stopAxis(a.axis));
                  }}
                  disabled={!a.online}
                  style={buttonStyle(a.online)}
                >
                  <Octagon size={12} /> Stop {a.axis.toUpperCase()}
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="apu-manual-row" style={{ marginTop: 0 }}>
          <button className="apu-btn" onClick={handleApplySpeeds} disabled={!anyOnline} style={buttonStyle(anyOnline)}>
            <Gauge size={12} /> Apply Speeds
          </button>
          <button
            className={`apu-btn ${status?.joystick ? "apu-btn-active" : ""}`}
            onClick={() => void run(`JOYSTICK ${status?.joystick ? "OFF" : "ON"}`, () => dualApuApi.joystick(!status?.joystick))}
            disabled={!anyOnline}
            style={buttonStyle(anyOnline)}
          >
            <Gamepad2 size={12} /> Joystick {status?.joystick ? "ON" : "OFF"}
          </button>
          <div className="apu-button-spacer" />
          <button className="apu-btn apu-btn-stop" onClick={handleStopAll} disabled={!anyOnline} style={buttonStyle(anyOnline)}>
            <Octagon size={12} /> STOP ALL
          </button>
        </div>

        {/* HPM(s) mounted on this APU: its own module and license feature, not part of the jammer */}
        {canFeature("hpm") &&
          hpmAssets.map((hpm) => <HpmControl key={hpm.id} asset={hpm} onCommand={onCommand} />)}

        {/* TABLE MODE */}
        <div className="apu-panel apu-control-panel">
          <div className="apu-section-title" style={{ marginBottom: 10 }}>
            <Table2 size={13} />
            TABLE MODE
          </div>

          <div className="dual-grid-2">
            <div className="dual-axis-block">
              <div className="dual-grid-2">
                <div className="dual-field">
                  <label htmlFor="dual-table-az">AZ target °</label>
                  <input id="dual-table-az" className="dual-input" type="number" step={0.1} value={tableAz} onChange={(e) => setTableAz(e.target.value)} />
                </div>
                <div className="dual-field">
                  <label htmlFor="dual-table-az-rpm">AZ rpm (≤{limits.table_az_max_rpm})</label>
                  <input
                    id="dual-table-az-rpm"
                    className="dual-input"
                    type="number"
                    min={1}
                    max={limits.table_az_max_rpm}
                    value={tableAzRpm}
                    onChange={(e) => setTableAzRpm(Number(e.target.value))}
                  />
                </div>
              </div>
            </div>
            <div className="dual-axis-block">
              <div className="dual-grid-2">
                <div className="dual-field">
                  <label htmlFor="dual-table-el">EL target °</label>
                  <input id="dual-table-el" className="dual-input" type="number" step={0.1} value={tableEl} onChange={(e) => setTableEl(e.target.value)} />
                </div>
                <div className="dual-field">
                  <label htmlFor="dual-table-el-rpm">EL rpm (≤{limits.table_el_max_rpm})</label>
                  <input
                    id="dual-table-el-rpm"
                    className="dual-input"
                    type="number"
                    min={1}
                    max={limits.table_el_max_rpm}
                    value={tableElRpm}
                    onChange={(e) => setTableElRpm(Number(e.target.value))}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="apu-manual-row">
            <button
              className="apu-btn"
              onClick={() => void run(`TABLE SPEED AZ ${tableAzRpm} / EL ${tableElRpm}`, () => dualApuApi.setTableSpeeds(tableAzRpm, tableElRpm))}
              disabled={!anyOnline}
              style={buttonStyle(anyOnline)}
            >
              Set Table Speeds
            </button>
            <button className="apu-btn" onClick={handleEstimate}>
              Estimate
            </button>
            {estimate && (
              <span className="apu-range-limit">
                AZ {estimate.az.toFixed(1)}s · EL {estimate.el.toFixed(1)}s · total {estimate.total.toFixed(1)}s
              </span>
            )}
            <div className="apu-button-spacer" />
            <button className="apu-btn apu-btn-primary" onClick={handleRunTable} disabled={!anyOnline} style={buttonStyle(anyOnline)}>
              Run Table Motion
            </button>
          </div>
        </div>

        {/* SEQUENCES */}
        <div className="apu-panel apu-control-panel">
          <div className="apu-speed-head">
            <div className="apu-section-title">
              <ListOrdered size={13} />
              STEP SEQUENCE
            </div>
            <span className="apu-range-limit">{status?.steps.length ?? 0} step(s)</span>
          </div>

          {status && status.steps.length > 0 ? (
            <div className="dual-steps">
              {status.steps.map((s, i) => (
                <div key={i} className="dual-step">
                  <span style={{ color: t.muted }}>{i + 1}</span>
                  <span>
                    AZ {s.az_target !== null ? fmtSigned(s.az_target) : "--"} @ {s.az_speed}
                  </span>
                  <span>
                    EL {s.el_target !== null ? fmtSigned(s.el_target) : "--"} @ {s.el_speed}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="apu-empty">No steps. Set AZ / EL targets and speeds above, then Add Step.</div>
          )}

          <div className="apu-manual-row">
            <button className="apu-btn" onClick={handleSeqAdd}>
              + Add Step
            </button>
            <button className="apu-btn apu-btn-danger-outline" onClick={() => void run("SEQ CLEAR", dualApuApi.seqClear)}>
              Clear
            </button>
            <div className="apu-button-spacer" />
            <button className="apu-btn apu-btn-primary" onClick={() => void run("SEQ RUN", () => dualApuApi.seqRun(false))} disabled={!anyOnline} style={buttonStyle(anyOnline)}>
              Run
            </button>
            <button className="apu-btn" onClick={() => void run("SEQ LOOP", () => dualApuApi.seqRun(true))} disabled={!anyOnline} style={buttonStyle(anyOnline)}>
              <RefreshCw size={12} /> Loop
            </button>
          </div>

          <div className="apu-manual-row">
            <input
              className="dual-input"
              style={{ flex: "1 1 120px" }}
              placeholder="Sequence name"
              aria-label="Sequence name"
              value={seqName}
              onChange={(e) => setSeqName(e.target.value)}
            />
            <button className="apu-btn" onClick={handleSeqSave}>
              Save
            </button>
            <select
              className="dual-input"
              style={{ flex: "1 1 120px" }}
              aria-label="Saved sequences"
              value={seqLoadName}
              onChange={(e) => setSeqLoadName(e.target.value)}
            >
              <option value="">Saved sequences…</option>
              {(status?.configs ?? []).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button className="apu-btn" onClick={handleSeqLoad} disabled={!seqLoadName} style={buttonStyle(!!seqLoadName)}>
              Load
            </button>
          </div>
        </div>

        <div className="apu-endpoint" style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Activity size={12} />
          Drag the compass for an azimuth target and the gauge for an elevation target, then press Go.
        </div>
      </div>
    </div>
  );
}
