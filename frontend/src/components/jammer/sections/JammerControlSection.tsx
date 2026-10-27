/**
 * JammerControlSection.tsx
 * Military-grade EW Jammer Control — full operator interface.
 * All 7 jamming modes, frequency band sliders, antenna/polarization,
 * presets, RF injection, and live command queue.
 */
import React, { useState, useCallback, useRef, useEffect } from "react";
import { useJammerTheme } from "../../../context/JammerThemeContext";
import type { JammerTelemetry } from "../../../hooks/jammer/useJammerWebSocket";
import AntennaPositionerControl from "../AntennaPositionerControl";
import DualAxisPositionerControl from "../DualAxisPositionerControl";
import { getAssets } from "../../../api/assets";

// ── Types ─────────────────────────────────────────────────────────────────────
interface JamMode {
  id: string;
  label: string;
  desc: string;
  power: number;
  active: boolean;
  color: string;
}

type ApuAxisType = "SINGLE" | "DUAL";

const APU_TYPE_KEY = "jammer.apuAxisType";

interface CmdEntry {
  id: number;
  time: string;
  cmd: string;
  status: "OK" | "PENDING" | "ERR";
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function now() {
  return new Date().toLocaleTimeString("en-GB", { hour12: false });
}

let _cmdId = 1;
function mkCmd(cmd: string, status: CmdEntry["status"] = "OK"): CmdEntry {
  return { id: _cmdId++, time: now(), cmd, status };
}

// ── Sub-components ────────────────────────────────────────────────────────────
function Panel({ children, title, accent, area, style, actions }: {
  children: React.ReactNode; title: string; accent?: string; area?: string; style?: React.CSSProperties; actions?: React.ReactNode;
}) {
  const { t } = useJammerTheme();
  const a = accent ?? t.accent;
  return (
    <div style={{
      background: t.panel, border: `1px solid ${t.border}`,
      borderRadius: 10, padding: "10px 12px",
      display: "flex", flexDirection: "column", gap: 8,
      boxShadow: t.cardShadow, minWidth: 0, minHeight: 0, gridArea: area, ...style,
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <div style={{ fontSize: 9, color: a, letterSpacing: "2px", textTransform: "uppercase", fontWeight: 800 }}>
          {title}
        </div>
        {actions}
      </div>
      <div style={{ height: 1, background: `linear-gradient(90deg,transparent,${a}40,transparent)` }} />
      {children}
    </div>
  );
}

function TacBtn({ label, color, onClick, active, small }: {
  label: string; color: string; onClick: () => void; active?: boolean; small?: boolean;
}) {
  const [hov, setHov] = useState(false);
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        padding: small ? "5px 10px" : "8px 14px",
        borderRadius: 6, border: `1px solid ${color}${active ? "90" : "50"}`,
        background: active || hov ? `${color}20` : "transparent",
        color, fontSize: small ? 9 : 10, fontWeight: 700,
        cursor: "pointer", letterSpacing: "0.5px",
        transition: "all 0.2s",
        boxShadow: active ? `0 0 10px ${color}40` : "none",
      }}
    >{label}</button>
  );
}

