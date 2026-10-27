// /**
//  * AntennaPositionerControl.tsx
//  * Manual control of the APU-100KG antenna positioner (Moons' M54S drive, 100:1 gearbox).
//  * All state comes from the backend controller (/apu/*), which drives the hardware over
//  * Modbus RTU. Angles are APU angles: 0° = centre of travel, + = clockwise, limits ±180°.
//  *  - Drive / compass link (COM port, baud) and live status badges
//  *  - Dial showing the live encoder angle; click/drag on the dial picks a Go-To target
//  *  - ANGLE / TARGET / HEADING / VELOCITY / BRAKE telemetry (brake pill toggles when idle)
//  *  - Speed, Go To, ±10° steps, hold-to-jog, Home, Stop, alarm reset
//  */

// import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
// import toast from "react-hot-toast";
// import { useJammerTheme } from "../../context/JammerThemeContext";
// import { Radio, Gauge, RotateCcw, Octagon, AlertTriangle, Compass } from "lucide-react";
// import { apuApi, apuErrorMessage, type ApuStatus } from "../../api/apu";
// import { getAssets, type AssetRecord } from "../../api/assets";

// export interface AntennaPositionerControlProps {
//   asset?: AssetRecord;
//   azimuth?: number;
//   elevation?: number;
//   polarization?: "LINEAR" | "CIRCULAR" | "ELLIPTICAL";
//   onAzimuthChange?: (val: number) => void;
//   onElevationChange?: (val: number) => void;
//   onPolarizationChange?: (val: "LINEAR" | "CIRCULAR" | "ELLIPTICAL") => void;
//   onCommand?: (cmd: string, status?: "OK" | "PENDING" | "ERR") => void;
//   compact?: boolean;
//   showDial?: boolean;
// }

// const POLL_MS = 250;

// const wrap360 = (d: number) => ((d % 360) + 360) % 360;
// const wrap180 = (d: number) => { const w = wrap360(d); return w > 180 ? w - 360 : w; };
// const fmtSigned = (d: number, digits = 1) => `${d >= 0 ? "+" : ""}${d.toFixed(digits)}°`;

// // ── Cardinal direction helper ────────────────────────────────────────────────
// function getCardinalDirection(deg: number): string {
//   const labels = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
//   return labels[Math.round(wrap360(deg) / 22.5) % 16];
// }

// export default function AntennaPositionerControl({
//   asset,
//   azimuth: controlledAzimuth,
//   elevation: controlledElevation,
//   polarization: controlledPolarization,
//   onAzimuthChange,
//   onElevationChange,
//   onPolarizationChange,
//   onCommand,
//   compact = false,
//   showDial = true,
// }: AntennaPositionerControlProps) {
//   const { t } = useJammerTheme();

//   const [internalElevation, setInternalElevation] = useState(45);
//   const [internalPolarization, setInternalPolarization] = useState<"LINEAR" | "CIRCULAR" | "ELLIPTICAL">("LINEAR");

//   const elevation = controlledElevation !== undefined ? controlledElevation : internalElevation;
//   const polarization = controlledPolarization !== undefined ? controlledPolarization : internalPolarization;

//   const [status, setStatus] = useState<ApuStatus | null>(null);
//   const [activeApuAsset, setActiveApuAsset] = useState<AssetRecord | null>(asset ?? null);
//   const [reachable, setReachable] = useState(true);
//   const [statusError, setStatusError] = useState<string | null>(null);
//   const [speed, setSpeed] = useState(18.0); // APU degrees per second
//   const [inputAng, setInputAng] = useState<string>("0");
//   const [azDrag, setAzDrag] = useState<number | null>(null);

//   const svgRef = useRef<SVGSVGElement>(null);
//   const isDraggingRef = useRef(false);
//   const joggingRef = useRef(false);
//   const lastSeqRef = useRef<number | null>(null);
//   const onCommandRef = useRef(onCommand);
//   const onAzimuthRef = useRef(onAzimuthChange);
//   onCommandRef.current = onCommand;
//   onAzimuthRef.current = onAzimuthChange;

//   const applyStatus = useCallback((s: ApuStatus) => {
//     setStatus(s);
//     setReachable(true);
//     setStatusError(null);
//     if (typeof s.angle === "number") {
//       onAzimuthRef.current?.(Math.round(wrap360(s.angle)));
//     }
//     // Relay new controller messages (arrivals, limit trips, homing results) into the command queue
//     const newest = s.messages.length ? s.messages[s.messages.length - 1].seq : 0;
//     const last = lastSeqRef.current;
//     if (last !== null) {
//       const from = newest < last ? 0 : last; // backend restarted → sequence reset
//       s.messages
//         .filter(m => m.seq > from)
//         .forEach(m => onCommandRef.current?.(`APU: ${m.text}`, m.level === "error" ? "ERR" : m.level === "warning" ? "PENDING" : "OK"));
//     }
//     lastSeqRef.current = newest;
//   }, []);

//   // Live status poll
//   useEffect(() => {
//     let alive = true;
//     let timer: number | undefined;
//     const tick = async () => {
//       try {
//         const s = await apuApi.status();
//         if (alive) applyStatus(s);
//       } catch (err) {
//         if (alive) {
//           setReachable(false);
//           setStatusError(apuErrorMessage(err));
//         }
//       }
//       if (alive) timer = window.setTimeout(tick, POLL_MS);
//     };
//     tick();
//     return () => { alive = false; window.clearTimeout(timer); };
//   }, [applyStatus]);

//   // Sync with APU Configuration from Assets Management or prop
//   useEffect(() => {
//     let alive = true;
//     const syncApuAsset = async () => {
//       if (asset) {
//         setActiveApuAsset(asset);
//         if (!status?.connected) {
//           try {
//             if (asset.ip_address) {
//               const port = asset.port || 5004;
//               await apuApi.connectSimulator(`${asset.ip_address}:${port}`);
//             } else if (asset.device_code) {
//               const baud = asset.signal_source ? Number(asset.signal_source) : 9600;
//               const slave = asset.operator_id ? Number(asset.operator_id) : 32;
//               await apuApi.connect(asset.device_code, baud, slave);
//             }
//           } catch {
//             // connection attempt in background
//           }
//         }
//         return;
//       }

//       try {
//         const res = await getAssets();
//         if (!alive) return;
//         const apu = res.data.find(
//           (a) => (a.type || "").toUpperCase() === "APU" && (a.status === "ACTIVE" || !a.status)
//         );
//         if (apu) {
//           setActiveApuAsset(apu);
//           // If backend controller is currently not connected, automatically connect using APU configuration
//           if (!status?.connected) {
//             if (apu.ip_address) {
//               const port = apu.port || 5004;
//               await apuApi.connectSimulator(`${apu.ip_address}:${port}`);
//             } else if (apu.device_code) {
//               const baud = apu.signal_source ? Number(apu.signal_source) : 9600;
//               const slave = apu.operator_id ? Number(apu.operator_id) : 32;
//               await apuApi.connect(apu.device_code, baud, slave);
//             }
//           }
//         }
//       } catch {
//         // ignore background asset query failure
//       }
//     };
//     syncApuAsset();
//     return () => { alive = false; };
//   }, [asset, status?.connected]);

