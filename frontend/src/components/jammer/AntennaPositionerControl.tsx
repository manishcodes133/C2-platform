
import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from "react";
import toast from "react-hot-toast";
import Apu3DViewer from "./Apu3DViewer";
import { useJammerTheme } from "../../context/JammerThemeContext";
import {
  Radio,
  Gauge,
  RotateCcw,
  Octagon,
  AlertTriangle,
  Compass,
  Crosshair,
  Activity,
  Zap,
  RefreshCw,
} from "lucide-react";
import {
  apuApi,
  apuErrorMessage,
  type ApuStatus,
} from "../../api/apuApi";
import {
  getAssets,
  type AssetRecord,
} from "../../api/assets";

export interface AntennaPositionerControlProps {
  asset?: AssetRecord;
  azimuth?: number;
  elevation?: number;
  polarization?: "LINEAR" | "CIRCULAR" | "ELLIPTICAL";
  onAzimuthChange?: (val: number) => void;
  onElevationChange?: (val: number) => void;
  onPolarizationChange?: (
    val: "LINEAR" | "CIRCULAR" | "ELLIPTICAL"
  ) => void;
  onCommand?: (
    cmd: string,
    status?: "OK" | "PENDING" | "ERR"
  ) => void;
  compact?: boolean;
  showDial?: boolean;
}

const POLL_MS = 1000;

const wrap360 = (d: number) => ((d % 360) + 360) % 360;

const wrap180 = (d: number) => {
  const w = wrap360(d);
  return w > 180 ? w - 360 : w;
};

const fmtSigned = (d: number, digits = 1) =>
  `${d >= 0 ? "+" : ""}${d.toFixed(digits)}°`;

function getCardinalDirection(deg: number): string {
  const labels = [
    "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
    "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
  ];

  return labels[Math.round(wrap360(deg) / 22.5) % 16];
}