function PowerSlider({ label, value, color, onChange }: {
  label: string; value: number; color: string; onChange: (v: number) => void;
}) {
  const { t } = useJammerTheme();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <span style={{ fontSize: 9, color: t.muted, letterSpacing: "1px" }}>{label}</span>
        <span style={{ fontSize: 10, color, fontWeight: 700, fontFamily: "monospace" }}>{value}%</span>
      </div>
      <input type="range" min={0} max={100} value={value}
        onChange={e => onChange(Number(e.target.value))}
        style={{ width: "100%", accentColor: color, cursor: "pointer", height: 4 }}
      />
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function JammerControlSection({ telemetry }: { telemetry: JammerTelemetry | null }) {
  const { t } = useJammerTheme();

  const [modes, setModes] = useState<JamMode[]>([
    { id: "wideband",  label: "Wide Band",      desc: "Broadband noise across full spectrum",       power: 75, active: true,  color: t.accent  },
    { id: "smartjam",  label: "Smart Jam",       desc: "Adaptive targeting of threat frequencies",   power: 65, active: true,  color: t.green   },
    { id: "drfm",      label: "DRFM",            desc: "Digital RF Memory — coherent repeater",      power: 80, active: false, color: "#a78bfa" },
    { id: "pulse",     label: "Pulse Jam",       desc: "High-power pulsed sync to threat PRF",       power: 0,  active: false, color: t.orange  },
    { id: "barrage",   label: "Barrage Jam",     desc: "Continuous high-power noise injection",      power: 0,  active: false, color: t.red     },
    { id: "spot",      label: "Spot Jam",        desc: "Narrow-band precision frequency targeting",  power: 0,  active: false, color: "#f59e0b" },
    { id: "sweep",     label: "Sweep Jam",       desc: "Frequency sweep across defined band",        power: 0,  active: false, color: "#10b981" },
    { id: "hopping",   label: "Freq Hopping",    desc: "Rapid frequency hopping anti-intercept",     power: 0,  active: false, color: "#06b6d4" },
  ]);

  const [rfPower,    setRfPower]    = useState(68);
  const [antAz,      setAntAz]      = useState(180);
  const [antEl,      setAntEl]      = useState(45);
  const [polar,      setPolar]      = useState<"LINEAR"|"CIRCULAR"|"ELLIPTICAL">("LINEAR");
  const [apuType,    setApuType]    = useState<ApuAxisType>(() => {
    try { return localStorage.getItem(APU_TYPE_KEY) === "DUAL" ? "DUAL" : "SINGLE"; } catch { return "SINGLE"; }
  });

  // No saved choice yet: open the Dual Axis view when a dual-axis APU asset is configured.
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(APU_TYPE_KEY); } catch { /* storage unavailable */ }
    if (saved) return;
    let alive = true;
    getAssets()
      .then(res => {
        const hasDual = res.data.some(a => (a.type || "").toUpperCase() === "APU" && a.apu_connection_type === "DUAL");
        if (alive && hasDual) setApuType("DUAL");
      })
      .catch(() => { /* keep the single-axis default */ });
    return () => { alive = false; };
  }, []);
  const [hopRate,    setHopRate]    = useState(100);
  const [dwellTime,  setDwellTime]  = useState(10);
  const [autoResp,   setAutoResp]   = useState(true);
  const [adaptMode,  setAdaptMode]  = useState(false);
  const [tacMode,    setTacMode]    = useState(false);
  const [cmdLog,     setCmdLog]     = useState<CmdEntry[]>([
    mkCmd("SYSTEM INIT — EW JAMMER ONLINE", "OK"),
    mkCmd("WIDE BAND JAM ACTIVE — 75%", "OK"),
    mkCmd("SMART JAM ACTIVE — 65%", "OK"),
  ]);

  const logRef = useRef<HTMLDivElement>(null);

  const addCmd = useCallback((cmd: string, status: CmdEntry["status"] = "OK") => {
    setCmdLog(prev => [mkCmd(cmd, status), ...prev].slice(0, 50));
  }, []);

  const toggleMode = useCallback((id: string) => {
    setModes(prev => prev.map(m => {
      if (m.id !== id) return m;
      const next = !m.active;
      addCmd(`${next ? "ACTIVATE" : "DEACTIVATE"} ${m.label.toUpperCase()}`, "OK");
      return { ...m, active: next, power: next ? (m.power || 60) : 0 };
    }));
  }, [addCmd]);

  const setModePower = useCallback((id: string, v: number) => {
    setModes(prev => prev.map(m => m.id === id ? { ...m, power: v } : m));
  }, []);

  const handleAction = useCallback((action: string) => {
    switch (action) {
      case "fullpower":
        setRfPower(100);
        setModes(prev => prev.map(m => ({ ...m, active: true, power: 100 })));
        addCmd("FULL POWER — ALL BANDS 100%", "OK");
        break;
      case "silent":
        setRfPower(0);
        setModes(prev => prev.map(m => ({ ...m, active: false, power: 0 })));
        addCmd("SILENT MODE — ALL EMISSIONS SUPPRESSED", "OK");
        break;
      case "emergency":
        setRfPower(0);
        setModes(prev => prev.map(m => ({ ...m, active: false, power: 0 })));
        addCmd("⚠ EMERGENCY STOP — SYSTEM HALTED", "ERR");
        break;
      case "adaptive":
        setAdaptMode(v => !v);
        addCmd(`ADAPTIVE MODE ${!adaptMode ? "ON" : "OFF"}`, "OK");
        break;
      case "tactical":
        setTacMode(v => !v);
        addCmd(`TACTICAL MODE ${!tacMode ? "ON" : "OFF"}`, "OK");
        break;
    }
  }, [addCmd, adaptMode, tacMode]);

  const handleApuTypeChange = useCallback((next: ApuAxisType) => {
    setApuType(next);
    try { localStorage.setItem(APU_TYPE_KEY, next); } catch { /* storage unavailable */ }
    addCmd(`APU SELECTED: ${next === "DUAL" ? "DUAL AXIS (AZ + EL)" : "SINGLE AXIS (AZ)"}`, "OK");
  }, [addCmd]);

  const activeCount = modes.filter(m => m.active).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, height: "100%", overflowY: "auto", padding: "2px 0" }}>
      <style>{`
        @keyframes jc-blink{0%,100%{opacity:1}50%{opacity:0.3}}
        .jc-grid{display:grid;gap:8px;flex:1 0 auto;
          grid-template-columns:minmax(0,1fr) minmax(0,0.95fr) minmax(0,1.4fr);
          grid-template-rows:auto auto minmax(160px,1fr);
          grid-template-areas:"modes power antenna" "modes presets antenna" "queue queue antenna";}
        @media (max-width:1280px){.jc-grid{
          grid-template-columns:minmax(0,1fr) minmax(0,1fr);
          grid-template-rows:auto auto auto minmax(160px,1fr);
          grid-template-areas:"antenna antenna" "modes power" "modes presets" "queue queue";}}
        @media (max-width:760px){.jc-grid{
          grid-template-columns:minmax(0,1fr);grid-template-rows:none;
          grid-template-areas:"antenna" "modes" "power" "presets" "queue";}}
      `}</style>

      {/* ── Row 1: Action bar ─────────────────────────────────────────── */}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <TacBtn label="⚡ FULL POWER"    color={t.orange} onClick={() => handleAction("fullpower")} />
        <TacBtn label="🔇 SILENT MODE"   color={t.accent} onClick={() => handleAction("silent")} />
        <TacBtn label="🛑 EMERGENCY STOP" color={t.red}   onClick={() => handleAction("emergency")} />
        <TacBtn label="🔄 ADAPTIVE"      color="#a78bfa"  onClick={() => handleAction("adaptive")} active={adaptMode} />
        <TacBtn label="🎯 TACTICAL"      color={t.green}  onClick={() => handleAction("tactical")} active={tacMode} />
        <div style={{ flex: 1 }} />
        <div style={{
          display: "flex", alignItems: "center", gap: 6,
          padding: "4px 10px", borderRadius: 6,
          background: `${t.green}12`, border: `1px solid ${t.green}30`,
        }}>
          <span style={{ width: 6, height: 6, borderRadius: "50%", background: t.green, display: "inline-block", animation: "jc-blink 1.2s infinite", boxShadow: `0 0 6px ${t.green}` }} />
          <span style={{ fontSize: 9, color: t.green, fontWeight: 700 }}>{activeCount} MODES ACTIVE</span>
        </div>
      </div>

      {/* ── Main grid: Antenna column on the right, the rest packed on the left ── */}
      <div className="jc-grid">

        {/* Jamming Modes */}
        <Panel title="Jamming Modes" accent={t.accent} area="modes">
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {modes.map(m => (
              <div key={m.id} style={{
                display: "flex", alignItems: "center", gap: 8,
                padding: "7px 10px", borderRadius: 7,
                background: m.active ? `${m.color}08` : "transparent",
                border: `1px solid ${m.active ? m.color + "40" : t.darkBorder}`,
                transition: "all 0.25s",
              }}>
                {/* Active strip */}
                {m.active && <div style={{ width: 3, height: "100%", position: "absolute", left: 0, background: m.color, borderRadius: "4px 0 0 4px" }} />}
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: m.active ? m.color : t.muted }}>{m.label}</div>
                  <div style={{ fontSize: 8, color: t.muted, marginTop: 1 }}>{m.desc}</div>
                  {m.active && (
                    <div style={{ marginTop: 5 }}>
                      <input type="range" min={0} max={100} value={m.power}
                        onChange={e => setModePower(m.id, Number(e.target.value))}
                        style={{ width: "100%", accentColor: m.color, height: 3, cursor: "pointer" }}
                      />
                    </div>
                  )}
                </div>
                {m.active && (
                  <span style={{ fontSize: 11, fontWeight: 800, color: m.color, fontFamily: "monospace", minWidth: 36, textAlign: "right" }}>
                    {m.power}%
                  </span>
                )}
                <button onClick={() => toggleMode(m.id)} style={{
                  width: 32, height: 16, borderRadius: 8,
                  border: `1px solid ${m.active ? m.color + "60" : t.muted + "30"}`,
                  background: m.active ? `${m.color}25` : "transparent",
                  cursor: "pointer", position: "relative", flexShrink: 0,
                  transition: "all 0.25s",
                }}>
                  <span style={{
                    position: "absolute", top: 2, left: m.active ? 16 : 2,
                    width: 10, height: 10, borderRadius: "50%",
                    background: m.active ? "#fff" : t.muted,
                    transition: "left 0.25s",
                  }} />
                </button>
              </div>
            ))}
          </div>
        </Panel>

        {/* RF Power Control */}
        <Panel title="RF Power Control" accent={t.orange} area="power">
          <div style={{ textAlign: "center", padding: "8px 0" }}>
            <div style={{ fontSize: 36, fontWeight: 900, color: t.orange, lineHeight: 1, textShadow: `0 0 20px ${t.orange}60` }}>
              {rfPower}<span style={{ fontSize: 14, color: t.muted }}>%</span>
            </div>
            <div style={{ fontSize: 8, color: t.muted, letterSpacing: "2px", marginTop: 4 }}>RF OUTPUT POWER</div>
          </div>
          <input type="range" min={0} max={100} value={rfPower}
            onChange={e => { setRfPower(Number(e.target.value)); addCmd(`RF POWER SET ${e.target.value}%`, "OK"); }}
            style={{ width: "100%", accentColor: t.orange, cursor: "pointer" }}
          />
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
            <PowerSlider label="HOP RATE (hops/s)" value={hopRate} color={t.accent} onChange={v => { setHopRate(v * 2); addCmd(`HOP RATE ${v * 2} hops/s`, "OK"); }} />
            <PowerSlider label="DWELL TIME (ms)"   value={dwellTime} color="#a78bfa" onChange={v => { setDwellTime(v / 5); addCmd(`DWELL TIME ${(v / 5).toFixed(0)}ms`, "OK"); }} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 5, marginTop: 4 }}>
            {[
              { label: "AUTO THREAT RESPONSE", val: autoResp, set: setAutoResp, color: t.green },
              { label: "FREQUENCY HOPPING",    val: false,    set: () => {},    color: t.accent },
              { label: "ADAPTIVE POWER",       val: adaptMode, set: () => handleAction("adaptive"), color: "#a78bfa" },
            ].map(({ label, val, set, color }) => (
              <div key={label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 8, color: t.muted, letterSpacing: "0.5px" }}>{label}</span>
                <button onClick={() => set((v: boolean) => !v)} style={{
                  width: 30, height: 15, borderRadius: 8,
                  border: `1px solid ${val ? color + "60" : t.muted + "30"}`,
                  background: val ? `${color}25` : "transparent",
                  cursor: "pointer", position: "relative",
                }}>
                  <span style={{
                    position: "absolute", top: 2, left: val ? 15 : 2,
                    width: 9, height: 9, borderRadius: "50%",
                    background: val ? "#fff" : t.muted, transition: "left 0.2s",
                  }} />
                </button>
              </div>
            ))}
          </div>
        </Panel>

        {/* Antenna Control (APU-100KG Physical Hardware & Positioner) */}
        <Panel
          title="Antenna Control"
          accent={t.accent}
          area="antenna"
          actions={
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 9, color: t.muted, fontWeight: 700, letterSpacing: "1px" }}>
              APU
              <select
                aria-label="Antenna positioning unit type"
                value={apuType}
                onChange={e => handleApuTypeChange(e.target.value as ApuAxisType)}
                style={{
                  padding: "4px 8px", borderRadius: 6,
                  border: `1px solid ${t.accent}55`, background: t.panelElevated,
                  color: t.accent, fontSize: 10, fontWeight: 700, cursor: "pointer", outline: "none",
                }}
              >
                <option value="SINGLE">Single Axis APU</option>
                <option value="DUAL">Dual Axis APU</option>
              </select>
            </label>
          }
        >
          {apuType === "DUAL" ? (
            <DualAxisPositionerControl
              onAzimuthChange={setAntAz}
              onElevationChange={setAntEl}
              onCommand={addCmd}
            />
          ) : (
            <AntennaPositionerControl
              azimuth={antAz}
              elevation={antEl}
              polarization={polar}
              onAzimuthChange={setAntAz}
              onElevationChange={setAntEl}
              onPolarizationChange={setPolar}
              onCommand={addCmd}
            />
          )}
        </Panel>

        {/* Presets */}
        <Panel title="Jammer Presets" accent={t.green} area="presets">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))", gap: 6 }}>
            {[
              { label: "ANTI-DRONE",    desc: "2.4/5.8GHz focus",  color: t.red    },
              { label: "COMMS DENY",    desc: "VHF/UHF blanket",   color: t.orange },
              { label: "RADAR SPOOF",   desc: "DRFM + pulse",      color: "#a78bfa"},
              { label: "SILENT WATCH",  desc: "Passive monitor",   color: t.accent },
              { label: "FULL SPECTRUM", desc: "All bands 100%",    color: t.green  },
              { label: "CUSTOM",        desc: "User-defined",      color: t.muted  },
            ].map(({ label, desc, color }) => (
              <button key={label} onClick={() => addCmd(`PRESET LOADED: ${label}`, "OK")} style={{
                padding: "8px 10px", borderRadius: 7,
                border: `1px solid ${color}40`,
                background: `${color}08`,
                color, fontSize: 9, fontWeight: 700,
                cursor: "pointer", textAlign: "left",
                transition: "all 0.2s",
              }}>
                <div>{label}</div>
                <div style={{ fontSize: 7, color: t.muted, marginTop: 2, fontWeight: 400 }}>{desc}</div>
              </button>
            ))}
          </div>
        </Panel>

        {/* Command Queue */}
        <Panel title="Command Queue" accent={t.accent} area="queue">
          <div ref={logRef} style={{
            display: "flex", flexDirection: "column", gap: 3,
            flex: 1, minHeight: 120, maxHeight: 420, overflowY: "auto",
            fontFamily: "monospace",
          }}>
            {cmdLog.map(c => (
              <div key={c.id} style={{
                display: "flex", gap: 8, alignItems: "center",
                padding: "3px 6px", borderRadius: 4,
                background: c.status === "ERR" ? `${t.red}10` : c.status === "PENDING" ? `${t.orange}08` : `${t.accent}06`,
                border: `1px solid ${c.status === "ERR" ? t.red + "30" : c.status === "PENDING" ? t.orange + "20" : t.accent + "15"}`,
              }}>
                <span style={{ fontSize: 8, color: t.muted, flexShrink: 0 }}>{c.time}</span>
                <span style={{ fontSize: 9, color: c.status === "ERR" ? t.red : c.status === "PENDING" ? t.orange : t.text, flex: 1 }}>{c.cmd}</span>
                <span style={{
                  fontSize: 7, fontWeight: 700,
                  color: c.status === "ERR" ? t.red : c.status === "PENDING" ? t.orange : t.green,
                  padding: "1px 4px", borderRadius: 3,
                  background: c.status === "ERR" ? `${t.red}15` : c.status === "PENDING" ? `${t.orange}15` : `${t.green}15`,
                }}>{c.status}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}