//   const angle = typeof status?.angle === "number" ? status.angle : null;

//   // Keep the parent's azimuth in sync with the real encoder angle
//   useEffect(() => {
//     if (angle !== null) onAzimuthRef.current?.(Math.round(wrap360(angle)));
//   }, [angle]);

//   const run = useCallback(async (label: string, fn: () => Promise<{ status: ApuStatus }>) => {
//     try {
//       const res = await fn();
//       applyStatus(res.status);
//       onCommandRef.current?.(`APU ${label}`, "OK");
//       return true;
//     } catch (err) {
//       const msg = apuErrorMessage(err);
//       onCommandRef.current?.(`APU ${label} REFUSED: ${msg}`, "ERR");
//       toast.error(msg, { id: "apu-refusal" });
//       return false;
//     }
//   }, [applyStatus]);

//   // Command handlers
//   const handleGoTo = useCallback((target: number) => {
//     if (!Number.isFinite(target)) return;
//     run(`GO TO ${fmtSigned(target)} @ ${speed.toFixed(1)}°/s`, () => apuApi.goto(target, speed));
//   }, [run, speed]);

//   const handleStep = useCallback((delta: number) => {
//     run(`STEP ${delta > 0 ? "+" : ""}${delta}°`, () => apuApi.moveBy(delta, speed));
//   }, [run, speed]);

//   const handleHome = useCallback(() => { run("HOME", () => apuApi.home()); }, [run]);

//   const handleStop = useCallback(() => {
//     joggingRef.current = false;
//     run("STOP", apuApi.stop);
//   }, [run]);

//   const startJog = useCallback((dir: "+" | "-") => {
//     joggingRef.current = true;
//     run(`JOG ${dir} @ ${speed.toFixed(1)}°/s`, () => apuApi.jog(dir, speed));
//   }, [run, speed]);

//   const endJog = useCallback(() => {
//     if (!joggingRef.current) return;
//     joggingRef.current = false;
//     run("JOG END", apuApi.stop);
//   }, [run]);

//   const handleBrakeToggle = useCallback(() => {
//     const engage = !status?.brake_engaged;
//     run(engage ? "BRAKE ENGAGE" : "BRAKE RELEASE", () => apuApi.brake(engage));
//   }, [run, status?.brake_engaged]);

//   const handleResetAlarm = useCallback(() => { run("ALARM RESET", apuApi.resetAlarm); }, [run]);

//   // Pointer on the dial picks a Go-To target (it does not move the APU by itself)
//   const updateAngleFromPointer = (e: React.PointerEvent) => {
//     if (!svgRef.current) return;
//     const rect = svgRef.current.getBoundingClientRect();
//     const dx = e.clientX - (rect.left + rect.width / 2);
//     const dy = e.clientY - (rect.top + rect.height / 2);
//     const deg = (Math.atan2(dx, -dy) * 180) / Math.PI; // clockwise from 12 o'clock
//     setInputAng((Math.round(wrap180(deg) * 10) / 10).toString());
//   };

//   const handlePointerDown = (e: React.PointerEvent) => {
//     isDraggingRef.current = true;
//     (e.target as Element).setPointerCapture?.(e.pointerId);
//     updateAngleFromPointer(e);
//   };

//   const handlePointerMove = (e: React.PointerEvent) => {
//     if (isDraggingRef.current) updateAngleFromPointer(e);
//   };

//   const handlePointerUp = (e: React.PointerEvent) => {
//     if (!isDraggingRef.current) return;
//     isDraggingRef.current = false;
//     try {
//       (e.target as Element).releasePointerCapture?.(e.pointerId);
//     } catch {
//       // ignore
//     }
//   };

//   // Derived state
//   const connected = !!status?.connected;
//   const isSim = status?.mode === "simulator" || Boolean(activeApuAsset?.ip_address);
//   const online = connected && !!status?.comm_ok;
//   const homed = !!status?.homed;
//   const busy = !!status?.busy;
//   const canMove = online && homed && !busy;
//   const limits = status?.limits ?? { min: -180, max: 180, home_angle: 180 };
//   const maxDps = status?.speed.max_dps ?? 180;
//   const rpmPerDps = status?.speed.rpm_per_dps ?? 100 / 6;
//   const velocity = status?.velocity_dps ?? 0;
//   const moving = Math.abs(velocity) > 0.05 || !!status?.moving;
//   const brakeEngaged = status?.brake_engaged ?? null;
//   const heading = status?.compass.live ? status.compass.heading ?? null : null;
//   const targetAngle = status?.target ?? null;
//   const currentAngle = angle ?? 0;
//   const hasAlarm = !!status && (status.fault || status.alarms.length > 0);
//   const stateLabel = !reachable ? "BACKEND OFFLINE"
//     : !connected ? "DISCONNECTED"
//     : !status?.comm_ok ? "NO COMM"
//     : status.state !== "IDLE" ? status.state
//     : homed ? "IDLE" : "NOT HOMED";
//   const stateColor = stateLabel === "IDLE" ? t.green
//     : stateLabel === "MOVING" || stateLabel === "JOGGING" ? t.orange
//     : stateLabel === "HOMING" ? t.accent
//     : t.red;
//   const rpmEquivalent = Math.round(speed * rpmPerDps);

//   // Neon glows only suit the dark theme; the light theme uses flat strokes and soft shadows
//   const isDark = t.mode === "dark";
//   const glow = (color: string, blur: number) => (isDark ? `drop-shadow(0 0 ${blur}px ${color}cc)` : "none");
//   const dialShadow = isDark ? "drop-shadow(0 4px 12px rgba(0,0,0,0.5))" : "drop-shadow(0 4px 12px rgba(15,35,55,0.12))";
//   const hubShadow = isDark ? "drop-shadow(0 2px 6px rgba(0,0,0,0.6))" : "drop-shadow(0 2px 6px rgba(15,35,55,0.10))";

//   const btn = (enabled: boolean): React.CSSProperties => ({
//     opacity: enabled ? 1 : 0.4,
//     cursor: enabled ? "pointer" : "not-allowed",
//   });
//   const smallBtn: React.CSSProperties = {
//     padding: compact ? "2px 6px" : "3px 8px", borderRadius: 4, fontSize: compact ? 7.5 : 8, fontWeight: 800,
//     background: `${t.accent}20`, border: `1px solid ${t.accent}60`, color: t.accent,
//     display: "flex", alignItems: "center", gap: 3,
//   };
//   const toolBtn: React.CSSProperties = {
//     padding: compact ? "3px 6px" : "4px 8px", borderRadius: 6, fontSize: compact ? 7.5 : 8, fontWeight: 700,
//     background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
//     color: t.text, fontFamily: "monospace", touchAction: "none",
//   };

