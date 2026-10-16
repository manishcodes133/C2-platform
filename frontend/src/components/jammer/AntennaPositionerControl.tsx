/**
 * AntennaPositionerControl.tsx
 * Manual control of the APU-100KG antenna positioner (Moons' M54S drive, 100:1 gearbox).
 * All state comes from the backend controller (/apu/*), which drives the hardware over
 * Modbus RTU. Angles are APU angles: 0° = centre of travel, + = clockwise, limits ±180°.
 *  - Drive / compass link (COM port, baud) and live status badges
 *  - Dial showing the live encoder angle; click/drag on the dial picks a Go-To target
 *  - ANGLE / TARGET / HEADING / VELOCITY / BRAKE telemetry (brake pill toggles when idle)
 *  - Speed, Go To, ±10° steps, hold-to-jog, Home, Stop, alarm reset
 */

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import toast from "react-hot-toast";
import { useJammerTheme } from "../../context/JammerThemeContext";
import { Radio, Gauge, RotateCcw, Octagon, Plug, Unplug, AlertTriangle, Compass } from "lucide-react";
import { apuApi, apuErrorMessage, type ApuMode, type ApuPort, type ApuStatus } from "../../api/apu";

interface AntennaPositionerControlProps {
  azimuth: number;
  elevation: number;
  polarization: "LINEAR" | "CIRCULAR" | "ELLIPTICAL";
  onAzimuthChange: (val: number) => void;
  onElevationChange: (val: number) => void;
  onPolarizationChange: (val: "LINEAR" | "CIRCULAR" | "ELLIPTICAL") => void;
  onCommand: (cmd: string, status?: "OK" | "PENDING" | "ERR") => void;
}

const POLL_MS = 250;
const BAUD_RATES = [9600, 19200, 38400, 57600, 115200];

const wrap360 = (d: number) => ((d % 360) + 360) % 360;
const wrap180 = (d: number) => { const w = wrap360(d); return w > 180 ? w - 360 : w; };
const fmtSigned = (d: number, digits = 1) => `${d >= 0 ? "+" : ""}${d.toFixed(digits)}°`;

// ── Cardinal direction helper ────────────────────────────────────────────────
function getCardinalDirection(deg: number): string {
  const labels = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  return labels[Math.round(wrap360(deg) / 22.5) % 16];
}