export default function AntennaPositionerControl({
  asset,
  azimuth: controlledAzimuth,
  elevation: controlledElevation,
  polarization: controlledPolarization,
  onAzimuthChange,
  onElevationChange,
  onPolarizationChange,
  onCommand,
  compact = false,
  showDial = true,
}: AntennaPositionerControlProps) {
  const { t } = useJammerTheme();
  const isDark = t.mode === "dark";

  const apuGlassStyle: React.CSSProperties = {
    background: isDark
      ? "rgba(8, 20, 39, 0.68)"
      : "rgba(255, 255, 255, 0.76)",
    border: `1px solid ${
      isDark
        ? "rgba(0, 229, 255, 0.30)"
        : "rgba(0, 135, 175, 0.24)"
    }`,
    color: t.text,
    boxShadow: isDark
      ? "0 8px 24px rgba(0,0,0,0.22), inset 0 1px 0 rgba(255,255,255,0.08)"
      : "0 8px 24px rgba(35,70,100,0.10), inset 0 1px 0 rgba(255,255,255,0.85)",
    backdropFilter: "blur(18px) saturate(145%)",
    WebkitBackdropFilter: "blur(18px) saturate(145%)",
  };

  const [internalElevation, setInternalElevation] = useState(45);

  const [
    internalPolarization,
    setInternalPolarization,
  ] = useState<"LINEAR" | "CIRCULAR" | "ELLIPTICAL">("LINEAR");

  const elevation =
    controlledElevation !== undefined
      ? controlledElevation
      : internalElevation;

  const polarization =
    controlledPolarization !== undefined
      ? controlledPolarization
      : internalPolarization;

  const [status, setStatus] = useState<ApuStatus | null>(null);

  const [activeApuAsset, setActiveApuAsset] =
    useState<AssetRecord | null>(asset ?? null);

  const [apuAssets, setApuAssets] = useState<AssetRecord[]>([]);
  const [connecting, setConnecting] = useState(false);

  // Connection configuration states
  const [connMode, setConnMode] = useState<"hardware" | "simulator">("hardware");
  const [hwType, setHwType] = useState<"serial" | "tcp">("serial");
  const [comPort, setComPort] = useState<string>("COM11");
  const [baudRate, setBaudRate] = useState<number>(9600);
  const [slaveId, setSlaveId] = useState<number>(32);
  const [tcpHost, setTcpHost] = useState<string>("192.168.1.254");
  const [tcpPort, setTcpPort] = useState<number>(4001);
  const [simUrl, setSimUrl] = useState<string>("http://127.0.0.1:5004");
  const [availablePorts, setAvailablePorts] = useState<ApuPort[]>([]);
  const [showConfig, setShowConfig] = useState<boolean>(false);

  const [reachable, setReachable] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [speed, setSpeed] = useState(18.0);
  const [inputAng, setInputAng] = useState<string>("0");
  const [azDrag, setAzDrag] = useState<number | null>(null);

  const svgRef = useRef<SVGSVGElement>(null);
  const isDraggingRef = useRef(false);
  const joggingRef = useRef(false);
  const lastSeqRef = useRef<number | null>(null);

  const activeApuIdRef = useRef<string | null>(null);
  activeApuIdRef.current =
    activeApuAsset?.id != null ? String(activeApuAsset.id) : null;

  const onCommandRef = useRef(onCommand);
  const onAzimuthRef = useRef(onAzimuthChange);

  onCommandRef.current = onCommand;
  onAzimuthRef.current = onAzimuthChange;

  // Load available serial COM ports
  useEffect(() => {
    apuApi.ports().then((ports) => {
      setAvailablePorts(ports || []);
    }).catch(() => {});
  }, []);

  // Update default connection parameters when active asset changes
  useEffect(() => {
    if (!activeApuAsset) return;

    const devCode = (activeApuAsset.device_code || "").trim();
    const isTcp = devCode.toUpperCase() === "TCP" ||
      Boolean(activeApuAsset.ip_address && !devCode.toUpperCase().startsWith("COM"));
    const isSimAsset = (activeApuAsset.name || "").toLowerCase().includes("sim") || activeApuAsset.port === 5004;

    if (isSimAsset) {
      setConnMode("simulator");
      setSimUrl(
        activeApuAsset.ip_address
          ? `http://${activeApuAsset.ip_address}:${activeApuAsset.port || 5004}`
          : "http://127.0.0.1:5004"
      );
    } else {
      setConnMode("hardware");
      if (isTcp) {
        setHwType("tcp");
        if (activeApuAsset.ip_address) setTcpHost(activeApuAsset.ip_address);
        if (activeApuAsset.port) setTcpPort(activeApuAsset.port);
        if (activeApuAsset.operator_id) setSlaveId(Number(activeApuAsset.operator_id) || 32);
      } else {
        setHwType("serial");
        if (devCode) setComPort(devCode);
        if (activeApuAsset.signal_source) setBaudRate(Number(activeApuAsset.signal_source) || 9600);
        if (activeApuAsset.operator_id) setSlaveId(Number(activeApuAsset.operator_id) || 32);
      }
    }
  }, [activeApuAsset]);

  // ------------------------------------------------------------
  // STATUS AND BACKEND MESSAGES
  // ------------------------------------------------------------

  const applyStatus = useCallback((s: ApuStatus) => {
    setStatus(s);
    setReachable(true);
    if (s.connected) {
      setStatusError(null);
    }

    if (typeof s.angle === "number") {
      onAzimuthRef.current?.(
        Math.round(wrap360(s.angle))
      );
    }

    const newest = s.messages.length
      ? s.messages[s.messages.length - 1].seq
      : 0;

    const last = lastSeqRef.current;

    if (last !== null) {
      const from = newest < last ? 0 : last;

      s.messages
        .filter((m) => m.seq > from)
        .forEach((m) =>
          onCommandRef.current?.(
            `APU: ${m.text}`,
            m.level === "error"
              ? "ERR"
              : m.level === "warning"
                ? "PENDING"
                : "OK"
          )
        );
    }

    lastSeqRef.current = newest;
  }, []);

  // Poll APU status
  useEffect(() => {
    let alive = true;
    let timer: number | undefined;

    const tick = async () => {
      try {
        const apuId = activeApuAsset?.id ? String(activeApuAsset.id) : undefined;
        const s = await apuApi.status(apuId);

        if (alive && s) {
          applyStatus(s);
        }
      } catch (err) {
        if (alive) {
          setReachable(false);
          setStatusError(apuErrorMessage(err));
        }
      }

      if (alive) {
        timer = window.setTimeout(tick, POLL_MS);
      }
    };

    void tick();

    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [applyStatus, activeApuAsset?.id]);

  // ------------------------------------------------------------
  // CONNECT AND DISCONNECT HANDLERS
  // ------------------------------------------------------------

  const handleConnect = useCallback(async () => {
    if (connecting) return;
    setConnecting(true);
    setStatusError(null);
    lastSeqRef.current = null;

    const apuId = activeApuAsset?.id ? String(activeApuAsset.id) : undefined;

    try {
      if (connMode === "hardware") {
        let portArg: string;
        if (hwType === "tcp") {
          const host = (tcpHost || "").trim();
          if (!host) throw new Error("Please enter a valid IP address / host for TCP hardware");
          portArg = `${host}:${tcpPort || 4001}`;
        } else {
          const p = (comPort || "").trim();
          if (!p) throw new Error("Please select or enter a serial COM port");
          portArg = p;
        }

        const res = await apuApi.connectHardware({
          port: portArg,
          baudrate: baudRate,
          slave: slaveId,
          apu_id: apuId,
        });

        applyStatus(res.status);
        toast.success(`Connected to APU hardware (${portArg} @ slave ${slaveId})`);
        onCommandRef.current?.(`CONNECTED TO APU HARDWARE (${portArg})`, "OK");
      } else {
        const url = (simUrl || "").trim();
        if (!url) throw new Error("Please enter a simulator URL");

        const res = await apuApi.connectSimulator(url, apuId);
        applyStatus(res.status);
        toast.success(`Connected to APU simulator at ${url}`);
        onCommandRef.current?.(`CONNECTED TO APU SIMULATOR (${url})`, "OK");
      }
    } catch (err: any) {
      const msg = apuErrorMessage(err);
      setStatusError(msg);
      toast.error(`APU Connection Failed: ${msg}`);
      onCommandRef.current?.(`APU CONNECTION FAILED: ${msg}`, "ERR");
    } finally {
      setConnecting(false);
    }
  }, [connecting, activeApuAsset?.id, connMode, hwType, tcpHost, tcpPort, comPort, baudRate, slaveId, simUrl, applyStatus]);

  const handleDisconnect = useCallback(async () => {
    try {
      const apuId = activeApuAsset?.id ? String(activeApuAsset.id) : undefined;
      const res = await apuApi.disconnect(apuId);
      if (res?.status) {
        applyStatus(res.status);
      } else {
        setStatus((prev) =>
          prev
            ? { ...prev, connected: false, status: "DISCONNECTED", state: "IDLE" }
            : null
        );
      }
      toast("APU disconnected.");
      onCommandRef.current?.("APU DISCONNECTED", "OK");
    } catch (err: any) {
      const msg = apuErrorMessage(err);
      toast.error(`Disconnect failed: ${msg}`);
      onCommandRef.current?.(`APU DISCONNECT FAILED: ${msg}`, "ERR");
    }
  }, [activeApuAsset?.id, applyStatus]);

  // Load all configured APUs. Keep the provided asset selected when possible;
  // otherwise select the first active APU.
  useEffect(() => {
    let alive = true;

    const loadApuAssets = async () => {
      try {
        const res = await getAssets();
        if (!alive) return;

        const list = (res.data || []).filter(
          (item) =>
            (item.type || "").toUpperCase() === "APU" &&
            (item.status === "ACTIVE" || !item.status)
        );

        setApuAssets(list);

        const preferredId = asset?.id ?? activeApuAsset?.id;
        const preferred =
          list.find((item) => String(item.id) === String(preferredId)) ||
          (asset && (asset.type || "").toUpperCase() === "APU"
            ? asset
            : null) ||
          list[0] ||
          null;

        setActiveApuAsset(preferred);
      } catch (err) {
        if (alive) {
          setStatusError(apuErrorMessage(err));
        }
      }
    };

    void loadApuAssets();

    return () => {
      alive = false;
    };
  }, []);

  const handleApuSelection = (selectedId: string) => {
    const selectedApu = apuAssets.find(
      (apu) => String(apu.id) === selectedId
    );

    if (!selectedApu || String(selectedApu.id) === String(activeApuAsset?.id)) {
      return;
    }

    setActiveApuAsset(selectedApu);
  };

  const angle =
    typeof status?.angle === "number"
      ? status.angle
      : null;

  useEffect(() => {
    if (angle !== null) {
      onAzimuthRef.current?.(
        Math.round(wrap360(angle))
      );
    }
  }, [angle]);

  // ------------------------------------------------------------
  // COMMAND EXECUTION
  // ------------------------------------------------------------

  const run = useCallback(
    async (
      label: string,
      fn: () => Promise<{ status: ApuStatus }>
    ) => {
      try {
        const res = await fn();

        applyStatus(res.status);

        onCommandRef.current?.(
          `APU ${label}`,
          "OK"
        );

        return true;
      } catch (err) {
        const msg = apuErrorMessage(err);

        onCommandRef.current?.(
          `APU ${label} REFUSED: ${msg}`,
          "ERR"
        );

        toast.error(msg, {
          id: "apu-refusal",
        });

        return false;
      }
    },
    [applyStatus]
  );

  const handleGoTo = useCallback(
    (target: number) => {
      if (!Number.isFinite(target)) return;

      void run(
        `GO TO ${fmtSigned(target)} @ ${speed.toFixed(1)}°/s`,
        () => apuApi.goto(target, speed, activeApuIdRef.current ?? undefined)
      );
    },
    [run, speed]
  );

  const handleStep = useCallback(
    (delta: number) => {
      void run(
        `STEP ${delta > 0 ? "+" : ""}${delta}°`,
        () => apuApi.moveBy(delta, speed, activeApuIdRef.current ?? undefined)
      );
    },
    [run, speed]
  );

  const handleHome = useCallback(() => {
    void run("HOME", () => apuApi.home(undefined, activeApuIdRef.current ?? undefined));
  }, [run]);

  const handleStop = useCallback(() => {
    joggingRef.current = false;
    void run("STOP", () => apuApi.stop(activeApuIdRef.current ?? undefined));
  }, [run]);

  const startJog = useCallback(
    (dir: "+" | "-") => {
      joggingRef.current = true;

      void run(
        `JOG ${dir} @ ${speed.toFixed(1)}°/s`,
        () => apuApi.jog(dir, speed, activeApuIdRef.current ?? undefined)
      );
    },
    [run, speed]
  );

  const endJog = useCallback(() => {
    if (!joggingRef.current) return;

    joggingRef.current = false;

    void run("JOG END", () => apuApi.stop(activeApuIdRef.current ?? undefined));
  }, [run]);

  const handleBrakeToggle = useCallback(() => {
    const engage = !status?.brake_engaged;

    void run(
      engage ? "BRAKE ENGAGE" : "BRAKE RELEASE",
      () => apuApi.brake(engage, activeApuIdRef.current ?? undefined)
    );
  }, [run, status?.brake_engaged]);

  const handleResetAlarm = useCallback(() => {
    void run("ALARM RESET", () => apuApi.resetAlarm(activeApuIdRef.current ?? undefined));
  }, [run]);

  // ------------------------------------------------------------
  // INTERACTIVE DIAL
  // ------------------------------------------------------------

  const updateAngleFromPointer = (
    e: React.PointerEvent
  ) => {
    if (!svgRef.current) return;

    const rect = svgRef.current.getBoundingClientRect();

    const dx =
      e.clientX - (rect.left + rect.width / 2);

    const dy =
      e.clientY - (rect.top + rect.height / 2);

    const deg =
      (Math.atan2(dx, -dy) * 180) / Math.PI;

    setInputAng(
      (
        Math.round(wrap180(deg) * 10) / 10
      ).toString()
    );
  };

  const handlePointerDown = (
    e: React.PointerEvent
  ) => {
    isDraggingRef.current = true;

    (e.target as Element).setPointerCapture?.(
      e.pointerId
    );

    updateAngleFromPointer(e);
  };

  const handlePointerMove = (
    e: React.PointerEvent
  ) => {
    if (isDraggingRef.current) {
      updateAngleFromPointer(e);
    }
  };

  const handlePointerUp = (
    e: React.PointerEvent
  ) => {
    if (!isDraggingRef.current) return;

    isDraggingRef.current = false;

    try {
      (e.target as Element).releasePointerCapture?.(
        e.pointerId
      );
    } catch {
      // Ignore pointer-release errors.
    }
  };

  // ------------------------------------------------------------
  // DERIVED STATE
  // ------------------------------------------------------------

  const connected = !!status?.connected;
  const isSim = status?.mode === "simulator" || (connMode === "simulator" && !connected);

  const online =
    connected && !!status?.comm_ok;

  const homed = !!status?.homed;
  const busy = !!status?.busy;

  const canMove =
    online && homed && !busy;

  const limits = status?.limits ?? {
    min: -180,
    max: 180,
    home_angle: 180,
  };

  const maxDps =
    status?.speed.max_dps ?? 180;

  const rpmPerDps =
    status?.speed.rpm_per_dps ?? 100 / 6;

  const velocity =
    status?.velocity_dps ?? 0;

  const moving =
    Math.abs(velocity) > 0.05 ||
    !!status?.moving;

  const brakeEngaged =
    status?.brake_engaged ?? null;

  const heading =
    status?.compass.live
      ? status.compass.heading ?? null
      : null;

  const targetAngle =
    status?.target ?? null;

  const currentAngle =
    angle ?? 0;

  const hasAlarm =
    !!status &&
    (status.fault || status.alarms.length > 0);

  const stateLabel = connecting
    ? "CONNECTING..."
    : !reachable
      ? "BACKEND OFFLINE"
      : statusError && !connected
        ? "CONNECTION ERROR"
        : !connected
          ? "DISCONNECTED"
          : !status?.comm_ok
            ? "NO COMM"
            : status.state !== "IDLE"
              ? status.state
              : homed
                ? "IDLE"
                : "NOT HOMED";

  const stateColor =
    stateLabel === "IDLE"
      ? t.green
      : stateLabel === "CONNECTING..."
        ? t.accent
        : stateLabel === "MOVING" ||
            stateLabel === "JOGGING"
          ? t.orange
          : stateLabel === "HOMING"
            ? t.accent
            : t.red;

  const rpmEquivalent =
    Math.round(speed * rpmPerDps);

  const hudVars = {
    "--apu-bg": t.bg,
    "--apu-panel": t.panelSecondary,
    "--apu-elevated": t.panelElevated,
    "--apu-surface": t.surface,
    "--apu-text": t.text,
    "--apu-muted": t.muted,
    "--apu-border": t.darkBorder,
    "--apu-accent": t.accent,
    "--apu-green": t.green,
    "--apu-orange": t.orange,
    "--apu-red": t.red,
    "--apu-glass": isDark
      ? "rgba(8, 19, 36, 0.32)"
      : "rgba(255, 255, 255, 0.56)",
    "--apu-shadow": isDark
      ? "0 10px 28px rgba(0,0,0,0.24)"
      : "0 8px 22px rgba(23,43,77,0.10)",
  } as React.CSSProperties;

  const buttonStyle = (
    enabled: boolean
  ): React.CSSProperties => ({
    opacity: enabled ? 1 : 0.48,
    cursor: enabled ? "pointer" : "not-allowed",
  });

  const dialSize = compact ? 190 : 250;
  const cx = dialSize / 2;
  const cy = dialSize / 2;
  const rOuter = compact ? 80 : 105;
  const rInner = compact ? 57 : 76;
  const rHub = compact ? 29 : 39;

  const tickMarks = useMemo(() => {
    const ticks: Array<{
      d: number;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      major: boolean;
      labelX?: number;
      labelY?: number;
      label?: string;
    }> = [];

    for (let d = 0; d < 360; d += 10) {
      const rad =
        ((d - 90) * Math.PI) / 180;

      const major = d % 30 === 0;
      const len = major ? 9 : 4;

      const x1 =
        cx + rOuter * Math.cos(rad);

      const y1 =
        cy + rOuter * Math.sin(rad);

      const x2 =
        cx + (rOuter - len) * Math.cos(rad);

      const y2 =
        cy + (rOuter - len) * Math.sin(rad);

      const labelR = rOuter - 17;

      ticks.push({
        d,
        x1,
        y1,
        x2,
        y2,
        major,
        ...(major
          ? {
              labelX:
                cx + labelR * Math.cos(rad),
              labelY:
                cy + labelR * Math.sin(rad),
              label: `${d}°`,
            }
          : {}),
      });
    }

    return ticks;
  }, [cx, cy, rOuter]);

  const needleRad =
    ((currentAngle - 90) * Math.PI) / 180;

  const needleLength = rOuter - 12;

  const needleTipX =
    cx + needleLength * Math.cos(needleRad);

  const needleTipY =
    cy + needleLength * Math.sin(needleRad);

  const needleBaseX =
    cx + rHub * Math.cos(needleRad);

  const needleBaseY =
    cy + rHub * Math.sin(needleRad);

  const pendingAng = Number(inputAng);

  const pendingRad =
    ((pendingAng - 90) * Math.PI) / 180;

  // ------------------------------------------------------------
  // PREMIUM TACTICAL HUD
  // ------------------------------------------------------------

  return (
    <div
      className={`apu-hud ${compact ? "apu-compact" : ""}`}
      style={hudVars}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <style>{`
        /* Glossy tactical panel */
        .apu-hud {
          --apu-accent-soft: color-mix(in srgb, var(--apu-accent) 12%, transparent);
          width: 100%;
          min-width: 0;
          box-sizing: border-box;
          color: var(--apu-text);
          font-family: Inter, "Segoe UI", system-ui, sans-serif;
          font-size: 12px;
          line-height: 1.4;
          isolation: isolate;
        }

        .apu-hud *,
        .apu-hud *::before,
        .apu-hud *::after {
          box-sizing: border-box;
        }

        .apu-hud button,
        .apu-hud input {
          font: inherit;
        }

        .apu-hud button {
          -webkit-tap-highlight-color: transparent;
        }

        .apu-hud button:focus-visible,
        .apu-hud input:focus-visible {
          outline: 2px solid var(--apu-accent);
          outline-offset: 2px;
        }

        .apu-hud .apu-panel {
          position: relative;
          min-width: 0;
          overflow: hidden;
          border: 1px solid var(--apu-border);
          border-radius: 13px;
          background:
            radial-gradient(ellipse at 8% 0%, var(--apu-accent-soft), transparent 42%),
            linear-gradient(145deg, var(--apu-panel), var(--apu-bg));
          box-shadow:
            var(--apu-shadow),
            inset 0 1px 0 rgba(255,255,255,.045);
        }

        .apu-hud .apu-glass {
          background: linear-gradient(
            135deg,
            var(--apu-glass),
            var(--apu-panel)
          );
          backdrop-filter: blur(14px) saturate(135%);
          -webkit-backdrop-filter: blur(14px) saturate(135%);
        }

        .apu-hud .apu-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
          min-width: 0;
          padding: 12px 14px;
          border: 1px solid var(--apu-border);
          border-radius: 13px;
          background:
            linear-gradient(120deg, var(--apu-glass), var(--apu-panel));
          box-shadow:
            var(--apu-shadow),
            inset 0 1px 0 rgba(255,255,255,.05);
          position: relative;
          overflow: hidden;
        }

        .apu-hud .apu-header::before {
          content: "";
          position: absolute;
          top: 0;
          left: 14px;
          right: 14px;
          height: 2px;
          background: linear-gradient(
            90deg,
            transparent,
            var(--apu-accent),
            var(--apu-green),
            transparent
          );
          opacity: .8;
        }

        .apu-hud .apu-brand {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
        }

        .apu-hud .apu-brand-icon {
          width: 38px;
          height: 38px;
          flex: 0 0 38px;
          display: grid;
          place-items: center;
          border: 1px solid color-mix(in srgb, var(--apu-accent) 38%, transparent);
          border-radius: 10px;
          color: var(--apu-accent);
          background: linear-gradient(
            145deg,
            color-mix(in srgb, var(--apu-accent) 17%, transparent),
            color-mix(in srgb, var(--apu-accent) 5%, transparent)
          );
          box-shadow:
            inset 0 1px 0 rgba(255,255,255,.08),
            0 5px 14px rgba(0,0,0,.12);
        }

        .apu-hud .apu-title {
          color: var(--apu-text);
          font-size: 13px;
          line-height: 1.35;
          font-weight: 850;
          letter-spacing: .55px;
          overflow-wrap: anywhere;
        }

        .apu-hud .apu-subtitle {
          margin-top: 3px;
          color: var(--apu-muted);
          font-size: 9px;
          font-weight: 650;
          letter-spacing: 1px;
        }

        .apu-hud .apu-badges {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          flex-wrap: wrap;
          gap: 6px;
          min-width: 0;
        }

        .apu-hud .apu-badge {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          min-height: 25px;
          max-width: 100%;
          padding: 4px 8px;
          border: 1px solid var(--apu-border);
          border-radius: 7px;
          font-size: 9px;
          font-weight: 800;
          letter-spacing: .45px;
          white-space: nowrap;
        }

        .apu-hud .apu-dot {
          width: 6px;
          height: 6px;
          flex: 0 0 6px;
          border-radius: 50%;
          background: currentColor;
          box-shadow: 0 0 7px currentColor;
        }

        .apu-hud .apu-endpoint {
          min-width: 0;
          color: var(--apu-muted);
          font-size: 10px;
          overflow-wrap: anywhere;
        }

        .apu-hud .apu-endpoint strong {
          color: var(--apu-text);
          font-weight: 750;
        }

        .apu-hud .apu-section-title {
          display: flex;
          align-items: center;
          gap: 7px;
          min-width: 0;
          color: var(--apu-muted);
          font-size: 9px;
          font-weight: 850;
          letter-spacing: .9px;
          text-transform: uppercase;
        }

        .apu-hud .apu-section-title svg {
          flex-shrink: 0;
          color: var(--apu-accent);
        }

        /* Telemetry */
        .apu-hud .apu-telemetry {
          display: grid;
          grid-template-columns: repeat(5, minmax(0, 1fr));
          gap: 7px;
          min-width: 0;
        }

        .apu-hud .apu-metric {
          min-width: 0;
          padding: 10px 6px;
          text-align: center;
          color: var(--apu-text);
          border: 1px solid var(--apu-border);
          border-radius: 10px;
          background: linear-gradient(
            145deg,
            var(--apu-glass),
            var(--apu-panel)
          );
          box-shadow: inset 0 1px 0 rgba(255,255,255,.035);
        }

        .apu-hud .apu-metric-label {
          color: var(--apu-muted);
          font-size: 8px;
          font-weight: 850;
          letter-spacing: .7px;
          text-transform: uppercase;
        }

        .apu-hud .apu-metric-value {
          margin-top: 5px;
          color: var(--apu-text);
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          font-size: 12px;
          line-height: 1.3;
          font-weight: 850;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .apu-hud .apu-metric-hint {
          margin-top: 3px;
          color: var(--apu-muted);
          font-size: 8px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        /* Speed panel */
        .apu-hud .apu-speed-panel,
        .apu-hud .apu-control-panel {
          min-width: 0;
          padding: 12px;
        }

        .apu-hud .apu-speed-head {
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-wrap: wrap;
          gap: 8px;
          margin-bottom: 8px;
        }

        .apu-hud .apu-speed-value {
          color: var(--apu-accent);
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          font-size: 11px;
          font-weight: 850;
          white-space: nowrap;
        }

        .apu-hud .apu-speed-value small {
          color: var(--apu-muted);
          font-size: 9px;
          font-weight: 500;
        }

        .apu-hud .apu-range-row {
          display: flex;
          align-items: center;
          gap: 9px;
          min-width: 0;
        }

        .apu-hud .apu-range-limit {
          flex-shrink: 0;
          color: var(--apu-muted);
          font-size: 9px;
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          white-space: nowrap;
        }

        .apu-hud input[type="range"] {
          display: block;
          width: 100%;
          min-width: 0;
          height: 5px;
          margin: 8px 0;
          accent-color: var(--apu-accent);
          cursor: pointer;
        }

        .apu-hud input[type="range"]:disabled {
          cursor: not-allowed;
        }

        /* Manual controls */
        .apu-hud .apu-manual-row {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 7px;
          min-width: 0;
          margin-top: 10px;
        }

        .apu-hud .apu-angle-input {
          display: flex;
          align-items: center;
          gap: 7px;
          flex: 1 1 125px;
          min-width: 95px;
          padding: 6px 8px;
          border: 1px solid var(--apu-border);
          border-radius: 8px;
          background: var(--apu-bg);
        }

        .apu-hud .apu-angle-input label {
          color: var(--apu-muted);
          font-size: 9px;
          font-weight: 850;
          letter-spacing: .5px;
        }

        .apu-hud .apu-angle-input input {
          width: 100%;
          min-width: 0;
          padding: 1px;
          border: 0;
          outline: none;
          background: transparent;
          color: var(--apu-text);
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          font-size: 12px;
          font-weight: 800;
        }

        .apu-hud .apu-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          min-height: 32px;
          padding: 7px 10px;
          border: 1px solid var(--apu-border);
          border-radius: 8px;
          background: linear-gradient(
            145deg,
            var(--apu-elevated),
            var(--apu-panel)
          );
          color: var(--apu-text);
          font-size: 10px;
          line-height: 1.1;
          font-weight: 800;
          white-space: nowrap;
          cursor: pointer;
          box-shadow: inset 0 1px 0 rgba(255,255,255,.045);
          transition:
            border-color .16s ease,
            background .16s ease,
            box-shadow .16s ease,
            transform .16s ease;
        }

        .apu-hud .apu-btn:not(:disabled):hover {
          border-color: var(--apu-accent);
          box-shadow:
            0 0 0 1px color-mix(in srgb, var(--apu-accent) 12%, transparent),
            0 4px 12px rgba(0,0,0,.12),
            inset 0 1px 0 rgba(255,255,255,.06);
        }

        .apu-hud .apu-btn:not(:disabled):active {
          transform: translateY(1px);
        }

        .apu-hud .apu-btn:disabled {
          cursor: not-allowed;
        }

        .apu-hud .apu-btn-primary {
          border-color: var(--apu-accent);
          background: linear-gradient(
            135deg,
            var(--apu-accent),
            color-mix(in srgb, var(--apu-accent) 78%, white)
          );
          color: #071522;
          box-shadow: 0 3px 10px color-mix(
            in srgb, var(--apu-accent) 17%, transparent
          );
        }

        .apu-hud .apu-btn-stop {
          border-color: var(--apu-red);
          background: linear-gradient(
            135deg,
            var(--apu-red),
            color-mix(in srgb, var(--apu-red) 78%, white)
          );
          color: #231016;
        }

        .apu-hud .apu-btn-danger-outline {
          color: var(--apu-red);
          border-color: color-mix(
            in srgb, var(--apu-red) 45%, var(--apu-border)
          );
        }

        .apu-hud .apu-btn-active {
          color: var(--apu-accent);
          border-color: var(--apu-accent);
          background: color-mix(
            in srgb, var(--apu-accent) 12%, var(--apu-panel)
          );
          box-shadow: inset 0 0 12px color-mix(
            in srgb, var(--apu-accent) 6%, transparent
          );
        }

        .apu-hud .apu-button-spacer {
          flex: 1 1 auto;
        }

        /* Positioning cards */
        .apu-hud .apu-position-grid {
          display: grid;
          grid-template-columns: 1.2fr 1fr 1fr;
          gap: 8px;
          min-width: 0;
        }

        .apu-hud .apu-position-cell {
          min-width: 0;
          padding: 10px;
          border: 1px solid var(--apu-border);
          border-radius: 10px;
          background: linear-gradient(
            145deg,
            var(--apu-glass),
            var(--apu-panel)
          );
        }

        .apu-hud .apu-position-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 5px;
          margin-bottom: 6px;
        }

        .apu-hud .apu-position-label {
          color: var(--apu-muted);
          font-size: 9px;
          font-weight: 850;
          letter-spacing: .5px;
        }

        .apu-hud .apu-position-value {
          color: var(--apu-accent);
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          font-size: 10px;
          font-weight: 850;
          white-space: nowrap;
        }

        .apu-hud .apu-position-range {
          width: 100%;
          display: block;
          margin: 8px 0 5px;
        }

        .apu-hud .apu-range-foot {
          display: flex;
          justify-content: space-between;
          gap: 6px;
          color: var(--apu-muted);
          font-size: 8px;
        }

        .apu-hud .apu-polarization {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 5px;
        }

        .apu-hud .apu-polarization .apu-btn {
          min-width: 0;
          padding: 7px 3px;
          font-size: 9px;
        }

        /* Alerts */
        .apu-hud .apu-alert {
          display: flex;
          align-items: flex-start;
          gap: 8px;
          padding: 10px 11px;
          border: 1px solid color-mix(
            in srgb, var(--apu-red) 45%, transparent
          );
          border-radius: 10px;
          background: color-mix(
            in srgb, var(--apu-red) 8%, var(--apu-panel)
          );
          color: var(--apu-red);
          font-size: 10px;
          font-weight: 700;
          overflow-wrap: anywhere;
        }

        .apu-hud .apu-alert > svg {
          flex-shrink: 0;
          margin-top: 1px;
        }

        .apu-hud .apu-alert-message {
          flex: 1;
          min-width: 0;
        }

        .apu-hud .apu-alert-action {
          flex-shrink: 0;
        }

        .apu-hud .apu-notice {
          padding: 9px 11px;
          border: 1px solid color-mix(
            in srgb, var(--apu-orange) 40%, transparent
          );
          border-radius: 9px;
          background: color-mix(
            in srgb, var(--apu-orange) 8%, var(--apu-panel)
          );
          color: var(--apu-orange);
          font-size: 10px;
          font-weight: 650;
          overflow-wrap: anywhere;
        }

        /* Dial */
        .apu-hud .apu-dial-wrap {
          display: flex;
          justify-content: center;
          align-items: center;
          min-width: 0;
          padding: 5px;
        }

        .apu-hud .apu-dial {
          display: block;
          max-width: 100%;
          height: auto;
          touch-action: none;
          cursor: crosshair;
          filter: drop-shadow(0 6px 12px rgba(0,0,0,.15));
        }

        .apu-hud .apu-dial-layout {
          display: grid;
          grid-template-columns: minmax(0, 1.1fr) minmax(0, .9fr);
          align-items: center;
          gap: 12px;
          padding: 12px;
        }

        .apu-hud .apu-dial-side {
          display: grid;
          gap: 8px;
          min-width: 0;
        }

        .apu-hud .apu-empty {
          padding: 12px 8px;
          color: var(--apu-muted);
          font-size: 10px;
          text-align: center;
        }

        /* Compact mode */
        .apu-hud.apu-compact {
          font-size: 10px;
        }

        .apu-hud.apu-compact .apu-header {
          padding: 8px 10px;
          border-radius: 10px;
        }

        .apu-hud.apu-compact .apu-brand-icon {
          width: 29px;
          height: 29px;
          flex-basis: 29px;
        }

        .apu-hud.apu-compact .apu-title {
          font-size: 10px;
        }

        .apu-hud.apu-compact .apu-subtitle,
        .apu-hud.apu-compact .apu-endpoint {
          font-size: 8px;
        }

        .apu-hud.apu-compact .apu-badge {
          min-height: 22px;
          padding: 3px 6px;
          font-size: 8px;
        }

        .apu-hud.apu-compact .apu-telemetry {
          gap: 4px;
        }

        .apu-hud.apu-compact .apu-metric {
          padding: 7px 3px;
          border-radius: 8px;
        }

        .apu-hud.apu-compact .apu-metric-label {
          font-size: 7px;
          letter-spacing: .35px;
        }

        .apu-hud.apu-compact .apu-metric-value {
          margin-top: 4px;
          font-size: 10px;
        }

        .apu-hud.apu-compact .apu-metric-hint {
          font-size: 7px;
        }

        .apu-hud.apu-compact .apu-section-title {
          font-size: 8px;
        }

        .apu-hud.apu-compact .apu-speed-panel,
        .apu-hud.apu-compact .apu-control-panel {
          padding: 9px;
        }

        .apu-hud.apu-compact .apu-speed-value {
          font-size: 10px;
        }

        .apu-hud.apu-compact .apu-speed-value small,
        .apu-hud.apu-compact .apu-range-limit {
          font-size: 8px;
        }

        .apu-hud.apu-compact .apu-btn {
          min-height: 28px;
          padding: 6px 7px;
          font-size: 9px;
        }

        .apu-hud.apu-compact .apu-angle-input {
          padding: 5px 6px;
        }

        .apu-hud.apu-compact .apu-angle-input input {
          font-size: 11px;
        }

        .apu-hud.apu-compact .apu-position-grid {
          gap: 5px;
        }

        .apu-hud.apu-compact .apu-position-cell {
          padding: 7px;
        }

        .apu-hud.apu-compact .apu-position-label {
          font-size: 8px;
        }

        .apu-hud.apu-compact .apu-position-value {
          font-size: 9px;
        }

        .apu-hud.apu-compact .apu-polarization .apu-btn {
          padding: 5px 2px;
          font-size: 8px;
        }

        .apu-hud.apu-compact .apu-alert,
        .apu-hud.apu-compact .apu-notice {
          padding: 7px 8px;
          font-size: 9px;
        }

        @media (min-width: 600px) {
          .apu-hud.apu-compact .apu-control-layout {
            display: grid;
            grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
            gap: 8px;
            align-items: stretch;
          }

          .apu-hud.apu-compact .apu-control-layout > * {
            min-width: 0;
          }

          .apu-hud.apu-compact .apu-control-layout .apu-manual-row {
            margin-top: 7px;
          }

          .apu-hud.apu-compact .apu-control-layout .apu-button-spacer {
            display: none;
          }
        }

        @media (max-width: 599px) {
          .apu-hud .apu-header {
            align-items: flex-start;
          }

          .apu-hud .apu-badges {
            justify-content: flex-start;
          }

          .apu-hud .apu-dial-layout {
            grid-template-columns: minmax(0, 1fr);
          }

          .apu-hud .apu-dial-side {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .apu-hud .apu-dial-side > .apu-section-title,
          .apu-hud .apu-dial-side > .apu-endpoint {
            grid-column: 1 / -1;
          }
        }

        @media (max-width: 430px) {
          .apu-hud .apu-telemetry {
            gap: 3px;
          }

          .apu-hud .apu-metric {
            padding: 7px 2px;
          }

          .apu-hud .apu-metric-label {
            font-size: 7px;
            letter-spacing: 0;
          }

          .apu-hud .apu-metric-value {
            font-size: 9px;
          }

          .apu-hud .apu-metric-hint {
            font-size: 7px;
          }

          .apu-hud .apu-position-grid {
            grid-template-columns: minmax(0, 1fr);
          }

          .apu-hud .apu-position-cell {
            padding: 8px;
          }

          .apu-hud .apu-dial-side {
            grid-template-columns: minmax(0, 1fr);
          }

          .apu-hud .apu-dial-side > * {
            grid-column: auto;
          }

          .apu-hud .apu-badges {
            gap: 4px;
          }

          .apu-hud .apu-badge {
            padding: 3px 5px;
            font-size: 8px;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .apu-hud .apu-btn {
            transition: none;
          }
        }
      `}</style>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: compact ? 7 : 10,
          minWidth: 0,
        }}
      >
        {/* HEADER */}
        {!compact && (
          <div className="apu-header apu-glass">
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 5,
                minWidth: 0,
                flex: 1,
              }}
            >
              <div className="apu-brand">
                <div className="apu-brand-icon">
                  <Compass size={17} />
                </div>

                <div style={{ minWidth: 0 }}>
                  <div className="apu-title">
                    {activeApuAsset?.name ||
                      (isSim
                        ? "APU SIMULATOR"
                        : "APU-100KG POSITIONER")}
                  </div>

                  <div className="apu-subtitle">
                    ANTENNA POSITIONER CONTROL
                  </div>
                </div>
              </div>

             

<div
  style={{
    display: "flex",
    flexDirection: "column",
    gap: 7,
    minWidth: 220,
    maxWidth: 320,
  }}
>
  <label
    htmlFor="apu-selector"
    style={{
      color: t.textSecondary,
      fontSize: 11,
      fontWeight: 800,
      letterSpacing: "0.09em",
      textTransform: "uppercase",
    }}
  >
    Select APU
  </label>

  <div style={{ position: "relative", width: "100%" }}>
    <select
      id="apu-selector"
      value={
        activeApuAsset?.id != null
          ? String(activeApuAsset.id)
          : ""
      }
      onChange={(e) => handleApuSelection(e.target.value)}
      disabled={connecting || apuAssets.length === 0}
      style={{
        appearance: "none",
        WebkitAppearance: "none",
        width: "100%",
        minHeight: 46,
        padding: "11px 42px 11px 14px",
        borderRadius: 10,
        border: `1px solid ${t.border}`,
        background: t.panel,
        color: t.text,
        fontSize: 13,
        fontWeight: 700,
        cursor: "pointer",
        outline: "none",
        boxShadow: "0 4px 14px rgba(0,0,0,0.12)",
      }}
    >
      <option value="" disabled>
        Choose an APU...
      </option>

      {apuAssets.map((apu) => (
        <option key={apu.id} value={String(apu.id)}>
          {apu.name} —{" "}
          {apu.ip_address
            ? `${apu.ip_address}:${apu.port || 5004}`
            : apu.device_code || "Serial"}
        </option>
      ))}
    </select>

    <div
      style={{
        position: "absolute",
        right: 13,
        top: "50%",
        transform: "translateY(-50%)",
        pointerEvents: "none",
        color: t.textSecondary,
        display: "flex",
        alignItems: "center",
      }}
    >
      <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m7 10 5-5 5 5" />
        <path d="m7 14 5 5 5-5" />
      </svg>
    </div>
  </div>

  <div
    className="apu-endpoint"
    style={{
      display: "flex",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 6,
      fontSize: 10,
      color: t.muted,
      overflowWrap: "anywhere",
    }}
  >
    Endpoint:{" "}
    <strong style={{ color: t.text }}>
      {isSim
        ? status?.sim_url ||
          (activeApuAsset?.ip_address
            ? `${activeApuAsset.ip_address}:${activeApuAsset.port || 5004}`
            : "Not configured")
        : status?.port ||
          activeApuAsset?.device_code ||
          "Configured via APU Asset"}
    </strong>

    {!isSim && status?.baudrate && (
      <span>· {status.baudrate} baud</span>
    )}

    {!isSim && status?.slave && (
      <span>· Slave: {status.slave}</span>
    )}

    {homed && (
      <span style={{ color: t.green, fontWeight: 800 }}>
        · HOMED
      </span>
    )}

    {heading !== null && (
      <span style={{ color: t.orange, fontWeight: 800 }}>
        · {getCardinalDirection(heading)} {heading.toFixed(1)}°
      </span>
    )}
  </div>
</div>


            </div>

            <div
              className="apu-badges"
              style={{ alignSelf: "flex-start", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}
            >
              <span
                className="apu-badge"
                style={{
                  color: isSim ? t.accent : "#38bdf8",
                  borderColor: isSim ? `${t.accent}55` : "rgba(56, 189, 248, 0.4)",
                  background: isSim ? `${t.accent}12` : "rgba(56, 189, 248, 0.12)",
                }}
              >
                {isSim ? "SIMULATOR" : "PHYSICAL HARDWARE"}
              </span>

              <span
                className="apu-badge"
                style={{
                  color: online ? t.green : t.red,
                  borderColor: `${online ? t.green : t.red}55`,
                  background: `${online ? t.green : t.red}12`,
                }}
              >
                <span className="apu-dot" />
                {online ? "ONLINE" : "OFFLINE"}
              </span>

              <span
                className="apu-badge"
                style={{
                  color: stateColor,
                  borderColor: `${stateColor}55`,
                  background: `${stateColor}12`,
                }}
              >
                {stateLabel}
              </span>

              {/* Action Buttons: Connect / Disconnect / Config */}
              {!connected ? (
                <button
                  type="button"
                  onClick={handleConnect}
                  disabled={connecting}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: "0.04em",
                    padding: "4px 12px",
                    borderRadius: 999,
                    background: "rgba(0, 229, 255, 0.18)",
                    color: t.accent,
                    border: `1px solid ${t.accent}80`,
                    cursor: connecting ? "not-allowed" : "pointer",
                    boxShadow: "0 0 10px rgba(0, 229, 255, 0.25)",
                    transition: "all 0.15s ease",
                  }}
                  title="Attempt hardware or simulator connection"
                >
                  <RefreshCw size={11} style={{ animation: connecting ? "spin 1s linear infinite" : "none" }} />
                  {connecting ? "CONNECTING..." : "CONNECT"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleDisconnect}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: "0.04em",
                    padding: "4px 12px",
                    borderRadius: 999,
                    background: "rgba(239, 68, 68, 0.15)",
                    color: t.red,
                    border: `1px solid ${t.red}80`,
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                  title="Disconnect APU controller"
                >
                  DISCONNECT
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowConfig((v) => !v)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 10,
                  fontWeight: 600,
                  padding: "4px 8px",
                  borderRadius: 6,
                  background: showConfig ? `${t.accent}20` : "transparent",
                  color: t.muted,
                  border: `1px solid ${t.border}`,
                  cursor: "pointer",
                }}
                title="Toggle Connection Parameters"
              >
                ⚙ {showConfig ? "HIDE CONFIG" : "CONFIG"}
              </button>
            </div>
          </div>
        )}

        {/* CONNECTION CONFIGURATION PANEL */}
        {(!connected || showConfig) && !compact && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: 8,
              border: `1px solid ${t.border}`,
              background: isDark ? "rgba(10, 25, 47, 0.75)" : "rgba(240, 245, 250, 0.9)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
              fontSize: 11,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 9, fontWeight: 800, color: t.accent, letterSpacing: "1.5px", textTransform: "uppercase" }}>
                  CONNECTION PARAMETERS
                </span>
                <span style={{ color: t.muted }}>·</span>
                {/* Mode Selector */}
                <div style={{ display: "inline-flex", borderRadius: 6, overflow: "hidden", border: `1px solid ${t.border}` }}>
                  <button
                    type="button"
                    onClick={() => setConnMode("hardware")}
                    style={{
                      padding: "3px 8px",
                      fontSize: 10,
                      fontWeight: 700,
                      background: connMode === "hardware" ? `${t.accent}30` : "transparent",
                      color: connMode === "hardware" ? t.accent : t.muted,
                      border: "none",
                      cursor: "pointer",
                    }}
                  >
                    ⚡ PHYSICAL HARDWARE
                  </button>
                  <button
                    type="button"
                    onClick={() => setConnMode("simulator")}
                    style={{
                      padding: "3px 8px",
                      fontSize: 10,
                      fontWeight: 700,
                      background: connMode === "simulator" ? `${t.accent}30` : "transparent",
                      color: connMode === "simulator" ? t.accent : t.muted,
                      border: "none",
                      cursor: "pointer",
                    }}
                  >
                    💻 SIMULATOR
                  </button>
                </div>
              </div>

              {connMode === "hardware" && (
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ color: t.muted, fontSize: 10 }}>COMM:</span>
                  <div style={{ display: "inline-flex", borderRadius: 6, overflow: "hidden", border: `1px solid ${t.border}` }}>
                    <button
                      type="button"
                      onClick={() => setHwType("serial")}
                      style={{
                        padding: "2px 7px",
                        fontSize: 9,
                        fontWeight: 700,
                        background: hwType === "serial" ? "rgba(56, 189, 248, 0.25)" : "transparent",
                        color: hwType === "serial" ? "#38bdf8" : t.muted,
                        border: "none",
                        cursor: "pointer",
                      }}
                    >
                      SERIAL (COM)
                    </button>
                    <button
                      type="button"
                      onClick={() => setHwType("tcp")}
                      style={{
                        padding: "2px 7px",
                        fontSize: 9,
                        fontWeight: 700,
                        background: hwType === "tcp" ? "rgba(56, 189, 248, 0.25)" : "transparent",
                        color: hwType === "tcp" ? "#38bdf8" : t.muted,
                        border: "none",
                        cursor: "pointer",
                      }}
                    >
                      TCP/IP (ETHERNET)
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Hardware Fields */}
            {connMode === "hardware" ? (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8, alignItems: "center" }}>
                {hwType === "serial" ? (
                  <>
                    <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <span style={{ fontSize: 9, color: t.muted, fontWeight: 700 }}>COM PORT</span>
                      <div style={{ display: "flex", gap: 4 }}>
                        {availablePorts.length > 0 ? (
                          <select
                            value={comPort}
                            onChange={(e) => setComPort(e.target.value)}
                            style={{
                              flex: 1,
                              padding: "4px 6px",
                              borderRadius: 4,
                              background: t.panel,
                              color: t.text,
                              border: `1px solid ${t.border}`,
                              fontSize: 11,
                              fontWeight: 700,
                            }}
                          >
                            {availablePorts.map((p) => (
                              <option key={p.device} value={p.device}>
                                {p.device} {p.description ? `(${p.description})` : ""}
                              </option>
                            ))}
                            {!availablePorts.some((p) => p.device.toUpperCase() === comPort.toUpperCase()) && (
                              <option value={comPort}>{comPort} (manual)</option>
                            )}
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={comPort}
                            onChange={(e) => setComPort(e.target.value)}
                            placeholder="COM11"
                            style={{
                              flex: 1,
                              padding: "4px 6px",
                              borderRadius: 4,
                              background: t.panel,
                              color: t.text,
                              border: `1px solid ${t.border}`,
                              fontSize: 11,
                              fontWeight: 700,
                            }}
                          />
                        )}
                      </div>
                    </label>

                    <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <span style={{ fontSize: 9, color: t.muted, fontWeight: 700 }}>BAUD RATE</span>
                      <select
                        value={baudRate}
                        onChange={(e) => setBaudRate(Number(e.target.value))}
                        style={{
                          padding: "4px 6px",
                          borderRadius: 4,
                          background: t.panel,
                          color: t.text,
                          border: `1px solid ${t.border}`,
                          fontSize: 11,
                          fontWeight: 700,
                        }}
                      >
                        {[9600, 19200, 38400, 57600, 115200].map((b) => (
                          <option key={b} value={b}>
                            {b} baud
                          </option>
                        ))}
                      </select>
                    </label>

                    <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <span style={{ fontSize: 9, color: t.muted, fontWeight: 700 }}>SLAVE ID</span>
                      <input
                        type="number"
                        min={1}
                        max={247}
                        value={slaveId}
                        onChange={(e) => setSlaveId(Number(e.target.value))}
                        style={{
                          padding: "4px 6px",
                          borderRadius: 4,
                          background: t.panel,
                          color: t.text,
                          border: `1px solid ${t.border}`,
                          fontSize: 11,
                          fontWeight: 700,
                        }}
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <span style={{ fontSize: 9, color: t.muted, fontWeight: 700 }}>IP ADDRESS / HOST</span>
                      <input
                        type="text"
                        value={tcpHost}
                        onChange={(e) => setTcpHost(e.target.value)}
                        placeholder="192.168.1.254"
                        style={{
                          padding: "4px 6px",
                          borderRadius: 4,
                          background: t.panel,
                          color: t.text,
                          border: `1px solid ${t.border}`,
                          fontSize: 11,
                          fontWeight: 700,
                        }}
                      />
                    </label>

                    <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <span style={{ fontSize: 9, color: t.muted, fontWeight: 700 }}>TCP PORT</span>
                      <input
                        type="number"
                        value={tcpPort}
                        onChange={(e) => setTcpPort(Number(e.target.value))}
                        placeholder="4001"
                        style={{
                          padding: "4px 6px",
                          borderRadius: 4,
                          background: t.panel,
                          color: t.text,
                          border: `1px solid ${t.border}`,
                          fontSize: 11,
                          fontWeight: 700,
                        }}
                      />
                    </label>

                    <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <span style={{ fontSize: 9, color: t.muted, fontWeight: 700 }}>SLAVE ID</span>
                      <input
                        type="number"
                        min={1}
                        max={247}
                        value={slaveId}
                        onChange={(e) => setSlaveId(Number(e.target.value))}
                        style={{
                          padding: "4px 6px",
                          borderRadius: 4,
                          background: t.panel,
                          color: t.text,
                          border: `1px solid ${t.border}`,
                          fontSize: 11,
                          fontWeight: 700,
                        }}
                      />
                    </label>
                  </>
                )}
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ fontSize: 9, color: t.muted, fontWeight: 700 }}>SIMULATOR URL</span>
                <input
                  type="text"
                  value={simUrl}
                  onChange={(e) => setSimUrl(e.target.value)}
                  placeholder="http://127.0.0.1:5004"
                  style={{
                    padding: "4px 8px",
                    borderRadius: 4,
                    background: t.panel,
                    color: t.text,
                    border: `1px solid ${t.border}`,
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                />
              </div>
            )}
          </div>
        )}

        {/* CONNECTION ERROR BANNER */}
        {statusError && !connected && !compact && (
          <div
            style={{
              padding: "7px 12px",
              borderRadius: 6,
              background: "rgba(239, 68, 68, 0.12)",
              border: `1px solid ${t.red}40`,
              color: t.red,
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 11,
              fontWeight: 600,
            }}
          >
            <AlertTriangle size={14} style={{ flexShrink: 0 }} />
            <span style={{ flex: 1 }}>{statusError}</span>
            <button
              type="button"
              onClick={handleConnect}
              disabled={connecting}
              style={{
                fontSize: 10,
                fontWeight: 700,
                padding: "2px 8px",
                borderRadius: 4,
                background: "rgba(239, 68, 68, 0.2)",
                color: t.red,
                border: `1px solid ${t.red}60`,
                cursor: "pointer",
              }}
            >
              RETRY
            </button>
          </div>
        )}

        {!activeApuAsset && !connected && !compact && (
          <div className="apu-notice">
            No active APU asset configured. Go to Admin &gt;
            APU Configuration to set up your APU.
          </div>
        )}

        {/* ALARMS AND CONNECTION WARNINGS */}
        {hasAlarm && (
          <div className="apu-alert">
            <AlertTriangle size={14} />

            <div className="apu-alert-message">
              <div
                style={{
                  fontSize: 9,
                  letterSpacing: ".55px",
                  marginBottom: 2,
                }}
              >
                DRIVE ALARM
              </div>

              {status?.alarms.join(", ") || "Drive fault"}
            </div>

            <button
              className="apu-btn apu-btn-danger-outline apu-alert-action"
              onClick={handleResetAlarm}
              disabled={busy}
              style={buttonStyle(!busy)}
            >
              <RotateCcw size={12} />
              Reset
            </button>
          </div>
        )}

        {!reachable && statusError && (
          <div className="apu-alert">
            <AlertTriangle size={14} />

            <div className="apu-alert-message">
              <div
                style={{
                  fontSize: 9,
                  letterSpacing: ".45px",
                  marginBottom: 2,
                }}
              >
                APU SERVICE UNAVAILABLE
              </div>

              {statusError}
            </div>
          </div>
        )}

        {online && !homed && status?.state !== "HOMING" && (
          <div className="apu-notice">
            <AlertTriangle
              size={12}
              style={{
                display: "inline",
                verticalAlign: "middle",
                marginRight: 5,
              }}
            />
            Not homed — press Home before moving. The APU
            will turn + until the home sensor (X1) at{" "}
            {fmtSigned(limits.home_angle)}.
          </div>
        )}

        {/* INTERACTIVE DIAL */}
     