//   // SVG Dial geometry constants (scaled for compact mode e.g. in map popups)
//   const dialSize = compact ? 220 : 270;
//   const cx = dialSize / 2;
//   const cy = dialSize / 2;
//   const rOuter = compact ? 96 : 118;
//   const rInner = compact ? 68 : 86;
//   const rHub = compact ? 36 : 45;

//   // Precompute degree tick marks
//   const tickMarks = useMemo(() => {
//     const ticks: Array<{
//       d: number;
//       x1: number;
//       y1: number;
//       x2: number;
//       y2: number;
//       isMajor: boolean;
//       isMedium: boolean;
//       labelX?: number;
//       labelY?: number;
//       labelText?: string;
//     }> = [];

//     const majorLen = compact ? 9 : 11;
//     const medLen = compact ? 6 : 7;
//     const minLen = compact ? 3.5 : 4;
//     const labelOffset = compact ? 16 : 20;

//     for (let d = 0; d < 360; d += 5) {
//       const rad = ((d - 90) * Math.PI) / 180;
//       const isMajor = d % 30 === 0;
//       const isMedium = d % 10 === 0;
//       const len = isMajor ? majorLen : isMedium ? medLen : minLen;
//       const r1 = rOuter;
//       const r2 = rOuter - len;

//       const x1 = cx + r1 * Math.cos(rad);
//       const y1 = cy + r1 * Math.sin(rad);
//       const x2 = cx + r2 * Math.cos(rad);
//       const y2 = cy + r2 * Math.sin(rad);

//       let labelX: number | undefined;
//       let labelY: number | undefined;
//       let labelText: string | undefined;

//       if (isMajor) {
//         const rLabel = rOuter - labelOffset;
//         labelX = cx + rLabel * Math.cos(rad);
//         labelY = cy + rLabel * Math.sin(rad);
//         labelText = `${d}°`;
//       }

//       ticks.push({ d, x1, y1, x2, y2, isMajor, isMedium, labelX, labelY, labelText });
//     }
//     return ticks;
//   }, [cx, cy, rOuter, compact]);

//   // Needle angle in radians (clockwise from 12 o'clock)
//   const needleRad = ((currentAngle - 90) * Math.PI) / 180;
//   const needleLength = rOuter - (compact ? 12 : 14);
//   const needleTipX = cx + needleLength * Math.cos(needleRad);
//   const needleTipY = cy + needleLength * Math.sin(needleRad);
//   const needleBaseX = cx + rHub * Math.cos(needleRad);
//   const needleBaseY = cy + rHub * Math.sin(needleRad);

//   // Pending Go-To target marker
//   const pendingAng = Number(inputAng);
//   const pendingRad = ((pendingAng - 90) * Math.PI) / 180;

//   return (
//     <div
//       onPointerDown={(e) => e.stopPropagation()}
//       onMouseDown={(e) => e.stopPropagation()}
//       onTouchStart={(e) => e.stopPropagation()}
//       onClick={(e) => e.stopPropagation()}
//       onDoubleClick={(e) => e.stopPropagation()}
//       style={{ display: "flex", flexDirection: "column", gap: compact ? 7 : 10 }}
//     >
//       {/* ── APU Live Status Header (hidden in compact popup mode) ── */}
//       {!compact && (
//         <div style={{
//           display: "flex", justifyContent: "space-between", alignItems: "center",
//           padding: "8px 12px", borderRadius: 8,
//           background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
//         }}>
//           <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
//             <Radio size={14} color={online ? t.accent : t.muted} />
//             <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
//               <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
//                 <span style={{ fontSize: 10, fontWeight: 800, color: t.text, letterSpacing: "0.5px" }}>
//                   {activeApuAsset?.name || (isSim ? "APU Simulator" : "APU-100KG Positioner")}
//                 </span>
//                 <span style={{
//                   fontSize: 7.5, fontWeight: 700, padding: "1px 5px", borderRadius: 10,
//                   background: `${t.accent}15`, border: `1px solid ${t.accent}40`, color: t.accent,
//                 }}>
//                   {isSim ? "Simulator" : "Physical Unit"}
//                 </span>
//               </div>
//               <div style={{ fontSize: 8, color: t.muted, fontFamily: "monospace" }}>
//                 Endpoint: <span style={{ color: t.text, fontWeight: 700 }}>
//                   {isSim
//                     ? (status?.sim_url || (activeApuAsset?.ip_address ? `${activeApuAsset.ip_address}:${activeApuAsset.port || 5004}` : "127.0.0.1:5004"))
//                     : (status?.port || (activeApuAsset as any)?.device_code || "Configured via APU Asset")}
//                 </span>
//                 {!isSim && status?.baudrate && <> · {status.baudrate} baud</>}
//                 {!isSim && status?.slave && <> · Slave: {status.slave}</>}
//                 {homed && <span style={{ color: t.green, fontWeight: 700 }}> · Homed</span>}
//                 {heading !== null && (
//                   <span style={{ color: t.orange, fontWeight: 700 }}>
//                     {" "}· Compass: {heading.toFixed(1)}° ({getCardinalDirection(heading)})
//                   </span>
//                 )}
//               </div>
//             </div>
//           </div>

//           <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
//             <span style={{
//               display: "inline-flex", alignItems: "center", gap: 3,
//               fontSize: 8, fontWeight: 800, padding: "3px 8px", borderRadius: 12,
//               background: `${online ? t.green : t.red}15`, border: `1px solid ${online ? t.green : t.red}40`,
//               color: online ? t.green : t.red,
//             }}>
//               <span style={{
//                 width: 5, height: 5, borderRadius: "50%", background: online ? t.green : t.red,
//                 boxShadow: online ? `0 0 6px ${online ? t.green : t.red}` : "none",
//               }} />
//               {online ? "Connected" : "Offline"}
//             </span>

//             <span style={{
//               display: "inline-flex", alignItems: "center", gap: 3,
//               fontSize: 8, fontWeight: 800, padding: "3px 8px", borderRadius: 12,
//               background: `${stateColor}15`, border: `1px solid ${stateColor}40`,
//               color: stateColor,
//             }}>
//               {stateLabel}
//             </span>
//           </div>
//         </div>
//       )}

//       {!activeApuAsset && !connected && !compact && (
//         <div style={{
//           padding: "5px 8px", borderRadius: 8, fontSize: 8, fontWeight: 700,
//           background: `${t.accent}12`, border: `1px solid ${t.accent}40`, color: t.accent,
//         }}>
//           No active APU asset configured. Go to Admin &gt; APU Configuration to set up your APU.
//         </div>
//       )}