export default function AntennaPositionerControl({
  elevation,
  polarization,
  onAzimuthChange,
  onElevationChange,
  onPolarizationChange,
  onCommand,
}: AntennaPositionerControlProps) {
  const { t } = useJammerTheme();

  const [status, setStatus] = useState<ApuStatus | null>(null);
  const [reachable, setReachable] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [speed, setSpeed] = useState(18.0); // APU degrees per second
  const [inputAng, setInputAng] = useState<string>("0");
  const [azDrag, setAzDrag] = useState<number | null>(null);
  const [ports, setPorts] = useState<ApuPort[]>([]);
  const [port, setPort] = useState("");
  const [baud, setBaud] = useState(9600);
  const [compassPort, setCompassPort] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [linkMode, setLinkMode] = useState<ApuMode>("hardware");
  const [simUrl, setSimUrl] = useState("");

  const svgRef = useRef<SVGSVGElement>(null);
  const isDraggingRef = useRef(false);
  const joggingRef = useRef(false);
  const lastSeqRef = useRef<number | null>(null);
  const onCommandRef = useRef(onCommand);
  const onAzimuthRef = useRef(onAzimuthChange);
  onCommandRef.current = onCommand;
  onAzimuthRef.current = onAzimuthChange;

  const applyStatus = useCallback((s: ApuStatus) => {
    setStatus(s);
    setReachable(true);
    setStatusError(null);
    if (s.mode === "hardware") setPort(prev => prev || s.port);
    setSimUrl(prev => prev || s.sim_url || "");
    if (s.connected) setLinkMode(s.mode); // follow whichever link is live
    // Relay new controller messages (arrivals, limit trips, homing results) into the command queue
    const newest = s.messages.length ? s.messages[s.messages.length - 1].seq : 0;
    const last = lastSeqRef.current;
    if (last !== null) {
      const from = newest < last ? 0 : last; // backend restarted → sequence reset
      s.messages
        .filter(m => m.seq > from)
        .forEach(m => onCommandRef.current(`APU: ${m.text}`, m.level === "error" ? "ERR" : m.level === "warning" ? "PENDING" : "OK"));
    }
    lastSeqRef.current = newest;
  }, []);

  // Live status poll
  useEffect(() => {
    let alive = true;
    let timer: number | undefined;
    const tick = async () => {
      try {
        const s = await apuApi.status();
        if (alive) applyStatus(s);
      } catch (err) {
        if (alive) {
          setReachable(false);
          setStatusError(apuErrorMessage(err));
        }
      }
      if (alive) timer = window.setTimeout(tick, POLL_MS);
    };
    tick();
    return () => { alive = false; window.clearTimeout(timer); };
  }, [applyStatus]);

  const loadPorts = useCallback(async () => {
    try {
      setPorts(await apuApi.ports());
    } catch {
      setPorts([]);
    }
  }, []);
  useEffect(() => { loadPorts(); }, [loadPorts]);

  const angle = status?.homed ? status.angle : null;

  // Keep the parent's azimuth in sync with the real encoder angle
  useEffect(() => {
    if (angle !== null) onAzimuthRef.current(Math.round(wrap360(angle)));
  }, [angle]);

  const run = useCallback(async (label: string, fn: () => Promise<{ status: ApuStatus }>) => {
    try {
      const res = await fn();
      applyStatus(res.status);
      onCommandRef.current(`APU ${label}`, "OK");
      return true;
    } catch (err) {
      const msg = apuErrorMessage(err);
      onCommandRef.current(`APU ${label} REFUSED: ${msg}`, "ERR");
      toast.error(msg, { id: "apu-refusal" });
      return false;
    }
  }, [applyStatus]);

  // Command handlers
  const handleGoTo = useCallback((target: number) => {
    if (!Number.isFinite(target)) return;
    run(`GO TO ${fmtSigned(target)} @ ${speed.toFixed(1)}°/s`, () => apuApi.goto(target, speed));
  }, [run, speed]);

  const handleStep = useCallback((delta: number) => {
    run(`STEP ${delta > 0 ? "+" : ""}${delta}°`, () => apuApi.moveBy(delta, speed));
  }, [run, speed]);

  const handleHome = useCallback(() => { run("HOME", () => apuApi.home()); }, [run]);

  const handleStop = useCallback(() => {
    joggingRef.current = false;
    run("STOP", apuApi.stop);
  }, [run]);

  const startJog = useCallback((dir: "+" | "-") => {
    joggingRef.current = true;
    run(`JOG ${dir} @ ${speed.toFixed(1)}°/s`, () => apuApi.jog(dir, speed));
  }, [run, speed]);

  const endJog = useCallback(() => {
    if (!joggingRef.current) return;
    joggingRef.current = false;
    run("JOG END", apuApi.stop);
  }, [run]);

  const handleConnect = useCallback(async () => {
    const target = linkMode === "simulator" ? simUrl.trim() : port;
    if (!target) return;
    setConnecting(true);
    if (linkMode === "simulator") await run(`CONNECT SIMULATOR ${target}`, () => apuApi.connectSimulator(target));
    else await run(`CONNECT ${target} @ ${baud}`, () => apuApi.connect(target, baud));
    setConnecting(false);
  }, [run, linkMode, simUrl, port, baud]);

  const handleDisconnect = useCallback(() => { run("DISCONNECT", apuApi.disconnect); }, [run]);

  const compassConnected = !!status?.compass.connected;
  const handleCompass = useCallback(() => {
    if (compassConnected) run("COMPASS DISCONNECT", apuApi.compassDisconnect);
    else if (compassPort) run(`COMPASS CONNECT ${compassPort}`, () => apuApi.compassConnect(compassPort));
  }, [run, compassConnected, compassPort]);

  const handleBrakeToggle = useCallback(() => {
    const engage = !status?.brake_engaged;
    run(engage ? "BRAKE ENGAGE" : "BRAKE RELEASE", () => apuApi.brake(engage));
  }, [run, status?.brake_engaged]);

  const handleResetAlarm = useCallback(() => { run("ALARM RESET", apuApi.resetAlarm); }, [run]);

  // Pointer on the dial picks a Go-To target (it does not move the APU by itself)
  const updateAngleFromPointer = (e: React.PointerEvent) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    const deg = (Math.atan2(dx, -dy) * 180) / Math.PI; // clockwise from 12 o'clock
    setInputAng((Math.round(wrap180(deg) * 10) / 10).toString());
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    isDraggingRef.current = true;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    updateAngleFromPointer(e);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (isDraggingRef.current) updateAngleFromPointer(e);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    try {
      (e.target as Element).releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
  };

  // Derived state
  const connected = !!status?.connected;
  const isSim = connected ? status?.mode === "simulator" : linkMode === "simulator";
  const linkTarget = linkMode === "simulator" ? simUrl.trim() : port;
  const online = connected && !!status?.comm_ok;
  const homed = !!status?.homed;
  const busy = !!status?.busy;
  const canMove = online && homed && !busy;
  const limits = status?.limits ?? { min: -180, max: 180, home_angle: 180 };
  const maxDps = status?.speed.max_dps ?? 180;
  const rpmPerDps = status?.speed.rpm_per_dps ?? 100 / 6;
  const velocity = status?.velocity_dps ?? 0;
  const moving = Math.abs(velocity) > 0.05 || !!status?.moving;
  const brakeEngaged = status?.brake_engaged ?? null;
  const heading = status?.compass.live ? status.compass.heading ?? null : null;
  const targetAngle = status?.target ?? null;
  const currentAngle = angle ?? 0;
  const hasAlarm = !!status && (status.fault || status.alarms.length > 0);
  const stateLabel = !reachable ? "BACKEND OFFLINE"
    : !connected ? "DISCONNECTED"
    : !status?.comm_ok ? "NO COMM"
    : status.state !== "IDLE" ? status.state
    : homed ? "IDLE" : "NOT HOMED";
  const stateColor = stateLabel === "IDLE" ? t.green
    : stateLabel === "MOVING" || stateLabel === "JOGGING" ? t.orange
    : stateLabel === "HOMING" ? t.accent
    : t.red;
  const rpmEquivalent = Math.round(speed * rpmPerDps);

  // Neon glows only suit the dark theme; the light theme uses flat strokes and soft shadows
  const isDark = t.mode === "dark";
  const glow = (color: string, blur: number) => (isDark ? `drop-shadow(0 0 ${blur}px ${color}cc)` : "none");
  const dialShadow = isDark ? "drop-shadow(0 4px 12px rgba(0,0,0,0.5))" : "drop-shadow(0 4px 12px rgba(15,35,55,0.12))";
  const hubShadow = isDark ? "drop-shadow(0 2px 6px rgba(0,0,0,0.6))" : "drop-shadow(0 2px 6px rgba(15,35,55,0.10))";

  const btn = (enabled: boolean): React.CSSProperties => ({
    opacity: enabled ? 1 : 0.4,
    cursor: enabled ? "pointer" : "not-allowed",
  });
  const selectStyle: React.CSSProperties = {
    background: t.panelSecondary, color: t.text, border: `1px solid ${t.darkBorder}`,
    borderRadius: 4, fontSize: 8, fontFamily: "monospace", padding: "2px 4px", outline: "none",
  };
  const smallBtn: React.CSSProperties = {
    padding: "3px 8px", borderRadius: 4, fontSize: 8, fontWeight: 800,
    background: `${t.accent}20`, border: `1px solid ${t.accent}60`, color: t.accent,
    display: "flex", alignItems: "center", gap: 3,
  };
  const toolBtn: React.CSSProperties = {
    padding: "4px 8px", borderRadius: 6, fontSize: 8, fontWeight: 700,
    background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
    color: t.text, fontFamily: "monospace", touchAction: "none",
  };

  // SVG Dial geometry constants
  const dialSize = 270;
  const cx = dialSize / 2;
  const cy = dialSize / 2;
  const rOuter = 118;
  const rInner = 86;
  const rHub = 45;

  // Precompute degree tick marks
  const tickMarks = useMemo(() => {
    const ticks: Array<{
      d: number;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      isMajor: boolean;
      isMedium: boolean;
      labelX?: number;
      labelY?: number;
      labelText?: string;
    }> = [];

    for (let d = 0; d < 360; d += 5) {
      const rad = ((d - 90) * Math.PI) / 180;
      const isMajor = d % 30 === 0;
      const isMedium = d % 10 === 0;
      const len = isMajor ? 11 : isMedium ? 7 : 4;
      const r1 = rOuter;
      const r2 = rOuter - len;

      const x1 = cx + r1 * Math.cos(rad);
      const y1 = cy + r1 * Math.sin(rad);
      const x2 = cx + r2 * Math.cos(rad);
      const y2 = cy + r2 * Math.sin(rad);

      let labelX: number | undefined;
      let labelY: number | undefined;
      let labelText: string | undefined;

      if (isMajor) {
        const rLabel = rOuter - 20;
        labelX = cx + rLabel * Math.cos(rad);
        labelY = cy + rLabel * Math.sin(rad);
        labelText = `${d}°`;
      }

      ticks.push({ d, x1, y1, x2, y2, isMajor, isMedium, labelX, labelY, labelText });
    }
    return ticks;
  }, [cx, cy, rOuter]);

  // Needle angle in radians (clockwise from 12 o'clock)
  const needleRad = ((currentAngle - 90) * Math.PI) / 180;
  const needleLength = rOuter - 14;
  const needleTipX = cx + needleLength * Math.cos(needleRad);
  const needleTipY = cy + needleLength * Math.sin(needleRad);
  const needleBaseX = cx + rHub * Math.cos(needleRad);
  const needleBaseY = cy + rHub * Math.sin(needleRad);

  // Pending Go-To target marker
  const pendingAng = Number(inputAng);
  const pendingRad = ((pendingAng - 90) * Math.PI) / 180;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {/* ── 1. Hardware Status Header ── */}
      <div style={{
        display: "flex", justifyContent: "space-between", alignItems: "flex-start",
        padding: "6px 10px", borderRadius: 8,
        background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
      }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Radio size={13} color={t.accent} />
            <span style={{ fontSize: 10, fontWeight: 800, color: t.text, letterSpacing: "0.5px" }}>
              APU-100KG ({isSim ? "Simulator" : "Physical Hardware"})
            </span>
          </div>
          <div style={{ fontSize: 8, color: t.muted, fontFamily: "monospace" }}>
            Endpoint: <span style={{ color: t.text, fontWeight: 700 }}>{status?.port || "--"}</span>
            {isSim ? (
              status?.name && <> | Unit: <span style={{ color: t.text, fontWeight: 700 }}>{status.name}</span></>
            ) : (
              <>
                {" "}| Slave: <span style={{ color: t.text, fontWeight: 700 }}>{status?.slave ?? "--"}</span>
                {connected && <> | <span style={{ color: t.text, fontWeight: 700 }}>{status?.baudrate}</span> baud</>}
              </>
            )}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3 }}>
          <div style={{ display: "flex", gap: 4 }}>
            <span style={{
              display: "inline-flex", alignItems: "center", gap: 4,
              fontSize: 7.5, fontWeight: 700, padding: "2px 6px", borderRadius: 10,
              background: `${online ? t.green : t.red}15`, border: `1px solid ${online ? t.green : t.red}40`,
              color: online ? t.green : t.red,
            }}>
              <span style={{ width: 5, height: 5, borderRadius: "50%", background: online ? t.green : t.red, boxShadow: `0 0 5px ${online ? t.green : t.red}` }} />
              {online ? "Online" : "Offline"}
            </span>
            <span style={{
              display: "inline-flex", alignItems: "center", gap: 4,
              fontSize: 7.5, fontWeight: 700, padding: "2px 6px", borderRadius: 10,
              background: `${t.accent}15`, border: `1px solid ${t.accent}40`, color: t.accent,
            }}>
              <span style={{ width: 5, height: 5, borderRadius: "50%", background: t.accent }} />
              {isSim ? "Simulator" : "Physical Unit"}{homed ? " · Homed" : ""}
            </span>
          </div>
          <div style={{ fontSize: 8, color: t.muted, fontFamily: "monospace" }}>
            Link: <span style={{ color: online ? t.green : t.red, fontWeight: 700 }}>● {online ? "Online" : "Offline"}</span> |{" "}
            <span style={{ color: stateColor, fontWeight: 700 }}>● {stateLabel}</span>
          </div>
        </div>
      </div>

      {/* ── 2. Drive & Compass Link ── */}
      <div style={{
        display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap",
        padding: "5px 10px", borderRadius: 8,
        background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
      }}>
        {/* Hardware (COM port) or network simulator (IP:port) */}
        <div style={{ display: "flex", border: `1px solid ${t.darkBorder}`, borderRadius: 4, overflow: "hidden" }}>
          {(["hardware", "simulator"] as const).map(m => {
            const active = linkMode === m;
            return (
              <button key={m} onClick={() => setLinkMode(m)} disabled={connected}
                title={m === "hardware" ? "Real drive on a COM port" : "APU simulator on the network"}
                style={{
                  padding: "2px 7px", fontSize: 7.5, fontWeight: 800, border: "none",
                  background: active ? `${t.accent}25` : "transparent",
                  color: active ? t.accent : t.muted,
                  cursor: connected ? "not-allowed" : "pointer",
                  opacity: connected && !active ? 0.4 : 1,
                }}>
                {m === "hardware" ? "HW" : "SIM"}
              </button>
            );
          })}
        </div>

        {linkMode === "simulator" ? (
          <input
            value={simUrl}
            disabled={connected}
            onChange={e => setSimUrl(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && !connected) handleConnect(); }}
            placeholder="192.168.1.50:5004"
            spellCheck={false}
            style={{ ...selectStyle, width: 130 }}
          />
        ) : (
          <>
            <select value={port} disabled={connected} onFocus={loadPorts} onChange={e => setPort(e.target.value)} style={selectStyle}>
              {!ports.some(p => p.device === port) && port && <option value={port}>{port}</option>}
              {ports.map(p => <option key={p.device} value={p.device}>{p.device}</option>)}
              {!port && !ports.length && <option value="">No ports</option>}
            </select>
            <select value={baud} disabled={connected} onChange={e => setBaud(Number(e.target.value))} style={selectStyle}>
              {BAUD_RATES.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
          </>
        )}
        {connected ? (
          <button onClick={handleDisconnect} disabled={busy} style={{ ...smallBtn, ...btn(!busy) }}>
            <Unplug size={10} /> Disconnect
          </button>
        ) : (
          <button onClick={handleConnect} disabled={!linkTarget || connecting || !reachable}
            style={{ ...smallBtn, ...btn(!!linkTarget && !connecting && reachable) }}>
            <Plug size={10} /> {connecting ? "Connecting…" : "Connect"}
          </button>
        )}

        <div style={{ flex: 1 }} />

        {isSim ? (
          <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 8, color: t.muted, fontWeight: 700 }}>
            <Compass size={11} color={t.muted} /> Simulated compass
          </span>
        ) : (
        <>
        <Compass size={11} color={t.muted} />
        <select value={compassConnected ? status?.compass.port ?? "" : compassPort} disabled={compassConnected}
          onFocus={loadPorts} onChange={e => setCompassPort(e.target.value)} style={selectStyle}>
          <option value="">Compass port</option>
          {ports.filter(p => p.device !== status?.port || !connected).map(p => <option key={p.device} value={p.device}>{p.device}</option>)}
          {compassConnected && status?.compass.port && !ports.some(p => p.device === status.compass.port) &&
            <option value={status.compass.port}>{status.compass.port}</option>}
        </select>
        <button onClick={handleCompass} disabled={!compassConnected && !compassPort}
          style={{ ...smallBtn, ...btn(compassConnected || !!compassPort) }}>
          {compassConnected ? "Disconnect" : "Connect"}
        </button>
        </>
        )}
      </div>

      {/* ── 3. Alarm / homing notices ── */}
      {hasAlarm && (
        <div style={{
          display: "flex", alignItems: "center", gap: 6, padding: "5px 10px", borderRadius: 8,
          background: `${t.red}15`, border: `1px solid ${t.red}50`, color: t.red, fontSize: 8, fontWeight: 700,
        }}>
          <AlertTriangle size={11} />
          <span style={{ flex: 1 }}>{status?.alarms.join(", ") || "Drive fault"}</span>
          <button onClick={handleResetAlarm} disabled={busy} style={{ ...smallBtn, color: t.red, borderColor: `${t.red}60`, background: "transparent", ...btn(!busy) }}>
            Reset alarm
          </button>
        </div>
      )}
      {!reachable && statusError && (
        <div style={{
          display: "flex", alignItems: "center", gap: 6, padding: "5px 10px", borderRadius: 8,
          background: `${t.red}15`, border: `1px solid ${t.red}50`, color: t.red, fontSize: 8, fontWeight: 700,
        }}>
          <AlertTriangle size={11} />
          <span>APU service unavailable: {statusError}</span>
        </div>
      )}
      {online && !homed && status?.state !== "HOMING" && (
        <div style={{
          padding: "5px 10px", borderRadius: 8, fontSize: 8, fontWeight: 700,
          background: `${t.orange}15`, border: `1px solid ${t.orange}50`, color: t.orange,
        }}>
          Not homed — press Home before moving. The APU will turn + until the home sensor (X1) at {fmtSigned(limits.home_angle)}.
        </div>
      )}

      {/* ── 4. Tactical Dial ── */}
      <div style={{ display: "flex", justifyContent: "center", position: "relative", userSelect: "none" }}>
        <svg
          ref={svgRef}
          width={dialSize}
          height={dialSize}
          viewBox={`0 0 ${dialSize} ${dialSize}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          style={{ cursor: "crosshair", overflow: "visible", filter: dialShadow }}
        >
          <defs>
            {/* Outer bezel radial gradient */}
            <radialGradient id="dialBgGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={t.panelElevated} />
              <stop offset="75%" stopColor={t.surface} />
              <stop offset="100%" stopColor={t.bg} />
            </radialGradient>

            {/* Hub beveled gradient */}
            <radialGradient id="hubBgGrad" cx="45%" cy="40%" r="60%">
              <stop offset="0%" stopColor={t.surface} />
              <stop offset="100%" stopColor={t.panelElevated} />
            </radialGradient>

            {/* Needle gradient */}
            <linearGradient id="needleGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={t.accent} stopOpacity="0.75" />
              <stop offset="100%" stopColor={t.accent} />
            </linearGradient>

            {/* Heading sphere gradient */}
            <radialGradient id="orangeSphere" cx="35%" cy="35%" r="65%">
              <stop offset="0%" stopColor={t.orange} stopOpacity="0.7" />
              <stop offset="100%" stopColor={t.orange} />
            </radialGradient>
          </defs>

          {/* Base dial circle */}
          <circle cx={cx} cy={cy} r={rOuter + 8} fill="url(#dialBgGrad)" stroke={`${t.accent}30`} strokeWidth="1.5" />
          <circle cx={cx} cy={cy} r={rOuter + 3} fill="none" stroke={`${t.accent}15`} strokeWidth="1" />

          {/* Inner track circles */}
          <circle cx={cx} cy={cy} r={rOuter} fill="none" stroke={`${t.muted}25`} strokeWidth="1" />
          <circle cx={cx} cy={cy} r={rInner} fill="none" stroke={`${t.accent}20`} strokeWidth="1" strokeDasharray="2 3" />
          <circle cx={cx} cy={cy} r={rHub + 10} fill="none" stroke={`${t.muted}15`} strokeWidth="1" />

          {/* Ticks and degree labels */}
          {tickMarks.map(({ d, x1, y1, x2, y2, isMajor, isMedium, labelX, labelY, labelText }) => (
            <React.Fragment key={`tick-${d}`}>
              <line
                x1={x1} y1={y1} x2={x2} y2={y2}
                stroke={isMajor ? t.accent : isMedium ? `${t.muted}80` : `${t.muted}40`}
                strokeWidth={isMajor ? 1.6 : isMedium ? 1.1 : 0.7}
              />
              {labelText && labelX !== undefined && labelY !== undefined && (
                <text
                  x={labelX}
                  y={labelY}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize="7.5"
                  fontFamily="monospace"
                  fontWeight="600"
                  fill={`${t.muted}`}
                  transform={`rotate(${d}, ${labelX}, ${labelY})`}
                  style={{ pointerEvents: "none" }}
                >
                  {labelText}
                </text>
              )}
            </React.Fragment>
          ))}

          {/* Cardinal Markers (N, E, S, W) */}
          <text x={cx} y={cy - rOuter + 16} textAnchor="middle" dominantBaseline="central" fontSize="12"
            fontFamily="monospace" fontWeight="900" fill={t.red}
            style={{ filter: glow(t.red, 3) }}>
            N
          </text>
          <text x={cx + rOuter - 14} y={cy} textAnchor="middle" dominantBaseline="central" fontSize="11"
            fontFamily="monospace" fontWeight="900" fill={t.orange}>
            E
          </text>
          <text x={cx} y={cy + rOuter - 14} textAnchor="middle" dominantBaseline="central" fontSize="11"
            fontFamily="monospace" fontWeight="900" fill={t.accent}>
            S
          </text>
          <text x={cx - rOuter + 14} y={cy} textAnchor="middle" dominantBaseline="central" fontSize="11"
            fontFamily="monospace" fontWeight="900" fill={t.accent}>
            W
          </text>

          {/* Compass heading marker (orange bead), only while the compass answers */}
          {heading !== null && (
            <g transform={`rotate(${heading}, ${cx}, ${cy})`}>
              <circle
                cx={cx}
                cy={cy - rInner}
                r="6.5"
                fill="url(#orangeSphere)"
                stroke={t.orange}
                strokeWidth="1"
                style={{ filter: glow(t.orange, 4) }}
              />
              <polygon
                points={`${cx - 2.5},${cy - rInner + 7} ${cx + 2.5},${cy - rInner + 7} ${cx},${cy - rInner + 11}`}
                fill={t.orange}
              />
            </g>
          )}

          {/* Pending Go-To target (picked on the dial or typed) */}
          {Number.isFinite(pendingAng) && (
            <line
              x1={cx + (rHub + 12) * Math.cos(pendingRad)} y1={cy + (rHub + 12) * Math.sin(pendingRad)}
              x2={cx + (rInner - 4) * Math.cos(pendingRad)} y2={cy + (rInner - 4) * Math.sin(pendingRad)}
              stroke="#a78bfa" strokeWidth="1.5" strokeDasharray="3 3" style={{ pointerEvents: "none" }}
            />
          )}

          {/* Antenna Direction Arrow Needle (live encoder angle) */}
          <g opacity={angle === null ? 0.25 : 1}>
            <line
              x1={needleBaseX}
              y1={needleBaseY}
              x2={needleTipX}
              y2={needleTipY}
              stroke="url(#needleGrad)"
              strokeWidth="3.2"
              strokeLinecap="round"
              style={{ filter: glow(t.accent, 5) }}
            />
            <g transform={`rotate(${currentAngle}, ${needleTipX}, ${needleTipY})`}>
              <polygon
                points={`${needleTipX},${needleTipY - 8} ${needleTipX - 4.5},${needleTipY + 4} ${needleTipX + 4.5},${needleTipY + 4}`}
                fill={t.accent}
                style={{ filter: glow(t.accent, 4) }}
              />
            </g>
          </g>

          {/* Center Hub Bezel */}
          <circle
            cx={cx}
            cy={cy}
            r={rHub}
            fill="url(#hubBgGrad)"
            stroke={`${t.accent}40`}
            strokeWidth="1.5"
            style={{ filter: hubShadow }}
          />
          <circle cx={cx} cy={cy} r={rHub - 3} fill="none" stroke={`${t.accent}20`} strokeWidth="1" />

          {/* Center Hub Digital Readouts */}
          <text x={cx} y={cy - 4} textAnchor="middle" dominantBaseline="central" fontSize="16"
            fontFamily="monospace" fontWeight="900" fill={t.text} style={{ letterSpacing: "-0.5px" }}>
            {angle !== null ? fmtSigned(angle) : "--.-°"}
          </text>
          <text x={cx} y={cy + 13} textAnchor="middle" dominantBaseline="central" fontSize="7.5"
            fontFamily="monospace" fontWeight="800" fill={stateColor}>
            {stateLabel}
          </text>
        </svg>
      </div>

      {/* ── 5. Five Telemetry Info Cards ── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 5 }}>
        {/* Angle */}
        <div style={{
          background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
          borderRadius: 6, padding: "5px 4px", textAlign: "center",
        }}>
          <div style={{ fontSize: 7.5, color: t.muted, fontWeight: 700, letterSpacing: "0.5px" }}>ANGLE</div>
          <div style={{ fontSize: 10, color: t.text, fontWeight: 800, fontFamily: "monospace", marginTop: 2 }}>
            {angle !== null ? fmtSigned(angle, 2) : "--"}
          </div>
        </div>

        {/* Target */}
        <div style={{
          background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
          borderRadius: 6, padding: "5px 4px", textAlign: "center",
        }}>
          <div style={{ fontSize: 7.5, color: t.muted, fontWeight: 700, letterSpacing: "0.5px" }}>TARGET</div>
          <div style={{ fontSize: 10, color: targetAngle !== null ? t.accent : t.muted, fontWeight: 800, fontFamily: "monospace", marginTop: 2 }}>
            {targetAngle !== null ? fmtSigned(targetAngle) : "--"}
          </div>
        </div>

        {/* Heading (compass) */}
        <div style={{
          background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
          borderRadius: 6, padding: "5px 4px", textAlign: "center",
        }}>
          <div style={{ fontSize: 7.5, color: t.muted, fontWeight: 700, letterSpacing: "0.5px" }}>HEADING</div>
          <div style={{ fontSize: 10, color: heading !== null ? t.green : t.muted, fontWeight: 800, fontFamily: "monospace", marginTop: 2 }}>
            {heading !== null ? `${heading.toFixed(1)}°` : "--"}
          </div>
          {heading !== null && <div style={{ fontSize: 6.5, color: t.muted }}>{getCardinalDirection(heading)}</div>}
        </div>

        {/* Velocity */}
        <div style={{
          background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
          borderRadius: 6, padding: "5px 4px", textAlign: "center",
        }}>
          <div style={{ fontSize: 7.5, color: t.muted, fontWeight: 700, letterSpacing: "0.5px" }}>VELOCITY</div>
          <div style={{ fontSize: 9, color: moving ? t.orange : t.text, fontWeight: 800, fontFamily: "monospace", marginTop: 2, whiteSpace: "nowrap" }}>
            {`${velocity.toFixed(1)}°/s`}
          </div>
          <div style={{ fontSize: 6.5, color: t.muted }}>
            {moving ? "(Turning)" : "(Stopped)"}
          </div>
        </div>

        {/* Brake (click to engage / release while idle) */}
        <button
          onClick={handleBrakeToggle}
          disabled={!online || busy}
          title="Engage / release the brake (only while idle)"
          style={{
            background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
            borderRadius: 6, padding: "5px 4px", textAlign: "center", ...btn(online && !busy),
          }}
        >
          <div style={{ fontSize: 7.5, color: t.muted, fontWeight: 700, letterSpacing: "0.5px" }}>BRAKE</div>
          <div style={{
            fontSize: 9.5, fontWeight: 800, fontFamily: "monospace", marginTop: 2,
            color: brakeEngaged === null ? t.muted : brakeEngaged ? t.green : t.orange,
          }}>
            {brakeEngaged === null ? "--" : brakeEngaged ? "Engaged" : "Released"}
          </div>
        </button>
      </div>

      {/* ── 6. Speed Control Slider ── */}
      <div style={{
        background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
        borderRadius: 8, padding: "6px 10px", display: "flex", flexDirection: "column", gap: 4,
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <Gauge size={12} color={t.accent} />
            <span style={{ fontSize: 8, fontWeight: 800, color: t.muted, letterSpacing: "1px" }}>SPEED CONTROL</span>
          </div>
          <span style={{ fontSize: 9, fontWeight: 800, color: t.accent, fontFamily: "monospace" }}>
            {speed.toFixed(1)} °/s <span style={{ color: t.muted, fontWeight: 400 }}>({rpmEquivalent} rpm)</span>
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontSize: 7, color: t.muted, fontFamily: "monospace" }}>1°/s</span>
          <input
            type="range"
            min={1.0}
            max={maxDps}
            step={0.5}
            value={speed}
            onChange={e => setSpeed(Number(e.target.value))}
            style={{ flex: 1, accentColor: t.accent, cursor: "pointer", height: 4 }}
          />
          <span style={{ fontSize: 7, color: t.muted, fontFamily: "monospace" }}>{maxDps.toFixed(0)}°/s</span>
        </div>
      </div>

      {/* ── 7. Action Control Toolbar ── */}
      <div style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
        {/* ANG Input + Go To */}
        <div style={{
          display: "flex", alignItems: "center", gap: 2,
          background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
          borderRadius: 6, padding: "2px 4px",
        }}>
          <span style={{ fontSize: 8, color: t.muted, fontWeight: 800 }}>ANG</span>
          <input
            type="number"
            min={limits.min}
            max={limits.max}
            step={0.1}
            value={inputAng}
            onChange={e => setInputAng(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter" && canMove) handleGoTo(Number(inputAng));
            }}
            style={{
              width: 44, background: "transparent", border: "none", outline: "none",
              color: t.text, fontSize: 9, fontWeight: 800, fontFamily: "monospace", textAlign: "right",
            }}
          />
          <span style={{ fontSize: 8, color: t.muted }}>°</span>
          <button
            onClick={() => handleGoTo(Number(inputAng))}
            disabled={!canMove}
            style={{
              padding: "4px 8px", borderRadius: 4, fontSize: 8, fontWeight: 800,
              background: t.accent, color: "#000", border: "none", ...btn(canMove),
            }}
          >
            Go To
          </button>
        </div>

        {/* -10° and +10° steps */}
        <button onClick={() => handleStep(-10)} disabled={!canMove} style={{ ...toolBtn, ...btn(canMove) }}>-10°</button>
        <button onClick={() => handleStep(10)} disabled={!canMove} style={{ ...toolBtn, ...btn(canMove) }}>+10°</button>

        {/* Hold-to-jog */}
        <button
          onPointerDown={() => canMove && startJog("-")}
          onPointerUp={endJog}
          onPointerLeave={endJog}
          disabled={!canMove && status?.state !== "JOGGING"}
          title="Hold to jog counter-clockwise"
          style={{ ...toolBtn, ...btn(canMove || status?.state === "JOGGING") }}
        >
          ◀ Jog
        </button>
        <button
          onPointerDown={() => canMove && startJog("+")}
          onPointerUp={endJog}
          onPointerLeave={endJog}
          disabled={!canMove && status?.state !== "JOGGING"}
          title="Hold to jog clockwise"
          style={{ ...toolBtn, ...btn(canMove || status?.state === "JOGGING") }}
        >
          Jog ▶
        </button>

        <div style={{ flex: 1 }} />

        {/* Home Button */}
        <button
          onClick={handleHome}
          disabled={!online || busy}
          style={{
            padding: "4px 9px", borderRadius: 6, fontSize: 8, fontWeight: 800,
            background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
            color: t.text, display: "flex", alignItems: "center", gap: 4, ...btn(online && !busy),
          }}
        >
          <RotateCcw size={10} color={t.muted} />
          Home
        </button>

        {/* Stop Button (always available while connected) */}
        <button
          onClick={handleStop}
          disabled={!connected}
          style={{
            padding: "4px 11px", borderRadius: 6, fontSize: 8, fontWeight: 900,
            background: t.red, border: `1px solid ${t.red}`,
            color: "#fff", boxShadow: isDark ? `0 0 10px ${t.red}80` : "none",
            display: "flex", alignItems: "center", gap: 3, ...btn(connected),
          }}
        >
          <Octagon size={10} />
          Stop
        </button>
      </div>

      {/* ── 8. Azimuth, Elevation & Polarization ── */}
      <div style={{
        background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
        borderRadius: 8, padding: "8px 10px", display: "flex", flexDirection: "column", gap: 6,
      }}>
        {/* Azimuth: drag, then release to send a Go To */}
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
            <span style={{ fontSize: 8, color: t.muted, fontWeight: 700 }}>AZIMUTH (APU)</span>
            <span style={{ fontSize: 9, color: "#a78bfa", fontFamily: "monospace", fontWeight: 800 }}>
              {azDrag !== null ? `→ ${fmtSigned(azDrag, 0)}` : angle !== null ? fmtSigned(angle, 0) : "--"}
            </span>
          </div>
          <input
            type="range"
            min={limits.min}
            max={limits.max}
            step={1}
            disabled={!canMove}
            value={azDrag ?? Math.round(angle ?? 0)}
            onChange={e => setAzDrag(Number(e.target.value))}
            onPointerUp={() => {
              if (azDrag !== null) handleGoTo(azDrag);
              setAzDrag(null);
            }}
            onKeyUp={() => {
              if (azDrag !== null) handleGoTo(azDrag);
              setAzDrag(null);
            }}
            style={{ width: "100%", accentColor: "#a78bfa", height: 4, ...btn(canMove) }}
          />
        </div>

        {/* Elevation manual slider */}
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
            <span style={{ fontSize: 8, color: t.muted, fontWeight: 700 }}>ELEVATION</span>
            <span style={{ fontSize: 9, color: "#a78bfa", fontFamily: "monospace", fontWeight: 800 }}>
              {elevation}°
            </span>
          </div>
          <input
            type="range"
            min={-90}
            max={90}
            value={elevation}
            onChange={e => {
              const val = Number(e.target.value);
              onElevationChange(val);
              onCommand(`ANT EL ${val}°`, "OK");
            }}
            style={{ width: "100%", accentColor: "#a78bfa", cursor: "pointer", height: 4 }}
          />
        </div>

        {/* Polarization Buttons */}
        <div>
          <div style={{ fontSize: 8, color: t.muted, fontWeight: 700, marginBottom: 4 }}>POLARIZATION</div>
          <div style={{ display: "flex", gap: 4 }}>
            {(["LINEAR", "CIRCULAR", "ELLIPTICAL"] as const).map(p => {
              const active = polarization === p;
              const shortLabel = p === "LINEAR" ? "LINE" : p === "CIRCULAR" ? "CIRC" : "ELLI";
              return (
                <button
                  key={p}
                  onClick={() => {
                    onPolarizationChange(p);
                    onCommand(`POLAR ${p}`, "OK");
                  }}
                  style={{
                    flex: 1, padding: "5px 0", borderRadius: 4, fontSize: 8, fontWeight: 800,
                    border: `1px solid ${active ? "#a78bfa" : t.darkBorder}`,
                    background: active ? "#a78bfa25" : "transparent",
                    color: active ? "#a78bfa" : t.muted,
                    boxShadow: active ? "0 0 8px rgba(167,139,250,0.3)" : "none",
                    cursor: "pointer", transition: "all 0.2s",
                  }}
                >
                  {shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