{showDial && (
  <div className="apu-panel apu-dial-layout">
    {/* LEFT: EXISTING AZIMUTH DIAL */}
    <div className="apu-dial-wrap">
      <svg
        ref={svgRef}
        className="apu-dial"
        width={dialSize}
        height={dialSize}
        viewBox={`0 0 ${dialSize} ${dialSize}`}
        role="img"
        aria-label="Interactive antenna azimuth dial. Drag to select a Go-To target."
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <defs>
          <radialGradient
            id="apuDialBg"
            cx="40%"
            cy="35%"
            r="75%"
          >
            <stop offset="0%" stopColor={t.panelElevated} />
            <stop offset="75%" stopColor={t.surface} />
            <stop offset="100%" stopColor={t.bg} />
          </radialGradient>

          <radialGradient
            id="apuHubBg"
            cx="35%"
            cy="30%"
            r="75%"
          >
            <stop offset="0%" stopColor={t.surface} />
            <stop offset="100%" stopColor={t.panelElevated} />
          </radialGradient>

          <linearGradient
            id="apuNeedle"
            x1="0%"
            y1="0%"
            x2="100%"
            y2="100%"
          >
            <stop
              offset="0%"
              stopColor={t.accent}
              stopOpacity=".55"
            />
            <stop offset="100%" stopColor={t.accent} />
          </linearGradient>
        </defs>

        <circle
          cx={cx}
          cy={cy}
          r={rOuter + 8}
          fill="url(#apuDialBg)"
          stroke={`${t.accent}55`}
          strokeWidth="1.5"
        />

        <circle
          cx={cx}
          cy={cy}
          r={rOuter + 3}
          fill="none"
          stroke={`${t.accent}30`}
        />

        <circle
          cx={cx}
          cy={cy}
          r={rInner}
          fill="none"
          stroke={`${t.accent}35`}
          strokeDasharray="3 4"
        />

        {tickMarks.map((tick) => (
          <React.Fragment key={tick.d}>
            <line
              x1={tick.x1}
              y1={tick.y1}
              x2={tick.x2}
              y2={tick.y2}
              stroke={
                tick.major
                  ? t.accent
                  : `${t.muted}80`
              }
              strokeWidth={tick.major ? 1.5 : 0.8}
            />

            {tick.label &&
              tick.labelX !== undefined &&
              tick.labelY !== undefined && (
                <text
                  x={tick.labelX}
                  y={tick.labelY}
                  fill={t.muted}
                  fontSize={compact ? 7 : 8}
                  fontFamily="monospace"
                  fontWeight="700"
                  textAnchor="middle"
                  dominantBaseline="central"
                >
                  {tick.label}
                </text>
              )}
          </React.Fragment>
        ))}

        <text
          x={cx}
          y={cy - rOuter + 13}
          fill={t.red}
          fontSize="11"
          fontWeight="900"
          textAnchor="middle"
        >
          N
        </text>

        <text
          x={cx + rOuter - 8}
          y={cy + 3}
          fill={t.orange}
          fontSize="10"
          fontWeight="900"
          textAnchor="middle"
        >
          E
        </text>

        <text
          x={cx}
          y={cy + rOuter - 5}
          fill={t.accent}
          fontSize="10"
          fontWeight="900"
          textAnchor="middle"
        >
          S
        </text>

        <text
          x={cx - rOuter + 8}
          y={cy + 3}
          fill={t.accent}
          fontSize="10"
          fontWeight="900"
          textAnchor="middle"
        >
          W
        </text>

        {heading !== null && (
          <g transform={`rotate(${heading}, ${cx}, ${cy})`}>
            <circle
              cx={cx}
              cy={cy - rInner}
              r="5"
              fill={t.orange}
              stroke={t.surface}
              strokeWidth="1"
            />
          </g>
        )}

        {Number.isFinite(pendingAng) && (
          <line
            x1={cx + (rHub + 7) * Math.cos(pendingRad)}
            y1={cy + (rHub + 7) * Math.sin(pendingRad)}
            x2={cx + (rInner - 4) * Math.cos(pendingRad)}
            y2={cy + (rInner - 4) * Math.sin(pendingRad)}
            stroke={t.accent}
            strokeWidth="2"
            strokeDasharray="3 3"
            pointerEvents="none"
          />
        )}

        <g opacity={angle === null ? 0.25 : 1}>
          <line
            x1={needleBaseX}
            y1={needleBaseY}
            x2={needleTipX}
            y2={needleTipY}
            stroke="url(#apuNeedle)"
            strokeWidth="3"
            strokeLinecap="round"
          />

          <circle
            cx={needleTipX}
            cy={needleTipY}
            r="3.5"
            fill={t.accent}
          />
        </g>

        <circle
          cx={cx}
          cy={cy}
          r={rHub}
          fill="url(#apuHubBg)"
          stroke={`${t.accent}80`}
          strokeWidth="1.5"
        />

        <text
          x={cx}
          y={cy - 3}
          fill={t.text}
          fontSize={compact ? 12 : 15}
          fontFamily="monospace"
          fontWeight="900"
          textAnchor="middle"
          dominantBaseline="central"
        >
          {angle !== null ? fmtSigned(angle) : "--.-°"}
        </text>

        <text
          x={cx}
          y={cy + 13}
          fill={stateColor}
          fontSize="7"
          fontFamily="monospace"
          fontWeight="800"
          textAnchor="middle"
        >
          {stateLabel}
        </text>
      </svg>
    </div>

 
  </div>
)}


        {/* FIVE LIVE TELEMETRY CARDS */}
        <div className="apu-telemetry">
          <div className="apu-metric">
            <div className="apu-metric-label">Angle</div>

            <div className="apu-metric-value">
              {angle !== null
                ? fmtSigned(angle, 2)
                : "--"}
            </div>
          </div>

          <div className="apu-metric">
            <div className="apu-metric-label">Target</div>

            <div
              className="apu-metric-value"
              style={{
                color:
                  targetAngle !== null
                    ? t.accent
                    : t.muted,
              }}
            >
              {targetAngle !== null
                ? fmtSigned(targetAngle)
                : "--"}
            </div>
          </div>

          <div className="apu-metric">
            <div className="apu-metric-label">Heading</div>

            <div
              className="apu-metric-value"
              style={{
                color:
                  heading !== null
                    ? t.green
                    : t.muted,
              }}
            >
              {heading !== null
                ? `${heading.toFixed(1)}°`
                : "--"}
            </div>

            {heading !== null && (
              <div className="apu-metric-hint">
                {getCardinalDirection(heading)}
              </div>
            )}
          </div>

          <div className="apu-metric">
            <div className="apu-metric-label">Velocity</div>

            <div
              className="apu-metric-value"
              style={{
                color: moving ? t.orange : t.text,
              }}
            >
              {velocity.toFixed(1)}°/s
            </div>

            <div className="apu-metric-hint">
              {moving ? "Turning" : "Stopped"}
            </div>
          </div>

          <button
            className="apu-metric"
            onClick={handleBrakeToggle}
            disabled={!online || busy}
            title="Engage / release the brake while idle"
            style={{
              cursor:
                online && !busy
                  ? "pointer"
                  : "not-allowed",
              fontFamily: "inherit",
              ...buttonStyle(online && !busy),
            }}
          >
            <div className="apu-metric-label">Brake</div>

            <div
              className="apu-metric-value"
              style={{
                fontSize: compact ? 9 : 11,
                color:
                  brakeEngaged === null
                    ? t.muted
                    : brakeEngaged
                      ? t.green
                      : t.orange,
              }}
            >
              {brakeEngaged === null
                ? "--"
                : brakeEngaged
                  ? "Engaged"
                  : "Released"}
            </div>

            <div className="apu-metric-hint">
              {brakeEngaged === null
                ? "Unavailable"
                : "Toggle"}
            </div>
          </button>
        </div>

        {/* SPEED + MANUAL CONTROLS */}
        <div className="apu-control-layout">
          <div className="apu-panel apu-speed-panel">
            <div className="apu-speed-head">
              <div className="apu-section-title">
                <Gauge size={14} />
                SPEED CONTROL
              </div>

              <div className="apu-speed-value">
                {speed.toFixed(1)}°/s{" "}
                <small>
                  ({rpmEquivalent} rpm)
                </small>
              </div>
            </div>

            <div className="apu-range-row">
              <span className="apu-range-limit">
                1°/s
              </span>

              <input
                aria-label="APU movement speed"
                type="range"
                min={1}
                max={maxDps}
                step={0.5}
                value={speed}
                onChange={(e) =>
                  setSpeed(Number(e.target.value))
                }
              />

              <span className="apu-range-limit">
                {maxDps.toFixed(0)}°/s
              </span>
            </div>
          </div>

          <div className="apu-panel apu-control-panel">
            <div className="apu-section-title">
              <Crosshair size={13} />
              MANUAL POSITIONING
            </div>

            <div className="apu-manual-row">
              <div className="apu-angle-input">
                <label htmlFor="apu-target-angle">
                  ANG
                </label>

                <input
                  id="apu-target-angle"
                  type="number"
                  min={limits.min}
                  max={limits.max}
                  step={0.1}
                  value={inputAng}
                  onChange={(e) =>
                    setInputAng(e.target.value)
                  }
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      canMove
                    ) {
                      handleGoTo(Number(inputAng));
                    }
                  }}
                />

                <span
                  style={{
                    color: t.muted,
                    fontSize: 10,
                  }}
                >
                  °
                </span>
              </div>

              <button
                className="apu-btn apu-btn-primary"
                onClick={() =>
                  handleGoTo(Number(inputAng))
                }
                disabled={!canMove}
                style={buttonStyle(canMove)}
              >
                Go To
              </button>

              <button
                className="apu-btn"
                onClick={() => handleStep(-10)}
                disabled={!canMove}
                style={buttonStyle(canMove)}
              >
                -10°
              </button>

              <button
                className="apu-btn"
                onClick={() => handleStep(10)}
                disabled={!canMove}
                style={buttonStyle(canMove)}
              >
                +10°
              </button>
            </div>

            <div className="apu-manual-row">
              <button
                className="apu-btn"
                onPointerDown={() =>
                  canMove && startJog("-")
                }
                onPointerUp={endJog}
                onPointerLeave={endJog}
                onPointerCancel={endJog}
                onContextMenu={(e) =>
                  e.preventDefault()
                }
                disabled={
                  !canMove &&
                  status?.state !== "JOGGING"
                }
                title="Hold to jog counter-clockwise"
                style={buttonStyle(
                  canMove ||
                    status?.state === "JOGGING"
                )}
              >
                ◀ Jog
              </button>

              <button
                className="apu-btn"
                onPointerDown={() =>
                  canMove && startJog("+")
                }
                onPointerUp={endJog}
                onPointerLeave={endJog}
                onPointerCancel={endJog}
                onContextMenu={(e) =>
                  e.preventDefault()
                }
                disabled={
                  !canMove &&
                  status?.state !== "JOGGING"
                }
                title="Hold to jog clockwise"
                style={buttonStyle(
                  canMove ||
                    status?.state === "JOGGING"
                )}
              >
                Jog ▶
              </button>

              <div className="apu-button-spacer" />

              <button
                className="apu-btn"
                onClick={handleHome}
                disabled={!online || busy}
                style={buttonStyle(
                  online && !busy
                )}
              >
                <RotateCcw size={12} />
                Home
              </button>

              <button
                className="apu-btn apu-btn-stop"
                onClick={handleStop}
                disabled={!connected}
                style={buttonStyle(connected)}
              >
                <Octagon size={12} />
                Stop
              </button>
            </div>
          </div>
        </div>

        {/* AZIMUTH, ELEVATION AND POLARIZATION */}
        <div className="apu-panel apu-control-panel">
          <div
            className="apu-section-title"
            style={{ marginBottom: 10 }}
          >
            <Activity size={13} />
            POSITION CONFIGURATION
          </div>

          <div className="apu-position-grid">
            {/* AZIMUTH */}
            <div className="apu-position-cell">
              <div className="apu-position-head">
                <span className="apu-position-label">
                  AZIMUTH (APU)
                </span>

                <span className="apu-position-value">
                  {azDrag !== null
                    ? `→ ${fmtSigned(azDrag, 0)}`
                    : angle !== null
                      ? fmtSigned(angle, 0)
                      : "--"}
                </span>
              </div>

              <input
                className="apu-position-range"
                aria-label="Azimuth position"
                type="range"
                min={limits.min}
                max={limits.max}
                step={1}
                disabled={!canMove}
                value={
                  azDrag ?? Math.round(angle ?? 0)
                }
                onChange={(e) => {
                  const val = Number(e.target.value);

                  setAzDrag(val);

                  onAzimuthRef.current?.(
                    Math.round(wrap360(val))
                  );
                }}
                onPointerUp={() => {
                  if (azDrag !== null) {
                    handleGoTo(azDrag);
                  }

                  setAzDrag(null);
                }}
                onKeyUp={() => {
                  if (azDrag !== null) {
                    handleGoTo(azDrag);
                  }

                  setAzDrag(null);
                }}
                style={buttonStyle(canMove)}
              />

              <div className="apu-range-foot">
                <span>{limits.min}°</span>
                <span>{limits.max}°</span>
              </div>
            </div>

            {/* ELEVATION */}
            <div className="apu-position-cell">
              <div className="apu-position-head">
                <span className="apu-position-label">
                  ELEVATION
                </span>

                <span className="apu-position-value">
                  {elevation}°
                </span>
              </div>

              <input
                className="apu-position-range"
                aria-label="Elevation"
                type="range"
                min={-90}
                max={90}
                value={elevation}
                onChange={(e) => {
                  const val = Number(e.target.value);

                  onElevationChange?.(val);
                  setInternalElevation(val);

                  onCommandRef.current?.(
                    `ANT EL ${val}°`,
                    "OK"
                  );
                }}
              />

              <div className="apu-range-foot">
                <span>-90°</span>
                <span>+90°</span>
              </div>
            </div>

            {/* POLARIZATION */}
            <div className="apu-position-cell">
              <div
                className="apu-position-head"
                style={{ marginBottom: 9 }}
              >
                <span className="apu-position-label">
                  POLARIZATION
                </span>

                <Zap
                  size={12}
                  color={t.accent}
                />
              </div>

              <div className="apu-polarization">
                {(
                  [
                    "LINEAR",
                    "CIRCULAR",
                    "ELLIPTICAL",
                  ] as const
                ).map((p) => {
                  const active = polarization === p;

                  const shortLabel =
                    p === "LINEAR"
                      ? "LINE"
                      : p === "CIRCULAR"
                        ? "CIRC"
                        : "ELLI";

                  return (
                    <button
                      key={p}
                      className={`apu-btn ${
                        active ? "apu-btn-active" : ""
                      }`}
                      onClick={() => {
                        onPolarizationChange?.(p);

                        setInternalPolarization(p);

                        onCommandRef.current?.(
                          `POLAR ${p}`,
                          "OK"
                        );
                      }}
                      aria-pressed={active}
                      title={p}
                    >
                      {shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