//       {/* ── 3. Alarm / homing notices ── */}
//       {hasAlarm && (
//         <div style={{
//           display: "flex", alignItems: "center", gap: 6, padding: "5px 8px", borderRadius: 8,
//           background: `${t.red}15`, border: `1px solid ${t.red}50`, color: t.red, fontSize: compact ? 7.5 : 8, fontWeight: 700,
//         }}>
//           <AlertTriangle size={11} />
//           <span style={{ flex: 1 }}>{status?.alarms.join(", ") || "Drive fault"}</span>
//           <button onClick={handleResetAlarm} disabled={busy} style={{ ...smallBtn, color: t.red, borderColor: `${t.red}60`, background: "transparent", ...btn(!busy) }}>
//             Reset alarm
//           </button>
//         </div>
//       )}
//       {!reachable && statusError && (
//         <div style={{
//           display: "flex", alignItems: "center", gap: 6, padding: "5px 8px", borderRadius: 8,
//           background: `${t.red}15`, border: `1px solid ${t.red}50`, color: t.red, fontSize: compact ? 7.5 : 8, fontWeight: 700,
//         }}>
//           <AlertTriangle size={11} />
//           <span>APU service unavailable: {statusError}</span>
//         </div>
//       )}
//       {online && !homed && status?.state !== "HOMING" && (
//         <div style={{
//           padding: "5px 8px", borderRadius: 8, fontSize: compact ? 7.5 : 8, fontWeight: 700,
//           background: `${t.orange}15`, border: `1px solid ${t.orange}50`, color: t.orange,
//         }}>
//           Not homed — press Home before moving. The APU will turn + until the home sensor (X1) at {fmtSigned(limits.home_angle)}.
//         </div>
//       )}

//       {/* ── 4. Tactical Dial & Compass ── */}
//       {showDial && (
//         <div style={{ display: "flex", justifyContent: "center", position: "relative", userSelect: "none" }}>
//           <svg
//             ref={svgRef}
//             width={dialSize}
//             height={dialSize}
//             viewBox={`0 0 ${dialSize} ${dialSize}`}
//             onPointerDown={handlePointerDown}
//             onPointerMove={handlePointerMove}
//             onPointerUp={handlePointerUp}
//             style={{ cursor: "crosshair", overflow: "visible", filter: dialShadow }}
//           >
//             <defs>
//               {/* Outer bezel radial gradient */}
//               <radialGradient id="dialBgGrad" cx="50%" cy="50%" r="50%">
//                 <stop offset="0%" stopColor={t.panelElevated} />
//                 <stop offset="75%" stopColor={t.surface} />
//                 <stop offset="100%" stopColor={t.bg} />
//               </radialGradient>

//               {/* Hub beveled gradient */}
//               <radialGradient id="hubBgGrad" cx="45%" cy="40%" r="60%">
//                 <stop offset="0%" stopColor={t.surface} />
//                 <stop offset="100%" stopColor={t.panelElevated} />
//               </radialGradient>

//               {/* Needle gradient */}
//               <linearGradient id="needleGrad" x1="0%" y1="0%" x2="100%" y2="100%">
//                 <stop offset="0%" stopColor={t.accent} stopOpacity="0.75" />
//                 <stop offset="100%" stopColor={t.accent} />
//               </linearGradient>

//               {/* Heading sphere gradient */}
//               <radialGradient id="orangeSphere" cx="35%" cy="35%" r="65%">
//                 <stop offset="0%" stopColor={t.orange} stopOpacity="0.7" />
//                 <stop offset="100%" stopColor={t.orange} />
//               </radialGradient>
//             </defs>

//             {/* Base dial circle */}
//             <circle cx={cx} cy={cy} r={rOuter + 8} fill="url(#dialBgGrad)" stroke={`${t.accent}30`} strokeWidth="1.5" />
//             <circle cx={cx} cy={cy} r={rOuter + 3} fill="none" stroke={`${t.accent}15`} strokeWidth="1" />

//             {/* Inner track circles */}
//             <circle cx={cx} cy={cy} r={rOuter} fill="none" stroke={`${t.muted}25`} strokeWidth="1" />
//             <circle cx={cx} cy={cy} r={rInner} fill="none" stroke={`${t.accent}20`} strokeWidth="1" strokeDasharray="2 3" />
//             <circle cx={cx} cy={cy} r={rHub + 8} fill="none" stroke={`${t.muted}15`} strokeWidth="1" />

//             {/* Ticks and degree labels */}
//             {tickMarks.map(({ d, x1, y1, x2, y2, isMajor, isMedium, labelX, labelY, labelText }) => (
//               <React.Fragment key={`tick-${d}`}>
//                 <line
//                   x1={x1} y1={y1} x2={x2} y2={y2}
//                   stroke={isMajor ? t.accent : isMedium ? `${t.muted}80` : `${t.muted}40`}
//                   strokeWidth={isMajor ? 1.5 : isMedium ? 1.0 : 0.7}
//                 />
//                 {labelText && labelX !== undefined && labelY !== undefined && (
//                   <text
//                     x={labelX}
//                     y={labelY}
//                     textAnchor="middle"
//                     dominantBaseline="central"
//                     fontSize={compact ? "6.5" : "7.5"}
//                     fontFamily="monospace"
//                     fontWeight="600"
//                     fill={`${t.muted}`}
//                     transform={`rotate(${d}, ${labelX}, ${labelY})`}
//                     style={{ pointerEvents: "none" }}
//                   >
//                     {labelText}
//                   </text>
//                 )}
//               </React.Fragment>
//             ))}

//             {/* Cardinal Markers (N, E, S, W) */}
//             <text x={cx} y={cy - rOuter + (compact ? 14 : 16)} textAnchor="middle" dominantBaseline="central" fontSize={compact ? "10" : "12"}
//               fontFamily="monospace" fontWeight="900" fill={t.red}
//               style={{ filter: glow(t.red, 3) }}>
//               N
//             </text>
//             <text x={cx + rOuter - (compact ? 12 : 14)} y={cy} textAnchor="middle" dominantBaseline="central" fontSize={compact ? "9.5" : "11"}
//               fontFamily="monospace" fontWeight="900" fill={t.orange}>
//               E
//             </text>
//             <text x={cx} y={cy + rOuter - (compact ? 12 : 14)} textAnchor="middle" dominantBaseline="central" fontSize={compact ? "9.5" : "11"}
//               fontFamily="monospace" fontWeight="900" fill={t.accent}>
//               S
//             </text>
//             <text x={cx - rOuter + (compact ? 12 : 14)} y={cy} textAnchor="middle" dominantBaseline="central" fontSize={compact ? "9.5" : "11"}
//               fontFamily="monospace" fontWeight="900" fill={t.accent}>
//               W
//             </text>

//             {/* Compass heading marker (orange bead), only while the compass answers */}
//             {heading !== null && (
//               <g transform={`rotate(${heading}, ${cx}, ${cy})`}>
//                 <circle
//                   cx={cx}
//                   cy={cy - rInner}
//                   r={compact ? "5.5" : "6.5"}
//                   fill="url(#orangeSphere)"
//                   stroke={t.orange}
//                   strokeWidth="1"
//                   style={{ filter: glow(t.orange, 4) }}
//                 />
//                 <polygon
//                   points={`${cx - 2},${cy - rInner + 6} ${cx + 2},${cy - rInner + 6} ${cx},${cy - rInner + (compact ? 9 : 11)}`}
//                   fill={t.orange}
//                 />
//               </g>
//             )}

//             {/* Pending Go-To target (picked on the dial or typed) */}
//             {Number.isFinite(pendingAng) && (
//               <line
//                 x1={cx + (rHub + 8) * Math.cos(pendingRad)} y1={cy + (rHub + 8) * Math.sin(pendingRad)}
//                 x2={cx + (rInner - 4) * Math.cos(pendingRad)} y2={cy + (rInner - 4) * Math.sin(pendingRad)}
//                 stroke={t.accent} strokeWidth="1.5" strokeDasharray="3 3" style={{ pointerEvents: "none" }}
//               />
//             )}

//             {/* Antenna Direction Arrow Needle (live encoder angle) */}
//             <g opacity={angle === null ? 0.25 : 1}>
//               <line
//                 x1={needleBaseX}
//                 y1={needleBaseY}
//                 x2={needleTipX}
//                 y2={needleTipY}
//                 stroke="url(#needleGrad)"
//                 strokeWidth="3.2"
//                 strokeLinecap="round"
//                 style={{ filter: glow(t.accent, 5) }}
//               />
//               <g transform={`rotate(${currentAngle}, ${needleTipX}, ${needleTipY})`}>
//                 <polygon
//                   points={`${needleTipX},${needleTipY - (compact ? 7 : 8)} ${needleTipX - (compact ? 3.5 : 4.5)},${needleTipY + (compact ? 3 : 4)} ${needleTipX + (compact ? 3.5 : 4.5)},${needleTipY + (compact ? 3 : 4)}`}
//                   fill={t.accent}
//                   style={{ filter: glow(t.accent, 4) }}
//                 />
//               </g>
//             </g>

//             {/* Center Hub Bezel */}
//             <circle
//               cx={cx}
//               cy={cy}
//               r={rHub}
//               fill="url(#hubBgGrad)"
//               stroke={`${t.accent}40`}
//               strokeWidth="1.5"
//               style={{ filter: hubShadow }}
//             />
//             <circle cx={cx} cy={cy} r={rHub - (compact ? 2 : 3)} fill="none" stroke={`${t.accent}20`} strokeWidth="1" />

//             {/* Center Hub Digital Readouts */}
//             <text x={cx} y={cy - (compact ? 3 : 4)} textAnchor="middle" dominantBaseline="central" fontSize={compact ? "13" : "16"}
//               fontFamily="monospace" fontWeight="900" fill={t.text} style={{ letterSpacing: "-0.5px" }}>
//               {angle !== null ? fmtSigned(angle) : "--.-°"}
//             </text>
//             <text x={cx} y={cy + (compact ? 10 : 13)} textAnchor="middle" dominantBaseline="central" fontSize={compact ? "6.5" : "7.5"}
//               fontFamily="monospace" fontWeight="800" fill={stateColor}>
//               {stateLabel}
//             </text>
//           </svg>
//         </div>
//       )}

//       {/* ── 5. Five Telemetry Info Cards ── */}
//       <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: compact ? 3 : 5 }}>
//         {/* Angle */}
//         <div style={{
//           background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
//           borderRadius: 6, padding: compact ? "4px 2px" : "5px 4px", textAlign: "center",
//         }}>
//           <div style={{ fontSize: compact ? 6.5 : 7.5, color: t.muted, fontWeight: 700, letterSpacing: "0.5px" }}>ANGLE</div>
//           <div style={{ fontSize: compact ? 8.5 : 10, color: t.text, fontWeight: 800, fontFamily: "monospace", marginTop: 2 }}>
//             {angle !== null ? fmtSigned(angle, 2) : "--"}
//           </div>
//         </div>

//         {/* Target */}
//         <div style={{
//           background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
//           borderRadius: 6, padding: compact ? "4px 2px" : "5px 4px", textAlign: "center",
//         }}>
//           <div style={{ fontSize: compact ? 6.5 : 7.5, color: t.muted, fontWeight: 700, letterSpacing: "0.5px" }}>TARGET</div>
//           <div style={{ fontSize: compact ? 8.5 : 10, color: targetAngle !== null ? t.accent : t.muted, fontWeight: 800, fontFamily: "monospace", marginTop: 2 }}>
//             {targetAngle !== null ? fmtSigned(targetAngle) : "--"}
//           </div>
//         </div>

//         {/* Heading (compass) */}
//         <div style={{
//           background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
//           borderRadius: 6, padding: compact ? "4px 2px" : "5px 4px", textAlign: "center",
//         }}>
//           <div style={{ fontSize: compact ? 6.5 : 7.5, color: t.muted, fontWeight: 700, letterSpacing: "0.5px" }}>HEADING</div>
//           <div style={{ fontSize: compact ? 8.5 : 10, color: heading !== null ? t.green : t.muted, fontWeight: 800, fontFamily: "monospace", marginTop: 2 }}>
//             {heading !== null ? `${heading.toFixed(1)}°` : "--"}
//           </div>
//           {heading !== null && <div style={{ fontSize: compact ? 6 : 6.5, color: t.muted }}>{getCardinalDirection(heading)}</div>}
//         </div>

//         {/* Velocity */}
//         <div style={{
//           background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
//           borderRadius: 6, padding: compact ? "4px 2px" : "5px 4px", textAlign: "center",
//         }}>
//           <div style={{ fontSize: compact ? 6.5 : 7.5, color: t.muted, fontWeight: 700, letterSpacing: "0.5px" }}>VELOCITY</div>
//           <div style={{ fontSize: compact ? 8 : 9, color: moving ? t.orange : t.text, fontWeight: 800, fontFamily: "monospace", marginTop: 2, whiteSpace: "nowrap" }}>
//             {`${velocity.toFixed(1)}°/s`}
//           </div>
//           <div style={{ fontSize: compact ? 5.5 : 6.5, color: t.muted }}>
//             {moving ? "(Turning)" : "(Stopped)"}
//           </div>
//         </div>

//         {/* Brake (click to engage / release while idle) */}
//         <button
//           onClick={handleBrakeToggle}
//           disabled={!online || busy}
//           title="Engage / release the brake (only while idle)"
//           style={{
//             background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
//             borderRadius: 6, padding: compact ? "4px 2px" : "5px 4px", textAlign: "center", ...btn(online && !busy),
//           }}
//         >
//           <div style={{ fontSize: compact ? 6.5 : 7.5, color: t.muted, fontWeight: 700, letterSpacing: "0.5px" }}>BRAKE</div>
//           <div style={{
//             fontSize: compact ? 8 : 9.5, fontWeight: 800, fontFamily: "monospace", marginTop: 2,
//             color: brakeEngaged === null ? t.muted : brakeEngaged ? t.green : t.orange,
//           }}>
//             {brakeEngaged === null ? "--" : brakeEngaged ? "Engaged" : "Released"}
//           </div>
//         </button>
//       </div>

//       {/* ── 6. Speed Control Slider ── */}
//       <div style={{
//         background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
//         borderRadius: 8, padding: compact ? "4px 8px" : "6px 10px", display: "flex", flexDirection: "column", gap: 3,
//       }}>
//         <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
//           <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
//             <Gauge size={compact ? 11 : 12} color={t.accent} />
//             <span style={{ fontSize: compact ? 7.5 : 8, fontWeight: 800, color: t.muted, letterSpacing: "1px" }}>SPEED CONTROL</span>
//           </div>
//           <span style={{ fontSize: compact ? 8.5 : 9, fontWeight: 800, color: t.accent, fontFamily: "monospace" }}>
//             {speed.toFixed(1)} °/s <span style={{ color: t.muted, fontWeight: 400 }}>({rpmEquivalent} rpm)</span>
//           </span>
//         </div>

//         <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
//           <span style={{ fontSize: compact ? 6.5 : 7, color: t.muted, fontFamily: "monospace" }}>1°/s</span>
//           <input
//             type="range"
//             min={1.0}
//             max={maxDps}
//             step={0.5}
//             value={speed}
//             onChange={e => setSpeed(Number(e.target.value))}
//             style={{ flex: 1, accentColor: t.accent, cursor: "pointer", height: 4 }}
//           />
//           <span style={{ fontSize: compact ? 6.5 : 7, color: t.muted, fontFamily: "monospace" }}>{maxDps.toFixed(0)}°/s</span>
//         </div>
//       </div>

//       {/* ── 7. Action Control Toolbar ── */}
//       <div style={{ display: "flex", gap: compact ? 4 : 5, alignItems: "center", flexWrap: "wrap" }}>
//         {/* ANG Input + Go To */}
//         <div style={{
//           display: "flex", alignItems: "center", gap: 2,
//           background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
//           borderRadius: 6, padding: "2px 4px",
//         }}>
//           <span style={{ fontSize: compact ? 7.5 : 8, color: t.muted, fontWeight: 800 }}>ANG</span>
//           <input
//             type="number"
//             min={limits.min}
//             max={limits.max}
//             step={0.1}
//             value={inputAng}
//             onChange={e => setInputAng(e.target.value)}
//             onKeyDown={e => {
//               if (e.key === "Enter" && canMove) handleGoTo(Number(inputAng));
//             }}
//             style={{
//               width: compact ? 38 : 44, background: "transparent", border: "none", outline: "none",
//               color: t.text, fontSize: compact ? 8.5 : 9, fontWeight: 800, fontFamily: "monospace", textAlign: "right",
//             }}
//           />
//           <span style={{ fontSize: compact ? 7.5 : 8, color: t.muted }}>°</span>
//           <button
//             onClick={() => handleGoTo(Number(inputAng))}
//             disabled={!canMove}
//             style={{
//               padding: compact ? "3px 6px" : "4px 8px", borderRadius: 4, fontSize: compact ? 7.5 : 8, fontWeight: 800,
//               background: t.accent, color: "#000", border: "none", ...btn(canMove),
//             }}
//           >
//             Go To
//           </button>
//         </div>

//         {/* -10° and +10° steps */}
//         <button onClick={() => handleStep(-10)} disabled={!canMove} style={{ ...toolBtn, ...btn(canMove) }}>-10°</button>
//         <button onClick={() => handleStep(10)} disabled={!canMove} style={{ ...toolBtn, ...btn(canMove) }}>+10°</button>

//         {/* Hold-to-jog */}
//         <button
//           onPointerDown={() => canMove && startJog("-")}
//           onPointerUp={endJog}
//           onPointerLeave={endJog}
//           disabled={!canMove && status?.state !== "JOGGING"}
//           title="Hold to jog counter-clockwise"
//           style={{ ...toolBtn, ...btn(canMove || status?.state === "JOGGING") }}
//         >
//           ◀ Jog
//         </button>
//         <button
//           onPointerDown={() => canMove && startJog("+")}
//           onPointerUp={endJog}
//           onPointerLeave={endJog}
//           disabled={!canMove && status?.state !== "JOGGING"}
//           title="Hold to jog clockwise"
//           style={{ ...toolBtn, ...btn(canMove || status?.state === "JOGGING") }}
//         >
//           Jog ▶
//         </button>

//         <div style={{ flex: 1 }} />

//         {/* Home Button */}
//         <button
//           onClick={handleHome}
//           disabled={!online || busy}
//           style={{
//             padding: compact ? "3px 7px" : "4px 9px", borderRadius: 6, fontSize: compact ? 7.5 : 8, fontWeight: 800,
//             background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
//             color: t.text, display: "flex", alignItems: "center", gap: 3, ...btn(online && !busy),
//           }}
//         >
//           <RotateCcw size={compact ? 9 : 10} color={t.muted} />
//           Home
//         </button>

//         {/* Stop Button (always available while connected) */}
//         <button
//           onClick={handleStop}
//           disabled={!connected}
//           style={{
//             padding: compact ? "3px 8px" : "4px 11px", borderRadius: 6, fontSize: compact ? 8 : 9, fontWeight: 900,
//             background: t.red, border: `1px solid ${t.red}`,
//             color: "#fff", boxShadow: isDark ? `0 0 10px ${t.red}80` : "none",
//             display: "flex", alignItems: "center", gap: 3, ...btn(connected),
//           }}
//         >
//           <Octagon size={compact ? 9 : 10} />
//           Stop
//         </button>
//       </div>

//       {/* ── 8. Azimuth, Elevation & Polarization ── */}
//       <div style={{
//         background: `${t.panelSecondary}`, border: `1px solid ${t.darkBorder}`,
//         borderRadius: 8, padding: compact ? "6px 8px" : "8px 10px", display: "flex", flexDirection: "column", gap: 5,
//       }}>
//         {/* Azimuth: drag, then release to send a Go To */}
//         <div>
//           <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 2 }}>
//             <span style={{ fontSize: compact ? 7.5 : 8, color: t.muted, fontWeight: 700 }}>AZIMUTH (APU)</span>
//             <span style={{ fontSize: compact ? 8.5 : 9, color: t.accent, fontFamily: "monospace", fontWeight: 800 }}>
//               {azDrag !== null ? `→ ${fmtSigned(azDrag, 0)}` : angle !== null ? fmtSigned(angle, 0) : "--"}
//             </span>
//           </div>
//           <input
//             type="range"
//             min={limits.min}
//             max={limits.max}
//             step={1}
//             disabled={!canMove}
//             value={azDrag ?? Math.round(angle ?? 0)}
//             onChange={e => {
//               const val = Number(e.target.value);
//               setAzDrag(val);
//               onAzimuthRef.current?.(Math.round(wrap360(val)));
//             }}
//             onPointerUp={() => {
//               if (azDrag !== null) handleGoTo(azDrag);
//               setAzDrag(null);
//             }}
//             onKeyUp={() => {
//               if (azDrag !== null) handleGoTo(azDrag);
//               setAzDrag(null);
//             }}
//             style={{ width: "100%", accentColor: t.accent, height: 4, ...btn(canMove) }}
//           />
//         </div>

//         {/* Elevation manual slider */}
//         <div>
//           <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 2 }}>
//             <span style={{ fontSize: compact ? 7.5 : 8, color: t.muted, fontWeight: 700 }}>ELEVATION</span>
//             <span style={{ fontSize: compact ? 8.5 : 9, color: t.accent, fontFamily: "monospace", fontWeight: 800 }}>
//               {elevation}°
//             </span>
//           </div>
//           <input
//             type="range"
//             min={-90}
//             max={90}
//             value={elevation}
//             onChange={e => {
//               const val = Number(e.target.value);
//               onElevationChange?.(val);
//               setInternalElevation(val);
//               onCommandRef.current?.(`ANT EL ${val}°`, "OK");
//             }}
//             style={{ width: "100%", accentColor: t.accent, cursor: "pointer", height: 4 }}
//           />
//         </div>

//         {/* Polarization Buttons */}
//         <div>
//           <div style={{ fontSize: compact ? 7.5 : 8, color: t.muted, fontWeight: 700, marginBottom: 3 }}>POLARIZATION</div>
//           <div style={{ display: "flex", gap: 4 }}>
//             {(["LINEAR", "CIRCULAR", "ELLIPTICAL"] as const).map(p => {
//               const active = polarization === p;
//               const shortLabel = p === "LINEAR" ? "LINE" : p === "CIRCULAR" ? "CIRC" : "ELLI";
//               return (
//                 <button
//                   key={p}
//                   onClick={() => {
//                     onPolarizationChange?.(p);
//                     setInternalPolarization(p);
//                     onCommandRef.current?.(`POLAR ${p}`, "OK");
//                   }}
//                   style={{
//                     flex: 1, padding: compact ? "4px 0" : "5px 0", borderRadius: 4, fontSize: compact ? 7.5 : 8, fontWeight: 800,
//                     border: `1px solid ${active ? t.accent : t.darkBorder}`,
//                     background: active ? `${t.accent}25` : "transparent",
//                     color: active ? t.accent : t.muted,
//                     boxShadow: active ? `0 0 8px ${t.accent}40` : "none",
//                     cursor: "pointer", transition: "all 0.2s",
//                   }}
//                 >
//                   {shortLabel}
//                 </button>
//               );
//             })}
//           </div>
//         </div>
//       </div>
//     </div>
//   );
// }




/**
 * AntennaPositionerControl.tsx
 *
 * Premium Tactical HUD redesign.
 * - Glossy dark tactical styling
 * - Responsive layout for map popups
 * - Existing APU API calls and controller functionality preserved
 * - Interactive dial, telemetry, speed, Go-To, jog, Home, Stop and brake
 * - Azimuth, elevation, polarization and alarm reset
 */

import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from "react";
import toast from "react-hot-toast";
import { APU_HUD_CSS, buildApuHudVars } from "./apuHudStyles";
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

const POLL_MS = 250;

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

  const [reachable, setReachable] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [speed, setSpeed] = useState(18.0);
  const [inputAng, setInputAng] = useState<string>("0");
  const [azDrag, setAzDrag] = useState<number | null>(null);

  const svgRef = useRef<SVGSVGElement>(null);
  const isDraggingRef = useRef(false);
  const joggingRef = useRef(false);
  const lastSeqRef = useRef<number | null>(null);

  const onCommandRef = useRef(onCommand);
  const onAzimuthRef = useRef(onAzimuthChange);

  onCommandRef.current = onCommand;
  onAzimuthRef.current = onAzimuthChange;

  // ------------------------------------------------------------
  // STATUS AND BACKEND MESSAGES
  // ------------------------------------------------------------

  const applyStatus = useCallback((s: ApuStatus) => {
    setStatus(s);
    setReachable(true);
    setStatusError(null);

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

  // Preserve the existing 250 ms status polling.
  useEffect(() => {
    let alive = true;
    let timer: number | undefined;

    const tick = async () => {
      try {
        const s = await apuApi.status();

        if (alive) {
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
  }, [applyStatus]);

  // Preserve asset synchronization and automatic connection behavior.
  useEffect(() => {
    let alive = true;

    const syncApuAsset = async () => {
      if (asset) {
        setActiveApuAsset(asset);

        // Dual-axis units are driven by the dual-axis controller; never open their ports here.
        if (!status?.connected && asset.apu_connection_type !== "DUAL") {
          try {
            if (asset.ip_address) {
              const port = asset.port || 5004;

              await apuApi.connectSimulator(
                `${asset.ip_address}:${port}`
              );
            } else if (asset.device_code) {
              const baud = asset.signal_source
                ? Number(asset.signal_source)
                : 9600;

              const slave = asset.operator_id
                ? Number(asset.operator_id)
                : 32;

              await apuApi.connect(
                asset.device_code,
                baud,
                slave
              );
            }
          } catch {
            // Preserve background connection behavior.
          }
        }

        return;
      }

      try {
        const res = await getAssets();

        if (!alive) return;

        const apu = res.data.find(
          (a) =>
            (a.type || "").toUpperCase() === "APU" &&
            a.apu_connection_type !== "DUAL" &&
            (a.status === "ACTIVE" || !a.status)
        );

        if (apu) {
          setActiveApuAsset(apu);

          if (!status?.connected) {
            if (apu.ip_address) {
              const port = apu.port || 5004;

              await apuApi.connectSimulator(
                `${apu.ip_address}:${port}`
              );
            } else if (apu.device_code) {
              const baud = apu.signal_source
                ? Number(apu.signal_source)
                : 9600;

              const slave = apu.operator_id
                ? Number(apu.operator_id)
                : 32;

              await apuApi.connect(
                apu.device_code,
                baud,
                slave
              );
            }
          }
        }
      } catch {
        // Preserve background asset-query behavior.
      }
    };

    void syncApuAsset();

    return () => {
      alive = false;
    };
  }, [asset, status?.connected]);

  const [connecting, setConnecting] = useState(false);

  const handleManualConnect = async () => {
    setConnecting(true);
    try {
      const res = await getAssets();
      const apu = res.data.find(
        (a) =>
          (a.type || "").toUpperCase() === "APU" &&
            a.apu_connection_type !== "DUAL" &&
          (a.status === "ACTIVE" || !a.status)
      );
      const targetAsset = apu || activeApuAsset;
      if (!targetAsset) {
        toast.error("No active APU asset found in configuration.");
        return;
      }
      setActiveApuAsset(targetAsset);

      if (targetAsset.ip_address) {
        const port = targetAsset.port || 5004;
        await apuApi.connectSimulator(`${targetAsset.ip_address}:${port}`);
        toast.success(`Connected to APU Simulator (${targetAsset.ip_address}:${port})`);
      } else if (targetAsset.device_code) {
        const baud = targetAsset.signal_source ? Number(targetAsset.signal_source) : 9600;
        const slave = targetAsset.operator_id ? Number(targetAsset.operator_id) : 32;
        await apuApi.connect(targetAsset.device_code, baud, slave);
        toast.success(`Connected to APU (${targetAsset.device_code} @ ${baud} baud, slave ${slave})`);
      } else {
        toast.error("APU has no COM Port or IP Address configured.");
        return;
      }
      const newStatus = await apuApi.status();
      applyStatus(newStatus);
    } catch (err: any) {
      const msg = err?.response?.data?.detail?.message || err?.response?.data?.detail || err?.message || "Failed to connect to APU";
      toast.error(`APU Connection Error: ${msg}`);
    } finally {
      setConnecting(false);
    }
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
        () => apuApi.goto(target, speed)
      );
    },
    [run, speed]
  );

  const handleStep = useCallback(
    (delta: number) => {
      void run(
        `STEP ${delta > 0 ? "+" : ""}${delta}°`,
        () => apuApi.moveBy(delta, speed)
      );
    },
    [run, speed]
  );

  const handleHome = useCallback(() => {
    void run("HOME", () => apuApi.home());
  }, [run]);

  const handleStop = useCallback(() => {
    joggingRef.current = false;
    void run("STOP", apuApi.stop);
  }, [run]);

  const startJog = useCallback(
    (dir: "+" | "-") => {
      joggingRef.current = true;

      void run(
        `JOG ${dir} @ ${speed.toFixed(1)}°/s`,
        () => apuApi.jog(dir, speed)
      );
    },
    [run, speed]
  );

  const endJog = useCallback(() => {
    if (!joggingRef.current) return;

    joggingRef.current = false;

    void run("JOG END", apuApi.stop);
  }, [run]);

  const handleBrakeToggle = useCallback(() => {
    const engage = !status?.brake_engaged;

    void run(
      engage ? "BRAKE ENGAGE" : "BRAKE RELEASE",
      () => apuApi.brake(engage)
    );
  }, [run, status?.brake_engaged]);

  const handleResetAlarm = useCallback(() => {
    void run("ALARM RESET", apuApi.resetAlarm);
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
  const isSim =
    status?.mode === "simulator" ||
    Boolean(activeApuAsset?.ip_address);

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

  const stateLabel = !reachable
    ? "BACKEND OFFLINE"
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
      : stateLabel === "MOVING" ||
          stateLabel === "JOGGING"
        ? t.orange
        : stateLabel === "HOMING"
          ? t.accent
          : t.red;

  const rpmEquivalent =
    Math.round(speed * rpmPerDps);

  const hudVars = buildApuHudVars(t, isDark);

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
      <style>{APU_HUD_CSS}</style>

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

              <div className="apu-endpoint">
                Endpoint:{" "}
                <strong>
                  {isSim
                    ? status?.sim_url ||
                      (activeApuAsset?.ip_address
                        ? `${activeApuAsset.ip_address}:${activeApuAsset.port || 5004}`
                        : "127.0.0.1:5004")
                    : status?.port ||
                      (activeApuAsset as any)?.device_code ||
                      "Configured via APU Asset"}
                </strong>

                {!isSim && status?.baudrate && (
                  <> · {status.baudrate} baud</>
                )}

                {!isSim && status?.slave && (
                  <> · Slave: {status.slave}</>
                )}

                {homed && (
                  <span
                    style={{
                      color: t.green,
                      fontWeight: 800,
                    }}
                  >
                    {" "}· HOMED
                  </span>
                )}

                {heading !== null && (
                  <span
                    style={{
                      color: t.orange,
                      fontWeight: 800,
                    }}
                  >
                    {" "}· {getCardinalDirection(heading)}{" "}
                    {heading.toFixed(1)}°
                  </span>
                )}
              </div>
            </div>

            <div
              className="apu-badges"
              style={{ alignSelf: "flex-start" }}
            >
              <span
                className="apu-badge"
                style={{
                  color: isSim ? t.accent : t.muted,
                  borderColor: `${t.accent}55`,
                  background: `${t.accent}12`,
                }}
              >
                {isSim ? "SIMULATOR" : "PHYSICAL UNIT"}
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

              {!online && (
                <button
                  type="button"
                  onClick={handleManualConnect}
                  disabled={connecting}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: "0.04em",
                    padding: "3px 10px",
                    borderRadius: 999,
                    background: "rgba(0, 229, 255, 0.15)",
                    color: t.accent,
                    border: `1px solid ${t.accent}66`,
                    cursor: connecting ? "not-allowed" : "pointer",
                    transition: "all 0.15s ease",
                  }}
                  title="Attempt to connect to the APU unit"
                >
                  <RefreshCw size={11} style={{ animation: connecting ? "spin 1s linear infinite" : "none" }} />
                  {connecting ? "CONNECTING..." : "CONNECT"}
                </button>
              )}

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
            </div>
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

    {/* RIGHT: LIVE METRICS */}
    <div className="apu-dial-side">
      <div className="apu-section-title">
        <Compass size={13} />
        LIVE ORIENTATION
      </div>

      <div className="apu-metric">
        <div className="apu-metric-label">Current Angle</div>
        <div
          className="apu-metric-value"
          style={{ color: t.accent }}
        >
          {angle !== null ? fmtSigned(angle, 2) : "--"}
        </div>
      </div>

      <div className="apu-metric">
        <div className="apu-metric-label">Selected Target</div>
        <div className="apu-metric-value">
          {fmtSigned(pendingAng)}
        </div>
      </div>

      <div className="apu-metric">
        <div className="apu-metric-label">Compass Heading</div>
        <div className="apu-metric-value">
          {heading !== null ? `${heading.toFixed(1)}°` : "--"}
        </div>

        {heading !== null && (
          <div className="apu-metric-hint">
            {getCardinalDirection(heading)}
          </div>
        )}
      </div>

      <div className="apu-endpoint">
        Drag the dial to select a target. Press Go To
        to send the movement command.
      </div>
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
